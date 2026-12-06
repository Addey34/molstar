/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * Fixture adapted from webgpu-marking-dim.test.ts (Alexander Rose).
 * Fork-only diagnostic; AI-assisted under Addey34's direction.
 */
import { describe, expect, it, vi } from 'vitest';
import { now } from '@molstar/core/util/now';
import { MarkerAction } from '@molstar/core/util/marker-action';
import { ReleaseDelayMs } from '@molstar/graphics/canvas3d/passes/pass-targets';
import type { HeadlessPluginContext } from '@molstar/plugin-headless/context';
import { DefaultPluginSpec } from '@molstar/plugin/default-spec';
import { createWebGPUPlugin } from './webgpu-plugin.js';
import { WebGPU } from './webgpu-module.js';

/** two chains of a grid of atoms, side by side: an object each, chain A on the left */
const TwoChainsPdb = `${Array.from({ length: 48 }, (_, i) => {
  const f = (v: number) => v.toFixed(3).padStart(8);
  const serial = String(i + 1).padStart(5);
  const chain = i < 24 ? 'A' : 'B';
  const residue = String((i % 24) + 1).padStart(4);
  const [x, y, z] = [(i % 4) * 2.5 + (i < 24 ? 0 : 12), (Math.floor(i / 4) % 6) * 2.5, 0];
  return `ATOM  ${serial}  CA  ALA ${chain}${residue}    ${f(x)}${f(y)}${f(z)}  1.00  0.00           C`;
}).join('\n')}\nEND\n`;

const Size = 64;

/**
 * `pdb`'s atoms of each chain as a structure of its own, with a representation each: an object per chain (a
 * representation's units merge into one)
 */
async function addPerChain(
  plugin: HeadlessPluginContext,
  pdb: string,
  representation: { type: string; typeParams?: { [k: string]: unknown } },
) {
  const lines = pdb.split('\n').filter((l) => l.startsWith('ATOM'));
  for (const chain of [...new Set(lines.map((l) => l[21]))]) {
    const text = `${lines.filter((l) => l[21] === chain).join('\n')}\nEND\n`;
    const data = await plugin.builders.data.rawData({ data: text, label: `chain ${chain}` });
    const trajectory = await plugin.builders.structure.parseTrajectory(data, 'pdb');
    const model = await plugin.builders.structure.createModel(trajectory);
    const structure = await plugin.builders.structure.createStructure(model);
    await plugin.builders.structure.representation.addRepresentation(structure, representation as never);
  }
}


async function configure(plugin: HeadlessPluginContext) {
  await plugin.init();
  await addPerChain(plugin, TwoChainsPdb, { type: 'spacefill' });
  const canvas = plugin.canvas3d!;
  canvas.requestCameraReset({ durationMs: 0 });
  canvas.setProps({
    multiSample: { ...canvas.props.multiSample, mode: 'on', sampleLevel: 2 },
    marking: { ...canvas.props.marking, enabled: true },
    renderer: { ...canvas.props.renderer, colorMarker: true, dimStrength: 0.8, dimColor: 0xffffff },
  });
  const image = plugin.renderer.imagePass;
  image.setProps({
    multiSample: { ...canvas.props.multiSample },
    marking: { ...canvas.props.marking },
    renderer: { ...canvas.props.renderer },
  });
  canvas.commit(true);
  for (let i = 0; i < 3; i++) {
    await canvas.graphics.resources.pending.whenReady();
    canvas.requestDraw();
    canvas.tick(now(), { isSynchronous: true });
    await canvas.graphics.waitForGpuCommandsComplete();
  }
  const objects = canvas.getRenderObjects().filter((o) => o.state.visible);
  expect(objects.length).toBe(2);
  canvas.mark(canvas.getLoci({ objectId: objects[0].id, instanceId: 0, groupId: 0 }), MarkerAction.Select);
  for (let i = 0; i < 3; i++) {
    canvas.requestDraw();
    canvas.tick(now(), { isSynchronous: true });
    await canvas.graphics.resources.pending.whenReady();
    await canvas.graphics.waitForGpuCommandsComplete();
  }
  return image;
}

function delta(a: Uint8Array, b: Uint8Array) {
  expect(a.length).toBe(b.length);
  let max = 0, count = 0, sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    max = Math.max(max, d);
    count += Number(d > 2);
    sum += d;
  }
  return { max, countAbove2: count, mean: sum / a.length };
}

async function capture(plugin: HeadlessPluginContext, width: number, height: number) {
  const img = await plugin.getImageRaw({ width, height });
  expect(img.width).toBe(width);
  expect(img.height).toBe(height);
  const bytes = new Uint8Array(img.data);
  expect(bytes.length).toBe(width * height * 4);
  // A uniform blank frame would invalidate any comparison after release.
  let lo = 255, hi = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    lo = Math.min(lo, bytes[i]);
    hi = Math.max(hi, bytes[i]);
  }
  expect(hi - lo).toBeGreaterThan(10);
  return bytes;
}

describe.skipIf(!WebGPU.module)('lab 029 marking resource lifecycle', () => {
  it('releases and reallocates multisampled marking exports across size changes', { timeout: 180_000 }, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const plugin = await createWebGPUPlugin(DefaultPluginSpec(), { width: Size, height: Size }, { own: true });
    try {
      const image = await configure(plugin);
      const graphics = plugin.canvas3d!.graphics;
      const sizes = [[64, 64], [96, 80], [64, 64]] as const;
      const reference = new Map<string, Uint8Array>();
      const allocated = new Map<string, number>();
      for (let cycle = 0; cycle < 3; cycle++) {
        for (const [width, height] of sizes) {
          const key = width + 'x' + height;
          const bytes = await capture(plugin, width, height);
          const live = image.getByteCount();
          expect(live).toBeGreaterThan(0);
          const first = reference.get(key);
          const previousBytes = allocated.get(key);
          if (!first) reference.set(key, bytes);
          if (previousBytes === undefined) allocated.set(key, live);
          // Keep the image difference diagnostic, not a claim of exact visual equivalence.
          const difference = first ? delta(first, bytes) : null;
          await vi.advanceTimersByTimeAsync(ReleaseDelayMs + 200);
          expect(image.getByteCount()).toBe(0);
          console.log('LAB lifecycle029', JSON.stringify({
            cycle, key, live, released: image.getByteCount(),
            previousBytes, difference, textures: graphics.stats.resourceCounts.texture,
          }));
          expect(graphics.takeErrors()).toEqual([]);
        }
      }
    } finally {
      plugin.dispose();
      vi.useRealTimers();
    }
  });

  it('renders again after context restoration and delayed release', { timeout: 180_000 }, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const plugin = await createWebGPUPlugin(DefaultPluginSpec(), { width: Size, height: Size }, { own: true });
    try {
      const image = await configure(plugin);
      const context = plugin.renderer.canvas3dContext!;
      const old = plugin.canvas3d!.graphics;
      const before = await capture(plugin, 64, 64);
      expect(image.getByteCount()).toBeGreaterThan(0);
      // Restore while the first export's delayed release is pending.
      const lost = new Promise<void>((resolve) => context.contextLost!.subscribe(() => resolve()));
      expect(context.release!()).toBe(true);
      await lost;
      expect(await context.restore!()).toBe(true);
      const graphics = plugin.canvas3d!.graphics;
      expect(graphics).not.toBe(old);
      const restored = await capture(plugin, 64, 64);
      const live = image.getByteCount();
      expect(live).toBeGreaterThan(0);
      // A new export must still work after timers from the previous context.
      // Both timers may legitimately release their own storage, so do not assert
      // that the new target survives beyond its own deadline.
      await vi.advanceTimersByTimeAsync(ReleaseDelayMs + 200);
      expect(image.getByteCount()).toBe(0);
      const again = await capture(plugin, 64, 64);
      expect(image.getByteCount()).toBeGreaterThan(0);
      console.log('LAB lifecycle029 restore', JSON.stringify({
        live, afterRestore: delta(before, restored), afterRelease: delta(restored, again),
        textures: graphics.stats.resourceCounts.texture,
      }));
      expect(graphics.takeErrors()).toEqual([]);
    } finally {
      plugin.dispose();
      vi.useRealTimers();
    }
  });
});
