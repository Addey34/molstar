import { PluginContext } from '../src/mol-plugin/context';
import { DefaultPluginSpec } from '../src/mol-plugin/spec';
import { ModelSymmetry } from '../src/mol-model-formats/structure/property/symmetry';

async function main() {
    const target = document.getElementById('viewer')!;
    const plugin = new PluginContext(DefaultPluginSpec());
    await plugin.init();
    if (!await plugin.mountAsync(target)) throw Error('Could not initialize WebGL');
    const cif = await (await fetch('/fixture.cif')).text();
    const data = await plugin.builders.data.rawData({ data: cif, label: 'Synthetic CIF' });
    const trajectory = await plugin.builders.structure.parseTrajectory(data, 'cifCore');
    const model = await plugin.builders.structure.createModel(trajectory);
    const structure = await plugin.builders.structure.createStructure(model, { name: 'model', params: {} });
    await plugin.builders.structure.representation.addRepresentation(structure, { type: 'spacefill', color: 'element-symbol' });
    const unitcell = await plugin.builders.structure.tryCreateUnitcell(model, undefined, { isHidden: false });
    const m = model.obj!.data;
    const sg = ModelSymmetry.Provider.get(m)!.spacegroup;
    const { x, y, z } = m.atomicConformation;
    plugin.canvas3d!.requestCameraReset({ durationMs: 0 });
    await new Promise<void>(resolve => {
        let n = 0;
        const sub = plugin.canvas3d!.didDraw.subscribe(() => {
            if (++n >= 2) { sub.unsubscribe(); resolve(); }
        });
    });
    (window as any).result = {
        group: sg.name, number: sg.num, size: Array.from(sg.cell.size),
        operators: sg.operators.length, xyz: [x[0], y[0], z[0]],
        unitcell: !!unitcell?.obj, renderObjects: plugin.canvas3d!.getRenderObjects().length,
        canvas: [target.querySelector('canvas')?.width, target.querySelector('canvas')?.height]
    };
}
main().catch(e => { (window as any).failure = String(e.stack || e); });
