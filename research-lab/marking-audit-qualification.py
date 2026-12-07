import json,sys
from pathlib import Path
root=Path(sys.argv[1])
for variant in ("original","candidate"):
    r=json.loads((root/(variant+".json")).read_text())
    cases=[x for f in r["testResults"] for x in f["assertionResults"]]
    assert len(cases)==6
    failed=[c for c in cases if c["status"]=="failed"]
    assert len(failed)==(1 if variant=="original" else 0)
    assert all(c["status"] in ("failed","passed") for c in cases)
    assert all(c["title"]=="does not reuse shifted scene depth when all objects are marked" and "to be null" in " ".join(c["failureMessages"]) for c in failed)
    assert (root/(variant+".exit")).read_text().split()==(["1","0"] if failed else ["0","0"])
    print("LAB marking qualification",json.dumps(dict(variant=variant,passed=len(cases)-len(failed),failed=len(failed))))
