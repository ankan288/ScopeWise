"""Check proposed API example files locally. No network, server or model required."""
import json, csv
from pathlib import Path
from jsonschema import Draft202012Validator as Validator
ROOT = Path(__file__).resolve().parents[1]
def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))
api = read("contracts/openapi.json")
schemas = api["components"]["schemas"]
def check(name, payload):
    schema = {"components": api["components"], "$ref": "#/components/schemas/" + name}
    Validator(schema).validate(payload)
for schema in schemas.values():
    Validator.check_schema(schema)
for stage in ("a", "b"):
    Validator.check_schema(read("contracts/pass-" + stage + ".schema.json"))
with (ROOT / 'planning/field-catalog.csv').open(encoding="utf-8-sig") as f:
    priorities = {r['field']:r['minimum_priority'] for r in csv.DictReader(f)}
def unique(records):
    mapping = {d['field']:d for d in records}
    assert len(mapping) == len(records)
    return mapping
def quotes(item, sources):
    for e in item['evidence']:
        assert e['quote'] in sources[e['source']]
before, history, counts = [], [], []
for v in range(1, 6):
    batch = {}
    for name in ["Analyze", "Analysis", "Check", "Readiness"]:
        batch[name] = read(f"fixtures/v{v}-{name.lower()}.json")
        check(name, batch[name])
    a, b, c, r = batch.values()
    assert a['request_id'] == b['request_id'] and c['request_id'] == r['request_id']
    assert a['base_version'] == b['base_version'] == v - 1
    assert c['version'] == r['version'] == v
    assert a['messages'] == c['messages'] and a['messages'][:-1] == history
    assert a['current'] == before
    history = a['messages']
    sources = {s['id']:s['text'] for s in history}
    assert list(sources) == [f'm{i}' for i in range(v)]
    old, delta, after = unique(before), unique(b['changes']), unique(c['decisions'])
    assert set(after) == set(priorities)
    for key, rec in after.items():
        quotes(rec, sources)
        assert rec['priority'] == priorities[key]
        if key in delta:
            edit = delta[key]
            quotes(edit, sources)
            assert any(e['source'] == f'm{v-1}' for e in edit['evidence'])
            expected = 'confirmed' if edit['status'] == 'pending_review' else edit['status']
            assert rec['status'] == expected and rec['value'] == edit['value']
            previous = old[key]['evidence'] if expected == 'disputed' else []
            assert rec['evidence'] == previous + edit['evidence']
        elif v > 1:
            assert old[key] == rec
        else:
            assert rec['status']=='missing'
    blockers = [k for k,d in after.items() if d['status']=='disputed' or
                (d['priority']=='high' and d['status']!='confirmed')]
    assert r['blockers'] == blockers and r['ready'] == (not blockers)
    counts.append(len(blockers))
    before = c['decisions']
check("Error", read("fixtures/outage.json"))
check("Health", read("fixtures/health.json"))
assert counts == [5,2,0,1,0]
print("PASS | 22 example payloads | snapshot blockers", counts)
print("Documents and synthetic examples only. No app, AI, approval or user test ran.")
