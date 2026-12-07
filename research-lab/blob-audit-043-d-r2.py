import json,sys,statistics
from pathlib import Path
root=Path(sys.argv[1])
rows={}
for line in (root/"run.log").read_text().splitlines():
    marker="LAB blob043d row "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    key=r["label"],r["method"]
    assert key not in rows
    assert [t["count"] for t in r["transforms"]]==[1,2,14,15]
    assert all(len(t["outside"])==5 and t["outside"][2]==0 and t["outside"][4]==0 for t in r["transforms"])
    assert len(r["timings"])==8
    rows[key]=r
assert set(rows)=={(n,m) for n in ("pair-8","pair-30","pair-60","1cbs-8","1cbs-30") for m in ("grid","clustering")}
for r in rows.values():
    r["medianScan"]=statistics.median(t["scan"] for t in r["timings"])
    r["medianNative"]=statistics.median(t["native"] for t in r["timings"])
    print("LAB blob043d measured",json.dumps(r))
summary=dict(cases=len(rows),transformed_cases=sum(len(r["transforms"]) for r in rows.values()),original_failures=sum(t["outside"][0]>0 for r in rows.values() for t in r["transforms"]),radius_only_failures=sum(t["outside"][1]>0 for r in rows.values() for t in r["transforms"]),native_failures=sum(t["outside"][3]>0 for r in rows.values() for t in r["transforms"]),rows=list(rows.values()))
(root/"summary.json").write_text(json.dumps(summary,indent=2))
print("LAB blob043d summary",json.dumps({k:v for k,v in summary.items() if k!="rows"}))
