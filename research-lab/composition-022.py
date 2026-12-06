"""Test post-average source-over versus pre-average material dimming.
Restricted to display-space, flat, opaque grayscale geometry and no other effects.
Coverage is inferred from control intensity, not read from a GPU mask.
"""
import json
import pathlib
import sys
import numpy as np
from PIL import Image

root=pathlib.Path(sys.argv[1])
rows=[]
findings=[]
def load(backend,background,strength,variant):
    name=f"renderer.marking.composition022-{background}-{strength}-{variant}.target.png"
    paths=list(root.glob(f"{backend}/{name}"))
    assert len(paths)==1,(backend,name,paths)
    a=np.asarray(Image.open(paths[0]).convert("RGBA"),dtype=np.float64)/255
    assert a.shape==(384,384,4)
    return a
def metrics(a):
    return {"mean":float(np.mean(a)*255),"max":float(np.max(a)*255),"p95":float(np.percentile(a,95)*255)}
for backend in ("webgl2","webgpu"):
    for background in ("white","black"):
        B=1.0 if background=="white" else 0.0
        F=0.2 if background=="white" else 0.8
        D=B
        for strength in ("40","80"):
            s=int(strength)/100
            control,overlay,material=[load(backend,background,strength,v) for v in ("control","overlay","material")]
            rgb=control[:,:,:3]
            base=rgb.mean(axis=2)
            coverage=(base-B)/(F-B)
            gray=np.ptp(rgb,axis=2)<2/255
            gray &= np.ptp(material[:,:,:3],axis=2)<2/255
            edge=gray & (coverage>.05)&(coverage<.95)
            assert int(edge.sum())>100
            y=overlay[:,:,:3].mean(axis=2)[edge]
            r=material[:,:,:3].mean(axis=2)[edge]
            c=coverage[edge]
            x=base[edge]
            # Compositing the averaged overlay over averaged base loses covariance.
            predicted_overlay=x*(1-s*c)+D*s*c
            predicted_reference=x+s*c*(D-F)
            predicted_bias=s*c*(1-c)*(B-F)
            actual_bias=r-y
            # 8-bit storage and unequal jitter weights limit exact equality.
            row=dict(backend=backend,background=background,strength=s,edge_pixels=int(edge.sum()),
                overlay_residual=metrics(np.abs(y-predicted_overlay)),
                material_residual=metrics(np.abs(r-predicted_reference)),
                bias_residual=metrics(np.abs(actual_bias-predicted_bias)),
                observed_bias_mean=float(actual_bias.mean()*255),
                predicted_bias_mean=float(predicted_bias.mean()*255),
                observed_max_abs=float(np.max(np.abs(actual_bias))*255))
            rows.append(row)
            print(json.dumps(row))
            # Bounds are diagnostic model error limits, not image acceptance thresholds.
            if row["overlay_residual"]["mean"]>2 or row["material_residual"]["mean"]>2 or row["bias_residual"]["max"]>6 or row["observed_bias_mean"]*(B-F)<=0:
                findings.append([backend,background,strength])
report={"rows":rows,"unexplained":findings}
pathlib.Path(sys.argv[2]).write_text(json.dumps(report,indent=2))
assert len(rows)==8
assert not findings,findings
