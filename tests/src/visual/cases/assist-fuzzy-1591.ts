/**
 * Independent diagnostic for molstar/molstar#1591 / #1641.
 * Measure actual effect and depth-product behavior; no engine changes.
 */
import { Vec3 } from '@molstar/core/math/linear-algebra';
import { Color } from '@molstar/core/util/color';
import { now } from '@molstar/core/util/now';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { SsaoParams } from '@molstar/graphics/canvas3d/passes/ssao';
import { OutlineParams } from '@molstar/graphics/canvas3d/passes/outline';
import { getTestCanvasProps } from '../framework/harness.js';
import type { VisualTestCase } from '../framework/test-case.js';
import { pointSphere, shapeRepr } from '../scenes/primitives.js';

const Size = 160;
const Off = { name: 'off' as const, params: {} };
function compare(a: Uint8Array, b: Uint8Array) {
  let changed = 0, over2 = 0, max = 0, darkened = 0;
  for (let i = 0; i < a.length; i += 4) {
    let d = 0;
    for (let c = 0; c < 4; ++c) d = Math.max(d, Math.abs(a[i+c]-b[i+c]));
    changed += Number(d > 0);
    over2 += Number(d > 2);
    max = Math.max(max, d);
    darkened += Number(b[i]+b[i+1]+b[i+2] < a[i]+a[i+1]+a[i+2]-6);
  }
  return { changed, over2, max, darkened };
}

export const AssistFuzzy1591Cases: VisualTestCase[] = [{
  id: 'lab/assist-fuzzy-1591/effects',
  size: { width: Size, height: Size },
  scene: async () => [],
  check: async (_graphics, profile) => {
    const errors: string[] = [];
    for (const pointStyle of ['circle','fuzzy'] as const) {
      for (const alpha of [1, 0.99, 0.5]) {
        const instance = await profile.create({ width: Size, height: Size });
        if (!instance) return ['backend unavailable'];
        const { canvas3d: canvas, context } = instance;
        const { graphics } = context;
        const output = graphics.createRenderTarget(Size, Size, 'none', 'uint8', 'nearest');
        try {
          canvas.setProps(getTestCanvasProps({
            id: 'lab/assist-fuzzy-1591/fixture', scene: async () => [],
            canvasProps: { marking: { enabled: false }, renderer: { backgroundColor: Color(0xffffff), colorMarker: false } },
          }));
          canvas.setOutput(output);
          const repr = await shapeRepr('points', pointSphere(400,4), {
            colors: [Color(0x909090)], props: { pointStyle, alpha, sizeFactor: 12 },
          });
          canvas.add(repr);
          canvas.commit(true);
          canvas.camera.setState({ position: Vec3.create(0,0,22), target: Vec3(), up: Vec3.unitY, radius: 5, radiusMax: 5 },0);
          let time = now();
          const capture = async () => {
            for(let i=0;i<8;i++) {
              await graphics.resources.pending.whenReady();
              if(i<2) canvas.requestDraw();
              canvas.tick((time+=1000) as now.Timestamp,{isSynchronous:true});
            }
            return new Uint8Array(await graphics.readRenderTarget(output,0,0,Size,Size));
          };
          const base = await capture();
          const repeat = await capture();
          const visibility = compare(new Uint8Array(base.length).fill(255),base);
          if(visibility.over2<100 || compare(base,repeat).over2!==0) errors.push('invalid or unstable fixture');
          for(const effect of ['outline','ssao-default','ssao-all'] as const) {
            canvas.setProps(p=>({postprocessing:{
              ...p.postprocessing,
              outline: effect==='outline'? {name:'on',params:{...PD.getDefaultValues(OutlineParams),width:0.006,includeTransparent:true}}:Off,
              occlusion: effect==='outline'?Off:{name:'on',params:{...PD.getDefaultValues(SsaoParams),distance:4,resolutionScale:1,transparentThreshold:effect==='ssao-all'?1:0.4}},
            }}));
            const img = await capture();
            const imgRepeat = await capture();
            const products = canvas.products;
            const td = products?.get('transparentDepth');
            let depth = null;
            if(td) {
              const data = await graphics.readTextureData(td.texture);
              if(!(data.array instanceof Uint8Array)) throw Error('unexpected transparent depth format');
              let nonzero=0,alphaNonzero=0,alphaFull=0,alphaMin=255,alphaMax=0;
              for(let i=0;i<data.array.length;i+=4) {
                if(data.array[i]||data.array[i+1]||data.array[i+2]) {
                  nonzero++;
                  const a=data.array[i+3];
                  alphaNonzero+=Number(a>0);alphaFull+=Number(a===255);
                  alphaMin=Math.min(alphaMin,a);alphaMax=Math.max(alphaMax,a);
                }
              }
              depth={width:data.width,height:data.height,nonzero,alphaNonzero,alphaFull,alphaMin:nonzero?alphaMin:null,alphaMax,encoding:td.encoding};
            }
            const metrics=compare(base,img), repeated=compare(img,imgRepeat);
            if(repeated.over2!==0) errors.push('unstable effect: '+effect);
            console.log('FUZZY1591 '+JSON.stringify({backend:profile.id,pointStyle,alpha,effect,visibility,metrics,repeated,depth,ssao:products?.has('ssao')??false,ssaoTransparent:products?.has('ssaoTransparent')??false,renderer:instance.report.renderer}));
          }
          errors.push(...instance.takeErrors());
        } finally {
          canvas.setOutput('drawing-buffer');
          output.destroy();
          instance.dispose();
        }
      }
    }
    return errors;
  },
}];
