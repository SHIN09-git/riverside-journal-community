import {spawn} from 'node:child_process';
import {mkdir,readFile,appendFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {root,authorRuntimeRevision} from '../scripts/build.mjs';

const {buildId}=JSON.parse(await readFile(path.join(root,'build/build.json'),'utf8'));
const tag=buildId.split('-').at(-1).slice(0,8);
const base=process.env.RIVERSIDE_TEST_ART || path.join(root,'output','rpg95-final-'+tag);
await mkdir(base,{recursive:true});
const revision=await authorRuntimeRevision();
const cases=[
  {name:'5秒直走',delay:5000,pace:'fast'},
  {name:'30秒探索',delay:30000,pace:'explore'},
  {name:'90秒改向',delay:90000,pace:'redirect'},
  ...['timeout','network','asset','capability'].map(fault=>({name:'故障-'+fault,fault}))
];
const results={buildId,authorRuntimeRevision:revision,mode:'mock',operator:'浏览器自动化，串行',delayCases:[],faultCases:[]};
for(const item of cases) {
  const args=item.fault?['--recovery='+item.fault]:['--author-play','--pace='+item.pace,'--chapters=0'];
  const startedAt=Date.now();
  const child=spawn(process.execPath,['tests/journey-browser.mjs','--provider=mock',...args],{cwd:root,
    env:{...process.env,RIVERSIDE_TEST_ART:path.join(base,item.name),RIVERSIDE_TEST_DELAY_MS:String(item.delay ?? 1100)},
    stdio:'inherit',windowsHide:true});
  const exitCode=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
  await appendFile(path.join(base,'A08-运行批次.jsonl'),JSON.stringify({...item,buildId,revision,startedAt,endedAt:Date.now(),exitCode})+'\n');
  if(exitCode!==0) process.exitCode=1;
  const read=name=>readFile(path.join(base,item.name,name),'utf8').then(JSON.parse);
  if(item.fault) {
    const f=await read('故障恢复.json').catch(()=>({}));
    results.faultCases.push({fault:item.fault,exitCode,startedAt:f.startedAt,endedAt:f.endedAt,contentHash:f.hash,
      actions:f.actions,sameBranchEntered:f.ok===true,forcedIdleDueToGenerationMs:null,error:f.error});
  } else {
    const [route,report]=await Promise.all([read('实机路线.json'),read('交接与用量.json')]).catch(()=>[{},{}]);
    const handoff=report.handoffs?.find(h=>h.actuallyPlayableAt!=null);
    results.delayCases.push({name:item.name,delayMs:item.delay,pace:item.pace,exitCode,completed:route.completed===true,
      contentHash:handoff?.contentHash,forcedIdleDueToGenerationMs:handoff?.forcedIdleDueToGenerationMs ?? null});
  }
  await writeFile(path.join(base,'A08-汇总.json'),JSON.stringify(results,null,2));
}
