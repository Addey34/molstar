import json,sys
from pathlib import Path
root=Path(sys.argv[1])
rows={}
for line in (root/"run.log").read_text().splitlines():
    marker="LAB blob043b row "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    key=r["label"],r["method"]
    assert key not in rows
    assert r["resolution"]==({"pair-8":.5,"pair-30":1.5,"pair-60":3,"1cbs-8":.5,"1cbs-30":1.5}[r["label"]])
    assert r["gpuVertices"]>0 and r["cpuVertices"]>0
    assert r["gpu"]["boxOutside"]==0 and r["gpu"]["radius"]<=r["boxRadius"]+1e-3
    assert r["cpu"]["radius"]<=r["cpuExpanded"]
    assert r["range"]["complete"] and r["outsideRange"]==0 and r["gpu"]["radius"]<=r["rangeRadius"]+1e-3
    rows[key]=r
assert set(rows)=={(n,m) for n in ("pair-8","pair-30","pair-60","1cbs-8","1cbs-30") for m in ("grid","clustering")}
result=dict(cases=len(rows),gpu_violations=sum(r["gpu"]["outside"]>0 for r in rows.values()),cpu_violations=sum(r["cpu"]["outside"]>0 for r in rows.values()),rows=list(rows.values()))
(root/"summary.json").write_text(json.dumps(result,indent=2))
print("LAB blob043c summary",json.dumps({k:v for k,v in result.items() if k!="rows"}))
