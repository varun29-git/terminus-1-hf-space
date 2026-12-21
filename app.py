from __future__ import annotations

import atexit
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import subprocess
import time
import uuid

import gradio as gr
from huggingface_hub import hf_hub_download
import requests

from chat_logic import CONTEXT_PER_CHAT,DEFAULT_BUDGETS,MODES,request_for,stream_events,visible_text

API='http://127.0.0.1:8080'
MODEL_REPO='compactintelligence-ai/Terminus-1-GGUF'
MODEL_REVISION='bb58d6391f8acb98c4ed909f52c0a5a99efe7b99'
MODEL_FILE=os.environ.get('MODEL_FILE','Terminus-1-Q8_0.gguf')
MODEL_SHA='ef7b1cbd8db84469f8c70ab1a7c01c42601c450dc71023bbaf0d3e01bed97313'


def start_engine():
    gpu=subprocess.run(['nvidia-smi','--query-gpu=name,memory.total','--format=csv,noheader'],
                       capture_output=True,text=True,check=True).stdout.strip()
    if 'T4' not in gpu:raise RuntimeError('The configured demo GPU is unavailable.')
    print('Starting Terminus inference on '+gpu,flush=True)
    path=hf_hub_download(MODEL_REPO,MODEL_FILE,revision=MODEL_REVISION,
                         local_dir='/home/appuser/models',token=False)
    with open(path,'rb') as stream:actual=hashlib.file_digest(stream,'sha256').hexdigest()
    if actual!=MODEL_SHA:raise RuntimeError('Model integrity check failed.')
    command=['/app/llama-server','--model',path,'--alias','Terminus-1',
        '--host','127.0.0.1','--port','8080','--n-gpu-layers','99',
        '--ctx-size',str(CONTEXT_PER_CHAT*2),'--parallel','2','--fit','off',
        '--threads','4','--threads-batch','4','--batch-size','512','--ubatch-size','256',
        '--flash-attn','on','--jinja','--chat-template-kwargs','{"enable_thinking":false}',
        '--no-webui','--metrics']
    environment=os.environ.copy()
    environment['LD_LIBRARY_PATH']='/app:/app/lib:'+environment.get('LD_LIBRARY_PATH','')
    engine=subprocess.Popen(command,cwd='/app',env=environment)
    atexit.register(engine.terminate)
    for _ in range(180):
        if engine.poll() is not None:raise RuntimeError('Inference engine failed to start.')
        ready=False
        try:ready=requests.get(API+'/health',timeout=2).ok
        except requests.RequestException:pass
        if ready:
            warm_engine()
            return engine
        time.sleep(1)
    engine.terminate()
    raise RuntimeError('Inference engine did not become ready.')


def warm_engine():
    # Capture prefill/decode kernels for both public slots before admitting visitors.
    # This uses synthetic greetings only and never reads visitor conversations.
    def warm_one(prompt,tools=None):
        payload=request_for(prompt,[],'Off',128)
        payload.update(stream=False,max_tokens=8,temperature=0)
        if tools:payload['tools']=tools
        response=requests.post(API+'/v1/chat/completions',json=payload,timeout=(10,120))
        response.raise_for_status()
        if not response.json().get('choices'):
            raise RuntimeError('Inference warm-up returned no completion.')
    started=time.monotonic()
    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(warm_one,['Say hello briefly.','Say welcome briefly.']))
    warm_one('Reply ready briefly.')
    tool_file=Path(__file__).with_name('warmup_tools.json')
    if tool_file.is_file():warm_one('Say hello briefly.',json.loads(tool_file.read_text()))
    print(json.dumps({'event':'inference_warmed','seconds':round(time.monotonic()-started,3)}),flush=True)


def respond(message,history,mode,budget):
    request_started=time.monotonic()
    try:payload=request_for(message,history,mode,budget)
    except (ValueError,TypeError) as exc:raise gr.Error(str(exc)) from None
    # Use the exact native chat template and tokenizer for context accounting.
    try:
        template=requests.post(API+'/apply-template',json=payload,timeout=20)
        template.raise_for_status()
        tokenized=requests.post(API+'/tokenize',json={'content':template.json()['prompt']},timeout=20)
        tokenized.raise_for_status()
        prompt_tokens=len(tokenized.json()['tokens'])
        room=CONTEXT_PER_CHAT-prompt_tokens-16
        if room<128:raise gr.Error('This conversation is full. Start a new chat to continue.')
        payload['max_tokens']=min(payload['max_tokens'],room)
        raw='';answer='';finish=None;started=time.monotonic()
        last_yielded='';last_update=0.;first_answer=None;timings={}
        with requests.post(API+'/v1/chat/completions',json=payload,stream=True,timeout=(20,300)) as response:
            if response.status_code!=200:raise gr.Error('The model could not process this request. Try a shorter conversation.')
            for event in stream_events(response.iter_lines(chunk_size=1024)):
                if time.monotonic()-started>300:
                    yield answer or 'This request reached the demo time limit. Try a lower thinking level.'
                    return
                timings=event.get('timings') or timings
                choices=event.get('choices') or []
                if not choices:continue
                choice=choices[0];delta=choice.get('delta') or {}
                finish=choice.get('finish_reason') or finish
                if delta.get('content'):
                    raw+=delta['content'];answer=visible_text(raw)
                    now=time.monotonic()
                    if answer and (first_answer is None or now-last_update>=.05):
                        if first_answer is None:first_answer=now-request_started
                        last_yielded=answer;last_update=now
                        yield answer
                elif delta.get('reasoning_content') and not answer:
                    now=time.monotonic()
                    if now-last_update>=1:
                        last_update=now
                        yield f'Thinking… {int(now-started)}s'
            if answer and answer!=last_yielded:yield answer
            print(json.dumps({'event':'demo_request','mode':mode,'prompt_tokens':prompt_tokens,
                'first_answer_seconds':round(first_answer,3) if first_answer is not None else None,
                'elapsed_seconds':round(time.monotonic()-request_started,3),
                'finish_reason':finish,'timings':timings}),flush=True)
            if not answer:
                yield ('The response budget was reached before an answer was completed. '
                       'Try a lower thinking level or increase the response budget.' if finish=='length'
                       else 'No answer was returned. Please retry.')
    except gr.Error:raise
    except (requests.RequestException,KeyError,ValueError):
        raise gr.Error('The request was interrupted. Please try again.') from None


def create_demo(usage=None):
    def measured_respond(message,history,mode,budget,request:gr.Request):
        completed=False
        try:
            yield from respond(message,history,mode,budget)
            completed=True
        finally:
            if usage is not None:
                usage.record_sync('classic_generation',uuid.uuid4().hex,request.headers,
                                  completed=completed,status=200 if completed else 503,purpose='chat')
    css = """
    html, body {margin:0; height:100%; overflow:hidden;}
    .gradio-container {
        width:100%!important; max-width:1040px!important; margin:0 auto!important;
        height:100vh!important; height:100dvh!important;
        padding:12px 20px!important; box-sizing:border-box; overflow:hidden;
    }
    .gradio-container > main {height:100%; min-height:0; padding:0!important;}
    .gradio-container > main > .wrap {height:100%; min-height:0!important;}
    .gradio-container > main > .wrap > .contain {height:100%; min-height:0;}
    .gradio-container > main > .wrap > .contain > .column {
        height:100%; min-height:0; flex:1!important; gap:12px!important;
    }
    #brand {flex:none; padding:2px 0 6px;}
    #brand .brand-row {display:flex; align-items:center; justify-content:space-between; gap:12px;}
    #brand h1 {font-size:1.35rem; line-height:1.3; letter-spacing:-.04em; margin:0;}
    #brand p {font-size:.82rem; opacity:.65; margin:2px 0 0;}
    #brand a {color:inherit; text-decoration:none; font-size:.8rem; opacity:.75;}
    #controls {flex:none; align-items:flex-start; gap:12px;}
    #thinking {border:none!important; background:transparent!important; padding:0!important;}
    #response-settings {flex:none; max-width:310px;}
    #chat-area {flex:1 1 0!important; min-height:0!important; gap:8px!important; overflow:hidden;}
    #chat-area > div {min-height:0;}
    #conversation {flex:1 1 0!important; min-height:0!important; height:0!important; border-radius:16px;}
    #composer {flex:none!important; border-radius:16px;}
    #composer textarea {font-size:16px!important; max-height:120px!important; overflow-y:auto!important;}
    #chat-area .form {flex-shrink:0;}
    footer {display:none!important;}
    @media(max-width:640px) {
        .gradio-container {padding:8px 10px!important;}
        .gradio-container > main > .wrap > .contain > .column {gap:8px!important;}
        #brand h1 {font-size:1.15rem;}
        #brand p {font-size:.73rem;}
        #controls {gap:6px!important;}
        #response-settings {max-width:none; min-width:0!important;}
        #thinking {min-width:0!important;}
        #thinking label {padding:7px 9px!important;}
    }
    """
    with gr.Blocks(title='Terminus 1 · Compact Intelligence',fill_height=True,
                   analytics_enabled=False) as demo:
        gr.HTML('<div class="brand-row"><div><h1>Terminus 1</h1>'
                '<p>Compact intelligence. In your language.</p></div>'
                '<a href="https://compactintelligence.in/" target="_blank" rel="noopener">'
                'Compact Intelligence ↗</a></div>',elem_id='brand')
        with gr.Row(elem_id='controls'):
            mode=gr.Radio(list(MODES),value='Off',label='Thinking',
                          elem_id='thinking',scale=2,min_width=180)
            with gr.Accordion('Response settings',open=False,elem_id='response-settings'):
                budget=gr.Slider(128,32768,value=2048,step=128,label='Maximum response tokens')
                gr.Markdown('AI can make mistakes. Verify important information.')
        mode.change(lambda value:DEFAULT_BUDGETS[value],inputs=mode,outputs=budget,queue=False)
        with gr.Column(elem_id='chat-area',scale=1):
            gr.ChatInterface(measured_respond,additional_inputs=[mode,budget],
                concurrency_limit=2,autofocus=False,
                fill_height=True,analytics_enabled=False,
                chatbot=gr.Chatbot(height=None,min_height=0,scale=1,show_label=False,
                    elem_id='conversation',layout='bubble',
                    placeholder='Ask anything. English, हिन्दी, தமிழ், and more.'),
                textbox=gr.Textbox(placeholder='Message Terminus…',show_label=False,
                    lines=1,max_lines=5,elem_id='composer',autofocus=False,
                    submit_btn=True,stop_btn=True))
    return demo,css


if __name__=='__main__':
    engine=start_engine()
    import uvicorn
    from web_gateway import create_web_app,attach_assets
    from usage_analytics import UsageRecorder
    usage=UsageRecorder.from_environment()
    demo,css=create_demo(usage)
    demo.queue(max_size=32,default_concurrency_limit=2)
    web=create_web_app(Path(__file__).parent/'web',usage=usage)
    web=gr.mount_gradio_app(web,demo,path='/classic',css=css,show_error=False)
    attach_assets(web)
    uvicorn.run(web,host='0.0.0.0',port=7860,log_level='warning')
