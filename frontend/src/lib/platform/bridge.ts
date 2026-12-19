import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { AndroidIntentLauncher } from '@capawesome/capacitor-android-intent-launcher';

export interface ActiveTimer {
  timerId: string;
  label: string;
  minutes: number;
  startedAt: number;
  endsAt: number;
  status: 'running' | 'completed' | 'cancelled';
}

export interface TimerBridgeResult {
  ok: boolean;
  status: string;
  timerId: string;
  minutes: number;
  label: string;
  endsAt: number;
  durationMs: number;
  error?: string;
}

export interface WhatsAppBridgeResult {
  ok: boolean;
  status: string;
  url: string;
  message: string;
  durationMs: number;
  error?: string;
}

export interface UpiBridgeResult {
  ok: boolean;
  status: string;
  upiUri: string;
  url: string;
  amount: number;
  note: string;
  durationMs: number;
  error?: string;
}

export interface MapsBridgeResult {
  ok: boolean;
  status: string;
  query: string;
  url: string;
  durationMs: number;
  error?: string;
}

export interface CalendarEventBridgeResult {
  ok: boolean;
  status: string;
  title: string;
  startIso: string;
  endIso: string;
  url: string;
  durationMs: number;
  error?: string;
}

export interface EmailDraftBridgeResult {
  ok: boolean;
  status: string;
  to: string;
  subject: string;
  url: string;
  durationMs: number;
  error?: string;
}

function formatIcsDateUtc(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** Parses ISO datetimes as well as relative phrases like "tomorrow 10am" into local epoch ms. */
export function parseFlexibleDateTime(raw: string): number {
  const clean = raw.trim();
  if (!clean) return NaN;
  const direct = Date.parse(clean);
  if (Number.isFinite(direct)) return direct;

  const base = new Date();
  const lower = clean.toLowerCase();
  if (lower.includes('tomorrow')) {
    base.setDate(base.getDate() + 1);
  }
  const timeMatch = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const minute = timeMatch[2] ? Number(timeMatch[2]) : 0;
    const meridiem = timeMatch[3];
    if (meridiem === 'pm' && hour < 12) hour += 12;
    else if (meridiem === 'am' && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      base.setHours(hour, minute, 0, 0);
      return base.getTime();
    }
  }
  return NaN;
}

type TimerListener = (timers: ReadonlyMap<string, ActiveTimer>) => void;

const activeTimers = new Map<string, ActiveTimer>();
const timerHandles = new Map<string, ReturnType<typeof setTimeout>>();
const timerListeners = new Set<TimerListener>();
let timerSnapshot: ReadonlyMap<string, ActiveTimer> = new Map();

type BackDismissHandler = () => boolean | void;
const backDismissStack: Array<{ id: number; handler: BackDismissHandler }> = [];
let nextBackHandlerId = 1;

/** Registers a dismiss handler for Android hardware back-button LIFO handling. */
export function registerBackDismissHandler(handler: BackDismissHandler): () => void {
  const id = nextBackHandlerId++;
  backDismissStack.push({ id, handler });
  return () => {
    const idx = backDismissStack.findIndex((item) => item.id === id);
    if (idx !== -1) backDismissStack.splice(idx, 1);
  };
}

/** Invokes the topmost registered overlay/drawer dismiss handler, if any. */
export function dismissTopOverlay(): boolean {
  for (let i = backDismissStack.length - 1; i >= 0; i -= 1) {
    const entry = backDismissStack[i];
    if (!entry) continue;
    const handled = entry.handler();
    if (handled !== false) return true;
  }
  return false;
}

function notifyTimers() {
  timerSnapshot = new Map(activeTimers);
  for (const listener of timerListeners) {
    listener(timerSnapshot);
  }
}

function playCompletionTone() {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
    setTimeout(() => void ctx.close().catch(() => undefined), 750);
  } catch {
    // Ignore autoplay / audio-context errors when tab lacks gesture
  }
}

function notifyTimerDone(label: string, minutes: number) {
  playCompletionTone();
  if (typeof Notification === 'undefined') return;
  if (Notification.permission === 'granted') {
    new Notification(`Timer complete: ${label}`, {
      body: `${minutes} minute countdown finished.`,
    });
  }
}

export const timerStore = {
  getSnapshot: (): ReadonlyMap<string, ActiveTimer> => timerSnapshot,
  subscribe: (listener: TimerListener): (() => void) => {
    timerListeners.add(listener);
    return () => {
      timerListeners.delete(listener);
    };
  },
  cancel(timerId: string): boolean {
    const existing = activeTimers.get(timerId);
    if (!existing || existing.status !== 'running') return false;
    const handle = timerHandles.get(timerId);
    if (handle !== undefined) {
      clearTimeout(handle);
      timerHandles.delete(timerId);
    }
    activeTimers.set(timerId, { ...existing, status: 'cancelled' });
    notifyTimers();
    return true;
  },
  clearAll(): void {
    for (const handle of timerHandles.values()) {
      clearTimeout(handle);
    }
    timerHandles.clear();
    activeTimers.clear();
    notifyTimers();
  },
};

export function useActiveTimers(): ReadonlyMap<string, ActiveTimer> {
  return useSyncExternalStore(
    timerStore.subscribe,
    timerStore.getSnapshot,
    timerStore.getSnapshot,
  );
}

function getAndroidIntentLauncher(): Pick<
  typeof AndroidIntentLauncher,
  'canResolveActivity' | 'startActivity'
> {
  const globalCap = (
    globalThis as {
      Capacitor?: {
        Plugins?: {
          AndroidIntentLauncher?: Pick<
            typeof AndroidIntentLauncher,
            'canResolveActivity' | 'startActivity'
          >;
        };
      };
    }
  ).Capacitor;
  const plugin = globalCap?.Plugins?.AndroidIntentLauncher;
  if (plugin && typeof plugin.canResolveActivity === 'function' && typeof plugin.startActivity === 'function') {
    return plugin;
  }
  return AndroidIntentLauncher;
}

export const platformBridge = {
  isNative(): boolean {
    return Capacitor.isNativePlatform();
  },

  async setTimer(minutes: number, label: string): Promise<TimerBridgeResult> {
    const start = performance.now();
    const lengthSeconds = Math.max(1, Math.round(minutes * 60));
    const delayMs = lengthSeconds * 1000;
    const startedAt = Date.now();
    const endsAt = startedAt + delayMs;
    const timerId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `timer_${crypto.randomUUID().slice(0, 8)}`
        : `timer_${Math.random().toString(36).slice(2, 10)}`;

    if (this.isNative()) {
      try {
        const intentLauncher = getAndroidIntentLauncher();
        const intentOptions = {
          action: 'android.intent.action.SET_TIMER',
          extras: {
            'android.intent.extra.alarm.LENGTH': lengthSeconds,
            'android.intent.extra.alarm.MESSAGE': label,
            'android.intent.extra.alarm.SKIP_UI': false,
          },
        };
        const { canResolve } = await intentLauncher.canResolveActivity(intentOptions);
        if (!canResolve) {
          return {
            ok: false,
            status: 'No Clock/Timer app found on this device.',
            error: 'No Clock/Timer app found on this device.',
            timerId,
            minutes,
            label,
            endsAt,
            durationMs: Math.max(1, Math.round(performance.now() - start)),
          };
        }
        await intentLauncher.startActivity(intentOptions);
        activeTimers.set(timerId, {
          timerId,
          label,
          minutes,
          startedAt,
          endsAt,
          status: 'running',
        });
        notifyTimers();
        return {
          ok: true,
          status: 'Native Clock timer launched',
          timerId,
          minutes,
          label,
          endsAt,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to launch native Clock timer.';
        return {
          ok: false,
          status: msg,
          error: msg,
          timerId,
          minutes,
          label,
          endsAt,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      }
    }

    console.info('[platformBridge] Simulated timer:', { minutes, lengthSeconds, label });
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => undefined);
    }

    activeTimers.set(timerId, {
      timerId,
      label,
      minutes,
      startedAt,
      endsAt,
      status: 'running',
    });

    const handle = setTimeout(() => {
      timerHandles.delete(timerId);
      const current = activeTimers.get(timerId);
      if (current && current.status === 'running') {
        activeTimers.set(timerId, { ...current, status: 'completed' });
        notifyTimers();
        notifyTimerDone(label, minutes);
      }
    }, Math.min(delayMs, 2_147_483_647));

    timerHandles.set(timerId, handle);
    notifyTimers();

    const durationMs = Math.max(1, Math.round(performance.now() - start));
    return {
      ok: true,
      status: 'Timer started',
      timerId,
      minutes,
      label,
      endsAt,
      durationMs,
    };
  },

  async scheduleTimer(minutes: number, label: string): Promise<TimerBridgeResult> {
    return this.setTimer(minutes, label);
  },

  async openWhatsApp(message: string): Promise<WhatsAppBridgeResult> {
    const start = performance.now();
    const url = `https://wa.me/?text=${encodeURIComponent(message)}`;

    if (this.isNative()) {
      try {
        const intentLauncher = getAndroidIntentLauncher();
        const intentOptions = {
          action: 'android.intent.action.SEND',
          type: 'text/plain',
          packageName: 'com.whatsapp',
          extras: {
            'android.intent.extra.TEXT': message,
          },
        };
        const { canResolve } = await intentLauncher.canResolveActivity(intentOptions);
        if (!canResolve) {
          return {
            ok: false,
            status: 'WhatsApp not installed',
            error: 'WhatsApp is not installed on this device.',
            url,
            message,
            durationMs: Math.max(1, Math.round(performance.now() - start)),
          };
        }
        await intentLauncher.startActivity(intentOptions);
        return {
          ok: true,
          status: 'Opened WhatsApp draft',
          url,
          message,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      } catch {
        return {
          ok: false,
          status: 'WhatsApp not installed',
          error: 'WhatsApp is not installed on this device.',
          url,
          message,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      }
    }

    let launched = false;
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      launched = win !== null;
    }

    const durationMs = Math.max(1, Math.round(performance.now() - start));
    return {
      ok: launched,
      status: launched
        ? 'Opened WhatsApp draft'
        : 'Browser blocked popup — use the WhatsApp link below',
      url,
      message,
      durationMs,
    };
  },

  async createUpiPayment(
    amount: number,
    note: string,
    vpa?: string,
  ): Promise<UpiBridgeResult> {
    const start = performance.now();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return {
        ok: false,
        status: 'Invalid UPI amount',
        error: 'Payment amount must be a positive number.',
        upiUri: '',
        url: '',
        amount: 0,
        note,
        durationMs: 1,
      };
    }

    const cleanNote = note.trim() || 'Compact Demo';
    const upiUri = `upi://pay?pa=${encodeURIComponent(vpa || 'demo@upi')}&pn=${encodeURIComponent('Compact Demo')}&am=${numericAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(cleanNote)}`;

    if (this.isNative()) {
      try {
        const intentLauncher = getAndroidIntentLauncher();
        const intentOptions = {
          action: 'android.intent.action.VIEW',
          dataUri: upiUri,
        };
        const { canResolve } = await intentLauncher.canResolveActivity(intentOptions);
        if (!canResolve) {
          return {
            ok: false,
            status: 'No UPI app found',
            error: 'No UPI app found on this device.',
            upiUri,
            url: upiUri,
            amount: numericAmount,
            note: cleanNote,
            durationMs: Math.max(1, Math.round(performance.now() - start)),
          };
        }
        await intentLauncher.startActivity(intentOptions);
        return {
          ok: true,
          status: `Opened UPI app chooser for ₹${numericAmount.toFixed(2)}`,
          upiUri,
          url: upiUri,
          amount: numericAmount,
          note: cleanNote,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      } catch {
        return {
          ok: false,
          status: 'No UPI app found',
          error: 'No UPI app found on this device.',
          upiUri,
          url: upiUri,
          amount: numericAmount,
          note: cleanNote,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      }
    }

    console.info('[platformBridge] Simulated UPI Intent:', {
      amount: numericAmount.toFixed(2),
      note: cleanNote,
      upiUri,
    });
    return {
      ok: true,
      status: `Prepared UPI payment of ₹${numericAmount.toFixed(2)}`,
      upiUri,
      url: upiUri,
      amount: numericAmount,
      note: cleanNote,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
    };
  },

  async openMaps(query: string): Promise<MapsBridgeResult> {
    const start = performance.now();
    const cleanQuery = query.trim();
    const webUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanQuery)}`;
    const geoUri = `geo:0,0?q=${encodeURIComponent(cleanQuery)}`;

    if (!cleanQuery) {
      return {
        ok: false,
        status: 'Missing location or place query',
        error: 'Provide a place, address, or search query for Maps.',
        query: cleanQuery,
        url: webUrl,
        durationMs: 1,
      };
    }

    if (this.isNative()) {
      try {
        const intentLauncher = getAndroidIntentLauncher();
        for (const dataUri of [geoUri, webUrl]) {
          const intentOptions = {
            action: 'android.intent.action.VIEW',
            dataUri,
          };
          const { canResolve } = await intentLauncher.canResolveActivity(intentOptions);
          if (canResolve) {
            await intentLauncher.startActivity(intentOptions);
            return {
              ok: true,
              status: `Opened Maps for "${cleanQuery}"`,
              query: cleanQuery,
              url: webUrl,
              durationMs: Math.max(1, Math.round(performance.now() - start)),
            };
          }
        }
        return {
          ok: false,
          status: 'No Maps or browser app found',
          error: 'No Maps or browser app is available on this device.',
          query: cleanQuery,
          url: webUrl,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      } catch {
        return {
          ok: false,
          status: 'Unable to open Maps',
          error: 'Unable to launch Maps on this device.',
          query: cleanQuery,
          url: webUrl,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      }
    }

    let launched = false;
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      const win = window.open(webUrl, '_blank', 'noopener,noreferrer');
      launched = win !== null;
    }

    return {
      ok: launched,
      status: launched
        ? `Opened Maps for "${cleanQuery}"`
        : 'Browser blocked popup — use the Maps link below',
      query: cleanQuery,
      url: webUrl,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
    };
  },

  async addCalendarEvent(options: {
    title: string;
    startIso: string;
    endIso?: string;
    location?: string;
    description?: string;
  }): Promise<CalendarEventBridgeResult> {
    const start = performance.now();
    const title = options.title.trim() || 'New Event';
    const parsedStart = parseFlexibleDateTime(options.startIso);
    const startMs = Number.isFinite(parsedStart) ? parsedStart : Date.now() + 3600_000;
    const parsedEnd = options.endIso ? parseFlexibleDateTime(options.endIso) : NaN;
    const endMs = Number.isFinite(parsedEnd) && parsedEnd > startMs ? parsedEnd : startMs + 3600_000;
    const location = options.location?.trim() ?? '';
    const description = options.description?.trim() ?? '';
    const startIso = new Date(startMs).toISOString();
    const endIso = new Date(endMs).toISOString();

    const startCal = formatIcsDateUtc(startMs);
    const endCal = formatIcsDateUtc(endMs);
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: title,
      dates: `${startCal}/${endCal}`,
      ...(location ? { location } : {}),
      ...(description ? { details: description } : {}),
    });
    const googleCalendarUrl = `https://calendar.google.com/calendar/render?${params.toString()}`;

    if (this.isNative()) {
      try {
        const intentLauncher = getAndroidIntentLauncher();
        const insertOptions = {
          action: 'android.intent.action.INSERT',
          dataUri: 'content://com.android.calendar/events',
          extras: {
            title,
            beginTime: startMs,
            endTime: endMs,
            ...(location ? { eventLocation: location } : {}),
            ...(description ? { description } : {}),
          },
        };
        const { canResolve } = await intentLauncher.canResolveActivity(insertOptions);
        if (canResolve) {
          await intentLauncher.startActivity(insertOptions);
          return {
            ok: true,
            status: `Opened Calendar for "${title}"`,
            title,
            startIso,
            endIso,
            url: googleCalendarUrl,
            durationMs: Math.max(1, Math.round(performance.now() - start)),
          };
        }
        const webOptions = {
          action: 'android.intent.action.VIEW',
          dataUri: googleCalendarUrl,
        };
        const { canResolve: canWeb } = await intentLauncher.canResolveActivity(webOptions);
        if (canWeb) {
          await intentLauncher.startActivity(webOptions);
          return {
            ok: true,
            status: `Opened Calendar link for "${title}"`,
            title,
            startIso,
            endIso,
            url: googleCalendarUrl,
            durationMs: Math.max(1, Math.round(performance.now() - start)),
          };
        }
      } catch {
        // Fall through to clean browser/ICS export fallback.
      }
    }

    // Mac / Browser: download `.ics` invite directly (opens natively in Apple Calendar) alongside Google Calendar link.
    if (typeof document !== 'undefined') {
      const icsLines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Terminus 1//Cowork//EN',
        'BEGIN:VEVENT',
        `UID:${Date.now()}@terminus.local`,
        `DTSTAMP:${formatIcsDateUtc(Date.now())}`,
        `DTSTART:${startCal}`,
        `DTEND:${endCal}`,
        `SUMMARY:${escapeIcsText(title)}`,
        ...(location ? [`LOCATION:${escapeIcsText(location)}`] : []),
        ...(description ? [`DESCRIPTION:${escapeIcsText(description)}`] : []),
        'END:VEVENT',
        'END:VCALENDAR',
      ];
      const blob = new Blob([icsLines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'event'}.ics`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    return {
      ok: true,
      status: `Downloaded calendar invite for "${title}"`,
      title,
      startIso,
      endIso,
      url: googleCalendarUrl,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
    };
  },

  async draftEmail(options: {
    to?: string;
    subject: string;
    body: string;
  }): Promise<EmailDraftBridgeResult> {
    const start = performance.now();
    const to = options.to?.trim() ?? '';
    const subject = options.subject.trim() || 'Follow-up';
    const body = options.body.trim();
    const query = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    const mailtoUrl = `mailto:${to ? encodeURIComponent(to) : ''}?${query}`;

    if (this.isNative()) {
      try {
        const intentLauncher = getAndroidIntentLauncher();
        for (const action of ['android.intent.action.SENDTO', 'android.intent.action.VIEW']) {
          const intentOptions = { action, dataUri: mailtoUrl };
          const { canResolve } = await intentLauncher.canResolveActivity(intentOptions);
          if (canResolve) {
            await intentLauncher.startActivity(intentOptions);
            return {
              ok: true,
              status: `Opened mail draft "${subject}"`,
              to,
              subject,
              url: mailtoUrl,
              durationMs: Math.max(1, Math.round(performance.now() - start)),
            };
          }
        }
        return {
          ok: false,
          status: 'No email app found',
          error: 'No email app is configured on this device.',
          to,
          subject,
          url: mailtoUrl,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      } catch {
        return {
          ok: false,
          status: 'Unable to open email client',
          error: 'Unable to launch email draft on this device.',
          to,
          subject,
          url: mailtoUrl,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      }
    }

    if (typeof document !== 'undefined') {
      const a = document.createElement('a');
      a.href = mailtoUrl;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }

    return {
      ok: true,
      status: `Opened mail draft "${subject}"`,
      to,
      subject,
      url: mailtoUrl,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
    };
  },
};
