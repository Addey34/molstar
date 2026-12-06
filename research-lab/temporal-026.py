"""Analyse converged live temporal rendering; no engine modification.
The harness separately requires observed accumulation and completion.
"""
import json
import pathlib
import sys
import numpy as np
from PIL import Image
root=pathlib.Path(sys.argv[1])
rows=[]
for backend in ("webgl2","webgpu"):
    for level in (2,4):
        for bg,B,F in (("white",1,.2),("black",0,.8)):
            images=[]
            for variant in ("control","overlay","material"):
                p=root/"images"/backend/f"renderer.marking.temporal026-level{level}-{bg}-80-{variant}.target.png"
                a=np.asarray(Image.open(p).convert("RGBA"),dtype=np.float64)/255
                assert a.shape==(384,384,4)
                images.append(a)
            c,o,r=images
            x=c[:,:,:3].mean(axis=2)
            y=o[:,:,:3].mean(axis=2)
            ref=r[:,:,:3].mean(axis=2)
            coverage=np.clip((x-B)/(F-B),0,1)
            gray=(np.ptp(c[:,:,:3],axis=2)<2/255)&(np.ptp(r[:,:,:3],axis=2)<2/255)
            edge=gray&(coverage>.05)&(coverage<.95)
            assert int(edge.sum())>100,(backend,level,bg,int(edge.sum()))
            measured=(ref-y)[edge]
            model=(.8*coverage*(1-coverage)*(B-F))[edge]
            residual=np.abs(measured-model)*255
            row=dict(backend=backend,level=level,background=bg,edge_pixels=int(edge.sum()),
              signed_bias_mean=float(measured.mean()*255),max_abs_bias=float(np.abs(measured).max()*255),
              predicted_bias_mean=float(model.mean()*255),model_residual_mean=float(residual.mean()),
              model_residual_max=float(residual.max()))
            print(json.dumps(row))
            rows.append(row)
assert len(rows)==8
(root/"temporal.json").write_text(json.dumps(rows,indent=2))
