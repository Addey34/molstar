import json,sys
from pathlib import Path
root=Path(sys.argv[1])
cases={("rgba","ubyte",64,32),("r","ubyte",63,17),("rg","ubyte",1,17),("rgba","fp16",63,17),("r","fp16",17,1),("rg","fp16",1,1)}
phases={"defined","base","mipmap","same-size-define","repeat-mipmap","released","recreated","resize-lazy","resize-mipmap","type-lazy","type-mipmap","destroyed"}
expected={(*c,p) for c in cases for p in phases}
data={}
for v in ("baseline","accounting"):
    rows={}
    for line in (root/f"{v}.log").read_text().splitlines():
        marker="LAB memory042b row "
        if marker not in line: continue
        r=json.loads(line.split(marker,1)[1])
        key=r["format"],r["type"],r["w"],r["h"],r["phase"]
        assert key not in rows and r["variant"]==v
        assert r["actual"]==r["base" if v=="baseline" else "expected"]
        assert r["aggregate"]==r["actual"]+60
        rows[key]=r
    assert set(rows)==expected
    data[v]=rows
pairs=[]
for key in sorted(expected):
    a,b=[data[v][key] for v in ("baseline","accounting")]
    assert a["expected"]==b["expected"] and a["levels"]==b["levels"]
    pairs.append(dict(case=key,levels=a["levels"],nominal=a["expected"],original=a["actual"],accounting=b["actual"],missing=a["expected"]-a["actual"]))
assert any(r["missing"]>0 for r in pairs)
(root/"summary.json").write_text(json.dumps(pairs,indent=2))
for r in pairs: print("LAB memory042b pair",json.dumps(r))
print("LAB memory042b summary",json.dumps(dict(pairs=len(pairs),corrected=sum(r["missing"]>0 for r in pairs))))
