// Evidence is outside version control. A dirty working tree may be exercised
// with BELL_DEV=1; its records are ineligible for a release decision.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
export {assert};
export const official='17ae38f21fdadb3dacfcc47df42475d9159b98e2';
export const base=process.env.BELL_DEV==='1'?(process.env.BELL_PREVIEW_BASE||'local-bell-reference'):official;
export const dev=process.env.BELL_DEV==='1';
export const dir=path.resolve(process.env.BELL_EVIDENCE||(dev?'output/bell-lab':'output/bell-evidence'));
export const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:20*1024*1024}).trim();
export const sha=data=>createHash('sha256').update(data).digest('hex');
export const json=f=>JSON.parse(fs.readFileSync(f,'utf8'));
export const now=()=>new Date().toISOString();
export const began=now();
export const digestFile=f=>sha(fs.readFileSync(f));
export const print=value=>JSON.stringify(value,null,2)+'\n';
export function artifact(file,data){
  const full=path.join(dir,file);
  fs.mkdirSync(path.dirname(full),{recursive:true});
  fs.writeFileSync(full,typeof data==='string'||Buffer.isBuffer(data)?data:print(data));
  return file;
}
export const ref=file=>({path:file,sha256:digestFile(path.join(dir,file))});
export const manifest=json('output/bell-manifest.json');
export const contract=json('tests/bell/acceptance-contract.json');
const candidateCommit=git('rev-parse','HEAD');
export const tree=git('rev-parse','HEAD^{tree}');
export const host={os:os.platform(),arch:os.arch(),release:os.release(),node:process.version,
  cpu:os.cpus()[0]?.model||'unreported',availableLogicalCpus:os.availableParallelism()};
const binding={contract:contract.contract,candidateCommit,packageSha256:manifest.packageSha256};
const actual=digestFile('output/bell-player/bell.html');
assert.equal(actual,binding.packageSha256,'build:bell first');
for(const [k,v] of Object.entries(manifest.hashes))assert.equal(sha(fs.readFileSync(k,'utf8').replaceAll('\r\n','\n')),v,'Changed source: '+k);
assert.equal(sha(JSON.stringify(manifest.hashes)),manifest.buildHash);
if(!dev){
  assert.equal(git('rev-parse','HEAD^'),official,'not a direct child of the review base');
  assert.equal(git('status','--porcelain','--untracked-files=normal'),'','freeze the checkout first');
}
export function begin(group,info={}){
  const existing=path.join(dir,'run.json');
  const run=fs.existsSync(existing)?json(existing):{
    ...binding,candidateTree:tree,baseline:git('rev-parse',base),buildHash:manifest.buildHash,development:dev,environment:host,
    beganAt:began,launch:'npm run sample:bell / ephemeral loopback; offline fixture contexts only',suites:{},
  };
  if(run.candidateCommit!==candidateCommit||run.packageSha256!==actual||run.development!==dev){
    if(!dev)throw Error('Separate evidence directories are required per candidate.');
    run.suites={};Object.assign(run,binding,{buildHash:manifest.buildHash,beganAt:began,development:true});
  }
  run.suites[group]={beganAt:began,...info};
  const manifestPath=artifact('artifacts/build-manifest.json',manifest);
  run.buildReceipt=ref(manifestPath);artifact('run.json',run);
  return function finish(stats){
    const r=json(existing);assert.equal(r.candidateCommit,candidateCommit);
    r.suites[group]={...r.suites[group],...stats,finishedAt:now(),status:'pass'};
    r.finishedAt=now();artifact('run.json',r);
  };
}
export function eq(description,input,actual,expected){
  assert.deepEqual(actual,expected,description);
  return {description,input,actual,expected};
}
export function pass(id,method,assertions,files,{browser='none',authorProvider='off',role='automation'}={}){
  const def=contract.checks.find(r=>r.id===id);assert.equal(def.type,'AUTO');
  assert.ok(assertions.length&&files.length);assert.equal(role,'automation');
  const record={id,...binding,kind:def.type,status:'pass',beganAt:began,finishedAt:now(),
    environment:{...host,browser},method,assertions,artifactRefs:files.map(ref),authorProvider,checkerRole:role};
  artifact(def.file,record);console.log('✓ '+id,'·',method);
}
