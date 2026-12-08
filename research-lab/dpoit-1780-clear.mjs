// Isolated WebGL2 DPOIT clear experiment, no engine changes.
// Compare original two FBOs, indexed masks if supported, and core clearBufferfv.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const browser=await chromium.launch({headless:true,args:['--use-angle=vulkan','--enable-features=Vulkan','--use-vulkan=native','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage();
  const result=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    const gl=canvas.getContext('webgl2');
    if(!gl)throw Error('WebGL2 unavailable');
    if(!gl.getExtension('EXT_color_buffer_float'))throw Error('float targets unavailable');
    const indexed=gl.getExtension('OES_draw_buffers_indexed');
    const debug=gl.getExtension('WEBGL_debug_renderer_info');
    const renderer=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
    const rows=[];
    const modes=['legacy','core',...(indexed?['indexed']:[])];
    const zero=new Float32Array([0,0,0,0]);
    const sentinel=new Float32Array([-99999,-99999,0,0]);
    const seed=new Float32Array([0.25,0.5,0.75,1]);
    for(const size of [64,256,1024]){
      const tex=(format)=>{
        const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
        gl.texStorage2D(gl.TEXTURE_2D,1,format,size,size);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
        return t;
      };
      const front=tex(gl.RGBA16F),back=tex(gl.RGBA16F),depth=tex(gl.RG32F);
      const rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH24_STENCIL8,size,size);
      const fbo=(textures,stencil)=>{
        const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);
        textures.forEach((t,i)=>gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+i,gl.TEXTURE_2D,t,0));
        if(stencil)gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_STENCIL_ATTACHMENT,gl.RENDERBUFFER,rb);
        gl.drawBuffers(textures.map((_,i)=>gl.COLOR_ATTACHMENT0+i));
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('incomplete FBO');
        return f;
      };
      const all=fbo([front,back,depth],true),colors=fbo([front,back],false);
      const counts={};
      const clear=(mode,value)=>{
        let binds=0,clears=0,masks=0,clearColors=0;
        const bind=f=>{gl.bindFramebuffer(gl.FRAMEBUFFER,f);binds++;};
        const cc=v=>{gl.clearColor(...v);clearColors++;};
        const c=()=>{gl.clear(gl.COLOR_BUFFER_BIT);clears++;};
        const cb=(i,v)=>{gl.clearBufferfv(gl.COLOR,i,v);clears++;};
        bind(all);
        if(mode==='legacy'){
          cc(value);c();bind(colors);cc(zero);c();bind(all);
        }else if(mode==='core'){
          cb(0,zero);cb(1,zero);cb(2,value);
        }else{
          const m=(i,on)=>{indexed.colorMaskiOES(i,on,on,on,on);masks++;};
          m(0,false);m(1,false);cc(value);c();m(0,true);m(1,true);m(2,false);cc(zero);c();
          gl.colorMask(false,false,false,false);gl.colorMask(true,true,true,true);masks+=2;
        }
        counts[mode]={binds,clears,masks,clearColors};
      };
      const check=()=>{
        const e=gl.getError();if(e!==gl.NO_ERROR)throw Error('GL error '+e);
      };
      const read=(attachment)=>{
        gl.bindFramebuffer(gl.FRAMEBUFFER,all);gl.readBuffer(gl.COLOR_ATTACHMENT0+attachment);
        const format=gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT),type=gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE);
        if(type!==gl.FLOAT)throw Error('unsupported read type '+type);
        const channels=format===gl.RG?2:format===gl.RGBA?4:0;
        if(!channels)throw Error('unexpected read format '+format);
        const a=new Float32Array(size*size*channels);gl.readPixels(0,0,size,size,format,type,a);check();
        return {channels,a};
      };
      const seedAll=()=>{
        gl.disable(gl.SCISSOR_TEST);gl.colorMask(true,true,true,true);gl.bindFramebuffer(gl.FRAMEBUFFER,all);
        for(let i=0;i<3;i++)gl.clearBufferfv(gl.COLOR,i,seed);
      };
      for(const scissor of [false,true]){
        for(const initial of [false,true]){
          const value=initial?new Float32Array([0,1,0,0]):sentinel;
          for(const mode of modes){
            seedAll();
            if(scissor){gl.enable(gl.SCISSOR_TEST);gl.scissor(3,5,size-8,size-12);}
            clear(mode,value);check();
            let errors=0;
            for(let attachment=0;attachment<3;attachment++){
              const {channels,a}=read(attachment);
              for(let y=0;y<size;y++)for(let x=0;x<size;x++){
                const inside=!scissor||(x>=3&&x<size-5&&y>=5&&y<size-7);
                const expected=inside?(attachment===2?value:zero):seed;
                for(let c=0;c<channels;c++)if(a[(y*size+x)*channels+c]!==expected[c])errors++;
              }
            }
            rows.push({size,scissor,initial,mode,errors,counts:counts[mode]});
          }
        }
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.deleteFramebuffer(all);gl.deleteFramebuffer(colors);gl.deleteRenderbuffer(rb);
      for(const t of [front,back,depth])gl.deleteTexture(t);
    }
    return {renderer,indexed:!!indexed,rows};
  });
  console.log('DPOIT1780 '+JSON.stringify(result));
  writeFileSync(process.env.REPORT_PATH||'dpoit1780.json',JSON.stringify(result,null,2));
  if(result.rows.some(r=>r.errors))throw Error('clear mismatch');
} finally {await browser.close();}
