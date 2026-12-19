"""Conversation and stream handling, independent of the serving framework."""
from __future__ import annotations

import json
import re

MODES = ('Off', 'Low', 'High')
CONTEXT_PER_CHAT = 40960
MAX_OUTPUT = 32768
DEFAULT_BUDGETS = {'Off': 2048, 'Low': 8192, 'High': 16384}
SYSTEM = "You are Terminus 1, a helpful multilingual assistant by Compact Intelligence. Answer clearly in the user's language."


def messages_for(message, history):
    if not isinstance(message,str) or not message.strip():
        raise ValueError('Enter a message to start the conversation.')
    messages=[{'role':'system','content':SYSTEM}]
    for item in history:
        if isinstance(item,dict) and item.get('role') in ('user','assistant'):
            content=item.get('content')
            if isinstance(content,str) and content.strip():
                messages.append({'role':item['role'],'content':content})
    messages.append({'role':'user','content':message})
    return messages


def request_for(message,history,mode,budget):
    if mode not in MODES:raise ValueError('Choose a supported thinking level.')
    budget=int(budget)
    if not 128<=budget<=MAX_OUTPUT:raise ValueError('Choose a response budget between 128 and 32,768 tokens.')
    kwargs={'enable_thinking':mode!='Off'}
    if mode!='Off':kwargs['reasoning_effort']=mode.lower()
    return dict(model='Terminus-1',messages=messages_for(message,history),
                chat_template_kwargs=kwargs,reasoning_format='deepseek',stream=True,
                temperature=.7,top_p=.95,top_k=40,max_tokens=budget,cache_prompt=True)


def visible_text(raw):
    # The server normally separates reasoning. Handle raw leading markers and
    # incomplete marker fragments without leaking them during streaming.
    if '</think>' in raw:raw=raw.rsplit('</think>',1)[1]
    elif '<think>' in raw:raw=raw.split('<think>',1)[0]
    raw=re.sub(r'<\|[^>]*\|>','',raw)
    for marker in ('<think>','</think>'):
        for n in range(1,len(marker)):
            if raw.endswith(marker[:n]):return raw[:-n].lstrip()
    return raw.lstrip()


def stream_events(lines):
    for line in lines:
        if isinstance(line,bytes):line=line.decode('utf-8')
        if not line.startswith('data:'):continue
        data=line[5:].strip()
        if data=='[DONE]':return
        if data:yield json.loads(data)
