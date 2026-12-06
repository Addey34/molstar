"""Isolate SMAA mask gamma and contrast decisions using actual GPU readback.
Probe replaces the final overlay with opaque grayscale coverage; never a production fix.
"""
import json
import pathlib
import sys
import numpy as np
from PIL import Image
root=pathlib.Path(sys.argv[1])
rows=[]
def read(version,backend,contrast,variant):
    p=root/version/"images"/backend/f"renderer.marking.smaa025-{contrast}-{variant}.target.png"
    a=np.asarray(Image.open(p).convert("RGBA"),dtype=np.float64)/255
    assert a.shape==(384,384,4)
    return a
def stat(v):
    return dict(n=int(v.size),mean=float(v.mean()*255) if v.size else None,max=float(v.max()*255) if v.size else None)
for backend in ("webgl2","webgpu"):
    for contrast,B,F in (("white-high",1,.2),("black-high",0,.8),("white-low",1,238/255),("black-low",0,17/255)):
        c,o,r=[read("baseline",backend,contrast,v) for v in ("control","overlay","material")]
        m=read("probe",backend,contrast,"overlay")
        assert np.all(m[:,:,3]==1), "probe is not opaque"
        assert np.max(np.ptp(m[:,:,:3],axis=2))<=1/255, "probe is not grayscale"
        x=c[:,:,:3].mean(axis=2)
        y=o[:,:,:3].mean(axis=2)
        ref=r[:,:,:3].mean(axis=2)
        mask=m[:,:,0]
        gray=(np.ptp(c[:,:,:3],axis=2)<2/255)&(np.ptp(r[:,:,:3],axis=2)<2/255)
        # Exclude selected blue geometry, and restrict to mask-supported partial coverage.
        edge=gray&(mask>2/255)&(mask<253/255)
        assert edge.sum()>100,(backend,contrast,int(edge.sum()))
        implied=np.clip((x**2.2-B**2.2)/(F**2.2-B**2.2),0,1)
        # Binary raw coverage encoded by SMAA's RGB gamma operation; decode for comparison.
        decoded=mask**2.2
        expected_overlay=x*(1-.8*mask)+B*.8*mask
        expected_linear_mask_overlay=x*(1-.8*decoded)+B*.8*decoded
        ref_color=F*(1-.8)+B*.8
        expected_pre_aa=np.clip(implied*ref_color**2.2+(1-implied)*B**2.2,0,1)**(1/2.2)
        row=dict(backend=backend,contrast=contrast,edge_pixels=int(edge.sum()),
            color_partial_pixels=int((edge&(implied>.02)&(implied<.98)).sum()),
            raw_mask_vs_color_weight=stat(np.abs(mask-implied)[edge]),
            decoded_mask_vs_color_weight=stat(np.abs(decoded-implied)[edge]),
            actual_overlay_model=stat(np.abs(y-expected_overlay)[edge]),
            linear_mask_counterfactual_vs_material=stat(np.abs(expected_linear_mask_overlay-ref)[edge]),
            actual_overlay_vs_material=stat(np.abs(y-ref)[edge]),
            fixed_weight_pre_aa_vs_material=stat(np.abs(expected_pre_aa-ref)[edge]))
        print(json.dumps(row))
        rows.append(row)
# Diagnostic data, not a predeclared universal quality gate.
assert len(rows)==8
(root/"smaa.json").write_text(json.dumps(rows,indent=2))
