"""Compare exact same-profile targets; preserve runner failures and distinguish completeness from fidelity."""
import hashlib
import json
import pathlib
import sys
import numpy as np
from PIL import Image

root=pathlib.Path(sys.argv[1])
variants=("baseline","experiment")
profiles=("webgl2","webgpu")
prefix="renderer/marking/architecture024-"
suffixes=(
 "multisample-on","multisample-smaa","marking-highlight-select","marking-mark-tones",
 "marking-multi-sample-smaa","marking-dim-occlusion","marking-dim-occlusion-half-resolution",
 "marking-transparent-layer-marked","marking-transparent-layer-unmarked","marking-alpha-thickness",
 "marking-direct-volume","no-multisample-off","no-multisample-smaa","transparent-background","more-samples",
)
controls={"multisample-on","multisample-smaa","no-multisample-off","no-multisample-smaa"}
expected={(p,prefix+s) for p in profiles for s in suffixes}
marker="LAB architecture031 "
problems=[]
records={}
exits={}
rows=[]
def problem(kind, **kwargs):
    problems.append(dict(kind=kind,**kwargs))
def read_text(p):
    try: return p.read_text()
    except OSError as e:
        problem("missing_file",path=str(p),error=str(e))
        return ""
def parse_exit(p):
    try: return int(read_text(p).strip())
    except ValueError:
        problem("invalid_exit",path=str(p))
        return None
for v in variants:
    records[v]={}
    exits[v]={"runner":parse_exit(root/v/"exit.txt"),"tee":parse_exit(root/v/"tee-exit.txt"),
              "source":read_text(root/v/"source.txt").strip()}
    for line in read_text(root/v/"run.log").splitlines():
        if not line.startswith(marker): continue
        try:
            row=json.loads(line[len(marker):])
            key=(row["profile"],row["id"])
            if key in records[v]: problem("duplicate_case",variant=v,key=key)
            records[v][key]=row
        except (ValueError,KeyError,TypeError) as e:
            problem("invalid_record",variant=v,error=str(e))
    for key in sorted(expected-records[v].keys()): problem("missing_case",variant=v,key=key)
    for key in sorted(records[v].keys()-expected): problem("unexpected_case",variant=v,key=key)
    if exits[v]["tee"]!=0: problem("log_capture_failure",variant=v)
    if exits[v]["runner"] not in (0,1): problem("runner_infrastructure_failure",variant=v,exit=exits[v]["runner"])
    fails=sum(row.get("status") in ("fail","error") for row in records[v].values())
    if exits[v]["runner"] in (0,1) and exits[v]["runner"]!=int(fails>0):
        problem("runner_status_inconsistent",variant=v,exit=exits[v]["runner"],fails=fails)
    for key,row in records[v].items():
        if row.get("status") not in ("pass","fail") or row.get("errors"):
            problem("render_error_or_skip",variant=v,key=key,status=row.get("status"),errors=row.get("errors"))
        if row.get("status")=="fail" and not isinstance(row.get("metrics"),dict):
            problem("unclassified_visual_failure",variant=v,key=key)
    for p in profiles:
        directory=root/v/"images"/p
        actual={x.name for x in directory.glob("renderer.marking.architecture024-*.target.png")}
        wanted={prefix.replace("/",".")+s+".target.png" for s in suffixes}
        if actual!=wanted: problem("image_inventory",variant=v,profile=p,missing=sorted(wanted-actual),extra=sorted(actual-wanted))
if not exits["baseline"]["source"] or not exits["experiment"]["source"] or exits["baseline"]["source"]==exits["experiment"]["source"]:
    problem("source_identity")
for profile,case in sorted(expected):
    a=records["baseline"].get((profile,case),{})
    b=records["experiment"].get((profile,case),{})
    af,bf=a.get("status"),b.get("status")
    if af=="pass" and bf=="fail": problem("new_runner_visual_failure",profile=profile,case=case)
    # A prior cross-backend discrepancy is not a candidate regression by itself.
    name=case.replace("/",".")+".target.png"
    row=dict(profile=profile,case=case,control=case[len(prefix):] in controls,
             baseline_status=af,experiment_status=bf,baseline_metrics=a.get("metrics"),experiment_metrics=b.get("metrics"))
    arrays=[]
    for v in variants:
        p=root/v/"images"/profile/name
        try:
            row[v+"_sha256"]=hashlib.sha256(p.read_bytes()).hexdigest()
            with Image.open(p) as im: arrays.append(np.asarray(im.convert("RGBA"),dtype=np.int16))
        except (OSError,ValueError) as e: problem("image_read_failure",variant=v,profile=profile,case=case,error=str(e))
    if len(arrays)==2:
        if arrays[0].shape!=arrays[1].shape or arrays[0].shape!=(384,384,4):
            problem("image_shape",profile=profile,case=case,shapes=[x.shape for x in arrays])
        else:
            d=np.abs(arrays[0]-arrays[1])
            e=d.max(axis=2)
            row.update(mean=float(e.mean()),max=int(e.max()),changed=int((e>0).sum()),gt2=int((e>2).sum()),
                       gt16=int((e>16).sum()),rgb_max=int(d[:,:,:3].max()),alpha_max=int(d[:,:,3].max()),alpha_gt2=int((d[:,:,3]>2).sum()))
            if row["control"] and row["max"]>2: problem("invariant_control_changed",profile=profile,case=case,max=row["max"])
    rows.append(row)
    print("LAB architecture031 pair",json.dumps(row,sort_keys=True))
baseline_fails=[list(k) for k,v in sorted(records["baseline"].items()) if v.get("status")=="fail"]
experiment_fails=[list(k) for k,v in sorted(records["experiment"].items()) if v.get("status")=="fail"]
existing=sorted(set(map(tuple,baseline_fails)) & set(map(tuple,experiment_fails)))
# Report magnitudes for persistent cross-profile failures; do not imply their equality or visual correctness.
memory=[dict(width=w,height=h,samples=n,rgba8_MiB=w*h*n*4/2**20,rgba16f_MiB=w*h*n*8/2**20)
        for w,h in ((1920,1080),(2560,1440),(3840,2160)) for n in (4,8,16,32)]
report=dict(exits=exits,expected_records=60,actual_records=sum(map(len,records.values())),
    baseline_fails=baseline_fails,experiment_fails=experiment_fails,persistent_visual_fails=existing,
    rows=rows,problems=problems,controls_expected=8,controls_compared=sum(r["control"] and "max" in r for r in rows),
    sample_color_storage_estimate=memory)
root.mkdir(parents=True,exist_ok=True)
(root/"architecture.json").write_text(json.dumps(report,indent=2))
print("LAB architecture031 summary",json.dumps({k:v for k,v in report.items() if k not in ("rows","sample_color_storage_estimate")},sort_keys=True))
if problems: sys.exit(1)
