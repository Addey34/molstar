/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

import { describe, expect, it } from 'vitest';
import { Mat4 } from '@molstar/core/math/linear-algebra';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { SyncRuntimeContext } from '@molstar/core/task/execution/synchronous';
import { parsePDB } from '@molstar/io/reader/pdb/parser';
import { trajectoryFromPDB } from '@molstar/model/formats/structure/pdb';
import { Structure } from '@molstar/model/model/structure';
import { UniformColorThemeProvider } from '@molstar/graphics/theme/color/uniform';
import { PhysicalSizeThemeProvider } from '@molstar/graphics/theme/size/physical';
import { calculateTransformBoundingSphere } from '@molstar/graphics/gl/renderable/util';
import type { MeshValues } from '@molstar/graphics/gl/renderable/mesh';
import {
  BlobSurfaceMeshParams,
  BlobSurfaceMeshVisual,
  StructureBlobSurfaceMeshParams,
  StructureBlobSurfaceMeshVisual,
} from '../../blob-surface-mesh.js';

async function pair() {
  const atom = (i: number, x: number) =>
    `ATOM  ${String(i).padStart(5)}  CA  ALA A${String(i).padStart(4)}    ${x.toFixed(3).padStart(8)}   0.000   0.000  1.00  0.00           C`;
  const parsed = await parsePDB(atom(1, 0) + '\n' + atom(2, 54) + '\nEND\n').run();
  if (parsed.isError) throw new Error(parsed.message);
  const trajectory = await trajectoryFromPDB(parsed.result).run();
  return Structure.ofModel(trajectory.representative);
}

describe('blob surface visual bounds', () => {
  for (const kind of ['unit', 'structure'] as const) {
    it(`contains extracted vertices across ${kind} visual updates`, async () => {
      const structure = await pair();
      expect(structure.elementCount).toBe(2);
      const theme = {
        color: UniformColorThemeProvider.factory({ structure }, UniformColorThemeProvider.defaultValues),
        size: PhysicalSizeThemeProvider.factory({ structure }, PhysicalSizeThemeProvider.defaultValues),
      };
      const ctx = { runtime: SyncRuntimeContext };
      const unitVisual = kind === 'unit' ? BlobSurfaceMeshVisual(-1) : undefined;
      const structureVisual = kind === 'structure' ? StructureBlobSurfaceMeshVisual(-1) : undefined;
      try {
        for (const radiusOffset of [0, 1, 0]) {
          const common = { blobSize: 60, radiusOffset, resolution: 3, adjustResolution: false, tryUseGpu: false };
          if (unitVisual) {
            await unitVisual.createOrUpdate(
              ctx,
              theme,
              { ...PD.getDefaultValues(BlobSurfaceMeshParams), ...common },
              { structure, group: structure.unitSymmetryGroups[0] },
            );
          } else {
            await structureVisual!.createOrUpdate(
              ctx,
              theme,
              { ...PD.getDefaultValues(StructureBlobSurfaceMeshParams), ...common },
              structure,
            );
          }
          const object = (unitVisual ?? structureVisual)!.renderObject!;
          expect(object.type).toBe('mesh');
          const values = object.values as MeshValues;
          const positions = values.aPosition.ref.value;
          const count = values.uVertexCount.ref.value;
          const sphere = values.invariantBoundingSphere.ref.value;
          expect(count).toBeGreaterThan(0);
          const transforms = new Float32Array(4 * 16);
          for (let j = 0; j < 4; ++j) {
            const m = Mat4.identity();
            const angle = (j * Math.PI) / 3;
            m[0] = Math.cos(angle);
            m[1] = Math.sin(angle);
            m[4] = -Math.sin(angle);
            m[5] = Math.cos(angle);
            m[12] = j * 7;
            m[13] = -j * 3;
            m[14] = j * 2;
            Mat4.toArray(m, transforms, j * 16);
          }
          const combined = calculateTransformBoundingSphere(sphere, transforms, 4, 0);
          let outside = 0;
          for (let i = 0; i < count; ++i) {
            const x = positions[3 * i];
            const y = positions[3 * i + 1];
            const z = positions[3 * i + 2];
            outside += Number(
              Math.hypot(x - sphere.center[0], y - sphere.center[1], z - sphere.center[2]) > sphere.radius + 1e-4,
            );
            for (let j = 0; j < 4; ++j) {
              const m = j * 16;
              const xx = transforms[m] * x + transforms[m + 4] * y + transforms[m + 12];
              const yy = transforms[m + 1] * x + transforms[m + 5] * y + transforms[m + 13];
              const zz = z + transforms[m + 14];
              outside += Number(
                Math.hypot(xx - combined.center[0], yy - combined.center[1], zz - combined.center[2]) >
                  combined.radius + 1e-4,
              );
            }
          }
          expect(outside, 'extracted vertices outside render bounds').toBe(0);
        }
      } finally {
        unitVisual?.destroy();
        structureVisual?.destroy();
      }
    });
  }
});
