import json,itertools,sys
from pathlib import Path
root=Path(sys.argv[1]); rows={}
for line in (root/"timing.log").read_text().splitlines():
    marker="LAB tensor038b summary "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1]); key=(tuple(r["dims"]),tuple(r["order"]),r["work"])
    assert key not in rows,key
    methods={"inline","generic","scalar","filtered"}|({"value-only"} if r["work"]=="sum" else set())
    assert set(r["timings"])==methods
    assert len(r["rounds"])==2*len(methods)
    assert all(set(row)==methods and all(v>0 for v in row.values()) for row in r["rounds"])
    assert all(v["n"]==2*len(methods) for v in r["timings"].values())
    rows[key]=r
expected={(d,o,w) for d in ((64,48,40),(192,160,128)) for o in itertools.permutations(range(3)) for w in ("sum","dense-bounds","sparse-bounds","labels")}
assert set(rows)==expected
(root/"summary.json").write_text(json.dumps(list(rows.values()),indent=2))
print("LAB tensor038b inventory",len(rows),sum(len(r["rounds"])*len(r["timings"]) for r in rows.values()))
