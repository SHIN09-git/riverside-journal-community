// Validator is deliberately separate from the game and cannot run code from
// a record. Root review of identity and independence is still required.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {execFileSync} from 'node:child_process';
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const pinned='90d35e0c5b9591f618b5c5e9e7e625f88288402648ab125c0a373818de9dbe24';
const fixedBase='17ae38f21fdadb3dacfcc47df42475d9159b98e2';
const hash40=/^[a-f0-9]{40}$/,hash64=/^[a-f0-9]{64}$/;
const present=s=>typeof s==='string'&&s.trim().length>0;
const ensure=(ok,why)=>{if(!ok)throw Error(why)};
const load=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const record=(x)=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const checkBinding=(item,run)=>{for(const k of ['candidateCommit','packageSha256','contract'])
  ensure(item[k]===run[k],'foreign '+k)};
export const inputArgs=()=>{
  const args=process.argv.slice(2);const options={};
  for(let i=0;i<args.length;i+=2){
    ensure(args[i].startsWith('--')&&present(args[i+1]),'Expected --name value');
    options[args[i].slice(2)]=args[i+1];
  }
  return options;
};
function checkedFile(base,file){
  ensure(present(file)&&!path.isAbsolute(file)&&!/[\\:\x00-\x1f]/.test(file),'unsafe artifact path');
  const parts=file.split('/');let p=base;
  for(const chunk of parts){
    ensure(chunk!=='.'&&chunk!=='..'&&chunk.length>0,'artifact outside evidence');
    p=path.join(p,chunk);
    ensure(!fs.lstatSync(p).isSymbolicLink(),'symbolic artifact');
  }
  const st=fs.statSync(p);
  ensure(st.isFile()&&st.size>0,'empty artifact');return p;
}
export function reference(base,file){return {path:file,sha256:sha(fs.readFileSync(checkedFile(base,file)))}}
function checkRef(base,ref){
  ensure(record(ref)&&hash64.test(ref.sha256),'missing artifact hash');
  ensure(reference(base,ref.path).sha256===ref.sha256,'artifact mismatch: '+ref.path);
  return checkedFile(base,ref.path);
}
function checkAssertions(rows){
  ensure(Array.isArray(rows)&&rows.length>0,'missing assertions');
  for(const line of rows){
    ensure(record(line)&&present(line.description)&&Object.hasOwn(line,'input')&&Object.hasOwn(line,'actual')&&
      Object.hasOwn(line,'expected')&&same(line.actual,line.expected),'unverified assertion');
  }
}
export function checkRecord(row,check,run,base){
  ensure(record(row)&&row.id===check.id&&row.kind===check.type&&row.status==='pass','wrong ID, kind or status');
  checkBinding(row,run);
  ensure(present(row.beganAt)&&present(row.finishedAt)&&Date.parse(row.beganAt)<=Date.parse(row.finishedAt),'timing');
  ensure(record(row.environment)&&present(row.environment.os)&&present(row.environment.browser),'environment');
  ensure(present(row.method)&&['off','local-mock'].includes(row.authorProvider),'method or provider');
  checkAssertions(row.assertions);
  ensure(Array.isArray(row.artifactRefs)&&row.artifactRefs.length,'no artifacts');
  for(const ref of row.artifactRefs)checkRef(base,ref);
  if(check.type==='AUTO'){
    ensure(row.checkerRole==='automation'&&!row.reviewerReceipt&&!row.humanReceipt,'invalid automated role');
    return;
  }
  if(check.type==='BLIND'){
    ensure(row.checkerRole==='independent-agent'&&!row.humanReceipt,'independent review required');
    const r=load(checkRef(base,row.reviewerReceipt));checkBinding(r,run);
    ensure(row.reviewerReceipt.path==='independent/receipt.json'&&r.kind==='BLIND'&&r.checkedBy==='root-reviewer'
      &&r.independentOfImplementation===true&&present(r.reviewerId)&&r.reviewerId===row.reviewerId
      &&!['automation','implementation','root-reviewer'].includes(r.reviewerId),'unverified reviewer');
    ensure(Date.parse(r.beganAt)<=Date.parse(r.firstSealedAt)&&Date.parse(r.firstSealedAt)<=Date.parse(r.finishedAt),'unsealed first pass');
    checkRef(base,r.firstLog);
    ensure(r.firstLog.path.startsWith('independent/')&&r.firstLog.path!==row.reviewerReceipt.path,'first record missing');
    ensure(row.artifactRefs.some(ref=>same(ref,r.firstLog)),'original blind record not referenced');
    const approved=r.checks[check.id];
    ensure(approved.status==='pass'&&approved.method===row.method&&same(approved.assertions,row.assertions)
      &&same(approved.artifactRefs,row.artifactRefs)&&row.beganAt===r.beganAt&&row.finishedAt===r.finishedAt
      &&same(row.environment,r.environment)&&row.authorProvider===r.authorProvider,'receipt does not authorize this evidence');
    return;
  }
  ensure(row.checkerRole==='human-host'&&!row.reviewerReceipt,'human record required');
  const h=load(checkRef(base,row.humanReceipt));checkBinding(h,run);
  ensure(row.humanReceipt.path==='human/receipt.json'&&h.checkedBy==='root-reviewer'&&h.consented===true&&
    h.kind==='HUMAN'&&h.anonymous===true,'missing human authorization');
  const {participants:n,completed:k,failed,missing}=h.counts;
  ensure([n,k,failed,missing].every(i=>Number.isSafeInteger(i)&&i>=0)&&n>=5&&k>=4&&k+failed+missing===n,
    'incomplete human counts');
  checkRef(base,h.rawCounts);
}
export function reviewFile(file='tests/bell/acceptance-contract.json'){
  const bytes=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
  ensure(sha(bytes)===pinned,'Unrecognized acceptance rubric.');return JSON.parse(bytes);
}
export function review(base,file){
  base=path.resolve(base);
  const contract=reviewFile(file),run=load(checkedFile(base,'run.json'));
  ensure(run.contract===contract.contract&&hash40.test(run.candidateCommit)&&hash64.test(run.packageSha256),'bad run binding');
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
  const clean=git('status','--porcelain')==='';
  const official=run.development===false&&run.baseline===fixedBase&&git('rev-parse','HEAD')===run.candidateCommit&&
    git('rev-parse','HEAD^')===fixedBase&&git('rev-parse','HEAD^{tree}')===run.candidateTree&&clean;
  ensure(official,'Only a clean, exact frozen candidate can be scored.');
  const manifest=load(checkRef(base,run.buildReceipt));
  ensure(manifest.buildHash===run.buildHash&&manifest.packageSha256===run.packageSha256&&
    sha(fs.readFileSync('output/bell-player/bell.html'))===run.packageSha256,'candidate package mismatch');
  const waiting=['unit','browser','faults','regression'].filter(g=>run.suites?.[g]?.status!=='pass');
  const checks=contract.checks.map(check=>{
    const out={id:check.id,source:check.file,channel:check.type,hard:check.hard,got:0,max:check.p};
    try{
      const row=load(checkedFile(base,check.file));checkRecord(row,check,run,base);
      if(check.id==='F01')ensure(!waiting.length,'absent suites: '+waiting.join(', '));
      return {...out,got:check.p,status:'pass',evidence:reference(base,check.file)};
    }catch(e){return {...out,status:e.code==='ENOENT'?'untested':'blocked',reason:e.code==='ENOENT'?'missing':e.message}}
  });
  const binder=checks.find(c=>c.id==='F05');
  if(binder.got&&checks.some(c=>c.channel==='BLIND'&&!c.got)){
    binder.got=0;binder.status='pending';binder.reason='independent role sign-off required';
  }
  const score=checks.reduce((n,c)=>n+c.got,0);
  const hardFailures=checks.filter(c=>c.hard&&!c.got).map(c=>c.id);
  const missing=checks.filter(c=>!c.got).map(c=>c.id);
  const ready=score>=contract.threshold&&!hardFailures.length;
  return {contract:contract.contract,baseline:run.baseline,candidateCommit:run.candidateCommit,candidateTree:run.candidateTree,buildHash:run.buildHash,packageSha256:run.packageSha256,
    score,max:contract.max,threshold:contract.threshold,hardFailures,missing,ready,checks,
    statement:'Independent technical acceptance only; no claim of human enjoyment, paid authors or commercial launch.'};
}
