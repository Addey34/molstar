const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require(path.join(process.env.PW_ROOT,'node_modules/playwright'));
const root=process.argv[2];
const server=http.createServer((req,res)=>{
  const urls={'/':'index.html','/viewer.js':'viewer.js','/fixture.cif':'fixture.cif'};
  const file=urls[req.url];
  if(!file){res.writeHead(404);res.end();return;}
  res.setHeader('content-type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':'text/plain');
  res.end(fs.readFileSync(path.join(root,file)));
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  try {
    const page=await browser.newPage({viewport:{width:900,height:700},deviceScaleFactor:1});
    page.on('pageerror',e=>console.error('pageerror',e.message));
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.waitForFunction(()=>window.result||window.failure,{},{timeout:60000});
    const result=await page.evaluate(()=>({result:window.result,failure:window.failure}));
    if(result.failure)throw Error(result.failure);
    const info=result.result;
    console.log(JSON.stringify(info));
    fs.writeFileSync(path.join(root,'result.json'),JSON.stringify(info,null,2));
    await page.screenshot({path:path.join(root,'viewer.png')});
    const fixed=process.argv[3]==='fixed';
    assert.equal(info.number,fixed?2:1);
    assert.equal(info.operators,fixed?2:1);
    assert.deepEqual(info.size,fixed?[10,20,30]:[1,1,1]);
    assert.equal(info.unitcell,fixed);
    assert(info.renderObjects>0&&info.canvas[0]>0&&info.canvas[1]>0);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
