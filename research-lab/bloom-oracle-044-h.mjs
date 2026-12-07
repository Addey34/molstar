// Mathematical model only: no shader execution or GPU precision claim.
// Independent physical texel-center geometry and scalar tensor-product interpolation.
function audit(){
const size=(n,f)=>Math.max(1,Math.round(n/f));
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const results={axes:0,undercovered:0,oldDownMismatch:0,newDownMismatch:0,oldUpMismatch:0,newUpMismatch:0,contextCases:0,oldContextMismatch:0,newContextMismatch:0,maxOldDown:0,maxOldUp:0,maxOldContext:0,examples:[],kernels:0,maxKernelError:0};
for(let n=1;n<=513;n++)for(let level=1;level<=7;level++){
 const f=2**level, a=size(n,f/2), b=size(n,f);results.axes++;
 if(b*f<n){results.undercovered++;if(results.examples.length<8)results.examples.push({n,level,allocated:b,needed:Math.ceil(n/f),uncovered:n-b*f});}
 // The physical center of a coarse cell is (j+1/2)*f; express it in fine-cell units.
 let od=0,nd=0,ou=0,nu=0;
 for(let j=0;j<b;j++){const expected=(j+.5)*f/(f/2);od=Math.max(od,Math.abs((j+.5)*a/b-expected));nd=Math.max(nd,Math.abs((j+.5)*2-expected));}
 for(let j=0;j<a;j++){const expected=(j+.5)*(f/2)/f;ou=Math.max(ou,Math.abs((j+.5)*b/a-expected));nu=Math.max(nu,Math.abs((j+.5)*.5-expected));}
 results.oldDownMismatch+=+(od>1e-10);results.newDownMismatch+=+(nd>1e-10);results.oldUpMismatch+=+(ou>1e-10);results.newUpMismatch+=+(nu>1e-10);results.maxOldDown=Math.max(results.maxOldDown,od);results.maxOldUp=Math.max(results.maxOldUp,ou);
 // Physical tile origin in the frame, aligned to the coarse lattice; outer reaches the right edge.
 for(let o=f;o<n;o+=f*3){const t=n-o, m=size(t,f/2);let old=0,cur=0;for(const j of [0,m-1]){const expected=(o+(j+.5)*f/2)/f;const uv=(j+.5)/m;old=Math.max(old,Math.abs((uv*t/n+o/n)*b-expected));cur=Math.max(cur,Math.abs((uv*m/(2*b)+o/(f*b))*b-expected));}results.contextCases++;results.oldContextMismatch+=+(old>1e-10);results.newContextMismatch+=+(cur>1e-10);results.maxOldContext=Math.max(results.maxOldContext,old);}
}
// Independent interpolation: integrate the four nonzero tensor-product triangular basis weights in texel-center coordinates.
// Candidate model: normalized UV, clamped to half-texel inset, then conventional bilinear interpolation.
function basis(img,w,h,x,y){x=clamp(x,.5,w-.5);y=clamp(y,.5,h-.5);let v=0;for(let j=0;j<h;j++)for(let i=0;i<w;i++)v+=img[j*w+i]*Math.max(0,1-Math.abs(x-i-.5))*Math.max(0,1-Math.abs(y-j-.5));return v;}
function sample(img,w,h,u,v){const x=clamp(u,.5/w,1-.5/w)*w-.5,y=clamp(v,.5/h,1-.5/h)*h-.5;const i=Math.floor(x),j=Math.floor(y),p=x-i,q=y-j;const at=(a,b)=>img[clamp(b,0,h-1)*w+clamp(a,0,w-1)];return (at(i,j)*(1-p)+at(i+1,j)*p)*(1-q)+(at(i,j+1)*(1-p)+at(i+1,j+1)*p)*q;}
const down=[[0,0,4],[-1,-1,1],[1,-1,1],[-1,1,1],[1,1,1]];
for(const w of [1,2,3,5,7,8,15,16,17])for(const h of [1,3,4,7,8,9])for(const kind of [0,1,2,3]){const img=Array.from({length:w*h},(_,i)=>kind===0?.37:kind===1?+(i===w*h-1):kind===2?(i%2):((i*37+13)%101)/100);
for(const [direction,taps,ow,oh,ratio] of [["down",down,size(w,2),size(h,2),2],...([.75,1,1.49].map(s=>["up",[[-s,0,1],[s,0,1],[0,-s,1],[0,s,1],[-s/2,-s/2,2],[s/2,-s/2,2],[-s/2,s/2,2],[s/2,s/2,2]],2*w-1,2*h-1,.5]))]){
for(const karis of direction==="down"?[false,true]:[false])for(let y=0;y<oh;y++)for(let x=0;x<ow;x++){let a=0,b=0,wa=0,wb=0;for(const [dx,dy,k] of taps){const p=basis(img,w,h,(x+.5)*ratio+dx,(y+.5)*ratio+dy);const q=sample(img,w,h,((x+.5)*ratio+dx)/w,((y+.5)*ratio+dy)/h);const ka=k/(karis?1+p:1),kb=k/(karis?1+q:1);a+=p*ka;b+=q*kb;wa+=ka;wb+=kb;}results.maxKernelError=Math.max(results.maxKernelError,Math.abs(a/wa-b/wb));results.kernels++;}
}}
if(results.newDownMismatch||results.newUpMismatch||results.newContextMismatch||results.maxKernelError>1e-12||!results.undercovered||!results.oldDownMismatch)throw Error(JSON.stringify(results));
return results;
}
console.log(JSON.stringify(audit(), null, 2));
