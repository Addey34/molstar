/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

import { describe, expect, it } from 'vitest';
import { Mat4, Vec3 } from '@molstar/core/math/linear-algebra';
import { Frustum3D } from '@molstar/core/math/geometry/primitives/frustum3d';
import { Sphere3D } from '@molstar/core/math/geometry/primitives/sphere3d';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { SyncRuntimeContext } from '@molstar/core/task/execution/synchronous';
import type { HeadlessPluginContext } from '@molstar/plugin-headless/context';
import { Structure } from '@molstar/model/model/structure';
import { UniformColorThemeProvider } from '@molstar/graphics/theme/color/uniform';
import { PhysicalSizeThemeProvider } from '@molstar/graphics/theme/size/physical';
import type { MeshValues } from '@molstar/graphics/gl/renderable/mesh';
import { ElementSphereParams, ElementSphereMeshVisual } from '@molstar/graphics/repr/structure/visual/element-sphere';
import { Camera } from '@molstar/graphics/canvas3d/camera';
import { Viewport } from '@molstar/graphics/canvas3d/camera/util';
import { Renderer } from '@molstar/graphics/gl/renderer';
import { Scene } from '@molstar/graphics/gl/scene';
import { createFrame } from '@molstar/graphics/gl/renderable';
import { createWebGPUPlugin, whenReadyWithin } from './webgpu-plugin.js';
import { WebGPU } from './webgpu-module.js';
import { isWebGPUContext } from '@molstar/graphics/gl/contexts/webgpu';

async function fixture(plugin: HeadlessPluginContext) {
  const atom=(i:number,x:number)=>`ATOM  ${String(i).padStart(5)}  CA  ALA A${String(i).padStart(4)}    ${x.toFixed(3).padStart(8)}   0.000   0.000  1.00  0.00           C`;
  await plugin.init();
  const data = await plugin.builders.data.rawData({ data: atom(1,0)+'\n'+atom(2,54)+'\nEND\n', label: 'pair' });
  const trajectory = await plugin.builders.structure.parseTrajectory(data, 'pdb');
  const selected = await plugin.builders.structure.createModel(trajectory);
  const model = selected.cell!.obj!.data;
  return Structure.instances(Structure.ofModel(model),[0,360,120,240].map(x=>Mat4.fromTranslation(Mat4(),Vec3.create(x,0,0))));
}


describe.skipIf(!WebGPU.module)('Element sphere mesh grid visibility on native WebGPU', () => {
  it('draws the same pixels after growth as a fresh visual at the final size', async () => {
    const size = 128;
    const plugin = await createWebGPUPlugin(undefined, { width: size, height: size });
    const graphics = plugin.canvas3d!.graphics;
    if (!isWebGPUContext(graphics)) throw new Error('Expected WebGPU context');
    const info = graphics.device.adapterInfo;
    const adapter = { vendor: info?.vendor, architecture: info?.architecture, device: info?.device, description: info?.description, isFallbackAdapter: info?.isFallbackAdapter };
    console.log('GRID043R2ADAPTER', JSON.stringify(adapter));
    if (process.env.MOLSTAR_GRID_PHYSICAL_GPU === '1') {
      const identity = JSON.stringify(adapter);
      if (!/nvidia|10de|geforce/i.test(identity) || /software|llvmpipe|lavapipe|swiftshader|warp|microsoft basic/i.test(identity) || adapter.isFallbackAdapter === true) {
        plugin.dispose();
        throw new Error(`Physical NVIDIA adapter not verified: ${identity}`);
      }
    }
    const scene = Scene.create(graphics);
    const freshScene = Scene.create(graphics);
    const emptyScene = Scene.create(graphics);
    const renderer = Renderer.create(graphics, { sphereRaster: 'off', drawLists: false });
    const target = graphics.createRenderTarget(size, size, 'depth-stencil');
    const visual = ElementSphereMeshVisual(-1);
    const fresh = ElementSphereMeshVisual(-1);
    try {
      const structure = await fixture(plugin), group = structure.unitSymmetryGroups[0];
      expect(group.units.length).toBe(4);
      const theme = {
        color: UniformColorThemeProvider.factory({ structure }, UniformColorThemeProvider.defaultValues),
        size: PhysicalSizeThemeProvider.factory({ structure }, PhysicalSizeThemeProvider.defaultValues),
      };
      const common = { ...PD.getDefaultValues(ElementSphereParams), detail: 1, tryUseImpostor: false, cellSize: 10, batchSize: 40, ignoreLight: true,
        doubleSided: true, solidInterior: false };
      const update = (v: typeof visual, grown: number) => v.createOrUpdate(
        { runtime: SyncRuntimeContext }, theme, { ...common, sizeFactor: grown ? 8 : 1, stride: grown ? 2 : 1 }, { structure, group });
      await update(visual, 0);
      const object = visual.renderObject!;
      const values = object.values as MeshValues;
      const initial = values.instanceGrid.ref.value;
      const row = Array.from(values.aInstance.ref.value.subarray(0, 4)).indexOf(0);
      const cell = Array.from({ length: initial.cellCount }, (_, i) => i)
        .find(i => initial.cellOffsets[i] === row && initial.cellOffsets[i + 1] === row + 1)!;
      expect(cell).toBeDefined();
      const old = Sphere3D.fromArray(Sphere3D(), initial.cellSpheres, cell * 4);
      scene.add(object);
      scene.commit();
      await update(visual, 10);
      scene.update([object], false);
      await update(fresh, 10);
      const freshObject = fresh.renderObject!;
      freshScene.add(freshObject);
      freshScene.commit();
      const count = values.uVertexCount.ref.value;
      expect(count).toBe((freshObject.values as MeshValues).uVertexCount.ref.value);
      const pos = values.aPosition.ref.value;
      const freshPos = (freshObject.values as MeshValues).aPosition.ref.value;
      expect(Array.from(pos.subarray(0, 3 * count))).toEqual(Array.from(freshPos.subarray(0, 3 * count)));
      const j = Array.from(values.aInstance.ref.value.subarray(0, 4)).indexOf(0), k = j * 16;
      const m = values.aTransform.ref.value;
      const points = Array.from({ length: count }, (_, i) => {
        const x = pos[3*i], y = pos[3*i+1], z = pos[3*i+2];
        return Vec3.create(m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12],
          m[k+1]*x+m[k+5]*y+m[k+9]*z+m[k+13],
          m[k+2]*x+m[k+6]*y+m[k+10]*z+m[k+14]);
      });
      const farthest = points.reduce((a,b) => Vec3.distance(old.center,b)>Vec3.distance(old.center,a)?b:a);
      const d = Vec3.distance(old.center, farthest);
      expect(d-old.radius).toBeGreaterThan(0.1);
      const dir = Vec3.normalize(Vec3(), Vec3.sub(Vec3(), farthest, old.center));
      const eye = Vec3.scaleAndAdd(Vec3(), old.center, dir, 200);
      const up = Math.abs(dir[1])>0.9 ? Vec3.create(1,0,0) : Vec3.create(0,1,0);
      const camera = new Camera();
      Viewport.set(camera.viewport, 0, 0, size, size);
      camera.setState({ mode: 'orthographic', position: eye, target: old.center, up,
        fov: 2 * Math.atan(0.5), radius: 100, radiusMax: 500, fog: 0 }, 0);
      camera.setFixedClip({ near: 1, far: 200-(old.radius+d)/2 });
      camera.update();
      const frustum = Frustum3D.fromProjectionMatrix(Frustum3D(), camera.projectionView);
      expect(Frustum3D.containsPoint(frustum, farthest)).toBe(true);
      expect(Frustum3D.intersectsSphere3D(frustum, old)).toBe(false);
      for (const sc of [scene, freshScene]) {
        await graphics.resources.preparePipelines(renderer.collect({ name: 'opaque' }, sc, graphics.describeTarget(target)));
      }
      await whenReadyWithin(graphics, 'element sphere pipelines');
      const frame = async (sc: Scene) => {
        renderer.update(camera, sc, createFrame());
        graphics.beginRenderPass(target);
        renderer.setViewport(0, 0, size, size);
        renderer.clear(true);
        renderer.renderOpaque(sc, camera);
        graphics.flush();
        const pixels = Uint8Array.from(await graphics.readRenderTarget(target, 0, 0, size, size));
        await whenReadyWithin(graphics, 'element sphere frame');
        return pixels;
      };
      const blank = await frame(emptyScene);
      const reference = await frame(freshScene);
      const observed = await frame(scene);
      const repeated = await frame(scene);
      const difference = (a: Uint8Array,b: Uint8Array) => {
        let changed=0, max=0;
        for(let i=0;i<a.length;i+=4){
          let delta=0;
          for(let c=0;c<4;c++) delta=Math.max(delta,Math.abs(a[i+c]-b[i+c]));
          if(delta) changed++;
          max=Math.max(max,delta);
        }
        return {changed,max};
      };
      const report = {referenceVsBlank:difference(reference,blank), observedVsBlank:difference(observed,blank),
        observedVsReference:difference(observed,reference), repeat:difference(observed,repeated)};
      console.log('GRID043R2FRAME',JSON.stringify(report));
      expect(report.referenceVsBlank.changed).toBeGreaterThan(0);
      expect(report.repeat.changed).toBe(0);
      expect(graphics.takeErrors?.() ?? []).toEqual([]);
      expect(report.observedVsReference.changed).toBe(0);
    } finally {
      await graphics.waitForGpuCommandsComplete();
      scene.clear();
      freshScene.clear();
      emptyScene.clear();
      visual.destroy();
      fresh.destroy();
      renderer.dispose();
      target.destroy();
      plugin.dispose();
    }
  }, 120_000);
});
