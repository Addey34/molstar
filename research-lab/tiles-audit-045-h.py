import json,sys
from pathlib import Path
root=Path(sys.argv[1])
rows={}
for line in (root/"run.log").read_text().splitlines():
    marker="LAB tiles044 row "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    for warn in r.get("warnings",[]):
        for role in ("reference","target"):
            prefix=f"[{role}] LAB tiles045h amplification "
            if not warn.startswith(prefix): continue
            d=json.loads(warn[len(prefix):])
            key=(r["id"],role,d["mode"])
            assert key not in rows
            assert d["sameGrid"] and d["centerAny"]<=d["crossAny"]<=d["squareAny"]<=d["postLarge"]
            assert d["squareAny"]+d["noVisibleInputDifference"]==d["postLarge"]
            assert d["crossLarge"]<=d["crossAny"] and d["preLarge"]<=d["preAny"] and d["postLarge"]<=d["postAny"]
            rows[key]=d
expected={(f"tiles/lab045-reach-12-{i}-{s}",role,mode) for role in ("reference","target") for mode in ("default","max") for i,s in ((6,128),(12,128),(12,192),(12,256))}
assert set(rows)==expected
for (case,role,mode),d in sorted(rows.items()):
    print("LAB tiles045h summary",json.dumps(dict(case=case,role=role,**d)))
(root/"amplification.json").write_text(json.dumps([dict(case=c,role=r,**v) for (c,r,m),v in rows.items()],indent=2))
