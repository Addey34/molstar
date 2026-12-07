import json,sys
from pathlib import Path
root=Path(sys.argv[1])
expected={(k,o,c,n) for k in ("unit","structure") for o in (0,1) for c in (False,True) for n in (1,4,16)}
fields=("localOutside","worldOutside","cellOutside","batchOutside")
for variant in ("baseline","candidate"):
    rows={}
    for line in (root/variant/"run.log").read_text().splitlines():
        if "LAB blob043o grid " not in line: continue
        r=json.loads(line.split("LAB blob043o grid ",1)[1])
        key=(r["kind"],r["offset"],r["candidate"],r["count"])
        assert key not in rows
        rows[key]=r
    assert set(rows)==expected
    old=[r for r in rows.values() if not r["candidate"]]
    new=[r for r in rows.values() if r["candidate"]]
    assert all(r["vertices"]>0 and r["cells"]>0 and r["batches"]>0 for r in rows.values())
    assert all(not any(r[f] for f in fields) for r in new)
    assert any(any(r[f] for f in fields) for r in old)
    print("LAB blob043o summary",json.dumps(dict(variant=variant,rows=len(rows),oldFailures={f:sum(r[f]>0 for r in old) for f in fields},newFailures={f:sum(r[f]>0 for r in new) for f in fields})))
    (root/variant/"grid-bounds.json").write_text(json.dumps(list(rows.values()),indent=2))
