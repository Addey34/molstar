/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * Fork-only comparison against generated Gemmi references.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CIF } from '@molstar/io/reader/cif';
import { Vec3 } from '@molstar/core/math/linear-algebra';
import { trajectoryFromCifCore } from '../cif-core.js';
import { ModelSymmetry } from '../property/symmetry.js';

interface OracleCase {
  id: string;
  cif: string;
  size: number[];
  volume: number;
  number: number;
  xyz: number[][];
  operators: number[][];
}

const path = process.env.MOL_ORACLE_FILE;
if (!path) throw new Error('Missing MOL_ORACLE_FILE');
const oracle = JSON.parse(readFileSync(path, 'utf8')) as { gemmi: string; point: number[]; cases: OracleCase[] };
if (oracle.gemmi !== '0.7.5' || oracle.cases.length !== 14) throw new Error('Unexpected oracle corpus');

describe('CIF Core independent Gemmi comparison', () => {
  it.each(oracle.cases)('$id', async (reference) => {
    const parsed = await CIF.parseText(reference.cif).run();
    if (parsed.isError) throw new Error(parsed.message);
    const trajectory = await trajectoryFromCifCore(parsed.result.blocks[0]).run();
    expect(trajectory.frameCount).toBe(1);
    const model = trajectory.representative;
    const sg = ModelSymmetry.Provider.get(model)?.spacegroup;
    if (!sg) throw new Error('Missing symmetry');
    expect.soft(Array.from(sg.cell.size)).toEqual(reference.size);
    expect.soft(sg.num).toBe(reference.number);
    expect.soft(sg.cell.volume).toBeCloseTo(reference.volume, 7);
    const { x, y, z } = model.atomicConformation;
    expect(x.length).toBe(reference.xyz.length);
    for (let i = 0; i < reference.xyz.length; i++) {
      expect.soft(x[i]).toBeCloseTo(reference.xyz[i][0], 5);
      expect.soft(y[i]).toBeCloseTo(reference.xyz[i][1], 5);
      expect.soft(z[i]).toBeCloseTo(reference.xyz[i][2], 5);
    }
    const point = Vec3.create(oracle.point[0], oracle.point[1], oracle.point[2]);
    const actual = sg.operators.map((op) => Array.from(Vec3.transformMat4(Vec3(), point, op)));
    expect.soft(actual.length).toBe(reference.operators.length);
    for (const expected of reference.operators) {
      expect.soft(actual.some((v) => v.every((n, k) => Math.abs(n - expected[k] - Math.round(n - expected[k])) < 1e-8))).toBe(true);
    }
  });
});
