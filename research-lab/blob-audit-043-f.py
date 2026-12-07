import json,sys
from pathlib import Path
root=Path(sys.argv[1])
rows={}
for variant in ("baseline","candidate"):
    out={}
    for line in (root/variant/"run.log").read_text().splitlines():
        if "LAB blob043f row " not in line: continue
        r=json.loads(line.split("LAB blob043f row ",1)[1])
        out.setdefault((r["fixture"],r["kind"]),[]).append(r)
    assert set(out)=={(f,k) for f in ("pair-30","pair-60","1cbs") for k in ("unit","structure")}
    assert all([r["radiusOffset"] for r in rs]==[0,1,0] for rs in out.values())
    rows[variant]=out
assert (root/"baseline/source.txt").read_text()!=(root/"candidate/source.txt").read_text()
result=[]
for key,old in rows["baseline"].items():
    for a,b in zip(old,rows["candidate"][key]):
        assert all(a[k]==b[k] for k in ("digest","vertices","triangles","oldOutside","radiusOffset","oldRadius"))
        assert a["vertices"]>0 and b["max"]<=b["radius"]+1e-4 and b["transformedOutside"]==0
        result.append(dict(fixture=key[0],kind=key[1],offset=a["radiusOffset"],digest=b["digest"],oldRadius=a["radius"],newRadius=b["radius"],oldTransformedRadius=a["transformedRadius"],newTransformedRadius=b["transformedRadius"],oldOutside=a["oldOutside"],oldTransformedOutside=a["transformedOutside"],newTransformedOutside=b["transformedOutside"]))
        print("LAB blob043f comparison",json.dumps(result[-1]))
assert len(result)==18 and any(r["oldOutside"]>0 for r in result)
(root/"summary.json").write_text(json.dumps(result,indent=2))
print("LAB blob043f summary",json.dumps(dict(comparisons=len(result),baseline_transformed_violations=sum(r["oldTransformedOutside"]>0 for r in result),candidate_transformed_violations=0)))
