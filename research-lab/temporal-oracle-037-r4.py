"""Compare all-marked images to a public-props depth-test-independent control."""
import json,sys
from pathlib import Path
root=Path(sys.argv[1])
variants=("baseline","narrow-all-marked")
profiles=("webgl2","webgpu")
modes=("off-2-no-aa","temporal-2-no-aa","temporal-4-smaa")
ghosts=("30","100")
actions=("highlight-spheres","remove-highlight","highlight-again","remove-again","deselect-box","reselect-box")
expected={(p,f"renderer/marking/temporal035-oracle-{m}-ghost-{g}") for p in profiles for m in modes for g in ghosts}
rows={}
problems=[]
def require(ok,*why):
    if not ok: problems.append(why)
for variant in variants:
    data={}
    rows[variant]=data
    require((root/variant/"tee-exit.txt").read_text().strip()=="0",variant,"tee")
    source=(root/variant/"source.txt").read_text().strip()
    require((variant=="baseline")==(source=="26bd0293250e5be70b65cd4182dd0184c54fdf36"),variant,"source")
    for line in (root/variant/"run.log").read_text().splitlines():
        if not line.startswith("LAB temporal035 row "): continue
        r=json.loads(line.split("LAB temporal035 row ",1)[1])
        key=r["profile"],r["id"]
        require(key not in data,variant,"duplicate",key)
        require(r["status"] in ("pass","fail") and not r.get("errors"),variant,"render",key,r.get("errors"))
        traces=[json.loads(w.split("[target] LAB temporal035 ",1)[1]) for w in r.get("warnings",[]) if w.startswith("[target] LAB temporal035 ")]
        require(len(traces)==1,variant,"trace",key)
        if len(traces)!=1: continue
        t=traces[0]
        require(tuple(s["step"] for s in t["steps"])==actions,variant,"actions",key)
        phases=[t["initial"]]+[s[k] for s in t["steps"] for k in ("live","full","repeat")]
        require(all(f["settled"] and not f["wantsFrames"] and f["accumulation"] is None and f["ready"] and f["events"] and len(f["sha256"])==64 for f in phases),variant,"settled",key)
        require(all(s["repeatDelta"]["changed"]==0 and s["changed"]["changed"]>0 for s in t["steps"]),variant,"repeat",key)
        data[key]=dict(status=r["status"],trace=t)
    require(set(data)==expected,variant,"inventory",sorted(expected-set(data)))
    require(int((root/variant/"exit.txt").read_text())==int(any(r["status"]=="fail" for r in data.values())),variant,"exit")
pairs=[]
for profile in profiles:
    for mode in modes:
        keys=[(profile,f"renderer/marking/temporal035-oracle-{mode}-ghost-{g}") for g in ghosts]
        if any(k not in rows[v] for k in keys for v in variants): continue
        a,ar=[rows["baseline"][k]["trace"] for k in keys]
        b,br=[rows["narrow-all-marked"][k]["trace"] for k in keys]
        for x,y in zip(ar["steps"],br["steps"]):
            for phase in ("live","full","repeat"):
                require(x[phase]["sha256"]==y[phase]["sha256"],profile,mode,"no-depth reference changed",x["step"],phase)
        for i in (0,2):
            x,y,z,q=[t["steps"][i] for t in (a,ar,b,br)]
            reference=y["full"]["sha256"]
            require(y["live"]["sha256"]==reference and q["full"]["sha256"]==reference,profile,mode,"reference unstable",i)
            row=dict(profile=profile,mode=mode,action=x["step"],baseline_live=x["live"]["sha256"]==reference,baseline_full=x["full"]["sha256"]==reference,candidate_live=z["live"]["sha256"]==reference,candidate_full=z["full"]["sha256"]==reference,reference=reference)
            pairs.append(row)
            print("LAB temporal037r4 oracle",json.dumps(row))
            require(row["candidate_live"] and row["candidate_full"],profile,mode,"candidate differs from public control",i)
            if mode.startswith("off"):
                require(row["baseline_live"] and row["baseline_full"],profile,mode,"control mismatch",i)
require(len(pairs)==12,"pair count",len(pairs))
report=dict(pairs=pairs,problems=problems,actual_cases=sum(map(len,rows.values())))
(root/"oracle-summary.json").write_text(json.dumps(report,indent=2))
print("LAB temporal037r4 summary",json.dumps({k:v for k,v in report.items() if k!="pairs"}))
sys.exit(bool(problems))
