import json,sys
from pathlib import Path
root=Path(sys.argv[1])
sizes=((64,32),(63,17),(1,17),(1,1))
image_phases=("first","repeat","queued","reload-pattern","uniform","resize","release-recreate")
call_phases=("first","repeat","queued-0","queued-1","queued-2","reload-pattern","uniform","resize","release-recreate")
records={}
for v in ("baseline","reuse"):
    kinds={"image":{},"call":{}}
    for line in (root/f"{v}.log").read_text().splitlines():
        for kind,rows in kinds.items():
            marker=f"LAB memory039b {kind} "
            if marker not in line: continue
            row=json.loads(line.split(marker,1)[1])
            key=(row["w"],row["h"],row["phase"])
            assert row["variant"]==v and key not in rows
            rows[key]=row
    for kind,phases in (("image",image_phases),("call",call_phases)):
        assert set(kinds[kind])=={(w,h,p) for w,h in sizes for p in phases}
    records[v]=kinds
pairs=[]
for key,a in sorted(records["baseline"]["image"].items()):
    b=records["reuse"]["image"][key]
    assert a["levels"]==b["levels"] and a["sourceMipmapped"]==b["sourceMipmapped"],key
    pairs.append(dict(size=key[:2],phase=key[2],levels=a["levels"]))
calls=[]
for key,a in sorted(records["baseline"]["call"].items()):
    b=records["reuse"]["call"][key]
    assert a["fullCount"]==b["fullCount"] and a["hadChain"]==b["hadChain"],key
    assert b["replaced"]==(b["fullCount"]>1 and not b["hadChain"]),key
    assert a["replaced"]==(a["fullCount"]>1),key
    calls.append(dict(size=key[:2],phase=key[2],original=a["replaced"],reuse=b["replaced"],
                      avoided_copy_bytes=a["inferredCopyBytes"]-b["inferredCopyBytes"]))
summary=dict(image_pairs=len(pairs),mip_level_pairs=sum(len(x["levels"]) for x in pairs),
             call_pairs=len(calls),original_replacements=sum(x["original"] for x in calls),
             reuse_replacements=sum(x["reuse"] for x in calls),
             avoided_copy_bytes=sum(x["avoided_copy_bytes"] for x in calls))
assert summary["original_replacements"]>summary["reuse_replacements"]
(root/"summary.json").write_text(json.dumps(dict(summary=summary,images=pairs,calls=calls),indent=2))
for x in calls: print("LAB memory039b pair",json.dumps(x))
print("LAB memory039b summary",json.dumps(summary))
