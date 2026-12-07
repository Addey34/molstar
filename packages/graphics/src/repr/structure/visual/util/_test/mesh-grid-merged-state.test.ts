/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

import { describe, expect, it } from 'vitest';
import { Mat4, Vec3 } from '@molstar/core/math/linear-algebra';
import { Interval } from '@molstar/core/data/int';
import { MarkerAction } from '@molstar/core/util/marker-action';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { parsePDB } from '@molstar/io/reader/pdb/parser';
import { trajectoryFromPDB } from '@molstar/model/formats/structure/pdb';
import { Structure, StructureElement } from '@molstar/model/model/structure';
import { StructureUnitTransforms } from '@molstar/model/model/structure/structure/util/unit-transforms';
import { Theme } from '@molstar/graphics/theme/theme';
import { ColorTheme } from '@molstar/graphics/theme/color';
import { SizeTheme } from '@molstar/graphics/theme/size';
import { BuiltInColorThemes } from '@molstar/graphics/theme/color/catalog';
import { BuiltInSizeThemes } from '@molstar/graphics/theme/size/catalog';
import { getMergedMembers, isMergedRenderObject } from '@molstar/graphics/gl/render-object';
import type { MeshValues } from '@molstar/graphics/gl/renderable/mesh';
import { UnitsRepresentation } from '../../../units-representation.js';
import { BlobSurfaceMeshParams, BlobSurfaceMeshVisual } from '../../blob-surface-mesh.js';
import { MolecularSurfaceMeshParams, MolecularSurfaceMeshVisual } from '../../molecular-surface-mesh.js';

const colorThemeRegistry = ColorTheme.createRegistry();
for (const p of Object.values(BuiltInColorThemes)) colorThemeRegistry.add(p as ColorTheme.Provider<any, any, any>);
const sizeThemeRegistry = SizeTheme.createRegistry();
for (const p of Object.values(BuiltInSizeThemes)) sizeThemeRegistry.add(p as SizeTheme.Provider<any, any>);
const registries = { colorThemeRegistry, sizeThemeRegistry };

async function fixture() {
  const atom = (i: number, chain: string, x: number, y: number) =>
    `ATOM  ${String(i).padStart(5)}  CA  ALA ${chain}${String(i).padStart(4)}    ${x.toFixed(3).padStart(8)}${y.toFixed(3).padStart(8)}   0.000  1.00  0.00           C`;
  const parsed = await parsePDB([
    atom(1, 'A', 0, 0), atom(2, 'A', 54, 0), 'TER',
    atom(3, 'B', 0, 20), atom(4, 'B', 27, 20), atom(5, 'B', 54, 20), 'TER', 'END',
  ].join('\n') + '\n').run();
  if (parsed.isError) throw new Error(parsed.message);
  const model = (await trajectoryFromPDB(parsed.result).run()).representative;
  return Structure.instances(Structure.ofModel(model), [0,360,120,240].map(x =>
    Mat4.fromTranslation(Mat4(), Vec3.create(x,x/10,0))));
}

function snapshot(v: MeshValues) {
  const n = v.instanceCount.ref.value;
  const ids = v.aInstance.ref.value;
  const matrices = v.aTransform.ref.value;
  return {
    instances: Array.from({length:n}, (_,j) => ({id:ids[j], matrix:Array.from(matrices.subarray(j*16,j*16+16))})).sort((a,b)=>a.id-b.id),
    markers: Array.from(v.tMarker.ref.value.array.subarray(0,n*v.uGroupCount.ref.value)),
    extra: v.hasExtraTransform.ref.value,
  };
}

function checkBounds(v: MeshValues) {
  const grid=v.instanceGrid.ref.value;
  const sphere=v.invariantBoundingSphere.ref.value;
  const pos=v.aPosition.ref.value;
  const count=v.uVertexCount.ref.value;
  const m=v.aTransform.ref.value;
  let outside=0, visited=0;
  expect(grid.cellCount).toBeGreaterThan(1);
  expect(grid.batchCount).toBeGreaterThan(1);
  for(let b=0;b<grid.batchCount;b++) for(let c=grid.batchOffsets[b];c<grid.batchOffsets[b+1];c++) {
    for(let j=grid.cellOffsets[c];j<grid.cellOffsets[c+1];j++) {
      visited++;
      for(let i=0;i<count;i++) {
        const x=pos[3*i],y=pos[3*i+1],z=pos[3*i+2],k=j*16;
        const xx=m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12];
        const yy=m[k+1]*x+m[k+5]*y+m[k+9]*z+m[k+13];
        const zz=m[k+2]*x+m[k+6]*y+m[k+10]*z+m[k+14];
        const cell=4*c,batch=4*b;
        if(Math.hypot(xx-grid.cellSpheres[cell],yy-grid.cellSpheres[cell+1],zz-grid.cellSpheres[cell+2])>grid.cellSpheres[cell+3]+1e-4 ||
           Math.hypot(xx-grid.batchSpheres[batch],yy-grid.batchSpheres[batch+1],zz-grid.batchSpheres[batch+2])>grid.batchSpheres[batch+3]+1e-4) outside++;
      }
    }
  }
  expect(visited).toBe(v.instanceCount.ref.value);
  const minimum=Math.min(...Array.from({length:grid.cellCount},(_,i)=>grid.cellSpheres[4*i+3]));
  return {outside,minimum,radius:sphere.radius,version:v.instanceGrid.ref.version,center:[...sphere.center],count};
}

describe('merged mesh geometry-only grid refresh', () => {
  for(const kind of ['blob','molecular'] as const) {
    it(`keeps merged ${kind} members, selections and transforms through growth and shrink`, async () => {
      const structure=await fixture();
      expect(structure.unitSymmetryGroups.map(g=>g.units[0].elements.length).sort()).toEqual([2,3]);
      expect(structure.unitSymmetryGroups.every(g=>g.units.length===4)).toBe(true);
      const repr = kind==='blob'
        ? UnitsRepresentation('blob',registries,()=>BlobSurfaceMeshParams,BlobSurfaceMeshVisual)
        : UnitsRepresentation('molecular',registries,()=>MolecularSurfaceMeshParams,MolecularSurfaceMeshVisual);
      repr.setTheme(Theme.create(registries,{structure},{colorTheme:{name:'uniform'},sizeTheme:{name:'physical'}}));
      const props=kind==='blob'
        ? {...PD.getDefaultValues(BlobSurfaceMeshParams),blobSize:60,resolution:3,adjustResolution:false,tryUseGpu:false,cellSize:10,batchSize:40}
        : {...PD.getDefaultValues(MolecularSurfaceMeshParams),resolution:1,tryUseGpu:false,cellSize:10,batchSize:40};
      const update=(offset:number)=>repr.createOrUpdate({...props,...(kind==='blob'?{radiusOffset:offset}:{probeRadius:1.4+offset/5})} as any,structure).run();
      const members=()=>{
        expect(repr.renderObjects.every(o=>isMergedRenderObject(o))).toBe(true);
        const all=repr.renderObjects.flatMap(o=>isMergedRenderObject(o)?[...getMergedMembers(o)]:[]).map(o=>o.values as MeshValues);
        expect(all.length).toBe(2);
        return all.sort((a,b)=>a.uGroupCount.ref.value-b.uGroupCount.ref.value);
      };
      try {
        await update(0);
        const unitTransforms=new StructureUnitTransforms(structure);
        for(const u of structure.units) unitTransforms.setTransform(Mat4.fromTranslation(Mat4(),Vec3.create(0,u.id*3,u.id*2)),u);
        repr.setState({transform:Mat4.fromTranslation(Mat4(),Vec3.create(19,-31,11)),unitTransforms});
        const group=structure.unitSymmetryGroups[0];
        expect(repr.mark(StructureElement.Loci(structure,[{unit:group.units[2],indices:Interval.ofLength(group.units[2].elements.length)}]),MarkerAction.Select)).toBe(true);
        const before=members().map(snapshot);
        expect(before.some(s=>s.markers.some(m=>m!==0))).toBe(true);
        const rows=[];
        for(const offset of [0,10,10,0,0]) {
          const previous=members().map(checkBounds);
          await update(offset);
          const current=members();
          expect(current.map(snapshot)).toEqual(before);
          const next=current.map(checkBounds);
          for(let i=0;i<next.length;i++){
            const row={kind,offset,member:i,...next[i],previous:previous[i].version};
            console.log('CPU043V',JSON.stringify(row));
            rows.push(row);
            expect(next[i].minimum+1e-4).toBeGreaterThanOrEqual(next[i].radius);
            if(kind==='blob') expect(next[i].outside).toBe(0);
            const changed=next[i].radius!==previous[i].radius || next[i].center.some((v,j)=>v!==previous[i].center[j]);
            expect(next[i].version>previous[i].version).toBe(changed);
          }
        }
        expect(rows.length).toBe(10);
      } finally { repr.destroy(); }
    });
  }
});
