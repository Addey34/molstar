/**
 * Independent lab diagnostic for issue #1952, not an upstream regression gate.
 */
import { Mat4, Vec3 } from '@molstar/core/math/linear-algebra';
import { Color } from '@molstar/core/util/color';
import { MarkerAction } from '@molstar/core/util/marker-action';
import { now } from '@molstar/core/util/now';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { EveryLoci } from '@molstar/model/model/loci';
import { FxaaParams } from '@molstar/graphics/canvas3d/passes/fxaa';
import { SmaaParams } from '@molstar/graphics/canvas3d/passes/smaa';
import { getTestCanvasProps } from '../framework/harness.js';
import type { VisualTestCase } from '../framework/test-case.js';
import { shapeRepr, sphereGrid } from '../scenes/primitives.js';

const Size = 128;
const AA = [
  { name: 'off' as const, params: {} },
  { name: 'fxaa' as const, params: PD.getDefaultValues(FxaaParams) },
  { name: 'smaa' as const, params: PD.getDefaultValues(SmaaParams) },
];

function measure(base: Uint8Array, dim: Uint8Array, repeat: Uint8Array) {
  let edge = 0, edgeOver2 = 0, maxResidual = 0, core = 0, coreOver2 = 0, blueControl = 0, outsideOver2 = 0;
  let repeatMax = 0, repeatChanged = 0, nonOpaque = 0;
  for (let y = 0; y < Size; y++) {
    for (let x = 0; x < Size; x++) {
      const o = 4 * (y * Size + x);
      for (let c = 0; c < 4; c++) {
        const d = Math.abs(dim[o+c] - repeat[o+c]);
        repeatMax = Math.max(repeatMax, d);
        repeatChanged += Number(d > 0);
      }
      nonOpaque += Number(base[o+3] !== 255 || dim[o+3] !== 255);
      if (x < Size / 2) {
        blueControl += Number(base[o+2] - base[o] > 100 && dim[o+2] - dim[o] > 100);
        continue;
      }
      const chroma = base[o] - Math.max(base[o+1], base[o+2]);
      const residual = Math.max(0, dim[o] - Math.max(dim[o+1], dim[o+2]));
      if (chroma <= 2) outsideOver2 += Number(residual > 2);
      else if (chroma >= 250) {
        core++;
        coreOver2 += Number(residual > 2);
      } else {
        edge++;
        edgeOver2 += Number(residual > 2);
        maxResidual = Math.max(maxResidual, residual);
      }
    }
  }
  return { edge, edgeOver2, maxResidual, core, coreOver2, blueControl, outsideOver2, repeatMax, repeatChanged, nonOpaque };
}

function compareOracle(base: Uint8Array, actual: Uint8Array, oracle: Uint8Array, repeat: Uint8Array) {
  const regions = { left: { count: 0, over2: 0, max: 0 }, edge: { count: 0, over2: 0, max: 0 }, core: { count: 0, over2: 0, max: 0 }, outside: { count: 0, over2: 0, max: 0 } };
  let repeatMax = 0, oracleNonOpaque = 0;
  for (let y = 0; y < Size; y++) {
    for (let x = 0; x < Size; x++) {
      const o = 4 * (y * Size + x);
      const chroma = base[o] - Math.max(base[o+1], base[o+2]);
      const region = x < Size / 2 ? regions.left : chroma <= 2 ? regions.outside : chroma >= 250 ? regions.core : regions.edge;
      let error = 0;
      for (let c = 0; c < 4; c++) {
        error = Math.max(error, Math.abs(actual[o+c]-oracle[o+c]));
        repeatMax = Math.max(repeatMax, Math.abs(oracle[o+c]-repeat[o+c]));
      }
      region.count++;
      region.over2 += Number(error > 2);
      region.max = Math.max(region.max, error);
      oracleNonOpaque += Number(oracle[o+3] !== 255);
    }
  }
  return { ...regions, repeatMax, oracleNonOpaque };
}

export const AssistMarking1952Cases: VisualTestCase[] = [{
  id: 'lab/assist-marking-1952/browser',
  size: { width: Size, height: Size },
  scene: async () => [],
  check: async (_graphics, profile) => {
    // Separate instance: no effect on the visual runner's shared canvas.
    const instance = await profile.create({ width: Size, height: Size });
    if (!instance) return ['diagnostic backend unavailable'];
    const { canvas3d: canvas, context } = instance;
    const { graphics } = context;
    const output = graphics.createRenderTarget(Size, Size, 'none', 'uint8', 'nearest');
    const errors: string[] = [];
    try {
      const props = getTestCanvasProps({
        id: 'lab/assist-marking-1952/fixture',
        scene: async () => [],
        canvasProps: { renderer: { colorMarker: true, dimColor: Color(0xffffff), dimStrength: 0 }, marking: { enabled: true } },
      });
      canvas.setProps(props);
      canvas.setOutput(output);
      const atom = (x: number, color: number) => shapeRepr('atom', sphereGrid(1, 1), {
        colors: [Color(color)], size: 1.7,
        transforms: [Mat4.fromTranslation(Mat4(), Vec3.create(x, 0, 0))],
        props: { alpha: 1, ignoreLight: true },
      });
      const blue = await atom(-4, 0x0000ff);
      const red = await atom(4, 0xff0000);
      const white = await atom(4, 0xffffff);
      blue.mark(EveryLoci, MarkerAction.Select);
      canvas.add(blue);
      canvas.add(red);
      canvas.commit(true);
      canvas.camera.setState({ position: Vec3.create(0, 0, 30), target: Vec3(), up: Vec3.unitY, radius: 6, radiusMax: 6 }, 0);
      let time = now();
      const frame = async (request: boolean) => {
        if (request) canvas.requestDraw();
        canvas.tick((time += 1000) as now.Timestamp, { isSynchronous: true });
        await graphics.resources.pending.whenReady();
      };
      const capture = async () => {
        await frame(true);
        await frame(true);
        for (let i = 0; i < 12; i++) await frame(false);
        return new Uint8Array(await graphics.readRenderTarget(output, 0, 0, Size, Size));
      };
      for (const background of [0xffffff, 0x606060]) {
      for (const mode of ['off', 'on', 'temporal'] as const) {
        for (const aa of AA) {
          canvas.setProps(p => ({
            multiSample: { ...p.multiSample, mode, sampleLevel: 2 },
            postprocessing: { ...p.postprocessing, antialiasing: aa },
            renderer: { ...p.renderer, dimStrength: 0, backgroundColor: Color(background) },
          }));
          const base = await capture();
          canvas.setProps(p => ({ renderer: { ...p.renderer, dimStrength: 1 } }));
          const dim = await capture();
          const repeat = await capture();
          const metrics = measure(base, dim, repeat);
          const marking = context.passes.draw.marking as unknown as { sampleCount: number };
          const samples = marking.sampleCount;
          if (metrics.core < 30 || metrics.blueControl < 30 || metrics.coreOver2 / metrics.core > 0.1 || metrics.nonOpaque !== 0) {
            errors.push('fixture invalid: ' + mode + '/' + aa.name + ' ' + JSON.stringify(metrics));
          }
          if (samples !== (mode === 'off' ? 1 : 4)) errors.push('unexpected sample count: ' + mode + '/' + aa.name + ' ' + samples);
          // Independent oracle: render the same geometry in white, without dimming.
          // Keep the blue selected object and camera; use normal AA and accumulation.
          canvas.setProps(p => ({ renderer: { ...p.renderer, dimStrength: 0 } }));
          canvas.remove(red);
          canvas.add(white);
          canvas.commit(true);
          const oracle = await capture();
          const oracleRepeat = await capture();
          const comparison = compareOracle(base, dim, oracle, oracleRepeat);
          if (comparison.oracleNonOpaque || comparison.repeatMax > 2) errors.push('unstable oracle: ' + JSON.stringify(comparison));
          if (mode === 'off' && aa.name === 'off' && Object.values(comparison).some(v => typeof v === 'object' && v.over2 > 0)) errors.push('unfiltered control disagrees with oracle: ' + JSON.stringify(comparison));
          // Existing material-colour path, with its own matching oracle: the blue
          // object is still selected, but no marking overlay is drawn on either image.
          canvas.setProps(p => ({ marking: { ...p.marking, enabled: false } }));
          const materialOracle = await capture();
          const materialOracleRepeat = await capture();
          canvas.remove(white);
          canvas.add(red);
          canvas.commit(true);
          canvas.setProps(p => ({ renderer: { ...p.renderer, dimStrength: 1 } }));
          const material = await capture();
          const materialRepeat = await capture();
          const materialComparison = compareOracle(base, material, materialOracle, materialOracleRepeat);
          const materialMetrics = measure(base, material, materialRepeat);
          if (materialComparison.oracleNonOpaque || materialComparison.repeatMax > 2 || materialMetrics.repeatMax > 2 || materialMetrics.nonOpaque || materialMetrics.blueControl < 30) {
            errors.push('material path fixture invalid: ' + JSON.stringify({ materialComparison, materialMetrics }));
          }
          // This is a diagnostic: deviations from the independent oracle are
          // reported, not silently waived or converted into a regression gate.
          console.log('MARK1952BROWSER ' + JSON.stringify({ backend: profile.id, background, mode, aa: aa.name, samples, metrics, comparison, materialComparison, materialMetrics, renderer: instance.report.renderer, vendor: instance.report.vendor }));
          canvas.setProps(p => ({ marking: { ...p.marking, enabled: true }, renderer: { ...p.renderer, dimStrength: 0 } }));
        }
      }
      }
      errors.push(...instance.takeErrors());
      return errors;
    } finally {
      canvas.setOutput('drawing-buffer');
      output.destroy();
      instance.dispose();
    }
  },
}];
