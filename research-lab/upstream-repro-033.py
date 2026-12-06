"""Compare exact same fixtures before/after causal intervention.
Diagnostic thresholds only; not a general image-quality or upstream acceptance gate.
"""
import json
import pathlib
import sys
import numpy as np
from PIL import Image

root=pathlib.Path(sys.argv[1])
rows=[]
fail=[]
def read(version,backend,bg,strength,variant):
    name=f"renderer.marking.composition022-{bg}-{strength}-{variant}.target.png"
    file=root/version/"images"/backend/name
    a=np.asarray(Image.open(file).convert("RGBA"),dtype=np.int16)
    assert a.shape==(384,384,4)
    return a
def stats(e,mask):
    v=e[mask]
    return dict(n=int(v.size),mean=float(v.mean()) if v.size else None,max=int(v.max()) if v.size else None,gt2=int((v>2).sum()),gt6=int((v>6).sum()))
for backend in ("webgl2","webgpu"):
    for bg in ("white","black"):
        B,F=(255,51) if bg=="white" else (0,204)
        for strength in ("40","80"):
            c0,o0,r0=[read("baseline",backend,bg,strength,v) for v in ("control","overlay","material")]
            c1,o1,r1=[read("experiment",backend,bg,strength,v) for v in ("control","overlay","material")]
            c=(c0[:,:,:3].mean(axis=2)-B)/(F-B)
            gray=(np.ptp(c0[:,:,:3],axis=2)<2)&(np.ptp(r0[:,:,:3],axis=2)<2)
            edge=gray&(c>.05)&(c<.95)
            interior=gray&(c>=.995)
            background=gray&(np.abs(c)<.005)
            assert edge.sum()>100 and interior.sum()>100 and background.sum()>100
            before=np.abs(o0-r0).max(axis=2)
            after=np.abs(o1-r1).max(axis=2)
            allpix=np.ones(edge.shape,dtype=bool)
            row=dict(backend=backend,background=bg,strength=strength,
                edge_before=stats(before,edge),edge_after=stats(after,edge),
                interior_after=stats(after,interior),background_after=stats(after,background),
                full_after=stats(after,allpix),
                control_delta=stats(np.abs(c1-c0).max(axis=2),allpix),
                material_delta=stats(np.abs(r1-r0).max(axis=2),allpix))
            row["signed_edge_before"] = float((o0[:,:,:3].mean(axis=2)-r0[:,:,:3].mean(axis=2))[edge].mean())
            rows.append(row)
            print(json.dumps(row))
            # Require reproduced defect, a strong reduction, stable comparison inputs,
            # and preserved interior/background. Keep full-image metrics for review.
            if (row["edge_before"]["mean"]<10 or row["edge_after"]["mean"]>2
                or row["edge_after"]["max"]>6
                or row["full_after"]["max"]!=0
                or row["control_delta"]["max"]!=0 or row["material_delta"]["max"]!=0
                or row["interior_after"]["max"]>2 or row["background_after"]["max"]>2
                or row["control_delta"]["max"]>2 or row["material_delta"]["max"]>2):
                fail.append([backend,bg,strength])
report={"rows":rows,"unresolved":fail}
(root/"intervention.json").write_text(json.dumps(report,indent=2))
assert len(rows)==8
assert not fail,fail
