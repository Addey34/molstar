import json,sys,hashlib
from pathlib import Path
from PIL import Image
root=Path(sys.argv[1]); profile=sys.argv[2]
variants=("original-a","original-b","candidate")
summaries={v:{r["case"]:r for r in json.loads((root/v/"summary.json").read_text())} for v in variants}
assert all(set(summaries[v])==set(summaries["candidate"]) for v in variants)
assert len(summaries["candidate"])==8
def image(v,case):
    p=root/v/"images"/profile/(case.replace("/",".")+".target.png")
    with Image.open(p) as im: return im.convert("RGBA")
def compare(a,b):
    assert a.size==b.size
    x,y=a.tobytes(),b.tobytes()
    d=[max(abs(x[i+c]-y[i+c]) for c in range(4)) for i in range(0,len(x),4)]
    return dict(any=sum(v>0 for v in d),large=sum(v>1 for v in d),maximum=max(d),mean=sum(d)/len(d),hashA=hashlib.sha256(x).hexdigest(),hashB=hashlib.sha256(y).hexdigest())
rows=[]
for case in sorted(summaries["candidate"]):
    a,b,c=(image(v,case) for v in variants)
    w,h=a.size
    assert (w,h)==tuple(map(int,case.split("-")[-2].split("x")))
    row=dict(case=case,profile=profile,aligned=w%32==h%32==0,repeat=compare(a,b),candidate=compare(a,c),native={v:summaries[v][case]["metrics"] for v in variants})
    rows.append(row)
    print("LAB tiles044g differential",json.dumps(row))
(root/"full-frame-differential.json").write_text(json.dumps(rows,indent=2))
assert all(r["native"]["candidate"]["native_pass"] for r in rows)
assert (root/"candidate/exit.txt").read_text().split()==["0","0"]
print("LAB tiles044g summary",json.dumps(dict(profile=profile,cases=len(rows),repeatExact=sum(r["repeat"]["any"]==0 for r in rows),candidateExact=sum(r["candidate"]["any"]==0 for r in rows),alignedExact=sum(r["aligned"] and r["candidate"]["any"]==0 for r in rows))))
