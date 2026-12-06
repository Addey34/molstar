// CPU proof only. Byte accounting includes typed-array payload, not JS objects/GC or GPU alignment.
function runStreaming() {
  const assert=(b,m)=>{if(!b)throw Error(m)};
  const W=128,H=128,T=8,P=W*H,channels=4,tiles=P/T**2,frameBytes=P*channels;
  // Pure function of sample and pixel; permits deterministic regeneration without storing a stack.
  function sample(scene,n,s) {
    const v=new Uint8Array(frameBytes);
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      const j=(y*W+x)*4, dx=((s*7)%n)/n-.5,dy=((s*11)%n)/n-.5;
      const inside=(x-64+dx)**2+(y-64+dy)**2<43**2;
      const checker=((Math.floor((x+dx)*2)+Math.floor((y+dy)*2))%2===0);
      let c=scene==="flat"?127:scene==="silhouette"?(inside?51:240):scene==="dense"?(checker?51:240):0;
      for(let k=0;k<4;k++){
        if(scene==="noise"){
          let z=(Math.imul(j+k+1,0x9e3779b1)^Math.imul(s+1,0x85ebca6b))>>>0;
          z=Math.imul(z^(z>>>16),0x7feb352d);z=Math.imul(z^(z>>>15),0x846ca68b);
          v[j+k]=(z^(z>>>16))&255;
        }else v[j+k]=k===3?255:c;
      }
    }return v;
  }
  function tileCopy(frame, tileId, target, offset) {
    const tx=tileId%(W/T),ty=Math.floor(tileId/(W/T));
    for(let y=0;y<T;y++){
      const src=((ty*T+y)*W+tx*T)*4;
      target.set(frame.subarray(src,src+T*4),offset+y*T*4);
    }
  }
  function different(a,b,id){
    const tx=id%(W/T),ty=Math.floor(id/(W/T));
    for(let y=0;y<T;y++){
      const j=((ty*T+y)*W+tx*T)*4;
      for(let k=0;k<T*4;k++)if(a[j+k]!==b[j+k])return true;
    }return false;
  }
  function cache(scene,n,budget) {
    const table=new Int32Array(tiles).fill(-1),first=sample(scene,n,0),blocks=[];
    const blockBytes=(n-1)*T*T*4,baseBytes=first.byteLength+table.byteLength;
    let used=baseBytes,late=0,backfilled=0;
    assert(used<=budget,"budget too small for first sample");
    for(let s=1;s<n;s++){
      const current=sample(scene,n,s);
      for(let id=0;id<tiles;id++){
        if(table[id]<0&&different(first,current,id)){
          if(used+blockBytes>budget)return {fallback:true,used,late,backfilled,abortedAt:s,slots:blocks.length};
          table[id]=blocks.length;
          const block=new Uint8Array(blockBytes);
          blocks.push(block);used+=blockBytes;
          // Previous samples in this tile were identical to the first, by construction.
          for(let k=1;k<s;k++)tileCopy(first,id,block,(k-1)*T*T*4);
          if(s>1)late++;
          backfilled+=s-1;
        }
        if(table[id]>=0)tileCopy(current,id,blocks[table[id]],(s-1)*T*T*4);
      }
    }
    return {fallback:false,used,late,backfilled,slots:blocks.length,first,table,blocks};
  }
  function accumulate(scene,n,action,encoded) {
    const out=new Float64Array(frameBytes);
    for(let s=0;s<n;s++){
      const frame=encoded?null:sample(scene,n,s);
      const w=1/n+(1/32)*(-.5+(s+.5)/n);
      for(let p=0;p<P;p++){
        const x=p%W,y=Math.floor(p/W),id=Math.floor(y/T)*W/T+Math.floor(x/T);
        const slot=encoded?encoded.table[id]:-1;
        const alpha=((p*13+s*7+action*5)%17)/16;
        for(let k=0;k<4;k++){
          const j=p*4+k;
          const c=!encoded?frame[j]:(s===0||slot<0)?encoded.first[j]:encoded.blocks[slot][((s-1)*T*T+(y%T)*T+x%T)*4+k];
          const premult=alpha*(k===3?1:((p+k*7+action*3)%11)/10);
          out[j]+=w*(c/255*(1-alpha)+premult);
        }
      }
    }return out;
  }
  const rows=[];
  for(const scene of ["flat","silhouette","dense","noise"])for(const n of [4,16,32]){
    const dense=frameBytes*n,budget=Math.floor(dense*.5),enc=cache(scene,n,budget);
    assert(enc.used<=budget,"retained cap violated");
    let maxError=0;
    for(let action=0;action<3;action++){
      const expected=accumulate(scene,n,action,null);
      // A rejected cache takes the direct streaming path (recomputation).
      const actual=accumulate(scene,n,action,enc.fallback?null:enc);
      for(let j=0;j<expected.length;j++)maxError=Math.max(maxError,Math.abs(expected[j]-actual[j]));
    }
    assert(maxError===0,"non-exact reconstruction");
    rows.push({scene,n,denseBytes:dense,budget,retainedUsedBeforeFallback:enc.used,retainedRatio:enc.used/dense,fallback:enc.fallback,slots:enc.slots,lateTiles:enc.late,backfilledTileSamples:enc.backfilled,abortedAt:enc.abortedAt??null,maxError,constructionLogicalPeakBound:enc.used+frameBytes});
  }
  assert(rows.filter(r=>r.scene==="silhouette").every(r=>!r.fallback),"silhouette unexpectedly rejected");
  assert(rows.filter(r=>r.scene==="noise").every(r=>r.fallback),"noise cap failed");
  assert(rows.some(r=>r.lateTiles>0&&r.backfilledTileSamples>0),"late divergence not exercised");
  return rows;
}
console.log(JSON.stringify(runStreaming(), null, 2));
