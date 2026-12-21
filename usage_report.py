"""Owner-only counts. Reads DynamoDB with the owner's AWS login, never via the demo."""
import argparse
from collections import Counter
from datetime import datetime, timedelta
import json
import time

import boto3
from boto3.dynamodb.types import TypeDeserializer
from usage_analytics import IST


def summarize(items, *, tests=False, now=None):
    now = time.time() if now is None else now
    days = {}
    all_visitors, all_sessions, all_active, all_turns = set(), set(), set(), set()
    for row in items:
        if row.get('test', False) != tests or row.get('expires_at', 0) <= now:
            continue
        day = row['pk'].rsplit('#', 1)[-1]
        bucket = days.setdefault(day, {'counts': Counter(), 'visitors': set(),
                                      'sessions': set(), 'active': set(), 'turns': set()})
        c = bucket['counts']
        kind, purpose = row.get('kind'), row.get('purpose')
        if kind == 'visit':
            c['page_visits'] += 1
        elif kind in ('generation', 'classic_generation'):
            c['generation_requests'] += 1
            if purpose == 'warmup':
                c['warmup_requests'] += 1
                continue
            if kind == 'classic_generation':
                c['classic_requests'] += 1
            if row.get('status', 500) >= 400:
                c['failed_requests'] += 1
            elif row.get('completed', False):
                c['transport_completed_requests'] += 1
            else:
                c['interrupted_requests'] += 1
            if row.get('visitor'):
                bucket['active'].add(row['visitor'])
            else:
                c['unattributed_requests'] += 1
            if row.get('turn'):
                bucket['turns'].add(row['turn'])
        for name, field in [('visitors', 'visitor'), ('sessions', 'session')]:
            if row.get(field):
                bucket[name].add(row[field])
    result = []
    for day, b in sorted(days.items()):
        result.append({'date_IST': day, **dict(b['counts']),
                       'unique_browsers': len(b['visitors']), 'sessions': len(b['sessions']),
                       'chat_active_browsers': len(b['active']), 'user_turns': len(b['turns'])})
        all_visitors.update(b['visitors']); all_sessions.update(b['sessions'])
        all_active.update(b['active']); all_turns.update(b['turns'])
    totals = Counter()
    for b in days.values():
        totals.update(b['counts'])
    return {'daily': result, 'totals': {**dict(totals),
            'unique_browsers': len(all_visitors), 'sessions': len(all_sessions),
            'chat_active_browsers': len(all_active), 'user_turns': len(all_turns)},
            'test_events_only': tests,
            'note': 'Distinct browsers, not verified people. Window uniques are deduplicated across days. '
                    'Transport completion is not a model-quality or answer-correctness measure.'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--profile', default='dest')
    parser.add_argument('--region', default='us-east-1')
    parser.add_argument('--table', default='ci-terminus-space-usage-v1')
    parser.add_argument('--days', type=int, default=7)
    parser.add_argument('--test-only', action='store_true')
    args = parser.parse_args()
    if not 1 <= args.days <= 35:
        parser.error('--days must be between 1 and 35')
    session = boto3.Session(profile_name=args.profile, region_name=args.region)
    if session.client('sts').get_caller_identity()['Account'] != '980222010108':
        raise SystemExit('Usage reads must use the Compact Intelligence account.')
    client, deserialize = session.client('dynamodb'), TypeDeserializer().deserialize
    today = datetime.now(IST).date()
    rows = []
    for offset in range(args.days):
        day = (today - timedelta(days=offset)).isoformat()
        query = dict(TableName=args.table, ConsistentRead=True,
                     KeyConditionExpression='pk = :day',
                     ExpressionAttributeValues={':day': {'S': 'space#terminus-1#' + day}})
        while True:
            response = client.query(**query)
            rows.extend({k: deserialize(v) for k, v in item.items()} for item in response['Items'])
            if not response.get('LastEvaluatedKey'):
                break
            query['ExclusiveStartKey'] = response['LastEvaluatedKey']
    report = summarize(rows, tests=args.test_only)
    report['checked_at_IST'] = datetime.now(IST).isoformat()
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
