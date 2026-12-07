import json,re,sys
from pathlib import Path
root=Path(sys.argv[1])
profile,group=sys.argv[2:]
assert group in ("lattice","extended")
if group=="lattice":
    expected={f"tiles/lab044-isolate-lattice-{w}x{h}-{reach}" for w,h in ((320,224),(319,224),(320,223),(319,223)) for reach in ("short","long")}
else:
    expected={f"tiles/lab044-extended-{w}x{h}-{limit}-{guard}-{reach}" for w,h,limit,guard in ((223,319,160,"plain"),(224,320,160,"plain"),(321,241,160,"plain"),(319,223,160,"guard")) for reach in ("short","long")}
rows={}
for line in (root/"run.log").read_text().splitlines():
    marker="LAB tiles044 row "
    if marker not in line: continue
    r=json.loads(line.split(marker,1)[1])
    assert r["profile"]==profile and r["id"] not in rows
    rows[r["id"]]=r
assert set(rows)==expected,(sorted(expected-set(rows)),sorted(set(rows)-expected))
out=[]
for case,r in sorted(rows.items()):
    markers=[w.split("LAB tiles044b diagnostic ",1)[1] for w in r.get("warnings",[]) if w.startswith("[target] LAB tiles044b diagnostic ")]
    assert len(markers)<=1
    d=json.loads(markers[0]) if markers else None
    if d:
        w,h=map(int,re.search(r"(\d+)x(\d+)",case).groups())
        assert (d["width"],d["height"])==(w,h) and not d["mismatch"]
        n=mx=seam=0
        for line in d["diagnostic"]:
            m=re.fullmatch(r"tiled: (\d+) pixels more than a level off the whole image \(max (\d+)\)",line)
            s=re.fullmatch(r"tiled: a seam, (\d+) pixels off on one row or column",line)
            assert m or s,line
            if m:n,mx=map(int,m.groups())
            if s:seam=int(s.group(1))
        metrics=dict(pixels=n,max_on_failure=mx,line=seam,native_pass=n<=w*h*.001 and seam<=4)
    else:
        metrics=None
    out.append(dict(case=case,profile=profile,status=r["status"],metrics=metrics,errors=r.get("errors",[])))
    print("LAB tiles044f row",json.dumps(out[-1]))
(root/"summary.json").write_text(json.dumps(out,indent=2))
assert all(x["metrics"] is not None for x in out), "missing target comparison (stall or render error)"
