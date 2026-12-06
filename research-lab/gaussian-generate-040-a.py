"""Create exact-source sibling variants and a temporary native test. No production source edits."""
import hashlib,sys
from pathlib import Path
root=Path(sys.argv[1])
p=root/"packages/core/src/math/geometry/gaussian-density/cpu.ts"
s=p.read_text()
row="          const dxySq = dx * dx + dy * dy;"
plane="        const dx = gridx[xi] - vx;"
assert s.count(row)==1 and s.count(plane)==1
rows=s.replace(row,row+"\n          if (dxySq > r2sq) continue;")
planes=rows.replace(plane,plane+"\n        if (dx * dx > r2sq) continue;")
for name,source in (("rows",rows),("planes",planes)):
    dest=p.with_name(f"cpu-040-{name}.ts")
    assert not dest.exists()
    dest.write_text(source)
    print(name,hashlib.sha256(dest.read_bytes()).hexdigest())
dest=p.parent.parent/"_test/gaussian-density-040.test.ts"
assert not dest.exists()
dest.write_bytes((root/"research-lab/gaussian-density-040.test.ts.txt").read_bytes())
