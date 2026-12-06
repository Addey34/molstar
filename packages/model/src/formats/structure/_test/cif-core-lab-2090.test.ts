/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * Fork-only exploratory test, not submitted upstream. Synthetic fixture.
 */

import { describe, expect, it } from 'vitest';
import { CIF } from '@molstar/io/reader/cif';
import { trajectoryFromCifCore } from '../cif-core.js';
import { ModelSymmetry } from '../property/symmetry.js';

const fixture = (group: string) => `data_lab2090
${group}
_cell_length_a 10
_cell_length_b 20
_cell_length_c 30
_cell_angle_alpha 90
_cell_angle_beta 90
_cell_angle_gamma 90
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
C1 C 0.2 0.3 0.4
C2 C 0.4 0.5 0.6
`;

describe('lab CIF Core spacegroup and cell preservation', () => {
  it.each([
    ['numeric ITA number', '_symmetry_Int_Tables_number 2'],
    ['spaced Hermann-Mauguin name', "_symmetry_space_group_name_H-M 'P -1'"],
    ['compact name seen in existing parser fixture', '_symmetry_space_group_name_H-M P-1'],
  ])('%s', async (_label, group) => {
    const parsed = await CIF.parseText(fixture(group)).run();
    if (parsed.isError) throw new Error(parsed.message);
    const trajectory = await trajectoryFromCifCore(parsed.result.blocks[0]).run();
    expect(trajectory.frameCount).toBe(1);
    const model = trajectory.representative;
    const symmetry = ModelSymmetry.Provider.get(model);
    expect(symmetry).toBeDefined();
    const sg = symmetry!.spacegroup;
    expect(Array.from(sg.cell.size)).toEqual([10, 20, 30]);
    expect(sg.num).toBe(2);
    expect(sg.operators).toHaveLength(2);
    const { x, y, z } = model.atomicConformation;
    expect(x[0]).toBeCloseTo(2, 5);
    expect(y[0]).toBeCloseTo(6, 5);
    expect(z[0]).toBeCloseTo(12, 5);
  });
});
