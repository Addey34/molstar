"""Validate diagnostic completeness without treating full redraw as an independent visual oracle."""
import json
from pathlib import Path
import sys
import hashlib

root=Path(sys.argv[1])
variants=("baseline","experiment")
profiles=("webgl2","webgpu")
prefix="renderer/marking/redraw027-"
expected={(p,prefix+m+"-"+aa) for p in profiles for m in ("off","on","temporal") for aa in ("no-aa","smaa")}
actions=("highlight-spheres","remove-highlight","deselect-box","reselect-box")
source_hashes={"baseline":"57e075e04f42d1d641e2b204ac1b6ed32ffc9045","experiment":"b34e016d2453972fbcd842f6f3cf4dd0ea924d1b"}
records={}
problems=[]
exits={}
def issue(kind, **details): problems.append(dict(kind=kind,**details))
def read(p):
    try: return p.read_text()
    except OSError as e:
        issue("missing_file",path=str(p),error=str(e))
        return ""
def phase_ok(phase,label,force=False):
    return (phase.get("label")==label and phase.get("settled") is True
        and phase.get("wantsFrames") is False and phase.get("accumulation") is None
        and phase.get("ready") is True and 1<=phase.get("ticks",0)<=128
        and bool(phase.get("events")) and
        (not force or any(e.get("kind")=="scene" for e in phase["events"])))
for v in variants:
    records[v]={}
    exits[v]={k:read(root/v/(k+".txt")).strip() for k in ("exit","tee-exit","source")}
    if exits[v]["source"]!=source_hashes[v]: issue("unexpected_source",variant=v)
    if exits[v]["exit"] not in ("0","1") or exits[v]["tee-exit"]!="0": issue("runner_infrastructure",variant=v)
    for line in read(root/v/"run.log").splitlines():
        if not line.startswith("LAB redraw031 row "): continue
        try:
            row=json.loads(line[len("LAB redraw031 row "):])
            key=(row["profile"],row["id"])
            if key in records[v]: issue("duplicate_case",variant=v,key=key)
            records[v][key]=row
        except (ValueError,TypeError,KeyError) as e:
            issue("invalid_record",variant=v,error=str(e))
    for key in sorted(expected-records[v].keys()): issue("missing_case",variant=v,key=key)
    for key in sorted(records[v].keys()-expected): issue("unexpected_case",variant=v,key=key)
    fails=sum(r.get("status") in ("error","fail") for r in records[v].values())
    if exits[v]["exit"] in ("0","1") and int(exits[v]["exit"])!=int(fails>0): issue("runner_exit_mismatch",variant=v)
rows=[]
for v in variants:
    for profile,case in sorted(expected):
        row=records[v].get((profile,case),{})
        info=dict(variant=v,profile=profile,case=case,status=row.get("status"),errors=row.get("errors"),metrics=row.get("metrics"))
        if row.get("status") not in ("pass","fail") or row.get("errors"):
            issue("render_error_or_skip",variant=v,profile=profile,case=case,errors=row.get("errors"))
        traces=[w[len("[target] LAB redraw031 "):] for w in row.get("warnings",[]) if w.startswith("[target] LAB redraw031 ")]
        if len(traces)!=1:
            issue("target_trace_count",variant=v,profile=profile,case=case,count=len(traces))
        else:
            try:
                trace=json.loads(traces[0])
                info["trace"]=trace
                if not phase_ok(trace["initial"],"initial",True): issue("initial_phase",variant=v,profile=profile,case=case)
                if tuple(s["step"] for s in trace["steps"])!=actions: issue("action_inventory",variant=v,profile=profile,case=case)
                for s in trace["steps"]:
                    name=s["step"]
                    for path,label,force in (("live",name,False),("full",name+"-full",True),("repeat",name+"-repeat-full",True)):
                        if not phase_ok(s[path],label,force):
                            issue("unsettled_phase",variant=v,profile=profile,case=case,action=name,path=path)
                    if s["changed"]["changed"]<=0: issue("invisible_action",variant=v,profile=profile,case=case,action=name)
                    if s["repeatDelta"]["changed"]!=0:
                        issue("unstable_full_reference",variant=v,profile=profile,case=case,action=name,delta=s["repeatDelta"])
            except (ValueError,TypeError,KeyError) as e: issue("invalid_trace",variant=v,profile=profile,case=case,error=str(e))
        image=root/v/"images"/profile/(case.replace("/",".")+".target.png")
        try: info["image_sha256"]=hashlib.sha256(image.read_bytes()).hexdigest()
        except OSError: issue("missing_target_image",variant=v,profile=profile,case=case)
        rows.append(info)
pairs=[]
for profile,case in sorted(expected):
    a,b=[next(r for r in rows if r["variant"]==v and r["profile"]==profile and r["case"]==case) for v in variants]
    if a["status"]=="pass" and b["status"]=="fail": issue("new_cross_profile_failure",profile=profile,case=case)
    if "trace" not in a or "trace" not in b: continue
    for x,y in zip(a["trace"]["steps"],b["trace"]["steps"]):
        def brief(s):
            kinds=[e["kind"] for e in s["live"]["events"]]
            return dict(kinds=kinds,scene_count=kinds.count("scene"),marking_count=kinds.count("marking"),
                        delta=s["delta"],repeat_delta=s["repeatDelta"])
        aa,bb=brief(x),brief(y)
        pairs.append(dict(profile=profile,case=case,action=x["step"],baseline=aa,experiment=bb,
                          lost_marking_only=aa["scene_count"]==0 and aa["marking_count"]>0 and bb["scene_count"]>0))
        print("LAB redraw031 pair",json.dumps(pairs[-1],sort_keys=True))
if len(pairs)!=48: issue("incomplete_pairs",count=len(pairs))
report=dict(exits=exits,expected_cases=24,actual_cases=sum(map(len,records.values())),expected_pairs=48,pairs=pairs,
            rows=rows,problems=problems,lost_marking_only=sum(p["lost_marking_only"] for p in pairs))
root.mkdir(parents=True,exist_ok=True)
(root/"redraw-summary.json").write_text(json.dumps(report,indent=2))
print("LAB redraw031 summary",json.dumps({k:v for k,v in report.items() if k not in ("rows","pairs")},sort_keys=True))
sys.exit(bool(problems))
