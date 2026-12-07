import json,sys
from pathlib import Path
root=Path(sys.argv[1])
rows={}
for line in (root/"run.log").read_text().splitlines():
    marker="LAB tiles044 row "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    case=r["id"]
    for warn in r.get("warnings",[]):
        marker2="LAB tiles045g spatial "
        role=next((role for role in ("reference","target") if warn.startswith(f"[{role}] "+marker2)),None)
        if role is None: continue
        d=json.loads(warn.split(marker2,1)[1])
        key=(case,role,d["mode"])
        assert key not in rows
        assert d["pixels"]==sum(d["buckets"])==sum(d["distances"])
        assert len(d["wholeHash"])==len(d["tiledHash"])==64 and d["tiles"]==len(d["grid"])
        rows[key]=d
expected={(f"tiles/lab045-reach-{m}-{i}-{s}",role,"default") for role in ("reference","target") for m in (4,6,12) for i,s in ((6,128),(12,128),(12,192),(12,256))}
expected|={(f"tiles/lab045-reach-12-{i}-{s}",role,"max") for role in ("reference","target") for i,s in ((6,128),(12,128),(12,192),(12,256))}
assert set(rows)==expected
for (case,role,mode),d in sorted(rows.items()):
    print("LAB tiles045g summary",json.dumps(dict(case=case,role=role,**{k:v for k,v in d.items() if k!="grid"})))
(root/"spatial.json").write_text(json.dumps([dict(case=c,role=r,**v) for (c,r,m),v in rows.items()],indent=2))
