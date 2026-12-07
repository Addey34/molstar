import json,sys
from pathlib import Path
root=Path(sys.argv[1])
rows={}
for line in (root/"run.log").read_text().splitlines():
    marker="LAB blob043e row "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    rows.setdefault((r["fixture"],r["kind"]),[]).append(r)
assert set(rows)=={(f,k) for f in ("pair-30","pair-60","1cbs") for k in ("unit","structure")}
for key,rs in rows.items():
    assert [r["radiusOffset"] for r in rs]==[0,1,0]
    assert rs[0]["digest"]==rs[2]["digest"]
    assert all(r["max"]<=r["radius"]+1e-4 and r["vertices"]>0 for r in rs)
allrows=[r for rs in rows.values() for r in rs]
summary=dict(cases=len(rows),updates=len(allrows),original_violations=sum(r["oldOutside"]>0 for r in allrows),rows=allrows)
(root/"summary.json").write_text(json.dumps(summary,indent=2))
print("LAB blob043e summary",json.dumps({k:v for k,v in summary.items() if k!="rows"}))
