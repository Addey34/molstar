import json,sys,itertools
from pathlib import Path
root=Path(sys.argv[1])
rows={}
for line in (root/"timing.log").read_text().splitlines():
    marker="LAB tensor038a summary "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    key=(tuple(r["dimensions"]),tuple(r["order"]),r["work"])
    assert key not in rows,key
    assert len(r["rounds"])==10
    assert all(v["n"]==10 for v in r["timings"].values())
    rows[key]=r
expected={(d,o,w) for d in ((64,48,40),(192,160,128)) for o in itertools.permutations(range(3)) for w in ("sum","coordinate")}
assert set(rows)==expected,(set(rows)-expected,expected-set(rows))
(root/"summary.json").write_text(json.dumps(list(rows.values()),indent=2))
print("LAB tensor038a validated inventory",len(rows),sum(len(r["rounds"])*len(r["timings"]) for r in rows.values()))
