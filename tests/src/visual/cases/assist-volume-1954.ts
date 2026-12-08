/**
 * Independent lab check of the existing direct-volume marking support, issue #1954.
 * No graphics source changes or relaxed visual comparison thresholds.
 */
import { Vec3 } from '@molstar/core/math/linear-algebra';
import { Color } from '@molstar/core/util/color';
import { Interval } from '@molstar/core/data/int/interval';
import { MarkerAction } from '@molstar/core/util/marker-action';
import { now } from '@molstar/core/util/now';
import { Volume } from '@molstar/model/model/volume';
import { DirectVolumeRepresentationProvider } from '@molstar/graphics/repr/volume/direct-volume';
import { getTestCanvasProps } from '../framework/harness.js';
import type { VisualTestCase } from '../framework/test-case.js';
import { blobVolume, volumeRepr } from '../scenes/volume.js';

const Size = 128;
function compare(a: Uint8Array, b: Uint8Array) {
  let changed = 0, over2 = 0, max = 0;
  for (let i = 0; i < a.length; i += 4) {
    let d = 0;
    for (let c = 0; c < 4; ++c) d = Math.max(d, Math.abs(a[i+c] - b[i+c]));
    changed += Number(d > 0);
    over2 += Number(d > 2);
    max = Math.max(max, d);
  }
  return { changed, over2, max };
}

export const AssistVolume1954Cases: VisualTestCase[] = [{
  id: 'lab/assist-volume-1954/lifecycle',
  size: { width: Size, height: Size },
  scene: async () => [],
  check: async (_graphics, profile) => {
    const errors: string[] = [];
    for (const prewarm of [false, true]) {
    for (const surfaceOpacity of [0.3, 0.1]) {
      for (const volumeResolutionScale of [0.5, 1]) {
        const instance = await profile.create({ width: Size, height: Size });
        if (!instance) return ['diagnostic backend unavailable'];
        const { canvas3d: canvas, context } = instance;
        const { graphics } = context;
        const output = graphics.createRenderTarget(Size, Size, 'none', 'uint8', 'nearest');
        try {
          if (!graphics.capabilities.fragDepth) return ['diagnostic requires fragment depth support'];
          const props = getTestCanvasProps({
            id: 'lab/assist-volume-1954/fixture',
            scene: async () => [],
            canvasProps: {
              renderer: { colorMarker: true, dimStrength: 0, backgroundColor: Color(0xffffff) },
              marking: { enabled: true },
            },
          });
          canvas.setProps({ ...props, volumeResolutionScale });
          canvas.setOutput(output);
          const n = 32;
          const volume = blobVolume(n);
          const repr = await volumeRepr(graphics, DirectVolumeRepresentationProvider, volume, { surfaceOpacity });
          canvas.add(repr);
          canvas.commit(true);
          canvas.camera.setState({
            position: Vec3.create(16, 16, 85), target: Vec3.create(16, 16, 16),
            up: Vec3.unitY, radius: 28, radiusMax: 28,
          }, 0);
          const lower = { repr, loci: Volume.Cell.Loci(volume, [{
            indices: Interval.ofBounds(0, n*n*n/2) as Interval<Volume.CellIndex>,
            instances: Interval.ofSingleton(0 as Volume.InstanceIndex),
          }]) };
          const whole = { repr, loci: repr.getAllLoci()[0] };
          let time = now();
          const frames: { kind: string; id: number }[] = [];
          const sub = canvas.frameDrawn.subscribe(f => frames.push({ kind: f.kind, id: f.frameId }));
          const settle = async (force = false) => {
            for (let i = 0; i < 12; ++i) {
              await graphics.resources.pending.whenReady();
              if (force && i < 2) canvas.requestDraw();
              canvas.tick((time += 1000) as now.Timestamp, { isSynchronous: true });
            }
            return new Uint8Array(await graphics.readRenderTarget(output, 0, 0, Size, Size));
          };
          try {
            const pending = graphics.resources.pending;
            const beforePrepare = pending.trackedCount;
            if (prewarm) await canvas.prepare({ interaction: true });
            const afterPrepare = pending.trackedCount;
            const base = await settle(true);
            const baseRepeat = await settle(true);
            const background = new Uint8Array(base.length).fill(255);
            const visibility = compare(base, background);
            const baselineRepeat = compare(base, baseRepeat);
            const mark = async (loci: typeof lower | typeof whole, action: MarkerAction) => {
              frames.length = 0;
              const before = pending.trackedCount;
              let settled = 0;
              const subscription = pending.settled.subscribe(() => settled++);
              try {
                canvas.mark(loci, action);
                const img = await settle();
                return { img, frames: frames.slice(), pending: { tracked: pending.trackedCount - before, settled, ready: pending.isReady() } };
              } finally {
                subscription.unsubscribe();
              }
            };
            const selected = await mark(lower, MarkerAction.Select);
            const cleared = await mark(lower, MarkerAction.Deselect);
            const highlighted = await mark(whole, MarkerAction.Highlight);
            const restored = await mark(whole, MarkerAction.RemoveHighlight);
            const reselected = await mark(lower, MarkerAction.Select);
            const final = await mark(lower, MarkerAction.Clear);
            const metrics = {
              visibility, baselineRepeat,
              selected: compare(base, selected.img),
              cleared: compare(base, cleared.img),
              highlighted: compare(base, highlighted.img),
              restored: compare(base, restored.img),
              selectedVsHighlighted: compare(selected.img, highlighted.img),
              reselected: compare(selected.img, reselected.img),
              final: compare(base, final.img),
            };
            if (visibility.over2 < 100 || metrics.selected.over2 < 20 || metrics.highlighted.over2 < 20 ||
                metrics.selectedVsHighlighted.over2 < 20 || baselineRepeat.over2 !== 0 ||
                metrics.cleared.over2 !== 0 || metrics.restored.over2 !== 0 ||
                metrics.reselected.over2 !== 0 || metrics.final.over2 !== 0) {
              errors.push('volume marking lifecycle mismatch: ' + JSON.stringify(metrics));
            }
            const events = { selected: selected.frames, cleared: cleared.frames, highlighted: highlighted.frames, restored: restored.frames, reselected: reselected.frames, final: final.frames };
            const work = { selected: selected.pending, cleared: cleared.pending, highlighted: highlighted.pending, restored: restored.pending, reselected: reselected.pending, final: final.pending };
            console.log('VOLUME1954 ' + JSON.stringify({ backend: profile.id, prewarm, preparation: afterPrepare - beforePrepare, surfaceOpacity, volumeResolutionScale, metrics, events, work, renderer: instance.report.renderer, vendor: instance.report.vendor }));
            errors.push(...instance.takeErrors());
          } finally {
            sub.unsubscribe();
          }
        } finally {
          canvas.setOutput('drawing-buffer');
          output.destroy();
          instance.dispose();
        }
      }
    }
    }
    return errors;
  },
}];
