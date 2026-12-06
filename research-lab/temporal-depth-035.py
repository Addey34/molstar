"""Transient intervention: force fresh marking depth only when shifted (not a proposed fix)."""
from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text()
old="if (!opaqueDepth || scene.volumes.renderables.length > 0 || (dim && shifted)) return null;"
new="if (!opaqueDepth || scene.volumes.renderables.length > 0 || shifted) return null;"
assert s.count(old)==1
p.write_text(s.replace(old,new))
