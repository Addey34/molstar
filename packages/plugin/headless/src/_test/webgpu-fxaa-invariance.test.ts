/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

// @module-tag medium

import { describe, expect, it } from 'vitest';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { PassEffectBuilder } from '@molstar/graphics/canvas3d/effects/effect';
import { FxaaPass, FxaaParams } from '@molstar/graphics/canvas3d/passes/fxaa';
import { createRenderBuilder } from '@molstar/graphics/canvas3d/passes/pass-builder';
import { createWebGPUContext, requestWebGPUDevice } from '@molstar/graphics/gl/contexts/webgpu';
import { WebGPU } from './webgpu-module.js';

describe.skipIf(!WebGPU.module)('FXAA pixel-space invariance on WebGPU', () => {
  for (const iterations of [6, 12, 16]) {
  it(`draws identical pixels independently of the texture size and viewport origin (${iterations} steps)`, async () => {
    const gpu = WebGPU.module!.create([]);
    const device = await requestWebGPUDevice('default', gpu);
    if (!device) throw new Error('no WebGPU device');
    const width = 97, height = 79;
    const graphics = createWebGPUContext(device, {
      width: 319,
      height: 223,
      requestDevice: () => requestWebGPUDevice('default', gpu),
      ownsDevice: true,
    });

    const builder = new PassEffectBuilder(graphics).use(createRenderBuilder(graphics));
    const defaults = PD.getDefaultValues(FxaaParams);
    const placements = [
      { w: 97, h: 79, x: 0, y: 0 },
      { w: 127, h: 113, x: 7, y: 11 },
      { w: 319, h: 223, x: 103, y: 83 },
      { w: 223, h: 319, x: 29, y: 137 },
    ];
    const resources = placements.map(p => {
      const input = graphics.resources.texture('image-uint8', 'rgba', 'ubyte', 'linear');
      input.define(p.w, p.h);
      const target = graphics.createRenderTarget(p.w, p.h, 'none', 'uint8', 'nearest');
      return { input, target, pass: new FxaaPass(graphics, input) };
    });
    const value = (pattern: number, x: number, y: number) => {
      switch (pattern) {
        case 0: return x > Math.floor(y * 0.8) + 2 ? 255 : 0;
        case 1: return (Math.floor(x / 5) + Math.floor(y / 7)) % 2 ? 210 : 45;
        case 2: return ((x * 37 + y * 71 + x * y * 13) % 17) * 15;
        default: return ((x * 5 + y * 3) % 23 < 11 ? 145 : 110) + ((x + y) % 3);
      }
    };
    const draw = async (p: typeof placements[number], pattern: number, iterations: number) => {
      const array = new Uint8Array(p.w * p.h * 4);
      for (let y = 0; y < p.h; y++) {
        for (let x = 0; x < p.w; x++) {
          const inside = x >= p.x && x < p.x + width && y >= p.y && y < p.y + height;
          const v = inside ? value(pattern, x - p.x, y - p.y) : 173;
          array.set([v, v, v, 255], (y * p.w + x) * 4);
        }
      }
      const { input, target, pass } = resources[placements.indexOf(p)];
      input.load({ array, width: p.w, height: p.h });
      pass.setSize(p.w, p.h);
      pass.update(input, { ...defaults, iterations });
      for (let i = 0; i < 3; i++) {
        pass.render(builder, { x: p.x, y: p.y, width, height }, target);
        graphics.flush();
        await graphics.resources.pending.whenReady();
      }
      const rgba = await graphics.readTextureAsync(target.texture, p.x, p.y, width, height);
      expect(graphics.takeErrors()).toEqual([]);
      expect(new Set(rgba).size).toBeGreaterThan(2);
      return rgba.slice();
    };
    try {
      let failures = 0;
      for (let pattern = 0; pattern < 4; pattern++) {
          const a = await draw(placements[0], pattern, iterations);
          const repeat = await draw(placements[0], pattern, iterations);
          expect(repeat).toEqual(a);
          for (const p of placements.slice(1)) {
            const b = await draw(p, pattern, iterations);
            let any = 0, pixels = 0, max = 0;
            for (let i = 0; i < a.length; i += 4) {
              let d = 0;
              for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a[i + c] - b[i + c]));
              if (d > 0) any++;
              if (d > 1) pixels++;
              max = Math.max(max, d);
            }
            console.log('FXAA045R', JSON.stringify({ pattern, iterations, placement: p, any, pixels, max }));
            failures += pixels;
          }
      }
      expect(failures).toBe(0);
    } finally {
      await graphics.waitForGpuCommandsComplete();
      for (const { pass, input, target } of resources) {
        pass.dispose();
        input.destroy();
        target.destroy();
      }
      graphics.destroy();

    }
  }, 180_000);
  }
});
