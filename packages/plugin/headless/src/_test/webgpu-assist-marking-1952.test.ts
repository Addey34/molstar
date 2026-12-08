/**
 * Independent diagnostic for molstar/molstar#1952.
 * Lab only: reports residual silhouette colour, not an upstream regression gate.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RenderTarget } from '@molstar/graphics/gl/render-target';
import { describe, expect, it, vi } from 'vitest';
import { Vec3 } from '@molstar/core/math/linear-algebra';
import { Color } from '@molstar/core/util/color';
import { MarkerAction } from '@molstar/core/util/marker-action';
import { now } from '@molstar/core/util/now';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { FxaaParams } from '@molstar/graphics/canvas3d/passes/fxaa';
import { SmaaParams } from '@molstar/graphics/canvas3d/passes/smaa';
import type { WebGPUContext } from '@molstar/graphics/gl/contexts/webgpu';
import { DefaultPluginSpec } from '@molstar/plugin/default-spec';
import { createWebGPUPlugin, whenReadyWithin } from './webgpu-plugin.js';
import { WebGPU } from './webgpu-module.js';

const Size = 128;
const Off = { name: 'off' as const, params: {} };
const AA = [
  Off,
  { name: 'fxaa' as const, params: PD.getDefaultValues(FxaaParams) },
  { name: 'smaa' as const, params: PD.getDefaultValues(SmaaParams) },
];
const Modes = ['off', 'on', 'temporal'] as const;

function compare(a: Uint8Array, b: Uint8Array) {
  let max = 0, changed = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    max = Math.max(max, d);
    changed += Number(d > 0);
  }
  return { max, changed };
}

function measure(base: Uint8Array, dim: Uint8Array) {
  // Select red pixels in the right half using the undimmed image, not the result under test.
  // White background and white dimming, with fog and shading effects disabled:
  // a correctly recoloured opaque red sphere has no red chroma left at strength 1.
  const bins = { edge: { count: 0, over2: 0, max: 0, sum: 0 }, core: { count: 0, over2: 0, max: 0, sum: 0 } };
  let outside = 0, outsideMax = 0, blueControl = 0;
  for (let y = 0; y < Size; y++) {
    for (let x = 0; x < Size; x++) {
      const o = 4 * (y * Size + x);
      const chroma = base[o] - Math.max(base[o + 1], base[o + 2]);
      if (x < Size / 2) {
        if (base[o + 2] - base[o] > 100 && dim[o + 2] - dim[o] > 100) blueControl++;
        continue;
      }
      const residual = Math.max(0, dim[o] - Math.max(dim[o + 1], dim[o + 2]));
      if (chroma <= 2) {
        outside += Number(residual > 2);
        outsideMax = Math.max(outsideMax, residual);
        continue;
      }
      const b = chroma >= 250 ? bins.core : bins.edge;
      b.count++;
      b.over2 += Number(residual > 2);
      b.max = Math.max(b.max, residual);
      b.sum += residual;
    }
  }
  return { ...bins, outside, outsideMax, blueControl };
}


// Read the actual premultiplied GPU overlay and base, not an inferred coverage mask.
// The right half contains no selected object, and dim colour equals background.
function composition(base: Uint8Array | Float32Array, layer: Uint8Array | Float32Array, screen: Uint8Array) {
  const scale = (a: Uint8Array | Float32Array) => a instanceof Uint8Array ? 1 : 255;
  const bs = scale(base), ls = scale(layer);
  let edge = 0, maxError = 0, over2 = 0, maxAlphaCoverageError = 0;
  let maxResidual = 0, maxIdealProductError = 0, maxLayerChroma = 0;
  let sumAlphaCoverageError = 0;
  const probes: { x: number; y: number; coverage: number; overlayAlpha: number; actualChroma: number; predictedChroma: number }[] = [];
  for (let y = 0; y < Size; y++) {
    for (let x = Size / 2; x < Size; x++) {
      const o = 4 * (y * Size + x);
      const alpha = layer[o + 3] * ls / 255;
      const chroma = (base[o] - Math.max(base[o + 1], base[o + 2])) * bs;
      const coverage = chroma / 255;
      const actual = screen[o] - Math.max(screen[o + 1], screen[o + 2]);
      const prediction = [0, 1, 2].map(c => Math.round(Math.max(0, Math.min(255, layer[o+c] * ls + base[o+c] * bs * (1-alpha)))));
      const error = Math.max(...prediction.map((v,c) => Math.abs(v-screen[o+c])));
      maxError = Math.max(maxError, error);
      over2 += Number(error > 2);
      if (chroma <= 2 || chroma >= 250) continue;
      edge++;
      const alphaError = Math.abs(alpha - coverage);
      maxAlphaCoverageError = Math.max(maxAlphaCoverageError, alphaError);
      sumAlphaCoverageError += alphaError;
      maxResidual = Math.max(maxResidual, actual);
      maxLayerChroma = Math.max(maxLayerChroma, Math.abs(layer[o] - layer[o+1]) * ls, Math.abs(layer[o] - layer[o+2]) * ls);
      maxIdealProductError = Math.max(maxIdealProductError, Math.abs(actual - chroma*(1-coverage)));
      probes.push({x,y,coverage,overlayAlpha:alpha,actualChroma:actual,predictedChroma:prediction[0]-Math.max(prediction[1],prediction[2])});
    }
  }
  probes.sort((a,b) => b.actualChroma-a.actualChroma);
  return {edge,maxError,over2,maxResidual,maxLayerChroma,maxAlphaCoverageError,meanAlphaCoverageError:edge?sumAlphaCoverageError/edge:0,maxIdealProductError,probes:probes.slice(0,5)};
}

describe.skipIf(!WebGPU.module)('1952 dim silhouette diagnostic', () => {
  it('records off, FXAA and SMAA with no, immediate and temporal multisampling', { timeout: 180_000 }, async () => {
    const plugin = await createWebGPUPlugin(DefaultPluginSpec(), { width: Size, height: Size });
    if (typeof ImageData === 'undefined') {
      vi.stubGlobal('ImageData', class {
        constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {}
      });
    }
    try {
      await plugin.init();
      const canvas = plugin.canvas3d!;
      const graphics = canvas.graphics as WebGPUContext;
      const addAtom = async (x: number, color: number) => {
        const f = (v: number) => v.toFixed(3).padStart(8);
        const pdb = `ATOM      1  CA  ALA A   1    ${f(x)}${f(0)}${f(0)}  1.00  0.00           C\nEND\n`;
        const data = await plugin.builders.data.rawData({ data: pdb, label: String(x) });
        const trajectory = await plugin.builders.structure.parseTrajectory(data, 'pdb');
        const model = await plugin.builders.structure.createModel(trajectory);
        const structure = await plugin.builders.structure.createStructure(model);
        await plugin.builders.structure.representation.addRepresentation(structure, {
          type: 'spacefill', typeParams: { alpha: 1, ignoreLight: true },
          color: 'uniform', colorParams: { value: color },
        });
      };
      await addAtom(-4, 0x0000ff);
      await addAtom(4, 0xff0000);
      canvas.setProps((p) => ({
        cameraFog: Off,
        multiSample: { ...p.multiSample, mode: 'off' },
        renderer: { ...p.renderer, backgroundColor: Color(0xffffff), dimColor: Color(0xffffff), colorMarker: true, dimStrength: 0 },
        marking: { ...p.marking, enabled: true },
        postprocessing: { ...p.postprocessing, enabled: true, occlusion: Off, outline: Off, shadow: Off, dof: Off, bloom: Off, sharpening: Off, antialiasing: Off },
      }));
      canvas.commit(true);
      canvas.camera.setState({ position: Vec3.create(0, 0, 30), target: Vec3(), up: Vec3.unitY }, 0);
      let time = now();
      const frame = async (request: boolean) => {
        if (request) canvas.requestDraw();
        canvas.tick((time += 1000) as now.Timestamp, { isSynchronous: true });
        await whenReadyWithin(graphics, 'marking diagnostic frame');
      };
      for (let i = 0; i < 4; i++) await frame(true);
      const objects = canvas.getRenderObjects().filter(o => o.state.visible);
      expect(objects.length).toBe(2);
      canvas.mark(canvas.getLoci({ objectId: objects[0].id, instanceId: 0, groupId: 0 }), MarkerAction.Select);

      const capture = async () => {
        // First draw prepares new programs, the second begins the measured accumulation.
        await frame(true);
        await frame(true);
        for (let i = 0; i < 12; i++) await frame(false);
        const pixels = new Uint8Array((await graphics.readDrawingBuffer()).data);
        expect(pixels.length).toBe(Size * Size * 4);
        return pixels;
      };
      for (const mode of Modes) {
        for (const aa of AA) {
          canvas.setProps(p => ({
            multiSample: { ...p.multiSample, mode, sampleLevel: 2 },
            postprocessing: { ...p.postprocessing, antialiasing: aa },
            renderer: { ...p.renderer, dimStrength: 0 },
          }));
          const base = await capture();
          canvas.setProps(p => ({ renderer: { ...p.renderer, dimStrength: 1 } }));
          const dim = await capture();
          const repeat = await capture();
          const metrics = measure(base, dim);
          // Validate fixture and actual dimming; residual edge colour is an observation, not a pass/fail.
          expect(metrics.core.count).toBeGreaterThan(30);
          expect(metrics.blueControl).toBeGreaterThan(30);
          expect(metrics.core.over2 / metrics.core.count).toBeLessThan(0.1);
          const marking = plugin.renderer.canvas3dContext!.passes.draw.marking as unknown as {
            sampleCount: number; base: RenderTarget | undefined; layerTarget: RenderTarget;
          };
          expect(marking.base).toBeDefined();
          const source = await graphics.readTextureData(marking.base!.texture);
          const layer = await graphics.readTextureData(marking.layerTarget.texture);
          expect([source.width, source.height, layer.width, layer.height]).toEqual([Size, Size, Size, Size]);
          const causal = composition(source.array, layer.array, repeat);
          const dir = process.env.MOL_MARK1952_EVIDENCE;
          if (dir) {
            mkdirSync(dir, { recursive: true });
            for (const [name, pixels] of [['base',base],['dim',dim],['repeat',repeat]] as const) {
              writeFileSync(join(dir, `${mode}-${aa.name}-${name}.rgba`), pixels);
            }
          }
          console.log('MARK1952 ' + JSON.stringify({
            aa: aa.name, mode, metrics, repeat: compare(dim, repeat), samples: marking.sampleCount,
            adapter: graphics.device.adapterInfo, causal,
          }));
        }
      }
      expect(graphics.takeErrors()).toEqual([]);
    } finally {
      plugin.dispose();
    }
  });
});
