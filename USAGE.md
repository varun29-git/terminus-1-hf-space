# Private Space usage counts

The hosted app counts page visits, distinct browsers, sessions, submitted user
turns, generation requests and transport outcomes. It does not identify people.
Cleared storage, multiple devices and multiple browsers affect browser counts.
Known bots are filtered; this is usage analytics, not verified-human traffic.

The main app generates random browser IDs in first-party local storage, renewed
after 35 days. Session storage rotates its ID after 30 minutes without activity.
A separate random ID follows a user turn through tool hops and recovery calls.
No message, document, tool arguments or thread names enter these IDs.

The server stores keyed hashes of random IDs, date/time, event kind and numeric
request outcomes in a private DynamoDB table. No IP addresses, prompts, model
responses, full URLs, referrers or user agents are persisted by analytics. The
existing search-error logger also omits the query. Events have a 35-day TTL;
DynamoDB deletes expired records asynchronously. Reports exclude expired rows.

Anonymous usage can be disabled in Settings. Do Not Track and Global Privacy
Control are honored. Requests from opted-out clients are excluded, rather than
counted as additional anonymous visitors. The default public UI stays the same.
The privacy explanation is available at `/privacy/usage`.

## Durable storage and permissions

`usage_infrastructure.yaml` creates one encrypted, private, on-demand table with
deletion protection, retention on stack deletion and a write-capacity ceiling.
There is no VM or public analytics database. The dedicated Space principal can
only PutItem into this table, with an allowed key prefix and attribute allowlist.
It cannot read usage, access training data or manage AWS resources.

Install a single **Space secret** `CI_USAGE_CONFIG`, containing JSON with `table`,
`region`, `access_key_id`, `secret_access_key`, `hash_key` and `test_key`. Keep its
value outside Git. Use fresh, independent random keys for hashing and synthetic
test marking. Owner AWS credentials never belong in this secret. Missing
configuration disables analytics without disabling chat.

Generation telemetry runs after the streaming response is sent and the model
slot is released. A bounded worker pool handles SDK calls. Writes have short
timeouts and bounded retries. A failed write produces a content-free
`usage_write_failed` event and never fails inference. Such an outage can cause
undercounting; this is not an exactly-once, lossless audit trail. Visit delivery
has bounded browser retries with a stable event ID; conditional writes prevent
duplicate counts. Confirmed writes survive container rebuilds and restarts.

Classic-interface generations and API requests without a browser ID are
reported as unattributed requests, rather than invented additional users.
Warm-up requests are separate and do not contribute visitors or active users.
HTTP stream completion does not establish answer correctness, EOS completion
or user satisfaction.

## Owner report

Using the Compact Intelligence AWS login:

```bash
python usage_report.py --profile dest --days 7
```

Dates use IST. Unique browsers, sessions and turns are deduplicated **across**
the requested date window; daily uniques must not be added together. Data older
than 35 days is not retained. Output contains counts only, never identifiers.
Synthetic qualification requests carry the secret `X-CI-Usage-Test` header and
are excluded by default; inspect them with `--test-only`.

This starts measuring on deployment. It cannot reconstruct historic unique
visitors from older logs.

## Checks

```bash
pip install -r requirements.txt pytest 'moto[dynamodb]'
pytest -q test_usage_analytics.py
cd frontend && npm ci && npm run build
```

The tests check write idempotency, metadata exclusion, opt-out, bot filtering,
streaming and non-streaming inference, failed requests, origin/body validation,
separate test traffic and cross-day deduplication. Live qualification must also
confirm private writes and the principal's denied read access.
