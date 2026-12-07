"""Transient narrow intervention; keep existing reuse for partially marked, non-dimmed scenes."""
from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text()
old="if (!opaqueDepth || scene.volumes.renderables.length > 0 || (dim && shifted)) return null;"
new="if (!opaqueDepth || scene.volumes.renderables.length > 0 || (shifted && (dim || scene.markerAverage === 1))) return null;"
assert s.count(old)==1
p.write_text(s.replace(old,new))
