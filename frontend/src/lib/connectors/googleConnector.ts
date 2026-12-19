import { connectorStore } from '@/lib/connectors/connectorStore';
import { filterProjectedIcsEvents } from '@/lib/connectors/icsParser';
import {
  computeFreeSlots,
  projectCalendarEvents,
  projectDriveFiles,
  projectGmailMessageDetail,
  projectGmailSearchResults,
  projectTasks,
  trimForBudget,
} from '@/lib/connectors/projections';
import { parseFlexibleDateTime, platformBridge } from '@/lib/platform/bridge';
import { workspaceStore } from '@/lib/workspaceStore';

interface GoogleApiBases {
  googleapis: string;
  gmail: string;
  tasks: string;
  people: string;
}

function getGoogleApiBases(): GoogleApiBases {
  const override = (globalThis as { __CI_GOOGLE_API_BASES__?: Partial<GoogleApiBases> })
    .__CI_GOOGLE_API_BASES__;
  return {
    googleapis: override?.googleapis ?? 'https://www.googleapis.com',
    gmail: override?.gmail ?? 'https://gmail.googleapis.com',
    tasks: override?.tasks ?? 'https://tasks.googleapis.com',
    people: override?.people ?? 'https://people.googleapis.com',
  };
}

function requireGoogleToken(): string {
  const token = connectorStore.getActiveGoogleToken();
  if (!token) {
    throw new Error(
      'Google account not connected (or session expired). Open Connect in the header to link a 30s Google Bridge or OAuth.',
    );
  }
  return token;
}

async function callGoogleBridge(
  service: string,
  action: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const bridge = connectorStore.getActiveGoogleBridge();
  if (!bridge) {
    throw new Error('Personal Google Bridge is not connected.');
  }
  const res = await fetch(bridge.url, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ secret: bridge.secret, service, action, args }),
    signal,
  });
  if (!res.ok) {
    throw new Error(`Google Bridge HTTP ${res.status}`);
  }
  const data = (await res.json()) as Record<string, unknown>;
  if (data.ok === false) {
    throw new Error(typeof data.error === 'string' ? data.error : 'Google Bridge error');
  }
  return data;
}

async function googleFetch(
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const token = requireGoogleToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    connectorStore.disconnectGoogle();
    throw new Error('Google access token expired. Reconnect Google in Connections.');
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google API HTTP ${res.status}${errText ? `: ${errText.slice(0, 140)}` : ''}`);
  }
  return res;
}

function resolveCalendarTimeWindow(query: string, daysArg?: number): {
  timeMin: string;
  timeMax: string;
  filterText?: string;
} {
  const now = new Date();
  const lower = query.toLowerCase();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);

  let spanDays = typeof daysArg === 'number' && Number.isFinite(daysArg) ? Math.min(30, Math.max(1, daysArg)) : 7;
  let filterText = query.trim();

  if (lower.includes('tomorrow')) {
    start.setDate(start.getDate() + 1);
    spanDays = 1;
    filterText = filterText.replace(/\btomorrow\b/gi, '').trim();
  } else if (lower.includes('today')) {
    spanDays = 1;
    filterText = filterText.replace(/\btoday\b/gi, '').trim();
  } else if (lower.includes('next week')) {
    start.setDate(start.getDate() + 7);
    spanDays = 7;
    filterText = filterText.replace(/\bnext week\b/gi, '').trim();
  } else if (lower.includes('this week')) {
    spanDays = 7;
    filterText = filterText.replace(/\bthis week\b/gi, '').trim();
  }

  const end = new Date(start);
  end.setDate(end.getDate() + spanDays);
  end.setHours(23, 59, 59, 999);

  return {
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
    ...(filterText && !/^(all|events?|bookings?|schedule|agenda)$/i.test(filterText)
      ? { filterText }
      : {}),
  };
}

function buildIsoStartEnd(whenRaw: string, endRaw?: string): { startIso: string; endIso: string } {
  const parsedStart = parseFlexibleDateTime(whenRaw);
  const startMs = Number.isFinite(parsedStart) ? parsedStart : Date.now() + 3600_000;
  const parsedEnd = endRaw ? parseFlexibleDateTime(endRaw) : NaN;
  const endMs =
    Number.isFinite(parsedEnd) && parsedEnd > startMs ? parsedEnd : startMs + 3600_000;
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

function encodeBase64UrlUtf8(raw: string): string {
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Handles live Google Calendar reads and confirmed mutations. */
export async function executeCalendarAction(
  action: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const { googleapis } = getGoogleApiBases();
  const mode = connectorStore.getConnectionMode();
  const hasGoogle = mode === 'oauth' || mode === 'bridge';

  if (action === 'list' || action === 'free_slots') {
    if (mode === 'none') {
      throw new Error(
        'Calendar is not connected yet. Click Connect in the header to add a 30s Google Bridge, upload a .ics calendar file, or use Google OAuth.',
      );
    }
    const query = typeof args.query === 'string' ? args.query : typeof args.date === 'string' ? args.date : '';
    const days = typeof args.days === 'number' ? args.days : undefined;
    const win = resolveCalendarTimeWindow(query, days);

    let events;
    if (mode === 'ics') {
      events = filterProjectedIcsEvents(
        connectorStore.getState().google.importedEvents,
        win.timeMin,
        win.timeMax,
        win.filterText,
      );
    } else if (mode === 'bridge') {
      const data = await callGoogleBridge('calendar', action, win, signal);
      events = projectCalendarEvents((data.items as unknown[]) ?? []);
    } else {
      const params = new URLSearchParams({
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '15',
        timeMin: win.timeMin,
        timeMax: win.timeMax,
        ...(win.filterText ? { q: win.filterText } : {}),
      });

      const res = await googleFetch(`${googleapis}/calendar/v3/calendars/primary/events?${params}`, {
        signal,
      });
      const data = (await res.json()) as { items?: unknown[] };
      events = projectCalendarEvents(data.items ?? []);
    }

    if (action === 'free_slots') {
      const targetStartMs = Date.parse(win.timeMin) || Date.now();
      const freeSlots = computeFreeSlots(events, targetStartMs);
      return {
        ok: true,
        service: 'calendar',
        action: 'free_slots',
        date: win.timeMin.slice(0, 10),
        busyCount: events.length,
        freeSlots,
        status: `${freeSlots.length} open slot(s) found`,
      };
    }

    return {
      ok: true,
      service: 'calendar',
      action: 'list',
      count: events.length,
      events,
      status:
        events.length === 0
          ? 'No matching calendar events'
          : `${events.length} calendar event${events.length === 1 ? '' : 's'}`,
    };
  }

  if (action === 'create') {
    const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'New Event';
    const when =
      typeof args.when === 'string'
        ? args.when
        : typeof args.start_iso === 'string'
          ? args.start_iso
          : '';
    const location = typeof args.location === 'string' ? args.location.trim() : '';
    const description = typeof args.description === 'string' ? args.description.trim() : '';

    if (!hasGoogle) {
      // Fallback to native Android Calendar intent / Google Calendar template link if Google OAuth isn't connected.
      const res = await platformBridge.addCalendarEvent({
        title,
        startIso: when,
        location: location || undefined,
        description: description || undefined,
      });
      return { ...res, service: 'calendar', action: 'create', mode: 'intent_fallback' };
    }

    const { startIso, endIso } = buildIsoStartEnd(
      when,
      typeof args.end_iso === 'string' ? args.end_iso : undefined,
    );
    if (mode === 'bridge') {
      const created = await callGoogleBridge(
        'calendar',
        'create',
        { title, location, description, startIso, endIso },
        signal,
      );
      return {
        ok: true,
        service: 'calendar',
        action: 'create',
        eventId: created.id,
        title: created.summary ?? title,
        status: `Created Google Calendar event "${String(created.summary ?? title)}"`,
      };
    }

    const res = await googleFetch(`${googleapis}/calendar/v3/calendars/primary/events`, {
      method: 'POST',
      signal,
      body: JSON.stringify({
        summary: title,
        ...(location ? { location } : {}),
        ...(description ? { description } : {}),
        start: { dateTime: startIso },
        end: { dateTime: endIso },
      }),
    });
    const created = (await res.json()) as { id?: string; summary?: string; htmlLink?: string; start?: { dateTime?: string } };
    return {
      ok: true,
      service: 'calendar',
      action: 'create',
      eventId: created.id,
      title: created.summary ?? title,
      start: created.start?.dateTime ?? startIso,
      url: created.htmlLink,
      status: `Created "${created.summary ?? title}" in Google Calendar`,
    };
  }

  if (action === 'update') {
    if (mode === 'ics' || mode === 'none') {
      throw new Error(
        'Editing events requires a live Google connection (30s Bridge or Google OAuth) in Connect.',
      );
    }
    let eventId = typeof args.eventId === 'string' ? args.eventId.trim() : '';
    const title = typeof args.title === 'string' ? args.title.trim() : '';
    const when = typeof args.when === 'string' ? args.when.trim() : '';
    const location = typeof args.location === 'string' ? args.location.trim() : undefined;

    if (!eventId && title) {
      // Resolve single matching upcoming event by title cleanly if model omitted ID.
      const listRes = await executeCalendarAction('list', { query: title, days: 14 }, signal);
      const matches = (listRes.events as Array<{ id: string; title: string }> | undefined) ?? [];
      if (matches.length === 1) {
        eventId = matches[0]!.id;
      } else if (matches.length > 1) {
        return {
          ok: false,
          service: 'calendar',
          action: 'update',
          status: 'Multiple matching events — pass exact eventId',
          candidates: matches,
          error: 'Multiple events matched that title; specify eventId to update safely.',
        };
      }
    }

    if (!eventId) {
      throw new Error('Missing eventId — call connector(calendar, list) first to pick the event ID.');
    }

    const patch: Record<string, unknown> = {};
    if (title) patch.summary = title;
    if (location !== undefined && location.length > 0) patch.location = location;
    if (when) {
      const { startIso, endIso } = buildIsoStartEnd(
        when,
        typeof args.end_iso === 'string' ? args.end_iso : undefined,
      );
      patch.start = { dateTime: startIso };
      patch.end = { dateTime: endIso };
    }

    if (mode === 'bridge') {
      const bridgePayload: Record<string, unknown> = { eventId };
      if (title) bridgePayload.title = title;
      if (location !== undefined && location.length > 0) bridgePayload.location = location;
      if (when) {
        const { startIso, endIso } = buildIsoStartEnd(
          when,
          typeof args.end_iso === 'string' ? args.end_iso : undefined,
        );
        bridgePayload.startIso = startIso;
        bridgePayload.endIso = endIso;
      }
      const updated = await callGoogleBridge('calendar', 'update', bridgePayload, signal);
      return {
        ok: true,
        service: 'calendar',
        action: 'update',
        eventId: String(updated.id ?? eventId),
        title: String(updated.summary ?? title),
        status: `Updated event "${String(updated.summary ?? eventId)}"`,
      };
    }

    const res = await googleFetch(
      `${googleapis}/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
      {
        method: 'PATCH',
        signal,
        body: JSON.stringify(patch),
      },
    );
    const updated = (await res.json()) as { id?: string; summary?: string; htmlLink?: string };
    return {
      ok: true,
      service: 'calendar',
      action: 'update',
      eventId: updated.id ?? eventId,
      title: updated.summary ?? title,
      url: updated.htmlLink,
      status: `Updated event "${updated.summary ?? eventId}"`,
    };
  }

  if (action === 'delete') {
    if (mode === 'ics' || mode === 'none') {
      throw new Error(
        'Deleting events requires a live Google connection (30s Bridge or Google OAuth) in Connect.',
      );
    }
    const eventId = typeof args.eventId === 'string' ? args.eventId.trim() : '';
    if (!eventId) {
      throw new Error('Missing eventId — call connector(calendar, list) first to get eventId.');
    }
    if (mode === 'bridge') {
      await callGoogleBridge('calendar', 'delete', { eventId }, signal);
      return {
        ok: true,
        service: 'calendar',
        action: 'delete',
        eventId,
        status: `Deleted calendar event ${eventId}`,
      };
    }
    await googleFetch(
      `${googleapis}/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
      { method: 'DELETE', signal },
    );
    return {
      ok: true,
      service: 'calendar',
      action: 'delete',
      eventId,
      status: `Deleted calendar event ${eventId}`,
    };
  }

  throw new Error(`Unsupported calendar action "${action}".`);
}

/** Handles live Gmail search, MIME-compacted read, and Gmail Draft creation (with mailto fallback). */
export async function executeGmailAction(
  action: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const { gmail } = getGoogleApiBases();
  const mode = connectorStore.getConnectionMode();

  if (action === 'search') {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (mode === 'bridge') {
      const data = await callGoogleBridge('gmail', 'search', { query }, signal);
      const rawList = ((data.messages as Array<{
        id: string;
        from?: string;
        subject?: string;
        date?: string;
        snippet?: string;
      }>) ?? []).map((m) => ({
        id: m.id,
        snippet: m.snippet ?? '',
        payload: {
          headers: [
            { name: 'From', value: m.from ?? 'Unknown' },
            { name: 'Subject', value: m.subject ?? '(No Subject)' },
            { name: 'Date', value: m.date ?? '' },
          ],
        },
      }));
      const messages = projectGmailSearchResults(rawList);
      return {
        ok: true,
        service: 'gmail',
        action: 'search',
        count: messages.length,
        messages,
        status:
          messages.length === 0
            ? 'No matching emails found'
            : `${messages.length} email${messages.length === 1 ? '' : 's'} found`,
      };
    }

    const params = new URLSearchParams({
      maxResults: '5',
      ...(query ? { q: query } : {}),
    });
    const listRes = await googleFetch(`${gmail}/gmail/v1/users/me/messages?${params}`, { signal });
    const listData = (await listRes.json()) as { messages?: Array<{ id?: string }> };
    const ids = (listData.messages ?? []).map((m) => m.id).filter((id): id is string => Boolean(id));

    if (ids.length === 0) {
      return {
        ok: true,
        service: 'gmail',
        action: 'search',
        count: 0,
        messages: [],
        status: 'No matching emails found',
      };
    }

    const details = await Promise.all(
      ids.slice(0, 5).map((id) =>
        googleFetch(
          `${gmail}/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
          { signal },
        ).then((r) => r.json()),
      ),
    );
    const messages = projectGmailSearchResults(details);
    return {
      ok: true,
      service: 'gmail',
      action: 'search',
      count: messages.length,
      messages,
      status: `${messages.length} email${messages.length === 1 ? '' : 's'} found`,
    };
  }

  if (action === 'read') {
    const messageId =
      typeof args.messageId === 'string'
        ? args.messageId.trim()
        : typeof args.id === 'string'
          ? args.id.trim()
          : '';
    if (!messageId) {
      throw new Error('Missing messageId — call connector(gmail, search) first.');
    }
    let rawMsg: unknown;
    if (mode === 'bridge') {
      const data = (await callGoogleBridge('gmail', 'read', { messageId }, signal)) as {
        id?: string;
        from?: string;
        to?: string;
        subject?: string;
        date?: string;
        body?: string;
      };
      const bodyStr = String(data.body ?? '');
      rawMsg = {
        id: data.id ?? messageId,
        snippet: bodyStr.slice(0, 140),
        payload: {
          mimeType: 'text/plain',
          headers: [
            { name: 'From', value: data.from ?? 'Unknown' },
            { name: 'To', value: data.to ?? '' },
            { name: 'Subject', value: data.subject ?? '(No Subject)' },
            { name: 'Date', value: data.date ?? '' },
          ],
          body: { data: encodeBase64UrlUtf8(bodyStr) },
        },
      };
    } else {
      const res = await googleFetch(
        `${gmail}/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
        { signal },
      );
      rawMsg = await res.json();
    }
    const detail = projectGmailMessageDetail(rawMsg);
    if (!detail) {
      throw new Error(`Unable to parse email ${messageId}.`);
    }
    return {
      ok: true,
      service: 'gmail',
      action: 'read',
      ...detail,
      status: detail.subject,
    };
  }

  if (action === 'draft') {
    const to = typeof args.to === 'string' ? args.to.trim() : '';
    const subject = typeof args.subject === 'string' ? args.subject.trim() : 'Follow-up';
    const body = typeof args.body === 'string' ? args.body : '';

    if (!connectorStore.isGoogleConnected()) {
      const res = await platformBridge.draftEmail({ to, subject, body });
      return { ...res, service: 'gmail', action: 'draft', mode: 'mailto_fallback' };
    }

    if (mode === 'bridge') {
      const created = await callGoogleBridge('gmail', 'draft', { to, subject, body }, signal);
      return {
        ok: true,
        service: 'gmail',
        action: 'draft',
        draftId: created.draftId,
        to,
        subject,
        url: 'https://mail.google.com/mail/u/0/#drafts',
        status: `Saved draft "${subject}" in Gmail`,
      };
    }

    const mimeHeaders = [
      ...(to ? [`To: ${to}`] : []),
      `Subject: ${subject}`,
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      body,
    ].join('\r\n');
    const raw = encodeBase64UrlUtf8(mimeHeaders);

    const res = await googleFetch(`${gmail}/gmail/v1/users/me/drafts`, {
      method: 'POST',
      signal,
      body: JSON.stringify({ message: { raw } }),
    });
    const created = (await res.json()) as { id?: string };
    return {
      ok: true,
      service: 'gmail',
      action: 'draft',
      draftId: created.id,
      to,
      subject,
      url: 'https://mail.google.com/mail/u/0/#drafts',
      status: `Saved draft "${subject}" in Gmail`,
    };
  }

  throw new Error(`Unsupported gmail action "${action}".`);
}

/** Handles Google Tasks when connected, automatically falling back to local Workspace `tasks.md` offline. */
export async function executeTasksAction(
  action: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const hasOAuthGoogle = connectorStore.getConnectionMode() === 'oauth';
  if (!hasOAuthGoogle) {
    const file = workspaceStore.getFile('tasks.md');
    const lines = file ? file.content.split('\n') : [];
    if (action === 'list') {
      const parsed = lines
        .map((line, idx) => {
          const m = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
          return m ? { id: String(idx), title: m[2]!.trim(), status: m[1] === ' ' ? 'needsAction' : 'completed' } : null;
        })
        .filter((x): x is { id: string; title: string; status: string } => Boolean(x));
      return {
        ok: true,
        service: 'tasks',
        action: 'list',
        mode: 'local_workspace',
        tasks: parsed,
        status: `${parsed.length} local task(s) in tasks.md`,
      };
    }
    if (action === 'create') {
      const title = typeof args.title === 'string' ? args.title.trim() : '';
      if (!title) throw new Error('Provide task title.');
      const due = typeof args.due === 'string' && args.due.trim() ? ` (due ${args.due.trim()})` : '';
      const updated = workspaceStore.appendToFile('tasks.md', `- [ ] ${title}${due}`);
      return {
        ok: true,
        service: 'tasks',
        action: 'create',
        mode: 'local_workspace',
        path: updated.path,
        status: `Added "${title}" to tasks.md`,
      };
    }
    if (action === 'complete') {
      const idNum = Number(args.taskId);
      const query = typeof args.title === 'string' ? args.title.toLowerCase() : typeof args.taskId === 'string' ? args.taskId.toLowerCase() : '';
      const nextLines = lines.map((line, idx) => {
        if ((Number.isInteger(idNum) && idx === idNum) || (query && line.toLowerCase().includes(query))) {
          return line.replace(/^(\s*[-*]\s+)\[ \]/, '$1[x]');
        }
        return line;
      });
      workspaceStore.saveFile('tasks.md', nextLines.join('\n'));
      return {
        ok: true,
        service: 'tasks',
        action: 'complete',
        mode: 'local_workspace',
        status: 'Marked task completed in tasks.md',
      };
    }
    throw new Error(`Unsupported tasks action "${action}".`);
  }

  const { tasks } = getGoogleApiBases();
  if (action === 'list') {
    const res = await googleFetch(
      `${tasks}/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=20`,
      { signal },
    );
    const data = (await res.json()) as { items?: unknown[] };
    const projected = projectTasks(data.items ?? []);
    return {
      ok: true,
      service: 'tasks',
      action: 'list',
      tasks: projected,
      status: `${projected.length} Google Task(s)`,
    };
  }
  if (action === 'create') {
    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (!title) throw new Error('Provide task title.');
    const body: Record<string, unknown> = { title };
    if (typeof args.due === 'string' && args.due.trim()) {
      const ts = parseFlexibleDateTime(args.due);
      if (Number.isFinite(ts)) body.due = new Date(ts).toISOString();
    }
    const res = await googleFetch(`${tasks}/tasks/v1/lists/@default/tasks`, {
      method: 'POST',
      signal,
      body: JSON.stringify(body),
    });
    const created = (await res.json()) as { id?: string; title?: string };
    return {
      ok: true,
      service: 'tasks',
      action: 'create',
      taskId: created.id,
      title: created.title ?? title,
      status: `Added Google Task "${created.title ?? title}"`,
    };
  }
  if (action === 'complete') {
    const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
    if (!taskId) throw new Error('Missing taskId.');
    await googleFetch(`${tasks}/tasks/v1/lists/@default/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      signal,
      body: JSON.stringify({ status: 'completed' }),
    });
    return {
      ok: true,
      service: 'tasks',
      action: 'complete',
      taskId,
      status: `Completed task ${taskId}`,
    };
  }
  throw new Error(`Unsupported tasks action "${action}".`);
}

/** Handles Google Drive file search and text/CSV export straight into Workspace artifacts. */
export async function executeDriveAction(
  action: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const { googleapis } = getGoogleApiBases();
  const mode = connectorStore.getConnectionMode();
  if (action === 'search') {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (mode === 'bridge') {
      const data = await callGoogleBridge('drive', 'search', { query }, signal);
      const files = projectDriveFiles((data.files as unknown[]) ?? []);
      return {
        ok: true,
        service: 'drive',
        action: 'search',
        files,
        status: `${files.length} Drive file(s) found`,
      };
    }
    const escaped = query.replace(/'/g, "\\'");
    const q = query
      ? `trashed = false and name contains '${escaped}'`
      : 'trashed = false';
    const params = new URLSearchParams({
      q,
      pageSize: '10',
      fields: 'files(id,name,mimeType,modifiedTime)',
      orderBy: 'modifiedTime desc',
    });
    const res = await googleFetch(`${googleapis}/drive/v3/files?${params}`, { signal });
    const data = (await res.json()) as { files?: unknown[] };
    const files = projectDriveFiles(data.files ?? []);
    return {
      ok: true,
      service: 'drive',
      action: 'search',
      files,
      status: `${files.length} Drive file(s) found`,
    };
  }

  if (action === 'read') {
    const fileId = typeof args.fileId === 'string' ? args.fileId.trim() : '';
    if (!fileId) throw new Error('Missing fileId — search Drive first.');

    if (mode === 'bridge') {
      const res = (await callGoogleBridge('drive', 'read', { fileId }, signal)) as {
        name?: string;
        ext?: string;
        content?: string;
      };
      const name = res.name ?? fileId;
      const ext = res.ext ?? 'txt';
      const textContent = String(res.content ?? '');
      const safeName = `${name.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 40)}.${ext}`;
      const saved = workspaceStore.saveFile(`drive/${safeName}`, textContent);
      return {
        ok: true,
        service: 'drive',
        action: 'read',
        path: saved.path,
        content: trimForBudget(textContent, 950),
        truncated: textContent.length > 950,
        status: `Imported ${name} -> ${saved.path}`,
      };
    }
    const metaRes = await googleFetch(
      `${googleapis}/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType`,
      { signal },
    );
    const meta = (await metaRes.json()) as { id?: string; name?: string; mimeType?: string };
    const name = meta.name ?? fileId;
    const mime = meta.mimeType ?? '';

    let textContent = '';
    let ext = 'txt';
    if (mime === 'application/vnd.google-apps.spreadsheet') {
      ext = 'csv';
      const expRes = await googleFetch(
        `${googleapis}/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/csv`,
        { signal },
      );
      textContent = await expRes.text();
    } else if (mime.startsWith('application/vnd.google-apps.')) {
      ext = 'md';
      const expRes = await googleFetch(
        `${googleapis}/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/plain`,
        { signal },
      );
      textContent = await expRes.text();
    } else {
      const dlRes = await googleFetch(
        `${googleapis}/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        { signal },
      );
      textContent = await dlRes.text();
    }

    const safeName = `${name.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 40)}.${ext}`;
    const saved = workspaceStore.saveFile(`drive/${safeName}`, textContent);
    return {
      ok: true,
      service: 'drive',
      action: 'read',
      path: saved.path,
      content: trimForBudget(textContent, 950),
      truncated: textContent.length > 950,
      status: `Imported ${name} -> ${saved.path}`,
    };
  }

  throw new Error(`Unsupported drive action "${action}".`);
}

/** Handles Google People Contacts search so Terminus resolves recipient emails & phones cleanly. */
export async function executeContactsAction(
  action: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  if (action !== 'search') {
    throw new Error(`Unsupported contacts action "${action}".`);
  }
  const { people } = getGoogleApiBases();
  const mode = connectorStore.getConnectionMode();
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  if (!query) throw new Error('Provide a contact name or email query.');
  if (mode === 'bridge') {
    const data = await callGoogleBridge('contacts', 'search', { query }, signal);
    const contacts = ((data.contacts as Array<{ name: string; email?: string; phone?: string }>) ?? []);
    return {
      ok: true,
      service: 'contacts',
      action: 'search',
      contacts,
      status: `${contacts.length} contact(s) found`,
    };
  }
  const params = new URLSearchParams({
    query,
    readMask: 'names,emailAddresses,phoneNumbers',
    pageSize: '8',
  });
  const res = await googleFetch(`${people}/v1/people:searchContacts?${params}`, { signal });
  const data = (await res.json()) as {
    results?: Array<{
      person?: {
        names?: Array<{ displayName?: string }>;
        emailAddresses?: Array<{ value?: string }>;
        phoneNumbers?: Array<{ value?: string }>;
      };
    }>;
  };
  const contacts = (data.results ?? []).map((r) => ({
    name: r.person?.names?.[0]?.displayName ?? 'Unknown',
    ...(r.person?.emailAddresses?.[0]?.value ? { email: r.person.emailAddresses[0].value } : {}),
    ...(r.person?.phoneNumbers?.[0]?.value ? { phone: r.person.phoneNumbers[0].value } : {}),
  }));
  return {
    ok: true,
    service: 'contacts',
    action: 'search',
    contacts,
    status: `${contacts.length} contact(s) found`,
  };
}
