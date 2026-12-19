import { projectCalendarEvents, type ProjectedCalendarEvent } from '@/lib/connectors/projections';

export interface StoredIcsEvent {
  id: string;
  summary: string;
  startIso: string;
  endIso: string;
  location?: string;
  description?: string;
}

function unescapeIcsValue(val: string): string {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function parseIcsDate(rawVal: string): string | null {
  const val = rawVal.trim();
  // Format 1: 20261206T100000Z (UTC)
  const utcMatch = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utcMatch) {
    const [, y, m, d, hh, mm, ss] = utcMatch;
    return new Date(`${y}-${m}-${d}T${hh}:${mm}:${ss}Z`).toISOString();
  }
  // Format 2: 20261206T100000 (local/floating)
  const localMatch = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (localMatch) {
    const [, y, m, d, hh, mm, ss] = localMatch;
    const dt = new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
    return Number.isFinite(dt.getTime()) ? dt.toISOString() : null;
  }
  // Format 3: 20261206 (all-day)
  const dayMatch = val.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dayMatch) {
    const [, y, m, d] = dayMatch;
    const dt = new Date(Number(y), Number(m) - 1, Number(d), 0, 0, 0);
    return Number.isFinite(dt.getTime()) ? dt.toISOString() : null;
  }
  const fallback = Date.parse(val);
  return Number.isFinite(fallback) ? new Date(fallback).toISOString() : null;
}

/**
 * Pure-TS RFC-5545 .ics parser for zero-OAuth offline calendar imports
 * (Apple Calendar exports, Google Calendar .ics downloads, flight/hotel .ics invites).
 */
export function parseIcsEvents(icsText: string): StoredIcsEvent[] {
  // RFC-5545 line unfolding: CRLF/LF followed by single space or tab continues previous property.
  const unfolded = icsText.replace(/\r\n[ \t]|\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const events: StoredIcsEvent[] = [];
  let current: Partial<StoredIcsEvent> | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === 'BEGIN:VEVENT') {
      current = {};
      continue;
    }
    if (line === 'END:VEVENT') {
      if (current?.startIso) {
        const endIso =
          current.endIso ??
          new Date(Date.parse(current.startIso) + 3600_000).toISOString();
        events.push({
          id: current.id || `ics_${events.length + 1}`,
          summary: current.summary || 'Calendar Event',
          startIso: current.startIso,
          endIso,
          ...(current.location ? { location: current.location } : {}),
          ...(current.description ? { description: current.description } : {}),
        });
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const propKey = line.slice(0, colonIdx).split(';')[0]?.toUpperCase() ?? '';
    const propVal = line.slice(colonIdx + 1);

    if (propKey === 'UID') current.id = unescapeIcsValue(propVal);
    else if (propKey === 'SUMMARY') current.summary = unescapeIcsValue(propVal);
    else if (propKey === 'LOCATION') current.location = unescapeIcsValue(propVal);
    else if (propKey === 'DESCRIPTION') current.description = unescapeIcsValue(propVal);
    else if (propKey === 'DTSTART') current.startIso = parseIcsDate(propVal) ?? undefined;
    else if (propKey === 'DTEND') current.endIso = parseIcsDate(propVal) ?? undefined;
  }

  return events.sort((a, b) => Date.parse(a.startIso) - Date.parse(b.startIso));
}

export function filterProjectedIcsEvents(
  stored: readonly StoredIcsEvent[],
  timeMinIso: string,
  timeMaxIso: string,
  query?: string,
): ProjectedCalendarEvent[] {
  const minMs = Date.parse(timeMinIso) || 0;
  const maxMs = Date.parse(timeMaxIso) || Infinity;
  const q = (query ?? '').trim().toLowerCase();

  const matched = stored.filter((evt) => {
    const sMs = Date.parse(evt.startIso);
    if (!Number.isFinite(sMs) || sMs < minMs || sMs > maxMs) return false;
    if (q) {
      const hay = `${evt.summary} ${evt.location ?? ''} ${evt.description ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return projectCalendarEvents(
    matched.map((e) => ({
      id: e.id,
      summary: e.summary,
      location: e.location,
      start: { dateTime: e.startIso },
      end: { dateTime: e.endIso },
    })),
  );
}
