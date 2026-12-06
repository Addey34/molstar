/**
  * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
  *
  * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
  */

import { CIF } from '../../../mol-io/reader/cif';
import { Vec3 } from '../../../mol-math/linear-algebra';
import { trajectoryFromCifCore } from '../cif-core';
import { ModelSymmetry } from '../property/symmetry';

const fixture = (group: string, gamma = 90) => `data_spacegroup
${group}
_cell_length_a 10
_cell_length_b 20
_cell_length_c 30
_cell_angle_alpha 90
_cell_angle_beta 90
_cell_angle_gamma ${gamma}
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
C1 C 0.2 0.3 0.4
C2 C 0.4 0.5 0.6
`;

async function read(group: string, gamma = 90) {
    const parsed = await CIF.parseText(fixture(group, gamma)).run();
    if (parsed.isError) throw new Error(parsed.message);
    const trajectory = await trajectoryFromCifCore(parsed.result.blocks[0]).run();
    expect(trajectory.frameCount).toBe(1);
    const model = trajectory.representative;
    const symmetry = ModelSymmetry.Provider.get(model);
    if (!symmetry) throw new Error('Missing model symmetry');
    return { sg: symmetry.spacegroup, conformation: model.atomicConformation };
}

describe('CIF Core spacegroup and cell preservation', () => {
    it.each([
        ['numeric number', '_symmetry_Int_Tables_number 2'],
        ['spaced name', "_symmetry_space_group_name_H-M 'P -1'"],
        ['compact name', '_symmetry_space_group_name_H-M P-1'],
        ['underscore name', '_symmetry_space_group_name_H-M P_-1'],
        ['alternate field', '_space_group_name_H-M_alt P-1'],
        ['numeric precedence', "_symmetry_Int_Tables_number 2\n_symmetry_space_group_name_H-M 'P 1'"],
    ])('%s', async (_label, group) => {
        const { sg, conformation } = await read(group);
        expect(Array.from(sg.cell.size)).toEqual([10, 20, 30]);
        expect(sg.num).toBe(2);
        expect(sg.operators).toHaveLength(2);
        expect(conformation.x[0]).toBeCloseTo(2, 5);
        expect(conformation.y[0]).toBeCloseTo(6, 5);
        expect(conformation.z[0]).toBeCloseTo(12, 5);
        const point = Vec3.create(0.2, 0.3, 0.4);
        expect(
            sg.operators.some(
                (op) => Vec3.distance(Vec3.transformMat4(Vec3(), point, op), Vec3.create(-0.2, -0.3, -0.4)) < 1e-8,
            ),
        ).toBe(true);
    });

    it('preserves nonorthogonal coordinates and volume', async () => {
        const { sg, conformation } = await read('_symmetry_space_group_name_H-M P-1', 60);
        expect(sg.cell.volume).toBeCloseTo(3000 * Math.sqrt(3), 5);
        expect(conformation.x[0]).toBeCloseTo(5, 5);
        expect(conformation.y[0]).toBeCloseTo(3 * Math.sqrt(3), 5);
        expect(conformation.z[0]).toBeCloseTo(12, 5);
    });

    it('does not reinterpret P 1 as inversion symmetry', async () => {
        const { sg } = await read("_symmetry_space_group_name_H-M 'P 1'");
        expect(sg.num).toBe(1);
        expect(sg.operators).toHaveLength(1);
        expect(Array.from(sg.cell.size)).toEqual([10, 20, 30]);
    });

    it('retains the existing warning and fallback for genuinely unknown names', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => { /* Expected warning. */ });
        try {
            const { sg } = await read('_symmetry_space_group_name_H-M NotAGroup');
            expect(warn.mock.calls.some((args) => String(args[0]).includes('Unknown spacegroup'))).toBe(true);
            expect(Array.from(sg.cell.size)).toEqual([1, 1, 1]);
        } finally {
            warn.mockRestore();
        }
    });
});
