/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G.
 */
import { describe, expect, it } from 'vitest';
import { Tensor } from '../tensor.js';

type Visit = (value: number, x: number, y: number, z: number) => void;
const Orders = [[0,1,2], [0,2,1], [1,0,2], [1,2,0], [2,0,1], [2,1,0]];
const Dims = [[64,48,40], [192,160,128]];
type Work = 'sum' | 'dense-bounds' | 'sparse-bounds' | 'labels';
type Method = 'inline' | 'generic' | 'scalar' | 'filtered' | 'value-only';

// Native Space fast path with the original accessor fallback. All helpers remain test-local.
function scalar(t: Tensor, visit: Visit) {
  const { space, data } = t;
  if (space.rank !== 3) throw new Error('Expected rank 3');
  const [a,b,c] = space.axisOrderSlowToFast;
  const dims = space.dimensions;
  const n0 = dims[a], n1 = dims[b], n2 = dims[c];
  const q = [0,0,0];
  const direct = Tensor.strides(space) !== undefined;
  let o = 0;
  if (direct) {
    for (let i=0;i<n0;i++) {
      q[a]=i;
      for (let j=0;j<n1;j++) {
        q[b]=j;
        for (let k=0;k<n2;k++) {
          q[c]=k;
          visit(data[o++],q[0],q[1],q[2]);
        }
      }
    }
  } else {
    for (let i=0;i<n0;i++) {
      q[a]=i;
      for (let j=0;j<n1;j++) {
        q[b]=j;
        for (let k=0;k<n2;k++) {
          q[c]=k;
          visit(space.get(data,q[0],q[1],q[2]),q[0],q[1],q[2]);
        }
      }
    }
  }
}

function generic(t: Tensor, visit: Visit) {
  const { space, data } = t;
  const order = space.axisOrderSlowToFast, d = space.dimensions;
  const q = new Array<number>(space.rank).fill(0);
  const direct = Tensor.strides(space) !== undefined;
  const size = d.reduce((a,b)=>a*b,1);
  for (let o=0;o<size;o++) {
    visit(direct ? data[o] : space.get(data,...q),q[0],q[1],q[2]);
    for (let j=order.length-1;j>=0;j--) {
      const a=order[j];
      if (++q[a]<d[a]) break;
      q[a]=0;
    }
  }
}
function make(dims: number[], order: number[]) {
  const space=Tensor.Space(dims.slice(),order.slice(),Float32Array);
  const data=space.create();
  for(let x=0;x<dims[0];x++) for(let y=0;y<dims[1];y++) for(let z=0;z<dims[2];z++) {
    const h=(Math.imul(x+1,73856093)^Math.imul(y+1,19349663)^Math.imul(z+1,83492791))>>>0;
    // Most cells zero; labels 1..4 valid, 7 unknown and sparse. Layout-independent input.
    space.set(data,x,y,z,h%127===0?7:h%8<3?1+((h>>>8)%4):0);
  }
  return Tensor.create(space,data);
}
function box(dims: readonly number[]) {
  return [dims[0]-1,dims[1]-1,dims[2]-1,-1,-1,-1];
}
function include(b: number[],x:number,y:number,z:number) {
  if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(z<b[2])b[2]=z;
  if(x>b[3])b[3]=x;if(y>b[4])b[4]=y;if(z>b[5])b[5]=z;
}
function execute(method: Method, work: Work, t: Tensor): number[] {
  const {space,data}=t, dims=space.dimensions;
  const threshold=work==='sparse-bounds'?7:1;
  let sum=0;
  const bounds=Array.from({length:work==='labels'?4:1},()=>box(dims));
  const visit: Visit=work==='sum'?(v)=>{sum+=v;}:
    work==='labels'?(v,x,y,z)=>{if(v>=1&&v<=4)include(bounds[v-1],x,y,z);}:
    (v,x,y,z)=>{if(v>=threshold)include(bounds[0],x,y,z);};
  if(method==='generic')generic(t,visit);
  else if(method==='scalar')scalar(t,visit);
  else if(method==='value-only') {
    if(work!=='sum')throw new Error('value-only requires sum');
    // No coordinate maintenance at all. Still a callback for the comparison.
    const add=(v:number)=>{sum+=v;};
    for(let o=0;o<data.length;o++)add(data[o]);
  } else if(method==='filtered') {
    const q=[0,0,0];
    for(let o=0;o<data.length;o++) {
      const v=data[o];
      if(work==='sum'){sum+=v;continue;}
      if(work==='labels'?v<1||v>4:v<threshold)continue;
      space.getCoords(o,q);
      visit(v,q[0],q[1],q[2]);
    }
  } else if(work==='sum') {
    for(let o=0;o<data.length;o++)sum+=data[o];
  } else {
    // Match the structure of the existing Grid/segmentation fast paths, not a naive triple loop.
    const [a,b,c]=space.axisOrderSlowToFast, s=Tensor.strides(space)!;
    const q=[0,0,0], n0=dims[a],n1=dims[b],n2=dims[c];
    for(let i=0;i<n0;i++){
      q[a]=i;
      for(let j=0;j<n1;j++){
        q[b]=j;
        const o=i*s[a]+j*s[b];
        if(work==='labels'){
          for(let k=0;k<n2;k++){
            const v=data[o+k];
            if(v<1||v>4)continue;
            q[c]=k;include(bounds[v-1],q[0],q[1],q[2]);
          }
        }else{
          let first=0;
          while(first<n2&&!(data[o+first]>=threshold))first++;
          if(first===n2)continue;
          let last=n2-1;
          while(!(data[o+last]>=threshold))last--;
          q[c]=first;include(bounds[0],q[0],q[1],q[2]);
          q[c]=last;include(bounds[0],q[0],q[1],q[2]);
        }
      }
    }
  }
  return work==='sum'?[sum]:bounds.flat();
}
function oracle(work: Work,t: Tensor) {
  const {space,data}=t;
  const [nx,ny,nz]=space.dimensions;
  let sum=0;
  const b=Array.from({length:work==='labels'?4:1},()=>box(space.dimensions));
  for(let x=0;x<nx;x++)for(let y=0;y<ny;y++)for(let z=0;z<nz;z++){
    const v=space.get(data,x,y,z);
    if(work==='sum')sum+=v;
    else if(work==='labels'){if(v>=1&&v<=4)include(b[v-1],x,y,z);}
    else if(v>=(work==='sparse-bounds'?7:1))include(b[0],x,y,z);
  }
  return work==='sum'?[sum]:b.flat();
}
const Works: Work[]=['sum','dense-bounds','sparse-bounds','labels'];
function methods(work: Work): Method[] {
  return work==='sum'?['inline','generic','scalar','filtered','value-only']:['inline','generic','scalar','filtered'];
}
describe('lab 038-B correctness',()=>{
  it('matches independent canonical traversal for all orders and edge extents',()=>{
    for(const dims of [[7,5,3],[1,4,2],[2,0,3]])for(const order of Orders){
      const t=make(dims,order);
      for(const work of Works)for(const m of methods(work))expect(execute(m,work,t)).toEqual(oracle(work,t));
    }
  });
  it('preserves overridden accessors and canonical coordinates',()=>{
    for(const order of Orders)for(const copied of [false,true]){
      const t=make([3,5,7],order);
      const old=t.space.get;
      const space=copied?{...t.space}:t.space;
      let calls=0;
      space.get=(data,x,y,z)=>{calls++;return old(data,x,y,z)+x-2*y+3*z;};
      expect(Tensor.strides(space)).toBeUndefined();
      const seen: number[]=[];
      scalar(Tensor.create(space,t.data),(v,x,y,z)=>{
        const offset=t.space.dataOffset(x,y,z);
        expect(v).toBe(old(t.data,x,y,z)+x-2*y+3*z);
        seen.push(offset);
      });
      expect(calls).toBe(t.data.length);
      expect(seen).toEqual(Array.from({length:t.data.length},(_,i)=>i));
    }
  });
  it('supports nested scalar visits',()=>{
    const t=make([2,3,4],Orders[4]);let n=0;
    scalar(t,(v,x,y,z)=>{
      scalar(t,()=>{n++;});
      expect(v).toBe(t.space.get(t.data,x,y,z));
    });
    expect(n).toBe(24*24);
  });
});
function median(xs:number[]){
  const s=xs.slice().sort((a,b)=>a-b);
  return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2;
}
function stats(xs:number[]){
  const m=median(xs);
  return {n:xs.length,median:m,min:Math.min(...xs),max:Math.max(...xs),mad:median(xs.map(x=>Math.abs(x-m)))};
}
describe('lab 038-B realistic kernel benchmark',{tags:['heavy']},()=>{
  for(const dims of Dims)for(const order of Orders)it('bench '+dims.join('x')+' '+order.join(''),{timeout:120_000},()=>{
    const t=make(dims,order);
    for(const work of Works){
      const ms=methods(work), expected=oracle(work,t);
      for(let w=0;w<2;w++)for(const m of ms)expect(execute(m,work,t)).toEqual(expected);
      const rounds: Partial<Record<Method,number>>[]=[];
      // Two complete rotations; every method occupies each position twice.
      for(let round=0;round<2*ms.length;round++){
        const offset=round%ms.length;
        const schedule=[...ms.slice(offset),...ms.slice(0,offset)];
        if(round>=ms.length)schedule.reverse();
        const row: Partial<Record<Method,number>>={};
        for(const m of schedule){
          const start=performance.now();
          const result=execute(m,work,t);
          const elapsed=performance.now()-start;
          expect(result).toEqual(expected);
          expect(Number.isFinite(elapsed)&&elapsed>0).toBe(true);
          row[m]=elapsed;
        }
        rounds.push(row);
      }
      console.log('LAB tensor038b summary',JSON.stringify({dims,order,work,expected,elements:t.data.length,
        timings:Object.fromEntries(ms.map(m=>[m,stats(rounds.map(r=>r[m]!))])),
        inlineOverMethod:Object.fromEntries(ms.filter(m=>m!=='inline').map(m=>[m,stats(rounds.map(r=>r.inline!/r[m]!))])),
        rounds}));
    }
  });
});
