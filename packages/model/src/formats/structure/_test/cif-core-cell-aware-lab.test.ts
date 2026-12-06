/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 * Fork-only diagnostic; distinguishes current behavior from proposed policy.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CIF } from '@molstar/io/reader/cif';
import { findSpacegroupEntry } from '@molstar/core/math/geometry/spacegroup/tables';
import type { Mat4 } from '@molstar/core/math/linear-algebra';
import { trajectoryFromCifCore } from '../cif-core.js';
import { ModelSymmetry } from '../property/symmetry.js';

interface Reference {
  id: string; category: string; setting: string; cif: string; size: number[];
  angles: number[]; volume: number; xyz: number[]; operators: string[]; ita: number; name: string;
}
function keys(operators: readonly Mat4[]) {
  return operators.map(m => {
    const values = [m[0],m[4],m[8],m[1],m[5],m[9],m[2],m[6],m[10],m[12],m[13],m[14]].map(v=>v*24);
    for(const v of values) expect(Math.abs(v-Math.round(v))).toBeLessThan(1e-6);
    return values.map((v,i)=>i<9?Math.round(v):((Math.round(v)%24)+24)%24).join(',');
  }).sort();
}
function close(a: readonly number[],b: readonly number[],tolerance: number) {
  return a.length===b.length && a.every((v,i)=>Math.abs(v-b[i])<tolerance);
}
// Fractional rotation must preserve G = A^T A for a physical crystal cell.
function metricError(cell: Mat4, operators: readonly Mat4[]) {
  const g = Array.from({length:3},(_,i)=>Array.from({length:3},(_,j)=>
    cell[4*i]*cell[4*j]+cell[4*i+1]*cell[4*j+1]+cell[4*i+2]*cell[4*j+2]));
  const scale=Math.max(...g.flat().map(Math.abs));
  let max=0;
  for(const m of operators) for(let i=0;i<3;i++) for(let j=0;j<3;j++) {
    let v=0;
    for(let k=0;k<3;k++) for(let l=0;l<3;l++) v+=m[4*i+k]*g[k][l]*m[4*j+l];
    max=Math.max(max,Math.abs(v-g[i][j])/scale);
  }
  return max;
}

describe('H/R setting and explicit CIF metadata',()=>{
  it('qualifies experimental explicit and geometry-aware setting resolution',async()=>{
    const input=process.env.MOL_CELL_REFERENCE, output=process.env.MOL_CELL_REPORT;
    if(!input||!output) throw new Error('Missing reference paths');
    const refs=JSON.parse(readFileSync(input,'utf8')) as Reference[];
    expect(refs.length).toBe(98);
    const results=[];
    const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
    try {
      for(const ref of refs) {
        warn.mockClear();
        const parsed=await CIF.parseText(ref.cif).run();
        if(parsed.isError) throw new Error(parsed.message);
        const model=(await trajectoryFromCifCore(parsed.result.blocks[0]).run()).representative;
        const sg=ModelSymmetry.Provider.get(model)?.spacegroup;
        if(!sg) throw new Error('Missing symmetry');
        const {x,y,z}=model.atomicConformation;
        const error=metricError(sg.cell.fromFractional,sg.operators);
        const checks={
          dimensions:close(Array.from(sg.cell.size),ref.size,1e-8),
          angles:close(Array.from(sg.cell.anglesInRadians).map(v=>v*180/Math.PI),ref.angles,1e-8),
          volume:Math.abs(sg.cell.volume-ref.volume)<1e-6,
          coordinates:close([x[0],y[0],z[0]],ref.xyz,5e-6),
          ita:findSpacegroupEntry(sg.name)?.itaNumber===ref.ita,
          operators:JSON.stringify(keys(sg.operators))===JSON.stringify(ref.operators),
          metric:Number.isFinite(error)&&error<1e-8,
        };
        results.push({id:ref.id,category:ref.category,setting:ref.setting,actual:sg.name,expected:ref.name,
          checks,metricError:error,warning:warn.mock.calls.map(args=>String(args[0])),ok:Object.values(checks).every(Boolean)});
      }
    } finally {warn.mockRestore();}
    const summary=Object.fromEntries(['control','geometry-policy','explicit'].map(category=>{
      const rows=results.filter(r=>r.category===category);
      return [category,{total:rows.length,passed:rows.filter(r=>r.ok).length,failed:rows.filter(r=>!r.ok).length}];
    }));
    const byVariant=Object.fromEntries([...new Set(results.map(r=>r.id.replace(/^\d+-/,'')))].map(variant=>{
      const rows=results.filter(r=>r.id.endsWith('-'+variant));
      return [variant,{total:rows.length,passed:rows.filter(r=>r.ok).length,actual:[...new Set(rows.map(r=>r.actual))]}];
    }));
    writeFileSync(output,JSON.stringify({summary,byVariant,results},null,2));
    console.log(JSON.stringify({summary,byVariant}));
    expect(summary.control).toEqual({total:14,passed:14,failed:0});
    // A red gate is intentional if proposed behavior is unsupported.
    expect(results.filter(r=>!r.ok).map(r=>r.id)).toEqual([]);
    const reference=refs.find(r=>r.id==='146-H-hall-and-number');
    if(!reference)throw new Error('Missing control fixture');
    const base=reference.cif;
    const malformed=base.replace(/_space_group_name_Hall[^\n]*\n/,'_space_group_name_Hall \'not a Hall symbol\'\n');
    const wrongNumber=base.replace('_space_group_IT_number 146','_space_group_IT_number 1');
    const badOps=base.replace(/_space_group_name_Hall[^\n]*\n/,'loop_\n_space_group_symop_operation_xyz\n\'x+1junk,y,z\'\n');
    const incomplete=base.replace(/_space_group_name_Hall[^\n]*\n/,'loop_\n_space_group_symop_operation_xyz\n\'x,y,z\'\n');
    const duplicate=base.replace(/_space_group_name_Hall[^\n]*\n/,'loop_\n_space_group_symop_operation_xyz\n\'x,y,z\'\n\'x,y,z\'\n');
    for(const [label,cif] of Object.entries({malformed,wrongNumber,badOps,incomplete,duplicate})) {
      expect(cif,label).not.toBe(base);
      const parsed=await CIF.parseText(cif).run();
      if(parsed.isError)throw new Error(parsed.message);
      await expect(trajectoryFromCifCore(parsed.result.blocks[0]).run(),label).rejects.toThrow();
    }
    console.log('Five explicit metadata negative controls rejected');

  },120_000);
});
