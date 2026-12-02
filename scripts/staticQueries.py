# Reads the source code and writes one JSON line per database query it finds (collection, filters, ordering), for scripts/needIndexes.py.
# This catches queries the tests never run.
import re, sys, json, glob
out = []
def balanced(s, i):
    # s[i] == '(' ; returns index after matching ')'
    d = 0; instr = None; j = i
    while j < len(s):
        c = s[j]
        if instr:
            if c == "\\": j += 1
            elif c == instr: instr = None
        else:
            if c in "\"'`": instr = c
            elif c == "(": d += 1
            elif c == ")":
                d -= 1
                if d == 0: return j + 1
        j += 1
    return len(s)
for path in glob.glob("firebase/**/*.ts", recursive=True):
    if "/test/" in path or "/migrate/" in path: continue
    s = open(path).read()
    for m in re.finditer(r"\.(query|aggregate)\s*(?:<[^()]*?>)?\s*\(", s):
        kind = m.group(1)
        start = m.end() - 1
        end = balanced(s, start)
        call = s[start:end]
        cm = re.match(r"\(\s*(?:(C\.\w+)|\"(\w+)\"|`(\w+)[`/$])", call)
        if not cm: continue
        coll = cm.group(1) or cm.group(2) or cm.group(3)
        if coll.startswith("C."): coll = coll[2:]
        where = re.findall(r"\[\s*\"([\w.]+)\"\s*,\s*\"(==|!=|<=|>=|<|>|in|array-contains)\"\s*,", call)
        wm = re.search(r"where:\s*\[", call)
        if not wm: continue
        order = re.findall(r"\[\s*\"([\w.]+)\"\s*(?:,\s*\"(asc|desc)\")?\s*\]", call[call.find("orderBy"):] if "orderBy" in call else "")
        sums = re.findall(r"sumField:\s*\"(\w+)\"", call)
        out.append({"collection": coll, "q": {"where": [[f, op, 0] for f, op in where], "orderBy": [[f, d or "asc"] for f, d in order]}, "sums": sums, "src": path})
for o in out: print(json.dumps(o))
