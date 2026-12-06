// Fork-only CPU arithmetic model; not a GPU cache implementation.
// All synthetic byte samples already reside in memory: discovery peak not bounded.
// The 25% budget caps only retained sparse payload plus index table.
function run() {
  const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
  const width = 128, height = 128, pixels = width * height, tile = 8;
  const weights = n => Array.from({length:n}, (_,i)=>1/n + (1/32)*(-.5+(i+.5)/n));
  let seed = 0x7baf3291;
  const random = () => {seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296;};
  const build = (scene,n) => Array.from({length:n},(_,i)=>{
    const a = new Uint8Array(pixels*4);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const j=(y*width+x)*4;
      const dx=((i*7)%n)/n-.5, dy=((i*11)%n)/n-.5;
      const inside=(x-64+dx)**2+(y-64+dy)**2<43**2;
      const band=scene==="flat"?false:scene==="silhouette"?inside:scene==="dense"?((Math.floor((x+dx)*2)+Math.floor((y+dy)*2))%2===0):false;
      const value=scene==="noise"?Math.floor(random()*256):scene==="flat"?127:band?51:240;
      a[j]=value;a[j+1]=scene==="noise"?Math.floor(random()*256):value;a[j+2]=value;a[j+3]=scene==="noise"?Math.floor(random()*256):255;
    }return a;
  });
  const result=[];
  // Table entry -1 = tile invariant over samples, nonnegative = dense tile cache slot.
  function encode(samples,budget) {
    const n=samples.length, tiles=width/tile*height/tile, table=new Int32Array(tiles).fill(-1);
    let varying=0;
    for(let ty=0;ty<height/tile;ty++)for(let tx=0;tx<width/tile;tx++){
      let different=false;
      for(let s=1;s<n&&!different;s++)for(let y=0;y<tile&&!different;y++){
        const j=((ty*tile+y)*width+tx*tile)*4;
        for(let k=0;k<tile*4;k++)if(samples[s][j+k]!==samples[0][j+k]){different=true;break;}
      }
      if(different)table[ty*width/tile+tx]=varying++;
    }
    const payload=varying*tile*tile*n*4, bytes=table.byteLength+payload;
    if(bytes>budget)return {varying,bytes,fallback:true};
    const data=new Uint8Array(payload);
    for(let ty=0;ty<height/tile;ty++)for(let tx=0;tx<width/tile;tx++){
      const slot=table[ty*width/tile+tx];if(slot<0)continue;
      for(let s=0;s<n;s++)for(let y=0;y<tile;y++){
        const j=((ty*tile+y)*width+tx*tile)*4;
        data.set(samples[s].subarray(j,j+tile*4),((slot*n+s)*tile+y)*tile*4);
      }
    }
    return {table,data,varying,bytes,fallback:false};
  }
  for(const scene of ["flat","silhouette","dense","noise"])for(const n of [4,16,32]){
    const samples=build(scene,n), w=weights(n);
    assert(Math.abs(w.reduce((a,b)=>a+b,0)-1)<1e-12 && w.every(v=>v>0),"invalid weights");
    const denseBytes=pixels*n*4;
    const cache=encode(samples,denseBytes*.25);
    let maxError=0, legacyError=0;
    // Invariant tiles can read their exact common sample from an ideal unquantized mean.
    // For changing tiles recover all samples. New alpha is independent of cached colors.
    if(!cache.fallback){
      for(let p=0;p<pixels;p++){
        const x=p%width,y=Math.floor(p/width),slot=cache.table[Math.floor(y/tile)*width/tile+Math.floor(x/tile)];
        const j=p*4;
        for(let k=0;k<4;k++){
          let mean=0; for(let s=0;s<n;s++)mean+=samples[s][j+k]*w[s]/255;
          for(let action=0;action<3;action++){
            let exact=0,decoded=0,avgA=0,avgP=0;
            for(let s=0;s<n;s++){
              const a=((p*13+s*7+action*5)%17)/16;
              const premult=a*(k===3?1:((p+k*7+action*3)%11)/10);
              const cached=slot<0?mean:cache.data[((slot*n+s)*tile*tile+(y%tile)*tile+x%tile)*4+k]/255;
              exact+=w[s]*(samples[s][j+k]/255*(1-a)+premult);
              decoded+=w[s]*(cached*(1-a)+premult);
              avgA+=w[s]*a;avgP+=w[s]*premult;
            }
            maxError=Math.max(maxError,Math.abs(exact-decoded));
            legacyError=Math.max(legacyError,Math.abs(exact-(mean*(1-avgA)+avgP)));
          }
        }
      }
      assert(maxError<1e-12,`decode mismatch ${scene}/${n}: ${maxError}`);
    }else{
      assert(cache.bytes>denseBytes*.25 && !cache.data,"budget not enforced");
    }
    result.push({scene,n,varyingTiles:cache.varying,totalTiles:pixels/tile**2,cacheBytes:cache.bytes,denseBytes,ratio:cache.bytes/denseBytes,fallback:cache.fallback,maxError:cache.fallback?null:maxError,legacyMaxError:cache.fallback?null:legacyError});
  }
  assert(result.filter(x=>x.scene==="flat").every(x=>!x.fallback&&x.varyingTiles===0),"flat");
  assert(result.filter(x=>x.scene==="silhouette").every(x=>!x.fallback&&x.varyingTiles>0),"silhouette");
  assert(result.filter(x=>x.scene==="noise").every(x=>x.fallback),"noise");
  return result;
}
console.log(JSON.stringify(run(), null, 2));
