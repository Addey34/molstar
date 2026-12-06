"""Counter-audit: record image changes without treating baseline as an oracle.
Only no-mark and non-multisample controls are expected to remain unchanged.
"""
import json
import pathlib
import sys
import numpy as np
from PIL import Image

root=pathlib.Path(sys.argv[1])
rows=[]
fail=[]
for backend in ("webgl2","webgpu"):
    directories=[root/v/"images"/backend for v in ("baseline","experiment")]
    names=[{p.name for p in d.glob("renderer.marking.architecture024-*.target.png")} for d in directories]
    assert names[0]==names[1],(backend,names[0]^names[1])
    assert len(names[0])==15,(backend,names)
    for name in sorted(names[0]):
        a,b=[np.asarray(Image.open(d/name).convert("RGBA"),dtype=np.int16) for d in directories]
        assert a.shape==b.shape==(384,384,4)
        delta=np.abs(a-b)
        e=delta.max(axis=2)
        rgb=delta[:,:,:3].max(axis=2)
        alpha=delta[:,:,3]
        control=any(s in name for s in ("-multisample-on.","-multisample-smaa.","-no-multisample-"))
        row=dict(backend=backend,case=name,control=control,mean=float(e.mean()),max=int(e.max()),changed=int((e>0).sum()),
            gt2=int((e>2).sum()),gt16=int((e>16).sum()),rgb_max=int(rgb.max()),alpha_max=int(alpha.max()),
            alpha_gt2=int((alpha>2).sum()))
        rows.append(row)
        print(json.dumps(row))
        if control and row["max"]>2: fail.append([backend,name])
# Equal means do not determine exact average source-over result.
# Two base samples X=[0,1] and premultiplied black overlay P=0.
# Both alpha lists have mean .5; they differ only in which base sample is covered.
x=np.array([0.,1.])
a=np.array([1.,0.])
b=np.array([0.,1.])
legacy=float(x.mean()*(1-a.mean()))
exact_a=float(np.mean(x*(1-a)))
exact_b=float(np.mean(x*(1-b)))
assert legacy==.25 and exact_a==.5 and exact_b==0
memory=[dict(width=w,height=h,samples=n,rgba8_MiB=w*h*n*4/2**20,rgba16f_MiB=w*h*n*8/2**20)
        for w,h in ((1920,1080),(2560,1440),(3840,2160)) for n in (4,8,16,32)]
report=dict(rows=rows,control_failures=fail,covariance_counterexample=dict(legacy=legacy,exact_a=exact_a,exact_b=exact_b),sample_color_storage_estimate=memory)
(root/"architecture.json").write_text(json.dumps(report,indent=2))
assert len(rows)==30
assert not fail,fail
