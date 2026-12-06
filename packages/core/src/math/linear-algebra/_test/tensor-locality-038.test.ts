/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G.
 */
import { describe, expect, it } from 'vitest';
import { Tensor } from '../tensor.js';

// Fork-only API experiment, not an exported Tensor method.
// The callback's coordinate array is borrowed for this call only; no per-element allocation.
type Visit = (value: number, coords: readonly number[]) => void;
function walk(tensor: Tensor, order: readonly number[], direct: boolean, visit: Visit) {
  const { space, data } = tensor;
  const dims = space.dimensions;
  const coords = new Array<number>(space.rank).fill(0);
  const size = dims.reduce((a, b) => a * b, 1);
  // Only native, unchanged spaces can bypass the accessor. Preserve wrapped/periodic/floodfilled reads.
  const contiguous = direct && Tensor.strides(space) !== undefined;
  for (let offset = 0; offset < size; offset++) {
    visit(contiguous ? data[offset] : space.get(data, ...coords), coords);
    for (let a = order.length - 1; a >= 0; a--) {
      const axis = order[a];
      if (++coords[axis] < dims[axis]) break;
      coords[axis] = 0;
    }
  }
}
function candidate(tensor: Tensor, visit: Visit) {
  walk(tensor, tensor.space.axisOrderSlowToFast, true, visit);
}
function permutations(xs: number[]): number[][] {
  if (!xs.length) return [[]];
  return xs.flatMap((x, i) => permutations(xs.filter((_, j) => i !== j)).map(p => [x, ...p]));
}

describe('lab 038-A tensor iteration contract', () => {
  for (const dimensions of [[7], [3, 5], [2, 3, 5], [2, 3, 4, 5], [1, 3, 1], [2, 0, 3]]) {
    it('visits exactly the logical cells for ' + dimensions.join('x'), () => {
      for (const order of permutations(dimensions.map((_, i) => i))) {
        const space = Tensor.Space(dimensions.slice(), order, Float32Array);
        const data = space.create();
        for (let i = 0; i < data.length; i++) data[i] = i * 3 - 7;
        const t = Tensor.create(space, data);
        const seen: number[] = [];
        candidate(t, (value, coords) => {
          const offset = space.dataOffset(...coords);
          expect(coords.every((c, i) => c >= 0 && c < dimensions[i])).toBe(true);
          expect(value).toBe(space.get(data, ...coords));
          seen.push(offset);
        });
        expect(seen).toEqual(Array.from({ length: data.length }, (_, i) => i));
      }
    });
  }
  it('uses overridden getters for copied and modified spaces', () => {
    const make = () => Tensor.Space([3, 4, 5], [1, 2, 0], Float32Array);
    for (const copied of [false, true]) {
      const native = make();
      const original = native.get;
      const data = native.create();
      for (let i = 0; i < data.length; i++) data[i] = i;
      const space = copied ? { ...native } : native;
      let calls = 0;
      space.get = (d, ...c) => { calls++; return original(d, ...c) + 10 + c[0]; };
      expect(Tensor.strides(space)).toBeUndefined();
      const observed: number[] = [];
      candidate(Tensor.create(space, data), (v, c) => observed.push(v));
      const expected = Array.from({ length: data.length }, (_, i) => original(data, ...native.getCoords(i, [])) + 10 + native.getCoords(i, [])[0]);
      expect(observed).toEqual(expected);
      expect(calls).toBe(data.length);
    }
  });
  it('nested traversals use independent borrowed coordinates', () => {
    const space = Tensor.Space([2, 3, 4], [2, 1, 0]);
    const t = Tensor.create(space, space.create());
    let calls = 0;
    candidate(t, (_, coords) => {
      const snapshot = [...coords];
      candidate(t, () => { calls++; });
      expect(coords).toEqual(snapshot);
    });
    expect(calls).toBe(24 * 24);
  });
});

const names = ['canonical-inline', 'storage-inline', 'canonical-callback', 'storage-callback', 'candidate'] as const;
type Name = typeof names[number];
type Work = 'sum' | 'coordinate';
function execute(name: Name, work: Work, t: Tensor) {
  const { space, data } = t;
  const [nx, ny, nz] = space.dimensions;
  let result = 0;
  // Integer workloads keep sums order-independent and exact, so speed never excuses wrong results.
  const visit = work === 'sum'
    ? (v: number, _c: readonly number[]) => { result += v; }
    : (v: number, c: readonly number[]) => { result += v * (1 + ((c[0] + 3*c[1] + 5*c[2]) & 15)); };
  if (name === 'candidate') candidate(t, visit);
  else if (name === 'canonical-callback') walk(t, [0, 1, 2], false, visit);
  else if (name === 'storage-callback') walk(t, space.axisOrderSlowToFast, false, visit);
  else if (name === 'canonical-inline') {
    for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
      const v = space.get(data, x, y, z);
      result += work === 'sum' ? v : v * (1 + ((x + 3*y + 5*z) & 15));
    }
  } else {
    // Strong baseline: memory-order nested loop, no callback or spread.
    const [a, b, c] = space.axisOrderSlowToFast;
    const d = space.dimensions;
    const q = [0, 0, 0];
    for (q[a] = 0; q[a] < d[a]; q[a]++) for (q[b] = 0; q[b] < d[b]; q[b]++) for (q[c] = 0; q[c] < d[c]; q[c]++) {
      const v = space.get(data, q[0], q[1], q[2]);
      result += work === 'sum' ? v : v * (1 + ((q[0] + 3*q[1] + 5*q[2]) & 15));
    }
  }
  return result;
}
function median(xs: number[]) {
  const x = xs.slice().sort((a,b) => a-b);
  return (x[Math.floor((x.length-1)/2)] + x[Math.floor(x.length/2)])/2;
}
function stats(xs: number[]) {
  const m = median(xs);
  return { n: xs.length, median: m, min: Math.min(...xs), max: Math.max(...xs), mad: median(xs.map(x=>Math.abs(x-m))) };
}
describe('lab 038-A locality benchmark', { tags: ['heavy'] }, () => {
  // 6 memory orders, 2 sizes, 2 workloads. Fixed input and preallocated arrays.
  for (const dimensions of [[64, 48, 40], [192, 160, 128]]) {
    for (const order of permutations([0, 1, 2])) {
      it('bench ' + dimensions.join('x') + ' order ' + order.join(''), { timeout: 120_000 }, () => {
        const space = Tensor.Space(dimensions.slice(), order, Float32Array);
        const data = space.create();
        for (let i = 0; i < data.length; i++) data[i] = ((i * 17 + 13) & 255) - 128;
        const t = Tensor.create(space, data);
        for (const work of ['sum','coordinate'] as const) {
          const expected = execute('canonical-inline', work, t);
          const samples = Object.fromEntries(names.map(n => [n, [] as number[]])) as Record<Name, number[]>;
          const rounds: Record<Name, number>[] = [];
          // Ten rotations (each method occupies each slot twice; reverse second cycle).
          for (let warm = 0; warm < 2; warm++) for (const name of names) expect(execute(name, work, t)).toBe(expected);
          for (let round = 0; round < 10; round++) {
            const offset = round % names.length;
            const schedule = [...names.slice(offset), ...names.slice(0, offset)];
            if (round >= names.length) schedule.reverse();
            const row = {} as Record<Name, number>;
            for (const name of schedule) {
              const start = performance.now();
              const value = execute(name, work, t);
              const elapsed = performance.now() - start;
              expect(value).toBe(expected);
              expect(Number.isFinite(elapsed) && elapsed > 0).toBe(true);
              samples[name].push(elapsed);
              row[name] = elapsed;
            }
            rounds.push(row);
          }
          console.log('LAB tensor038a summary', JSON.stringify({
            dimensions, order, work, elements: data.length, bytes: data.length * Float32Array.BYTES_PER_ELEMENT,
            expected, timings: Object.fromEntries(names.map(n => [n, stats(samples[n])])),
            ratios: Object.fromEntries(names.filter(n=>n!=='candidate').map(n=>[n, stats(rounds.map(row=>row[n]/row.candidate))])),
            rounds,
          }));
        }
      });
    }
  }
});
