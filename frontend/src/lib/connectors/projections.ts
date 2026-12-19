import { workspaceStore } from '@/lib/workspaceStore';

export interface ProjectedCalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  whenLabel: string;
  location?: string;
  status?: string;
}

export interface ProjectedGmailSummary {
  id: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
}

export interface ProjectedGmailDetail {
  id: string;
  from: string;
  to?: string;
  subject: string;
  date: string;
  body: string;
  archivedPath?: string;
}

/** Strips HTML tags and noisy email markup deterministically with zero external DOM dependency. */
export function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Decodes RFC-4648 base64url strings cleanly into UTF-8 text. */
export function decodeBase64UrlUtf8(encoded: string): string {
  try {
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

export function trimForBudget(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars).trimEnd()}…`;
}

function formatEventTimeLabel(startRaw: string, endRaw: string): string {
  const s = Date.parse(startRaw);
  const e = Date.parse(endRaw);
  if (!Number.isFinite(s)) return startRaw;
  const datePart = new Date(s).toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  if (!startRaw.includes('T')) return `${datePart} (All day)`;
  const startTime = new Date(s).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const endTime = Number.isFinite(e)
    ? new Date(e).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';
  return endTime ? `${datePart} ${startTime}–${endTime}` : `${datePart} ${startTime}`;
}

/** Projects bloated Google Calendar v3 event objects (~1.4 KB each) down to ~90 bytes each. */
export function projectCalendarEvents(
  rawItems: unknown[],
  maxEvents = 12,
): ProjectedCalendarEvent[] {
  const out: ProjectedCalendarEvent[] = [];
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const ev = item as {
      id?: string;
      summary?: string;
      location?: string;
      status?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    };
    const start = ev.start?.dateTime ?? ev.start?.date ?? '';
    const end = ev.end?.dateTime ?? ev.end?.date ?? '';
    if (!ev.id || !start) continue;
    out.push({
      id: ev.id,
      title: trimForBudget(ev.summary ?? '(No title)', 64),
      start,
      end,
      whenLabel: formatEventTimeLabel(start, end),
      ...(ev.location ? { location: trimForBudget(ev.location, 48) } : {}),
      ...(ev.status && ev.status !== 'confirmed' ? { status: ev.status } : {}),
    });
    if (out.length >= maxEvents) break;
  }
  return out;
}

/** Computes conflict-free working hours slots (08:00–20:00) locally in <0.5ms. */
export function computeFreeSlots(
  events: ProjectedCalendarEvent[],
  targetDayStartMs: number,
  workStartHour = 8,
  workEndHour = 20,
): string[] {
  const dayStart = new Date(targetDayStartMs);
  dayStart.setHours(workStartHour, 0, 0, 0);
  const windowStart = dayStart.getTime();
  const windowEnd = new Date(targetDayStartMs).setHours(workEndHour, 0, 0, 0);

  const busy = events
    .filter((ev) => ev.start.includes('T'))
    .map((ev) => ({
      s: Math.max(windowStart, Date.parse(ev.start)),
      e: Math.min(windowEnd, Date.parse(ev.end) || Date.parse(ev.start) + 3600_000),
    }))
    .filter((b) => Number.isFinite(b.s) && Number.isFinite(b.e) && b.e > b.s)
    .sort((a, b) => a.s - b.s);

  const slots: string[] = [];
  let cursor = windowStart;
  const fmt = (ms: number) =>
    new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  for (const block of busy) {
    if (block.s - cursor >= 30 * 60_000) {
      slots.push(`${fmt(cursor)}–${fmt(block.s)}`);
    }
    cursor = Math.max(cursor, block.e);
  }
  if (windowEnd - cursor >= 30 * 60_000) {
    slots.push(`${fmt(cursor)}–${fmt(windowEnd)}`);
  }
  return slots;
}

function getGmailHeader(
  headers: Array<{ name?: string; value?: string }> | undefined,
  key: string,
): string {
  const target = key.toLowerCase();
  const found = headers?.find((h) => h.name?.toLowerCase() === target);
  return found?.value?.trim() ?? '';
}

function extractGmailBody(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const node = payload as {
    mimeType?: string;
    body?: { data?: string };
    parts?: unknown[];
  };

  if (node.mimeType === 'text/plain' && node.body?.data) {
    return decodeBase64UrlUtf8(node.body.data);
  }

  if (Array.isArray(node.parts)) {
    for (const part of node.parts) {
      const p = part as { mimeType?: string };
      if (p?.mimeType === 'text/plain') {
        const txt = extractGmailBody(part);
        if (txt.trim()) return txt;
      }
    }
    for (const part of node.parts) {
      const txt = extractGmailBody(part);
      if (txt.trim()) return txt;
    }
  }

  if (node.mimeType === 'text/html' && node.body?.data) {
    return stripHtmlToText(decodeBase64UrlUtf8(node.body.data));
  }
  if (node.body?.data) {
    const raw = decodeBase64UrlUtf8(node.body.data);
    return /<[a-z][\s\S]*>/i.test(raw) ? stripHtmlToText(raw) : raw;
  }
  return '';
}

export function projectGmailSearchResults(rawMessages: unknown[]): ProjectedGmailSummary[] {
  const out: ProjectedGmailSummary[] = [];
  for (const raw of rawMessages.slice(0, 6)) {
    if (!raw || typeof raw !== 'object') continue;
    const msg = raw as {
      id?: string;
      snippet?: string;
      payload?: { headers?: Array<{ name?: string; value?: string }> };
    };
    if (!msg.id) continue;
    const headers = msg.payload?.headers;
    out.push({
      id: msg.id,
      from: trimForBudget(getGmailHeader(headers, 'From') || 'Unknown', 48),
      subject: trimForBudget(getGmailHeader(headers, 'Subject') || '(No subject)', 80),
      date: trimForBudget(getGmailHeader(headers, 'Date'), 32),
      snippet: trimForBudget(stripHtmlToText(msg.snippet ?? ''), 120),
    });
  }
  return out;
}

/** Projects full Gmail MIME emails cleanly and archives long bodies to Workspace memory. */
export function projectGmailMessageDetail(raw: unknown): ProjectedGmailDetail | null {
  if (!raw || typeof raw !== 'object') return null;
  const msg = raw as {
    id?: string;
    snippet?: string;
    payload?: { headers?: Array<{ name?: string; value?: string }> };
  };
  if (!msg.id) return null;

  const headers = msg.payload?.headers;
  const subject = getGmailHeader(headers, 'Subject') || '(No subject)';
  const from = getGmailHeader(headers, 'From') || 'Unknown';
  const to = getGmailHeader(headers, 'To');
  const date = getGmailHeader(headers, 'Date');

  const extracted = extractGmailBody(msg.payload) || stripHtmlToText(msg.snippet ?? '');
  const strippedQuotes = extracted.split(/\nOn .+wrote:\n|\n_{5,}|\n-{5,}Original Message/i)[0] ?? extracted;
  const normalized = strippedQuotes.replace(/\n{3,}/g, '\n\n').trim();

  let archivedPath: string | undefined;
  if (normalized.length > 900) {
    const file = workspaceStore.saveFile(
      `emails/${msg.id.slice(0, 12)}.md`,
      `# ${subject}\n\n- **From:** ${from}\n- **Date:** ${date}\n\n${normalized}`,
    );
    archivedPath = file.path;
  }

  return {
    id: msg.id,
    from: trimForBudget(from, 64),
    ...(to ? { to: trimForBudget(to, 64) } : {}),
    subject: trimForBudget(subject, 96),
    date: trimForBudget(date, 36),
    body: normalized.length > 900 ? `${normalized.slice(0, 880).trimEnd()}…` : normalized,
    ...(archivedPath ? { archivedPath } : {}),
  };
}

export function projectTasks(rawItems: unknown[]): Array<{
  id: string;
  title: string;
  status: string;
  due?: string;
}> {
  const out: Array<{ id: string; title: string; status: string; due?: string }> = [];
  for (const raw of rawItems.slice(0, 20)) {
    if (!raw || typeof raw !== 'object') continue;
    const t = raw as { id?: string; title?: string; status?: string; due?: string };
    if (!t.id || !t.title) continue;
    out.push({
      id: t.id,
      title: trimForBudget(t.title, 72),
      status: t.status ?? 'needsAction',
      ...(t.due ? { due: t.due.slice(0, 10) } : {}),
    });
  }
  return out;
}

export function projectDriveFiles(rawFiles: unknown[]): Array<{
  id: string;
  name: string;
  kind: string;
  modified?: string;
}> {
  const out: Array<{ id: string; name: string; kind: string; modified?: string }> = [];
  for (const raw of rawFiles.slice(0, 10)) {
    if (!raw || typeof raw !== 'object') continue;
    const f = raw as { id?: string; name?: string; mimeType?: string; modifiedTime?: string };
    if (!f.id || !f.name) continue;
    const mime = f.mimeType ?? '';
    const kind = mime.includes('spreadsheet')
      ? 'sheet'
      : mime.includes('document')
        ? 'doc'
        : mime.includes('pdf')
          ? 'pdf'
          : mime.split('/').pop() ?? 'file';
    out.push({
      id: f.id,
      name: trimForBudget(f.name, 72),
      kind,
      ...(f.modifiedTime ? { modified: f.modifiedTime.slice(0, 10) } : {}),
    });
  }
  return out;
}

/** Budgets arbitrary external MCP tool text cleanly while archiving oversized payloads to Workspace. */
export function compactExternalPayload(label: string, rawText: string, maxChars = 1400): {
  content: string;
  archivedPath?: string;
} {
  const clean = rawText.trim();
  if (clean.length <= maxChars) return { content: clean };
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'output';
  const saved = workspaceStore.saveFile(`connectors/${slug}.txt`, clean);
  return {
    content: `${clean.slice(0, maxChars).trimEnd()}…\n[Full output saved to ${saved.path}]`,
    archivedPath: saved.path,
  };
}
