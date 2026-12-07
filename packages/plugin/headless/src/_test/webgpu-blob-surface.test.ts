/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Alexander Rose <alexander.rose@weirdbyte.de>
 */

import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { calculateTransformBoundingSphere } from '@molstar/graphics/gl/renderable/util';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Box3D } from '@molstar/core/math/geometry/primitives/box3d';
import { Sphere3D } from '@molstar/core/math/geometry/primitives/sphere3d';
import { Mat4, Vec3 } from '@molstar/core/math/linear-algebra';
import { SyncRuntimeContext } from '@molstar/core/task/execution/synchronous';
import { setTimingMode } from '@molstar/core/util/debug';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { Mesh } from '@molstar/graphics/geo/geometry/mesh/mesh';
import { computeMarchingCubesMesh } from '@molstar/graphics/geo/util/marching-cubes/algorithm';
import type { GraphicsContext } from '@molstar/graphics/gl/context';
import type { TimerResult } from '@molstar/graphics/gl/timer';
import type { WebGPUContext } from '@molstar/graphics/gl/webgpu/context';
import { asWebGPUStorageBuffer } from '@molstar/graphics/gl/webgpu/compute';
import { TextureMesh } from '@molstar/graphics/geo/geometry/texture-mesh/texture-mesh';
import { createTransform } from '@molstar/graphics/geo/geometry/transform-data';
import { Color } from '@molstar/core/util/color';
import { openComputeBatch } from '@molstar/graphics/gl/compute/batch';
import { getBlobShMaxDegree } from '@molstar/graphics/gl/compute/blob-surface';
import { getScratchBuffer, releaseScratchBuffers, ScratchIdleMs } from '@molstar/graphics/gl/compute/scratch';
import { UnitsRepresentation } from '@molstar/graphics/repr/structure/units-representation';
import {
  BlobSurfaceMeshParams,
  BlobSurfaceVisual,
  createBlobSurfaceMesh,
  createStructureBlobSurfaceMesh,
  createBlobSurfaceTextureMesh,
  createStructureBlobSurfaceTextureMesh,
  getBlobSurfaceGpuFallbackReason,
  StructureBlobSurfaceMeshParams,
} from '@molstar/graphics/repr/structure/visual/blob-surface-mesh';
import {
  computeStructureBlobSurface,
  computeUnitBlobSurface,
  getBlobSurfaceBoundingSphere,
} from '@molstar/graphics/repr/structure/visual/util/blob-surface';
import { setLabAwaitBlobBounds, type BlobSurfaceMeta } from '@molstar/graphics/repr/structure/visual/util/blob-surface-gpu';
import type { TextureMeshValues } from '@molstar/graphics/gl/renderable/texture-mesh';
import { ArenaSurface } from '@molstar/graphics/geo/geometry/arena-surface';
import { getMergedMembers, isMergedRenderObject } from '@molstar/graphics/gl/render-object';
import { Theme } from '@molstar/graphics/theme/theme';
import { PhysicalSizeThemeProvider } from '@molstar/graphics/theme/size/physical';
import { Structure, type Unit } from '@molstar/model/model/structure';
import type { PluginContext } from '@molstar/plugin/context';
import { DefaultPluginSpec } from '@molstar/plugin/default-spec';
import { createWebGPUPlugin } from './webgpu-plugin.js';
import { WebGPU } from './webgpu-module.js';


/** Lab only: reduce distances of drawn indexed vertices directly from the packed arena. */
async function labReduceRadius(graphics: GraphicsContext, mesh: TextureMesh, center: Vec3, count: number) {
  const compute = graphics.compute!;
  const device = (graphics as WebGPUContext).device;
  const shader = device.createShaderModule({ code: /* wgsl */ `
@group(0) @binding(0) var<storage, read> table: array<u32>;
@group(0) @binding(1) var<storage, read> vertices: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<u32>;
@group(0) @binding(3) var<storage, read> params: array<u32>;
@group(0) @binding(4) var<storage, read_write> result: atomic<u32>;
var<workgroup> maxima: array<f32,64>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3<u32>, @builtin(local_invocation_index) lane: u32,
        @builtin(num_workgroups) groups: vec3<u32>) {
  let base=params[0]; let count=params[1];
  let c=vec3<f32>(bitcast<f32>(params[2]),bitcast<f32>(params[3]),bitcast<f32>(params[4]));
  let minP=vec3<f32>(bitcast<f32>(table[base+4u]),bitcast<f32>(table[base+5u]),bitcast<f32>(table[base+6u]));
  let step=vec3<f32>(bitcast<f32>(table[base+7u]),bitcast<f32>(table[base+8u]),bitcast<f32>(table[base+9u]));
  let first=table[base+11u]*3u;
  var m=0.0;
  for(var i=id.x;i<count;i+=groups.x*64u) {
    let v=triangles[first+i]*3u;
    let a=vertices[v]; let b=vertices[v+1u];
    let q=vec3<f32>(f32(a&65535u),f32(a>>16u),f32(b&65535u));
    let delta=minP+q*step-c;
    m=max(m,dot(delta,delta));
  }
  maxima[lane]=m;
  workgroupBarrier();
  for(var stride=32u;stride>0u;stride>>=1u) {
    if(lane<stride) { maxima[lane]=max(maxima[lane],maxima[lane+stride]); }
    workgroupBarrier();
  }
  if(lane==0u) { atomicMax(&result,bitcast<u32>(maxima[0])); }
}
` });
  const pipeline = device.createComputePipeline({ layout:'auto',compute:{module:shader,entryPoint:'main'} });
  const params=compute.createBuffer(20,'lab radius parameters');
  const result=compute.createBuffer(4,'lab radius scalar');
  try {
    const words=new Uint32Array(5);
    words[0]=mesh.arena.tableBase.ref.value; words[1]=count;
    new Float32Array(words.buffer).set(center,2);
    params.write(words); result.write(new Uint32Array(1));
    const buffers=[mesh.arena.table.ref.value!,mesh.arena.vertices.ref.value!,mesh.arena.triangles.ref.value!,params,result];
    const bindGroup=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:buffers.map((b,binding)=>({binding,resource:{buffer:asWebGPUStorageBuffer(b).getGPUBuffer()}}))});
    compute.submit();
    const encoder=device.createCommandEncoder();
    const pass=encoder.beginComputePass();
    pass.setPipeline(pipeline);pass.setBindGroup(0,bindGroup);
    pass.dispatchWorkgroups(Math.max(1,Math.min(65535,Math.ceil(count/64))));
    pass.end();device.queue.submit([encoder.finish()]);
    return Math.sqrt(new Float32Array(await result.readAsync())[0]);
  } finally { params.destroy(); result.destroy(); }
}

type Props = PD.Values<typeof StructureBlobSurfaceMeshParams>;

/** 1cbs in a WebGPU plugin, its graphics and its physical size theme */
async function load1cbs() {
  const plugin = await createWebGPUPlugin(DefaultPluginSpec(), { width: 16, height: 16 });
  await plugin.init();
  const graphics = plugin.canvas3d!.graphics as GraphicsContext;
  const file = path.resolve(import.meta.dirname, '../../../../../data/examples/1cbs_updated.cif');
  const data = await plugin.builders.data.rawData({ data: fs.readFileSync(file, 'utf8'), label: '1cbs' });
  const trajectory = await plugin.builders.structure.parseTrajectory(data, 'mmcif');
  const model = await plugin.builders.structure.createModel(trajectory);
  const structure = (await plugin.builders.structure.createStructure(model)).data as Structure;
  return { plugin, graphics, structure };
}

/**
 * `count` atoms in a ball (a spiral, about 3 Å apart, `spread` times that), as PDB lines of chain `chain` at `x`: with
 * `pairs` a residue of two (CA, CB: its trace every other atom), else a CA each
 */
function ballPdb(chain: string, count: number, x: number, pairs: boolean, serial: number, spread: number) {
  const f = (v: number) => v.toFixed(3).padStart(8);
  const lines: string[] = [];
  const radius = 3 * spread * Math.cbrt(count);
  for (let i = 0; i < count; ++i) {
    const r = radius * Math.cbrt((i + 0.5) / count);
    const z = 1 - (2 * (i + 0.5)) / count;
    const a = i * 2.399963;
    const h = Math.sqrt(1 - z * z);
    const name = pairs && i % 2 === 1 ? 'CB' : 'CA';
    const residue = String((pairs ? Math.floor(i / 2) : i) + 1).padStart(4);
    const n = String(serial + i).padStart(5);
    const p = [x + r * h * Math.cos(a), r * h * Math.sin(a), r * z];
    lines.push(`ATOM  ${n}  ${name}  ALA ${chain}${residue}    ${f(p[0])}${f(p[1])}${f(p[2])}  1.00  0.00           C`);
  }
  return lines;
}

/** Chains of balls 120 Å apart (`counts`, every other of residues of two) in a WebGPU plugin, and its graphics */
async function loadChains(counts: readonly number[]) {
  const plugin = await createWebGPUPlugin(DefaultPluginSpec(), { width: 16, height: 16 });
  await plugin.init();
  const graphics = plugin.canvas3d!.graphics as GraphicsContext;
  const structure = await chainsStructure(plugin, counts);
  return { plugin, graphics, structure };
}

/** The structure of `loadChains`' balls, each `spreads` times as far apart where given */
async function chainsStructure(plugin: PluginContext, counts: readonly number[], spreads?: readonly number[]) {
  const lines: string[] = [];
  counts.forEach((count, c) => {
    const chain = String.fromCharCode(65 + c);
    lines.push(...ballPdb(chain, count, c * 120, c % 2 === 0, lines.length + 1, spreads?.[c] ?? 1));
  });
  const data = await plugin.builders.data.rawData({ data: `${lines.join('\n')}\nEND\n`, label: 'balls' });
  const trajectory = await plugin.builders.structure.parseTrajectory(data, 'pdb');
  const model = await plugin.builders.structure.createModel(trajectory);
  return (await plugin.builders.structure.createStructure(model)).data as Structure;
}

const physicalSize = (structure: Structure) =>
  PhysicalSizeThemeProvider.factory({ structure }, PhysicalSizeThemeProvider.defaultValues);

/**
 * The structure's blob surface on the GPU (into `textureMesh` where given) and on the CPU
 * (`computeStructureBlobSurface`, its marching cubes), as `measure`
 */
async function compare(
  graphics: GraphicsContext,
  structure: Structure,
  props: Props,
  textureMesh?: TextureMesh,
  size = physicalSize(structure),
) {
  const theme = { size } as Theme;
  const mesh = await createStructureBlobSurfaceTextureMesh(
    { runtime: SyncRuntimeContext, graphics },
    structure,
    theme,
    props,
    textureMesh,
  );
  const cpu = await computeStructureBlobSurface(structure, size, props).run();
  return { ...(await measure(graphics, mesh, cpu, props, structure.elementCount, structure.boundary.sphere)), size };
}

/**
 * The units' blob surfaces on the GPU, in one batch (`openComputeBatch`, into `meshes` where given) or each alone, and
 * on the CPU (`computeUnitBlobSurface`), as `measure`; `submits` the compute submits while the GPU's were made (a stack
 * of units its own: their clustering's buffers written after the last's commands)
 */
async function compareUnits(
  graphics: GraphicsContext,
  structure: Structure,
  props: Props,
  batched: boolean,
  meshes?: readonly TextureMesh[],
) {
  const size = physicalSize(structure);
  const ctx = { runtime: SyncRuntimeContext, graphics };
  const create = (unit: Unit, k: number) =>
    createBlobSurfaceTextureMesh(ctx, unit, structure, { size } as Theme, props, meshes?.[k]);
  let created: TextureMesh[];
  const submit = vi.spyOn(graphics.compute!, 'submit');
  if (batched) {
    const scope = openComputeBatch(graphics.compute!);
    const all = structure.units.map(create);
    scope.close();
    created = await Promise.all(all);
  } else {
    created = [];
    for (let k = 0; k < structure.units.length; ++k) created.push(await create(structure.units[k], k));
  }
  const submits = submit.mock.calls.length;
  submit.mockRestore();
  const results = [];
  for (let k = 0; k < structure.units.length; ++k) {
    const unit = structure.units[k];
    const cpu = await computeUnitBlobSurface(structure, unit, size, props).run();
    results.push(await measure(graphics, created[k], cpu, props, unit.elements.length, unit.boundary.sphere));
  }
  return Object.assign(results, { submits });
}

/**
 * A blob surface on the GPU (`mesh`, once extracted) against the CPU's field (`cpu`, its marching cubes): their
 * triangle counts, each GPU vertex's distance to the nearest CPU vertex (in cells) and whether its group is that
 * vertex's, the GPU's groups all below `groupCount`; its bounding sphere against the CPU's (of `boundary`, the CPU's
 * largest radius and resolution: `sphereOff` the largest difference of its centre's coordinates and its radius) and
 * its vertices outside it
 */
async function measure(
  graphics: GraphicsContext,
  mesh: TextureMesh,
  cpu: Awaited<ReturnType<ReturnType<typeof computeStructureBlobSurface>['run']>>,
  props: Props,
  groupCount: number,
  boundary: Sphere3D,
) {
  await mesh.arena.extracted;
  const gpu = (await mesh.arena.read(graphics.compute!, mesh.vertexCount))!;
  const isoLevel = Math.exp(-props.smoothness) / cpu.radiusFactor;
  const cpuMesh = await computeMarchingCubesMesh({ isoLevel, scalarField: cpu.field, idField: cpu.idField }).run();
  Mesh.transform(cpuMesh, cpu.transform);
  const resolution = Vec3.distance(
    Vec3.transformMat4(Vec3(), Vec3.create(1, 0, 0), cpu.transform),
    Vec3.transformMat4(Vec3(), Vec3.create(0, 0, 0), cpu.transform),
  );

  // the CPU's vertices hashed by cell
  const cv = cpuMesh.vertexBuffer.ref.value;
  const cg = cpuMesh.groupBuffer.ref.value;
  const cells = new Map<string, number[]>();
  const cellOf = (x: number, y: number, z: number) =>
    `${Math.floor(x / resolution)},${Math.floor(y / resolution)},${Math.floor(z / resolution)}`;
  for (let v = 0; v < cpuMesh.vertexCount; ++v) {
    const k = cellOf(cv[3 * v], cv[3 * v + 1], cv[3 * v + 2]);
    const list = cells.get(k);
    if (list) list.push(v);
    else cells.set(k, [v]);
  }
  let distanceSum = 0;
  let maxDistance = 0;
  let sameGroup = 0;
  let ungrouped = 0;
  let outsideSphere = 0;
  const sphere = mesh.boundingSphere;
  // Existing native cases include batched units; independently compare the integrated radius.
  let labReference=0;
  for(let j=0;j<gpu.vertexCount;++j) labReference=Math.max(labReference,Math.hypot(gpu.vertices[j*4]-sphere.center[0],gpu.vertices[j*4+1]-sphere.center[1],gpu.vertices[j*4+2]-sphere.center[2]));
  const labIntegrated=Math.sqrt(mesh.meta.labRadiusSquared as number);
  expect(Number.isFinite(labIntegrated)).toBe(true);
  expect(Math.abs(labIntegrated-labReference)).toBeLessThanOrEqual(1e-3);
  const expected = getBlobSurfaceBoundingSphere(Sphere3D(), boundary, cpu.maxAtomRadius, props, cpu.resolution);
  const sphereOff = Math.max(
    Math.abs(sphere.radius - expected.radius),
    ...[0, 1, 2].map((d) => Math.abs(sphere.center[d] - expected.center[d])),
  );
  for (let i = 0; i < gpu.vertexCount; ++i) {
    const [x, y, z] = [gpu.vertices[4 * i], gpu.vertices[4 * i + 1], gpu.vertices[4 * i + 2]];
    const fromCenter = Math.hypot(x - sphere.center[0], y - sphere.center[1], z - sphere.center[2]);
    if (fromCenter > sphere.radius + 1e-3) outsideSphere++;
    const group = gpu.groups[4 * i] * 65536 + gpu.groups[4 * i + 1] * 256 + gpu.groups[4 * i + 2] - 1;
    if (group < 0 || group >= groupCount) ungrouped++;
    let best = Infinity;
    let bestVertex = -1;
    const [cx, cy, cz] = [x, y, z].map((c) => Math.floor(c / resolution));
    for (let dx = -1; dx <= 1; ++dx) {
      for (let dy = -1; dy <= 1; ++dy) {
        for (let dz = -1; dz <= 1; ++dz) {
          for (const v of cells.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
            const d = Math.hypot(cv[3 * v] - x, cv[3 * v + 1] - y, cv[3 * v + 2] - z);
            if (d < best) {
              best = d;
              bestVertex = v;
            }
          }
        }
      }
    }
    const cellsAway = best / resolution;
    distanceSum += Math.min(cellsAway, 2);
    maxDistance = Math.max(maxDistance, cellsAway);
    if (bestVertex >= 0 && cg[bestVertex] === group) sameGroup++;
  }
  return {
    mesh,
    gpuTriangles: gpu.vertexCount / 3,
    cpuTriangles: cpuMesh.triangleCount,
    meanDistance: distanceSum / gpu.vertexCount,
    maxDistance,
    sameGroup: sameGroup / gpu.vertexCount,
    ungrouped,
    sphereOff,
    outsideSphere,
    foreignSlots: gpu.foreignSlots,
    errors: graphics.takeErrors?.() ?? [],
  };
}

/**
 * The GPU's surface the CPU's: the triangles within 1 %, the vertices on the CPU's within a few hundredths of a cell
 * (the GPU's `exp` against the CPU's `fasterExp`, f32) and all within a cell, the groups the CPU's but where the atoms
 * nearest a blob's centre tie (`minSameGroup`), every vertex of a group
 */
function expectCpuSurface(c: Awaited<ReturnType<typeof measure>>, minSameGroup = 0.98) {
  expect(c.errors).toEqual([]);
  expect(c.cpuTriangles).toBeGreaterThan(1000);
  expect(Math.abs(c.gpuTriangles - c.cpuTriangles) / c.cpuTriangles).toBeLessThan(0.01);
  expect(c.meanDistance).toBeLessThan(0.05);
  expect(c.maxDistance).toBeLessThan(1);
  expect(c.sameGroup).toBeGreaterThan(minSameGroup);
  expect(c.foreignSlots).toBe(0);
  expect(c.ungrouped).toBe(0);
  expect(c.sphereOff).toBeLessThan(1e-4);
  expect(c.outsideSphere).toBe(0);
}

const defaults = (overrides: Partial<Props>): Props => ({
  ...PD.getDefaultValues(StructureBlobSurfaceMeshParams),
  blobSize: 8,
  ...overrides,
});

const Sh6 = { name: 'sphericalHarmonics', params: { degree: 6, regularization: 0.05 } } as const;
const Sh8 = { name: 'sphericalHarmonics', params: { degree: 8, regularization: 0.05 } } as const;
const Sh4 = { name: 'sphericalHarmonics', params: { degree: 4, regularization: 0.05 } } as const;

describe.skipIf(!WebGPU.module)('blob surfaces on WebGPU', () => {
  // a trace's atoms (Cα, 3.8 Å apart) make groups of two at `blobSize` 8: both atoms nearest its centre; spherical
  // harmonics' groups where two blobs' densities near a tie (the GPU's radius from the coefficients, the CPU's a table)
  for (const [name, overrides, minSameGroup, options] of [
    ['grid', { blobMethod: { name: 'grid', params: {} } }, 0.98, {}],
    ['clustering', { blobMethod: { name: 'clustering', params: { iterations: 2 } } }, 0.98, { tags: ['medium'] }],
    ['emeans', { blobMethod: { name: 'emeans', params: { epochs: 2 } } }, 0.98, { tags: ['medium'] }],
    ['grid, trace only', { blobMethod: { name: 'grid', params: {} }, traceOnly: true }, 0.9, { tags: ['medium'] }],
    ['grid, spherical harmonics of degree 6', { blobMethod: { name: 'grid', params: {} }, blobShape: Sh6 }, 0.95, {}],
    [
      'clustering, spherical harmonics of degree 4',
      { blobMethod: { name: 'clustering', params: { iterations: 2 } }, blobShape: Sh4 },
      0.95,
      { tags: ['medium'] },
    ],
  ] as const) {
    it(`extracts a structure's surface as the CPU's marching cubes: 1cbs, ${name}`, options, async () => {
      const { plugin, graphics, structure } = await load1cbs();
      try {
        expectCpuSurface(await compare(graphics, structure, defaults(overrides as Partial<Props>)), minSameGroup);
      } finally {
        plugin.dispose();
      }
    });
  }

  // past the registered kernels' degree 6, kernels generated for it where the device's workgroup memory holds its
  // normal equations (degree 8 in 32 KiB)
  it("extracts a structure's surface as the CPU's marching cubes: 1cbs, spherical harmonics of degree 8", async (ctx) => {
    const { plugin, graphics, structure } = await load1cbs();
    try {
      if (getBlobShMaxDegree(graphics.compute!) < 8) ctx.skip();
      const props = defaults({ blobMethod: { name: 'grid', params: {} }, blobShape: Sh8 });
      expectCpuSurface(await compare(graphics, structure, props), 0.95);
    } finally {
      plugin.dispose();
    }
  });

  // its clustering's, fits' and field's passes timed in a group of their own, the marching cubes' in theirs; where the
  // device has timestamp queries (the timer's source)
  it('times its passes in a group (timing mode)', async () => {
    const { plugin, graphics, structure } = await load1cbs();
    if (!(graphics as WebGPUContext).device.features.has('timestamp-query')) {
      plugin.dispose();
      return;
    }
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    setTimingMode(true);
    try {
      const props = defaults({ blobMethod: { name: 'clustering', params: { iterations: 1 } }, blobShape: Sh4 });
      const theme = { size: physicalSize(structure) } as Theme;
      const mesh = await createStructureBlobSurfaceTextureMesh(
        { runtime: SyncRuntimeContext, graphics },
        structure,
        theme,
        props,
      );
      await mesh.arena.extracted;
      // the timestamps resolved after their submit's work
      const results: TimerResult[] = [];
      const find = (label: string) => results.find((r) => r.label === label);
      for (let i = 0; i < 100 && !(find('computeBlobSurfaceField') && find('extractArenaIsosurface')); ++i) {
        graphics.compute!.submit();
        await new Promise((resolve) => setTimeout(resolve, 10));
        results.push(...graphics.timer.resolve());
      }
      const field = find('computeBlobSurfaceField')!;
      expect(field.children.map((c) => c.label)).toEqual([
        'pass blob grid seeds',
        'pass blob lloyd pass',
        'pass blob fits',
        'pass blob field',
      ]);
      expect(field.gpuElapsed).toBeGreaterThan(0);
      expect(find('extractArenaIsosurface')).toBeDefined();
    } finally {
      setTimingMode(false);
      log.mockRestore();
      plugin.dispose();
    }
  });

  // radii and offset 0: blobs of one atom, or of collinear or coplanar atoms, have a zero semi-axis; the CPU's `q`
  // there is not finite and they add nothing, the GPU's skip them too (no NaN in the field, no vertex of one)
  it('leaves out blobs with a zero semi-axis, as the CPU', async () => {
    const { plugin, graphics, structure } = await load1cbs();
    try {
      const size = { ...physicalSize(structure), size: () => 0 };
      for (const blobShape of [{ name: 'ellipsoid', params: {} } as const, Sh4]) {
        const props = defaults({ blobSize: 3, radiusOffset: 0, blobShape });
        const c = await compare(graphics, structure, props, undefined, size);
        expect(c.errors).toEqual([]);
        const { vertices, vertexCount } = (await c.mesh.arena.read(graphics.compute!, c.mesh.vertexCount))!;
        for (let i = 0; i < 4 * vertexCount; ++i) expect(Number.isFinite(vertices[i])).toBe(true);
        // the ellipsoids' as the CPU's; spherical harmonics of radii 0 a few triangles apart: the CPU's radius table
        // (rows by the blob's size), radii near the clamp making the density steep (the GPU's from the coefficients)
        if (blobShape.name === 'ellipsoid') expect(c.gpuTriangles).toBe(c.cpuTriangles);
      }
    } finally {
      plugin.dispose();
    }
  });

  // the clustering's buffers (grown to the largest stack) released once no stack ran for a while, as scratch buffers
  it('releases its clustering buffers once idle', async () => {
    const { plugin, graphics, structure } = await load1cbs();
    // the release armed after the extraction: faked from before it
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    try {
      const compute = graphics.compute!;
      const theme = { size: physicalSize(structure) } as Theme;
      const mesh = await createStructureBlobSurfaceTextureMesh(
        { runtime: SyncRuntimeContext, graphics },
        structure,
        theme,
        defaults({}),
      );
      await mesh.arena.extracted;
      await graphics.resources.pending.whenReady();
      // the scratch buffers released first: what drops after is the clustering's
      releaseScratchBuffers(compute);
      const held = compute.getStorageBufferByteCount();
      vi.advanceTimersByTime(ScratchIdleMs + 100);
      // at least its atoms' (16 B each)
      expect(held - compute.getStorageBufferByteCount()).toBeGreaterThanOrEqual(16 * structure.elementCount);
    } finally {
      vi.useRealTimers();
      plugin.dispose();
    }
  });

  // the positions and radii gathered once for its props' changes (the GPU's work alone), again for another structure or
  // filter
  it('keeps its atoms across changes of the blobs, not of the structure or the atoms taken', async () => {
    const { plugin, graphics, structure } = await load1cbs();
    try {
      const props = defaults({ blobMethod: { name: 'grid', params: {} } });
      const first = await compare(graphics, structure, props);
      const atoms = (first.mesh.meta as BlobSurfaceMeta).blobAtoms;
      expect(atoms).toBeDefined();
      const smoother = await compare(graphics, structure, { ...props, smoothness: 1.2, blobSize: 10 }, first.mesh);
      expectCpuSurface(smoother);
      expect((smoother.mesh.meta as BlobSurfaceMeta).blobAtoms).toBe(atoms);
      // the filters and the size theme those kept: the structure alone tells
      const moved = Structure.transform(structure, Mat4.fromTranslation(Mat4(), Vec3.create(5, 0, 0)));
      const other = await compare(graphics, moved, props, first.mesh, first.size);
      expectCpuSurface(other);
      // the geometry the same: its atoms as each extraction left them
      const movedAtoms = (other.mesh.meta as BlobSurfaceMeta).blobAtoms;
      expect(movedAtoms).not.toBe(atoms);
      const trace = await compare(graphics, moved, { ...props, traceOnly: true }, first.mesh, first.size);
      expectCpuSurface(trace, 0.9);
      expect((trace.mesh.meta as BlobSurfaceMeta).blobAtoms).not.toBe(movedAtoms);
    } finally {
      plugin.dispose();
    }
  });

  // its grid then what its last field reached (read back with the count); moved past that, extracted again with the
  // grid its record asks for
  it('extracts again into its geometry, the grid of its last field, and past it', async () => {
    const { plugin, graphics, structure } = await load1cbs();
    try {
      const props = defaults({ blobMethod: { name: 'grid', params: {} } });
      const first = await compare(graphics, structure, props);
      expectCpuSurface(first);
      const again = await compare(graphics, structure, props, first.mesh);
      expectCpuSurface(again);
      expect(again.mesh).toBe(first.mesh);
      expect(again.gpuTriangles).toBe(first.gpuTriangles);
      const moved = Structure.transform(structure, Mat4.fromTranslation(Mat4(), Vec3.create(30, -20, 25)));
      const past = await compare(graphics, moved, props, first.mesh);
      expectCpuSurface(past);
    } finally {
      plugin.dispose();
    }
  });

  // a unit's atoms its segment's, its grid its slab of the stack; a trace's atoms (every other) mapped to the unit's
  // elements
  for (const [traceOnly, options] of [
    [false, {}],
    [true, { tags: ['medium'] }],
  ] as const) {
    it(`extracts a batch's units as each unit's own surface${traceOnly ? ', trace only' : ''}`, options, async () => {
      const { plugin, graphics, structure } = await loadChains([1200, 450, 800]);
      try {
        expect(structure.units.length).toBe(3);
        const props = defaults({ blobMethod: { name: 'grid', params: {} }, traceOnly });
        const batched = await compareUnits(graphics, structure, props, true);
        const alone = await compareUnits(graphics, structure, props, false);
        // one stack: its buffers written once
        expect(batched.submits).toBeLessThan(alone.submits);
        for (let k = 0; k < batched.length; ++k) {
          expectCpuSurface(batched[k], traceOnly ? 0.9 : 0.98);
          expect(batched[k].gpuTriangles).toBe(alone[k].gpuTriangles);
        }
      } finally {
        plugin.dispose();
      }
    });
  }

  // each unit's grid of its last field, in the stack again; a unit's atoms past it (its chain spread: a unit's surface
  // of its model's coordinates, a structure's transform its instances'), extracted again (alone) with its record's
  it("extracts a batch's units again into their geometries, and past their grids", { tags: ['medium'] }, async () => {
    const counts = [1200, 450, 800];
    const { plugin, graphics, structure } = await loadChains(counts);
    try {
      const props = defaults({ blobMethod: { name: 'grid', params: {} } });
      const first = await compareUnits(graphics, structure, props, true);
      const meshes = first.map((c) => c.mesh);
      const again = await compareUnits(graphics, structure, props, true, meshes);
      for (let k = 0; k < again.length; ++k) {
        expectCpuSurface(again[k]);
        expect(again[k].mesh).toBe(meshes[k]);
        expect(again[k].gpuTriangles).toBe(first[k].gpuTriangles);
      }
      const spread = await chainsStructure(plugin, counts, [1, 1.8, 1]);
      const past = await compareUnits(graphics, spread, props, true, meshes);
      // the spread chain's atoms 5.4 Å apart: blobs of two at `blobSize` 8, both nearest its centre (as a trace's; the
      // same alone and fresh)
      past.forEach((c, k) => expectCpuSurface(c, k === 1 ? 0.85 : 0.98));
      expect(past[1].gpuTriangles).toBeGreaterThan(2 * first[1].gpuTriangles);
    } finally {
      plugin.dispose();
    }
  });

  it('lab043m does not publish an older radius after a newer extraction or destruction', async () => {
    const {plugin,graphics,structure}=await loadChains([120]);
    let release=()=>{};
    try {
      const props=defaults({blobMethod:{name:'grid',params:{}}});
      const theme={size:physicalSize(structure)} as Theme;
      const ctx={runtime:SyncRuntimeContext,graphics};
      const make=(offset:number,mesh?:TextureMesh)=>createStructureBlobSurfaceTextureMesh(ctx,structure,theme,{...props,radiusOffset:offset},mesh);
      const mesh=await make(0);
      await mesh.arena.extracted;
      const original=mesh.meta.labRadiusSquared as number;
      expect(Number.isFinite(original)).toBe(true);
      const delay=()=>{
        // Force delayed completion of one real count read, not the GPU work itself.
        const scratch=getScratchBuffer(graphics.compute!,'mc arena counts',1024);
        const read=scratch.readAsync.bind(scratch);
        const gate=new Promise<void>(resolve=>{release=resolve;});
        const spy=vi.spyOn(scratch,'readAsync').mockImplementationOnce(async (...args)=>{
          const data=await read(...args);
          await gate;
          return data;
        });
        return spy;
      };
      const spy=delay();
      await make(0,mesh);
      expect(spy).toHaveBeenCalled();
      const old=mesh.arena.extracted!;
      expect(mesh.meta.labRadiusSquared).toBeUndefined();
      spy.mockRestore();
      await make(1,mesh);
      await mesh.arena.extracted;
      const latest=mesh.meta.labRadiusSquared as number;
      expect(Number.isFinite(latest)).toBe(true);
      expect(latest).not.toBe(original);
      release();
      await old;
      expect(mesh.meta.labRadiusSquared).toBe(latest);
      const spy2=delay();
      await make(0,mesh);
      expect(spy2).toHaveBeenCalled();
      const disposed=mesh.arena.extracted!;
      spy2.mockRestore();
      mesh.arena.destroy();
      release();
      await disposed;
      expect(mesh.meta.labRadiusSquared).toBeUndefined();
      console.log('LAB blob043m lifecycle',JSON.stringify({superseded:true,destroyed:true,original,latest}));
    } finally {release();plugin.dispose();}
  });

  it('lab043n supplies safe finalized spheres to actual GPU representation values', {tags:['medium']}, async () => {
    const {plugin,graphics,structure}=await loadChains([6000,6000]);
    const registries={colorThemeRegistry:plugin.representation.structure.themes.colorThemeRegistry,sizeThemeRegistry:plugin.representation.structure.themes.sizeThemeRegistry};
    const repr=UnitsRepresentation('lab bounds',{graphics,...registries},()=>BlobSurfaceMeshParams as any,BlobSurfaceVisual as any);
    try {
      setLabAwaitBlobBounds(true);
      repr.setTheme(Theme.create(registries,{structure},{colorTheme:{name:'chain-id'},sizeTheme:{name:'physical'}}));
      const props={...PD.getDefaultValues(BlobSurfaceMeshParams),blobSize:8,tryUseGpu:true};
      for (const offset of [0,1,0]) {
        const start=performance.now();
        await repr.createOrUpdate({...props,radiusOffset:offset} as any,structure).run();
        const elapsed=performance.now()-start;
        await graphics.resources.pending.whenReady();
        expect(repr.renderObjects.length).toBeGreaterThan(0);
        const members=repr.renderObjects.flatMap(o=>isMergedRenderObject(o)?getMergedMembers(o):[o]);
        expect(members.length).toBeGreaterThan(0);
        for(const [object,o] of members.entries()) {
          expect(o.type).toBe('texture-mesh');
          const v=o.values as TextureMeshValues;
          const arena=ArenaSurface.fromValues(v)!;
          const data=(await arena.read(graphics.compute!,v.drawCount.ref.value))!;
          expect(data.vertexCount).toBeGreaterThan(0);
          expect(data.foreignSlots).toBe(0);
          const local=v.invariantBoundingSphere.ref.value, world=v.boundingSphere.ref.value;
          const transforms=v.aTransform.ref.value, instances=v.instanceCount.ref.value;
          expect(local.extrema).toBeUndefined();
          expect(instances).toBeGreaterThan(0);
          let outside=0,localOutside=0,maxLocal=0,maxWorld=0;
          for(let j=0;j<data.vertexCount;++j){
            const x=data.vertices[j*4],y=data.vertices[j*4+1],z=data.vertices[j*4+2];
            const d=Math.hypot(x-local.center[0],y-local.center[1],z-local.center[2]);
            maxLocal=Math.max(maxLocal,d);
            localOutside+=Number(d>local.radius+1e-3);
            for(let k=0;k<instances;++k){
              const a=k*16;
              const q=Math.hypot(transforms[a]*x+transforms[a+4]*y+transforms[a+8]*z+transforms[a+12]-world.center[0],
                transforms[a+1]*x+transforms[a+5]*y+transforms[a+9]*z+transforms[a+13]-world.center[1],
                transforms[a+2]*x+transforms[a+6]*y+transforms[a+10]*z+transforms[a+14]-world.center[2]);
              maxWorld=Math.max(maxWorld,q);outside+=Number(q>world.radius+1e-3);
            }
          }
          expect(localOutside).toBe(0);expect(outside).toBe(0);
          const meta=v.meta.ref.value as {labOldRadius?:number;labBoundsFallback?:boolean};
          expect(meta.labBoundsFallback).toBe(false);
          expect(local.radius+1e-6).toBeGreaterThanOrEqual(meta.labOldRadius!);
          console.log('LAB blob043n render',JSON.stringify({offset,object,instances,vertices:data.vertexCount,oldRadius:meta.labOldRadius,localRadius:local.radius,worldRadius:world.radius,maxLocal,maxWorld,localOutside,outside,elapsed}));
        }
      }
      expect(graphics.takeErrors?.()??[]).toEqual([]);
    } finally {setLabAwaitBlobBounds(false);repr.destroy();plugin.dispose();}
  });

  it('lab043o reproduces underbounds in actual texture mesh render values and instance grids', {tags:['medium']}, async () => {
    const {plugin,graphics}=await load1cbs();
    try {
      const row=(i:number,x:number)=>`ATOM  ${String(i).padStart(5)}  CA  ALA A${String(i).padStart(4)}    ${x.toFixed(3).padStart(8)}   0.000   0.000  1.00  0.00           C`;
      const input=await plugin.builders.data.rawData({data:row(1,0)+'\n'+row(2,54)+'\nEND\n',label:'pair-60'});
      const traj=await plugin.builders.structure.parseTrajectory(input,'pdb');
      const model=await plugin.builders.structure.createModel(traj);
      const structure=(await plugin.builders.structure.createStructure(model)).data as Structure;
      expect(structure.elementCount).toBe(2);
      const unit=structure.units[0], theme={size:physicalSize(structure)} as Theme, ctx={runtime:SyncRuntimeContext,graphics};
      let oldFailures=0;
      for(const kind of ['unit','structure'] as const){
        for(const offset of [0,1]){
          const props={...PD.getDefaultValues(BlobSurfaceMeshParams),blobSize:60,radiusOffset:offset,resolution:3,adjustResolution:false,tryUseGpu:true};
          for(const candidate of [false,true]){
            setLabAwaitBlobBounds(candidate);
            // Direct GPU constructors, since public visual selection intentionally uses CPU for tiny inputs.
            const mesh=kind==='unit'?await createBlobSurfaceTextureMesh(ctx,unit,structure,theme,props):await createStructureBlobSurfaceTextureMesh(ctx,structure,theme,props);
            try{
              await mesh.arena.extracted;
              const data=(await mesh.arena.read(graphics.compute!,mesh.vertexCount))!;
              expect(data.vertexCount).toBeGreaterThan(0);
              expect(data.foreignSlots).toBe(0);
              if(candidate)expect(mesh.meta.labBoundsFallback).toBe(false);
              for(const count of [1,4,16]){
                const matrices=new Float32Array(count*16);
                for(let j=0;j<count;++j){
                  const m=Mat4.identity(),a=j*Math.PI/3;
                  m[0]=Math.cos(a);m[1]=Math.sin(a);m[4]=-Math.sin(a);m[5]=Math.cos(a);
                  m[12]=j*19;m[13]=-j*7;m[14]=j*3;
                  Mat4.toArray(m,matrices,j*16);
                }
                const transform=createTransform(matrices,count,mesh.boundingSphere,32,96);
                const values=TextureMesh.Utils.createValuesSimple(mesh,{},Color(0xdddddd),1,transform);
                const local=values.invariantBoundingSphere.ref.value, world=values.boundingSphere.ref.value;
                const grid=values.instanceGrid.ref.value;
                expect(grid.cellCount).toBeGreaterThan(0);
                expect(grid.batchCount).toBeGreaterThan(0);
                expect(grid.cellOffsets[grid.cellCount]).toBe(count);
                expect(grid.batchOffsets[grid.batchCount]).toBe(grid.cellCount);
                const outside=(x:number,y:number,z:number,c:ArrayLike<number>,o:number,r:number)=>Number(Math.hypot(x-c[o],y-c[o+1],z-c[o+2])>r+1e-3);
                let localOutside=0,worldOutside=0,cellOutside=0,batchOutside=0;
                for(let i=0;i<data.vertexCount;++i){
                  const x=data.vertices[4*i],y=data.vertices[4*i+1],z=data.vertices[4*i+2];
                  localOutside+=outside(x,y,z,local.center,0,local.radius);
                  for(let b=0;b<grid.batchCount;++b)for(let c=grid.batchOffsets[b];c<grid.batchOffsets[b+1];++c)
                    for(let j=grid.cellOffsets[c];j<grid.cellOffsets[c+1];++j){
                      const m=grid.cellInstance[j]*16;
                      const xx=matrices[m]*x+matrices[m+4]*y+matrices[m+8]*z+matrices[m+12],
                        yy=matrices[m+1]*x+matrices[m+5]*y+matrices[m+9]*z+matrices[m+13],
                        zz=z+matrices[m+14];
                      worldOutside+=outside(xx,yy,zz,world.center,0,world.radius);
                      cellOutside+=outside(xx,yy,zz,grid.cellSpheres,4*c,grid.cellSpheres[4*c+3]);
                      batchOutside+=outside(xx,yy,zz,grid.batchSpheres,4*b,grid.batchSpheres[4*b+3]);
                    }
                }
                if(candidate)expect([localOutside,worldOutside,cellOutside,batchOutside]).toEqual([0,0,0,0]);
                else oldFailures+=Number(localOutside+worldOutside+cellOutside+batchOutside>0);
                console.log('LAB blob043o grid',JSON.stringify({kind,offset,candidate,count,vertices:data.vertexCount,cells:grid.cellCount,batches:grid.batchCount,localRadius:local.radius,worldRadius:world.radius,localOutside,worldOutside,cellOutside,batchOutside}));
              }
            }finally{TextureMesh.destroy(mesh);}
          }
        }
      }
      expect(oldFailures).toBeGreaterThan(0);
      expect(graphics.takeErrors?.()??[]).toEqual([]);
    }finally{setLabAwaitBlobBounds(false);plugin.dispose();}
  });

  // a change of `blobSize` from the grid its last field reached (grown by the blobs' reach), not the first, padded one:
  // in one pass; its props' own needs kept for a change back
  it('derives its grid from its last field across changes of the blobs', async () => {
    const { plugin, graphics, structure } = await load1cbs();
    try {
      const props = defaults({ blobMethod: { name: 'grid', params: {} } });
      const volume = (mesh: TextureMesh) => Box3D.volume(mesh.meta.vertexBox as Box3D);
      const submits = async (fn: () => Promise<Awaited<ReturnType<typeof compare>>>) => {
        const submit = vi.spyOn(graphics.compute!, 'submit');
        const c = await fn();
        const n = submit.mock.calls.length;
        submit.mockRestore();
        return { c, n };
      };
      // the first grid of `blobSize` 10 and radii 4 Å larger, and one pass at its own needs
      const padded = await compare(graphics, structure, { ...props, blobSize: 10, radiusOffset: 4 });
      const paddedVolume = volume(padded.mesh);
      const own = await submits(() =>
        compare(graphics, structure, { ...props, blobSize: 10, radiusOffset: 4 }, padded.mesh),
      );
      expectCpuSurface(own.c);
      const first = await compare(graphics, structure, props);
      // its own grid, again where its props come back
      const firstOwnVolume = volume((await compare(graphics, structure, props, first.mesh)).mesh);
      const grown = await submits(() =>
        compare(graphics, structure, { ...props, blobSize: 10, radiusOffset: 4 }, first.mesh),
      );
      expectCpuSurface(grown.c);
      // the derived grid well within the padded one (grown by the reach bound), its bricks enough for one pass
      const grownVolume = volume(grown.c.mesh);
      expect(grownVolume).toBeLessThan(0.5 * paddedVolume);
      expect(grown.n).toBe(own.n);
      // back: its own needs; smaller blobs: the last range kept
      const back = await compare(graphics, structure, props, first.mesh);
      expectCpuSurface(back);
      expect(volume(back.mesh)).toBe(firstOwnVolume);
      const smaller = await submits(() => compare(graphics, structure, { ...props, blobSize: 6 }, first.mesh));
      expectCpuSurface(smaller.c);
      expect(smaller.n).toBe(own.n);
    } finally {
      plugin.dispose();
    }
  });

  // as the Gaussian surface's compute path: small surfaces on the CPU unless their units are batched
  it('chooses the GPU or the CPU by the props and the size', async () => {
    const { plugin, graphics, structure } = await load1cbs();
    try {
      const props = { ...defaults({}), tryUseGpu: true };
      const reason = (target: Structure | Unit, p: Partial<typeof props> = {}, groups?: number) =>
        getBlobSurfaceGpuFallbackReason(target, { ...props, ...p }, graphics, groups);
      expect(reason(structure)).toMatch(/small/);
      const unit = structure.units[0];
      expect(reason(unit, {}, 2)).toMatch(/small/);
      // batched at the scale of a few dozen groups and more
      expect(reason(unit, {}, 40)).toBeUndefined();
      expect(reason(unit, { tryUseGpu: false }, 40)).toMatch(/tryUseGpu/);
      // spherical harmonics up to the device's degree (6 at least), regularized
      expect(reason(unit, { blobShape: Sh6 }, 40)).toBeUndefined();
      const sh = (degree: number, regularization: number) =>
        ({ name: 'sphericalHarmonics', params: { degree, regularization } }) as const;
      const maxDegree = getBlobShMaxDegree(graphics.compute!);
      expect(maxDegree).toBeGreaterThanOrEqual(6);
      expect(reason(unit, { blobShape: sh(maxDegree, 0.05) }, 40)).toBeUndefined();
      expect(reason(unit, { blobShape: sh(maxDegree + 1, 0.05) }, 40)).toMatch(`degree past ${maxDegree}`);
      expect(reason(unit, { blobShape: sh(4, 0) }, 40)).toMatch(/unregularized/);
      expect(reason(unit, { includeParent: true }, 40)).toMatch(/includeParent/);
      expect(getBlobSurfaceGpuFallbackReason(unit, props, undefined, 40)).toMatch(/no graphics/);
      // many atoms: the GPU
      const large = await chainsStructure(plugin, [6000]);
      expect(reason(large)).toBeUndefined();
      expect(reason(large.units[0], {}, 1)).toBeUndefined();
      // a grid past the bricks' limit or the device's slots
      expect(reason(large, { resolution: 0.1, adjustResolution: false })).toMatch(/bricks/);
    } finally {
      plugin.dispose();
    }
  });

  // the representation's units visual (`BlobSurfaceVisual`): its units' surfaces on the GPU where chosen, else the
  // CPU's
  it("builds a representation's units on the GPU where chosen", { tags: ['medium'] }, async () => {
    const { plugin, graphics, structure } = await loadChains([6000, 6000]);
    try {
      const registries = {
        colorThemeRegistry: plugin.representation.structure.themes.colorThemeRegistry,
        sizeThemeRegistry: plugin.representation.structure.themes.sizeThemeRegistry,
      };
      const types = async (tryUseGpu: boolean) => {
        const repr = UnitsRepresentation(
          'test',
          { graphics, ...registries },
          () => BlobSurfaceMeshParams as any,
          BlobSurfaceVisual as any,
        );
        repr.setTheme(
          Theme.create(
            registries,
            { structure },
            { colorTheme: { name: 'chain-id' }, sizeTheme: { name: 'physical' } },
          ),
        );
        const props = { ...PD.getDefaultValues(BlobSurfaceMeshParams), blobSize: 8, tryUseGpu };
        await repr.createOrUpdate(props as any, structure).run();
        await graphics.resources.pending.whenReady();
        const result = repr.renderObjects.map((o) => o.type);
        repr.destroy();
        return result;
      };
      const gpu = await types(true);
      expect(gpu.length).toBeGreaterThan(0);
      expect(new Set(gpu)).toEqual(new Set(['texture-mesh']));
      expect(new Set(await types(false))).toEqual(new Set(['mesh']));
      expect(graphics.takeErrors?.() ?? []).toEqual([]);
    } finally {
      plugin.dispose();
    }
  });
});


describe.skipIf(!WebGPU.module)('lab 043-E actual CPU visual geometry and reuse', () => {
  for (const fixture of ['pair-30','pair-60','1cbs'] as const) {
    for (const kind of ['unit','structure'] as const) {
      it(`${fixture} ${kind}`, { tags: ['medium'], timeout: 120_000 }, async () => {
        const { plugin, graphics, structure: initial } = await load1cbs();
        try {
          let structure = initial;
          if (fixture !== '1cbs') {
            const gap = fixture === 'pair-30' ? 27 : 54;
            const row = (i: number, x: number) =>
              `ATOM  ${String(i).padStart(5)}  CA  ALA A${String(i).padStart(4)}    ${x.toFixed(3).padStart(8)}   0.000   0.000  1.00  0.00           C`;
            const data = await plugin.builders.data.rawData({ data: row(1,0)+'\n'+row(2,gap)+'\nEND\n', label: fixture });
            const traj = await plugin.builders.structure.parseTrajectory(data,'pdb');
            const model = await plugin.builders.structure.createModel(traj);
            structure = (await plugin.builders.structure.createStructure(model)).data as Structure;
            expect(structure.elementCount).toBe(2);
          }
          const unit = structure.units[0];
          const size = physicalSize(structure);
          const theme = { size } as Theme;
          const ctx = { runtime: SyncRuntimeContext, graphics };
          const blobSize = fixture === 'pair-60' ? 60 : fixture === 'pair-30' ? 30 : 8;
          const resolution = blobSize === 60 ? 3 : blobSize === 30 ? 1.5 : 0.5;
          let previous: Mesh | undefined;
          let gpuPrevious: TextureMesh | undefined;
          const digests: string[] = [];
          for (const radiusOffset of [0,1,0]) {
            const props = { ...PD.getDefaultValues(BlobSurfaceMeshParams), blobSize, radiusOffset, resolution, adjustResolution: false, tryUseGpu: false };
            const mesh = kind === 'unit'
              ? await createBlobSurfaceMesh(ctx, unit, structure, theme, props, previous)
              : await createStructureBlobSurfaceMesh(ctx, structure, theme, props, previous);
            if (previous) expect(mesh).toBe(previous);
            previous = mesh;
            const field = await (kind === 'unit' ? computeUnitBlobSurface(structure,unit,size,props) : computeStructureBlobSurface(structure,size,props)).run();
            const reference = await computeMarchingCubesMesh({isoLevel: Math.exp(-props.smoothness)/field.radiusFactor,scalarField:field.field,idField:field.idField}).run();
            Mesh.transform(reference,field.transform);
            if (!graphics.capabilities.flatInterpolation) Mesh.uniformTriangleGroup(reference);
            const hash = (m: Mesh) => {
              const h = createHash('sha256');
              for (const a of [m.vertexBuffer.ref.value.subarray(0,m.vertexCount*3),m.normalBuffer.ref.value.subarray(0,m.vertexCount*3),m.groupBuffer.ref.value.subarray(0,m.vertexCount),m.indexBuffer.ref.value.subarray(0,m.triangleCount*3)]) h.update(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
              return h.digest('hex');
            };
            expect(mesh.vertexCount).toBeGreaterThan(0);
            expect(mesh.vertexCount).toBe(reference.vertexCount);
            expect(mesh.triangleCount).toBe(reference.triangleCount);
            const digest=hash(mesh);
            expect(digest).toBe(hash(reference));
            digests.push(digest);
            const sphere=mesh.boundingSphere;
            const old=getBlobSurfaceBoundingSphere(Sphere3D(),kind==='unit'?unit.boundary.sphere:structure.boundary.sphere,field.maxAtomRadius,props,field.resolution);
            expect(Vec3.distance(sphere.center,old.center)).toBe(0);
            expect(sphere.radius).toBeGreaterThanOrEqual(old.radius-1e-8);
            const baseline = process.env.LAB_BLOB_BASELINE === '1';
            if (!baseline) expect(sphere.extrema).toBeUndefined();
            const v=mesh.vertexBuffer.ref.value;
            let max=0,oldOutside=0;
            for(let i=0;i<mesh.vertexCount;++i){
              const d=Math.hypot(v[3*i]-sphere.center[0],v[3*i+1]-sphere.center[1],v[3*i+2]-sphere.center[2]);
              max=Math.max(max,d);
              if(d>old.radius+1e-4) ++oldOutside;
            }
            if (!baseline) expect(max).toBeLessThanOrEqual(sphere.radius+1e-4);
            const mats=new Float32Array(2*16);
            Mat4.toArray(Mat4.identity(),mats,0);
            Mat4.toArray(Mat4.fromTranslation(Mat4(),Vec3.create(6,4,0)),mats,16);
            const combined=calculateTransformBoundingSphere(sphere,mats,2,0);
            for(let j=0;j<2;++j) for(let i=0;i<mesh.vertexCount;++i) {
              const d=Math.hypot(v[3*i]+j*6-combined.center[0],v[3*i+1]+j*4-combined.center[1],v[3*i+2]-combined.center[2]);
              if (!baseline) expect(d).toBeLessThanOrEqual(combined.radius+1e-4);
            }
            // Non-axis-aligned rigid transforms; measure actual vertex containment and radius inflation.
            const rigid = new Float32Array(4 * 16);
            for (let j = 0; j < 4; ++j) {
              const m = Mat4.identity();
              const a = j * Math.PI / 3;
              m[0] = Math.cos(a); m[1] = Math.sin(a);
              m[4] = -Math.sin(a); m[5] = Math.cos(a);
              m[12] = j * 7; m[13] = -j * 3; m[14] = j * 2;
              Mat4.toArray(m, rigid, j * 16);
            }
            const multi = calculateTransformBoundingSphere(sphere, rigid, 4, 0);
            let transformedOutside = 0, transformedMax = 0;
            for (let j = 0; j < 4; ++j) {
              const o = 16*j;
              for (let i = 0; i < mesh.vertexCount; ++i) {
                const x = v[3*i], y = v[3*i+1], z = v[3*i+2];
                const d = Math.hypot(rigid[o]*x + rigid[o+4]*y + rigid[o+12]-multi.center[0],
                  rigid[o+1]*x + rigid[o+5]*y + rigid[o+13]-multi.center[1], z + rigid[o+14]-multi.center[2]);
                transformedMax = Math.max(transformedMax, d);
                if (d > multi.radius + 1e-4) ++transformedOutside;
              }
            }
            if (!baseline) expect(transformedOutside).toBe(0);
            if (!baseline) {
              // Diagnostic readback only: the candidate uses just the extraction's existing grid box.
              const gpuProps = { ...props, tryUseGpu: true };
              const gpuMesh = kind === 'unit'
                ? await createBlobSurfaceTextureMesh(ctx, unit, structure, theme, gpuProps, gpuPrevious)
                : await createStructureBlobSurfaceTextureMesh(ctx, structure, theme, gpuProps, gpuPrevious);
              if (gpuPrevious) expect(gpuMesh).toBe(gpuPrevious);
              gpuPrevious = gpuMesh;
              await gpuMesh.arena.extracted;
              const gpu = (await gpuMesh.arena.read(graphics.compute!, gpuMesh.vertexCount))!;
              expect(gpu.vertexCount).toBeGreaterThan(0);
              expect(gpu.foreignSlots).toBe(0);
              const box = gpuMesh.meta.vertexBox!;
              expect(box).toBeDefined();
              const center = Vec3.create((box.min[0]+box.max[0])/2, (box.min[1]+box.max[1])/2, (box.min[2]+box.max[2])/2);
              const radius = Math.hypot(box.max[0]-center[0], box.max[1]-center[1], box.max[2]-center[2]) + 1e-4;
              const conservative = Sphere3D.create(center, radius);
              const field = gpuMesh.meta.labFieldBox as Box3D | undefined;
              const tightBox = field ?? box;
              const tightCenter = Vec3.create((tightBox.min[0]+tightBox.max[0])/2, (tightBox.min[1]+tightBox.max[1])/2, (tightBox.min[2]+tightBox.max[2])/2);
              const tightRadius = Math.hypot(tightBox.max[0]-tightCenter[0], tightBox.max[1]-tightCenter[1], tightBox.max[2]-tightCenter[2]) + 1e-4;
              // Oracle only: emulate the small reductions that a GPU extraction could compute.
              const vmin = Vec3.create(Infinity, Infinity, Infinity), vmax = Vec3.create(-Infinity, -Infinity, -Infinity);
              const fixedCenter = gpuMesh.boundingSphere.center;
              let fixedRadius = 0;
              for (let i = 0; i < gpu.vertexCount; ++i) {
                for (let k = 0; k < 3; ++k) {
                  vmin[k] = Math.min(vmin[k], gpu.vertices[4*i+k]);
                  vmax[k] = Math.max(vmax[k], gpu.vertices[4*i+k]);
                }
                fixedRadius = Math.max(fixedRadius, Math.hypot(gpu.vertices[4*i]-fixedCenter[0],gpu.vertices[4*i+1]-fixedCenter[1],gpu.vertices[4*i+2]-fixedCenter[2]));
              }
              const gpuRadius = await labReduceRadius(graphics,gpuMesh,fixedCenter,gpu.vertexCount);
              const integrated = Math.sqrt(gpuMesh.meta.labRadiusSquared as number);
              expect(Number.isFinite(integrated)).toBe(true);
              expect(Math.abs(integrated-fixedRadius)).toBeLessThanOrEqual(1e-3);
              console.log('LAB blob043l integrated',JSON.stringify({fixture,kind,radiusOffset,vertices:gpu.vertexCount,integrated,standalone:gpuRadius,reference:fixedRadius,error:Math.abs(integrated-fixedRadius)}));
              expect(Number.isFinite(gpuRadius)).toBe(true);
              const error = Math.abs(gpuRadius-fixedRadius);
              expect(error).toBeLessThanOrEqual(1e-3);
              const pad = 1e-4 + 16 * 2**-23 * (Math.max(...fixedCenter.map(Math.abs), ...box.min.map(Math.abs), ...box.max.map(Math.abs)) + gpuRadius);
              expect(gpuRadius+pad).toBeGreaterThanOrEqual(fixedRadius);
              console.log('LAB blob043k reduction',JSON.stringify({fixture,kind,radiusOffset,vertices:gpu.vertexCount,gpuRadius,fixedRadius,error,pad,bytes:4}));
              const vertexCenter = Vec3.create((vmin[0]+vmax[0])/2,(vmin[1]+vmax[1])/2,(vmin[2]+vmax[2])/2);
              const vertexBoxRadius = Math.hypot(vmax[0]-vertexCenter[0],vmax[1]-vertexCenter[1],vmax[2]-vertexCenter[2]);
              let vertexRadius = 0;
              for (let i = 0; i < gpu.vertexCount; ++i) {
                vertexRadius = Math.max(vertexRadius, Math.hypot(gpu.vertices[4*i]-vertexCenter[0],gpu.vertices[4*i+1]-vertexCenter[1],gpu.vertices[4*i+2]-vertexCenter[2]));
              }
              const variants = [
                ['heuristic',gpuMesh.boundingSphere], ['grid-box',conservative], ['field-box',Sphere3D.create(tightCenter,tightRadius)],
                ['fixed-center',Sphere3D.create(Vec3.clone(fixedCenter),fixedRadius+1e-4)],
                ['vertex-box',Sphere3D.create(vertexCenter,vertexBoxRadius+1e-4)],
                ['vertex-center',Sphere3D.create(Vec3.clone(vertexCenter),vertexRadius+1e-4)],
              ] as const;
              for (const count of [1,4,16]) {
                const matrices = new Float32Array(count*16);
                for (let j = 0; j < count; ++j) {
                  const m = Mat4.identity(), a = j*Math.PI/3;
                  m[0]=Math.cos(a); m[1]=Math.sin(a); m[4]=-Math.sin(a); m[5]=Math.cos(a);
                  m[12]=j*7; m[13]=-j*3; m[14]=j*2;
                  Mat4.toArray(m, matrices, j*16);
                }
                for (const [strategy, bounds] of variants) {
                  const b = calculateTransformBoundingSphere(bounds, matrices, count, 0);
                  let maxDistance = 0, outside = 0, boxOutside = 0, fieldOutside = 0;
                  for (let j = 0; j < count; ++j) {
                    const o = 16*j;
                    for (let i = 0; i < gpu.vertexCount; ++i) {
                      const x=gpu.vertices[4*i], y=gpu.vertices[4*i+1], z=gpu.vertices[4*i+2];
                      if (j === 0 && (x<box.min[0]-1e-4 || x>box.max[0]+1e-4 || y<box.min[1]-1e-4 || y>box.max[1]+1e-4 || z<box.min[2]-1e-4 || z>box.max[2]+1e-4)) ++boxOutside;
                      if (j === 0 && (x<tightBox.min[0]-1e-4 || x>tightBox.max[0]+1e-4 || y<tightBox.min[1]-1e-4 || y>tightBox.max[1]+1e-4 || z<tightBox.min[2]-1e-4 || z>tightBox.max[2]+1e-4)) ++fieldOutside;
                      const d=Math.hypot(matrices[o]*x+matrices[o+4]*y+matrices[o+12]-b.center[0],
                        matrices[o+1]*x+matrices[o+5]*y+matrices[o+13]-b.center[1], z+matrices[o+14]-b.center[2]);
                      maxDistance=Math.max(maxDistance,d);
                      if (d>b.radius+1e-3) ++outside;
                    }
                  }
                  expect(boxOutside).toBe(0);
                  expect(fieldOutside).toBe(0);
                  if (strategy !== 'heuristic') expect(outside).toBe(0);
                  console.log('LAB blob043j bounds',JSON.stringify({fixture,kind,radiusOffset,count,strategy,vertices:gpu.vertexCount,radius:b.radius,maxDistance,outside,boxOutside,fieldOutside,fallback:!field}));
                }
              }
            }
            console.log('LAB blob043f row',JSON.stringify({fixture,kind,radiusOffset,vertices:mesh.vertexCount,triangles:mesh.triangleCount,oldRadius:old.radius,radius:sphere.radius,max,oldOutside,digest,transformedOutside,transformedMax,transformedRadius:multi.radius}));
          }
          expect(digests[2]).toBe(digests[0]);
          expect(graphics.takeErrors?.()??[]).toEqual([]);
        } finally { plugin.dispose(); }
      });
    }
  }
});
