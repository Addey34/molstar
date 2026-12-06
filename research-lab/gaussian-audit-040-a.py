import json,sys
from pathlib import Path
root=Path(sys.argv[1]); rows={}
for line in (root/"timing.log").read_text().splitlines():
    marker="LAB gaussian040 summary "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    assert r["name"] not in rows
    assert len(r["rounds"])==6 and set(r["timings"])=={"original","rows","planes"}
    assert all(set(x)=={"original","rows","planes"} and all(v>0 for v in x.values()) for x in r["rounds"])
    assert all(v["n"]==6 for v in r["timings"].values())
    assert len(r["expected"]["field"])==64 and len(r["expected"]["ids"])==64
    rows[r["name"]]=r
assert set(rows)=={"fine-dense","standard-dense","coarse","small-radius","sparse-index","coincident"}
(root/"summary.json").write_text(json.dumps(list(rows.values()),indent=2))
print("LAB gaussian040 inventory",len(rows),sum(len(r["rounds"])*3 for r in rows.values()))
