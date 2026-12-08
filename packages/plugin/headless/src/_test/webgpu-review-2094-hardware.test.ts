/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Alexander Rose <alexander.rose@weirdbyte.de>
 */

// @module-tag medium

import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SyncRuntimeContext } from '@molstar/core/task/execution/synchronous';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { Color } from '@molstar/core/util/color';
import { Mat4, Vec3 } from '@molstar/core/math/linear-algebra';
import { PostprocessingParams, type PostprocessingProps } from '@molstar/graphics/canvas3d/passes/postprocessing';
import type { IlluminationProps } from '@molstar/graphics/canvas3d/passes/illumination';
import { ImageParams, type ImageProps } from '@molstar/graphics/canvas3d/passes/image';
import { ClipGhostParams } from '@molstar/graphics/canvas3d/passes/clip-ghost';
import type { HeadlessPluginContext } from '@molstar/plugin-headless/context';
import { DefaultPluginSpec } from '@molstar/plugin/default-spec';
import { createWebGPUPlugin } from './webgpu-plugin.js';
import { WebGPU } from './webgpu-module.js';

// A tiled image equals the frame rendered whole: each effect on 1CBS rendered at `Size`² in one target, and again with
// targets of `TileTarget` a side (`ImagePass.getPixels`: tiles with an overlap, stitched). The cases marked `known`
// differ today (a pattern or size keyed to the tile, a reach past the overlap): `it.fails`, so that a fix flips them.
// SMAA is not here: its lookup textures are decoded images, Node has no decoder (the visual tests cover it).

// Independent diagnostic: straight-alpha export, not premultiplied framebuffer.
const Size = 240;
function compare(a: ArrayLike<number>, b: ArrayLike<number>, width: number, levels = 1) {
  const height = a.length / 4 / width;
  const rows = new Uint32Array(height);
  const cols = new Uint32Array(width);
  let max = 0;
  let pixels = 0;
  let differ = 0;
  for (let y = 0; y < height; ++y) {
    for (let x = 0; x < width; ++x) {
      let d = 0;
      for (let c = 0; c < 4; ++c) d = Math.max(d, Math.abs(a[(y * width + x) * 4 + c] - b[(y * width + x) * 4 + c]));
      max = Math.max(max, d);
      if (d > 0) ++differ;
      if (d > levels) {
        ++pixels;
        ++rows[y];
        ++cols[x];
      }
    }
  }
  return { max, pixels, line: Math.max(0, ...rows, ...cols), differ };
}


const Plain: Partial<PostprocessingProps> = {
  enabled: true,
  occlusion: { name: 'off', params: {} },
  shadow: { name: 'off', params: {} },
  outline: { name: 'off', params: {} },
  dof: { name: 'off', params: {} },
  antialiasing: { name: 'off', params: {} },
  sharpening: { name: 'off', params: {} },
  bloom: { name: 'off', params: {} },
  background: { variant: { name: 'off', params: {} } },
};

function on<K extends 'occlusion' | 'shadow' | 'outline' | 'dof' | 'sharpening' | 'bloom'>(
  key: K,
  params: object = {},
): Partial<PostprocessingProps> {
  const def = PostprocessingParams[key] as PD.Mapped<any>;
  return { [key]: { name: 'on', params: { ...PD.getDefaultValues(def.map('on').params), ...params } } };
}


// Lab-only access to the existing tile renderer; production code is unchanged.
type Rect = { x: number; y: number; width: number; height: number };
type TileOptions = { maxTargetSize?: number };
type RawPass = {
  drawPass: { setExtended(value:boolean): void };
  readTiled(
    runtime: typeof SyncRuntimeContext, width: number, height: number,
    options: TileOptions | undefined, read: (rect: Rect) => Promise<Float32Array>,
    create: (length: number) => Float32Array, beforeRender?: () => void
  ): Promise<{ data: Float32Array; grid: { tiles: unknown[] } }>;
};

function alphaStats(a: ArrayLike<number>, b: ArrayLike<number>) {
  let max = 0, changed = 0;
  for (let i=3;i<a.length;i+=4) {
    const d=Math.abs(a[i]-b[i]);
    max=Math.max(max,d);
    if(d>0) changed++;
  }
  return {max,changed};
}
function predicted(raw: Float32Array) {
  const out=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i+=4) {
    const a=raw[i+3];
    for(let k=0;k<3;k++) out[i+k]=a>0?Math.round(Math.max(0,Math.min(255,255*raw[i+k]/a))):Math.round(Math.max(0,Math.min(255,raw[i+k])));
    out[i+3]=Math.round(Math.max(0,Math.min(255,a)));
  }
  return out;
}
function hdrPrediction(raw: Float32Array) {
  const out=raw.slice();
  for(let i=0;i<raw.length;i+=4) if(raw[i+3]>0) for(let k=0;k<3;k++) out[i+k]=255*raw[i+k]/raw[i+3];
  return out;
}
function coverage(a:ArrayLike<number>) {
  let zeroRgb=0,zero=0,maxZeroRgb=0,overAlpha=0,negative=0,maxRgb=0;
  for(let i=0;i<a.length;i+=4) {
    const alpha=a[i+3], rgb=Math.max(a[i],a[i+1],a[i+2]);
    maxRgb=Math.max(maxRgb,rgb);
    if(Math.min(a[i],a[i+1],a[i+2],alpha)<0) negative++;
    if(rgb>alpha) overAlpha++;
    if(alpha===0) { zero++; if(rgb!==0) zeroRgb++; maxZeroRgb=Math.max(maxZeroRgb,rgb); }
  }
  return {zero,zeroRgb,maxZeroRgb,overAlpha,negative,maxRgb};
}
function bins(a:Float32Array,b:Float32Array) {
  const limits=[0,1/255,0.01,0.1,0.5,1,Infinity];
  const out=limits.map(limit=>({limit: Number.isFinite(limit)?limit:'above1',count:0,over:0,max:0}));
  for(let i=0;i<a.length;i+=4) {
    const alpha=Math.min(a[i+3],b[i+3]);
    const bin=out[limits.findIndex(v=>alpha<=v)];
    const d=255*Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
    bin.count++; if(d>1) bin.over++; bin.max=Math.max(bin.max,d);
  }
  return out;
}
function composite(a:Float32Array,bg:number[]) {
  const out=a.slice();
  for(let i=0;i<out.length;i+=4) {
    const alpha=a[i+3];
    for(let k=0;k<3;k++) out[i+k]=255*(a[i+k]*alpha+bg[k]*(1-alpha));
    out[i+3]=255;
  }
  return out;
}
function scale255(a: Float32Array) { return Float32Array.from(a,x=>x*255); }
function premultFloat(a: Float32Array) {
  const out=a.slice();
  for(let i=0;i<out.length;i+=4) for(let k=0;k<3;k++) out[i+k]*=out[i+3];
  return out;
}

describe.skipIf(!WebGPU.module)('PR 2094 raw and HDR export review', () => {
  let plugin: HeadlessPluginContext;
  beforeAll(async () => {
    plugin = await createWebGPUPlugin(DefaultPluginSpec(), { width: Size, height: Size });
    await plugin.init();
    const graphics=plugin.canvas3d!.graphics as unknown as {device:{adapterInfo?:{vendor?:string;architecture?:string;device?:string;description?:string;isFallbackAdapter?:boolean}}};
    const info=graphics.device?.adapterInfo;
    if(!info) throw new Error('Actual WebGPU device adapterInfo unavailable; hardware qualification cannot be claimed');
    const adapter={vendor:info.vendor,architecture:info.architecture,device:info.device,description:info.description,isFallbackAdapter:info.isFallbackAdapter};
    console.log('ADAPTER2094',JSON.stringify(adapter));
    expect(info.isFallbackAdapter).not.toBe(true);
    expect([info.vendor,info.description,info.device].join(' ')).toMatch(/nvidia|10de|geforce/i);
    const cif = readFileSync(new URL('../../../../../data/examples/1cbs_updated.cif', import.meta.url), 'utf8');
    const data = await plugin.builders.data.rawData({ data: cif, label: '1cbs' });
    const trajectory = await plugin.builders.structure.parseTrajectory(data, 'mmcif');
    await plugin.builders.structure.hierarchy.applyPreset(trajectory, 'default');
    plugin.canvas3d!.commit(true);
  }, 120_000);
  afterAll(() => plugin?.dispose());
  it('physical GPU export timing, separate from readback diagnostics', async()=>{
    const pass=plugin.renderer.imagePass;
    const canvas=plugin.canvas3d!;
    canvas.camera.setState({mode:'perspective'});
    canvas.commit(true);
    pass.setProps({transparentBackground:true,multiSample:{...pass.props.multiSample,mode:'off'},postprocessing:PD.merge(PostprocessingParams,pass.props.postprocessing,Plain),illumination:{...pass.props.illumination,enabled:false},guardBand:{name:'off',params:{}}});
    await pass.updateBackground();
    for(const size of [240,720]) {
      pass.setProps({postprocessing:PD.merge(PostprocessingParams,pass.props.postprocessing,on('dof',{blurReach:4/size,inFocus:100,focusRange:1}))});
      const target=size===240?128:384;
      for(const mode of ['sdr-whole','sdr-tiled','hdr-whole','hdr-tiled'] as const) {
        const tiled=mode.endsWith('tiled');
        const options=tiled?{maxTargetSize:target}:undefined;
        const draw=async()=>{
          if(mode.startsWith('hdr')) {
            const im=await pass.getHdrImagePixels(SyncRuntimeContext,size,size,undefined,options);
            expect(im?.array.length).toBe(size*size*4);
          } else {
            const im=await pass.getPixels(SyncRuntimeContext,size,size,options);
            expect(im.data.length).toBe(size*size*4);
            expect(im.grid.tiles.length>1).toBe(tiled);
          }
        };
        for(let i=0;i<5;i++) await draw();
        const bytesBefore=canvas.graphics.resources.getByteCounts();
        const ms:number[]=[];
        for(let i=0;i<15;i++) {
          const start=performance.now();
          await draw();
          ms.push(performance.now()-start);
        }
        const sorted=[...ms].sort((a,b)=>a-b);
        console.log('PERF2094',JSON.stringify({size,mode,ms,median:sorted[7],p95:sorted[Math.ceil(0.95*sorted.length)-1],bytesBefore,bytesAfter:canvas.graphics.resources.getByteCounts()}));
        expect(canvas.graphics.takeErrors()).toEqual([]);
      }
    }
  },180_000);
  for (const [size, guard] of [[240,false],[240,true],[239,false],[239,true]] as const) {
    it('transparent DOF whole vs tiled '+size+' guard '+guard, async () => {
      const pass = plugin.renderer.imagePass;
      const canvas = plugin.canvas3d!;
      canvas.camera.setState({mode:'perspective'});
      canvas.commit(true);
      pass.setProps({
        transparentBackground:true,
        multiSample:{...pass.props.multiSample,mode:'off'},
        postprocessing:PD.merge(PostprocessingParams,pass.props.postprocessing,Plain),
        illumination:{...pass.props.illumination,enabled:false},
        guardBand: {name:guard?'auto':'off',params:{}},
      });
      await pass.updateBackground();
      const sharp = await pass.getPixels(SyncRuntimeContext,size,size);
      pass.setProps({postprocessing:PD.merge(PostprocessingParams,pass.props.postprocessing,on('dof',{blurReach:4/size,inFocus:100,focusRange:1}))});
      const whole = await pass.getPixels(SyncRuntimeContext,size,size);
      const tiled = await pass.getPixels(SyncRuntimeContext,size,size,{maxTargetSize:128});
      const repeat = await pass.getPixels(SyncRuntimeContext,size,size);
      let gained=0,changed=0,partial=0,covered=0,sharpCovered=0;
      for(let i=3;i<whole.data.length;i+=4){
        if(!sharp.data[i]&&whole.data[i])gained++;
        if(sharp.data[i]!==whole.data[i])changed++;
        if(whole.data[i]>0&&whole.data[i]<255)partial++;
        if(whole.data[i])covered++;
        if(sharp.data[i])sharpCovered++;
      }
      // Export bytes are straight alpha. Re-premultiplication is diagnostic, not a substitute for the original export criterion.
      const premultiply = (bytes: Uint8Array) => {
        const out = bytes.slice();
        for (let i=0;i<out.length;i+=4) for(let k=0;k<3;k++) out[i+k]=Math.round(out[i+k]*out[i+3]/255);
        return out;
      };
      const locations: {x:number,y:number,whole:number[],tiled:number[]}[]=[];
      for(let i=0;i<whole.data.length;i+=4){
        if(Math.max(...[0,1,2,3].map(k=>Math.abs(whole.data[i+k]-tiled.data[i+k])))>1)
          locations.push({x:i/4%size,y:Math.floor(i/4/size),whole:Array.from(whole.data.slice(i,i+4)),tiled:Array.from(tiled.data.slice(i,i+4))});
      }
      const result={size,guard,gained,changed,partial,covered,sharpCovered,tiles:tiled.grid.tiles.length,d:compare(whole.data,tiled.data,size),premult:compare(premultiply(whole.data),premultiply(tiled.data),size),repeat:compare(whole.data,repeat.data,size),locations:locations.slice(0,100),locationCount:locations.length};
      // Capture the source target via the same readTiled path, prior to straight-alpha copying.
      // WebGPU texture order is top-down; the predicted alpha/colour comparison checks alignment.
      const rawPass=pass as unknown as RawPass;
      const formats=new Set<string>();
      const raw=async(options?:TileOptions,extended=false)=>rawPass.readTiled(SyncRuntimeContext,size,size,options,async(rect)=>{
        const source=pass.colorTarget.texture;
        formats.add(pass.colorTarget.getType());
        const data=await canvas.graphics.readTextureData(source);
        const scale=data.array instanceof Uint8Array?1:255;
        const out=new Float32Array(rect.width*rect.height*4);
        for(let y=0;y<rect.height;y++) for(let x=0;x<rect.width*4;x++)
          out[y*rect.width*4+x]=data.array[((rect.y+y)*data.width+rect.x)*4+x]*scale;
        return out;
      },length=>new Float32Array(length),extended?()=>rawPass.drawPass.setExtended(true):undefined);
      const rawWhole=await raw();
      const rawTiled=await raw({maxTargetSize:128});
      const rawRepeat=await raw();
      expect(rawWhole.grid.tiles.length).toBe(1);
      expect(rawTiled.grid.tiles.length).toBe(tiled.grid.tiles.length);
      expect(rawWhole.data.every(Number.isFinite)).toBe(true);
      expect(rawTiled.data.every(Number.isFinite)).toBe(true);
      const predictWhole=predicted(rawWhole.data);
      const predictTiled=predicted(rawTiled.data);
      const hdrWhole=await pass.getHdrImagePixels(SyncRuntimeContext,size,size);
      const hdrTiled=await pass.getHdrImagePixels(SyncRuntimeContext,size,size,undefined,{maxTargetSize:128});
      const hdrRepeat=await pass.getHdrImagePixels(SyncRuntimeContext,size,size);
      expect(Boolean(hdrWhole)).toBe(Boolean(hdrTiled));
      expect(Boolean(hdrWhole)).toBe(Boolean(hdrRepeat));
      let hdr: object | null=null;
      formats.clear();
      if(hdrWhole&&hdrTiled&&hdrRepeat) {
        expect(hdrWhole.array.length).toBe(size*size*4);
        expect(hdrTiled.array.length).toBe(size*size*4);
        expect(hdrWhole.array.every(Number.isFinite)).toBe(true);
        expect(hdrTiled.array.every(Number.isFinite)).toBe(true);
        const w=scale255(hdrWhole.array),t=scale255(hdrTiled.array);
        let rw,rt,rr;
        rawPass.drawPass.setExtended(true);
        try {
          rw=await raw(undefined,true);
          rt=await raw({maxTargetSize:128},true);
          rr=await raw(undefined,true);
        } finally { rawPass.drawPass.setExtended(false); }
        expect(rw.grid.tiles.length).toBe(1);
        expect(rt.grid.tiles.length).toBe(tiled.grid.tiles.length);
        expect(rw.data.every(Number.isFinite)).toBe(true);
        expect(rt.data.every(Number.isFinite)).toBe(true);
        const composites=[[0,0,0],[1,1,1],[0.18,0.18,0.18],[0.1,0.4,0.8]].map(bg=>({bg,d:compare(composite(hdrWhole.array,bg),composite(hdrTiled.array,bg),size)}));
        hdr={straight:compare(w,t,size),premult:compare(scale255(premultFloat(hdrWhole.array)),scale255(premultFloat(hdrTiled.array)),size),alpha:alphaStats(w,t),repeat:compare(w,scale255(hdrRepeat.array),size),raw:compare(rw.data,rt.data,size),rawAlpha:alphaStats(rw.data,rt.data),rawRepeat:compare(rw.data,rr.data,size),rawFormats:[...formats],rawCoverageWhole:coverage(rw.data),rawCoverageTiled:coverage(rt.data),predictionWhole:compare(hdrPrediction(rw.data),w,size),predictionTiled:compare(hdrPrediction(rt.data),t,size),bins:bins(hdrWhole.array,hdrTiled.array),composites};
        expect(hdrWhole.array.every((v,i)=>i%4!==3||(v>=0&&v<=1))).toBe(true);
        expect(hdrTiled.array.every((v,i)=>i%4!==3||(v>=0&&v<=1))).toBe(true);
      }
      console.log('COMPOSITE2094',JSON.stringify({size,guard,export:result.d,exportAlpha:alphaStats(whole.data,tiled.data),rawCoverage:coverage(rawWhole.data),raw:compare(rawWhole.data,rawTiled.data,size),rawAlpha:alphaStats(rawWhole.data,rawTiled.data),rawRepeat:compare(rawWhole.data,rawRepeat.data,size),predictionWhole:compare(predictWhole,whole.data,size),predictionTiled:compare(predictTiled,tiled.data,size),predictionAlphaWhole:alphaStats(predictWhole,whole.data),predictionAlphaTiled:alphaStats(predictTiled,tiled.data),hdr}));
      expect(sharpCovered).toBeGreaterThan(0);
      expect(sharpCovered).toBeLessThan(size*size);
      expect(whole.grid.tiles.length).toBe(1);
      expect(tiled.grid.tiles.length).toBeGreaterThan(1);
      expect(canvas.graphics.takeErrors()).toEqual([]);
    },180_000);
  }
});
