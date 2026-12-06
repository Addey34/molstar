// Independent harness reproducing the publicly reported input and builder calls.
// Not a redistribution of the reporter's complete React application.
import React, { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { PluginContext } from 'molstar/lib/mol-plugin/context';
import { DefaultPluginSpec } from 'molstar/lib/mol-plugin/spec';
import { PluginConfig } from 'molstar/lib/mol-plugin/config';
import { ModelSymmetry } from 'molstar/lib/mol-model-formats/structure/property/symmetry';
function Probe() {
    const host = useRef<HTMLDivElement>(null);
    useEffect(() => {
        let cancelled = false;
        const plugin = new PluginContext({ ...DefaultPluginSpec(), config: [[PluginConfig.VolumeStreaming.Enabled, false]] });
        async function run() {
            const cif = await (await fetch('/fixture.cif')).text();
            if (cancelled) return;
            await plugin.init();
            if (cancelled) { plugin.dispose(); return; }
            if (!await plugin.mountAsync(host.current!)) throw Error('WebGL initialization failed');
            const builder = plugin.builders.structure;
            const data = await plugin.builders.data.rawData({ data: cif });
            const trajectory = await builder.parseTrajectory(data, 'cifCore');
            const model = await builder.createModel(trajectory);
            const structure = await builder.createStructure(model);
            await builder.representation.addRepresentation(structure, {
                type: 'ball-and-stick', color: 'element-symbol',
                colorParams: { carbonColor: { name: 'element-symbol', params: {} } },
                size: 'physical',
            });
            const cell = await builder.tryCreateUnitcell(model);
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
                volume: sg.cell.volume, operators: sg.operators.length,
                xyz: Array.from(x, (v,i) => [v,y[i],z[i]]),
                unitcell: !!cell?.obj, renderObjects: plugin.canvas3d!.getRenderObjects().length,
                canvas: [host.current?.querySelector('canvas')?.width,host.current?.querySelector('canvas')?.height]
            };
        }
        run().catch(e => { if (!cancelled) (window as any).failure = String(e.stack || e); });
        return () => { cancelled = true; plugin.dispose(); };
    }, []);
    return <div ref={host} style={{height:'680px',width:'880px',position:'relative',minHeight:'250px',minWidth:'250px',flex:1}} />;
}
createRoot(document.getElementById('root')!).render(<Probe />);
