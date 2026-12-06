const assert=require('node:assert/strict');
const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {chromium}=require(path.join(process.env.PW_ROOT,'node_modules/playwright'));
const root=process.argv[2], label=process.argv[3];
const files={'/':'index.html','/viewer.js':'viewer.js','/fixture.cif':'fixture.cif'};
const server=http.createServer((req,res)=>{
  const file=files[req.url];
  if(!file){res.writeHead(404);res.end();return;}
  res.setHeader('content-type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':'text/plain');
  res.end(fs.readFileSync(path.join(root,file)));
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  try {
    const page=await browser.newPage({viewport:{width:900,height:700},deviceScaleFactor:1});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.waitForFunction(()=>window.result||window.failure,{},{timeout:60000});
    const state=await page.evaluate(()=>({result:window.result,failure:window.failure}));
    if(state.failure)throw Error(state.failure);
    const info={...state.result,errors,label};
    fs.writeFileSync(path.join(root,'result.json'),JSON.stringify(info,null,2));
    await page.screenshot({path:path.join(root,'viewer.png')});
    console.log(JSON.stringify(info));
    const fixed=label.endsWith('-fixed'), real=fixed||label==='5.6.1', a=real?4.1043564:1;
    const expected=[[0,0,0],[a/2,a/2,0],[a/2,0,a/2],[0,a/2,a/2]];
    assert.equal(info.number,fixed?2:1);
    assert.equal(info.operators,fixed?2:1);
    assert(info.size.every(v=>Math.abs(v-a)<1e-8));
    assert(Math.abs(info.volume-a**3)<1e-6);
    assert.equal(info.xyz.length,4);
    // Compare position set (model ordering may differ from CIF order).
    for(const pos of expected) assert(info.xyz.some(p=>p.every((v,i)=>Math.abs(v-pos[i])<1e-6)),JSON.stringify(info.xyz));
    assert.equal(info.unitcell,real);
    assert(info.renderObjects>=1&&info.canvas[0]>0&&info.canvas[1]>0);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
