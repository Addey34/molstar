/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 * Fork-only audit of exact settings and alias semantics.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SpacegroupData, operatorsForEntry, orderForEntry } from '@molstar/core/math/geometry/spacegroup/tables';
import type { Mat4 } from '@molstar/core/math/linear-algebra';

interface Entry { ita: number; ccp4: number; names: string[]; hall: string; basis: string; operators: string[] | null; matchedIta?: number | null; matchedName?: string | null; error?: string }
interface Alias { key: string; index: number; defaultName: string | null; defaultIta: number | null; defaultOps: string[] | null; alignedName: string | null; alignedOps: string[] | null }

function operatorKeys(operators: readonly Mat4[]) {
  return operators.map(m => {
    const values = [m[0],m[4],m[8],m[1],m[5],m[9],m[2],m[6],m[10],m[12],m[13],m[14]].map(v => v * 24);
    for (const v of values) expect(Math.abs(v - Math.round(v))).toBeLessThan(1e-6);
    return values.map((v,i) => i < 9 ? Math.round(v) : ((Math.round(v) % 24) + 24) % 24).join(',');
  }).sort();
}
function equal(a: string[] | null, b: string[]) {
  return a !== null && a.length === b.length && a.every((v,i) => v === b[i]);
}

describe('exact crystallographic setting audit', () => {
  it('compares every raw entry with Gemmi Hall operations and classifies compact names', () => {
    const file = process.env.MOL_HALL_REFERENCE;
    const output = process.env.MOL_HALL_REPORT;
    if (!file || !output) throw new Error('Missing audit paths');
    const data = JSON.parse(readFileSync(file, 'utf8')) as { entries: Entry[]; aliases: Alias[] };
    expect(data.entries.length).toBe(540);
    expect(data.aliases.length).toBe(554);
    const operators: string[][] = [];
    const findings: { index: number; ita: number; name: string; hall: string; reason: string }[] = [];
    let agreement = 0;
    for (const [i, entry] of SpacegroupData.entries()) {
      const ref = data.entries[i];
      expect([entry.itaNumber,entry.ccp4Number,entry.names,entry.hall,entry.basisop]).toEqual([ref.ita,ref.ccp4,ref.names,ref.hall,ref.basis]);
      const actual = operatorKeys(operatorsForEntry(entry));
      operators.push(actual);
      let reason = '';
      if (!ref.operators) reason = 'Hall unsupported: ' + ref.error;
      else if (!equal(ref.operators, actual)) reason = 'Hall affine sets differ';
      else if (ref.matchedIta !== null && ref.matchedIta !== entry.itaNumber) reason = 'Hall lookup ITA differs';
      else if (orderForEntry(entry) !== actual.length) reason = 'Order differs';
      else if (new Set(actual).size !== actual.length) reason = 'Duplicate operations';
      if (reason) findings.push({ index:i, ita:entry.itaNumber, name:entry.names[0], hall:entry.hall, reason });
      else agreement++;
    }
    const aliases = { defaultAgreement: 0, explicitRMatches: 0, unknownNameHallMatches: 0, unresolved: [] as { key:string; reason:string }[] };
    for (const a of data.aliases) {
      const ref = data.entries[a.index];
      const actual = operators[a.index];
      if (findings.some(f => f.index === a.index)) {
        aliases.unresolved.push({ key:a.key, reason:'Exact Hall setting unresolved' });
      } else if (a.defaultIta === ref.ita && equal(a.defaultOps, actual)) {
        aliases.defaultAgreement++;
      } else if (a.defaultIta === ref.ita && equal(a.alignedOps, actual)) {
        aliases.explicitRMatches++;
      } else if (a.defaultOps === null && equal(ref.operators, actual)) {
        aliases.unknownNameHallMatches++;
      } else {
        aliases.unresolved.push({ key:a.key, reason:'Name interpretation differs' });
      }
    }
    const report = { settings: data.entries.length, agreement, findings, aliases };
    writeFileSync(output, JSON.stringify(report,null,2));
    console.log(JSON.stringify(report));
    // The Hall implementation comparison and name coverage are separate claims.
    expect(findings).toEqual([]);
    expect(aliases.unresolved).toEqual([]);
  }, 120_000);
});
