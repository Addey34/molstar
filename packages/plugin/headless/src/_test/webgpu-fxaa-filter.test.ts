/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

import { describe, expect, it } from 'vitest';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { PassEffectBuilder } from '@molstar/graphics/canvas3d/effects/effect';
import { FxaaPass, FxaaParams } from '@molstar/graphics/canvas3d/passes/fxaa';
import { createRenderBuilder } from '@molstar/graphics/canvas3d/passes/pass-builder';
import { createWebGPUContext, requestWebGPUDevice } from '@molstar/graphics/gl/contexts/webgpu';
import { WebGPU } from './webgpu-module.js';

describe.skipIf(!WebGPU.module)('FXAA texture filter contract on WebGPU', () => {
  it('respects nearest and linear inputs when rebinding a pass, without sampling another viewport', async () => {
    const gpu = WebGPU.module!.create([]);
    const device = await requestWebGPUDevice('default', gpu);
    if (!device) throw new Error('no WebGPU device');
    const width = 31, height = 23;
    const viewport = { x: 5, y: 3, width: 21, height: 17 };
    const graphics = createWebGPUContext(device, { width, height });
    const target = graphics.createRenderTarget(width, height, 'none', 'uint8', 'nearest');
    const nearest = graphics.resources.texture('image-uint8', 'rgba', 'ubyte', 'nearest');
    const linear = graphics.resources.texture('image-uint8', 'rgba', 'ubyte', 'linear');
    const pass = new FxaaPass(graphics, nearest);
    const builder = new PassEffectBuilder(graphics).use(createRenderBuilder(graphics));
    const props = PD.getDefaultValues(FxaaParams);
    const data = (outside: number) => {
      const array = new Uint8Array(width * height * 4);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const inside = x >= viewport.x && x < viewport.x + viewport.width &&
            y >= viewport.y && y < viewport.y + viewport.height;
          const v = inside ? (x - viewport.x > Math.floor((y - viewport.y) * 0.8) + 2 ? 255 : 0) : outside;
          array.set([v, v, v, 255], (y * width + x) * 4);
        }
      }
      return { array, width, height };
    };
    const draw = async (input: typeof nearest, outside: number) => {
      input.load(data(outside));
      pass.setSize(width, height);
      pass.update(input, props);
      for (let i = 0; i < 3; i++) {
        pass.render(builder, viewport, target);
        graphics.flush();
        await graphics.resources.pending.whenReady();
      }
      const rgba = await graphics.readTextureAsync(target.texture, viewport.x, viewport.y, viewport.width, viewport.height);
      expect(graphics.takeErrors()).toEqual([]);
      const red = Array.from(rgba).filter((_, i) => i % 4 === 0);
      expect(red).toContain(0);
      expect(red).toContain(255);
      return red;
    };
    try {
      const a = await draw(nearest, 0);
      const b = await draw(linear, 0);
      const c = await draw(nearest, 255);
      const d = await draw(linear, 255);
      const fractional = (v: number[]) => v.filter(x => x > 0 && x < 255).length;
      console.log('FXAA045O', JSON.stringify({ nearest: fractional(a), linear: fractional(b), nearestRebound: fractional(c), linearRebound: fractional(d), nearestOutsideEqual: JSON.stringify(a) === JSON.stringify(c), linearOutsideEqual: JSON.stringify(b) === JSON.stringify(d) }));
      expect(a).toEqual(c);
      expect(b).toEqual(d);
      expect(fractional(a)).toBe(0);
      expect(fractional(b)).toBeGreaterThan(0);
    } finally {
      pass.dispose();
      nearest.destroy();
      linear.destroy();
      target.destroy();
      graphics.destroy();
    }
  }, 60_000);
});
