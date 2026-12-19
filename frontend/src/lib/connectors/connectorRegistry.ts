import { Capacitor } from '@capacitor/core';
import { connectorStore } from '@/lib/connectors/connectorStore';
import {
  executeCalendarAction,
  executeContactsAction,
  executeDriveAction,
  executeGmailAction,
  executeTasksAction,
} from '@/lib/connectors/googleConnector';
import { platformBridge } from '@/lib/platform/bridge';
import { telemetryStore } from '@/lib/telemetryStore';

export interface CapabilityDescriptor {
  id: string;
  service: string;
  action: string;
  summary: string;
  argsSpec: string;
  confirmRequired: boolean;
  keywords: string[];
}

export interface NormalizedConnectorCall {
  service: string;
  action: string;
  args: Record<string, unknown>;
}

const BUILTIN_CAPABILITIES: readonly CapabilityDescriptor[] = [
  {
    id: 'calendar.list',
    service: 'calendar',
    action: 'list',
    summary: 'Read upcoming bookings, meetings, and schedule from Google Calendar',
    argsSpec: '{ query?: string, days?: number }',
    confirmRequired: false,
    keywords: ['calendar', 'schedule', 'meeting', 'booking', 'events', 'agenda', 'tomorrow', 'week'],
  },
  {
    id: 'calendar.free_slots',
    service: 'calendar',
    action: 'free_slots',
    summary: 'Find open conflict-free time slots on a specific date in Google Calendar',
    argsSpec: '{ date?: string }',
    confirmRequired: false,
    keywords: ['free', 'availability', 'slot', 'conflict', 'open', 'calendar'],
  },
  {
    id: 'calendar.create',
    service: 'calendar',
    action: 'create',
    summary: 'Create a new event/meeting in Google Calendar (confirm-gated)',
    argsSpec: '{ title: string, when: string, location?: string, description?: string }',
    confirmRequired: true,
    keywords: ['calendar', 'book', 'schedule', 'create', 'add', 'invite', 'meeting'],
  },
  {
    id: 'calendar.update',
    service: 'calendar',
    action: 'update',
    summary: 'Reschedule, rename, or update an existing Google Calendar booking (confirm-gated)',
    argsSpec: '{ eventId?: string, title?: string, when?: string, location?: string }',
    confirmRequired: true,
    keywords: ['reschedule', 'move', 'edit', 'update', 'change', 'calendar', 'booking'],
  },
  {
    id: 'calendar.delete',
    service: 'calendar',
    action: 'delete',
    summary: 'Cancel/delete an event from Google Calendar by eventId (confirm-gated)',
    argsSpec: '{ eventId: string }',
    confirmRequired: true,
    keywords: ['delete', 'cancel', 'remove', 'calendar', 'meeting'],
  },
  {
    id: 'gmail.search',
    service: 'gmail',
    action: 'search',
    summary: 'Search Gmail inbox threads for flights, receipts, invoices, or senders',
    argsSpec: '{ query: string }',
    confirmRequired: false,
    keywords: ['gmail', 'email', 'inbox', 'mail', 'flight', 'booking', 'receipt', 'invoice', 'find'],
  },
  {
    id: 'gmail.read',
    service: 'gmail',
    action: 'read',
    summary: 'Read full plain-text content of an email by messageId',
    argsSpec: '{ messageId: string }',
    confirmRequired: false,
    keywords: ['gmail', 'email', 'read', 'open', 'body', 'message'],
  },
  {
    id: 'gmail.draft',
    service: 'gmail',
    action: 'draft',
    summary: 'Compose an email draft saved to Gmail Drafts or mailto (confirm-gated)',
    argsSpec: '{ to?: string, subject: string, body: string }',
    confirmRequired: true,
    keywords: ['email', 'gmail', 'draft', 'compose', 'reply', 'write', 'send'],
  },
  {
    id: 'tasks.list',
    service: 'tasks',
    action: 'list',
    summary: 'List open tasks from Google Tasks or offline tasks.md',
    argsSpec: '{}',
    confirmRequired: false,
    keywords: ['tasks', 'todo', 'checklist', 'reminders'],
  },
  {
    id: 'tasks.create',
    service: 'tasks',
    action: 'create',
    summary: 'Add a task to Google Tasks or offline tasks.md',
    argsSpec: '{ title: string, due?: string }',
    confirmRequired: false,
    keywords: ['task', 'todo', 'add', 'reminder'],
  },
  {
    id: 'tasks.complete',
    service: 'tasks',
    action: 'complete',
    summary: 'Mark a task complete in Google Tasks or offline tasks.md',
    argsSpec: '{ taskId?: string, title?: string }',
    confirmRequired: false,
    keywords: ['task', 'done', 'complete', 'check'],
  },
  {
    id: 'drive.search',
    service: 'drive',
    action: 'search',
    summary: 'Search Google Drive docs, sheets, and PDFs by name',
    argsSpec: '{ query: string }',
    confirmRequired: false,
    keywords: ['drive', 'google docs', 'sheets', 'files', 'document'],
  },
  {
    id: 'drive.read',
    service: 'drive',
    action: 'read',
    summary: 'Import & read a Google Doc/Sheet as text or CSV into Workspace',
    argsSpec: '{ fileId: string }',
    confirmRequired: false,
    keywords: ['drive', 'read', 'export', 'sheet', 'csv', 'doc'],
  },
  {
    id: 'contacts.search',
    service: 'contacts',
    action: 'search',
    summary: 'Find email addresses and phone numbers in Google Contacts',
    argsSpec: '{ query: string }',
    confirmRequired: false,
    keywords: ['contacts', 'person', 'phone', 'email', 'address'],
  },
  {
    id: 'weather.forecast',
    service: 'weather',
    action: 'forecast',
    summary: 'Get live weather & 3-day outlook for a city (no key required)',
    argsSpec: '{ location: string }',
    confirmRequired: false,
    keywords: ['weather', 'temperature', 'rain', 'forecast', 'climate'],
  },
  {
    id: 'timer.set',
    service: 'timer',
    action: 'set',
    summary: 'Start a live minute countdown timer & native Android Clock alarm',
    argsSpec: '{ minutes: number, label: string }',
    confirmRequired: false,
    keywords: ['timer', 'countdown', 'minutes', 'alarm'],
  },
  {
    id: 'maps.open',
    service: 'maps',
    action: 'open',
    summary: 'Open Google Maps for a place, address, or nearby search (confirm-gated)',
    argsSpec: '{ query: string }',
    confirmRequired: true,
    keywords: ['maps', 'directions', 'navigate', 'nearby', 'location', 'route'],
  },
  {
    id: 'whatsapp.draft',
    service: 'whatsapp',
    action: 'draft',
    summary: 'Prepare a WhatsApp message draft before launching WhatsApp (confirm-gated)',
    argsSpec: '{ message: string }',
    confirmRequired: true,
    keywords: ['whatsapp', 'message', 'text', 'chat'],
  },
  {
    id: 'upi.pay',
    service: 'upi',
    action: 'pay',
    summary: 'Prepare an INR UPI payment intent before opening a UPI app (confirm-gated)',
    argsSpec: '{ amount: number, note: string, upi_id?: string }',
    confirmRequired: true,
    keywords: ['upi', 'pay', 'payment', 'inr', 'money', 'split', 'transfer'],
  },
];

const WMO_WEATHER_CONDITIONS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Light rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Light snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  80: 'Rain showers',
  81: 'Moderate showers',
  82: 'Violent showers',
  95: 'Thunderstorm',
};

const GEOCODE_CACHE = new Map<
  string,
  { name: string; resolvedName: string; latitude: number; longitude: number }
>();

/** Builds the live built-in capability descriptor table. */
export function getAllCapabilityDescriptors(): CapabilityDescriptor[] {
  return [...BUILTIN_CAPABILITIES];
}

/**
 * Zero-RAM pure-TS BM25 lexical retriever returning top matching capabilities in <0.5ms.
 * Keeps the static prompt prefix fixed while finding built-in capabilities.
 */
export function discoverCapabilities(query: string, limit = 4): CapabilityDescriptor[] {
  const all = getAllCapabilityDescriptors();
  const qTerms = (query.toLowerCase().match(/[a-z0-9_]+/g) ?? []).filter((t) => t.length > 1);
  if (qTerms.length === 0) return all.slice(0, limit);

  const scored = all
    .map((item) => {
      const hay = `${item.service} ${item.action} ${item.summary} ${item.keywords.join(' ')}`.toLowerCase();
      let score = 0;
      for (const term of qTerms) {
        if (item.service.toLowerCase().includes(term)) score += 4;
        if (item.action.toLowerCase().includes(term)) score += 4;
        if (item.keywords.some((k) => k === term)) score += 3;
        if (hay.includes(term)) score += 1.5;
      }
      return { item, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map((s) => s.item);
}

/**
 * Generates an ultra-compact (~90 tokens) live connector cheat-sheet so the 1.57B model
 * routes directly on Turn 1 while keeping the static prompt prefix warm at ~650 tokens.
 */
export function getCompactConnectorCheatSheet(): string {
  const isOffline = telemetryStore.getState().isOffline;
  const isNative = Capacitor.isNativePlatform();
  const calMode = connectorStore.getConnectionMode();
  const hasCalendar = calMode !== 'none';
  const googleConnected = connectorStore.isGoogleConnected();

  if (!hasCalendar && !googleConnected) {
    const basic = isOffline
      ? 'tasks(list,create({title}),complete({taskId})), timer(set({minutes,label}))'
      : isNative
        ? 'tasks(list,create({title}),complete({taskId})), timer(set({minutes,label})), weather(forecast({location})), maps(open({query})), whatsapp(draft({message})), upi(pay({amount,note}))'
        : 'tasks(list,create({title}),complete({taskId})), timer(set({minutes,label})), weather(forecast({location})), maps(open({query}))';
    return `Connectors (call only if requested): ${basic}.`;
  }

  const lines: string[] = ['Connected services:'];
  if (calMode === 'ics') {
    lines.push('- calendar: list({days?,query?}), free_slots({date}), create({title,when,location?})');
  } else if (hasCalendar && !isOffline) {
    lines.push(
      '- calendar: list({days?,query?}), free_slots({date}), create({title,when,location?}), update({eventId,title?,when?,location?}), delete({eventId})',
    );
  }
  if (googleConnected && !isOffline) {
    lines.push('- gmail: search({query}), read({messageId}), draft({to?,subject,body})');
    lines.push('- drive: search({query}), read({fileId}) | contacts: search({query})');
  }

  lines.push('- tasks: list({}), create({title,due?}), complete({taskId})');
  lines.push(
    isOffline
      ? '- timer: set({minutes,label})'
      : isNative
        ? '- weather: forecast({location}) | timer: set({minutes,label}) | maps: open({query}) | whatsapp: draft({message}) | upi: pay({amount,note,upi_id?})'
        : '- weather: forecast({location}) | timer: set({minutes,label}) | maps: open({query})',
  );

  return lines.join('\n');
}

const SERVICE_ALIASES: Record<string, string> = {
  calendar: 'calendar',
  google_calendar: 'calendar',
  gcal: 'calendar',
  events: 'calendar',
  event: 'calendar',
  schedule: 'calendar',
  gmail: 'gmail',
  email: 'gmail',
  mail: 'gmail',
  google_mail: 'gmail',
  inbox: 'gmail',
  tasks: 'tasks',
  task: 'tasks',
  google_tasks: 'tasks',
  todo: 'tasks',
  todos: 'tasks',
  drive: 'drive',
  google_drive: 'drive',
  gdrive: 'drive',
  contacts: 'contacts',
  contact: 'contacts',
  people: 'contacts',
  weather: 'weather',
  open_weather: 'weather',
  wx: 'weather',
  timer: 'timer',
  countdown: 'timer',
  maps: 'maps',
  map: 'maps',
  google_maps: 'maps',
  directions: 'maps',
  whatsapp: 'whatsapp',
  wa: 'whatsapp',
  upi: 'upi',
  payment: 'upi',
  pay: 'upi',
};

/** Auto-heals slight SLM naming/nesting drifts before executing connectors or checking confirm gates. */
export function normalizeConnectorCall(rawArgs: Record<string, unknown>): NormalizedConnectorCall {
  let argsObj: Record<string, unknown> = {};
  if (rawArgs.args && typeof rawArgs.args === 'object' && !Array.isArray(rawArgs.args)) {
    argsObj = { ...(rawArgs.args as Record<string, unknown>) };
  } else if (typeof rawArgs.args === 'string') {
    try {
      const parsed = JSON.parse(rawArgs.args) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        argsObj = { ...(parsed as Record<string, unknown>) };
      }
    } catch {
      // Ignore invalid JSON string.
    }
  }

  // Merge any sibling fields model placed at top-level instead of inside `args`.
  for (const [key, val] of Object.entries(rawArgs)) {
    if (key !== 'service' && key !== 'action' && key !== 'args' && argsObj[key] === undefined) {
      argsObj[key] = val;
    }
  }

  const rawService = typeof rawArgs.service === 'string' ? rawArgs.service.trim().toLowerCase() : '';
  const rawActionOriginal = typeof rawArgs.action === 'string' ? rawArgs.action.trim() : '';
  const service = SERVICE_ALIASES[rawService] ?? rawService;
  let action = rawActionOriginal.toLowerCase();
  if (service === 'calendar') {
    if (
      /^(list|get|fetch|check|show|find|search)(_?(events?|bookings?|calendar|agenda))?$/.test(action) ||
      /^(bookings?|events?|agenda)$/.test(action) ||
      !action
    ) {
      action = 'list';
    } else if (/^(free_?slots?|find_?free_?slots?|check_?availability|slots?|availability)$/.test(action)) {
      action = 'free_slots';
    } else if (/^(create|add|new|book|schedule|make)(_?event)?$/.test(action)) {
      action = 'create';
    } else if (/^(update|edit|move|reschedule|change|patch|modify)(_?event)?$/.test(action)) {
      action = 'update';
    } else if (/^(delete|remove|cancel)(_?event)?$/.test(action)) {
      action = 'delete';
    }
  } else if (service === 'gmail') {
    if (/^(search|list|find|check|query)(_?(emails?|messages?|mail|inbox))?$/.test(action) || !action) {
      action = 'search';
    } else if (/^(read|get|open|fetch|view)(_?(email|message|thread))?$/.test(action)) {
      action = 'read';
    } else if (/^(draft|write|compose|send|create|reply)(_?(email|draft|message))?$/.test(action)) {
      action = 'draft';
    }
  } else if (service === 'tasks') {
    if (/^(list|get|show|find)(_?tasks?)?$/.test(action) || !action) action = 'list';
    else if (/^(create|add|new)(_?task)?$/.test(action)) action = 'create';
    else if (/^(complete|done|check|finish|mark)(_?task)?$/.test(action)) action = 'complete';
  } else if (service === 'drive') {
    if (/^(search|list|find|get)(_?(files?|docs?))?$/.test(action) || !action) action = 'search';
    else if (/^(read|open|export|fetch)(_?(file|doc))?$/.test(action)) action = 'read';
  } else if (service === 'weather') {
    action = 'forecast';
  } else if (service === 'timer') {
    action = 'set';
  } else if (service === 'maps') {
    action = 'open';
  } else if (service === 'whatsapp') {
    action = 'draft';
  } else if (service === 'upi') {
    action = 'pay';
  }

  return { service, action, args: argsObj };
}

/** Determines per-action whether a connector call must pause cleanly for human approval. */
export function isConnectorConfirmationRequired(rawArgs: Record<string, unknown>): boolean {
  const { service, action } = normalizeConnectorCall(rawArgs);
  if (service === 'calendar') return action === 'create' || action === 'update' || action === 'delete';
  if (service === 'gmail') return action === 'draft';
  if (service === 'whatsapp' || service === 'upi' || service === 'maps') return true;
  if (service === 'tasks') {
    return (
      connectorStore.getState().confirmTasksMutation &&
      (action === 'create' || action === 'complete')
    );
  }
  return false;
}

async function runWeatherForecast(
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const location = String(args.location ?? args.city ?? args.query ?? '').trim();
  if (!location) throw new Error('Provide city or place name.');
  if (telemetryStore.getState().isOffline) {
    throw new Error('Cannot check live weather while offline.');
  }

  const cacheKey = location.toLowerCase();
  let place = GEOCODE_CACHE.get(cacheKey);
  if (!place) {
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      location,
    )}&count=1&language=en&format=json`;
    const geoRes = await fetch(geoUrl, { signal });
    if (!geoRes.ok) throw new Error(`Geocoding HTTP ${geoRes.status}`);
    const geoData = (await geoRes.json()) as {
      results?: Array<{
        name?: string;
        admin1?: string;
        country?: string;
        latitude?: number;
        longitude?: number;
      }>;
    };
    const hit = geoData.results?.[0];
    if (!hit || hit.latitude === undefined || hit.longitude === undefined) {
      throw new Error(`No coordinates found for "${location}".`);
    }
    place = {
      name: hit.name ?? location,
      resolvedName: [hit.name, hit.admin1, hit.country].filter(Boolean).join(', '),
      latitude: hit.latitude,
      longitude: hit.longitude,
    };
    if (GEOCODE_CACHE.size >= 50) {
      const oldest = GEOCODE_CACHE.keys().next().value;
      if (oldest) GEOCODE_CACHE.delete(oldest);
    }
    GEOCODE_CACHE.set(cacheKey, place);
  }

  const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=3&timezone=auto`;
  const wxRes = await fetch(wxUrl, { signal });
  if (!wxRes.ok) throw new Error(`Weather HTTP ${wxRes.status}`);
  const wxData = (await wxRes.json()) as {
    current?: {
      temperature_2m?: number;
      apparent_temperature?: number;
      relative_humidity_2m?: number;
      wind_speed_10m?: number;
      weather_code?: number;
    };
    daily?: {
      time?: string[];
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
      precipitation_probability_max?: number[];
    };
  };

  const cur = wxData.current ?? {};
  const cond =
    cur.weather_code !== undefined
      ? (WMO_WEATHER_CONDITIONS[cur.weather_code] ?? `Code ${cur.weather_code}`)
      : 'Unknown';
  const forecast = (wxData.daily?.time ?? []).map((date, idx) => ({
    date,
    minC: wxData.daily?.temperature_2m_min?.[idx],
    maxC: wxData.daily?.temperature_2m_max?.[idx],
    rainPct: wxData.daily?.precipitation_probability_max?.[idx],
  }));

  return {
    ok: true,
    service: 'weather',
    action: 'forecast',
    status: `${place.name}: ${cur.temperature_2m ?? '--'}°C (${cond})`,
    location: place.resolvedName,
    current: {
      tempC: cur.temperature_2m,
      feelsC: cur.apparent_temperature,
      humidityPct: cur.relative_humidity_2m,
      windKmh: cur.wind_speed_10m,
      cond,
    },
    forecast,
  };
}

/** Dispatches a normalized connector call across Google APIs and phone intents. */
export async function executeConnectorAction(
  rawArgs: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const { service, action, args } = normalizeConnectorCall(rawArgs);
  if (!service) {
    throw new Error('Missing connector service (e.g. calendar, gmail, tasks, weather, maps).');
  }

  if (service === 'calendar') return executeCalendarAction(action, args, signal);
  if (service === 'gmail') return executeGmailAction(action, args, signal);
  if (service === 'tasks') return executeTasksAction(action, args, signal);
  if (service === 'drive') return executeDriveAction(action, args, signal);
  if (service === 'contacts') return executeContactsAction(action, args, signal);
  if (service === 'weather') return runWeatherForecast(args, signal);

  if (service === 'timer') {
    const rawDuration = args.minutes ?? args.duration ?? args.mins ?? args.min ?? args.time;
    const rawSec = rawDuration === undefined ? args.seconds ?? args.secs : undefined;
    const parsedMinutes =
      rawDuration !== undefined
        ? Number.parseFloat(String(rawDuration))
        : rawSec !== undefined
          ? Number.parseFloat(String(rawSec)) / 60
          : 1;
    const minutes = Number.isFinite(parsedMinutes) && parsedMinutes > 0 ? parsedMinutes : 1;
    const rawLabel = args.label ?? args.name ?? args.title ?? args.message;
    const label = typeof rawLabel === 'string' && rawLabel.trim() ? rawLabel.trim() : 'Timer';
    const { endsAt, ...rest } = await platformBridge.scheduleTimer(minutes, label);
    const endsAtTime = new Date(endsAt).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });
    return {
      ...rest,
      service: 'timer',
      action: 'set',
      endsAtTime,
      status: `${minutes}m timer "${label}" running until ${endsAtTime}`,
    };
  }

  if (service === 'maps') {
    const query = typeof args.query === 'string' ? args.query : String(args.location ?? '');
    const res = await platformBridge.openMaps(query);
    return { ...res, service: 'maps', action: 'open' };
  }

  if (service === 'whatsapp') {
    const msg = typeof args.message === 'string' ? args.message : String(args.text ?? '');
    const res = await platformBridge.openWhatsApp(msg);
    return { ...res, service: 'whatsapp', action: 'draft' };
  }

  if (service === 'upi') {
    const amount = Number(args.amount);
    const note = typeof args.note === 'string' ? args.note : '';
    const upiId = typeof args.upi_id === 'string' ? args.upi_id.trim() || undefined : undefined;
    const res = await platformBridge.createUpiPayment(amount, note, upiId);
    return { ...res, service: 'upi', action: 'pay' };
  }

  if (service.startsWith('mcp:')) {
    throw new Error('MCP is disabled.');
  }

  const hints = discoverCapabilities(`${service} ${action}`, 3).map((d) => ({
    service: d.service,
    action: d.action,
    argsSpec: d.argsSpec,
  }));
  throw new Error(
    `Unknown connector "${service}.${action}". Did you mean: ${JSON.stringify(hints)}`,
  );
}
