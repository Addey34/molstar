import json,sys,math
from pathlib import Path
root=Path(sys.argv[1])
rows={}
for line in (root/"candidate/run.log").read_text().splitlines():
    marker="LAB blob043l integrated "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    rows.setdefault((r["fixture"],r["kind"]),[]).append(r)
assert set(rows)=={(f,k) for f in ("pair-30","pair-60","1cbs") for k in ("unit","structure")}
assert all([r["radiusOffset"] for r in rs]==[0,1,0] for rs in rows.values())
allrows=[r for rs in rows.values() for r in rs]
assert len(allrows)==18 and all(math.isfinite(r["integrated"]) and r["error"]<=1e-3 for r in allrows)
(root/"integrated-reduction.json").write_text(json.dumps(allrows,indent=2))
print("LAB blob043l summary",json.dumps(dict(cases=len(allrows),maxError=max(r["error"] for r in allrows),bytesPerSurface=4)))
