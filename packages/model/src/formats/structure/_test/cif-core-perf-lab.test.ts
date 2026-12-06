/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 * Fork-only scientific performance comparison.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { CIF } from '@molstar/io/reader/cif';
import type { Mat4 } from '@molstar/core/math/linear-algebra';
import { trajectoryFromCifCore } from '../cif-core.js';
import { ModelSymmetry } from '../property/symmetry.js';
interface Ref { id:string; cif:string; count:number; size:number[]; volume:number; xyz:number[]; operators:string[] }
function keys(operators: readonly Mat4[]) {
  return operators.map(m=>[m[0],m[4],m[8],m[1],m[5],m[9],m[2],m[6],m[10],m[12],m[13],m[14]].map((v,i)=>{
    const n=Math.round(v*24);
    expect(Math.abs(v*24-n)).toBeLessThan(1e-6);
    return i<9?n:((n%24)+24)%24;
  }).join(',')).sort();
}
describe('bounded operation lookup performance',()=>{
  it('validates cold and warm construction on five settings',async()=>{
    const input=process.env.MOL_PERF_REF, output=process.env.MOL_PERF_REPORT;
    if(!input||!output)throw new Error('Missing paths');
    const refs=JSON.parse(readFileSync(input,'utf8')) as Ref[];
    expect(refs.length).toBe(5);
    // Vitest isolates the test context from the parent Node process.
    // Expose GC only in this disposable benchmark worker.
    setFlagsFromString('--expose_gc');
    const gc=runInNewContext('gc') as ()=>void;
    if(typeof gc!=='function')throw new Error('GC must be exposed for retained-memory snapshots');
    gc();
    const before=process.memoryUsage();
    const rows=[];
    for(const ref of refs){
      const parsed=await CIF.parseText(ref.cif).run();
      if(parsed.isError)throw new Error(parsed.message);
      const block=parsed.result.blocks[0];
      const build=()=>trajectoryFromCifCore(block).run();
      function check(trajectory:Awaited<ReturnType<typeof build>>){
        const m=trajectory.representative;
        const sg=ModelSymmetry.Provider.get(m)?.spacegroup;
        if(!sg)throw new Error('Missing symmetry');
        expect(Array.from(sg.cell.size),ref.id).toEqual(ref.size);
        expect(sg.cell.volume,ref.id).toBeCloseTo(ref.volume,6);
        expect(sg.operators.length,ref.id).toBe(ref.count);
        expect(keys(sg.operators),ref.id).toEqual(ref.operators);
        const {x,y,z}=m.atomicConformation;
        for(const [i,v] of [x[0],y[0],z[0]].entries())expect(v,ref.id).toBeCloseTo(ref.xyz[i],5);
      }
      gc();
      const start=performance.now();
      check(await (async()=>{const t=await build();return t;})());
      const checkedFirstMs=performance.now()-start;
      for(let i=0;i<5;i++)await build();
      const samples=[];
      let maxRss=0;
      for(let i=0;i<7;i++){
        const start=performance.now();
        let last:Awaited<ReturnType<typeof build>>|undefined;
        for(let j=0;j<20;j++)last=await build();
        samples.push((performance.now()-start)/20);
        check(last!);
        maxRss=Math.max(maxRss,process.memoryUsage().rss);
      }
      samples.sort((a,b)=>a-b);
      gc();
      rows.push({id:ref.id,count:ref.count,checkedFirstMs,medianMs:samples[3],samples,maxSampledRss:maxRss,afterGc:process.memoryUsage()});
    }
    gc();
    const report={rows,before,after:process.memoryUsage()};
    writeFileSync(output,JSON.stringify(report,null,2));
    console.log(JSON.stringify(report));
  },120_000);
});
