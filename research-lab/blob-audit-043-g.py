import json,sys
from pathlib import Path
root=Path(sys.argv[1])
rows={}
for line in (root/"candidate/run.log").read_text().splitlines():
    marker="LAB blob043g strategy "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    key=(r["fixture"],r["kind"],r["count"],r["strategy"])
    rows.setdefault(key,[]).append(r)
expected={(f,k,c,s) for f in ("pair-30","pair-60","1cbs") for k in ("unit","structure") for c in (1,4,16) for s in ("expanded","box-center","native")}
assert set(rows)==expected
assert all([r["radiusOffset"] for r in rs]==[0,1,0] for rs in rows.values())
allrows=[r for rs in rows.values() for r in rs]
assert len(allrows)==162 and all(r["outside"]==0 and r["radius"]+1e-4>=r["maxDistance"] for r in allrows)
comparisons=[]
for f,k,c,_ in sorted(key for key in rows if key[3]=="expanded"):
    for i in range(3):
        a,b,n=[rows[(f,k,c,s)][i] for s in ("expanded","box-center","native")]
        comparisons.append(dict(fixture=f,kind=k,count=c,offset=a["radiusOffset"],expanded=a["radius"],box=b["radius"],native=n["radius"]))
        print("LAB blob043g comparison",json.dumps(comparisons[-1]))
(root/"tightness.json").write_text(json.dumps(dict(rows=allrows,comparisons=comparisons),indent=2))
print("LAB blob043g summary",json.dumps(dict(cases=len(allrows),comparisons=len(comparisons),outside=0)))
