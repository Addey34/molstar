/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

import { Mat4, Vec3 } from '../../../../../mol-math/linear-algebra';
import { Interval } from '../../../../../mol-data/int';
import { MarkerAction } from '../../../../../mol-util/marker-action';
import { ParamDefinition as PD } from '../../../../../mol-util/param-definition';
import { SyncRuntimeContext } from '../../../../../mol-task/execution/synchronous';
import { parsePDB } from '../../../../../mol-io/reader/pdb/parser';
import { trajectoryFromPDB } from '../../../../../mol-model-formats/structure/pdb';
import { Structure, StructureElement } from '../../../../../mol-model/structure';
import { UniformColorThemeProvider } from '../../../../../mol-theme/color/uniform';
import { PhysicalSizeThemeProvider } from '../../../../../mol-theme/size/physical';
import type { MeshValues } from '../../../../../mol-gl/renderable/mesh';
import { ElementSphereParams, ElementSphereMeshVisual } from '../../element-sphere';

async function fixture() {
    const atom = (i: number, x: number) =>
        `ATOM  ${String(i).padStart(5)}  CA  ALA A${String(i).padStart(4)}    ${x.toFixed(3).padStart(8)}   0.000   0.000  1.00  0.00           C`;
    const parsed = await parsePDB(atom(1, 0) + '\n' + atom(2, 54) + '\nEND\n').run();
    if (parsed.isError) throw new Error(parsed.message);
    const trajectory = await trajectoryFromPDB(parsed.result).run();
    const base = Structure.ofModel(trajectory.representative);
    const copies = [0, 360, 120, 240].map((x) => Mat4.fromTranslation(Mat4(), Vec3.create(x, x / 10, 0)));
    return Structure.instances(base, copies);
}

function byId(values: MeshValues) {
    const n = values.instanceCount.ref.value;
    const ids = values.aInstance.ref.value;
    const m = values.aTransform.ref.value;
    return Array.from({ length: n }, (_, j) => ({
        id: ids[j],
        matrix: Array.from(m.subarray(j * 16, j * 16 + 16)),
    })).sort((a, b) => a.id - b.id);
}

describe('Element sphere mesh grid state across natural geometry growth', () => {
    for (const moved of [false, true]) {
        it(`keeps instance identity, picking and markers (${moved ? 'with extra transforms' : 'base transforms'})`, async () => {
            const structure = await fixture();
            const group = structure.unitSymmetryGroups[0];
            expect(group.units.length).toBe(4);
            const theme = {
                color: UniformColorThemeProvider.factory({ structure }, UniformColorThemeProvider.defaultValues),
                size: PhysicalSizeThemeProvider.factory({ structure }, PhysicalSizeThemeProvider.defaultValues),
            };
            const visual = ElementSphereMeshVisual(-1);
            const common = {
                ...PD.getDefaultValues(ElementSphereParams),
                detail: 1,
                tryUseImpostor: false,
                cellSize: 10,
                batchSize: 40,
            };
            const update = (grown: number) =>
                visual.createOrUpdate(
                    { runtime: SyncRuntimeContext },
                    theme,
                    { ...common, sizeFactor: grown ? 8 : 1, stride: grown ? 2 : 1 },
                    { structure, group },
                );
            try {
                await update(0);
                const object = visual.renderObject!;
                const values = object.values as MeshValues;
                if (moved) {
                    const extra = new Float32Array(64);
                    for (let j = 0; j < 4; j++)
                        Mat4.toArray(Mat4.fromTranslation(Mat4(), Vec3.create(0, j * 23, j * 7)), extra, j * 16);
                    visual.setTransform(Mat4.fromTranslation(Mat4(), Vec3.create(19, -31, 11)), extra);
                }
                const loci = StructureElement.Loci(structure, [
                    { unit: group.units[2], indices: Interval.ofLength(group.units[2].elements.length) },
                ]);
                expect(visual.mark(loci, MarkerAction.Select)).toBe(true);
                const markerCount = values.uGroupCount.ref.value * 4;
                const markers = Array.from(values.tMarker.ref.value.array.subarray(0, markerCount));
                expect(markers.some((v) => v !== 0)).toBe(true);
                const transforms = byId(values);
                expect(transforms.map((t) => t.id)).toEqual([0, 1, 2, 3]);
                const startVersion = values.instanceGrid.ref.version;
                const initialRadius = values.invariantBoundingSphere.ref.value.radius;
                let refreshes = 0;
                for (const offset of [0, 10, 10, 0, 0]) {
                    const previous = values.instanceGrid.ref.version;
                    const previousRadius = values.invariantBoundingSphere.ref.value.radius;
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
                    const changed = radius !== previousRadius;
                    const grid = values.instanceGrid.ref.value;
                    const minimum = Math.min(...Array.from({ length: grid.cellCount }, (_, j) => grid.cellSpheres[j * 4 + 3]));
                    let outside = 0,
                        visited = 0;
                    const pos = values.aPosition.ref.value;
                    const matrices = values.aTransform.ref.value;
                    for (let b = 0; b < grid.batchCount; b++)
                        for (let c = grid.batchOffsets[b]; c < grid.batchOffsets[b + 1]; c++) {
                            for (let j = grid.cellOffsets[c]; j < grid.cellOffsets[c + 1]; j++) {
                                visited++;
                                const matrix = Mat4.fromArray(Mat4(), matrices, j * 16);
                                for (let i = 0; i < values.uVertexCount.ref.value; i++) {
                                    const pt = Vec3.transformMat4(Vec3(), Vec3.fromArray(Vec3(), pos, i * 3), matrix);
                                    const cs = Vec3.fromArray(Vec3(), grid.cellSpheres, c * 4);
                                    const bs = Vec3.fromArray(Vec3(), grid.batchSpheres, b * 4);
                                    if (
                                        Vec3.distance(pt, cs) > grid.cellSpheres[c * 4 + 3] + 1e-4 ||
                                        Vec3.distance(pt, bs) > grid.batchSpheres[b * 4 + 3] + 1e-4
                                    )
                                        outside++;
                                }
                            }
                        }
                    expect(visited).toBe(4);
                    if (offset) expect(radius).toBeGreaterThan(initialRadius + 1);
                    expect(outside).toBe(0);
                    if (changed) refreshes++;
                    expect(grid.cellCount).toBeGreaterThan(1);
                    // Each cell must at least include its invariant sphere (all transforms here are rigid).
                    expect(minimum + 1e-4).toBeGreaterThanOrEqual(radius);
                    expect(values.instanceGrid.ref.version > previous).toBe(changed);
                }
                expect(refreshes).toBe(1);
                expect(values.instanceGrid.ref.version).toBe(startVersion + refreshes);
            } finally {
                visual.destroy();
            }
        });
    }
});
