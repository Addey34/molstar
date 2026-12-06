"""Compare opaque flat silhouettes; report rather than assume AA equivalence."""
import json
import pathlib
import sys
import numpy as np
from PIL import Image

root=pathlib.Path(sys.argv[1])
files=list(root.rglob("*.png"))
print("Image paths:",[str(p.relative_to(root)) for p in files])
def load(backend,mode,variant):
    match=[p for p in files if backend in str(p.relative_to(root)).lower() and ("coverage021-"+mode+"-"+variant) in p.name and not any(s in p.name.lower() for s in ("diff","reference"))]
    if len(match)!=1: raise RuntimeError((backend,mode,variant,[str(p) for p in match]))
    return np.asarray(Image.open(match[0]).convert("RGBA"),dtype=np.float64)/255
def erode(mask):
    return mask & np.roll(mask,1,axis=0)&np.roll(mask,-1,axis=0)&np.roll(mask,1,axis=1)&np.roll(mask,-1,axis=1)
def stats(a,m):
    v=a[m]
    return dict(n=int(v.size),mean=float(v.mean()) if v.size else None,p95=float(np.percentile(v,95)) if v.size else None,max=float(v.max()) if v.size else None,gt8=int((v>8/255).sum()))
rows=[]
for backend in ("webgl2","webgpu"):
    for mode in ("off","smaa","multisample"):
        c,o,r=[load(backend,mode,v) for v in ("control","overlay","material")]
        assert c.shape==o.shape==r.shape==(384,384,4)
        # Exclude colored marked mesh (and any colored AA fringe).
        gray=np.ptp(c[:,:,:3],axis=2)<2/255
        occupied=(c[:,:,:3].mean(axis=2)<.995)&gray
        interior=erode(erode(occupied))
        # Partial coverage based on flat dark material and white background.
        lum=c[:,:,:3].mean(axis=2)
        foreground=float(np.percentile(lum[interior],10))
        edge=occupied & (lum>foreground+4/255) & (lum<1-4/255)
        # Include only grayscale reference pixels; this is a diagnostic proxy.
        edge &= np.ptp(r[:,:,:3],axis=2)<2/255
        background=(lum>.999)&gray
        err=np.abs(o[:,:,:3]-r[:,:,:3]).max(axis=2)
        signed=(r[:,:,:3]-o[:,:,:3]).mean(axis=2)
        row=dict(backend=backend,mode=mode,foreground=foreground,interior=stats(err,interior),edge=stats(err,edge),background=stats(err,background),edge_signed_mean=float(signed[edge].mean()) if edge.any() else None)
        assert interior.sum()>100
        rows.append(row)
        print(json.dumps(row))
pathlib.Path(sys.argv[2]).write_text(json.dumps(rows,indent=2))
