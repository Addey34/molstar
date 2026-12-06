/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 * Fixture pattern adapted from webgpu-marking-dim.test.ts (Alexander Rose).
 * Fork-only experiment; AI-assisted under Addey34's direction.
 */
import { describe, expect, it, vi } from 'vitest';
import { now } from '@molstar/core/util/now';
import { MarkerAction } from '@molstar/core/util/marker-action';
import type { WebGPUContext } from '@molstar/graphics/gl/contexts/webgpu';
import { DefaultPluginSpec } from '@molstar/plugin/default-spec';
import { createWebGPUPlugin } from './webgpu-plugin.js';
import { WebGPU } from './webgpu-module.js';

type Path = 'A' | 'B';
type Sample = { path: Path; cpuMs: number; settledMs: number; ticks: number; kinds: string[]; frameIds: number[] };
const Blocks = 6;
const Warmup: Path[] = ['A', 'B', 'B', 'A'];

function median(values: number[]) {
  const a = [...values].sort((x, y) => x - y);
  if (!a.length) throw new Error('Empty timing sample');
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2;
}

function stats(values: number[]) {
  const m = median(values);
  return { n: values.length, median: m, min: Math.min(...values), max: Math.max(...values),
    mad: median(values.map((v) => Math.abs(v - m))) };
}

function difference(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  expect(a.length).toBe(b.length);
  let max = 0, changed = 0, gt2 = 0, sum = 0;
  for (let i = 0; i < a.length; i += 4) {
    let d = 0;
    for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a[i + c] - b[i + c]));
    max = Math.max(max, d);
    changed += Number(d > 0);
    gt2 += Number(d > 2);
    sum += d;
  }
  return { max, changed, gt2, meanMaxChannel: sum / (a.length / 4) };
}

function chainPdb(chain: string, offset: number) {
  // 128 atoms per chain, 2 separated three-dimensional grids, no network or data downloads.
  const f = (v: number) => v.toFixed(3).padStart(8);
  return Array.from({ length: 128 }, (_, i) => {
    const serial = String(i + 1).padStart(5);
    const residue = String(i + 1).padStart(4);
    const x = (i % 8) * 2.5 + offset, y = (Math.floor(i / 8) % 8) * 2.5, z = Math.floor(i / 64) * 2.5;
    return 'ATOM  ' + serial + '  CA  ALA ' + chain + residue + '    ' + f(x) + f(y) + f(z) + '  1.00  0.00           C';
  }).join('\n') + '\nEND\n';
}

describe.skipIf(!WebGPU.module)('lab 030 paired marking benchmark', () => {
  for (const size of [128, 256]) {
    for (const mode of ['off', 'on'] as const) {
      it('benchmarks marking vs forced redraw at ' + size + ' multisample ' + mode, { timeout: 180_000 }, async () => {
        if (typeof ImageData === 'undefined') {
          vi.stubGlobal('ImageData', class {
            constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {}
          });
        }
        const plugin = await createWebGPUPlugin(DefaultPluginSpec(), { width: size, height: size }, { own: true });
        try {
          await plugin.init();
          for (const [chain, offset] of [['A', 0], ['B', 24]] as const) {
            const data = await plugin.builders.data.rawData({ data: chainPdb(chain, offset), label: chain });
            const traj = await plugin.builders.structure.parseTrajectory(data, 'pdb');
            const model = await plugin.builders.structure.createModel(traj);
            const structure = await plugin.builders.structure.createStructure(model);
            await plugin.builders.structure.representation.addRepresentation(structure, { type: 'spacefill' });
          }
          const canvas = plugin.canvas3d!;
          canvas.pause();
          const graphics = canvas.graphics as WebGPUContext;
          canvas.requestCameraReset({ durationMs: 0 });
          canvas.setProps({
            multiSample: { ...canvas.props.multiSample, mode, sampleLevel: 2 },
            marking: { ...canvas.props.marking, enabled: true },
            renderer: { ...canvas.props.renderer, colorMarker: true, selectStrength: 0.6, dimStrength: 0.8, dimColor: 0xffffff },
          });
          canvas.commit(true);
          const events: { kind: string; frameId: number }[] = [];
          const sub = canvas.frameDrawn.subscribe((f) => events.push({ kind: f.kind, frameId: f.frameId }));
          const settle = async () => {
            let cpuMs = 0;
            for (let i = 1; i <= 64; i++) {
              const start = performance.now();
              canvas.tick(now(), { isSynchronous: true });
              graphics.flush();
              cpuMs += performance.now() - start;
              await graphics.waitForGpuCommandsComplete();
              await graphics.resources.pending.whenReady();
              if (!canvas.wantsFrames && !canvas.accumulation) return { cpuMs, ticks: i };
            }
            throw new Error('Canvas did not converge within 64 ticks');
          };
          const read = async () => {
            const img = await graphics.readDrawingBuffer();
            expect(img.width).toBe(size);
            expect(img.height).toBe(size);
            expect(img.data.length).toBe(size * size * 4);
            return new Uint8ClampedArray(img.data);
          };
          try {
            canvas.requestDraw();
            await settle();
            const objects = canvas.getRenderObjects().filter((o) => o.state.visible);
            expect(objects.length).toBe(2);
            const loci = canvas.getLoci({ objectId: objects[0].id, instanceId: 0, groupId: 0 });
            const reset = async () => {
              canvas.mark(loci, MarkerAction.Deselect);
              canvas.requestDraw();
              await settle();
              await graphics.resources.pending.whenReady();
              await graphics.waitForGpuCommandsComplete();
              events.length = 0;
            };
            await reset();
            const neutral = await read();
            let lo = 255, hi = 0;
            for (let i = 0; i < neutral.length; i += 4) {
              lo = Math.min(lo, neutral[i]); hi = Math.max(hi, neutral[i]);
            }
            expect(hi - lo).toBeGreaterThan(10);

            const trial = async (path: Path, block: number, position: number) => {
              await reset();
              const before = await read();
              const resetDelta = difference(neutral, before);
              // Readback and all state reset work are outside the timed interval.
              events.length = 0;
              const start = performance.now();
              canvas.mark(loci, MarkerAction.Select);
              if (path === 'B') canvas.requestDraw();
              const actionMs = performance.now() - start;
              const result = await settle();
              const settledMs = performance.now() - start;
              const frameEvents = events.slice();
              const image = await read();
              const change = difference(before, image);
              const row: Sample = { path, cpuMs: actionMs + result.cpuMs, settledMs, ticks: result.ticks,
                kinds: frameEvents.map((e) => e.kind), frameIds: frameEvents.map((e) => e.frameId) };
              console.log('LAB performance030 trial', JSON.stringify({ size, mode, block, position, ...row, resetDelta, change }));
              expect(resetDelta.changed).toBe(0);
              expect(change.changed).toBeGreaterThan(0);
              expect(row.kinds.length).toBeGreaterThan(0);
              if (path === 'B') expect(row.kinds).toContain('scene');
              expect(Number.isFinite(settledMs) && settledMs > 0).toBe(true);
              expect(graphics.takeErrors()).toEqual([]);
              return { row, image };
            };
            for (const [position, path] of Warmup.entries()) await trial(path, -1, position);
            const all: Sample[] = [];
            const ratios: number[] = [];
            let mismatched = 0, sceneFallback = 0;
            for (let block = 0; block < Blocks; block++) {
              const order: Path[] = block % 2 === 0 ? ['A', 'B', 'B', 'A'] : ['B', 'A', 'A', 'B'];
              const rows = [];
              for (const [position, path] of order.entries()) rows.push(await trial(path, block, position));
              const ref = rows.find((r) => r.row.path === 'B')!.image;
              const deltas = rows.map((r) => difference(ref, r.image));
              const baselineStable = rows.every((r, i) => r.row.path !== 'B' || deltas[i].changed === 0);
              const aExact = rows.every((r, i) => r.row.path !== 'A' || deltas[i].changed === 0);
              mismatched += Number(!aExact || !baselineStable);
              sceneFallback += rows.filter((r) => r.row.path === 'A' && r.row.kinds.includes('scene')).length;
              const a = median(rows.filter((r) => r.row.path === 'A').map((r) => r.row.settledMs));
              const b = median(rows.filter((r) => r.row.path === 'B').map((r) => r.row.settledMs));
              const ratio = b / a;
              if (aExact && baselineStable) ratios.push(ratio);
              console.log('LAB performance030 block', JSON.stringify({ size, mode, block, order, baselineStable, aExact, deltas, ratio }));
              all.push(...rows.map((r) => r.row));
            }
            const byPath = (path: Path) => {
              const rows = all.filter((r) => r.path === path);
              return { cpuMs: stats(rows.map((r) => r.cpuMs)), settledMs: stats(rows.map((r) => r.settledMs)) };
            };
            const fullyComparable = mismatched === 0;
            console.log('LAB performance030 summary', JSON.stringify({
              size, mode, A: byPath('A'), B: byPath('B'), blocks: Blocks, mismatched, sceneFallback,
              exactBlocks: ratios.length,
              comparableRatio: fullyComparable ? stats(ratios) : null,
              textures: graphics.stats.resourceCounts.texture,
            }));
            expect(all.length).toBe(Blocks * 4);
            // Pixel differences are diagnostics, not a correctness claim. No speedup is advertised on mismatches.
            expect(graphics.takeErrors()).toEqual([]);
          } finally {
            sub.unsubscribe();
          }
        } finally {
          plugin.dispose();
        }
      });
    }
  }
});
