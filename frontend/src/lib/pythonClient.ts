import type {
  PythonWorkerRequest,
  PythonWorkerResponse,
} from '@/workers/pythonWorker';

export interface PythonExecutionResult {
  ok: boolean;
  status: string;
  stdout: string;
  stderr: string;
  result: string | null;
  error?: string;
  durationMs: number;
}

const DEFAULT_PYTHON_TIMEOUT_MS = 60_000;

interface PendingExecution {
  resolve: (res: PythonExecutionResult) => void;
  reject: (err: Error) => void;
}

class PythonClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingExecution>();

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const worker = new Worker(
      new URL('../workers/pythonWorker.ts', import.meta.url),
      { type: 'module' },
    );

    worker.onmessage = (event: MessageEvent<PythonWorkerResponse>) => {
      const msg = event.data;
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);

      if (msg.type === 'ready') {
        entry.resolve({
          ok: true,
          status: 'Python ready',
          stdout: '',
          stderr: '',
          result: null,
          durationMs: msg.bootMs,
        });
        return;
      }

      entry.resolve({
        ok: msg.ok,
        status: msg.ok ? 'Python execution finished' : 'Python runtime error',
        stdout: msg.stdout,
        stderr: msg.stderr,
        result: msg.result,
        ...(msg.error ? { error: msg.error } : {}),
        durationMs: msg.durationMs,
      });
    };

    worker.onerror = (event: ErrorEvent) => {
      const err = new Error(event.message || 'Python Web Worker crashed.');
      for (const [id, entry] of this.pending) {
        this.pending.delete(id);
        entry.reject(err);
      }
      this.terminateWorker();
    };

    this.worker = worker;
    return worker;
  }

  private terminateWorker(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  /**
   * Executes Python source inside a sandboxed Web Worker. Terminates and
   * resets the worker cleanly if execution exceeds the timeout or aborts.
   */
  async execute(
    code: string,
    signal?: AbortSignal,
    timeoutMs = DEFAULT_PYTHON_TIMEOUT_MS,
  ): Promise<PythonExecutionResult> {
    const start = performance.now();
    if (typeof Worker === 'undefined') {
      return {
        ok: false,
        status: 'Web Worker unavailable',
        stdout: '',
        stderr: '',
        result: null,
        error: 'Python sandbox requires Web Worker support in the browser.',
        durationMs: 1,
      };
    }

    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const worker = this.ensureWorker();
    const id = this.nextId++;

    return await new Promise<PythonExecutionResult>((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        this.pending.delete(id);
      };

      const failPendingOther = (reason: Error) => {
        for (const [otherId, entry] of this.pending) {
          this.pending.delete(otherId);
          if (otherId !== id) entry.reject(reason);
        }
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        this.terminateWorker();
        failPendingOther(new DOMException('Aborted', 'AbortError'));
        reject(new DOMException('Aborted', 'AbortError'));
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        this.terminateWorker();
        const timeoutErr = new Error(`Python execution timed out after ${timeoutMs}ms`);
        failPendingOther(timeoutErr);
        resolve({
          ok: false,
          status: 'Execution timed out',
          stdout: '',
          stderr: '',
          result: null,
          error: timeoutErr.message,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        });
      }, timeoutMs);

      signal?.addEventListener('abort', onAbort, { once: true });

      this.pending.set(id, {
        resolve: (res) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(res);
        },
        reject: (err) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        },
      });

      worker.postMessage({ id, type: 'run', code } satisfies PythonWorkerRequest);
    });
  }
}

export const pythonClient = new PythonClient();
