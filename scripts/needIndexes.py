# Reads the recorded queries (QLOG file) and lists the composite indexes they need that firestore.indexes.json does not have yet.
# python3 scripts/needIndexes.py queries.jsonl [--write]
import json, sys
log, write = sys.argv[1], "--write" in sys.argv
EQ = {"==", "in"}
RANGE = {"<", "<=", ">", ">=", "!="}
need = {}
for line in open(log):
    e = json.loads(line)
    q = e["q"]; coll = e["collection"]
    where = q.get("where", []) or []; order = q.get("orderBy", []) or []
    eq = []; rng = []; arr = []
    for f, op, _ in where:
        (eq if op in EQ else rng if op in RANGE else arr).append(f)
    order = [(f, (d or "asc")) for f, d in order]
    sums = e.get("sums") or []
    # fields: equality (any order) | array-contains | then range+order fields | then summed field
    tail = []
    for f in rng:
        if f not in [t[0] for t in tail]: tail.append((f, "asc"))
    for f, d in order:
        if f in [t[0] for t in tail]:
            tail = [(g, d if g == f else dd) for g, dd in tail]
        else: tail.append((f, d))
    for s in sums:
        if s not in [t[0] for t in tail] and s not in eq: tail.append((s, "asc"))
    eqs = sorted(set(eq))
    # no composite index needed for: only equality filters (no order, no sum), or one field alone
    n_fields = len(eqs) + len(set(arr)) + len(tail)
    if n_fields <= 1 and not arr: continue
    if len(set(arr)) == 1 and not eqs and not tail: continue
    if not tail and not arr and not sums: continue
    if not tail and not arr: continue
    key = (coll, tuple(eqs), tuple(sorted(set(arr))), tuple(tail))
    need[key] = need.get(key, 0) + 1

d = json.load(open("firestore.indexes.json"))
def sig(idx):
    fs = idx["fields"]
    return fs
def covers(idx, coll, eqs, arr, tail):
    if idx["collectionGroup"] != coll: return False
    fs = idx["fields"]
    names = [f["fieldPath"] for f in fs]
    pre = [f for f in fs if "arrayConfig" not in f]
    # equality fields first (any order), array field(s), then tail in order
    ne, na = len(eqs), len(arr)
    head = fs[: ne + na]
    if sorted([f["fieldPath"] for f in head if "arrayConfig" not in f]) != list(eqs): return False
    if sorted([f["fieldPath"] for f in head if "arrayConfig" in f]) != list(arr): return False
    rest = fs[ne + na:]
    if len(rest) != len(tail): return False
    ok = all(r["fieldPath"] == t[0] for r, t in zip(rest, tail))
    if not ok: return False
    same = all(((r.get("order") or "ASCENDING") == "ASCENDING") == (t[1] == "asc") for r, t in zip(rest, tail))
    rev = all(((r.get("order") or "ASCENDING") == "ASCENDING") == (t[1] != "asc") for r, t in zip(rest, tail))
    return same
missing = []
for (coll, eqs, arr, tail), n in sorted(need.items()):
    if not any(covers(i, coll, eqs, arr, tail) for i in d["indexes"]):
        missing.append((coll, eqs, arr, tail, n))
print(f"{len(need)} query shapes need a composite index; {len(missing)} are missing:")
for coll, eqs, arr, tail, n in missing:
    print("  ", coll, "eq=", list(eqs), "array=", list(arr), "then", [f"{f} {dd}" for f, dd in tail], f"({n}x)")
if write and missing:
    for coll, eqs, arr, tail, n in missing:
        fields = [{"fieldPath": f, "order": "ASCENDING"} for f in eqs] + [{"fieldPath": f, "arrayConfig": "CONTAINS"} for f in arr] + [{"fieldPath": f, "order": "ASCENDING" if dd == "asc" else "DESCENDING"} for f, dd in tail]
        d["indexes"].append({"collectionGroup": coll, "queryScope": "COLLECTION", "fields": fields})
    json.dump(d, open("firestore.indexes.json", "w"), indent=2)
    print("written")
