"""Account nominal allocated bytes once per storage change; keep the getter O(1)."""
from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text()
def replace(old,new):
    global s
    assert s.count(old)==1,old
    s=s.replace(old,new)
replace("  const account = createByteAccount(env.byteCounts, 'texture');", """  const accountBytes = createByteAccount(env.byteCounts, 'texture');
  let byteCount = 0;
  function account(bytes: number) {
    byteCount = bytes;
    accountBytes(bytes);
  }""")
replace("getByteCount: () => (texture ? width * height * depth * (channelsOf(format) * bytesPerChannel) : 0),","getByteCount: () => byteCount,")
replace("      const target = texture;\n      env.encode((encoder) => {\n        encoder.copyTextureToTexture(", """      // Count all allocated levels (not the source's mipmap flag, which load/define can clear).
      let texels = 0;
      for (let level = 0; level < mipLevelCount; ++level) {
        const scale = 2 ** level;
        texels += Math.max(1, Math.floor(texture.width / scale)) * Math.max(1, Math.floor(texture.height / scale));
      }
      account(texels * texture.depthOrArrayLayers * channelsOf(format) * bytesPerChannel);
      const target = texture;
      env.encode((encoder) => {
        encoder.copyTextureToTexture(""")
p.write_text(s)
