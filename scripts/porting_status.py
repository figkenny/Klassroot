# Regenerates docs/PORTING_STATUS.md: which old endpoints have a Firestore version registered in worker/index.ts.
import re, glob, os, collections
routes = set(re.findall(r'"(?:GET|POST) (/_api/[^"]+)"', open("worker/index.ts").read()))
rows = []
for f in sorted(glob.glob("endpoints/**/*_GET.ts", recursive=True) + glob.glob("endpoints/**/*_POST.ts", recursive=True)):
    m = re.match(r"endpoints/(.+)_(GET|POST)\.ts", f)
    rows.append(("/_api/" + m.group(1), sum(1 for _ in open(f))))
groups = collections.OrderedDict()
for p, l in rows:
    groups.setdefault(p.split("/")[2] if p.count("/") > 2 else "root", []).append((p, l, p in routes))
done = sum(1 for p, _ in rows if p in routes)
out = [f"# Porting status\n\n{done} of {len(rows)} endpoints are ported to Firestore (generated from `worker/index.ts`; regenerate with `python3 scripts/porting_status.py`).\n", "| Group | Ported | Remaining | Lines left |", "|---|---|---|---|"]
for g, rs in groups.items():
    d = sum(1 for r in rs if r[2])
    out.append(f"| {g} | {d} | {len(rs) - d} | {sum(r[1] for r in rs if not r[2])} |")
out.append("\n## Not ported yet\n")
for g, rs in groups.items():
    left = [r for r in rs if not r[2]]
    if left:
        out.append(f"**{g}**: " + ", ".join(r[0].split("/_api/")[1] for r in left) + "\n")
open("docs/PORTING_STATUS.md", "w").write("\n".join(out))
