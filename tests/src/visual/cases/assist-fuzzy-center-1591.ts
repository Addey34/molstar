/**
 * Independent single-point diagnostic, including exact pixel-centre coverage.
 * Compare baseline and candidate without postprocessing, then inspect depth.
 */
import { Vec3 } from '@molstar/core/math/linear-algebra';
import { Color } from '@molstar/core/util/color';
import { now } from '@molstar/core/util/now';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { OutlineParams } from '@molstar/graphics/canvas3d/passes/outline';
import { getTestCanvasProps } from '../framework/harness.js';
import type { VisualTestCase } from '../framework/test-case.js';
import { shapeRepr, singlePoint } from '../scenes/primitives.js';

async function digest(a: Uint8Array) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(a))), x => x.toString(16).padStart(2,'0')).join('');
}

export const AssistFuzzyCenter1591Cases: VisualTestCase[] = [{
  id: 'lab/assist-fuzzy-1591/center',
  scene: async () => [],
  check: async (_graphics, profile) => {
    const errors: string[] = [];
    for (const size of [128,129]) {
      for (const mode of ['blended','wboit','dpoit'] as const) {
        const instance = await profile.create({ width: size, height: size });
        if (!instance) return ['backend unavailable'];
        const { canvas3d: canvas, context } = instance;
        const { graphics } = context;
        const output = graphics.createRenderTarget(size,size,'none','uint8','nearest');
        try {
          context.setProps({transparency:mode});
          if (context.passes.draw.transparency !== mode) {
            errors.push('requested transparency unavailable: '+mode);
            continue;
          }
          canvas.setProps(getTestCanvasProps({
            id: 'lab/assist-fuzzy-1591/center-fixture', scene: async () => [],
            canvasProps: { marking: { enabled: false }, renderer: { backgroundColor: Color(0xffffff), colorMarker: false } },
          }));
          canvas.setOutput(output);
          canvas.camera.setState({ position:Vec3.create(0,0,22),target:Vec3(),up:Vec3.unitY,radius:5,radiusMax:5 },0);
          let time=now();
          const capture=async()=>{
            for(let i=0;i<10;i++){
              await graphics.resources.pending.whenReady();
              if(i<2)canvas.requestDraw();
              canvas.tick((time+=1000) as now.Timestamp,{isSynchronous:true});
            }
            return new Uint8Array(await graphics.readRenderTarget(output,0,0,size,size));
          };
          for(const style of ['square','circle','ring','fuzzy'] as const){
            for(const alpha of [1,0.99,0.5]){
              const repr=await shapeRepr('point',singlePoint(0,0,0),{colors:[Color(0x000000)],props:{pointStyle:style,alpha,sizeFactor:25}});
              canvas.add(repr);canvas.commit(true);
              canvas.camera.setState({position:Vec3.create(0,0,22),target:Vec3(),up:Vec3.unitY,radius:5,radiusMax:5},0);
              canvas.setProps(p=>({postprocessing:{...p.postprocessing,outline:{name:'off',params:{}}}}));
              const base=await capture(), repeat=await capture();
              const baseHash=await digest(base);
              if(baseHash!==await digest(repeat))errors.push('unstable base');
              let visible=0,minRed=255;
              for(let i=0;i<base.length;i+=4){visible+=Number(base[i]<250);minRed=Math.min(minRed,base[i]);}
              if(visible<10)errors.push('invisible fixture: '+style+'/'+alpha+'/'+mode);
              canvas.setProps(p=>({postprocessing:{...p.postprocessing,outline:{name:'on',params:{...PD.getDefaultValues(OutlineParams),includeTransparent:true,width:0.006}}}}));
              const outlined=await capture();
              const td=canvas.products?.get('transparentDepth');
              if(!td)throw Error('missing transparent depth product');
              const data=await graphics.readTextureData(td.texture);
              if(!(data.array instanceof Uint8Array)||data.width!==size||data.height!==size)throw Error('unexpected depth format or size');
              let depthPixels=0,alphaFull=0,alphaNonzero=0;
              for(let i=0;i<data.array.length;i+=4){
                if(data.array[i]||data.array[i+1]||data.array[i+2]){
                  depthPixels++;alphaFull+=Number(data.array[i+3]===255);alphaNonzero+=Number(data.array[i+3]>0);
                }
              }
              const center=Math.floor(size/2);
              const samples=[];
              for(let dx=-2;dx<=2;dx++){
                const i=4*(center*size+center+dx);
                samples.push({dx,rgba:Array.from(base.subarray(i,i+4)),depth:Array.from(data.array.subarray(i,i+4))});
              }
              console.log('FUZZYCENTER1591 '+JSON.stringify({backend:profile.id,size,mode,style,alpha,baseHash,outlineHash:await digest(outlined),depthHash:await digest(data.array),visible,minRed,depthPixels,alphaNonzero,alphaFull,samples}));
              canvas.remove(repr);canvas.commit(true);
            }
          }
          errors.push(...instance.takeErrors());
        } finally {
          canvas.setOutput('drawing-buffer');output.destroy();instance.dispose();
        }
      }
    }
    return errors;
  },
}];
