import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';

export const DEFAULT_RUNTIME_URL =
  import.meta.env.VITE_RUNTIME_URL?.trim() || (typeof window !== 'undefined' ? window.location.origin + '/v1/chat/completions' : 'http://localhost/v1/chat/completions');
export const DEFAULT_MODEL_ID = import.meta.env.VITE_MODEL_ID?.trim() || 'Terminus-1';
const WEB_FALLBACK_RUNTIME_URLS = [
  'http://127.0.0.1:11435/v1/chat/completions',
  'http://localhost:11435/v1/chat/completions',
  'http://127.0.0.1:8080/v1/chat/completions',
];

function isLocalLoopbackUrl(urlStr: string): boolean {
  try {
    const { hostname } = new URL(urlStr);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  } catch {
    return false;
  }
}

export type TelemetryStatus =
  | 'idle'
  | 'prefill'
  | 'streaming'
  | 'tool_executing'
  | 'error';

export interface TelemetryState {
  modelId: string;
  availableModels: string[];
  baseUrl: string;
  status: TelemetryStatus;
  ttftMs: number | null;
  tokensPerSec: number;
  isOffline: boolean;
  lastError: string | null;
}

type Listener = (state: TelemetryState) => void;

export function getModelsEndpointUrl(chatEndpointUrl: string): string | null {
  try {
    const url = new URL(chatEndpointUrl);
    return `${url.origin}/v1/models`;
  } catch {
    return null;
  }
}

function prioritizeLocalModels(ids: string[]): string[] {
  const unique = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  return unique.sort((a, b) => {
    const score = (id: string) => {
      const lower = id.toLowerCase();
      if (lower.includes('q4_0')) return 0;
      if (lower.includes('terminus') || lower.includes('opd-dense') || lower.includes('spark')) return 1;
      if (lower.startsWith('lfm3')) return 2;
      return 3;
    };
    return score(a) - score(b);
  });
}

class TelemetryStore {
  private state: TelemetryState = {
    modelId: DEFAULT_MODEL_ID,
    availableModels: [DEFAULT_MODEL_ID],
    baseUrl: DEFAULT_RUNTIME_URL,
    status: 'idle',
    ttftMs: null,
    tokensPerSec: 0,
    isOffline:
      typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
        ? !navigator.onLine
        : false,
    lastError: null,
  };

  private listeners = new Set<Listener>();

  constructor() {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const syncOnline = () => {
        if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
          this.patch({ isOffline: !navigator.onLine });
        }
      };
      window.addEventListener('online', syncOnline);
      window.addEventListener('offline', syncOnline);
    }
  }

  getState = (): TelemetryState => this.state;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  patch(update: Partial<TelemetryState>): void {
    const next: TelemetryState = { ...this.state, ...update };
    if (
      next.modelId === this.state.modelId &&
      next.baseUrl === this.state.baseUrl &&
      next.status === this.state.status &&
      next.ttftMs === this.state.ttftMs &&
      next.tokensPerSec === this.state.tokensPerSec &&
      next.isOffline === this.state.isOffline &&
      next.lastError === this.state.lastError &&
      next.availableModels.length === this.state.availableModels.length &&
      next.availableModels.every((m, i) => m === this.state.availableModels[i])
    ) {
      return;
    }
    this.state = next;
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  setModelId(modelId: string): void {
    const trimmed = modelId.trim();
    if (!trimmed) return;
    const availableModels = this.state.availableModels.includes(trimmed)
      ? this.state.availableModels
      : prioritizeLocalModels([trimmed, ...this.state.availableModels]);
    this.patch({
      modelId: trimmed,
      availableModels,
      lastError: null,
    });
  }

  setBaseUrl(baseUrl: string): void {
    const cleaned = baseUrl.trim() || DEFAULT_RUNTIME_URL;
    this.patch({
      baseUrl: cleaned,
      lastError: null,
    });
  }

  private async probeModelsUrl(modelsUrl: string, signal?: AbortSignal): Promise<string[]> {
    try {
      const res = await fetch(modelsUrl, signal ? { signal } : undefined);
      if (!res.ok) return [];
      const payload = (await res.json()) as { data?: Array<{ id?: string }> };
      return prioritizeLocalModels(
        (payload.data ?? [])
          .map((item) => item.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      );
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        throw err;
      }
      return [];
    }
  }

  async refreshModels(signal?: AbortSignal): Promise<string[]> {
    const modelsUrl = getModelsEndpointUrl(this.state.baseUrl);
    if (!modelsUrl) return this.state.availableModels;

    let discovered = await this.probeModelsUrl(modelsUrl, signal);
    let activeBaseUrl = this.state.baseUrl;

    if (
      discovered.length === 0 &&
      !Capacitor.isNativePlatform() &&
      isLocalLoopbackUrl(this.state.baseUrl)
    ) {
      for (const fallbackChatUrl of WEB_FALLBACK_RUNTIME_URLS) {
        const fallbackModelsUrl = getModelsEndpointUrl(fallbackChatUrl);
        if (!fallbackModelsUrl) continue;
        const found = await this.probeModelsUrl(fallbackModelsUrl, signal);
        if (found.length > 0) {
          discovered = found;
          activeBaseUrl = fallbackChatUrl;
          break;
        }
      }
    }

    if (discovered.length === 0) return this.state.availableModels;

    const nextModelId = discovered.includes(this.state.modelId)
      ? this.state.modelId
      : discovered[0]!;
    this.patch({
      baseUrl: activeBaseUrl,
      availableModels: discovered,
      modelId: nextModelId,
      lastError: null,
    });
    return discovered;
  }

  resetTurn(): void {
    this.patch({
      status: 'idle',
      ttftMs: null,
      tokensPerSec: 0,
      lastError: null,
    });
  }
}

export const telemetryStore = new TelemetryStore();

export function useTelemetryStore(): TelemetryState {
  return useSyncExternalStore(
    telemetryStore.subscribe,
    telemetryStore.getState,
    telemetryStore.getState,
  );
}
