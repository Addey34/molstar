/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

import { describe, expect, it } from 'vitest';
import { Mat4, Vec3 } from '@molstar/core/math/linear-algebra';
import { Frustum3D } from '@molstar/core/math/geometry/primitives/frustum3d';
import { Plane3D } from '@molstar/core/math/geometry/primitives/plane3d';
import { Sphere3D } from '@molstar/core/math/geometry/primitives/sphere3d';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { SyncRuntimeContext } from '@molstar/core/task/execution/synchronous';
import { parsePDB } from '@molstar/io/reader/pdb/parser';
import { trajectoryFromPDB } from '@molstar/model/formats/structure/pdb';
import { Structure } from '@molstar/model/model/structure';
import { UniformColorThemeProvider } from '@molstar/graphics/theme/color/uniform';
import { PhysicalSizeThemeProvider } from '@molstar/graphics/theme/size/physical';
import type { MeshValues } from '@molstar/graphics/gl/renderable/mesh';
import { createSegmentedMdbList, LodView, ZeroCullSegment } from '@molstar/graphics/gl/renderable';
import { createGraphicsStats } from '@molstar/graphics/gl/stats';
import { BlobSurfaceMeshParams, BlobSurfaceMeshVisual } from '../../blob-surface-mesh.js';

async function fixture() {
  const atom=(i:number,x:number)=>`ATOM  ${String(i).padStart(5)}  CA  ALA A${String(i).padStart(4)}    ${x.toFixed(3).padStart(8)}   0.000   0.000  1.00  0.00           C`;
  const parsed=await parsePDB(atom(1,0)+'\n'+atom(2,54)+'\nEND\n').run();
  if(parsed.isError) throw new Error(parsed.message);
  const model=(await trajectoryFromPDB(parsed.result).run()).representative;
  return Structure.instances(Structure.ofModel(model),[0,360,120,240].map(x=>Mat4.fromTranslation(Mat4(),Vec3.create(x,0,0))));
}

describe('CPU blob culling lists after geometry-only growth',()=>{
  it('keeps instances with vertices in the view in the real CPU draw list',async()=>{
    const structure=await fixture(), group=structure.unitSymmetryGroups[0];
    expect(group.units.length).toBe(4);
    const theme={
      color:UniformColorThemeProvider.factory({structure},UniformColorThemeProvider.defaultValues),
      size:PhysicalSizeThemeProvider.factory({structure},PhysicalSizeThemeProvider.defaultValues),
    };
    const visual=BlobSurfaceMeshVisual(-1);
    const common={...PD.getDefaultValues(BlobSurfaceMeshParams),blobSize:60,resolution:3,adjustResolution:false,tryUseGpu:false,cellSize:10,batchSize:40};
    const update=(radiusOffset:number)=>visual.createOrUpdate({runtime:SyncRuntimeContext},theme,{...common,radiusOffset},{structure,group});
    try{
      await update(0);
      const values=visual.renderObject!.values as MeshValues;
      const initial=values.instanceGrid.ref.value;
      expect(initial.cellCount).toBe(4);
      const row=Array.from(values.aInstance.ref.value.subarray(0,4)).indexOf(0);
      expect(row).toBeGreaterThanOrEqual(0);
      const cell=Array.from({length:initial.cellCount},(_,i)=>i).find(i=>initial.cellOffsets[i]===row && initial.cellOffsets[i+1]===row+1)!;
      expect(cell).toBeDefined();
      const old=Sphere3D.fromArray(Sphere3D(),initial.cellSpheres,4*cell);
      await update(10);
      const ids=values.aInstance.ref.value, matrices=values.aTransform.ref.value, pos=values.aPosition.ref.value;
      const count=values.uVertexCount.ref.value, n=values.instanceCount.ref.value;
      const points=(j:number)=>Array.from({length:count},(_,i)=>{
        const x=pos[3*i],y=pos[3*i+1],z=pos[3*i+2],k=j*16;
        return Vec3.create(matrices[k]*x+matrices[k+4]*y+matrices[k+8]*z+matrices[k+12],
          matrices[k+1]*x+matrices[k+5]*y+matrices[k+9]*z+matrices[k+13],
          matrices[k+2]*x+matrices[k+6]*y+matrices[k+10]*z+matrices[k+14]);
      });
      const currentRow=Array.from(ids.subarray(0,n)).indexOf(0);
      const cloud=points(currentRow);
      const farthest=cloud.reduce((a,b)=>Vec3.distance(old.center,b)>Vec3.distance(old.center,a)?b:a);
      const d=Vec3.distance(old.center,farthest);
      expect(d-old.radius).toBeGreaterThan(0.1);
      const dir=Vec3.normalize(Vec3(),Vec3.sub(Vec3(),farthest,old.center));
      const eye=Vec3.scaleAndAdd(Vec3(),old.center,dir,200);
      const up=Math.abs(dir[1])>0.9?Vec3.create(1,0,0):Vec3.create(0,1,0);
      const projection=Mat4.ortho(Mat4(),-100,100,100,-100,1,200-(old.radius+d)/2);
      const frustum=Frustum3D.fromProjectionMatrix(Frustum3D(),Mat4.mul(Mat4(),projection,Mat4.lookAt(Mat4(),eye,old.center,up)));
      expect(Frustum3D.containsPoint(frustum,farthest)).toBe(true);
      expect(Frustum3D.intersectsSphere3D(frustum,old)).toBe(false);
      const cameraPlane=Plane3D.clone(frustum[Frustum3D.PlaneIndex.Near]);
      cameraPlane.constant-=Plane3D.distanceToPoint(cameraPlane,eye);
      const visible=Array.from({length:n},(_,j)=>({id:ids[j],count:points(j).filter(p=>Frustum3D.containsPoint(frustum,p)).length})).filter(p=>p.count>0);
      const mdb=createSegmentedMdbList();
      const prepared=mdb.prepare(undefined,values.instanceGrid.ref.value.cellCount,false,LodView());
      mdb.cullSegment(values,ZeroCullSegment,prepared,cameraPlane,frustum,null,createGraphicsStats(),false);
      const drawn=new Set<number>();
      for(const list of mdb.list) for(let k=0;k<list.count;k++) for(let j=0;j<list.instanceCounts[k];j++) drawn.add(ids[list.baseInstances[k]+j]);
      const missing=visible.filter(v=>!drawn.has(v.id));
      console.log('CPU043W',JSON.stringify({oldRadius:old.radius,farthest:d,visible,drawn:[...drawn].sort(),missing}));
      expect(visible.some(v=>v.id===0)).toBe(true);
      expect(missing).toEqual([]);
    }finally{visual.destroy()}
  });
});
