// Scalar double-precision model; not a native shader or hardware test.
// Full chains, aligned tile gather/reconstruction and clamp geometry.
function audit(){
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b)),size=(n,k,mode)=>Math.max(1,(mode==="ceil"?Math.ceil:Math.round)(n/2**k));
const img=(w,h,fn)=>({w,h,d:Float64Array.from({length:w*h},(_,i)=>fn(i%w,Math.floor(i/w)))});
const get=(a,x,y)=>a.d[clamp(y,0,a.h-1)*a.w+clamp(x,0,a.w-1)];
function sample(a,x,y){x=clamp(x,.5,a.w-.5)-.5;y=clamp(y,.5,a.h-.5)-.5;const i=Math.floor(x),j=Math.floor(y),p=x-i,q=y-j;return (get(a,i,j)*(1-p)+get(a,i+1,j)*p)*(1-q)+(get(a,i,j+1)*(1-p)+get(a,i+1,j+1)*p)*q}
const dt=[[0,0,4],[-1,-1,1],[1,-1,1],[-1,1,1],[1,1,1]];
function down(a,w,h,karis){return img(w,h,(x,y)=>{let v=0,s=0;for(const [dx,dy,k] of dt){const p=sample(a,2*x+1+dx,2*y+1+dy),q=k/(karis?1+p:1);v+=q*p;s+=q}return v/s})}
function up(a,b,w,h,s,weight,lw,ox=0,oy=0){const t=s/2,taps=[[-s,0,1],[s,0,1],[0,-s,1],[0,s,1],[-t,-t,2],[t,-t,2],[-t,t,2],[t,t,2]];return img(w,h,(x,y)=>{let v=0;for(const [dx,dy,k] of taps)v+=k*sample(a,(x+.5)/2+ox+dx,(y+.5)/2+oy+dy);return weight*v/12+lw*get(b,x,y)})}
function pyramid(a,n,m){const d=[a];for(let k=1;k<=n;k++)d.push(down(d[k-1],size(a.w,k,m),size(a.h,k,m),k===1));return d}
function finish(d,n,s){let a=d[n];for(let k=n-1;k>=1;k--){const m=n-k;a=up(a,d[k],d[k].w,d[k].h,s,m/(m+1),1/(m+1))}return up(a,a,d[0].w,d[0].h,s,.6*n,0)}
function diff(a,b){if(a.w!==b.w||a.h!==b.h)throw Error("shape");let max=0,sum=0;for(let i=0;i<a.d.length;i++){const e=Math.abs(a.d[i]-b.d[i]);max=Math.max(max,e);sum+=e}return {max,mean:sum/a.d.length}}
const crop=(a,x,y,w,h)=>img(w,h,(i,j)=>get(a,x+i,y+j)),flip=a=>img(a.w,a.h,(x,y)=>get(a,x,a.h-1-y));
function tiled(a,n,split,m,s){
const f=2**(split+1),step=3*f,overlap=4*f,g=img(size(a.w,split+1,m),size(a.h,split+1,m),()=>0),writes=new Uint8Array(g.d.length),tiles=[];
const edge=(x,N,M)=>x===N?M:x/f;
for(let y=0;y<a.h;y+=step)for(let x=0;x<a.w;x+=step){const x1=Math.min(a.w,x+step),y1=Math.min(a.h,y+step),ox=Math.max(0,x-overlap),oy=Math.max(0,y-overlap),ex=Math.min(a.w,x1+overlap),ey=Math.min(a.h,y1+overlap),d=pyramid(crop(a,ox,oy,ex-ox,ey-oy),split+1,m),z=d[split+1];for(let j=edge(y,a.h,g.h);j<edge(y1,a.h,g.h);j++)for(let i=edge(x,a.w,g.w);i<edge(x1,a.w,g.w);i++){const sx=i-ox/f,sy=j-oy/f;if(sx<0||sy<0||sx>=z.w||sy>=z.h)throw Error("gather range");g.d[j*g.w+i]=get(z,sx,sy);writes[j*g.w+i]++}tiles.push({x,y,x1,y1,ox,oy,d})}
if(writes.some(v=>v!==1))throw Error("gather coverage");
const full=pyramid(a,n,m),gd=diff(g,full[split+1]).max,c=[];c[split+1]=g;for(let k=split+2;k<=n;k++)c[k]=down(c[k-1],size(a.w,k,m),size(a.h,k,m),false);let common=c[n];for(let k=n-1;k>=split+1;k--){const q=n-k;common=up(common,c[k],c[k].w,c[k].h,s,q/(q+1),1/(q+1))}
const out=img(a.w,a.h,()=>0);for(const {x,y,x1,y1,ox,oy,d} of tiles){let z=common;for(let k=split;k>=1;k--){const q=n-k;z=up(z,d[k],d[k].w,d[k].h,s,q/(q+1),1/(q+1),k===split?ox/f:0,k===split?oy/f:0)}z=up(z,z,d[0].w,d[0].h,s,.6*n,0);for(let j=y;j<y1;j++)for(let i=x;i<x1;i++)out.d[j*a.w+i]=get(z,i-ox,j-oy)}return {out,gd}}
const r={full:0,changed:0,maxDiff:0,evenChanged:0,constantFailures:0,nonFinite:0,edgeCases:0,edgeChanged:0,maxEdge:0,orientationCases:0,orientationChanged:{round:0,ceil:0},maxOrientation:{round:0,ceil:0},tileCases:0,guardCases:0,tileFailures:{round:0,ceil:0},maxTile:{round:0,ceil:0},maxGather:{round:0,ceil:0},viewportCases:0,inverted:{round:0,ceil:0},examples:[]};
for(const [w,h] of [[1,1],[1,9],[5,7],[9,9],[15,17],[16,16],[17,16],[29,37],[32,48]])for(const n of [2,3,4])for(const s of [.75,1.49])for(const kind of ["constant","center","left","right","top","bottom","corner","pattern"]){
const a=img(w,h,(x,y)=>kind==="constant"?.37:kind==="center"?+(x===(w>>1)&&y===(h>>1)):kind==="left"?+(x===0&&y===(h>>1)):kind==="right"?+(x===w-1&&y===(h>>1)):kind==="top"?+(y===0&&x===(w>>1)):kind==="bottom"?+(y===h-1&&x===(w>>1)):kind==="corner"?+(x===w-1&&y===h-1):((x*37+y*23+11)%101)/100);
const b=finish(pyramid(a,n,"round"),n,s),c=finish(pyramid(a,n,"ceil"),n,s),e=diff(b,c);r.full++;r.changed+=+(e.max>1e-10);r.maxDiff=Math.max(r.maxDiff,e.max);if(w%2**n===0&&h%2**n===0&&e.max>1e-10)r.evenChanged++;
if(["left","right","top","bottom","corner"].includes(kind)){r.edgeCases++;r.edgeChanged+=+(e.max>1e-10);r.maxEdge=Math.max(r.maxEdge,e.max)}
if(kind==="constant"&&[b,c].some(z=>z.d.some(v=>Math.abs(v-.37*.6*n)>1e-10)))r.constantFailures++;if([b,c].some(z=>z.d.some(v=>!Number.isFinite(v))))r.nonFinite++;
if(e.max>.05&&r.examples.length<5)r.examples.push({w,h,n,s,kind,...e});
if(kind==="pattern"||kind==="corner"){r.orientationCases++;for(const m of ["round","ceil"]){const z=flip(finish(pyramid(flip(a),n,m),n,s)),v=diff(m==="round"?b:c,z).max;r.orientationChanged[m]+=+(v>1e-10);r.maxOrientation[m]=Math.max(r.maxOrientation[m],v)}}}
for(const [w,h] of [[29,37],[49,53]])for(const band of [0,8])for(const n of [3,4])for(const split of [1,2])for(const m of ["round","ceil"]){const a=img(w+2*band,h+2*band,(x,y)=>((x*17+y*31+5)%101)/100),b=finish(pyramid(a,n,m),n,.75),t=tiled(a,n,split,m,.75),e=diff(crop(b,band,band,w,h),crop(t.out,band,band,w,h)).max;r.tileCases++;r.guardCases+=+(band>0);r.tileFailures[m]+=+(e>1e-10||t.gd>1e-10);r.maxTile[m]=Math.max(r.maxTile[m],e);r.maxGather[m]=Math.max(r.maxGather[m],t.gd)}
for(let w=2;w<=65;w++)for(let span=1;span<w;span++)for(let k=1;k<=4;k++){r.viewportCases++;for(const m of ["round","ceil"])if(span/w+1e-12<1/size(w,k,m))r.inverted[m]++}
if(r.evenChanged||r.constantFailures||r.nonFinite)throw Error(JSON.stringify(r));return r;
}
console.log(JSON.stringify(audit(), null, 2));
