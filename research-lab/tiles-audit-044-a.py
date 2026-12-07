import json,sys
from pathlib import Path
root=Path(sys.argv[1])
rows={}
for line in (root/"run.log").read_text().splitlines():
    marker="LAB tiles044 row "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    key=r["profile"],r["id"]
    assert key not in rows
    rows[key]=r
expected={(p,f"tiles/lab044-{o}-{k}") for p in ("webgl2","webgpu") for o in ("landscape","portrait") for k in ("plain","local","context","context-band")}
assert set(rows)==expected,(sorted(expected-set(rows)),sorted(set(rows)-expected))
assert all(r["status"] in ("pass","fail","error") for r in rows.values())
failed=[r for r in rows.values() if r["status"]!="pass" or r.get("errors")]
summary=dict(cases=len(rows),passed=len(rows)-len(failed),failed=failed,rows=list(rows.values()))
(root/"summary.json").write_text(json.dumps(summary,indent=2))
print("LAB tiles044 summary",json.dumps({k:v for k,v in summary.items() if k!="rows"}))
assert not failed
