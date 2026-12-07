import { expect, it } from 'vitest';
import { performance } from 'node:perf_hooks';
import { Mat4, Vec3 } from '@molstar/core/math/linear-algebra';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { SyncRuntimeContext } from '@molstar/core/task/execution/synchronous';
import fs from 'node:fs';
import path from 'node:path';
import { CIF } from '@molstar/io/reader/cif';
import { trajectoryFromMmCIF } from '@molstar/model/formats/structure/mmcif';
import { Structure } from '@molstar/model/model/structure';
import { UniformColorThemeProvider } from '@molstar/graphics/theme/color/uniform';
import { PhysicalSizeThemeProvider } from '@molstar/graphics/theme/size/physical';
import type { MeshValues } from '@molstar/graphics/gl/renderable/mesh';
import { BlobSurfaceMeshParams, BlobSurfaceMeshVisual } from '../../blob-surface-mesh.js';

function placement(i: number) {
  return Mat4.fromTranslation(Mat4(), Vec3.create((i % 32) * 120, (Math.floor(i / 32) % 32) * 120, Math.floor(i / 1024) * 120));
}

async function fixture(name: string, copies: number) {
  const data = fs.readFileSync(path.resolve(import.meta.dirname, '../../../../../../../../data/examples', name), 'utf8');
  const parsed = await CIF.parse(data).run();
  if (parsed.isError) throw new Error(parsed.message);
  const model = (await trajectoryFromMmCIF(parsed.result.blocks[0], parsed.result).run()).representative;
  return Structure.instances(Structure.ofModel(model), Array.from({length: copies}, (_, i) => placement(i)));
}

it('records real CPU visual update and no-op timings', async () => {
  for (const name of ['1crn.cif','1cbs_updated.cif']) for (const copies of [4,64]) {
    const resolution = 2;
    const structure = await fixture(name, copies);
    const group = [...structure.unitSymmetryGroups].sort((a,b)=>b.units[0].elements.length-a.units[0].elements.length)[0];
    const atoms = group.units[0].elements.length;
    expect(atoms).toBeGreaterThan(100);
    expect(group.units.length).toBe(copies);
    const theme = {
      color: UniformColorThemeProvider.factory({structure}, UniformColorThemeProvider.defaultValues),
      size: PhysicalSizeThemeProvider.factory({structure}, PhysicalSizeThemeProvider.defaultValues),
    };
    const visual = BlobSurfaceMeshVisual(-1);
    const common = {...PD.getDefaultValues(BlobSurfaceMeshParams), blobSize:20, resolution, adjustResolution:false, tryUseGpu:false, cellSize:10, batchSize:40};
    const update = (radiusOffset: number) => visual.createOrUpdate({runtime:SyncRuntimeContext}, theme, {...common, radiusOffset}, {structure, group});
    try {
      await update(0);
      const values = visual.renderObject!.values as MeshValues;
      const samples = {growth:[] as number[], shrink:[] as number[], noop:[] as number[]};
      const radii = [values.invariantBoundingSphere.ref.value.radius];
      const firstVersion = values.instanceGrid.ref.version;
      let changes = 0;
      for(let i=0;i<12;i++) {
        for(const [offset,key] of [[1,'growth'],[1,'noop'],[0,'shrink']] as const) {
          const version = values.instanceGrid.ref.version;
          const start = performance.now();
          await update(offset);
          const elapsed = performance.now()-start;
          if(key==='noop') expect(values.instanceGrid.ref.version).toBe(version);
          if(values.instanceGrid.ref.version !== version) changes++;
          if(i>=4) samples[key].push(elapsed);
          if(i===0) radii.push(values.invariantBoundingSphere.ref.value.radius);
        }
      }
      expect(values.instanceCount.ref.value).toBe(copies);
      console.log('CPU043AC', JSON.stringify({kind:'visual',name,atoms,copies,resolution,firstVersion,changes,radii,vertices:values.uVertexCount.ref.value,samples}));
    } finally { visual.destroy(); }
  }
}, 180000);

