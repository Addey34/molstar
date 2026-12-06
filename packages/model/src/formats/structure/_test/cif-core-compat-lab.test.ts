/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 * Fork-only compatibility and microbenchmark probe.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { describe, expect, it, vi } from 'vitest';
import { CIF } from '@molstar/io/reader/cif';
import type { Mat4 } from '@molstar/core/math/linear-algebra';
import { trajectoryFromCifCore } from '../cif-core.js';
import { ModelSymmetry } from '../property/symmetry.js';

interface Ref { id:string; cif:string; classification:string; size:number[]; volume:number; xyz:number[]; operators:string[] }
function keys(operators: readonly Mat4[]) {
  return operators.map(m=>[m[0],m[4],m[8],m[1],m[5],m[9],m[2],m[6],m[10],m[12],m[13],m[14]].map((v,i)=>i<9?Math.round(v*24):((Math.round(v*24)%24)+24)%24).join(',')).sort();
}
function close(a:number[],b:number[],tol:number) { return a.length===b.length&&a.every((v,i)=>Number.isFinite(v)&&Math.abs(v-b[i])<tol); }
async function read(cif:string) {
  const parsed=await CIF.parseText(cif).run();
  if(parsed.isError)throw new Error(parsed.message);
  return parsed.result.blocks[0];
}
async function model(block:Awaited<ReturnType<typeof read>>) {
  const m=(await trajectoryFromCifCore(block).run()).representative;
  const sg=ModelSymmetry.Provider.get(m)?.spacegroup;
  if(!sg)throw new Error('Missing symmetry');
  return {m,sg};
}
describe('CIF differential compatibility and costs',()=>{
  it('records all cases and timing before evaluating comparison',async()=>{
    const input=process.env.MOL_COMPAT_REFERENCE, output=process.env.MOL_COMPAT_REPORT;
    if(!input||!output)throw new Error('Missing reference paths');
    const refs=JSON.parse(readFileSync(input,'utf8')) as Ref[];
    const rows=[];
    const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
    try {
      // Unchanged real fixture; no raw or derived atom data written to reports.
      const real=readFileSync('data/examples/867861-core.cif','utf8');
      const start=performance.now();
      try {
        const {m,sg}=await model(await read(real));
        const count=m.atomicConformation.x.length;
        rows.push({id:'CCDC-867861',classification:'real',accepted:true,atomCount:count,group:sg.name,order:sg.operators.length,volume:sg.cell.volume,elapsedMs:performance.now()-start,ok:count===121&&sg.num===2&&Math.abs(sg.cell.volume-2353.3)<0.3});
      }catch(e){rows.push({id:'CCDC-867861',classification:'real',accepted:false,error:String(e),ok:false});}
      for(const ref of refs){
        warn.mockClear();
        try{
          const {m,sg}=await model(await read(ref.cif));
          const {x,y,z}=m.atomicConformation;
          const checks={size:close(Array.from(sg.cell.size),ref.size,1e-8),volume:Math.abs(sg.cell.volume-ref.volume)<1e-6,
            coordinates:close([x[0],y[0],z[0]],ref.xyz,5e-6),operators:JSON.stringify(keys(sg.operators))===JSON.stringify(ref.operators)};
          rows.push({id:ref.id,classification:ref.classification,accepted:true,checks,ok:Object.values(checks).every(Boolean),warnings:warn.mock.calls.map(a=>String(a[0]))});
        }catch(e){rows.push({id:ref.id,classification:ref.classification,accepted:false,error:String(e),ok:false});}
      }
      const memoryBefore=process.memoryUsage();
      const timing=[];
      for(const id of ['legacy-p1','hall-p-minus-one','ops-reversed']){
        const ref=refs.find(r=>r.id===id)!;
        const block=await read(ref.cif);
        try{
          for(let i=0;i<5;i++)await model(block);
          const samples=[];
          for(let i=0;i<7;i++){
            const start=performance.now();
            for(let j=0;j<20;j++)await model(block);
            samples.push((performance.now()-start)/20);
          }
          samples.sort((a,b)=>a-b);
          timing.push({id,medianMs:samples[3],minMs:samples[0],maxMs:samples[6],samples});
        }catch(e){timing.push({id,error:String(e)});}
      }
      const report={rows,timing,memoryBefore,memoryAfter:process.memoryUsage()};
      writeFileSync(output,JSON.stringify(report,null,2));
      console.log(JSON.stringify(report));
      expect(rows.length).toBe(refs.length+1);
    }finally{warn.mockRestore();}
  },120_000);
});
