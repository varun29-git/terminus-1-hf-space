export type PythonWorkerRequest =
  | { id: number; type: 'init' }
  | { id: number; type: 'run'; code: string };

export type PythonWorkerResponse =
  | { id: number; type: 'ready'; bootMs: number }
  | {
      id: number;
      type: 'result';
      ok: boolean;
      stdout: string;
      stderr: string;
      result: string | null;
      error?: string;
      durationMs: number;
    };

interface PyodideInstance {
  runPythonAsync: (code: string) => Promise<unknown>;
  globals: {
    set: (name: string, value: unknown) => void;
    delete: (name: string) => void;
  };
}

let pyodidePromise: Promise<PyodideInstance> | null = null;

const RUNNER_BOOTSTRAP = `
import ast
import contextlib
import io
import traceback

def __ci_exec_python(source: str):
    stdout_buf = io.StringIO()
    stderr_buf = io.StringIO()
    ns = {"__name__": "__main__"}
    value_repr = None
    err_text = None
    ok = True

    with contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
        try:
            tree = ast.parse(source, mode="exec")
            if tree.body and isinstance(tree.body[-1], ast.Expr):
                last_expr = tree.body.pop()
                if tree.body:
                    exec(compile(tree, "<python>", "exec"), ns, ns)
                expr_val = eval(
                    compile(ast.Expression(last_expr.value), "<python>", "eval"),
                    ns,
                    ns,
                )
                if expr_val is not None:
                    value_repr = repr(expr_val)
            else:
                exec(compile(tree, "<python>", "exec"), ns, ns)
        except Exception:
            ok = False
            err_text = traceback.format_exc()

    return (
        ok,
        stdout_buf.getvalue()[:4000],
        stderr_buf.getvalue()[:2000],
        value_repr[:2000] if value_repr is not None else None,
        err_text[:2000] if err_text is not None else None,
    )
`;

async function ensurePyodide(): Promise<PyodideInstance> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      const indexURL = `${self.location.origin}/pyodide/`;
      const mod = (await import(/* @vite-ignore */ `${indexURL}pyodide.mjs`)) as {
        loadPyodide: (opts: { indexURL: string }) => Promise<PyodideInstance>;
      };
      const instance = await mod.loadPyodide({ indexURL });
      await instance.runPythonAsync(RUNNER_BOOTSTRAP);
      return instance;
    })().catch((err) => {
      pyodidePromise = null;
      throw err;
    });
  }
  return pyodidePromise;
}

self.onmessage = async (event: MessageEvent<PythonWorkerRequest>) => {
  const req = event.data;

  if (req.type === 'init') {
    const start = performance.now();
    try {
      await ensurePyodide();
      self.postMessage({
        id: req.id,
        type: 'ready',
        bootMs: Math.max(1, Math.round(performance.now() - start)),
      } satisfies PythonWorkerResponse);
    } catch (err) {
      self.postMessage({
        id: req.id,
        type: 'result',
        ok: false,
        stdout: '',
        stderr: '',
        result: null,
        error: err instanceof Error ? err.message : String(err),
        durationMs: Math.max(1, Math.round(performance.now() - start)),
      } satisfies PythonWorkerResponse);
    }
    return;
  }

  const start = performance.now();
  try {
    const py = await ensurePyodide();
    py.globals.set('__ci_user_source', req.code);
    const tupleProxy = (await py.runPythonAsync('__ci_exec_python(__ci_user_source)')) as {
      toJs?: () => unknown[];
      destroy?: () => void;
    };
    py.globals.delete('__ci_user_source');

    const rawValues =
      typeof tupleProxy?.toJs === 'function' ? tupleProxy.toJs() : (tupleProxy as unknown[]);
    tupleProxy?.destroy?.();

    const ok = Boolean(rawValues?.[0]);
    const stdout = typeof rawValues?.[1] === 'string' ? rawValues[1] : '';
    const stderr = typeof rawValues?.[2] === 'string' ? rawValues[2] : '';
    const result = typeof rawValues?.[3] === 'string' ? rawValues[3] : null;
    const error = typeof rawValues?.[4] === 'string' ? rawValues[4] : undefined;

    self.postMessage({
      id: req.id,
      type: 'result',
      ok,
      stdout,
      stderr,
      result,
      ...(error ? { error } : {}),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
    } satisfies PythonWorkerResponse);
  } catch (err) {
    self.postMessage({
      id: req.id,
      type: 'result',
      ok: false,
      stdout: '',
      stderr: '',
      result: null,
      error: err instanceof Error ? err.message : String(err),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
    } satisfies PythonWorkerResponse);
  }
};
