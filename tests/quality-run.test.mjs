import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {qualityRunVerdict,writeQualityRun} from '../scripts/quality-run.mjs';

const cli=fileURLToPath(new URL('../scripts/quality-run.mjs',import.meta.url));
const readJSON=async file=>JSON.parse(await readFile(file,'utf8'));
const target={worldId:'world',branchId:'branch'};
const buildId='build';
const qualityCase={id:'M-03',chapters:3};
const route={completed:true,buildId,target};

async function workspace(t) {
  const directory=await mkdtemp(path.join(tmpdir(),'riverside-quality-verdict-'));
  t.after(async()=>{
    if (path.dirname(path.resolve(directory))===path.resolve(tmpdir()) && path.basename(directory).startsWith('riverside-quality-verdict-'))
      await rm(directory,{recursive:true,force:true});
  });
  return directory;
}

test('安装回执不完整或因预算失败时，仍保存证据并退出 1',async t=>{
  const directory=await workspace(t), receipt=path.join(directory,'installed-journey.json');
  const provenance={provider:'mock',injectedState:false,externalModelCalls:0};
  const first={jobId:'j1',requestId:'r1',intentEventId:'i1',contentHash:'h1',regionId:'inn'};
  const next={jobId:'j2',requestId:'r2',intentEventId:'i2',contentHash:'h2',regionId:'granary'};
  const stages={entered:{...first,eventId:'enter1'},wishFulfilled:{...first,eventId:'payoff'},
    chapterOutcome:{...first,eventId:'end1',state:'completed',causeEventIds:['payoff']},
    nextIntentConfirmed:{eventId:'i2',causeEventIds:['end1']},nextEntered:{...next,eventId:'enter2',from:'inn'},
    nextStep:{...next,nodeId:'read',visibleChoice:'看曲谱'}};
  for (const [input,exitCode,technicalStatus,error] of [
    [{...provenance,status:'passed',stages},0,'passed',null],
    [{...provenance,status:'passed',stages:{nextStep:{}}},1,'failed',/缺少同一条路线/],
    [{...provenance,status:'failed',stages,error:'budget_exhausted'},1,'failed',/budget_exhausted/]
  ]) {
    await writeFile(receipt,JSON.stringify(input));
    const result=spawnSync(process.execPath,['--import','tsx',cli,'--installed',receipt,'--install-dir',directory],{encoding:'utf8'});
    assert.equal(result.status,exitCode,result.stderr);
    const saved=await readJSON(path.join(directory,'quality-run.json'));
    assert.equal(saved.results.technicalStatus,technicalStatus);
    assert.equal(saved.author.kind,'fixed_fixture');
    assert.equal(saved.externalModelCalls,0);
    if (error) assert.match(saved.results.error,error);
    else assert.equal(saved.results.error,null);
  }
});

test('三站判定关联同一分支、章节、地图与提前开工的预约',()=>{
  const proof=(fields={})=>({status:'observed',proof:true,...fields});
  const requests=[1,2,3].map(n=>({target,requestId:'request-'+n,contentHash:'hash-'+n,status:'chapter_completed',
    chapterResult:{state:'completed',rootEventId:'chapter-'+n,regionId:'station-'+n,at:n*100},
    milestones:{accepted:proof(),chapterOutcome:proof(),entered:proof({contentHash:'hash-'+n,jobId:'job-'+n,at:n*100-40})}}));
  const observed={target,entries:requests.map(r=>({chapterRoot:r.chapterResult.rootEventId,region:r.chapterResult.regionId,hash:r.contentHash}))};
  const supply=requests.slice(1).map((r,index)=>({target,stage:'published',contentHash:r.contentHash,requestId:r.requestId,
    parentChapterRoot:requests[index].chapterResult.rootEventId,jobId:r.milestones.entered.jobId,firstEnteredAt:r.milestones.entered.at,
    nextAuthorStartedAt:requests[index].chapterResult.at-10,parentOutcomeAt:requests[index].chapterResult.at,
    authorStartedBeforeParentOutcome:true}));
  const evidence={qualityCase,buildId,target,route,requests,observed,supply};
  assert.equal(qualityRunVerdict(evidence).technicalStatus,'passed');
  assert.match(qualityRunVerdict({...evidence,observed:{...observed,entries:observed.entries.slice(0,2)}}).error,/入图回执/);
  assert.match(qualityRunVerdict({...evidence,supply:[supply[0],{...supply[1],parentChapterRoot:'另一章'}]}).error,/同一预约/);
  assert.match(qualityRunVerdict({...evidence,observed:{...observed,target:{...target,branchId:'另一分支'}}}).error,/同一分支/);
  const failed={...requests[1],status:'technical_failure',jobs:[{stage:'budget_exhausted'}]};
  const stopped=qualityRunVerdict({...evidence,route:{...route,completed:false},requests:[requests[0],failed]});
  assert.equal(stopped.technicalStatus,'failed');
  assert.match(stopped.error,/budget_exhausted/);
  assert.equal(qualityRunVerdict({...evidence,qualityCase:{id:'S-01',chapters:1},requests:[],observed:null}).technicalStatus,'not_observed');
});

test('显式三章验收遇到已返回但未完成的游玩记录时，保存失败记录后报错',async t=>{
  const directory=await workspace(t);
  await writeFile(path.join(directory,'实机路线.json'),JSON.stringify({...route,completed:false}));
  await assert.rejects(writeQualityRun({art:directory,root:directory,runtime:directory,qualityCase,build:{buildId},mode:'mock',kind:'mock',
    startSave:target}),/质量记录已保留/);
  const {results}=await readJSON(path.join(directory,'quality-run.json'));
  assert.equal(results.runnerStatus,'finished');
  assert.equal(results.technicalStatus,'failed');
});
