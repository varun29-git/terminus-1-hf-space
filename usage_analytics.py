"""Private, content-free Space usage. No IPs, prompts, URLs or user agents persist."""
from __future__ import annotations

import hmac
import hashlib
import json
import os
import re
import time
import uuid
from datetime import datetime, timedelta, timezone
from http.cookies import SimpleCookie

import anyio
from botocore.config import Config
from botocore.exceptions import ClientError

IST = timezone(timedelta(hours=5, minutes=30))
ID = re.compile(r"^[a-f0-9]{32}$")
BOTS = re.compile(r"bot\b|crawler|spider|headless|monitor|uptime|python-requests|curl/", re.I)
RETENTION_DAYS = 35


class UsageRecorder:
    def __init__(self, client=None, table="", secret="", test_secret=""):
        self.client = client
        self.table = table
        self.secret = secret.encode()
        self.test_secret = test_secret
        self.enabled = bool(client and table and len(secret) >= 32)
        self.limiter = anyio.CapacityLimiter(4)
        self.pending = 0

    @classmethod
    def from_environment(cls):
        try:
            settings = json.loads(os.getenv("CI_USAGE_CONFIG", "{}"))
            if not isinstance(settings, dict):
                return cls()
        except ValueError:
            return cls()
        table = settings.get("table", "")
        secret = settings.get("hash_key", "")
        key = settings.get("access_key_id", "")
        access_secret = settings.get("secret_access_key", "")
        if not (table and secret and key and access_secret):
            return cls()
        import boto3
        client = boto3.client(
            "dynamodb", region_name=settings.get("region", "us-east-1"),
            aws_access_key_id=key, aws_secret_access_key=access_secret,
            config=Config(connect_timeout=2, read_timeout=3,
                          retries={"mode": "standard", "total_max_attempts": 3}),
        )
        return cls(client, table, secret, settings.get("test_key", ""))

    def digest(self, kind, value):
        if not isinstance(value, str) or not ID.fullmatch(value):
            return None
        return hmac.new(self.secret, (kind + ":" + value).encode(), hashlib.sha256).hexdigest()

    def identity(self, headers):
        """Random first-party IDs only; never derive identities from network metadata."""
        cookies = SimpleCookie()
        try:
            cookies.load(headers.get("cookie", ""))
        except Exception:
            pass
        def value(name, cookie):
            return headers.get(name) or (cookies[cookie].value if cookie in cookies else "")
        return {
            "visitor": self.digest("visitor", value("x-ci-visitor", "ci_usage_visitor")),
            "session": self.digest("session", value("x-ci-session", "ci_usage_session")),
            "turn": self.digest("turn", headers.get("x-ci-turn", "")),
        }

    def excluded(self, headers):
        return (headers.get("dnt") == "1" or headers.get("sec-gpc") == "1"
                or headers.get("x-ci-usage-opt-out") == "1"
                or bool(BOTS.search(headers.get("user-agent", ""))))

    def is_test(self, headers):
        return bool(self.test_secret and hmac.compare_digest(
            headers.get("x-ci-usage-test", "").encode(), self.test_secret.encode()))

    def build_record(self, kind, event_id, headers, *, at=None, **fields):
        if not self.enabled or self.excluded(headers):
            return None
        if kind not in {"visit", "generation", "classic_generation"}:
            raise ValueError("Unsupported analytics event")
        if not ID.fullmatch(event_id):
            raise ValueError("Invalid analytics event ID")
        at = time.time() if at is None else at
        day = datetime.fromtimestamp(at, IST).date().isoformat()
        item = {
            "pk": {"S": "space#terminus-1#" + day},
            "sk": {"S": kind + "#" + self.digest("event", event_id)},
            "kind": {"S": kind}, "at": {"N": str(int(at))},
            "expires_at": {"N": str(int(at) + RETENTION_DAYS * 86400)},
            "test": {"BOOL": self.is_test(headers)},
        }
        for key, value in self.identity(headers).items():
            if value:
                item[key] = {"S": value}
        # Explicit allowlist: callers cannot accidentally store request content.
        for key in ("status", "completed", "purpose"):
            value = fields.get(key)
            if key == "status" and type(value) is int:
                item[key] = {"N": str(value)}
            elif key == "completed" and type(value) is bool:
                item[key] = {"BOOL": value}
            elif key == "purpose" and value in {"chat", "warmup", "api"}:
                item[key] = {"S": value}
        return item

    def _put(self, item):
        try:
            self.client.put_item(TableName=self.table, Item=item,
                                 ConditionExpression="attribute_not_exists(pk)")
            return True
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
                return True  # Safe retry; never count a visit/event twice.
            raise

    def record_sync(self, kind, event_id, headers, **fields):
        try:
            item = self.build_record(kind, event_id, headers, **fields)
            if item is None:
                return True
            return self._put(item)
        except Exception as exc:
            print(json.dumps({"event": "usage_write_failed", "type": type(exc).__name__}), flush=True)
            return False

    async def record(self, kind, event_id, headers, **fields):
        if self.pending >= 16:
            print('{"event":"usage_write_failed","type":"CapacityLimit"}', flush=True)
            return False
        self.pending += 1
        try:
            item = self.build_record(kind, event_id, headers, **fields)
            if item is None:
                return True
            # Streaming responses are sent before this call. Analytics never holds
            # a model slot and uses a separate bounded thread pool.
            with anyio.CancelScope(shield=True):
                return await anyio.to_thread.run_sync(self._put, item, limiter=self.limiter)
        except Exception as exc:
            # No exception messages: SDK errors can contain request metadata.
            print(json.dumps({"event": "usage_write_failed", "type": type(exc).__name__}), flush=True)
            return False
        finally:
            self.pending -= 1


class UsageMiddleware:
    """Observe transport completion without consuming request/response bodies."""
    def __init__(self, app, recorder):
        self.app = app
        self.recorder = recorder

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope.get("method") != "POST" or scope.get("path") != "/v1/chat/completions":
            return await self.app(scope, receive, send)
        from starlette.datastructures import Headers
        headers = Headers(scope=scope)
        event_id = uuid.uuid4().hex
        status, completed = 500, False
        async def observe(message):
            nonlocal status, completed
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)
            if message["type"] == "http.response.body" and not message.get("more_body", False):
                completed = True
        try:
            await self.app(scope, receive, observe)
        finally:
            purpose = headers.get("x-ci-usage-purpose", "api")
            await self.recorder.record("generation", event_id, headers,
                                       status=status, completed=completed, purpose=purpose)
