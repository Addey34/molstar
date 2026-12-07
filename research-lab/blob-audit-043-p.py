import json,sys
from pathlib import Path
root=Path(sys.argv[1])
for variant in ("original","candidate"):
    r=json.loads((root/(variant+".json")).read_text())
    cases=[x for f in r["testResults"] for x in f["assertionResults"]]
    assert len(cases)==2 and {c["title"] for c in cases}=={f"contains extracted vertices across {k} visual updates" for k in ("unit","structure")}
    status="failed" if variant=="original" else "passed"
    assert all(c["status"]==status for c in cases)
    if status=="failed":
        assert all("extracted vertices outside render bounds" in " ".join(c["failureMessages"]) for c in cases)
    assert (root/(variant+".exit")).read_text().split()==(["1","0"] if status=="failed" else ["0","0"])
    print("LAB blob043p summary",json.dumps(dict(variant=variant,status=status,cases=len(cases))))
