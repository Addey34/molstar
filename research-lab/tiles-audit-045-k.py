import json,sys,hashlib
from pathlib import Path
from PIL import Image
root=Path(sys.argv[1]); profile=sys.argv[2]
variants=("original-a","original-b","candidate")
summaries={v:{r["case"]:r for r in json.loads((root/v/"summary.json").read_text())} for v in variants}
assert all(set(summaries[v])==set(summaries["candidate"]) for v in variants)
assert len(summaries["candidate"])==12
def image(v,case):
    p=root/v/"images"/profile/(case.replace("/",".")+".target.png")
    with Image.open(p) as im:return im.convert("RGBA")
def compare(a,b):
    assert a.size==b.size==(319,223)
    x,y=a.tobytes(),b.tobytes()
    d=[max(abs(x[i+c]-y[i+c]) for c in range(4)) for i in range(0,len(x),4)]
    return dict(any=sum(v>0 for v in d),large=sum(v>1 for v in d),maximum=max(d),mean=sum(d)/len(d),hashA=hashlib.sha256(x).hexdigest(),hashB=hashlib.sha256(y).hexdigest())
rows=[]
for case in sorted(summaries["candidate"]):
    a,b,c=(image(v,case) for v in variants)
    row=dict(case=case,repeat=compare(a,b),candidate=compare(a,c),native={v:summaries[v][case]["metrics"] for v in variants},status={v:summaries[v][case]["status"] for v in variants})
    rows.append(row)
    print("LAB tiles045k differential",json.dumps(row))
(root/"full-frame-differential.json").write_text(json.dumps(rows,indent=2))
assert any(not r["native"]["original-a"]["native_pass"] for r in rows)
assert all(r["native"]["candidate"]["native_pass"] for r in rows)
print("LAB tiles045k summary",json.dumps(dict(cases=len(rows),originalPass=sum(r["native"]["original-a"]["native_pass"] for r in rows),candidatePass=sum(r["native"]["candidate"]["native_pass"] for r in rows),repeatExact=sum(r["repeat"]["any"]==0 for r in rows),candidateExact=sum(r["candidate"]["any"]==0 for r in rows),crossBackendFailures=sum(r["status"]["candidate"]!="pass" for r in rows))))
