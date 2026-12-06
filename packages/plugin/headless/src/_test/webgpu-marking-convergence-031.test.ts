/**
 * Fork-only convergence diagnostic. Fixture adapted from official webgpu-marking-dim test.
 * Copyright (c) 2026 mol* contributors, licensed under MIT.
 */
import { describe, expect, it, vi } from 'vitest';
import { now } from '@molstar/core/util/now';
import { MarkerAction } from '@molstar/core/util/marker-action';
import type { WebGPUContext } from '@molstar/graphics/gl/contexts/webgpu';
import { DefaultPluginSpec } from '@molstar/plugin/default-spec';
import { createWebGPUPlugin } from './webgpu-plugin.js';
import { WebGPU } from './webgpu-module.js';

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


type Snapshot = Record<string, unknown>;
const hook = globalThis as typeof globalThis & { __molstarLab031?: (s: Snapshot) => void };

describe.skipIf(!WebGPU.module)('lab 031-R1 convergence reasons', () => {
  for (const size of [128, 256]) {
    for (const mode of ['off', 'on'] as const) {
      it('traces ' + size + ' ' + mode, { timeout: 180_000 }, async () => {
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
          const pending = graphics.resources.pending;
          let last: Snapshot | undefined;
          hook.__molstarLab031 = (s) => { last = s; };
          const snapshot = () => {
            last = undefined;
            const wants = canvas.wantsFrames;
            if (!last) throw new Error('Instrumentation absent');
            return { wants, ...last as Snapshot, accumulation: canvas.accumulation ?? null,
              trackedCount: pending.trackedCount, ready: pending.isReady() };
          };
          const log = (type: string, value: unknown) =>
            console.log('LAB convergence031 ' + type, JSON.stringify({ size, mode, value }));
          const settle = async (label: string) => {
            const start = performance.now();
            let previous = pending.trackedCount;
            events.length = 0;
            log('start', { label, snapshot: snapshot() });
            let done = false;
            for (let tick = 1; tick <= 128; tick++) {
              const before = snapshot();
              const firstEvent = events.length;
              canvas.tick(now(), { isSynchronous: true });
              graphics.flush();
              const afterTick = snapshot();
              await graphics.waitForGpuCommandsComplete();
              await pending.whenReady();
              const afterWait = snapshot();
              const labels = pending.trackedSince(previous);
              previous = pending.trackedCount;
              log('tick', { label, tick, elapsedMs: performance.now() - start,
                before, afterTick, afterWait, labels, events: events.slice(firstEvent) });
              if (!afterWait.wants && !afterWait.accumulation) { done = true; break; }
              if (performance.now() - start > 10000) break;
              // Reproduce original fast ticks, then explicitly allow real timer/host callbacks.
              if (tick >= 64) await new Promise<void>((resolve) => setTimeout(resolve, 16));
            }
            log('end', { label, done, snapshot: snapshot(), events: events.length, elapsedMs: performance.now() - start });
            expect(graphics.takeErrors()).toEqual([]);
            return done;
          };
          const read = async (label: string) => {
            const before = snapshot();
            const image = await graphics.readDrawingBuffer();
            const after = snapshot();
            log('read', { label, before, after, width: image.width, height: image.height });
            expect(image.width).toBe(size);
            expect(image.height).toBe(size);
            return new Uint8ClampedArray(image.data);
          };
          try {
            canvas.requestDraw();
            expect(await settle('initial')).toBe(true);
            const objects = canvas.getRenderObjects().filter((o) => o.state.visible);
            expect(objects.length).toBe(2);
            const loci = canvas.getLoci({ objectId: objects[0].id, instanceId: 0, groupId: 0 });
            canvas.mark(loci, MarkerAction.Deselect);
            canvas.requestDraw();
            expect(await settle('neutral-reset')).toBe(true);
            const neutral = await read('neutral');
            canvas.mark(loci, MarkerAction.Select);
            expect(await settle('natural-select')).toBe(true);
            const selected = await read('selected');
            let changed = 0;
            for (let i = 0; i < neutral.length; i += 4) {
              if (neutral[i] !== selected[i] || neutral[i+1] !== selected[i+1] ||
                  neutral[i+2] !== selected[i+2] || neutral[i+3] !== selected[i+3]) changed++;
            }
            log('selection', { changed });
            expect(changed).toBeGreaterThan(0);
            canvas.mark(loci, MarkerAction.Deselect);
            canvas.requestDraw();
            expect(await settle('forced-reset')).toBe(true);
            await read('reset');
            canvas.mark(loci, MarkerAction.Select);
            canvas.requestDraw();
            expect(await settle('forced-select')).toBe(true);
            await read('forced-selected');
          } finally {
            delete hook.__molstarLab031;
            sub.unsubscribe();
          }
        } finally {
          plugin.dispose();
        }
      });
    }
  }
});
