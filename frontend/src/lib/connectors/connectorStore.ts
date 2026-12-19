import { useSyncExternalStore } from 'react';
import { parseIcsEvents, type StoredIcsEvent } from '@/lib/connectors/icsParser';
import {
  syncMcpServerTools,
  type McpServerConfig,
} from '@/lib/connectors/mcpClient';

export const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
] as const;

export type GoogleAuthMode = 'none' | 'oauth' | 'bridge' | 'ics';

export interface GoogleConnectionState {
  clientId: string;
  accessToken: string;
  expiresAt: number | null;
  accountEmail: string | null;
  bridgeUrl: string;
  bridgeSecret: string;
  importedCalendarName: string | null;
  importedEvents: StoredIcsEvent[];
  lastError: string | null;
}

export interface ConnectorsState {
  google: GoogleConnectionState;
  mcpServers: McpServerConfig[];
  confirmTasksMutation: boolean;
}

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GoogleIdentityGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (resp: GoogleTokenResponse) => void;
        error_callback?: (err: { type?: string; message?: string }) => void;
      }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
      revoke?: (token: string, done?: () => void) => void;
    };
  };
}

const CONNECTORS_STORAGE_KEY = 'ci_connectors_state_v1';
const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
let gisLoadPromise: Promise<void> | null = null;

function generateBridgeSecret(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ci_bridge_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `ci_bridge_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

export function getBundledGoogleClientId(): string {
  try {
    const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
    return typeof metaEnv?.VITE_GOOGLE_CLIENT_ID === 'string'
      ? metaEnv.VITE_GOOGLE_CLIENT_ID.trim()
      : '';
  } catch {
    return '';
  }
}

function createDefaultConnectorsState(): ConnectorsState {
  return {
    google: {
      clientId: getBundledGoogleClientId(),
      accessToken: '',
      expiresAt: null,
      accountEmail: null,
      bridgeUrl: '',
      bridgeSecret: generateBridgeSecret(),
      importedCalendarName: null,
      importedEvents: [],
      lastError: null,
    },
    mcpServers: [],
    confirmTasksMutation: false,
  };
}

function loadInitialConnectorsState(): ConnectorsState {
  const defaults = createDefaultConnectorsState();
  if (typeof localStorage === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(CONNECTORS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ConnectorsState>;
    const savedClientId = typeof parsed.google?.clientId === 'string' ? parsed.google.clientId : '';
    return {
      google: {
        clientId: savedClientId || defaults.google.clientId,
        accessToken: typeof parsed.google?.accessToken === 'string' ? parsed.google.accessToken : '',
        expiresAt: typeof parsed.google?.expiresAt === 'number' ? parsed.google.expiresAt : null,
        accountEmail:
          typeof parsed.google?.accountEmail === 'string' ? parsed.google.accountEmail : null,
        bridgeUrl: typeof parsed.google?.bridgeUrl === 'string' ? parsed.google.bridgeUrl : '',
        bridgeSecret:
          typeof parsed.google?.bridgeSecret === 'string' && parsed.google.bridgeSecret.trim()
            ? parsed.google.bridgeSecret
            : defaults.google.bridgeSecret,
        importedCalendarName:
          typeof parsed.google?.importedCalendarName === 'string'
            ? parsed.google.importedCalendarName
            : null,
        importedEvents: Array.isArray(parsed.google?.importedEvents)
          ? parsed.google.importedEvents
          : [],
        lastError: null,
      },
      mcpServers: Array.isArray(parsed.mcpServers)
        ? parsed.mcpServers.filter(
            (s): s is McpServerConfig =>
              Boolean(s && typeof s.id === 'string' && typeof s.url === 'string'),
          )
        : [],
      confirmTasksMutation: Boolean(parsed.confirmTasksMutation),
    };
  } catch {
    return defaults;
  }
}

function persistConnectorsState(state: ConnectorsState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CONNECTORS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues.
  }
}

function ensureGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google OAuth requires a browser context.'));
  }
  const g = (window as unknown as { google?: GoogleIdentityGlobal }).google;
  if (g?.accounts?.oauth2?.initTokenClient) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Failed to load Google Identity Services (check internet connection).'));
    };
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

function slugifyServerId(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  return clean || `srv_${Date.now().toString(36).slice(-4)}`;
}

class ConnectorStore {
  private state: ConnectorsState = loadInitialConnectorsState();
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): ConnectorsState => this.state;

  private update(next: ConnectorsState): void {
    this.state = next;
    persistConnectorsState(next);
    for (const listener of this.listeners) listener();
  }

  private hasValidOAuthToken(): boolean {
    const { accessToken, expiresAt } = this.state.google;
    if (!accessToken.trim()) return false;
    if (expiresAt !== null && Date.now() >= expiresAt - 30_000) return false;
    return true;
  }

  getConnectionMode(): GoogleAuthMode {
    if (this.hasValidOAuthToken()) return 'oauth';
    if (this.state.google.bridgeUrl.trim()) return 'bridge';
    if (this.state.google.importedEvents.length > 0) return 'ics';
    return 'none';
  }

  isGoogleConnected(): boolean {
    const mode = this.getConnectionMode();
    return mode === 'oauth' || mode === 'bridge';
  }

  isCalendarConnected(): boolean {
    return this.getConnectionMode() !== 'none';
  }

  getActiveGoogleToken(): string | null {
    return this.hasValidOAuthToken() ? this.state.google.accessToken.trim() : null;
  }

  getActiveGoogleBridge(): { url: string; secret: string } | null {
    const url = this.state.google.bridgeUrl.trim();
    if (!url) return null;
    return { url, secret: this.state.google.bridgeSecret };
  }

  regenerateBridgeSecret(): string {
    const nextSecret = generateBridgeSecret();
    this.update({
      ...this.state,
      google: { ...this.state.google, bridgeSecret: nextSecret, lastError: null },
    });
    return nextSecret;
  }

  /** Connects the 1-file Personal Google Apps Script Bridge permanently with zero Cloud Console setup. */
  async connectGoogleBridge(rawUrl: string): Promise<boolean> {
    const url = rawUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      this.update({
        ...this.state,
        google: {
          ...this.state.google,
          lastError: 'Paste the full deployed Web App URL ending in /exec.',
        },
      });
      return false;
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          secret: this.state.google.bridgeSecret,
          service: 'ping',
          action: 'ping',
          args: {},
        }),
      });
      if (!res.ok) {
        throw new Error(`Bridge returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as { ok?: boolean; email?: string; error?: string };
      if (!data.ok) {
        throw new Error(data.error || 'Bridge rejected secret — re-copy script and deploy a new version.');
      }
      this.update({
        ...this.state,
        google: {
          ...this.state.google,
          bridgeUrl: url,
          accountEmail: data.email || 'Personal Google Bridge',
          lastError: null,
        },
      });
      return true;
    } catch (err) {
      this.update({
        ...this.state,
        google: {
          ...this.state.google,
          lastError: err instanceof Error ? err.message : 'Unable to reach Google Bridge URL.',
        },
      });
      return false;
    }
  }

  /** Imports an offline .ics calendar snapshot (zero OAuth, zero scripts, 100% local). */
  importCalendarIcs(fileName: string, icsText: string): number {
    const events = parseIcsEvents(icsText);
    if (events.length === 0) {
      this.update({
        ...this.state,
        google: {
          ...this.state.google,
          lastError: 'No valid VEVENT entries found inside that .ics file.',
        },
      });
      return 0;
    }
    this.update({
      ...this.state,
      google: {
        ...this.state.google,
        importedCalendarName: fileName,
        importedEvents: events,
        lastError: null,
      },
    });
    return events.length;
  }

  clearImportedCalendar(): void {
    this.update({
      ...this.state,
      google: {
        ...this.state.google,
        importedCalendarName: null,
        importedEvents: [],
        lastError: null,
      },
    });
  }

  setGoogleClientId(clientId: string): void {
    this.update({
      ...this.state,
      google: { ...this.state.google, clientId: clientId.trim(), lastError: null },
    });
  }

  setConfirmTasksMutation(confirm: boolean): void {
    this.update({ ...this.state, confirmTasksMutation: confirm });
  }

  /** Connects Google APIs cleanly via an existing OAuth access token (useful on Android or OAuth Playground). */
  async connectWithGoogleToken(rawToken: string, expiresInSec = 3600): Promise<boolean> {
    const token = rawToken.trim().replace(/^Bearer\s+/i, '');
    if (!token) {
      this.update({
        ...this.state,
        google: { ...this.state.google, lastError: 'Paste a valid Google OAuth access token.' },
      });
      return false;
    }

    const email = await this.probeGoogleAccountEmail(token);
    if (email === undefined) {
      this.update({
        ...this.state,
        google: {
          ...this.state.google,
          lastError: 'Token rejected by Google APIs or missing Calendar/Gmail scopes.',
        },
      });
      return false;
    }

    this.update({
      ...this.state,
      google: {
        ...this.state.google,
        accessToken: token,
        expiresAt: Date.now() + Math.max(300, expiresInSec) * 1000,
        accountEmail: email,
        lastError: null,
      },
    });
    return true;
  }

  /** Triggers browser/Mac zero-backend Google Identity Services OAuth popup cleanly. */
  async signInWithGoogleOAuth(clientIdOverride?: string): Promise<boolean> {
    const clientId = (clientIdOverride ?? this.state.google.clientId).trim();
    if (!clientId) {
      this.update({
        ...this.state,
        google: {
          ...this.state.google,
          lastError: 'Enter a Google Web OAuth Client ID first, or paste an access token.',
        },
      });
      return false;
    }

    try {
      await ensureGoogleIdentityScript();
      const g = (window as unknown as { google?: GoogleIdentityGlobal }).google;
      const initTokenClient = g?.accounts?.oauth2?.initTokenClient;
      if (!initTokenClient) {
        throw new Error('Google Identity OAuth client unavailable in this environment.');
      }

      const resp = await new Promise<GoogleTokenResponse>((resolve, reject) => {
        const client = initTokenClient({
          client_id: clientId,
          scope: GOOGLE_WORKSPACE_SCOPES.join(' '),
          callback: (tokenResp) => {
            if (tokenResp.error || !tokenResp.access_token) {
              reject(new Error(tokenResp.error_description || tokenResp.error || 'OAuth denied'));
              return;
            }
            resolve(tokenResp);
          },
          error_callback: (err) => {
            reject(new Error(err.message || err.type || 'Google sign-in popup closed'));
          },
        });
        client.requestAccessToken({ prompt: this.state.google.accessToken ? '' : 'consent' });
      });

      const token = resp.access_token!;
      const email = (await this.probeGoogleAccountEmail(token)) ?? null;
      this.update({
        ...this.state,
        google: {
          ...this.state.google,
          clientId,
          accessToken: token,
          expiresAt: Date.now() + (resp.expires_in ?? 3599) * 1000,
          accountEmail: email,
          lastError: null,
        },
      });
      return true;
    } catch (err) {
      this.update({
        ...this.state,
        google: {
          ...this.state.google,
          clientId,
          lastError: err instanceof Error ? err.message : 'Google sign-in failed.',
        },
      });
      return false;
    }
  }

  disconnectGoogle(): void {
    const token = this.state.google.accessToken;
    if (token && typeof window !== 'undefined') {
      const g = (window as unknown as { google?: GoogleIdentityGlobal }).google;
      try {
        g?.accounts?.oauth2?.revoke?.(token);
      } catch {
        // Best-effort revoke.
      }
    }
    this.update({
      ...this.state,
      google: {
        ...this.state.google,
        accessToken: '',
        expiresAt: null,
        bridgeUrl: '',
        accountEmail: null,
        importedCalendarName: null,
        importedEvents: [],
        lastError: null,
      },
    });
  }

  private async probeGoogleAccountEmail(token: string): Promise<string | null | undefined> {
    const googleapisBase =
      (globalThis as { __CI_GOOGLE_API_BASES__?: { googleapis?: string } })
        .__CI_GOOGLE_API_BASES__?.googleapis ?? 'https://www.googleapis.com';
    try {
      const res = await fetch(`${googleapisBase}/oauth2/v2/userinfo`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { email?: string };
        return data.email ?? 'Google Account';
      }
      // Fallback check against Calendar primary metadata if userinfo scope wasn't included.
      const calRes = await fetch(
        `${googleapisBase}/calendar/v3/calendars/primary?fields=id,summary`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (calRes.ok) {
        const calData = (await calRes.json()) as { id?: string; summary?: string };
        return calData.id ?? calData.summary ?? 'Google Account';
      }
      return undefined;
    } catch {
      return undefined;
    }
  }

  async addMcpServer(opts: {
    name: string;
    url: string;
    bearerToken?: string;
  }): Promise<McpServerConfig> {
    const cleanUrl = opts.url.trim();
    const cleanName = opts.name.trim() || 'MCP Server';
    const baseId = slugifyServerId(cleanName);
    const id = this.state.mcpServers.some((s) => s.id === baseId)
      ? `${baseId}_${Date.now().toString(36).slice(-3)}`
      : baseId;

    let server: McpServerConfig = {
      id,
      name: cleanName,
      url: cleanUrl,
      ...(opts.bearerToken?.trim() ? { bearerToken: opts.bearerToken.trim() } : {}),
      enabled: true,
      tools: [],
    };

    try {
      const tools = await syncMcpServerTools(server);
      server = {
        ...server,
        tools,
        lastSyncedAt: new Date().toISOString(),
        lastError: undefined,
      };
    } catch (err) {
      server = {
        ...server,
        lastError: err instanceof Error ? err.message : 'Unable to reach MCP server.',
      };
    }

    this.update({
      ...this.state,
      mcpServers: [...this.state.mcpServers, server],
    });
    return server;
  }

  async syncMcpServer(serverId: string): Promise<void> {
    const target = this.state.mcpServers.find((s) => s.id === serverId);
    if (!target) return;
    try {
      const tools = await syncMcpServerTools(target);
      this.update({
        ...this.state,
        mcpServers: this.state.mcpServers.map((s) =>
          s.id === serverId
            ? { ...s, tools, lastSyncedAt: new Date().toISOString(), lastError: undefined }
            : s,
        ),
      });
    } catch (err) {
      this.update({
        ...this.state,
        mcpServers: this.state.mcpServers.map((s) =>
          s.id === serverId
            ? {
                ...s,
                lastError: err instanceof Error ? err.message : 'MCP sync failed.',
              }
            : s,
        ),
      });
    }
  }

  toggleMcpServer(serverId: string, enabled: boolean): void {
    this.update({
      ...this.state,
      mcpServers: this.state.mcpServers.map((s) =>
        s.id === serverId ? { ...s, enabled } : s,
      ),
    });
  }

  removeMcpServer(serverId: string): void {
    this.update({
      ...this.state,
      mcpServers: this.state.mcpServers.filter((s) => s.id !== serverId),
    });
  }
}

export const connectorStore = new ConnectorStore();

export function useConnectorStore(): ConnectorsState {
  return useSyncExternalStore(
    connectorStore.subscribe,
    connectorStore.getState,
    connectorStore.getState,
  );
}
