/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author David Sehnal <david.sehnal@gmail.com>
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

import { describe, expect, it } from 'vitest';
import { OrderedSet } from '@molstar/core/data/int/ordered-set';
import { RuntimeContext } from '@molstar/core/task';
import { fasterExp } from '../../approx.js';
import { getBoundary } from '../boundary.js';
import { GaussianDensityCPU } from '../gaussian-density/cpu.js';

describe('GaussianDensityCPU', () => {
  it('matches a full-grid reference including the cutoff and atom ids', async () => {
    const position = {
      indices: OrderedSet.ofSortedArray(Int32Array.of(0, 2, 3)),
      x: Float32Array.of(-1, 100, 0, 0),
      y: Float32Array.of(0, 100, 0, 0),
      z: Float32Array.of(0, 100, 0, 0),
      id: Int32Array.of(31, 17, 9),
    };
    const { box } = getBoundary(position);
    const radius = (i: number) => (i === 0 ? 1 : 0.75);
    const resolution = 0.5;
    const smoothness = 1.5;
    const result = await GaussianDensityCPU(RuntimeContext.Synchronous, position, box, radius, {
      resolution,
      radiusOffset: 0,
      smoothness,
    });
    const [nx, ny, nz] = result.field.space.dimensions;
    const [ox, oy, oz] = result.transform.slice(12, 15);
    const density = new Float32Array(nx * ny * nz);
    const strongest = new Float32Array(density.length);
    const ids = new Float32Array(density.length).fill(-1);
    let atCutoff = 0;
    for (let a = 0; a < 3; ++a) {
      const i = OrderedSet.getAt(position.indices, a);
      const r = Math.fround(radius(i));
      const inv = 1 / (r * r);
      const cutoff = 4 * r * r;
      for (let x = 0; x < nx; ++x) {
        const dx = Math.fround(ox + x * resolution) - position.x[i];
        for (let y = 0; y < ny; ++y) {
          const dy = Math.fround(oy + y * resolution) - position.y[i];
          for (let z = 0; z < nz; ++z) {
            const dz = Math.fround(oz + z * resolution) - position.z[i];
            const d = dx * dx + dy * dy + dz * dz;
            if (d > cutoff) continue;
            if (d === cutoff && dz === 0) ++atCutoff;
            const value = fasterExp(-smoothness * (d * inv));
            const offset = (x * ny + y) * nz + z;
            density[offset] += value;
            if (value > strongest[offset]) {
              strongest[offset] = value;
              ids[offset] = position.id[a];
            }
          }
        }
      }
    }
    expect(atCutoff).toBeGreaterThan(0);
    expect(result.field.data).toEqual(density);
    expect(result.idField.data).toEqual(ids);
  });

  it('yields within the pass for small radii (perf-audit-2 02/B2)', async () => {
    // 27,000 atoms of radius 0.3 at resolution 0.5: about 23.5k atoms of work per chunk (1e5 / r⁹ gave billions)
    const n = 30;
    const count = n * n * n;
    const x = new Float32Array(count),
      y = new Float32Array(count),
      z = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      x[i] = (i % n) * 2;
      y[i] = (Math.floor(i / n) % n) * 2;
      z[i] = Math.floor(i / (n * n)) * 2;
    }
    const position = { indices: OrderedSet.ofBounds(0, count), x, y, z };
    const { box } = getBoundary(position);

    let updates = 0;
    const ctx: RuntimeContext = {
      shouldUpdate: true,
      isSynchronous: false,
      update: async () => {
        updates++;
      },
    };
    await GaussianDensityCPU(ctx, position, box, () => 0.3, { resolution: 0.5, radiusOffset: 0, smoothness: 1.5 });
    expect(updates).toBe(2);
  });
});
