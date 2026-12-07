import json,sys,math
from pathlib import Path
root=Path(sys.argv[1])
for variant in ("baseline","candidate"):
    rows=[json.loads(line.split("LAB blob043n render ",1)[1]) for line in (root/variant/"run.log").read_text().splitlines() if "LAB blob043n render " in line]
    assert len(rows)>=3 and [r["offset"] for r in rows if r["object"]==0]==[0,1,0]
    assert all(r["outside"]==r["localOutside"]==0 and r["vertices"]>0 and r["instances"]>0 and math.isfinite(r["oldRadius"]) and r["localRadius"]+1e-6>=r["oldRadius"] for r in rows)
    print("LAB blob043n summary",json.dumps(dict(variant=variant,rows=len(rows),maxExpansion=max(r["localRadius"]/r["oldRadius"]-1 for r in rows),maxElapsed=max(r["elapsed"] for r in rows))))
