let e=null;async function t(){return e||=(async()=>{let e=`${self.location.origin}/pyodide/`,t=await(await import(
/* @vite-ignore */
`${e}pyodide.mjs`)).loadPyodide({indexURL:e});return await t.runPythonAsync(`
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
`),t})().catch(t=>{throw e=null,t}),e}self.onmessage=async e=>{let n=e.data;if(n.type===`init`){let e=performance.now();try{await t(),self.postMessage({id:n.id,type:`ready`,bootMs:Math.max(1,Math.round(performance.now()-e))})}catch(t){self.postMessage({id:n.id,type:`result`,ok:!1,stdout:``,stderr:``,result:null,error:t instanceof Error?t.message:String(t),durationMs:Math.max(1,Math.round(performance.now()-e))})}return}let r=performance.now();try{let e=await t();e.globals.set(`__ci_user_source`,n.code);let i=await e.runPythonAsync(`__ci_exec_python(__ci_user_source)`);e.globals.delete(`__ci_user_source`);let a=typeof i?.toJs==`function`?i.toJs():i;i?.destroy?.();let o=!!a?.[0],s=typeof a?.[1]==`string`?a[1]:``,c=typeof a?.[2]==`string`?a[2]:``,l=typeof a?.[3]==`string`?a[3]:null,u=typeof a?.[4]==`string`?a[4]:void 0;self.postMessage({id:n.id,type:`result`,ok:o,stdout:s,stderr:c,result:l,...u?{error:u}:{},durationMs:Math.max(1,Math.round(performance.now()-r))})}catch(e){self.postMessage({id:n.id,type:`result`,ok:!1,stdout:``,stderr:``,result:null,error:e instanceof Error?e.message:String(e),durationMs:Math.max(1,Math.round(performance.now()-r))})}};