/**
 * Lab only: picking, reversible marking and occlusion of fuzzy points by opaque geometry.
 */
import { Mat4, Vec2, Vec3, Vec4 } from '@molstar/core/math/linear-algebra';
import { Color } from '@molstar/core/util/color';
import { now } from '@molstar/core/util/now';
import { MarkerAction } from '@molstar/core/util/marker-action';
import { ParamDefinition as PD } from '@molstar/core/util/param-definition';
import { OutlineParams } from '@molstar/graphics/canvas3d/passes/outline';
import { SsaoParams } from '@molstar/graphics/canvas3d/passes/ssao';
import { getTestCanvasProps } from '../framework/harness.js';
import type { VisualTestCase } from '../framework/test-case.js';
import { shapeRepr, singlePoint, sphereGrid } from '../scenes/primitives.js';

const Size=160;
async function hash(a: Uint8Array) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(a))),x=>x.toString(16).padStart(2,'0')).join('');
}
function difference(a:Uint8Array,b:Uint8Array) {
  let changed=0,over2=0,max=0;
  for(let i=0;i<a.length;i+=4){
    let d=0;
    for(let c=0;c<4;c++)d=Math.max(d,Math.abs(a[i+c]-b[i+c]));
    changed+=Number(d>0);over2+=Number(d>2);max=Math.max(max,d);
  }
  return {changed,over2,max};
}
export const AssistFuzzyMixed1591Cases:VisualTestCase[]=[{
  id:'lab/assist-fuzzy-1591/mixed',
  scene:async()=>[],
  check:async(_graphics,profile)=>{
    const errors:string[]=[];
    for(const mode of ['blended','wboit','dpoit'] as const){
      for(const alpha of [1,0.99,0.5]){
        const instance=await profile.create({width:Size,height:Size});
        if(!instance)return ['backend unavailable'];
        const {canvas3d:canvas,context}=instance;
        const {graphics}=context;
        const output=graphics.createRenderTarget(Size,Size,'none','uint8','nearest');
        try{
          context.setProps({transparency:mode});
          if(context.passes.draw.transparency!==mode){errors.push('transparency fallback: '+mode);continue;}
          canvas.setProps(getTestCanvasProps({
            id:'lab/assist-fuzzy-1591/mixed-fixture',scene:async()=>[],
            canvasProps:{marking:{enabled:true},renderer:{backgroundColor:Color(0xffffff),colorMarker:true,dimStrength:0}},
          }));
          canvas.setOutput(output);
          const point=await shapeRepr('fuzzy',singlePoint(0,0,0),{colors:[Color(0x0000ff)],props:{pointStyle:'fuzzy',alpha,sizeFactor:25},transforms:[-3,3].map(x=>Mat4.fromTranslation(Mat4(),Vec3.create(x,0,0)))});
          const sphere=await shapeRepr('occluder',sphereGrid(1,1),{size:2,colors:[Color(0xff0000)],props:{ignoreLight:true},transforms:[Mat4.fromTranslation(Mat4(),Vec3.create(-3,0,3))]});
          canvas.add(point);canvas.add(sphere);canvas.commit(true);
          canvas.camera.setState({position:Vec3.create(0,0,22),target:Vec3(),up:Vec3.unitY,radius:5,radiusMax:5},0);
          await canvas.prepare({interaction:true});
          let time=now();
          const capture=async(force=true)=>{
            for(let i=0;i<10;i++){
              await graphics.resources.pending.whenReady();
              if(force&&i<2)canvas.requestDraw();
              canvas.tick((time+=1000) as now.Timestamp,{isSynchronous:true});
            }
            return new Uint8Array(await graphics.readRenderTarget(output,0,0,Size,Size));
          };
          const base=await capture(), repeated=await capture();
          if(difference(base,repeated).max!==0)errors.push('unstable base');
          const pixel=(x:number,z=0)=>canvas.camera.project(Vec4(),Vec3.create(x,0,z));
          const pick=async(p:Vec4)=>{
            const data=await canvas.asyncIdentify(Vec2.create(p[0]/graphics.pixelRatio,p[1]/graphics.pixelRatio))?.wait();
            return data?canvas.getLoci(data.id):undefined;
          };
          const left=await pick(pixel(-3,3)),right=await pick(pixel(3)),corner=await pick(Vec4.create(1,1,0,0));
          const picks={left:left?.repr===sphere,right:right?.repr===point,corner:!corner||corner.loci.kind==='empty-loci'};
          if(!picks.left||!picks.right||!picks.corner)errors.push('unexpected pick '+JSON.stringify(picks));
          if(!right){errors.push('missing right pick');continue;}
          canvas.mark(right,MarkerAction.Select);
          const selected=await capture(false);
          canvas.mark(right,MarkerAction.Deselect);
          const cleared=await capture(false);
          const marked=difference(base,selected),restored=difference(base,cleared);
          if(marked.over2<10||restored.max!==0)errors.push('marking lifecycle mismatch '+JSON.stringify({marked,restored}));
          canvas.setProps(p=>({postprocessing:{...p.postprocessing,outline:{name:'on',params:{...PD.getDefaultValues(OutlineParams),includeTransparent:true,width:0.006}},occlusion:{name:'on',params:{...PD.getDefaultValues(SsaoParams),distance:4,resolutionScale:1,transparentThreshold:1}}}}));
          const effects=await capture();
          const product=canvas.products?.get('transparentDepth');
          if(!product)throw Error('missing transparent depth');
          const data=await graphics.readTextureData(product.texture);
          if(!(data.array instanceof Uint8Array)||data.width!==Size||data.height!==Size)throw Error('unexpected depth data');
          const sample=(p:Vec4)=>{
            const x=Math.floor(p[0]),y=Math.floor(p[1]);let nonzero=0,maxAlpha=0;
            for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
              const i=4*((y+dy)*Size+x+dx);
              nonzero+=Number(!!(data.array[i]||data.array[i+1]||data.array[i+2]));maxAlpha=Math.max(maxAlpha,data.array[i+3]);
            }
            return {nonzero,maxAlpha};
          };
          const depth={left:sample(pixel(-3,3)),right:sample(pixel(3))};
          if(depth.left.nonzero!==0)errors.push('transparent depth leaked behind opaque sphere');
          console.log('FUZZYMIXED1591 '+JSON.stringify({backend:profile.id,mode,alpha,picks,baseHash:await hash(base),selectedHash:await hash(selected),clearedHash:await hash(cleared),effectsHash:await hash(effects),marked,restored,depth}));
          errors.push(...instance.takeErrors());
        }finally{
          canvas.setOutput('drawing-buffer');output.destroy();instance.dispose();
        }
      }
    }
    return errors;
  },
}];
