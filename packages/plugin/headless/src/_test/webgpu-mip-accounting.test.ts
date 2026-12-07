/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

import { describe, expect, it } from 'vitest';
import { createWebGPUContext, requestWebGPUDevice } from '@molstar/graphics/gl/contexts/webgpu';
import { asWebGPUTexture } from '@molstar/graphics/gl/webgpu/texture';
import type { TextureFormat, ColorTextureType, TextureKind } from '@molstar/graphics/gl/texture';
import { WebGPU } from './webgpu-module.js';

type Case = [TextureFormat, ColorTextureType, TextureKind, number, number, number];
const cases: Case[] = [
  ['rgba', 'ubyte', 'image-uint8', 4, 64, 32],
  ['r', 'ubyte', 'image-uint8', 1, 63, 17],
  ['rg', 'ubyte', 'image-uint8', 2, 1, 17],
  ['rgba', 'fp16', 'image-float16', 8, 63, 17],
  ['r', 'fp16', 'image-float16', 2, 17, 1],
  ['rg', 'fp16', 'image-float16', 4, 1, 1],
];

// Independent descriptor-based nominal storage calculation, never a driver VRAM estimate.
function nominal(t: GPUTexture, bytes: number) {
  let total = 0;
  for (let level = 0; level < t.mipLevelCount; ++level) {
    total +=
      Math.max(1, Math.floor(t.width / 2 ** level)) *
      Math.max(1, Math.floor(t.height / 2 ** level)) *
      t.depthOrArrayLayers *
      bytes;
  }
  return total;
}

describe.skipIf(!WebGPU.module)('nominal WebGPU texture bytes', () => {
  it.each(cases)(
    '%s %s lifecycle',
    async (format, type, kind, bpp, w, h) => {
      const gpu = WebGPU.module!.create([]);
      const device = await requestWebGPUDevice('default', gpu);
      if (!device) throw new Error('no WebGPU device');
      const graphics = createWebGPUContext(device, { width: 16, height: 16 });
      try {
        const { resources } = graphics;
        const before = resources.getByteCounts().texture;
        const resourceCount = graphics.stats.resourceCounts.texture;
        const texture = asWebGPUTexture(resources.texture(kind, format, type, 'linear'));
        const other = asWebGPUTexture(resources.texture('image-uint8', 'rgba', 'ubyte', 'nearest'));
        other.define(5, 3);
        other.getGPUTexture();
        const constant = 60;
        let bytes = bpp;
        const fence = async () => {
          graphics.flush();
          await graphics.waitForGpuCommandsComplete();
          expect(graphics.takeErrors()).toEqual([]);
        };
        const capture = (phase: string) => {
          const t = texture.hasStorage ? texture.getGPUTexture() : undefined;
          const expected = t ? nominal(t, bytes) : 0;
          const actual = texture.getByteCount();
          const aggregate = resources.getByteCounts().texture - before;
          expect(other.getByteCount()).toBe(constant);
          expect(actual, phase).toBe(expected);
          expect(aggregate).toBe(actual + constant);
        };
        texture.define(w, h);
        capture('defined');
        texture.getGPUTexture();
        capture('base');
        texture.mipmap();
        await fence();
        capture('mipmap');
        texture.define(w, h);
        capture('same-size-define');
        texture.mipmap();
        await fence();
        capture('repeat-mipmap');
        texture.releaseStorage();
        await fence();
        capture('released');
        texture.getGPUTexture();
        capture('recreated');
        texture.define(w + 1, h + 1);
        capture('resize-lazy');
        texture.getGPUTexture();
        texture.mipmap();
        await fence();
        capture('resize-mipmap');
        const next = type === 'ubyte' ? 'fp16' : 'ubyte';
        texture.setType!(next);
        bytes = type === 'ubyte' ? bpp * 2 : bpp / 2;
        capture('type-lazy');
        texture.getGPUTexture();
        texture.mipmap();
        await fence();
        capture('type-mipmap');
        texture.destroy();
        texture.destroy();
        await fence();
        capture('destroyed');
        other.destroy();
        await fence();
        expect(resources.getByteCounts().texture).toBe(before);
        expect(graphics.stats.resourceCounts.texture).toBe(resourceCount);
      } finally {
        graphics.destroy();
      }
    },
    60_000,
  );

  it('keeps single-level and lazy storage counts unchanged for a normal volume', async () => {
    const gpu = WebGPU.module!.create([]);
    const device = await requestWebGPUDevice('default', gpu);
    if (!device) throw new Error('no WebGPU device');
    const graphics = createWebGPUContext(device, { width: 16, height: 16 });
    try {
      const { resources } = graphics;
      const before = resources.getByteCounts().texture;
      const texture = asWebGPUTexture(resources.texture('volume-uint8', 'rgba', 'ubyte', 'nearest'));
      texture.define(4, 3, 2);
      expect(texture.getByteCount()).toBe(0);
      texture.getGPUTexture();
      expect(texture.getByteCount()).toBe(96);
      texture.mipmap();
      expect(texture.getByteCount()).toBe(96);
      expect(resources.getByteCounts().texture - before).toBe(96);
      texture.destroy();
      // The backend allocates at least one texel in each dimension even for a zero-sized definition.
      const empty = asWebGPUTexture(resources.texture('image-uint8', 'rgba', 'ubyte', 'nearest'));
      empty.define(0, 3);
      expect(empty.getByteCount()).toBe(0);
      empty.getGPUTexture();
      expect(empty.getByteCount()).toBe(12);
      expect(resources.getByteCounts().texture - before).toBe(12);
      empty.destroy();
      graphics.flush();
      await graphics.waitForGpuCommandsComplete();
      expect(resources.getByteCounts().texture).toBe(before);
      expect(graphics.takeErrors()).toEqual([]);
    } finally {
      graphics.destroy();
    }
  });
});
