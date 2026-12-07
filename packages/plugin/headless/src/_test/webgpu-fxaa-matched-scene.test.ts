/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

// @module-tag medium

import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SyncRuntimeContext } from '@molstar/core/task/execution/synchronous';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { Color } from '@molstar/core/util/color';
import { Vec3 } from '@molstar/core/math/linear-algebra';
import { BoundaryHelper } from '@molstar/core/math/geometry/boundary-helper';
import { Structure } from '@molstar/model/model/structure';
import { Theme } from '@molstar/graphics/theme/theme';
import { CartoonRepresentationProvider } from '@molstar/graphics/repr/structure/representation/cartoon';
import { MolecularSurfaceRepresentationProvider } from '@molstar/graphics/repr/structure/representation/molecular-surface';
import { ColorTheme } from '@molstar/graphics/theme/color';
import { SizeTheme } from '@molstar/graphics/theme/size';
import { BuiltInColorThemes } from '@molstar/graphics/theme/color/catalog';
import { BuiltInSizeThemes } from '@molstar/graphics/theme/size/catalog';
import type { RepresentationProvider, Representation } from '@molstar/graphics/repr/representation';
import { PostprocessingParams, type PostprocessingProps } from '@molstar/graphics/canvas3d/passes/postprocessing';
import { FxaaParams, CasParams, OutlineParams } from '@molstar/graphics/canvas3d/passes/params';
import type { HeadlessPluginContext } from '@molstar/plugin-headless/context';
import { createWebGPUPlugin } from './webgpu-plugin.js';
import { WebGPU } from './webgpu-module.js';

// Match the visual regression's raw model, cartoon, translucent CPU molecular surface and fit.
const width = 319, height = 223;
const plain: Partial<PostprocessingProps> = {
  enabled:true, occlusion:{name:'off',params:{}}, shadow:{name:'off',params:{}},
  outline:{name:'off',params:{}}, dof:{name:'off',params:{}}, antialiasing:{name:'off',params:{}},
  sharpening:{name:'off',params:{}}, bloom:{name:'off',params:{}},
  background:{variant:{name:'off',params:{}}}
};

function compare(a: Uint8Array, b: Uint8Array) {
  expect(a.length).toBe(b.length);
  const rows=new Uint32Array(height), cols=new Uint32Array(width);
  let pixels=0, max=0, differ=0;
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    let d=0;
    for(let k=0;k<4;k++) d=Math.max(d, Math.abs(a[(y*width+x)*4+k]-b[(y*width+x)*4+k]));
    max=Math.max(max,d);
    if(d) differ++;
    if(d>1) {pixels++; rows[y]++; cols[x]++;}
  }
  return {pixels, max, differ, line:Math.max(...rows,...cols)};
}

describe.skipIf(!WebGPU.module)('FXAA matched transparent protein scene (WebGPU)', () => {
  let plugin: HeadlessPluginContext;
  const reprs: Representation.Any[]=[];
  beforeAll(async () => {
    plugin=await createWebGPUPlugin(undefined,{width,height});
    await plugin.init();
    const canvas=plugin.canvas3d!;
    const cif=readFileSync(new URL('../../../../../data/examples/1cbs_updated.cif',import.meta.url),'utf8');
    const data=await plugin.builders.data.rawData({data:cif,label:'1cbs'});
    const trajectory=await plugin.builders.structure.parseTrajectory(data,'mmcif');
    const selected=await plugin.builders.structure.createModel(trajectory);
    const structure=Structure.ofModel(selected.cell!.obj!.data);
    const colorThemeRegistry=ColorTheme.createRegistry(), sizeThemeRegistry=SizeTheme.createRegistry();
    for(const p of Object.values(BuiltInColorThemes)) colorThemeRegistry.add(p as ColorTheme.Provider<any,any,any>);
    for(const p of Object.values(BuiltInSizeThemes)) sizeThemeRegistry.add(p as SizeTheme.Provider<any,any,any>);
    const registries={colorThemeRegistry,sizeThemeRegistry};
    async function add<P extends PD.Params>(provider: RepresentationProvider<Structure,P>, props: Partial<PD.Values<P>>, colorTheme?: {name:string;params:{}}) {
      const repr=provider.factory({graphics:canvas.graphics,...registries},provider.getParams);
      repr.setTheme(Theme.create(registries,{structure},{
        colorTheme:colorTheme ?? {name:provider.defaultColorTheme.name,params:provider.defaultColorTheme.props ?? {}},
        sizeTheme:{name:provider.defaultSizeTheme.name,params:provider.defaultSizeTheme.props ?? {}}
      }));
      await repr.createOrUpdate(props,structure).run();
      reprs.push(repr as unknown as Representation.Any);
      canvas.add(repr as unknown as Representation.Any);
    }
    canvas.setProps({
      camera:{...canvas.props.camera,mode:'perspective',fov:45,manualReset:true,helper:{axes:{name:'off',params:{}},scale:{name:'off',params:{}}}},
      cameraFog:{name:'off',params:{}}, transparentBackground:false,
      multiSample:{...canvas.props.multiSample,mode:'off'},
      illumination:{...canvas.props.illumination,enabled:false,targetFps:0},
      hiZ:{...canvas.props.hiZ,enabled:false},
      renderer:{...canvas.props.renderer,backgroundColor:Color(0xffffff),enableAnimation:false}
    });
    await add(CartoonRepresentationProvider,{});
    await add(MolecularSurfaceRepresentationProvider,{alpha:0.6,tryUseGpu:false},{name:'uniform',params:{value:Color(0x88aaff)}});
    canvas.commit(true);
    const helper=new BoundaryHelper('98');
    const spheres=canvas.getRenderObjects().filter(o=>o.state.visible&&o.values.drawCount.ref.value>0).map(o=>o.values.boundingSphere.ref.value).filter(s=>s.radius>0);
    expect(spheres.length).toBeGreaterThan(1);
    for(const s of spheres) helper.includeSphere(s);
    helper.finishedIncludeStep();
    for(const s of spheres) helper.radiusSphere(s);
    const {center,radius}=helper.getSphere();
    const r=Math.max(radius,0.01);
    canvas.camera.setState({target:Vec3.clone(center),position:Vec3.scaleAndAdd(Vec3(),center,Vec3.create(0,0,1),canvas.camera.getTargetDistance(r)),up:Vec3.create(0,1,0),radius:r,radiusMax:r},0);
    canvas.camera.update();
  },120000);
  afterAll(async () => {
    if(plugin) {
      await plugin.canvas3d!.graphics.waitForGpuCommandsComplete();
      for(const repr of reprs) {plugin.canvas3d!.remove(repr); repr.destroy();}
      plugin.dispose();
    }
  });

  for(const [name,limit,mode] of [['plain',128,'plain'],['fxaa',128,'fxaa'],['outline',128,'outline'],['cas128',128,'cas'],['cas192',192,'cas'],['cas256',256,'cas']] as const) {
    it(name,async () => {
      const canvas=plugin.canvas3d!, pass=plugin.renderer.imagePass;
      const effects:Partial<PostprocessingProps>={...plain};
      if(mode!=='plain') effects.antialiasing={name:'fxaa',params:{...PD.getDefaultValues(FxaaParams),iterations:12}};
      if(mode==='outline') effects.outline={name:'on',params:PD.getDefaultValues(OutlineParams)};
      if(mode==='cas') effects.sharpening={name:'on',params:PD.getDefaultValues(CasParams)};
      pass.setProps({
        transparentBackground:false, multiSample:{...pass.props.multiSample,mode:'off'},
        postprocessing:PD.merge(PostprocessingParams,pass.props.postprocessing,effects),
        illumination:{...pass.props.illumination,enabled:false,targetFps:0},
        renderer:canvas.props.renderer, cameraHelper:canvas.props.camera.helper,
        guardBand:{name:'off',params:{}}
      });
      await pass.updateBackground();
      const whole=await pass.getPixels(SyncRuntimeContext,width,height);
      const a=Uint8Array.from(whole.data);
      const repeat=Uint8Array.from((await pass.getPixels(SyncRuntimeContext,width,height)).data);
      const tiled=await pass.getPixels(SyncRuntimeContext,width,height,{maxTargetSize:limit});
      const d=compare(a,tiled.data), same=compare(a,repeat);
      console.log('FXAA045V',JSON.stringify({name,limit,mode,...d,repeat:same,tiles:tiled.grid.tiles.length}));
      expect(whole.grid.tiles.length).toBe(1);
      expect(tiled.grid.tiles.length).toBeGreaterThan(1);
      expect(new Set(a).size).toBeGreaterThan(4);
      expect(same.differ).toBe(0);
      expect(canvas.graphics.takeErrors()).toEqual([]);
      expect(d.pixels,JSON.stringify(d)).toBeLessThanOrEqual(width*height*0.001);
      expect(d.line,JSON.stringify(d)).toBeLessThanOrEqual(4);
    },120000);
  }
});
