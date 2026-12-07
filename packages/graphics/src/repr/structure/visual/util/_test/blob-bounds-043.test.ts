/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G.
 */
import { describe, expect, it } from 'vitest';
import { OrderedSet } from '@molstar/core/data/int/ordered-set';
import { Sphere3D } from '@molstar/core/math/geometry';
import { getBoundary } from '@molstar/core/math/geometry/boundary';
import { computeBlobSurface, DefaultBlobSurfaceProps, fitBlobs } from '@molstar/core/math/geometry/blob-surface';
import { RuntimeContext } from '@molstar/core/task';
import { Mesh } from '@molstar/graphics/geo/geometry/mesh/mesh';
import { computeMarchingCubesMesh } from '@molstar/graphics/geo/util/marching-cubes/algorithm';
import { getBlobSurfaceBoundingSphere } from '../blob-surface.js';

describe('lab 043-A sparse ellipsoid bounds', { tags: ['heavy'] }, () => {
  for (const blobSize of [8, 30, 60]) {
    for (const gapFraction of [0.25, 0.6, 0.9]) {
      for (const method of ['grid', 'clustering'] as const) {
        it(`${blobSize} / ${gapFraction} / ${method}`, async () => {
          const gap = blobSize * gapFraction;
          const position = {
            indices: OrderedSet.ofBounds(0, 2),
            x: Float32Array.of(0, gap),
            y: Float32Array.of(0, 0),
            z: Float32Array.of(0, 0),
          };
          const boundary = getBoundary(position);
          const props = {
            ...DefaultBlobSurfaceProps, blobSize, method, shape: 'ellipsoid' as const,
            resolution: 0.5, smoothness: 1.5, radiusOffset: 0,
          };
          const radius = () => 1.7;
          const ctx = RuntimeContext.Synchronous;
          const { blobs } = await fitBlobs(ctx, position, boundary, radius, props);
          const data = await computeBlobSurface(ctx, position, boundary, radius, props);
          const mesh = await computeMarchingCubesMesh({
            isoLevel: Math.exp(-props.smoothness) / data.radiusFactor,
            scalarField: data.field, idField: data.idField,
          }).run();
          Mesh.transform(mesh, data.transform);
          const heuristic = getBlobSurfaceBoundingSphere(Sphere3D(), boundary.sphere, 1.7, props, data.resolution);
          const c = heuristic.center;
          let farthest = 0;
          let outside = 0;
          const v = mesh.vertexBuffer.ref.value;
          for (let i = 0; i < mesh.vertexCount; ++i) {
            const d = Math.hypot(v[3*i]-c[0], v[3*i+1]-c[1], v[3*i+2]-c[2]);
            expect(Number.isFinite(d)).toBe(true);
            farthest = Math.max(farthest, d);
            if (d > heuristic.radius + 1e-5) outside++;
          }
          // Every nonzero density sample is inside at least one blob's cutoff support.
          // An edge crossing the positive isovalue is within one cell edge of such a sample.
          // Use the full cutoff (2x axis), not an assumption about the number of overlaps.
          let support = 0;
          for (const b of blobs) {
            if (b.kind !== 'ellipsoid') throw new Error('unexpected shape');
            const extent = Math.max(b.a0,b.a1,b.a2);
            support = Math.max(support, Math.hypot(b.center[0]-c[0], b.center[1]-c[1], b.center[2]-c[2]) + 2 * extent);
          }
          support += data.resolution;
          expect(mesh.vertexCount).toBeGreaterThan(0);
          expect(farthest).toBeLessThanOrEqual(support + 1e-4);
          console.log('LAB blob043 row', JSON.stringify({
            blobSize, gapFraction, method, blobs: blobs.length,
            vertices: mesh.vertexCount, triangles: mesh.triangleCount,
            atomRadius: boundary.sphere.radius, heuristic: heuristic.radius,
            farthest, outside, support, excess: farthest - heuristic.radius,
          }));
        }, 120_000);
      }
    }
  }
});
