/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

// @module-tag medium

import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { PassEffectBuilder } from '@molstar/graphics/canvas3d/effects/effect';
import { FxaaPass, FxaaParams } from '@molstar/graphics/canvas3d/passes/fxaa';
import { createRenderBuilder } from '@molstar/graphics/canvas3d/passes/pass-builder';
import { createWebGPUContext, requestWebGPUDevice } from '@molstar/graphics/gl/contexts/webgpu';
import { WebGPU } from './webgpu-module.js';

describe.skipIf(!WebGPU.module)('FXAA nearest compatibility on WebGPU', () => {
  for (const iterations of [12]) {
  it(`records same-placement output for original and candidate (${iterations} steps)`, async () => {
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
    try {
    for (const filter of ['nearest','linear'] as const) {
    const resources = placements.map(p => {
      const input = graphics.resources.texture('image-uint8', 'rgba', 'ubyte', filter);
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
      expect(rgba.length).toBe(width * height * 4);
      // A binary nearest-filtered edge legitimately contains only 0 and 255.
      // Check the actual color channel is nonconstant instead of requiring intermediate values.
      const red = new Set<number>();
      for (let i = 0; i < rgba.length; i += 4) {
        red.add(rgba[i]);
        expect(rgba[i + 3]).toBe(255);
      }
      expect(red.size).toBeGreaterThan(1);
      return rgba.slice();
    };
    try {
      for (let pattern = 0; pattern < 4; pattern++) {
        for (const p of placements) {
          const a = await draw(p, pattern, iterations);
          const repeat = await draw(p, pattern, iterations);
          expect(repeat).toEqual(a);
          const digest = createHash('sha256').update(a).digest('hex');
          console.log('FXAA045W',JSON.stringify({filter,pattern,iterations,placement:p,digest}));
        }
      }
    } finally {
      await graphics.waitForGpuCommandsComplete();
      for (const { pass, input, target } of resources) {
        pass.dispose();
        input.destroy();
        target.destroy();
      }
    }
    }
    } finally {
      graphics.destroy();
    }
  }, 180_000);
  }
});
