/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 * Fork-only CCDC fixture comparison.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CIF } from '@molstar/io/reader/cif';
import { trajectoryFromCifCore } from '../cif-core.js';
import { ModelSymmetry } from '../property/symmetry.js';

describe('CCDC 867861 comparison', () => {
  it('preserves the published fixture cell, symmetry and atom positions', async () => {
    const file = process.env.MOL_REAL_REFERENCE;
    if (!file) throw new Error('Missing MOL_REAL_REFERENCE');
    const reference = JSON.parse(readFileSync(file, 'utf8')) as {
      size: number[];
      volume: number;
      number: number;
      operators: number;
      atoms: Record<string, number[]>;
    };
    const cif = readFileSync('data/examples/867861-core.cif', 'utf8');
    const parsed = await CIF.parseText(cif).run();
    if (parsed.isError) throw new Error(parsed.message);
    const trajectory = await trajectoryFromCifCore(parsed.result.blocks[0]).run();
    expect(trajectory.frameCount).toBe(1);
    const model = trajectory.representative;
    const sg = ModelSymmetry.Provider.get(model)?.spacegroup;
    if (!sg) throw new Error('Missing symmetry');
    expect(Array.from(sg.cell.size)).toEqual(reference.size);
    expect(sg.num).toBe(reference.number);
    expect(sg.cell.volume).toBeCloseTo(reference.volume, 6);
    expect(sg.operators).toHaveLength(reference.operators);
    const { x, y, z } = model.atomicConformation;
    const labels = model.atomicHierarchy.atoms.label_atom_id;
    expect(x.length).toBe(Object.keys(reference.atoms).length);
    const seen = new Set<string>();
    for (let i = 0; i < x.length; i++) {
      const label = labels.value(i);
      expect(seen.has(label)).toBe(false);
      seen.add(label);
      const target = reference.atoms[label];
      if (!target) throw new Error('Unexpected atom label');
      expect(x[i]).toBeCloseTo(target[0], 5);
      expect(y[i]).toBeCloseTo(target[1], 5);
      expect(z[i]).toBeCloseTo(target[2], 5);
    }
    console.log(`Matched ${seen.size} unique atom labels and ${3 * seen.size} Cartesian components`);
  });
});
