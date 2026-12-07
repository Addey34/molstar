import { expect, it } from 'vitest';
import { performance } from 'node:perf_hooks';
import { Mat4, Vec3 } from '@molstar/core/math/linear-algebra';
import { Sphere3D } from '@molstar/core/math/geometry';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { SyncRuntimeContext } from '@molstar/core/task/execution/synchronous';
import { parsePDB } from '@molstar/io/reader/pdb/parser';
import { trajectoryFromPDB } from '@molstar/model/formats/structure/pdb';
import { Structure } from '@molstar/model/model/structure';
import { UniformColorThemeProvider } from '@molstar/graphics/theme/color/uniform';
import { PhysicalSizeThemeProvider } from '@molstar/graphics/theme/size/physical';
import { createTransform, updateTransformData } from '@molstar/graphics/geo/geometry/transform-data';
import type { MeshValues } from '@molstar/graphics/gl/renderable/mesh';
import { BlobSurfaceMeshParams, BlobSurfaceMeshVisual } from '../../blob-surface-mesh.js';

function placement(i: number) {
  return Mat4.fromTranslation(Mat4(), Vec3.create((i % 32) * 120, (Math.floor(i / 32) % 32) * 120, Math.floor(i / 1024) * 120));
}

async function fixture(atoms: number, copies: number) {
  const atom = (i: number, x: number, y: number) =>
    `ATOM  ${String(i).padStart(5)}  CA  ALA A${String(i).padStart(4)}    ${x.toFixed(3).padStart(8)}${y.toFixed(3).padStart(8)}   0.000  1.00  0.00           C`;
  const lines = Array.from({length: atoms}, (_, i) => atom(i + 1, atoms === 2 ? i * 54 : (i % 8) * 7, Math.floor(i / 8) * 7));
  const parsed = await parsePDB(lines.join('\n') + '\nEND\n').run();
  if (parsed.isError) throw new Error(parsed.message);
  const model = (await trajectoryFromPDB(parsed.result).run()).representative;
  return Structure.instances(Structure.ofModel(model), Array.from({length: copies}, (_, i) => placement(i)));
}

it('records real CPU visual update and no-op timings', async () => {
  for (const [atoms, copies, resolution] of [[2,4,3],[2,64,3],[2,512,3],[24,4,2],[24,64,2]]) {
    const structure = await fixture(atoms, copies);
    const group = structure.unitSymmetryGroups[0];
    expect(group.units.length).toBe(copies);
    const theme = {
      color: UniformColorThemeProvider.factory({structure}, UniformColorThemeProvider.defaultValues),
      size: PhysicalSizeThemeProvider.factory({structure}, PhysicalSizeThemeProvider.defaultValues),
    };
    const visual = BlobSurfaceMeshVisual(-1);
    const common = {...PD.getDefaultValues(BlobSurfaceMeshParams), blobSize:60, resolution, adjustResolution:false, tryUseGpu:false, cellSize:10, batchSize:40};
    const update = (radiusOffset: number) => visual.createOrUpdate({runtime:SyncRuntimeContext}, theme, {...common, radiusOffset}, {structure, group});
    try {
      await update(0);
      const values = visual.renderObject!.values as MeshValues;
      const samples = {growth:[] as number[], shrink:[] as number[], noop:[] as number[]};
      const radii = [values.invariantBoundingSphere.ref.value.radius];
      const firstVersion = values.instanceGrid.ref.version;
      let changes = 0;
      for(let i=0;i<20;i++) {
        for(const [offset,key] of [[10,'growth'],[10,'noop'],[0,'shrink']] as const) {
          const version = values.instanceGrid.ref.version;
          const start = performance.now();
          await update(offset);
          const elapsed = performance.now()-start;
          if(key==='noop') expect(values.instanceGrid.ref.version).toBe(version);
          if(values.instanceGrid.ref.version !== version) changes++;
          if(i>=5) samples[key].push(elapsed);
          if(i===0) radii.push(values.invariantBoundingSphere.ref.value.radius);
        }
      }
      expect(radii[1]).toBeGreaterThan(radii[0]);
      expect(radii[3]).toBeLessThan(radii[1]);
      expect(values.instanceCount.ref.value).toBe(copies);
      console.log('CPU043AA', JSON.stringify({kind:'visual',atoms,copies,resolution,firstVersion,changes,radii,vertices:values.uVertexCount.ref.value,samples}));
    } finally { visual.destroy(); }
  }
}, 180000);

it('records isolated grid rebuild cost at multiple instance counts', () => {
  for(const copies of [4,64,512,4096,16384]) {
    const transforms = new Float32Array(copies*16);
    for(let i=0;i<copies;i++) Mat4.toArray(placement(i),transforms,i*16);
    const small=Sphere3D.create(Vec3(),48), large=Sphere3D.create(Vec3(),59);
    const data=createTransform(transforms,copies,small,10,40);
    const samples:number[]=[];
    for(let i=0;i<30;i++) {
      const sphere=i%2 ? small : large;
      const v=data.instanceGrid.ref.version;
      const start=performance.now();
      updateTransformData(data,sphere,10,40);
      const elapsed=performance.now()-start;
      expect(data.instanceGrid.ref.version).toBe(v+1);
      expect(data.instanceGrid.ref.value.cellCount).toBeGreaterThan(0);
      if(i>=10) samples.push(elapsed);
    }
    console.log('CPU043AA',JSON.stringify({kind:'grid',copies,cells:data.instanceGrid.ref.value.cellCount,samples}));
  }
}, 180000);
