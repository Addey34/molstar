/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createWebGPUContext, requestWebGPUDevice } from '@molstar/graphics/gl/contexts/webgpu';
import { asWebGPUTexture } from '@molstar/graphics/gl/webgpu/texture';
import { BufferUsage, MapMode } from '@molstar/graphics/gl/webgpu/constants';
import { WebGPU } from './webgpu-module.js';

const variant = process.env.MOLSTAR_LAB_MIP_VARIANT;
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

// Independent readback of every allocated mip subresource, excluding row padding.
async function readLevels(device: GPUDevice, texture: GPUTexture) {
  const levels: Uint8Array[] = [];
  for (let l = 0; l < texture.mipLevelCount; l++) {
    const w = Math.max(1, Math.floor(texture.width / 2 ** l));
    const h = Math.max(1, Math.floor(texture.height / 2 ** l));
    const stride = Math.ceil(w * 4 / 256) * 256;
    const buffer = device.createBuffer({ size: stride * h, usage: BufferUsage.COPY_DST | BufferUsage.MAP_READ });
    try {
      const encoder = device.createCommandEncoder();
      encoder.copyTextureToBuffer({ texture, mipLevel: l }, { buffer, bytesPerRow: stride }, [w, h]);
      device.queue.submit([encoder.finish()]);
      await buffer.mapAsync(MapMode.READ);
      const mapped = new Uint8Array(buffer.getMappedRange());
      const bytes = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) bytes.set(mapped.subarray(y * stride, y * stride + w * 4), y * w * 4);
      buffer.unmap();
      levels.push(bytes);
    } finally { buffer.destroy(); }
  }
  return levels;
}

function pattern(w: number, h: number, seed: number) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    data[i] = (x * 19 + y * 7 + seed) & 255;
    data[i + 1] = (x * 3 + y * 31 + seed * 3) & 255;
    data[i + 2] = (x * 13 + y * 11 + seed * 5) & 255;
    data[i + 3] = 255;
  }
  return data;
}

describe.skipIf(!WebGPU.module)('lab 039-B mipmap storage reuse', () => {
  it.each([[64, 32], [63, 17], [1, 17], [1, 1]])('preserves all mip levels at %i x %i', async (w, h) => {
    expect(['baseline', 'reuse']).toContain(variant);
    const gpu = WebGPU.module!.create([]);
    const device = await requestWebGPUDevice('default', gpu);
    if (!device) throw new Error('no WebGPU device');
    const graphics = createWebGPUContext(device, { width: 16, height: 16 });
    try {
      const { resources } = graphics;
      const before = graphics.stats.resourceCounts.texture;
      const texture = asWebGPUTexture(resources.texture('image-uint8', 'rgba', 'ubyte', 'linear'));
      let width = w, height = h, input = pattern(w, h, 3);
      let replacements = 0, calls = 0;
      const upload = (bytes: Uint8Array) => {
        input = bytes;
        texture.load({ array: bytes, width, height });
      };
      const fence = async () => {
        graphics.flush();
        await graphics.waitForGpuCommandsComplete();
        expect(graphics.takeErrors()).toEqual([]);
      };
      const snapshot = async (phase: string, uniform?: number) => {
        await fence();
        const storage = texture.getGPUTexture();
        if (!storage) throw new Error('missing storage');
        const levels = await readLevels(device, storage);
        expect(levels[0]).toEqual(input);
        if (uniform !== undefined) for (const level of levels) {
          expect(level.every(v => v === uniform)).toBe(true);
        }
        expect(graphics.takeErrors()).toEqual([]);
        console.log('LAB memory039b image', JSON.stringify({
          variant, w, h, phase, width, height, levels: levels.map((b, l) => ({ l, bytes: b.length, hash: hash(b) })),
          calls, replacements, sourceMipmapped: texture.getSource?.().mipmap,
        }));
        return levels.map(hash);
      };
      const regenerate = (phase: string) => {
        const previous = texture.getGPUTexture();
        if (!previous) throw new Error('missing original texture');
        const previousView = texture.getView();
        const previousAttachment = texture.getAttachmentView();
        const version = texture.version;
        const fullCount = Math.floor(Math.log2(Math.max(width, height))) + 1;
        const hadChain = previous.mipLevelCount === fullCount;
        const expectReplacement = fullCount > 1 && (variant === 'baseline' || !hadChain);
        texture.mipmap();
        calls++;
        const current = texture.getGPUTexture();
        if (!current) throw new Error('missing resulting texture');
        const replaced = current !== previous;
        replacements += Number(replaced);
        expect(replaced).toBe(expectReplacement);
        expect(current.mipLevelCount).toBe(fullCount);
        expect(texture.version - version).toBe(Number(replaced));
        if (!replaced) {
          expect(texture.getView()).toBe(previousView);
          expect(texture.getAttachmentView()).toBe(previousAttachment);
        }
        console.log('LAB memory039b call', JSON.stringify({
          variant, w, h, phase, width, height, fullCount, hadChain, replaced,
          versionDelta: texture.version - version,
          // A replacement in this exact mipmap implementation encodes one level-zero texture copy.
          inferredCopyBytes: replaced ? width * height * 4 : 0,
        }));
      };
      upload(input);
      regenerate('first');
      const first = await snapshot('first');
      regenerate('repeat');
      expect(await snapshot('repeat')).toEqual(first);
      // Multiple regenerations before the same command submission; no read or flush between calls.
      for (let i = 0; i < 3; i++) regenerate('queued-' + i);
      expect(await snapshot('queued')).toEqual(first);
      upload(pattern(width, height, 71));
      regenerate('reload-pattern');
      const changed = await snapshot('reload-pattern');
      expect(changed[0]).not.toBe(first[0]);
      // Same-size define/load clears the source mip flag but can keep allocated levels.
      texture.define(width, height);
      upload(new Uint8Array(width * height * 4).fill(93));
      regenerate('uniform');
      await snapshot('uniform', 93);
      width++; height++;
      texture.define(width, height);
      expect(texture.hasStorage).toBe(false);
      upload(pattern(width, height, 11));
      regenerate('resize');
      const resized = await snapshot('resize');
      texture.releaseStorage();
      expect(texture.hasStorage).toBe(false);
      upload(input);
      regenerate('release-recreate');
      expect(await snapshot('release-recreate')).toEqual(resized);
      texture.destroy();
      texture.destroy();
      await fence();
      expect(graphics.stats.resourceCounts.texture).toBe(before);
      expect(resources.getByteCounts().pixelPack).toBe(0);
    } finally { graphics.destroy(); }
  }, 60_000);
});
