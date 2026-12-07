"""Compare within-backend natural vs full and test shifted-depth counterfactual."""
import json,sys,hashlib
from pathlib import Path
root=Path(sys.argv[1]); problems=[]; rows={}
variants=("baseline","narrow-all-marked")
expected={(p,f"renderer/marking/temporal035-complex-{kind}-{m}-{n}-{aa}") for p in ("webgl2","webgpu") for kind in ("opaque","front-low","front-high") for m,n,aa in (("off",2,"no-aa"),("on",2,"no-aa"),("temporal",2,"no-aa"),("temporal",4,"smaa"))}
actions=("highlight-spheres","remove-highlight","highlight-again","remove-again","deselect-box","reselect-box")
def fail(*msg): problems.append(msg)
for v in variants:
    data={}; rows[v]=data
    try:
        exit_code=int((root/v/"exit.txt").read_text())
        if exit_code not in (0,1) or (root/v/"tee-exit.txt").read_text().strip()!="0": fail(v,"runner infrastructure")
        source=(root/v/"source.txt").read_text().strip()
        if (v=="baseline")!=(source=="26bd0293250e5be70b65cd4182dd0184c54fdf36"): fail(v,"source identity")
        for line in (root/v/"run.log").read_text().splitlines():
            if not line.startswith("LAB temporal035 row "): continue
            row=json.loads(line[len("LAB temporal035 row "):])
            key=(row["profile"],row["id"])
            if key in data: fail(v,"duplicate",key)
            if row["status"] not in ("pass","fail") or row.get("errors"): fail(v,"render failure",key,row.get("errors"))
            traces=[w[len("[target] LAB temporal035 "):] for w in row.get("warnings",[]) if w.startswith("[target] LAB temporal035 ")]
            if len(traces)!=1: fail(v,"trace count",key); continue
            t=json.loads(traces[0])
            if tuple(s["step"] for s in t["steps"])!=actions: fail(v,"action inventory",key)
            phases=[t["initial"]]+[s[k] for s in t["steps"] for k in ("live","full","repeat")]
            if any(not f["settled"] or f["wantsFrames"] or f["accumulation"] is not None or not f["ready"] or not f["events"] for f in phases): fail(v,"unsettled",key)
            if any(len(f.get("sha256",""))!=64 for f in phases): fail(v,"missing pixel digest",key)
            for s in t["steps"]:
                if s["repeatDelta"]["changed"]!=0: fail(v,"unstable reference",key,s["step"])
                if s["changed"]["changed"]==0: fail(v,"invisible action",key,s["step"])
                if not all(any(e["kind"]=="scene" for e in s[k]["events"]) for k in ("full","repeat")): fail(v,"forced render missing",key,s["step"])
            image=root/v/"images"/key[0]/(key[1].replace("/",".")+".target.png")
            data[key]=dict(status=row["status"],metrics=row.get("metrics"),trace=t,sha256=hashlib.sha256(image.read_bytes()).hexdigest())
        if set(data)!=expected: fail(v,"inventory",sorted(expected-set(data)),sorted(set(data)-expected))
        if exit_code!=int(any(r["status"]=="fail" for r in data.values())): fail(v,"runner exit mismatch")
    except (OSError,ValueError,TypeError,KeyError) as e: fail(v,"parse",str(e))
pairs=[]
for key in sorted(expected):
    if any(key not in rows[v] for v in variants): continue
    a,b=[rows[v][key] for v in variants]
    if a["status"]=="pass" and b["status"]=="fail": fail("new cross-backend failure",key)
    if a["trace"]["initial"]["sha256"]!=b["trace"]["initial"]["sha256"]: fail("initial changed",key)
    for x,y in zip(a["trace"]["steps"],b["trace"]["steps"]):
        def brief(s): return dict(delta=s["delta"],kinds=[e["kind"] for e in s["live"]["events"]],repeat=s["repeatDelta"])
        pair=dict(profile=key[0],case=key[1],action=x["step"],baseline=brief(x),fresh=brief(y),baseline_roundtrip=a["trace"]["roundtrip"],candidate_roundtrip=b["trace"]["roundtrip"],baseline_elapsed=x["live"]["elapsedMs"],candidate_elapsed=y["live"]["elapsedMs"])
        is_highlight=x["step"] in ("highlight-spheres","highlight-again")
        is_off="-off-" in key[1]
        is_temporal="-temporal-" in key[1]
        if y["delta"]["changed"]!=0: fail("candidate natural/full mismatch",key,x["step"],y["delta"])
        # Off and partial/unmarked actions must retain every captured image exactly.
        if is_off or not is_highlight:
            for phase in ("live","full","repeat"):
                if x[phase]["sha256"]!=y[phase]["sha256"]: fail("unaffected image changed",key,x["step"],phase)
        if is_temporal and is_highlight and x["delta"]["changed"]==0: print("LAB temporal037r3 baseline already exact",key,x["step"])
        if x["live"]["events"] and all(e["kind"]!="scene" for e in x["live"]["events"]) and any(e["kind"]=="scene" for e in y["live"]["events"]):
            fail("baseline fast path lost",key,x["step"])
        if x["delta"]["changed"]==0 and x["full"]["sha256"]!=y["full"]["sha256"]: print("LAB temporal037r3 exact baseline changed",key,x["step"])
        pair["original_full_sha256"]=x["full"]["sha256"]
        pair["candidate_full_sha256"]=y["full"]["sha256"]
        pair["original_live_sha256"]=x["live"]["sha256"]
        pair["candidate_live_sha256"]=y["live"]["sha256"]
        pairs.append(pair); print("LAB temporal037r3 pair",json.dumps(pair,sort_keys=True))
if len(pairs)!=144: fail("pair count",len(pairs))
report=dict(pairs=pairs,problems=problems,actual_cases=sum(map(len,rows.values())),expected_cases=48)
root.mkdir(parents=True,exist_ok=True)
(root/"temporal-summary.json").write_text(json.dumps(report,indent=2))
print("LAB temporal037r3 summary",json.dumps({k:v for k,v in report.items() if k!="pairs"}))
sys.exit(bool(problems))
