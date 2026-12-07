import json,sys
from pathlib import Path
root=Path(sys.argv[1])
rows={}
for line in (root/"run.log").read_text().splitlines():
    marker="LAB blob043 row "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    key=r["blobSize"],r["gapFraction"],r["method"]
    assert key not in rows
    assert r["vertices"]>0 and r["triangles"]>0
    assert r["farthest"]<=r["support"]+1e-4
    rows[key]=r
assert set(rows)=={(s,g,m) for s in (8,30,60) for g in (.25,.6,.9) for m in ("grid","clustering")}
summary=dict(cases=len(rows),violations=sum(r["outside"]>0 for r in rows.values()),
             max_excess=max(r["excess"] for r in rows.values()),rows=list(rows.values()))
(root/"summary.json").write_text(json.dumps(summary,indent=2))
print("LAB blob043 summary",json.dumps({k:v for k,v in summary.items() if k!="rows"}))
