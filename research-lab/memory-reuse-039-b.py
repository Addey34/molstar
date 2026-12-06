"""Transient intervention: regenerate allocated compatible mip subresources in place."""
from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text()
old="""      mipmapped = true;
      // recreated with a full mip chain, level 0 copied over"""
new="""      mipmapped = true;
      // The existing full chain already has the required format, dimensions and usage.
      // The generator reads and writes disjoint mip subresources in command order.
      if (texture.mipLevelCount === mipLevelCount) {
        const target = texture;
        env.encode((encoder) => env.generateMipmaps(encoder, target));
        return;
      }
      // recreated with a full mip chain, level 0 copied over"""
assert s.count(old)==1
p.write_text(s.replace(old,new))
