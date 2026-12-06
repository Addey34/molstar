/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 * Fork-only exhaustive table audit; not an upstream regression test.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CIF } from '@molstar/io/reader/cif';
import { Spacegroup, SpacegroupCell } from '@molstar/core/math/geometry';
import { SpacegroupData, SpacegroupEntryByName, findSpacegroupEntry, type SpacegroupEntry } from '@molstar/core/math/geometry/spacegroup/tables';
import { Vec3, type Mat4 } from '@molstar/core/math/linear-algebra';
import { trajectoryFromCifCore } from '../cif-core.js';
import { ModelSymmetry } from '../property/symmetry.js';

interface Reference { ita: number; canonical: string; gemmiNumber: number | null; gemmiName: string | null; operators: string[] | null }

function operatorKeys(operators: readonly Mat4[]) {
  return operators.map((m) => {
    const scaled = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10], m[12], m[13], m[14]].map((v) => v * 24);
    for (const v of scaled) expect(Math.abs(v - Math.round(v))).toBeLessThan(1e-6);
    return scaled.map((v, i) => i < 9 ? Math.round(v) : ((Math.round(v) % 24) + 24) % 24).join(',');
  }).sort();
}

const size = Vec3.create(10, 20, 30);
const angles = Vec3.create(Math.PI / 2, Math.PI / 2, Math.PI / 2);
// Deliberately use the same nondegenerate algebraic cell in every case:
// this tests name resolution, not physical compatibility with crystal systems.
async function read(name: string) {
  const cif = `data_audit
_symmetry_space_group_name_H-M '${name}'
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
`;
  const parsed = await CIF.parseText(cif).run();
  if (parsed.isError) throw new Error(parsed.message);
  const model = (await trajectoryFromCifCore(parsed.result.blocks[0]).run()).representative;
  const sg = ModelSymmetry.Provider.get(model)?.spacegroup;
  if (!sg) throw new Error('Missing symmetry');
  return { sg, xyz: [model.atomicConformation.x[0], model.atomicConformation.y[0], model.atomicConformation.z[0]] };
}

describe('CIF Core compact name resolution audit', () => {
  it('preserves exact aliases and rejects all ambiguous compact keys', async () => {
    const file = process.env.MOL_TABLE_REFERENCE;
    const output = process.env.MOL_TABLE_REPORT;
    if (!file || !output) throw new Error('Missing audit paths');
    const refs = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Reference>;
    const owners = new Map<string, Set<SpacegroupEntry>>();
    for (const entry of SpacegroupData) for (const alias of entry.names) {
      const key = alias.replaceAll(' ', '');
      let set = owners.get(key);
      if (!set) owners.set(key, set = new Set());
      set.add(entry);
    }
    expect(SpacegroupData.length).toBe(540);
    expect(SpacegroupEntryByName.size).toBe(597);
    expect(owners.size).toBe(587);
    let exact = 0, unique = 0, ambiguous = 0, agreement = 0;
    const findings: { key: string; canonical: string; gemmiName: string | null; reason: string }[] = [];
    for (const name of SpacegroupEntryByName.keys()) {
      // Existing exact-name behavior, including legacy precedence, is the reference here.
      const expected = Spacegroup.create(SpacegroupCell.create(name, size, angles));
      const { sg, xyz } = await read(name);
      expect(sg.name, name).toBe(expected.name);
      expect(sg.num, name).toBe(expected.num);
      expect(sg.basisop, name).toBe(expected.basisop);
      expect(sg.operators, name).toEqual(expected.operators);
      expect(Array.from(sg.cell.size), name).toEqual([10, 20, 30]);
      expect(xyz, name).toEqual([2, 6, 12]);
      exact++;
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      for (const [key, entries] of owners) {
        const { sg, xyz } = await read(key);
        if (entries.size > 1) {
          expect(Array.from(sg.cell.size), key).toEqual([1, 1, 1]);
          expect(warn.mock.calls.some((args) => String(args[0]).includes(`Unknown spacegroup '${key}'`)), key).toBe(true);
          ambiguous++;
          continue;
        }
        const entry = [...entries][0];
        expect(findSpacegroupEntry(entry.names[0]), key).toBe(entry);
        const expected = Spacegroup.create(SpacegroupCell.create(entry.names[0], size, angles));
        expect(sg.name, key).toBe(expected.name);
        expect(sg.num, key).toBe(expected.num);
        expect(sg.basisop, key).toBe(expected.basisop);
        expect(sg.operators, key).toEqual(expected.operators);
        expect(Array.from(sg.cell.size), key).toEqual([10, 20, 30]);
        expect(xyz, key).toEqual([2, 6, 12]);
        const ref = refs[key];
        expect(ref.canonical, key).toBe(entry.names[0]);
        expect(ref.ita, key).toBe(entry.itaNumber);
        const actual = operatorKeys(sg.operators);
        let reason = '';
        if (!ref.operators) reason = 'Gemmi name not recognized';
        else if (ref.gemmiNumber !== entry.itaNumber) reason = 'ITA number differs';
        else if (JSON.stringify(actual) !== JSON.stringify(ref.operators)) reason = 'Affine operators differ';
        if (reason) findings.push({ key, canonical: entry.names[0], gemmiName: ref.gemmiName, reason });
        else agreement++;
        unique++;
      }
    } finally { warn.mockRestore(); }
    const report = { exact, unique, ambiguous, agreement, findings };
    writeFileSync(output, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
    expect(exact).toBe(597);
    expect(unique).toBe(554);
    expect(ambiguous).toBe(33);
    // Compatibility is not qualified if the independent implementation disagrees.
    expect(findings).toEqual([]);
  }, 120_000);
});
