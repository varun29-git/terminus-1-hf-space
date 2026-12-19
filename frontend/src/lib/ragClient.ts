import type {
  RagMatch,
  RagWorkerRequest,
  RagWorkerResponse,
} from '@/workers/ragWorker';

export type { RagMatch };

export type RagStatus =
  | 'idle'
  | 'checking_cache'
  | 'needs_permission'
  | 'downloading'
  | 'indexing'
  | 'ready'
  | 'error';

export interface IndexedPdfInfo {
  fileName: string;
  chunkCount: number;
  pageCount: number;
}

export interface RagUiState {
  status: RagStatus;
  pendingFileName: string | null;
  estimatedBytes: number | null;
  isOffline: boolean;
  downloadProgress: number;
  downloadedBytes: number;
  totalBytes: number;
  indexedFiles: IndexedPdfInfo[];
  error: string | null;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

type DownloadProgressInfo = {
  progress: number;
  loaded: number;
  total: number;
};

type PendingRequest = {
  resolve: (value: RagWorkerResponse) => void;
  reject: (reason: Error) => void;
  onProgress?: (info: DownloadProgressInfo) => void;
};

type StateListener = (state: RagUiState) => void;

const INITIAL_STATE: RagUiState = {
  status: 'idle',
  pendingFileName: null,
  estimatedBytes: null,
  isOffline: false,
  downloadProgress: 0,
  downloadedBytes: 0,
  totalBytes: 0,
  indexedFiles: [],
  error: null,
};

export function formatBytes(bytes: number | null): string {
  if (bytes === null || bytes <= 0) return 'size unknown';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `~${mb.toFixed(1)} MB`;
  const kb = bytes / 1024;
  return `~${Math.round(kb)} KB`;
}

class RagClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pendingRequests = new Map<number, PendingRequest>();
  private pendingFiles: File[] = [];
  private listeners = new Set<StateListener>();
  private state: RagUiState = INITIAL_STATE;

  getState = (): RagUiState => {
    return this.state;
  };

  subscribe = (listener: StateListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private setState(patch: Partial<RagUiState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const worker = new Worker(new URL('../workers/ragWorker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<RagWorkerResponse>) => {
      const msg = event.data;
      const pending = this.pendingRequests.get(msg.id);
      if (!pending) return;

      if (msg.type === 'download_progress') {
        pending.onProgress?.({
          progress: msg.progress,
          loaded: msg.loaded,
          total: msg.total,
        });
        return;
      }

      this.pendingRequests.delete(msg.id);
      if (msg.type === 'error') {
        pending.reject(new Error(msg.error));
      } else {
        pending.resolve(msg);
      }
    };

    worker.onerror = (event: ErrorEvent) => {
      const err = new Error(event.message || 'RAG worker failed unexpectedly.');
      for (const [id, req] of this.pendingRequests) {
        this.pendingRequests.delete(id);
        req.reject(err);
      }
      this.setState({ status: 'error', error: err.message });
    };

    this.worker = worker;
    return worker;
  }

  private callWorker(
    request: DistributiveOmit<RagWorkerRequest, 'id'>,
    transfer: Transferable[] = [],
    onProgress?: (info: DownloadProgressInfo) => void,
  ): Promise<RagWorkerResponse> {
    const worker = this.ensureWorker();
    const id = this.nextId++;

    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject, onProgress });
      worker.postMessage({ ...request, id } as RagWorkerRequest, transfer);
    });
  }

  async attachPdf(file: File): Promise<void> {
    this.pendingFiles = [
      ...this.pendingFiles.filter((f) => f.name !== file.name),
      file,
    ];

    this.setState({
      status: 'indexing',
      pendingFileName: file.name,
      estimatedBytes: null,
      isOffline: false,
      error: null,
    });

    await this.indexPendingFiles();
  }

  async retryCacheCheck(): Promise<void> {
    const file = this.pendingFiles[0];
    if (!file) return;
    await this.attachPdf(file);
  }

  async approveDownload(): Promise<void> {
    if (!navigator.onLine) {
      this.setState({
        status: 'needs_permission',
        isOffline: true,
        error: null,
      });
      return;
    }

    this.setState({
      status: 'downloading',
      downloadProgress: 0,
      downloadedBytes: 0,
      totalBytes: this.state.estimatedBytes ?? 0,
      isOffline: false,
      error: null,
    });

    try {
      await this.callWorker({ type: 'download_model' }, [], ({ progress, loaded, total }) => {
        const clamped = Math.max(0, Math.min(100, progress));
        this.setState({
          downloadProgress: Math.max(this.state.downloadProgress, clamped),
          downloadedBytes: loaded,
          totalBytes: total > 0 ? total : this.state.totalBytes,
        });
      });
      await this.indexPendingFiles();
    } catch (err) {
      this.setState({
        status: 'error',
        error: err instanceof Error ? err.message : 'Failed to download embedding model.',
      });
    }
  }

  cancelPending(): void {
    this.pendingFiles = [];
    this.setState({
      status: this.state.indexedFiles.length > 0 ? 'ready' : 'idle',
      pendingFileName: null,
      estimatedBytes: null,
      isOffline: false,
      downloadProgress: 0,
      error: null,
    });
  }

  private async indexPendingFiles(): Promise<void> {
    const filesToIndex = [...this.pendingFiles];
    this.pendingFiles = [];

    if (filesToIndex.length === 0) {
      this.setState({
        status: this.state.indexedFiles.length > 0 ? 'ready' : 'idle',
        pendingFileName: null,
      });
      return;
    }

    let nextIndexed = [...this.state.indexedFiles];
    try {
      for (const file of filesToIndex) {
        this.setState({
          status: 'indexing',
          pendingFileName: file.name,
          error: null,
        });

        const buffer = await file.arrayBuffer();
        const res = await this.callWorker(
          { type: 'index_pdf', fileName: file.name, buffer },
          [buffer],
        );

        if (res.type === 'indexed') {
          nextIndexed = [
            ...nextIndexed.filter((f) => f.fileName !== res.fileName),
            {
              fileName: res.fileName,
              chunkCount: res.chunkCount,
              pageCount: res.pageCount,
            },
          ];
        }
      }

      this.setState({
        status: nextIndexed.length > 0 ? 'ready' : 'idle',
        pendingFileName: null,
        indexedFiles: nextIndexed,
        downloadProgress: 0,
      });
    } catch (err) {
      this.setState({
        status: 'error',
        pendingFileName: null,
        error: err instanceof Error ? err.message : 'Failed to index PDF document.',
      });
    }
  }

  async removePdf(fileName: string): Promise<void> {
    this.pendingFiles = this.pendingFiles.filter((f) => f.name !== fileName);
    const remaining = this.state.indexedFiles.filter((f) => f.fileName !== fileName);

    if (this.worker) {
      await this.callWorker({ type: 'clear_pdf', fileName }).catch(() => undefined);
    }

    this.setState({
      indexedFiles: remaining,
      status: remaining.length > 0 ? 'ready' : 'idle',
      pendingFileName: this.pendingFiles[0]?.name ?? null,
    });
  }

  async search(query: string): Promise<RagMatch[]> {
    if (this.state.status !== 'ready' || this.state.indexedFiles.length === 0) {
      return [];
    }
    const res = await this.callWorker({ type: 'search', query });
    return res.type === 'search_results' ? res.matches : [];
  }
}

export const ragClient = new RagClient();
