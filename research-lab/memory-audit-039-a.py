import json,sys
from pathlib import Path
root=Path(sys.argv[1])
phases=("defined","base","mipmap","same-size-reload","repeat-mipmap","resize-lazy","resized-base","resized-mipmap","released","recreated-base","destroyed")
sizes=((64,32),(63,17),(1,17),(1,1))
expected={(w,h,p) for w,h in sizes for p in phases}
data={}
for v in ("baseline","accounting"):
    rows={}
    for line in (root/f"{v}.log").read_text().splitlines():
        marker="LAB memory039 row "
        if marker not in line: continue
        row=json.loads(line.split(marker,1)[1])
        key=row["w"],row["h"],row["phase"]
        assert row["variant"]==v and key not in rows
        assert row["logical"]==row["aggregate"]
        assert row["logical"]==row["base" if v=="baseline" else "expected"]
        rows[key]=row
    assert set(rows)==expected
    data[v]=rows
pairs=[]
for key in sorted(expected):
    a,b=[data[v][key] for v in ("baseline","accounting")]
    assert a["expected"]==b["expected"] and a["levels"]==b["levels"]
    pairs.append(dict(size=list(key[:2]),phase=key[2],levels=a["levels"],nominal=a["expected"],baseline=a["logical"],accounting=b["logical"],underreported=a["expected"]-a["logical"]))
assert any(r["underreported"]>0 for r in pairs)
(root/"summary.json").write_text(json.dumps(pairs,indent=2))
for r in pairs: print("LAB memory039 pair",json.dumps(r))
print("LAB memory039 summary",len(pairs),sum(r["underreported"]>0 for r in pairs))
