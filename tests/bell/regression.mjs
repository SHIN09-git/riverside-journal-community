// A fresh directory receives only tracked files, not old runtime data, caches
// or personal settings. The already installed dependency tree is linked read-only
// by convention; no downloads or package-manager changes are needed.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {spawnSync,execFileSync} from 'node:child_process';
import {assert,pass,git,eq,sha,artifact,begin,base,official,manifest,dir,json,ref,contract} from './lab.mjs';
import {checkRecord,reviewFile} from './score.mjs';
const finish=begin('regression',{official});
const root=process.cwd(),baseId=git('rev-parse',base);
assert.equal(baseId,official,'Check precisely the 0.13 merged base');
assert.equal(git('rev-parse',base+'^{tree}'),'7e85a61b050727d4c6b2c69e69107d26a73da4de');
assert.equal(git('rev-parse',base+':package.json'),'bed25dd21fb81317d862e27095574151ca40c988');
const oldPackage=execFileSync('git',['show',base+':package.json']);
const old=JSON.parse(oldPackage),current=json('package.json');
const scripts=['build:bell','sample:bell','test:bell:unit','test:bell:browser','test:bell:faults','test:bell:regression','report:bell'];
const trimmed=structuredClone(current);
for(const k of scripts){assert.ok(!Object.hasOwn(old.scripts,k)&&Object.hasOwn(current.scripts,k));delete trimmed.scripts[k]}
assert.deepEqual(trimmed,old);
const delta=git('diff','--no-renames','--name-status','-z',base,'HEAD').split('\0').filter(Boolean);
const allowed=file=>/^(?:bell\.html|scripts\/bell-(?:build|sample)\.mjs|(?:docs|tests|src)\/bell\/.*)$/.test(file);
const added=[];
for(let i=0;i<delta.length;i+=2){
  const [status,f]=delta.slice(i,i+2);
  if(f==='package.json'){assert.equal(status,'M');continue}
  assert.equal(status,'A');assert.ok(allowed(f),'out-of-scope file '+f);added.push(f);
}
assert.ok(added.includes('bell.html')&&added.includes('src/bell/client/main.ts'));
const baseFiles=git('ls-tree','--name-only','-rz',base).split('\0').filter(Boolean);
const protectedFiles=['index.html','PLAY.md','src/world/save.ts','package-lock.json','scripts/build.mjs','scripts/play-sample.mjs','scripts/preview-013.mjs'];
const protectedIds=Object.fromEntries(protectedFiles.map(f=>{
  const v=git('rev-parse',base+':'+f);assert.equal(git('rev-parse','HEAD:'+f),v);return [f,v];
}));
const allFiles=git('ls-tree','-rz','HEAD').split('\0').filter(Boolean).map(s=>{
  const sep=s.indexOf('\t'),meta=s.slice(0,sep).split(' '),file=s.slice(sep+1);
  const bytes=fs.readFileSync(file);
  const sha1=meta[2];
  return {path:file,mode:meta[0],gitBlob:sha1,sha256:sha(bytes),size:bytes.length};
});
assert.equal(baseFiles.length+added.length,allFiles.length);
const scope=artifact('artifacts/source-manifest.json',{candidateCommit:git('rev-parse','HEAD'),parent:baseId,
  candidateTree:git('rev-parse','HEAD^{tree}'),added,registered:scripts,protectedIds,allFiles});
const env={...process.env};
if(env.RIVERSIDE_CHROMIUM)env.RIVERSIDE_CHROMIUM=path.resolve(env.RIVERSIDE_CHROMIUM);
const work=fs.mkdtempSync(path.join(os.tmpdir(),'rj-bell-clean-'));
const copy=f=>{
  const dst=path.join(work,f);fs.mkdirSync(path.dirname(dst),{recursive:true});
  assert.equal(fs.lstatSync(f).isFile(),true,'tracked source must be regular file '+f);
  fs.copyFileSync(f,dst);
};
const receipts=[];
function run(group,tag,args){
  const startedAt=new Date().toISOString();
  const r=spawnSync(process.execPath,args,{cwd:work,env,encoding:'utf8',maxBuffer:8*1024*1024});
  const output=(r.stdout||'')+(r.stderr||'');
  const file=artifact('logs/'+group+'-'+tag+'.txt','node '+args.join(' ')+'\n'+output.split(work).join('<isolated-checkout>').split(root).join('<project>')+'\nexit: '+r.status+'\n');
  receipts.push(file);
  if(r.error)throw r.error;
  if(r.status!==0){console.error(output.slice(-1800));throw Error(group+' '+tag+' failed, see '+file)}
  console.log(group,tag,'OK');
  return {startedAt,finishedAt:new Date().toISOString(),status:r.status,command:['node',...args],log:ref(file),output};
}
function suite(group){
  const results=[];
  const go=(tag,args)=>{const r=run(group,tag,args);const {output,...metadata}=r;results.push(metadata);return output};
  go('types',['node_modules/typescript/bin/tsc','--noEmit']);
  const test=go('test-013',['--import','tsx','--test','--test-concurrency=1','tests/preview-013.test.mjs','tests/next-worlds.test.mjs']);
  const n=name=>Number(test.match(new RegExp('(?:ℹ|#) '+name+' (\\d+)'))?.[1]);
  const checks={tests:n('tests'),pass:n('pass'),skipped:n('skipped'),fail:n('fail'),cancelled:n('cancelled')};
  assert.equal(checks.tests,19);assert.equal(checks.pass,19);assert.equal(checks.skipped+checks.fail+checks.cancelled,0);
  go('old-build',['scripts/build.mjs']);
  const build=json(path.join(work,'build/build.json'));
  go('old-browser',['tests/preview-013-browser.mjs']);
  return {results,checks,build};
}
const stats={};
try{
  for(const f of baseFiles)copy(f);
  fs.writeFileSync(path.join(work,'package.json'),oldPackage);
  const deps=fs.realpathSync('node_modules');
  fs.symlinkSync(deps,path.join(work,'node_modules'),process.platform==='win32'?'junction':'dir');
  stats.before=suite('base');
  for(const f of [...added,'package.json'])copy(f);
  stats.after=suite('candidate');
  assert.deepEqual(stats.before.checks,stats.after.checks);
  assert.deepEqual(stats.before.build,stats.after.build,'official client changed');
  run('candidate','bell-types',['node_modules/typescript/bin/tsc','-p','src/bell/tsconfig.json']);
  run('candidate','bell-build',['scripts/bell-build.mjs']);
  const next=json(path.join(work,'output/bell-manifest.json'));
  assert.deepEqual(next,manifest,'new checkout produced different bytes');
  const sample=await import(pathToFileURL(path.resolve(work,'scripts/bell-sample.mjs')).href);
  const server=await sample.serve(0);
  try{
    const response=await fetch(server.url+'bell.html');assert.equal(response.status,200);
    const page=Buffer.from(await response.arrayBuffer());assert.equal(sha(page),manifest.packageSha256);
    stats.freshPlayer={status:response.status,sha256:sha(page),bytes:page.length};
  }finally{server.http.close()}
  fs.unlinkSync(path.join(work,'node_modules'));
}finally{
  // Only the private directory created above, never the user's checkout.
  fs.rmSync(work,{recursive:true,force:true,maxRetries:3,retryDelay:200});
}
const oldResults=artifact('artifacts/baseline.json',stats);
const runInfo=json(path.join(dir,'run.json'));
for(const group of ['unit','browser','faults'])assert.equal(runInfo.suites[group]?.status,'pass',group+' has not run');
const options={browser:runInfo.suites.browser.browser};
pass('F01','全新临时目录先测原基线，再加切片重跑；独立 HTML 重建与实际回环加载指纹一致，类型和专项无遗漏',[
  eq('基线和候选原专项均无跳过','19/19',stats.after.checks,stats.before.checks),
  eq('原官方构建标识不变','original and candidate',stats.after.build,stats.before.build),
  eq('干净部署实际加载','HTTP 200',stats.freshPlayer.sha256,manifest.packageSha256)
],[oldResults,scope,...receipts,'artifacts/build-manifest.json'],options);
pass('F06','精确 parent 与全树源清单；唯一原文件变更是增加独立 npm 脚本；原入口、锁文件与旧存储实现逐 blob 确认',[
  eq('原版文件改动数量（除脚本注册）','git diff',delta.filter(v=>v==='M').length,1),
  eq('新增文件均可独立移除','allowed source roots',added.every(allowed),true)
],[scope,oldResults],options);
const rows=reviewFile().checks;
const sampleRow=rows.find(c=>c.id==='A01'),real=json(path.join(dir,sampleRow.file));
checkRecord(real,sampleRow,runInfo,dir);
const negatives=[];
function reject(desc,patch,check=sampleRow){
  const row=structuredClone(real);patch(row);let reason;
  try{checkRecord(row,check,runInfo,dir)}catch(e){reason=e.message}
  assert.ok(reason,'accepted invalid record: '+desc);negatives.push({desc,reason});
}
reject('empty evidence',r=>r.artifactRefs=[]);
reject('unbound SHA',r=>r.candidateCommit='0'.repeat(40));
reject('unbound package',r=>r.packageSha256='0'.repeat(64));
reject('file changed',r=>r.artifactRefs[0].sha256='1'.repeat(64));
reject('traversal',r=>r.artifactRefs[0].path='../candidate.txt');
reject('empty checks',r=>r.assertions=[]);
reject('skipped',r=>r.status='skipped');
for(const id of ['F02','G01']){
  const target=contract.checks.find(r=>r.id===id);
  reject('pretend '+target.type,r=>{r.id=id;r.kind=target.type},target);
}
const guards=artifact('artifacts/evidence-guards.json',negatives);
pass('F05','真实证据及篡改反例；独立角色签收另由最终计分器核对，没有签收此行不得分',[
  eq('全部篡改拒绝','negative validation',negatives.length,9)
],[guards,scope,oldResults],options);
finish({baseline:stats.before.build,after:stats.after.build,shippingEntry:stats.freshPlayer,
  added:added.length,knownOldFailures:[],checks:stats.after.checks,guards:negatives.length});
