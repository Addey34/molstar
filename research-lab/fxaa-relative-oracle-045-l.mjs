// Scalar f32 model, independent tensor-product weights; no actual GPU sampler or full FXAA claim.
function audit(){
const F=Math.fround,C=(x,a,b)=>Math.max(a,Math.min(x,b)),mix=(a,b,t)=>F(F(a*F(1-t))+F(b*t)),add=(a,b)=>F(a+b),mul=(a,b)=>F(a*b);
const val=(x,y)=>F(((x*37+y*71+13)%251)/250);
const r={bounds:0,boundErrors:0,samples:0,oracleMax:0,translationErrors:0,normalizedErrors:0,maxNormalized:0,finalSamples:0,absoluteOffsetErrors:0,relativeErrors:0,maxAbsolute:0,offsetRangeCases:0,rangeErrors:0};
function weights(x,lo,hi){x=C(x-.5,lo,hi);let a=Math.floor(x);return [[a,1-(x-a)],[Math.min(a+1,hi),x-a]]}
function basis(x,y,b,ox,oy){let s=0;for(const [i,p] of weights(x,b[0],b[2]))for(const [j,q] of weights(y,b[1],b[3]))s+=p*q*val(i+ox,j+oy);return s}
function read(x,y,b,ox,oy){const u=C(F(x-.5),b[0],b[2]),v=C(F(y-.5),b[1],b[3]),i=Math.floor(u),j=Math.floor(v),p=F(u-i),q=F(v-j),i1=Math.min(i+1,b[2]),j1=Math.min(j+1,b[3]);return mix(mix(val(i+ox,j+oy),val(i1+ox,j+oy),p),mix(val(i+ox,j1+oy),val(i1+ox,j1+oy),p),q)}
function normalized(x,y,w,h,dx,dy){return [mul(add(F(x/w),mul(F(1/w),dx)),w),mul(add(F(y/h),mul(F(1/h),dy)),h)]}
for(const n of [1,2,3,7,31,127,128,129,223,319,1023,4095,8191,16384,32767])for(const a of [0,Math.floor(n/3),n-1])for(const b of [a+1,n]){const lo=Math.round(mul(F(a/n),n)),hi=Math.round(mul(F(b/n),n))-1;r.bounds++;r.boundErrors+=+(lo!==a||hi!==b-1)}
for(const [w,h] of [[319,223],[223,319],[1023,767],[4095,2161],[16384,8191]])for(const [ox,oy] of [[0,0],[64,32],[128,96]]){if(ox+128>w||oy+128>h)continue;const full=[0,0,w-1,h-1],tile=[0,0,127,127];for(const x of [32.5,49.5,64.5,79.5,94.5])for(const y of [32.5,61.5,94.5])for(const dx of [-26.5,-8,-2,-1,-.5,0,.5,1,2,8,26.5])for(const dy of [-1,-.5,0,.5,1]){
const a=read(x+ox+dx,y+oy+dy,full,0,0),b=read(x+dx,y+dy,tile,ox,oy),ref=basis(x+dx,y+dy,tile,ox,oy);r.samples++;r.oracleMax=Math.max(r.oracleMax,Math.abs(b-ref));r.translationErrors+=+(a!==b);
const [u,v]=normalized(x+ox,y+oy,w,h,dx,dy),[s,t]=normalized(x,y,128,128,dx,dy),e=Math.abs(read(u,v,full,0,0)-read(s,t,tile,ox,oy));r.normalizedErrors+=+(e>0);r.maxNormalized=Math.max(r.maxNormalized,e);
}
for(const x of [32.5,63.5,95.5])for(const y of [32.5,64.5,95.5])for(const sign of [-1,1])for(const axis of [0,1])for(const t of [.00001,.001,.017,.03125,.1,.1234567,.333333,.499999,.7,1]){
const d=F(t),dx=axis?0:sign,dy=axis?sign:0,a=read(add(x+ox,mul(dx,d)),add(y+oy,mul(dy,d)),full,0,0),b=read(add(x,mul(dx,d)),add(y,mul(dy,d)),tile,ox,oy),ra=mix(read(x+ox,y+oy,full,0,0),read(x+ox+dx,y+oy+dy,full,0,0),d),rb=mix(read(x,y,tile,ox,oy),read(x+dx,y+dy,tile,ox,oy),d);r.finalSamples++;r.absoluteOffsetErrors+=+(a!==b);r.relativeErrors+=+(ra!==rb);r.maxAbsolute=Math.max(r.maxAbsolute,Math.abs(a-b));}}
for(let a=1;a<=60;a+=.5)for(let b=1;b<=60;b+=.5)for(const q of [0,.3,1])for(const s of [0,.1,.5,.9,1]){const e=F(.5-F(Math.min(a,b)/F(a+b))),z=F(F(F(3-2*s)*s)*s),v=Math.max(e,F(F(z*z)*q));r.offsetRangeCases++;r.rangeErrors+=+(!(v>=0&&v<=1))}
if(r.boundErrors||r.translationErrors||r.relativeErrors||r.rangeErrors||r.oracleMax>2e-7||!r.normalizedErrors||!r.absoluteOffsetErrors)throw Error(JSON.stringify(r));return r;
}
console.log(JSON.stringify(audit(), null, 2));
