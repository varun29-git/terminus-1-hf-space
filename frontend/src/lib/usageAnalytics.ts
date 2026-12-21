// First-party random browser IDs, never fingerprints, chat text or document data.
const VISITOR_KEY = 'ci_usage_browser_v1';
const SESSION_KEY = 'ci_usage_session_v1';
const OPT_OUT = 'ci_usage_opt_out_v1';
const turns = new Map<string, string>();
const uuid = () => crypto.randomUUID().replaceAll('-', '');
let memoryVisitor = uuid();
let memorySession = uuid();
let memoryLast = Date.now();

export const isHostedUsage = () =>
  typeof window !== 'undefined' && window.location.hostname === 'salvor-hardin-terminus-1.hf.space';

export function usageAllowed(): boolean {
  if (!isHostedUsage() || navigator.doNotTrack === '1' ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return false;
  try { return localStorage.getItem(OPT_OUT) !== '1'; } catch { return true; }
}

export function setUsageAllowed(allowed: boolean): void {
  try {
    localStorage.setItem(OPT_OUT, allowed ? '0' : '1');
    if (!allowed) { localStorage.removeItem(VISITOR_KEY); sessionStorage.removeItem(SESSION_KEY); }
  } catch { /* Private mode: the current page still honors the in-memory switch. */ }
  memoryOptOut = !allowed;
  if (allowed) startUsage();
}
let memoryOptOut = false;

function identity(): Record<string, string> {
  const now = Date.now();
  try {
    const visitor = JSON.parse(localStorage.getItem(VISITOR_KEY) || 'null');
    if (visitor && /^[a-f0-9]{32}$/.test(visitor.id) && visitor.expires > now) memoryVisitor = visitor.id;
    else {
      memoryVisitor = uuid();
      localStorage.setItem(VISITOR_KEY, JSON.stringify({ id: memoryVisitor, expires: now + 35 * 86400000 }));
    }
    const session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    if (session && /^[a-f0-9]{32}$/.test(session.id) && now - session.last < 1800000) memorySession = session.id;
    else memorySession = uuid();
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: memorySession, last: now }));
  } catch {
    if (now - memoryLast > 1800000) memorySession = uuid();
  }
  memoryLast = now;
  return { 'X-CI-Visitor': memoryVisitor, 'X-CI-Session': memorySession };
}

export function usageTurnId(messageId?: string): string {
  if (!messageId) return uuid();
  if (!turns.has(messageId)) {
    if (turns.size >= 500) turns.delete(turns.keys().next().value!);
    turns.set(messageId, uuid());
  }
  return turns.get(messageId)!;
}

export function usageHeaders(url: string, purpose: 'chat' | 'warmup', turn?: string): Record<string, string> {
  if (!isHostedUsage()) return {};
  try { if (new URL(url, window.location.origin).origin !== window.location.origin) return {}; }
  catch { return {}; }
  if (!usageAllowed() || memoryOptOut) return { 'X-CI-Usage-Opt-Out': '1' };
  if (purpose === 'warmup') return { 'X-CI-Usage-Purpose': purpose };
  return { ...identity(), 'X-CI-Usage-Purpose': purpose, ...(turn ? { 'X-CI-Turn': turn } : {}) };
}

export function startUsage(): void {
  if (!usageAllowed() || memoryOptOut) return;
  const eventId = uuid();
  const headers = { 'Content-Type': 'application/json', ...usageHeaders(window.location.href, 'chat') };
  async function send(attempt = 0): Promise<void> {
    if (!usageAllowed() || memoryOptOut) return;
    try {
      const result = await fetch('/api/usage/visit', {
        method: 'POST', headers, body: JSON.stringify({ event_id: eventId }),
        keepalive: true, signal: AbortSignal.timeout(12000),
      });
      if (result.ok || (result.status >= 400 && result.status < 500)) return;
    } catch { /* Bounded retries use the same event ID and cannot inflate visits. */ }
    if (attempt < 2) window.setTimeout(() => void send(attempt + 1), 15000 * (attempt + 1));
  }
  if (document.visibilityState === 'hidden') {
    document.addEventListener('visibilitychange', function visible() {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', visible);
      void send();
    });
  } else void send();
}
