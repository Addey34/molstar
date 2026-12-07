/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CIF } from '@molstar/io/reader/cif';
import { trajectoryFromMmCIF } from '@molstar/model/formats/structure/mmcif';
import { Structure } from '@molstar/model/model/structure';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { PhysicalSizeThemeProvider } from '@molstar/graphics/theme/size/physical';
import { computeStructureGaussianDensity, GaussianDensityParams } from '@molstar/graphics/repr/structure/visual/util/gaussian';
import { computeMarchingCubesMesh } from '@molstar/graphics/geo/util/marching-cubes/algorithm';

const hash = (a: ArrayBufferView) => createHash('sha256').update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)).digest('hex');
const files = ['1cbs_updated.cif', '7qpd.fw2.cif'];
const load = async (file: string) => {
  const input = readFileSync(new URL('../../../data/examples/' + file, import.meta.url), 'utf8');
  const parsed = await CIF.parse(input).run();
  if (parsed.isError) throw new Error(parsed.message);
  const trajectory = await trajectoryFromMmCIF(parsed.result.blocks[0]).run();
  return Structure.ofModel(trajectory.representative);
};
describe('Gaussian pruning real structure benchmark', { tags: ['heavy'] }, () => {
  for (const file of files) for (const resolution of [1, 0.5]) {
    it(file + ' res ' + resolution, { timeout: 120_000 }, async () => {
      const structure = await load(file);
      const sizeTheme = PhysicalSizeThemeProvider.factory(
        { structure }, PD.getDefaultValues(PhysicalSizeThemeProvider.getParams({ structure })),
      );
      const props = { ...PD.getDefaultValues(GaussianDensityParams), resolution };
      const run = async () => {
        const start = performance.now();
        const density = await computeStructureGaussianDensity(structure, sizeTheme, props).run();
        const densityMs = performance.now() - start;
        const meshStart = performance.now();
        const mesh = await computeMarchingCubesMesh({
          isoLevel: Math.exp(-props.smoothness) / density.radiusFactor,
          scalarField: density.field, idField: density.idField,
        }).run();
        const meshMs = performance.now() - meshStart;
        const signature = {
          dims: Array.from(density.field.space.dimensions),
          transform: Array.from(density.transform),
          resolution: density.resolution,
          maxRadius: density.maxRadius,
          radiusFactor: density.radiusFactor,
          field: hash(density.field.data as Float32Array),
          ids: hash(density.idField.data as Float32Array),
          vertexCount: mesh.vertexCount, triangleCount: mesh.triangleCount,
          vertices: hash(mesh.vertexBuffer.ref.value.subarray(0, mesh.vertexCount * 3)),
          normals: hash(mesh.normalBuffer.ref.value.subarray(0, mesh.vertexCount * 3)),
          groups: hash(mesh.groupBuffer.ref.value.subarray(0, mesh.vertexCount)),
          indices: hash(mesh.indexBuffer.ref.value.subarray(0, mesh.triangleCount * 3)),
        };
        expect(mesh.vertexCount).toBeGreaterThan(0);
        expect(mesh.triangleCount).toBeGreaterThan(0);
        return { densityMs, meshMs, signature };
      };
      const reference = await run();
      const warmup = await run();
      expect(warmup.signature).toEqual(reference.signature);
      const rows = [];
      for (let i = 0; i < 4; i++) {
        const result = await run();
        expect(result.signature).toEqual(reference.signature);
        rows.push({ densityMs: result.densityMs, meshMs: result.meshMs });
      }
      console.log('LAB gaussian042 row', JSON.stringify({
        file, resolution, atoms: structure.elementCount, signature: reference.signature, rows,
      }));
    });
  }
});
