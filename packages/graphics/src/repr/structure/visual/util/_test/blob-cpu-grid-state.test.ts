/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

import { describe, expect, it } from 'vitest';
import { Sphere3D } from '@molstar/core/math/geometry/primitives/sphere3d';
import { Mesh } from '@molstar/graphics/geo/geometry/mesh/mesh';
import { UnitsVisual } from '../../../units-visual.js';
import { Mat4, Vec3 } from '@molstar/core/math/linear-algebra';
import { Interval } from '@molstar/core/data/int';
import { MarkerAction } from '@molstar/core/util/marker-action';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { SyncRuntimeContext } from '@molstar/core/task/execution/synchronous';
import { parsePDB } from '@molstar/io/reader/pdb/parser';
import { trajectoryFromPDB } from '@molstar/model/formats/structure/pdb';
import { Structure, StructureElement } from '@molstar/model/model/structure';
import { UniformColorThemeProvider } from '@molstar/graphics/theme/color/uniform';
import { PhysicalSizeThemeProvider } from '@molstar/graphics/theme/size/physical';
import type { MeshValues } from '@molstar/graphics/gl/renderable/mesh';
import { BlobSurfaceMeshParams, BlobSurfaceMeshVisual } from '../../blob-surface-mesh.js';

async function fixture() {
  const atom = (i: number, x: number) =>
    `ATOM  ${String(i).padStart(5)}  CA  ALA A${String(i).padStart(4)}    ${x.toFixed(3).padStart(8)}   0.000   0.000  1.00  0.00           C`;
  const parsed = await parsePDB(atom(1, 0) + '\n' + atom(2, 54) + '\nEND\n').run();
  if (parsed.isError) throw new Error(parsed.message);
  const trajectory = await trajectoryFromPDB(parsed.result).run();
  const base = Structure.ofModel(trajectory.representative);
  const copies = [0, 360, 120, 240].map(x => Mat4.fromTranslation(Mat4(), Vec3.create(x, x / 10, 0)));
  return Structure.instances(base, copies);
}

function byId(values: MeshValues) {
  const n = values.instanceCount.ref.value;
  const ids = values.aInstance.ref.value;
  const m = values.aTransform.ref.value;
  return Array.from({ length: n }, (_, j) => ({ id: ids[j], matrix: Array.from(m.subarray(j * 16, j * 16 + 16)) }))
    .sort((a, b) => a.id - b.id);
}

describe('CPU blob grid state across center-only geometry updates', () => {
  for (const moved of [false, true]) {
    it(`keeps instance identity, picking and markers (${moved ? 'with extra transforms' : 'base transforms'})`, async () => {
      const structure = await fixture();
      const group = structure.unitSymmetryGroups[0];
      expect(group.units.length).toBe(4);
      const theme = {
        color: UniformColorThemeProvider.factory({ structure }, UniformColorThemeProvider.defaultValues),
        size: PhysicalSizeThemeProvider.factory({ structure }, PhysicalSizeThemeProvider.defaultValues),
      };
      const builder = BlobSurfaceMeshVisual(-1).builder!;
      // Synthetic center-only geometry change using the real CPU Blob extractor and visual update path.
      const visual = UnitsVisual({
        ...builder,
        createGeometry: async (ctx, unit, structure, theme, props, geometry) => {
          const mesh = await builder.createGeometry(ctx, unit, structure, theme, { ...props, radiusOffset: 0 }, geometry) as Mesh;
          const sphere = Sphere3D.clone(mesh.boundingSphere);
          const shift = Vec3.create(props.radiusOffset * 2, 0, 0);
          Mesh.transform(mesh, Mat4.fromTranslation(Mat4(), shift));
          Vec3.add(sphere.center, sphere.center, shift);
          mesh.setBoundingSphere(sphere);
          return mesh;
        },
      }, -1);
      const common = { ...PD.getDefaultValues(BlobSurfaceMeshParams), blobSize: 60, resolution: 3,
        adjustResolution: false, tryUseGpu: false, cellSize: 10, batchSize: 40 };
      const update = (radiusOffset: number) => visual.createOrUpdate(
        { runtime: SyncRuntimeContext }, theme, { ...common, radiusOffset }, { structure, group });
      try {
        await update(0);
        const object = visual.renderObject!;
        const values = object.values as MeshValues;
        if (moved) {
          const extra = new Float32Array(64);
          for (let j = 0; j < 4; j++) Mat4.toArray(Mat4.fromTranslation(Mat4(), Vec3.create(0, j * 23, j * 7)), extra, j * 16);
          visual.setTransform(Mat4.fromTranslation(Mat4(), Vec3.create(19, -31, 11)), extra);
        }
        const loci = StructureElement.Loci(structure, [{ unit: group.units[2], indices: Interval.ofLength(group.units[2].elements.length) }]);
        expect(visual.mark(loci, MarkerAction.Select)).toBe(true);
        const markerCount = values.uGroupCount.ref.value * 4;
        const markers = Array.from(values.tMarker.ref.value.array.subarray(0, markerCount));
        expect(markers.some(v => v !== 0)).toBe(true);
        const transforms = byId(values);
        expect(transforms.map(t => t.id)).toEqual([0,1,2,3]);
        const startVersion = values.instanceGrid.ref.version;
        for (const offset of [0, 10, 10, 0, 0]) {
          const previous = values.instanceGrid.ref.version;
          const previousRadius = values.invariantBoundingSphere.ref.value.radius;
          const previousCenter = [...values.invariantBoundingSphere.ref.value.center];
          await update(offset);
          expect(visual.renderObject).toBe(object);
          expect(byId(values)).toEqual(transforms);
          expect(Array.from(values.tMarker.ref.value.array.subarray(0, markerCount))).toEqual(markers);
          expect(values.hasExtraTransform.ref.value).toBe(moved);
          for (let j = 0; j < 4; j++) {
            const picked = visual.getLoci({ objectId: object.id, instanceId: j, groupId: 0 });
            expect(StructureElement.Loci.is(picked)).toBe(true);
            if (StructureElement.Loci.is(picked)) expect(picked.elements[0].unit.id).toBe(group.units[j].id);
          }
          const radius = values.invariantBoundingSphere.ref.value.radius;
          expect(radius).toBe(previousRadius);
          const center = values.invariantBoundingSphere.ref.value.center;
          expect(center[0]).toBe(27 + offset * 2);
          const changed = center.some((v, j) => v !== previousCenter[j]);
          const grid = values.instanceGrid.ref.value;
          const minimum = Math.min(...Array.from({ length: grid.cellCount }, (_, j) => grid.cellSpheres[j * 4 + 3]));
          let maxCenterError = 0;
          for (let c = 0; c < grid.cellCount; c++) {
            expect(grid.cellOffsets[c+1]-grid.cellOffsets[c]).toBe(1);
            const j = grid.cellOffsets[c];
            const matrix = Mat4.fromArray(Mat4(), values.aTransform.ref.value, j*16);
            const expected = Vec3.transformMat4(Vec3(), center, matrix);
            maxCenterError = Math.max(maxCenterError, Vec3.distance(expected, Vec3.fromArray(Vec3(), grid.cellSpheres, c*4)));
          }
          const row = { moved, offset, previous, version: values.instanceGrid.ref.version, changed, radius, minimum, center, maxCenterError };
          console.log('CPU043Y', JSON.stringify(row));
          expect(maxCenterError).toBeLessThan(1e-4);
          expect(grid.cellCount).toBeGreaterThan(1);
          // Each cell must at least include its invariant sphere (all transforms here are rigid).
          expect(minimum + 1e-4).toBeGreaterThanOrEqual(radius);
          expect(values.instanceGrid.ref.version > previous).toBe(changed);
        }
        expect(values.instanceGrid.ref.version).toBe(startVersion + 2);
      } finally {
        visual.destroy();
      }
    });
  }
});
