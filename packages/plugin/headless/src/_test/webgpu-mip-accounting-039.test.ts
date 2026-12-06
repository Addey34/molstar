/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G.
 */
import { describe, expect, it } from 'vitest';
import { createWebGPUContext, requestWebGPUDevice } from '@molstar/graphics/gl/contexts/webgpu';
import { asWebGPUTexture } from '@molstar/graphics/gl/webgpu/texture';
import { WebGPU } from './webgpu-module.js';

// Nominal texel bytes, excluding driver alignment, tiling and deferred destruction.
function nominal(t: GPUTexture) {
  let total = 0;
  for (let l = 0; l < t.mipLevelCount; l++) {
    total += Math.max(1, Math.floor(t.width / 2 ** l)) *
      Math.max(1, Math.floor(t.height / 2 ** l)) * t.depthOrArrayLayers * 4;
  }
  return total;
}
const variant = process.env.MOLSTAR_LAB_MIP_VARIANT;
describe.skipIf(!WebGPU.module)('lab 039-A RGBA8 texture accounting', () => {
  it.each([[64,32], [63,17], [1,17], [1,1]])('mip storage lifecycle %i x %i', async (w,h) => {
    expect(['baseline','accounting']).toContain(variant);
    const gpu=WebGPU.module!.create([]);
    const device=await requestWebGPUDevice('default',gpu);
    if(!device) throw new Error('no WebGPU device');
    const graphics=createWebGPUContext(device,{width:16,height:16});
    try {
      const {resources}=graphics;
      const before=resources.getByteCounts().texture;
      const countBefore=graphics.stats.resourceCounts.texture;
      const texture=asWebGPUTexture(resources.texture('image-uint8','rgba','ubyte','linear'));
      const original=new Uint8Array(w*h*4);
      for(let i=0;i<original.length;i++) original[i]=(i*13+17)&255;
      const capture=(phase:string) => {
        const gpuTexture=texture.hasStorage?texture.getGPUTexture():undefined;
        const expected=gpuTexture?nominal(gpuTexture):0;
        const base=gpuTexture?gpuTexture.width*gpuTexture.height*gpuTexture.depthOrArrayLayers*4:0;
        const logical=texture.getByteCount();
        const aggregate=resources.getByteCounts().texture-before;
        const levels=gpuTexture?.mipLevelCount??0;
        const row={variant,w,h,phase,levels,expected,base,logical,aggregate,version:texture.version};
        console.log('LAB memory039 row',JSON.stringify(row));
        expect(logical).toBe(variant==='baseline'?base:expected);
        expect(aggregate).toBe(logical);
      };
      const fence=async()=>{graphics.flush();await graphics.waitForGpuCommandsComplete();expect(graphics.takeErrors()).toEqual([]);};
      texture.define(w,h);
      capture('defined');
      texture.load({array:original,width:w,height:h});
      await fence();
      capture('base');
      texture.mipmap();
      await fence();
      capture('mipmap');
      expect(await graphics.readTextureAsync(texture,0,0,w,h)).toEqual(original);
      // The public flag may change while GPU storage of the same size stays; account actual descriptor.
      texture.load({array:original,width:w,height:h});
      await fence();
      capture('same-size-reload');
      texture.mipmap();
      await fence();
      capture('repeat-mipmap');
      expect(await graphics.readTextureAsync(texture,0,0,w,h)).toEqual(original);
      texture.define(w+1,h+1);
      capture('resize-lazy');
      texture.load({array:new Uint8Array((w+1)*(h+1)*4),width:w+1,height:h+1});
      await fence();
      capture('resized-base');
      texture.mipmap();
      await fence();
      capture('resized-mipmap');
      texture.releaseStorage();
      await fence();
      capture('released');
      texture.getGPUTexture();
      await fence();
      capture('recreated-base');
      texture.destroy();
      texture.destroy();
      await fence();
      capture('destroyed');
      expect(graphics.stats.resourceCounts.texture).toBe(countBefore);
      expect(resources.getByteCounts().pixelPack).toBe(0);
    } finally { graphics.destroy(); }
  },60_000);
});
