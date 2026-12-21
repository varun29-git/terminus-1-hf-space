import json
import time
import uuid

import boto3
from fastapi.testclient import TestClient
import httpx
from moto import mock_aws
import pytest

from usage_analytics import UsageRecorder
from usage_report import summarize
from web_gateway import create_web_app


@pytest.fixture
def recorder():
    with mock_aws():
        client = boto3.client('dynamodb', region_name='us-east-1')
        client.create_table(TableName='usage', BillingMode='PAY_PER_REQUEST',
                            AttributeDefinitions=[{'AttributeName': k, 'AttributeType': 'S'} for k in ('pk','sk')],
                            KeySchema=[{'AttributeName':'pk','KeyType':'HASH'}, {'AttributeName':'sk','KeyType':'RANGE'}])
        yield UsageRecorder(client, 'usage', 'private-unit-test-hash-key-123456789', 'internal-check')


def headers(**extra):
    return {'user-agent':'Mozilla/5.0', 'x-ci-visitor': 'a'*32,
            'x-ci-session': 'b'*32, 'x-ci-turn': 'c'*32, **extra}


def rows(recorder):
    from boto3.dynamodb.types import TypeDeserializer
    de = TypeDeserializer().deserialize
    return [{k:de(v) for k,v in row.items()} for row in recorder.client.scan(TableName='usage')['Items']]


def test_retry_is_idempotent_and_metadata_is_allowlisted(recorder):
    event = uuid.uuid4().hex
    for _ in range(2):
        assert recorder.record_sync('visit', event, headers(), prompt='must never persist', ip='1.2.3.4')
    data = rows(recorder)
    assert len(data) == 1
    assert not any(word in json.dumps(data,default=str) for word in ['must never persist', '1.2.3.4', 'Mozilla', 'a'*32])
    assert set(data[0]) == {'pk','sk','kind','at','expires_at','test','visitor','session','turn'}
    assert data[0]['expires_at'] - data[0]['at'] == 35*86400


@pytest.mark.parametrize('extra', [{'dnt':'1'}, {'sec-gpc':'1'}, {'x-ci-usage-opt-out':'1'}, {'user-agent':'Googlebot'}])
def test_privacy_and_known_bots_do_not_write(recorder, extra):
    recorder.record_sync('visit', uuid.uuid4().hex, headers(**extra))
    assert rows(recorder) == []


def upstream(request):
    if request.url.path == '/apply-template': return httpx.Response(200, json={'prompt':'only in memory'})
    if request.url.path == '/tokenize': return httpx.Response(200, json={'tokens':[1,2,3]})
    if request.url.path == '/v1/chat/completions':
        body = json.loads(request.content)
        if body.get('stream'):
            return httpx.Response(200, headers={'content-type':'text/event-stream'},
                content=b'data: {"choices":[{"delta":{"content":"OK"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
        return httpx.Response(200, json={'choices':[{'message':{'content':'OK'},'finish_reason':'stop'}]})
    raise AssertionError(request.url.path)


def test_gateway_stream_nonstream_validation_and_failed_requests(recorder):
    app = create_web_app(transport=httpx.MockTransport(upstream), usage=recorder)
    with TestClient(app) as client:
        for stream in (True,False):
            response = client.post('/v1/chat/completions', headers=headers(), json={
                'messages':[{'role':'user','content':'private text'}], 'stream':stream})
            assert response.status_code == 200
            assert 'OK' in response.text
        assert client.post('/v1/chat/completions', headers=headers(), json={}).status_code == 400
        assert app.state.admission.pending == 0
    data = rows(recorder)
    assert len(data) == 3
    assert sorted(int(row['status']) for row in data) == [200,200,400]
    assert 'private text' not in json.dumps(data,default=str)
    assert summarize(data)['totals']['user_turns'] == 1


def test_visit_endpoint_bounded_same_origin_and_idempotent(recorder):
    with TestClient(create_web_app(usage=recorder)) as client:
        body = {'event_id':uuid.uuid4().hex}
        for _ in range(2):
            assert client.post('/api/usage/visit',headers=headers(origin='https://testserver'),json=body).status_code == 204
        assert client.post('/api/usage/visit',headers=headers(origin='https://other.example'),json=body).status_code == 403
        assert client.post('/api/usage/visit',headers=headers(),json={**body,'prompt':'no'}).status_code == 400
        assert client.post('/api/usage/visit',headers=headers(),content='x'*257).status_code == 413
        assert client.get('/privacy/usage').status_code == 200
        assert client.get('/api/usage/stats').status_code == 404
    assert len(rows(recorder)) == 1


def test_analytics_failure_cannot_break_chat(recorder, monkeypatch):
    def fail(item): raise RuntimeError('secret must not be logged')
    monkeypatch.setattr(recorder,'_put',fail)
    with TestClient(create_web_app(usage=recorder, transport=httpx.MockTransport(upstream))) as client:
        response = client.post('/v1/chat/completions',headers=headers(),json={
            'messages':[{'role':'user','content':'hello'}], 'stream':True})
        assert response.status_code == 200 and '[DONE]' in response.text
        assert client.post('/api/usage/visit',headers=headers(),json={'event_id':uuid.uuid4().hex}).status_code == 503


def test_window_uniques_not_summed_and_internal_checks_excluded():
    base = {'expires_at':time.time()+10000, 'kind':'generation','purpose':'chat',
            'status':200,'completed':True,'visitor':'browser1','session':'session1','turn':'turn1'}
    events = [dict(base, pk='space#terminus-1#2026-12-20'), dict(base,pk='space#terminus-1#2026-12-21'),
              dict(base,pk='space#terminus-1#2026-12-21',test=True,visitor='internal'),
              dict(base,pk='space#terminus-1#2026-12-21',purpose='warmup',visitor='warmup-only')]
    summary = summarize(events)
    assert summary['totals']['unique_browsers'] == 1
    assert summary['totals']['user_turns'] == 1
    assert summary['totals']['warmup_requests'] == 1
    assert len(summary['daily']) == 2
    assert summarize(events, tests=True)['totals']['unique_browsers'] == 1
