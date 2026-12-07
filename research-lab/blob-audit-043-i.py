import json,sys
from pathlib import Path
root=Path(sys.argv[1])
rows={}
for line in (root/"candidate/run.log").read_text().splitlines():
    marker="LAB blob043i bounds "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    rows.setdefault((r["fixture"],r["kind"],r["count"],r["strategy"]),[]).append(r)
assert set(rows)=={(f,k,c,s) for f in ("pair-30","pair-60","1cbs") for k in ("unit","structure") for c in (1,4,16) for s in ("heuristic","grid-box","field-box")}
assert all([r["radiusOffset"] for r in rs]==[0,1,0] for rs in rows.values())
allrows=[r for rs in rows.values() for r in rs]
assert len(allrows)==162 and all(r["boxOutside"]==0 and r["fieldOutside"]==0 and r["vertices"]>0 for r in allrows)
assert all(r["outside"]==0 for r in allrows if r["strategy"]!="heuristic")
pairs=[]
for f,k,c,_ in sorted(key for key in rows if key[3]=="heuristic"):
    for a,b,d in zip(rows[(f,k,c,"heuristic")],rows[(f,k,c,"grid-box")],rows[(f,k,c,"field-box")]):
        assert a["vertices"]==b["vertices"]==d["vertices"]
        pairs.append(dict(fixture=f,kind=k,count=c,offset=a["radiusOffset"],heuristic=a["radius"],grid=b["radius"],field=d["radius"],heuristicOutside=a["outside"],gridOutside=b["outside"],fieldOutside=d["outside"],fallback=d["fallback"]))
        print("LAB blob043i comparison",json.dumps(pairs[-1]))
(root/"gpu-bounds.json").write_text(json.dumps(dict(rows=allrows,pairs=pairs),indent=2))
print("LAB blob043i summary",json.dumps(dict(cases=len(allrows),comparisons=len(pairs),heuristicViolations=sum(r["heuristicOutside"]>0 for r in pairs),gridViolations=0,fieldViolations=0,fallbacks=sum(r['fallback'] for r in pairs))))
