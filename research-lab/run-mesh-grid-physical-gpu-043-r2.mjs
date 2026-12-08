import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const cwd=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const base='edf9a5668bf2d389672c724308119a24373072a6';
const src='packages/graphics/src/repr/structure/units-visual.ts';
const test='packages/plugin/headless/src/_test/webgpu-element-grid-visibility.test.ts';
const win=process.platform==='win32';
const env={...process.env,MOLSTAR_REQUIRE_WEBGPU:'1',MOLSTAR_GRID_PHYSICAL_GPU:'1',NO_COLOR:'1'};
const run=(exe,args,opts={})=>{
  const r=spawnSync(exe,args,{cwd,env,encoding:'utf8',maxBuffer:32*1024*1024,...opts});
  if(r.error) throw r.error;
  return r;
};
const git=(...args)=>{
  const r=run('git',args);
  assert.equal(r.status,0,r.stderr);
  return r.stdout.trim();
};
const command=(cmd,args,opts={})=>win
  ? run(process.env.ComSpec||'cmd.exe',['/d','/c',[cmd,...args].join(' ')],opts)
  : run(cmd,args,opts);
assert.equal(git('branch','--show-current'),'lab/mesh-grid-physical-gpu-043-r2','Use the dedicated fresh clone');
assert.equal(git('rev-parse','HEAD^'),'bab9276f0f1757d47e2c7c9fd64e4ace2fdbc64c','Unexpected experiment parent');
assert.equal(git('status','--porcelain'),'','Working tree must be clean');
assert.equal(git('hash-object',src),'18c25eb6ae5c40ab2540091800e702a7f40393bf');
assert.equal(git('rev-parse',base+':'+src),'a5a922df8a7f06290e43f67f06e47c4598d1090f');
assert.match(process.version,/^v22\./,'Use Node 22');
const pnpm=command('pnpm',['--version']);
assert.equal(pnpm.status,0,pnpm.stderr);
assert.equal(pnpm.stdout.trim(),'12.15.0','Use the pinned pnpm version');
const reportDir=fs.mkdtempSync(path.join(cwd,'.cache','grid-gpu-'));
const metadata=run('nvidia-smi',['--query-gpu=name,driver_version,pci.device_id','--format=csv,noheader']);
assert.equal(metadata.status,0,metadata.stderr);
assert.match(metadata.stdout,/NVIDIA|GeForce/i);
const rows=[];
const output={commit:git('rev-parse','HEAD'),base,node:process.version,pnpm:pnpm.stdout.trim(),platform:process.platform,gpus:metadata.stdout.trim(),rows};
const restore=()=>git('restore','--source=HEAD','--',src);
const parse=(text,marker)=>{
  const lines=text.replace(/\x1b\[[0-9;]*m/g,'').split(/\r?\n/).filter(l=>l.trimStart().startsWith(marker+' {'));
  assert.equal(lines.length,1,'Missing or duplicate '+marker);
  return JSON.parse(lines[0].slice(lines[0].indexOf(marker)+marker.length+1));
};
try {
  for(const variant of ['original-a','candidate-a','candidate-b','original-b']){
    restore();
    const original=variant.startsWith('original');
    if(original)git('restore','--source='+base,'--',src);
    console.log('RUN',variant);
    const r=command('pnpm',['native:run','--','pnpm','test:unit',test,'--mode','pr','--testTimeout=180000','--hookTimeout=180000','--maxWorkers=1','--reporter=verbose'],{timeout:240000});
    const raw=(r.stdout||'')+'\n'+(r.stderr||'');
    fs.writeFileSync(path.join(reportDir,variant+'.log'),raw);
    const frame=parse(raw,'GRID043R2FRAME');
    const adapter=parse(raw,'GRID043R2ADAPTER');
    const row={variant,exit:r.status,adapter,frame,source:git('hash-object',src)};
    rows.push(row);
    console.log(JSON.stringify(row));
    assert.equal(r.status,original?1:0,'Unexpected test exit; inspect raw logs');
    assert.ok(frame.referenceVsBlank.changed>0,'Reference is blank');
    assert.equal(frame.repeat.changed,0,'Repeat differs');
    if(original){
      assert.equal(frame.observedVsBlank.changed,0);
      assert.ok(frame.observedVsReference.changed>0);
    }else{
      assert.equal(frame.observedVsReference.changed,0);
    }
    assert.match(JSON.stringify(adapter),/nvidia|10de|geforce/i);
    assert.notEqual(adapter.isFallbackAdapter,true);
  }
  assert.deepEqual(rows[0].adapter,rows[1].adapter);
  assert.deepEqual(rows[0].adapter,rows[2].adapter);
  assert.deepEqual(rows[0].adapter,rows[3].adapter);
  assert.deepEqual(rows[0].frame,rows[3].frame);
  assert.deepEqual(rows[1].frame,rows[2].frame);
  for(const row of rows)assert.deepEqual(row.frame.referenceVsBlank,rows[0].frame.referenceVsBlank);
  output.verdict='PHYSICAL_NVIDIA_FRAMEBUFFER_DIFFERENTIAL_PASSED';
}catch(e){
  output.verdict='INCOMPLETE_OR_FAILED';
  output.error=String(e);
  process.exitCode=1;
}finally{
  restore();
  assert.equal(git('diff','--name-only'),'');
  fs.writeFileSync(path.join(reportDir,'report.json'),JSON.stringify(output,null,2));
  console.log('REPORT',JSON.stringify(output));
  console.log('RAW_LOGS',reportDir);
}
