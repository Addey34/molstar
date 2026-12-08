/**
 * Independent review fixture for upstream PR #2094; not a proposed production change.
 */
import { describe, expect, it, vi } from 'vitest';
import { now } from '@molstar/core/util/now';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { Color } from '@molstar/core/util/color';
import { DofParams, DofPass } from '@molstar/graphics/canvas3d/passes/dof';
import type { WebGPUContext } from '@molstar/graphics/gl/contexts/webgpu';
import { createWebGPUPlugin, whenReadyWithin } from './webgpu-plugin.js';
import { WebGPU } from './webgpu-module.js';
import { createHash } from 'node:crypto';

const size = 64;
const pdb = 'ATOM      1  CA  ALA A   1       0.000   0.000   0.000  1.00  0.00           C\nEND\n';
const digest = (a: Uint8Array) => createHash('sha256').update(a).digest('hex');
function measure(a: Uint8Array, b: Uint8Array) {
  let alphaChanged = 0, rgbChanged = 0, gainedCoverage = 0, lostCoverage = 0;
  let nonzeroAlpha = 0, partialAlpha = 0, rgbAtZeroAlpha = 0, exceedsAlpha = 0, maxAlpha = 0;
  for (let i=0;i<b.length;i+=4) {
    const alpha=b[i+3];
    if(a[i+3]!==alpha) alphaChanged++;
    if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2]) rgbChanged++;
    if(a[i+3]===0&&alpha>0) gainedCoverage++;
    if(a[i+3]>0&&alpha===0) lostCoverage++;
    if(alpha>0) nonzeroAlpha++;
    if(alpha>0&&alpha<255) partialAlpha++;
    const peak=Math.max(b[i],b[i+1],b[i+2]);
    if(alpha===0&&peak>0) rgbAtZeroAlpha++;
    if(peak>alpha+1) exceedsAlpha++;
    maxAlpha=Math.max(maxAlpha,alpha);
  }
  return {alphaChanged,rgbChanged,gainedCoverage,lostCoverage,nonzeroAlpha,partialAlpha,rgbAtZeroAlpha,exceedsAlpha,maxAlpha,sha:digest(b)};
}
describe.skipIf(!WebGPU.module)('independent PR 2094 live WebGPU review',()=>{
  for(const illuminated of [false,true]) {
    it('renders actual DOF with transparent and opaque backgrounds, illumination '+illuminated, async()=>{
      const plugin=await createWebGPUPlugin(undefined,{width:size,height:size},{own:true});
      const spy=vi.spyOn(DofPass.prototype,'render');
      try {
        if(typeof ImageData==='undefined')vi.stubGlobal('ImageData',class {constructor(readonly data:Uint8ClampedArray,readonly width:number,readonly height:number){}});
        await plugin.init();
        const data=await plugin.builders.data.rawData({data:pdb,label:'DOF review'});
        const tr=await plugin.builders.structure.parseTrajectory(data,'pdb');
        const model=await plugin.builders.structure.createModel(tr);
        const structure=await plugin.builders.structure.createStructure(model);
        await plugin.builders.structure.representation.addRepresentation(structure,{type:'spacefill',color:'uniform',colorParams:{value:Color(0xff0000)},typeParams:{ignoreLight:true}});
        const canvas=plugin.canvas3d!;
        const graphics=canvas.graphics as WebGPUContext;
        canvas.setProps(p=>({
          transparentBackground:true,
          multiSample:{...p.multiSample,mode:'off'},
          marking:{...p.marking,enabled:false},
          hiZ:{...p.hiZ,enabled:false},
          illumination:{...p.illumination,enabled:illuminated,rendersPerFrame:[1,1],targetFps:0,maxIterations:1,denoise:false},
          postprocessing:{...p.postprocessing,enabled:true,occlusion:{name:'off',params:{}},outline:{name:'off',params:{}},shadow:{name:'off',params:{}},antialiasing:{name:'off',params:{}},dof:{name:'off',params:{}}}
        }));
        canvas.handleResize();
        canvas.requestCameraReset({durationMs:0});
        let time=now();
        const frame=async(transparent:boolean,on:boolean)=>{
          spy.mockClear();
          canvas.setProps(p=>({transparentBackground:transparent,postprocessing:{...p.postprocessing,dof:on?{name:'on',params:{...PD.getDefaultValues(DofParams),blurSize:9,blurSpread:1,inFocus:100,PPM:1}}:{name:'off',params:{}}}}));
          for(let j=0;j<4;j++){
            canvas.commit(true);
            canvas.requestDraw();
            canvas.tick((time+=1000) as now.Timestamp,{isSynchronous:true});
            await whenReadyWithin(graphics,'DOF frame');
          }
          const bytes=Uint8Array.from((await graphics.readDrawingBuffer()).data);
          expect(bytes.length).toBe(size*size*4);
          const calls=spy.mock.calls.length;
          expect(on?calls>0:calls===0).toBe(true);
          expect(graphics.takeErrors()).toEqual([]);
          return {bytes,calls};
        };
        const plain=await frame(true,false);
        const blur=await frame(true,true);
        const opaque=await frame(false,false);
        const opaqueBlur=await frame(false,true);
        const again=await frame(true,true);
        const result={illuminated,plain:measure(plain.bytes,plain.bytes),blur:measure(plain.bytes,blur.bytes),opaque:measure(opaque.bytes,opaque.bytes),opaqueBlur:measure(opaque.bytes,opaqueBlur.bytes),again:measure(blur.bytes,again.bytes),calls:[plain.calls,blur.calls,opaque.calls,opaqueBlur.calls,again.calls]};
        console.log('REVIEW2094',JSON.stringify(result));
        expect(result.plain.nonzeroAlpha).toBeGreaterThan(0);
        expect(result.plain.nonzeroAlpha).toBeLessThan(size*size);
        expect(result.blur.rgbChanged).toBeGreaterThan(0);
        expect(result.opaque.nonzeroAlpha).toBe(size*size);
      }finally{spy.mockRestore();plugin.dispose();}
    },180_000);
  }
});
