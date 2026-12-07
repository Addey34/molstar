import json,sys
from pathlib import Path
root=Path(sys.argv[1])
for variant in ("baseline","candidate"):
    rows=[json.loads(line.split("LAB blob043m lifecycle ",1)[1]) for line in (root/variant/"run.log").read_text().splitlines() if "LAB blob043m lifecycle " in line]
    assert len(rows)==1 and rows[0]["superseded"] and rows[0]["destroyed"] and rows[0]["original"]!=rows[0]["latest"]
    print("LAB blob043m summary",json.dumps(dict(variant=variant,**rows[0])))
