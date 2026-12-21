"""Same-origin transport for the Compact Intelligence browser app.

Tools and workspace operations execute in the visitor's browser. This service
exposes only bounded text chat and a public model alias, never native admin APIs.
"""
from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
import json
import math
import os
from pathlib import Path
import re
import time
from urllib.parse import parse_qs, unquote, urlparse

import anyio
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.gzip import GZipMiddleware
import httpx

from chat_logic import CONTEXT_PER_CHAT, MAX_OUTPUT
from usage_analytics import ID as USAGE_ID, UsageMiddleware, UsageRecorder

MAX_BODY = 2 * 1024 * 1024
SEARCH_MAX_RESULTS = 5
SEARCH_CACHE_TTL = 300
SEARCH_CACHE_MAX = 64
SEARCH_UA = ('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 '
             '(KHTML, like Gecko) Chrome/120.0 Safari/537.36')
ALLOWED = {'messages','tools','tool_choice','temperature','top_p','top_k','min_p',
           'max_tokens','reasoning_effort','reasoning_format','chat_template_kwargs',
           'reasoning_budget_tokens','thinking_budget_tokens','reasoning_budget_message',
           'stream','stream_options','cache_prompt','stop','seed'}


def error(status, message):
    return HTTPException(status_code=status, detail=message)


def _clean_html(text):
    text = re.sub(r'<[^>]+>', '', text)
    for entity, char in (('&amp;', '&'), ('&quot;', '"'), ('&#x27;', "'"),
                         ('&#39;', "'"), ('&lt;', '<'), ('&gt;', '>'), ('&nbsp;', ' ')):
        text = text.replace(entity, char)
    return re.sub(r'\s+', ' ', text).strip()


def _decode_ddg_url(href):
    if href.startswith('//'):
        href = 'https:' + href
    parsed = urlparse(href)
    if 'duckduckgo.com' in parsed.netloc and parsed.path.startswith('/l/'):
        target = parse_qs(parsed.query).get('uddg')
        if target:
            return unquote(target[0])
    return href


def _parse_ddg_lite(html):
    hrefs = re.findall(r"<a\b[^>]*href=\"([^\"]+)\"[^>]*class=['\"]result-link['\"]", html, re.I)
    titles = re.findall(r"<a\b[^>]*class=['\"]result-link['\"][^>]*>(.*?)</a>", html, re.S | re.I)
    snippets = re.findall(r"<td class=['\"]result-snippet['\"]>(.*?)</td>", html, re.S | re.I)
    results = []
    for index, href in enumerate(hrefs[:SEARCH_MAX_RESULTS]):
        url = _decode_ddg_url(href)
        if not url.startswith('http'):
            continue
        title = _clean_html(titles[index]) if index < len(titles) else url
        snippet = _clean_html(snippets[index]) if index < len(snippets) else ''
        results.append({'title': title[:200], 'url': url, 'snippet': snippet[:400]})
    return results


def _parse_jina_ddg(markdown):
    results = []
    for block in re.split(r'\n(?=\d+\.\[)', markdown):
        match = re.match(r'\d+\.\[(.+?)\]\((.+?)\)\s*\n(.+)', block, re.S)
        if not match:
            continue
        url = _decode_ddg_url(match.group(2))
        if not url.startswith('http'):
            continue
        lines = match.group(3).strip().split('\n')
        results.append({
            'title': _clean_html(match.group(1))[:200],
            'url': url,
            'snippet': _clean_html(lines[0])[:400] if lines else '',
        })
        if len(results) >= SEARCH_MAX_RESULTS:
            break
    return results


def _parse_rss(xml_text):
    import xml.etree.ElementTree as ET
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return []
    results = []
    for item in root.findall('.//item')[:SEARCH_MAX_RESULTS]:
        title = (item.findtext('title') or '').strip()
        link = (item.findtext('link') or '').strip()
        if not link.startswith('http'):
            continue
        results.append({
            'title': _clean_html(title)[:200],
            'url': link,
            'snippet': _clean_html(item.findtext('description') or '')[:400],
        })
    return results


async def _search_google_news(client, query):
    response = await client.get(
        'https://news.google.com/rss/search',
        params={'q': query, 'hl': 'en-US', 'gl': 'US', 'ceid': 'US:en'},
        headers={'Accept': 'application/rss+xml,application/xml,text/xml'},
    )
    if response.status_code != 200:
        raise RuntimeError(f'Google News HTTP {response.status_code}')
    results = _parse_rss(response.text)
    if not results:
        raise RuntimeError('Google News returned no results')
    return {'source': 'google_news', 'results': results}


async def _search_duckduckgo(client, query):
    errors = []
    try:
        response = await client.get(
            'https://lite.duckduckgo.com/lite/',
            params={'q': query},
            headers={'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9'},
        )
        if response.status_code == 200:
            results = _parse_ddg_lite(response.text)
            if results:
                return {'source': 'duckduckgo', 'results': results}
            errors.append('no results')
        else:
            errors.append(f'HTTP {response.status_code}')
    except httpx.HTTPError as exc:
        errors.append(type(exc).__name__)
    # Datacenter IPs are often challenged by DuckDuckGo directly. Jina Reader
    # fetches the same page from its own network and returns markdown.
    try:
        response = await client.get(
            'https://r.jina.ai/https://lite.duckduckgo.com/lite/',
            params={'q': query},
            headers={'Accept': 'text/plain'},
        )
        if response.status_code == 200:
            results = _parse_jina_ddg(response.text)
            if results:
                return {'source': 'duckduckgo', 'results': results}
            errors.append('jina no results')
        else:
            errors.append(f'jina HTTP {response.status_code}')
    except httpx.HTTPError as exc:
        errors.append(f'jina {type(exc).__name__}')
    raise RuntimeError('DuckDuckGo failed: ' + ', '.join(errors))


async def _search_tavily(client, query, key):
    response = await client.post('https://api.tavily.com/search', json={
        'api_key': key, 'query': query, 'search_depth': 'basic',
        'include_answer': True, 'max_results': SEARCH_MAX_RESULTS,
    })
    response.raise_for_status()
    data = response.json()
    results = [{
        'title': (item.get('title') or item.get('url') or 'Result')[:200],
        'url': item.get('url') or '',
        'snippet': (item.get('content') or '')[:400],
    } for item in (data.get('results') or [])[:SEARCH_MAX_RESULTS]]
    return {'source': 'tavily', 'answer': data.get('answer'), 'results': results}


async def _search_serper(client, query, key):
    response = await client.post(
        'https://google.serper.dev/search',
        json={'q': query, 'num': SEARCH_MAX_RESULTS},
        headers={'X-API-KEY': key, 'Content-Type': 'application/json'},
    )
    response.raise_for_status()
    data = response.json()
    box = data.get('answerBox') or {}
    results = [{
        'title': (item.get('title') or item.get('link') or 'Result')[:200],
        'url': item.get('link') or '',
        'snippet': (item.get('snippet') or '')[:400],
    } for item in (data.get('organic') or [])[:SEARCH_MAX_RESULTS]]
    return {'source': 'serper', 'answer': box.get('answer') or box.get('snippet'), 'results': results}


async def _search_brave(client, query, key):
    response = await client.get(
        'https://api.search.brave.com/res/v1/web/search',
        params={'q': query, 'count': SEARCH_MAX_RESULTS},
        headers={'Accept': 'application/json', 'X-Subscription-Token': key},
    )
    response.raise_for_status()
    data = response.json()
    results = [{
        'title': (item.get('title') or item.get('url') or 'Result')[:200],
        'url': item.get('url') or '',
        'snippet': (item.get('description') or '')[:400],
    } for item in (((data.get('web') or {}).get('results')) or [])[:SEARCH_MAX_RESULTS]]
    return {'source': 'brave', 'results': results}


async def run_search(client, query):
    """Real web search. Uses a configured provider key, else Google News RSS."""
    tavily = os.environ.get('TAVILY_API_KEY', '').strip()
    serper = os.environ.get('SERPER_API_KEY', '').strip()
    brave = os.environ.get('BRAVE_API_KEY', '').strip()
    if tavily:
        return await _search_tavily(client, query, tavily)
    if serper:
        return await _search_serper(client, query, serper)
    if brave:
        return await _search_brave(client, query, brave)
    try:
        return await _search_google_news(client, query)
    except (httpx.HTTPError, RuntimeError):
        return await _search_duckduckgo(client, query)


def chat_payload(body):
    if not isinstance(body, dict):raise error(400,'Expected a chat request.')
    messages=body.get('messages')
    if not isinstance(messages,list) or not 1<=len(messages)<=500:
        raise error(400,'Use a non-empty conversation with at most 500 messages.')
    for item in messages:
        if not isinstance(item,dict) or item.get('role') not in {'system','user','assistant','tool'}:
            raise error(400,'Unsupported conversation message.')
        content=item.get('content')
        if content is not None and not isinstance(content,(str,list)):
            raise error(400,'Messages must contain text.')
        if isinstance(content,list):
            if any(not isinstance(p,dict) or p.get('type')!='text' or not isinstance(p.get('text'),str) for p in content):
                raise error(400,'This model accepts text and extracted document text. Attach a PDF or text file.')
        if content is None and not item.get('tool_calls'):
            raise error(400,'A message needs text or tool calls.')
    requested=body.get('max_tokens',2048)
    if isinstance(requested,bool) or not isinstance(requested,(int,float)) or not math.isfinite(requested) or requested<1:
        raise error(400,'Choose a positive response budget.')
    tools=body.get('tools',[])
    if not isinstance(tools,list) or len(tools)>16:
        raise error(400,'At most 16 browser tools may be enabled.')
    for tool in tools:
        if not isinstance(tool,dict) or tool.get('type')!='function' or not isinstance(tool.get('function'),dict):
            raise error(400,'Unsupported tool description.')
    payload={k:v for k,v in body.items() if k in ALLOWED}
    payload.update(model='Terminus-1',max_tokens=min(MAX_OUTPUT,int(requested)),cache_prompt=True)
    kwargs=payload.get('chat_template_kwargs',{})
    if not isinstance(kwargs,dict):raise error(400,'Invalid thinking settings.')
    if 'enable_thinking' in kwargs and not isinstance(kwargs['enable_thinking'],bool):
        raise error(400,'Invalid thinking setting.')
    payload['chat_template_kwargs']={k:v for k,v in kwargs.items() if k in {'enable_thinking','reasoning_effort'}}
    if payload.get('reasoning_effort','none') not in {'none','off','low','high'}:
        raise error(400,'Choose Thinking Off, Low, or High.')
    for key in ['thinking_budget_tokens','reasoning_budget_tokens']:
        if key in payload:
            value=payload[key]
            if isinstance(value,bool) or not isinstance(value,int) or not 0<=value<=MAX_OUTPUT:
                raise error(400,'Invalid thinking budget.')
    for key,lower,upper in [('temperature',0,2),('top_p',0,1),('min_p',0,1)]:
        if key in payload:
            value=payload[key]
            if isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value) or not lower<=value<=upper:
                raise error(400,'Invalid sampling setting.')
    if 'stream' in payload and not isinstance(payload['stream'],bool):raise error(400,'Invalid stream setting.')
    return payload


class Admission:
    def __init__(self):self.slots=asyncio.Semaphore(2);self.pending=0
    async def enter(self):
        if self.pending>=18:raise error(429,'The demo is busy. Please try again shortly.')
        self.pending+=1
        try:await asyncio.wait_for(self.slots.acquire(),timeout=30)
        except BaseException:
            self.pending-=1
            raise
    def release(self):self.pending-=1;self.slots.release()


class WebAssets(StaticFiles):
    async def get_response(self,path,scope):
        response=await super().get_response(path,scope)
        response.headers['Cache-Control']='public, max-age=31536000, immutable' if path.startswith('assets/') else 'no-cache'
        response.headers['X-Content-Type-Options']='nosniff'
        return response


def create_web_app(static_dir=None,upstream='http://127.0.0.1:8080',transport=None,usage=None):
    gate=Admission()
    usage = usage if usage is not None else UsageRecorder.from_environment()
    @asynccontextmanager
    async def lifespan(app):
        app.state.client=httpx.AsyncClient(base_url=upstream,transport=transport,headers={"Accept-Encoding":"identity"},
            timeout=httpx.Timeout(connect=10,read=300,write=30,pool=5),
            limits=httpx.Limits(max_connections=8,max_keepalive_connections=8))
        app.state.search_client=httpx.AsyncClient(follow_redirects=True,
            headers={'User-Agent':SEARCH_UA,'Accept-Encoding':'identity'},
            timeout=httpx.Timeout(connect=5,read=12,write=5,pool=5),
            limits=httpx.Limits(max_connections=4,max_keepalive_connections=4))
        app.state.search_cache={}
        yield
        await app.state.client.aclose()
        await app.state.search_client.aclose()
    app=FastAPI(title='Compact Intelligence',docs_url=None,redoc_url=None,openapi_url=None,lifespan=lifespan)
    app.add_middleware(GZipMiddleware,minimum_size=1024,compresslevel=4)
    app.add_middleware(UsageMiddleware,recorder=usage)
    app.state.admission=gate
    app.state.usage=usage

    @app.post('/api/usage/visit')
    async def usage_visit(request:Request):
        origin=request.headers.get('origin')
        if origin and (urlparse(origin).netloc!=request.headers.get('host') or urlparse(origin).scheme not in {'https','http'}):
            raise error(403,'Cross-origin analytics are disabled.')
        if not usage.enabled or usage.excluded(request.headers):
            return Response(status_code=204,headers={'Cache-Control':'no-store'})
        raw=bytearray()
        async for part in request.stream():
            raw.extend(part)
            if len(raw)>256:raise error(413,'Invalid analytics event.')
        try:body=json.loads(raw)
        except (ValueError,UnicodeError):raise error(400,'Invalid analytics event.') from None
        if not isinstance(body,dict) or set(body)!={'event_id'} or not isinstance(body['event_id'],str) or not USAGE_ID.fullmatch(body['event_id']):
            raise error(400,'Invalid analytics event.')
        if not usage.identity(request.headers).get('visitor'):
            raise error(400,'A random browser identifier is required.')
        saved=await usage.record('visit',body['event_id'],request.headers)
        return Response(status_code=204 if saved else 503,headers={'Cache-Control':'no-store'})

    @app.get('/privacy/usage',response_class=HTMLResponse)
    async def usage_privacy():
        return HTMLResponse('''<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Usage privacy · Compact Intelligence</title><main style="max-width:42rem;margin:3rem auto;padding:1rem;font:16px/1.6 system-ui">
<h1>Anonymous usage counts</h1><p>We count visits, active browsers, sessions and chat requests to understand how this demo is used.
A random browser ID lasts up to 35 days; a session rotates after 30 minutes without activity. These identify a browser, not a person.
We store only keyed hashes of these random IDs and numeric request outcomes in private Compact Intelligence storage.</p>
<p>Analytics do not store prompts, responses, document contents, names, IP addresses, browsing URLs or user-agent strings.
Per-event records expire after 35 days, with storage deletion following shortly afterward. Daily reports use Indian Standard Time.
Known bots are filtered, but automated use cannot always be distinguished from people.</p>
<p>Turn off Anonymous usage in Settings to stop future analytics from this browser. We also honor Do Not Track and Global Privacy Control.
Clearing browser storage resets its identity. Different browsers and devices count separately.</p>
<p>Classic/API requests without a browser ID are counted separately and are not treated as additional visitors.</p>
<p><a href="/">Return to chat</a></p></main>''',headers={'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'})

    @app.exception_handler(HTTPException)
    async def handled(request,exc):
        return JSONResponse({'error':{'message':str(exc.detail),'type':'request_error'}},status_code=exc.status_code,
                            headers={'Retry-After':'10'} if exc.status_code==429 else {})

    @app.get('/health')
    async def health():return {'status':'ok','model':'Terminus 1'}

    @app.get('/v1/models')
    async def models():
        return {'object':'list','data':[{'id':'Terminus-1','object':'model','owned_by':'Compact Intelligence'}]}

    async def do_search(request,query):
        if not isinstance(query,str) or not query.strip():
            raise error(400,'Provide a search query.')
        query=query.strip()[:300]
        cache=request.app.state.search_cache
        now=time.monotonic()
        cached=cache.get(query)
        if cached and now-cached[0]<SEARCH_CACHE_TTL:
            return JSONResponse(cached[1])
        try:
            payload=await run_search(request.app.state.search_client,query)
        except (httpx.HTTPError,RuntimeError,ValueError,KeyError) as exc:
            print(json.dumps({'event':'search_error','type':type(exc).__name__}),flush=True)
            raise error(502,f'Web search is unavailable right now ({str(exc)[:160]}). Try again shortly.') from None
        payload={'ok':True,'query':query,**payload}
        if len(cache)>=SEARCH_CACHE_MAX:
            cache.pop(next(iter(cache)))
        cache[query]=(now,payload)
        return JSONResponse(payload)

    @app.post('/api/search')
    async def search(request:Request):
        try:body=await request.json()
        except (ValueError,UnicodeError,RecursionError):raise error(400,'Invalid search request.') from None
        return await do_search(request,body.get('query') if isinstance(body,dict) else None)

    @app.get('/api/search')
    async def search_get(request:Request,q:str=''):
        return await do_search(request,q)

    @app.post('/v1/chat/completions')
    async def chat(request:Request):
        chunks=[];length=0
        async for part in request.stream():
            length+=len(part)
            if length>MAX_BODY:raise error(413,'This message is too large. Attach a shorter excerpt.')
            chunks.append(part)
        try:body=json.loads(b''.join(chunks))
        except (ValueError,UnicodeError,RecursionError):raise error(400,'Invalid request JSON.') from None
        payload=chat_payload(body)
        try:await gate.enter()
        except asyncio.TimeoutError:raise error(429,'Both model slots are busy. Please try again shortly.') from None
        client=request.app.state.client;response=None;handed_off=False;started=time.monotonic()
        try:
            if await request.is_disconnected():raise error(499,'Request cancelled.')
            template=await client.post('/apply-template',json=payload)
            if not template.is_success:raise error(400,'The conversation format could not be processed. Start a new chat.')
            tokens=await client.post('/tokenize',json={'content':template.json()['prompt']})
            if not tokens.is_success:raise error(400,'The conversation could not be processed.')
            prompt_tokens=len(tokens.json()['tokens'])
            room=CONTEXT_PER_CHAT-prompt_tokens-32
            if room<1:raise error(400,'This conversation is full. Start a new chat.')
            payload['max_tokens']=min(payload['max_tokens'],room)
            for key in ['thinking_budget_tokens','reasoning_budget_tokens']:
                if key in payload:payload[key]=min(payload[key],max(0,payload['max_tokens']-min(512,payload['max_tokens'])))
            if await request.is_disconnected():raise error(499,'Request cancelled.')
            response=await client.send(client.build_request('POST','/v1/chat/completions',json=payload),stream=True)
            if not response.is_success:
                await response.aread()
                raise error(503,'The model could not process this request. Try a shorter conversation.')
            if not payload.get('stream',False):
                result=await response.aread()
                return JSONResponse(json.loads(result))
            async def stream():
                tail=b''
                try:
                    async for part in response.aiter_bytes():
                        tail=(tail+part)[-16384:]
                        yield part
                finally:
                    try:
                        with anyio.CancelScope(shield=True):await response.aclose()
                    finally:gate.release()
                    finish=None;chars=0
                    for line in tail.decode('utf-8','replace').split('\n'):
                        if not line.startswith('data:'):continue
                        data=line[5:].strip()
                        if not data or data=='[DONE]':continue
                        try:event=json.loads(data)
                        except ValueError:continue
                        choice=(event.get('choices') or [{}])[0]
                        if choice.get('finish_reason'):finish=choice['finish_reason']
                        delta=choice.get('delta') or {}
                        if isinstance(delta.get('content'),str):chars+=len(delta['content'])
                    print(json.dumps({'event':'web_request','prompt_tokens':prompt_tokens,
                        'elapsed_seconds':round(time.monotonic()-started,3),
                        'thinking':payload.get('reasoning_effort','none'),
                        'finish_reason':finish,'content_chars':chars}),flush=True)
            output=StreamingResponse(stream(),media_type='text/event-stream',headers={
                'Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'})
            handed_off=True
            return output
        except HTTPException:raise
        except (httpx.HTTPError,KeyError,ValueError):
            raise error(503,'The model connection was interrupted. Please retry.') from None
        finally:
            if not handed_off:
                try:
                    if response is not None:
                        with anyio.CancelScope(shield=True):await response.aclose()
                finally:gate.release()

    # Root assets are mounted after explicit API routes by attach_assets().
    app.state.static_dir=Path(static_dir) if static_dir else None
    return app


def attach_assets(app):
    if app.state.static_dir is not None:
        app.mount('/',WebAssets(directory=app.state.static_dir,html=True),name='web_app')
    return app
