"""Transient experiment: count allocated mip levels, not the semantic source mipmap flag."""
from pathlib import Path
import sys
p=Path(sys.argv[1]); s=p.read_text()
def replace(old,new):
    global s
    assert s.count(old)==1,old
    s=s.replace(old,new)
replace("  const id = getNextTextureId();\n  const t: WebGPUTexture = {", """  // Nominal live texel storage. Driver padding and deferred destruction are not counted.
  function allocatedBytes() {
    if (!texture) return 0;
    let texels = 0;
    for (let level = 0; level < texture.mipLevelCount; level++) {
      const scale = 2 ** level;
      texels += Math.max(1, Math.floor(texture.width / scale)) *
        Math.max(1, Math.floor(texture.height / scale)) *
        (dimension === '3d' ? Math.max(1, Math.floor(texture.depthOrArrayLayers / scale)) : texture.depthOrArrayLayers);
    }
    return texels * channelsOf(format) * bytesPerChannel;
  }

  const id = getNextTextureId();
  const t: WebGPUTexture = {""")
replace("getByteCount: () => (texture ? width * height * depth * (channelsOf(format) * bytesPerChannel) : 0),","getByteCount: allocatedBytes,")
replace("      const target = texture;\n      env.encode((encoder) => {\n        encoder.copyTextureToTexture(", "      account(allocatedBytes());\n      const target = texture;\n      env.encode((encoder) => {\n        encoder.copyTextureToTexture(")
p.write_text(s)
