import { useSyncExternalStore } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { telemetryStore } from '@/lib/telemetryStore';
import { warmLocalPrefixCache } from '@/lib/terminusAdapter';

import { TERMINUS_GGUF_PRESETS, TERMINUS_QUANT_VARIANTS, type TerminusQuantVariant } from '@/lib/modelCatalog';
export { TERMINUS_GGUF_PRESETS, TERMINUS_QUANT_VARIANTS, quantVariantForFileName } from '@/lib/modelCatalog';
export type { TerminusQuantVariant } from '@/lib/modelCatalog';

export interface InstalledModelFile {
  fileName: string;
  path: string;
  publicPath?: string;
  sizeBytes: number;
}

export type LocalServerState = 'stopped' | 'loading' | 'ready' | 'error';

export interface LocalLlmState {
  supported: boolean;
  initialized: boolean;
  serverState: LocalServerState;
  serverUrl: string;
  activeModelPath: string | null;
  activeModelName: string | null;
  installedModels: InstalledModelFile[];
  isDownloading: boolean;
  downloadState: string;
  downloadProgress: number;
  downloadedBytes: number;
  totalBytes: number;
  downloadSpeedBps: number;
  downloadEtaSeconds: number;
  activeDownloadName: string | null;
  resumableFileName: string | null;
  resumableBytes: number;
  resumableTotalBytes: number;
  totalRamMb: number | null;
  error: string | null;
}

interface NativeLocalStatus {
  serverState?: LocalServerState;
  serverUrl?: string;
  modelId?: string;
  activeModelPath?: string | null;
  activeModelName?: string | null;
  installedModels?: InstalledModelFile[];
  isDownloading?: boolean;
  downloadState?: string;
  downloadProgress?: number;
  downloadedBytes?: number;
  totalBytes?: number;
  downloadSpeedBps?: number;
  downloadEtaSeconds?: number;
  activeDownloadName?: string | null;
  resumableFileName?: string | null;
  resumableBytes?: number;
  resumableTotalBytes?: number;
  totalRamMb?: number;
  error?: string | null;
}

interface LocalModelPluginInterface {
  getStatus(): Promise<NativeLocalStatus>;
  downloadModel(options?: {
    url?: string;
    fileName?: string;
    sha256?: string;
    expectedBytes?: number;
  }): Promise<{
    ok: boolean;
    alreadyInstalled?: boolean;
    started?: boolean;
    path?: string;
    publicPath?: string;
    fileName: string;
    sizeBytes?: number;
  }>;
  cancelDownload(): Promise<{ ok: boolean }>;
  exportModelToDownloads(options: {
    fileName: string;
  }): Promise<NativeLocalStatus & { ok?: boolean; publicPath?: string }>;
  importModel(): Promise<{ ok: boolean; path: string; fileName: string; sizeBytes: number }>;
  startServer(options?: {
    modelPath?: string;
    port?: number;
    ctxSize?: number;
    threads?: number;
  }): Promise<NativeLocalStatus>;
  stopServer(): Promise<NativeLocalStatus>;
  deleteModel(options: { fileName: string }): Promise<NativeLocalStatus>;
  addListener(
    eventName: 'downloadProgress',
    cb: (data: {
      fileName: string;
      state: string;
      progress: number;
      downloadedBytes: number;
      totalBytes: number;
      speedBps?: number;
      etaSeconds?: number;
      path?: string;
      publicPath?: string;
      error?: string;
    }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'serverState',
    cb: (data: NativeLocalStatus) => void,
  ): Promise<PluginListenerHandle>;
}

const LocalModelPlugin = registerPlugin<LocalModelPluginInterface>('LocalModel');

type StateListener = () => void;

const INITIAL_STATE: LocalLlmState = {
  supported: false,
  initialized: false,
  serverState: 'stopped',
  serverUrl: 'http://127.0.0.1:11434/v1/chat/completions',
  activeModelPath: null,
  activeModelName: null,
  installedModels: [],
  isDownloading: false,
  downloadState: 'idle',
  downloadProgress: 0,
  downloadedBytes: 0,
  totalBytes: 0,
  downloadSpeedBps: 0,
  downloadEtaSeconds: -1,
  activeDownloadName: null,
  resumableFileName: null,
  resumableBytes: 0,
  resumableTotalBytes: 0,
  totalRamMb: null,
  error: null,
};

function pickPreferredModel(models: InstalledModelFile[]): InstalledModelFile | undefined {
  return (
    TERMINUS_QUANT_VARIANTS.map((variant) => models.find((m) => m.fileName === TERMINUS_GGUF_PRESETS[variant].fileName)).find(Boolean) ??
    models.find((m) => m.fileName.toLowerCase().includes('q4_0')) ??
    models.find((m) => m.fileName.toLowerCase().includes('q4_k_m')) ??
    models[0]
  );
}

class LocalLlmStore {
  private state: LocalLlmState = {
    ...INITIAL_STATE,
    supported: Capacitor.isNativePlatform(),
  };

  private listeners = new Set<StateListener>();
  private initPromise: Promise<void> | null = null;
  private handles: PluginListenerHandle[] = [];
  private autoStartPendingDownload = false;

  getState = (): LocalLlmState => this.state;

  subscribe = (listener: StateListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private setState(patch: Partial<LocalLlmState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener();
    }
  }

  private applyNativeStatus(status: NativeLocalStatus): void {
    this.setState({
      supported: Capacitor.isNativePlatform(),
      serverState: status.serverState ?? this.state.serverState,
      serverUrl: status.serverUrl ?? this.state.serverUrl,
      activeModelPath:
        status.activeModelPath !== undefined ? status.activeModelPath : this.state.activeModelPath,
      activeModelName:
        status.activeModelName !== undefined ? status.activeModelName : this.state.activeModelName,
      installedModels: Array.isArray(status.installedModels)
        ? status.installedModels
        : this.state.installedModels,
      isDownloading:
        typeof status.isDownloading === 'boolean' ? status.isDownloading : this.state.isDownloading,
      downloadState: status.downloadState ?? this.state.downloadState,
      downloadProgress:
        typeof status.downloadProgress === 'number'
          ? status.downloadProgress
          : this.state.downloadProgress,
      downloadedBytes:
        typeof status.downloadedBytes === 'number'
          ? status.downloadedBytes
          : this.state.downloadedBytes,
      totalBytes:
        typeof status.totalBytes === 'number' ? status.totalBytes : this.state.totalBytes,
      downloadSpeedBps:
        typeof status.downloadSpeedBps === 'number'
          ? status.downloadSpeedBps
          : this.state.downloadSpeedBps,
      downloadEtaSeconds:
        typeof status.downloadEtaSeconds === 'number'
          ? status.downloadEtaSeconds
          : this.state.downloadEtaSeconds,
      activeDownloadName:
        status.activeDownloadName !== undefined
          ? status.activeDownloadName
          : this.state.activeDownloadName,
      resumableFileName: status.resumableFileName ?? null,
      resumableBytes: typeof status.resumableBytes === 'number' ? status.resumableBytes : 0,
      resumableTotalBytes:
        typeof status.resumableTotalBytes === 'number' ? status.resumableTotalBytes : 0,
      totalRamMb: typeof status.totalRamMb === 'number' ? status.totalRamMb : this.state.totalRamMb,
      error: status.error !== undefined ? status.error : this.state.error,
    });

    if (status.serverState === 'ready' && status.serverUrl) {
      if (telemetryStore.getState().baseUrl !== status.serverUrl) {
        telemetryStore.setBaseUrl(status.serverUrl);
      }
      void telemetryStore.refreshModels().then(() => warmLocalPrefixCache());
    }
  }

  async init(): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
      this.setState({ supported: false, initialized: true });
      return;
    }
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        const progressHandle = await LocalModelPlugin.addListener('downloadProgress', (ev) => {
          const active =
            ev.state === 'downloading' || ev.state === 'saving' || ev.state === 'importing';
          this.setState({
            isDownloading: active,
            downloadState: ev.state,
            activeDownloadName: ev.fileName ?? this.state.activeDownloadName,
            downloadProgress: ev.progress ?? 0,
            downloadedBytes: ev.downloadedBytes ?? 0,
            totalBytes: ev.totalBytes ?? 0,
            downloadSpeedBps: ev.speedBps ?? 0,
            downloadEtaSeconds: ev.etaSeconds ?? -1,
            ...(active ? { error: null, resumableFileName: null, resumableBytes: 0 } : {}),
            ...(ev.state === 'error' ? { error: ev.error ?? 'Model transfer failed' } : {}),
            ...(ev.state === 'cancelled' ? { error: null } : {}),
          });
          if (ev.state === 'completed') {
            this.autoStartPendingDownload = false;
            void this.refreshStatus().then(() => {
              const target = ev.path ?? pickPreferredModel(this.state.installedModels)?.path;
              if (target && this.state.serverState !== 'ready' && this.state.serverState !== 'loading') {
                void this.startServer(target);
              }
            });
          } else if (ev.state === 'error' || ev.state === 'cancelled') {
            void this.refreshStatus();
          }
        });
        const serverHandle = await LocalModelPlugin.addListener('serverState', (status) => {
          this.applyNativeStatus(status);
        });
        const appHandle = await CapacitorApp.addListener('appStateChange', ({ isActive }) => {
          if (isActive) {
            void this.refreshStatus().then(() => {
              if (
                this.autoStartPendingDownload &&
                !this.state.isDownloading &&
                this.state.serverState === 'stopped'
              ) {
                const preferred = pickPreferredModel(this.state.installedModels);
                if (preferred) {
                  this.autoStartPendingDownload = false;
                  void this.startServer(preferred.path);
                }
              }
            });
          }
        });
        this.handles.push(progressHandle, serverHandle, appHandle);

        const status = await LocalModelPlugin.getStatus();
        this.applyNativeStatus(status);
        this.setState({ supported: true, initialized: true });

        const preferred = pickPreferredModel(status.installedModels ?? []);
        if (preferred && status.serverState !== 'ready' && status.serverState !== 'loading') {
          await this.startServer(preferred.path);
        }
      } catch (err) {
        this.setState({
          supported: Capacitor.isNativePlatform(),
          initialized: true,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();

    return this.initPromise;
  }

  async refreshStatus(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      const status = await LocalModelPlugin.getStatus();
      this.applyNativeStatus(status);
    } catch (err) {
      this.setState({ error: err instanceof Error ? err.message : String(err) });
    }
  }

  async downloadModel(variant: TerminusQuantVariant = 'q4_k_m'): Promise<void> {
    const preset = TERMINUS_GGUF_PRESETS[variant];
    if (!preset.url) {
      this.setState({ error: 'Model downloads are temporarily unavailable. Please try again later.' });
      return;
    }
    return this.downloadFromUrl(preset.url, preset.fileName, preset.sha256, preset.sizeBytes);
  }

  async downloadFromUrl(url: string, fileName = 'terminus-custom.gguf', sha256?: string, expectedBytes?: number): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    const cleanedUrl = url.trim();
    if (!cleanedUrl) return;
    const resolvedName = fileName.trim() || 'terminus-custom.gguf';
    this.autoStartPendingDownload = true;
    this.setState({
      isDownloading: true,
      downloadState: 'downloading',
      downloadProgress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      downloadSpeedBps: 0,
      downloadEtaSeconds: -1,
      activeDownloadName: resolvedName,
      error: null,
    });
    try {
      const res = await LocalModelPlugin.downloadModel({
        url: cleanedUrl,
        fileName: resolvedName,
        sha256,
        expectedBytes,
      });
      if (res.alreadyInstalled) {
        this.autoStartPendingDownload = false;
        this.setState({ isDownloading: false, downloadState: 'completed', downloadProgress: 100 });
        await this.refreshStatus();
        if (res.path) {
          await this.startServer(res.path);
        }
      }
    } catch (err) {
      this.autoStartPendingDownload = false;
      const msg = err instanceof Error ? err.message : String(err);
      this.setState({
        isDownloading: false,
        downloadState: 'error',
        error: msg === 'Download cancelled' ? null : msg,
      });
    }
  }

  async exportModelToDownloads(fileName: string): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      const status = await LocalModelPlugin.exportModelToDownloads({ fileName });
      this.applyNativeStatus(status);
    } catch (err) {
      this.setState({ error: err instanceof Error ? err.message : String(err) });
    }
  }

  async cancelDownload(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    this.autoStartPendingDownload = false;
    try {
      await LocalModelPlugin.cancelDownload();
    } finally {
      this.setState({
        isDownloading: false,
        downloadState: 'cancelled',
        downloadSpeedBps: 0,
        downloadEtaSeconds: -1,
      });
    }
  }

  async importModel(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    this.setState({ error: null });
    try {
      const res = await LocalModelPlugin.importModel();
      await this.refreshStatus();
      if (res.path) {
        await this.startServer(res.path);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== 'Import cancelled') {
        this.setState({ error: msg });
      }
    }
  }

  async startServer(modelPath?: string): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    this.setState({ serverState: 'loading', error: null });
    try {
      const status = await LocalModelPlugin.startServer(modelPath ? { modelPath } : {});
      this.applyNativeStatus(status);
    } catch (err) {
      this.setState({
        serverState: 'error',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async stopServer(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    this.autoStartPendingDownload = false;
    const status = await LocalModelPlugin.stopServer();
    this.applyNativeStatus(status);
  }

  async deleteModel(fileName: string): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    const status = await LocalModelPlugin.deleteModel({ fileName });
    this.applyNativeStatus(status);
  }
}

export function formatBytesShort(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

export function formatDownloadSpeed(speedBps: number): string {
  if (!Number.isFinite(speedBps) || speedBps <= 0) return '';
  const mbps = speedBps / (1024 * 1024);
  if (mbps >= 0.1) return `${mbps.toFixed(1)} MB/s`;
  return `${Math.max(1, Math.round(speedBps / 1024))} KB/s`;
}

export function formatDownloadEta(etaSeconds: number): string {
  if (!Number.isFinite(etaSeconds) || etaSeconds <= 0) return '';
  if (etaSeconds >= 60) {
    return `${Math.floor(etaSeconds / 60)}m ${etaSeconds % 60}s left`;
  }
  return `${etaSeconds}s left`;
}

export const localLlm = new LocalLlmStore();

export function useLocalLlmStore(): LocalLlmState {
  return useSyncExternalStore(localLlm.subscribe, localLlm.getState, localLlm.getState);
}
