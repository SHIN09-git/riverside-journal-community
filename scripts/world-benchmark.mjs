// Local protocol and mechanics benchmark. There is no model, ticket, web
// request or synthetic human judgment here; unknown player metrics stay null.
import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {current,express,migrate,restore,travel,act,revisit} from '../src/world/next/book.ts';
import {tool} from '../src/world/next/tools.ts';
import {findNode,findSite,pathTo,previewStep} from '../src/world/next/engine.ts';
import {bakery,relay,testimony} from '../src/world/next/samples.ts';
import {destinationPrompt} from '../src/server/journey-agent.mjs';
import {worldCosts} from './world-costs.mjs';

const bytes=v=>Buffer.byteLength(typeof v==='string'?v:JSON.stringify(v));
function pair(b,i) {
  const p=i===0?bakery(b).proposal:relay(b).proposal;
  if(i)p.transport='right';
  if(i===2)p.arrival='走到同一座城的下一站，小亭里只剩一格电。';
  const options=(list)=>list.map(([label,benefit,price,fact,role,property])=>({label,benefit,price,fact,role,property}));
  return {format:'pair/v1',proposal:p,id:['kiln','junction','desk'][i],district:['seaside','main','next'][i],
    title:['炉边','线路','夜班消息'][i],goal:['最后的面包给谁？','一段记忆只够点亮一边。','用一格电留下什么？'][i],
    speaker:['老柯','电工','值班员'][i],line:['潮要涨了，船夫还赶得上。','诊所和车站都在等电。','传出留言，列车就要晚点了。'][i],
    verb:['bake','connect','negotiate'][i],control:['oven','relay','kiosk'][i],cost:['grain','power','time'][i],
    options:options([
      [['给老柯','老柯接过面包。','渡夫没赶上。','bread-given','house','小屋'],['给船夫','渡夫带走面包。','老柯只好等下一炉。','bread-sent','boat','渡船']],
      [['送往诊所','诊所的灯亮了。','列车停住。','lit','clinic','诊所'],['发车','车轮转了。','诊所只剩烛光。','moved','rail','车站']],
      [['发送一条消息','留言亮在街角。','列车要晚点。','sent','lamp','信号灯'],['让司机发车','末班车驶过高架桥。','不能发出留言。','left','rail','高架桥']]
    ][i])};
}
function perform(b,id){
  const l=current(b),s=l.draft.stop,n=findNode(s,l.node),{action}=previewStep(s,n,id);
  travel(b,pathTo(s,n,l.position,findSite(s,action.at).at,true).at(-1));
  return act(b,n.id,id);
}
const wishes=['给我一间退潮时才开门的面包房。','去一座用记忆供电的城，让我决定最后一路电给谁。','在同城的下一条街帮人找一条消息。'];
export async function bench(){
  const lines=[];
  for(const style of ['pair/v1','graph/v1']){
    let b=migrate({worldId:'local',branchId:style==='pair/v1'?'short':'graph'});
    const rows=[],calls=[],jobs=[],stops=[];
    for(const [i,wish] of wishes.entries()){
      const jobId='station-'+i;
      const start=performance.now();
      await express(b,wish);
      const record=(purpose,value,ms)=>{
        const id=jobId+'-'+calls.length;
        calls.push({id,jobId,purpose,stage:'completed',model:'fixture:'+style,promptBytes:bytes(value),started:ms,ended:performance.now()});
      };
      const invoke=async(name,input,purpose)=>{
        const start=performance.now();
        const reply=await tool(b,name,input);if(purpose)record(purpose,reply,start);return reply;
      };
      const brief=await invoke('readBrief',[],'author');
      for(const [op,query] of [['searchAssets',{traits:i?['power']:['provision'],limit:2}],['searchPlay',{kind:'verb',limit:2}]])
        await invoke(op,query,'tool');
      const packet=style==='pair/v1'?pair(b,i):[bakery,relay,testimony][i](b);
      const draft=await invoke('composeStop',packet);
      await invoke('preview');const proof=await invoke('check');
      const review=await invoke('review',{},'review');
      assert.ok(review.scope);
      const committed=await invoke('submit');
      const ready=performance.now();
      const input=style==='pair/v1'?['give-0']:[['bread'],['wire-a','hold'],['correct']][i];
      for(const id of input)perform(b,id);
      b=await restore(JSON.parse(JSON.stringify(b)));
      assert.equal(current(b).draft.stop.id,committed.id);
      jobs.push({jobId,attempts:[],events:[]});
      rows.push({key:jobId,relation:draft.proposal.mode==='new'?'new':'same',state:'local-replayed',journeyIds:[jobId],delivery:true,entered:true,
        serviceMs:ready-start,time:{},entryWaitMs:null});
      const baseline=destinationPrompt({intent:wish,quest:'available',donated:0});
      stops.push({name:draft.stop.title,world:draft.stop.world,branches:proof.terminal.length,actions:input,briefBytes:bytes(brief),
        answerBytes:bytes(packet),legacyGenericPromptBytes:bytes(baseline),localMs:ready-start,localEntry:true});
    }
    revisit(b,'kiln');b=await restore(JSON.parse(JSON.stringify(b)));
    assert.equal(current(b).node,style==='pair/v1'?'outcome-0':'given');
    rows.push({key:'return',relation:'revisit',state:'local-replayed',journeyIds:[],delivery:true,entered:true,time:{},entryWaitMs:null});
    lines.push({style,stops,returned:current(b).node,costs:worldCosts(rows,{calls,jobs})});
  }
  return {mode:'本地确定性样稿；两条各三站加一次回访。只统计已序列化简报、查询回复与审阅输入。未连接外部作者。',
    caveat:'legacyGenericPromptBytes 是同一句愿望的旧式渡口模板长度，不是同档位实测；不据此计算节约比例。未测人类等待和真实 token。',
    actualPaidCalls:0,reviewers:0,realAuthorPass:null,blindScore:null,lines};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve('scripts/world-benchmark.mjs')){
  const out=resolve(process.env.RIVERSIDE_TEST_ART??'output/worlds');await mkdir(out,{recursive:true});
  const result=await bench();
  await writeFile(resolve(out,'local-benchmark.json'),JSON.stringify(result,null,2));
  console.log(result.lines.map(l=>[l.style,l.stops.map(s=>s.name),l.returned,l.costs.ledger.calls+' local serializations']));
}
