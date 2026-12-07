// Diagnostic only: scalar f32 approximations, not a native shader or full edge-search oracle.
function auditNearest() {
  const f=Math.fround;
  const cases=[31,97,128,192,223,256,319,511,1024,2048,4096,8191,16384];
  const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
  const result=[];
  for(const size of cases){
    let sampleCount=0,centerDiff=0,halfDiff=0,searchDiff=0,first=null;
    const inv=f(1/size), reconstructed=f(1/inv), half=f(0.5/size);
    for(const [lo,hi] of [[0,size],[3,size-2],[Math.floor(size/4),Math.floor(3*size/4)]]){
      const boundLo=f(lo/size),boundHi=f(hi/size);
      const oldRead=u=>clamp(Math.floor(f(f(clamp(u,f(boundLo+half),f(boundHi-half)))*size)),0,size-1);
      const pixelRead=p=>clamp(Math.floor(p),lo,hi-1);
      for(let x=lo;x<hi;x++){
        const p=f(x+0.5),u=f(p/reconstructed);
        for(const [kind,offset] of [["center",0],["center",-1],["center",1],["half",-0.5],["half",0.5],["search",-5.5],["search",5.5],["search",-18.5],["search",18.5]]){
          const a=oldRead(f(u+f(inv*offset))),b=pixelRead(f(p+offset));sampleCount++;
          if(a!==b){if(kind==="center")centerDiff++;else if(kind==="half")halfDiff++;else searchDiff++;if(!first)first={lo,hi,x,kind,offset,original:a,pixel:b};}
        }
      }
    }
    result.push({size,sampleCount,centerDiff,halfDiff,searchDiff,first});
  }
  return result;
}
const rows=auditNearest();
const totals=rows.reduce((a,r)=>({samples:a.samples+r.sampleCount,center:a.center+r.centerDiff,half:a.half+r.halfDiff,search:a.search+r.searchDiff}),{samples:0,center:0,half:0,search:0});
console.log(JSON.stringify({rows,totals},null,2));
