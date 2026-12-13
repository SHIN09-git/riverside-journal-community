import {topicsAt} from '../src/world/topics.ts';
import {DialoguePages,dialogue} from '../src/client/dialogue.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {distance,seedCatalog} from '../content/seed/regions.ts';
import {sampleFrontier} from '../content/authoring/sample-frontier.mjs';
import {dispensaryGoal,northGateGoal,stoneFieldGoal} from '../content/authoring/sample-guild.mjs';
import {candidateProblem} from '../src/contracts/candidate.ts';
import {firstStops,white} from '../src/contracts/whitebriar.ts';
import {checkPayload,describe,manifestSchema} from '../src/contracts/content.ts';
import {restoreWorld} from '../src/runtime/packages.ts';
import {episodePrompt,writeEpisode} from '../src/server/episode-author.mjs';
import {bindCandidate,latestProblem} from '../src/server/candidates.mjs';
import {dangerTiles,localEncounters} from '../src/world/encounters.ts';
import {authorWorld,factsForCandidate,siteInteraction} from '../src/world/episodes.ts';
import {deriveQuestMarkers} from '../src/world/goals.ts';
import {face,newAdventure,WorldStore} from '../src/world/store.ts';
import {forkWorld} from '../src/world/versions.ts';

async function fixture(stop,edit=()=>{}) {
  const initial=newAdventure('riverside-early-site');
  initial.whitebriar.victory=initial.branchId+':1';
  initial.player.region=white.pass;
  const observed=[];
  const persist=async(_before,_after,events)=>observed.push(...events);
  const game=new WorldStore(initial,seedCatalog,persist);
  const target={worldId:initial.worldId,branchId:initial.branchId};
  const story={origin:white.village,place:'白棘村',speaker:'引路人伊芙',detail:typeof stop==='string'?stop:firstStops[stop],choice:'custom'};
  const request={target,story,activity:{world:authorWorld(initial,game.catalog),clues:[{kind:'quest',text:story.detail}]}};
  const draft=sampleFrontier(request);
  edit(draft.episode);
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-early-site-'));
  try {
    await writeEpisode(dir,draft,request,'river/event-a10001');
    const manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')));
    const files=new Map(await Promise.all(manifest.files.map(async name=>[name,await readFile(path.join(dir,name))])));
    const pack=await checkPayload(await describe(manifest,files,initial.buildId),files);
    assert.equal((await game.activate(pack,async()=>{})).phase,'active');
    await approach(game,game.catalog.locate(white.gate).place);
    const site=pack.region.id;
    assert.ok((await game.perform(w=>w.takePassage(site))).ok);
    const installed=new Map([[pack.descriptor.contentHash,pack]]);
    const reload=async s=>{
      const restored=await restoreWorld(structuredClone(s),initial.buildId,async hash=>{
        assert.ok(installed.has(hash));
        return installed.get(hash);
      });
      return new WorldStore(restored.state,restored.catalog,persist);
    };
    return {game,site,observed,reload,installed,manifest,files,prefix:manifest.packageId,authoredProps:draft.episode.site.props.length};
  } finally {
    await rm(dir,{recursive:true,force:true});
  }
}

async function walkTo(game,goal) {
  const p=game.state.player,foes=localEncounters(game.state).filter(e=>e.hp>0);
  const steps=game.catalog.route(p.region,p,goal,foes);
  assert.ok(steps);
  for(const q of steps) assert.ok(await game.perform(w=>w.step(face(w.state.player,q))));
  return steps;
}

const approach=(game,place)=>walkTo(game,q=>distance(q,place)===1);
const standOn=(game,place)=>walkTo(game,q=>distance(q,place)===0);

test('作者能引用输入里有据可查的旧见证，发布仍只认本分支的事实',async t=>{
  const initial=newAdventure('riverside-fact-review'),events=[],foreign=[];
  initial.whitebriar.alarm=true;
  initial.whitebriar.soldiers.forEach(foe=>foe.hp=0);
  const game=new WorldStore(initial,seedCatalog,async(_before,_after,batch)=>events.push(...batch));
  assert.ok((await game.perform(d=>d.changeDestination(firstStops[0]))).ok);
  const witness=events[0];
  const other=new WorldStore(forkWorld(game.state),seedCatalog,async(_before,_after,batch)=>foreign.push(...batch));
  assert.ok((await other.perform(d=>d.changeDestination('去林子里看看旧树桩'))).ok);
  assert.ok((await game.perform(d=>d.changeDestination(firstStops[1]))).ok);
  const trigger=events[1],state=game.state;
  const world=authorWorld(state,game.catalog);
  const ivy=world.people.find(p=>p.entityId===white.ivy);
  ivy.witnessed.push(witness.eventId,foreign[0].eventId);
  const basis={eventId:trigger.eventId,kind:trigger.category,text:trigger.text};
  const request={target:{worldId:state.worldId,branchId:state.branchId},basedOnEventSeq:state.eventSeq,
    planningFacts:factsForCandidate(state,game.catalog),
    story:{origin:white.village,place:'木桥村',speaker:'引路人伊芙',detail:firstStops[1],choice:'custom'},
    activity:{world,clues:[basis],evidence:[basis],causalEvents:[trigger]}};
  assert.ok(episodePrompt(request).includes(witness.eventId),'见证编号确实已展示给作者');
  const draft=sampleFrontier(request),contract=draft.episode.playContract;
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-shown-facts-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const job={id:crypto.randomUUID(),request,basis,source:'mock'};
  const branch={visibleEvent:id=>events.find(e=>e.eventId===id)};
  contract.factsUsed=[witness.eventId];
  const play=await writeEpisode(dir,draft,request,'river/event-d17701');
  assert.ok((await bindCandidate(dir,job,branch,play)).causeEventIds.includes(witness.eventId));
  contract.factsUsed=[crypto.randomUUID()+':2'];
  await assert.rejects(writeEpisode(dir,draft,request,'river/event-d17701'),/未提供的事实/);
  contract.factsUsed=[foreign[0].eventId];
  const outside=await writeEpisode(dir,draft,request,'river/event-d17701');
  await assert.rejects(bindCandidate(dir,job,branch,outside),/本分支不可见的事实/);
});

test('只在下一目标建议里引用洛安时，开关后仍能接入当前地图',async t=>{
  const initial=newAdventure('riverside-followup-anchor'),game=new WorldStore(initial);
  const basis={eventId:initial.branchId+':1',kind:'quest',text:firstStops[3]};
  const target={worldId:initial.worldId,branchId:initial.branchId};
  const request={target,basedOnEventSeq:1,planningFacts:factsForCandidate(initial,game.catalog),
    story:{origin:white.village,place:'木桥村',speaker:'引路人伊芙',detail:firstStops[3],choice:'custom'},
    activity:{world:authorWorld(initial,game.catalog),clues:[basis]}};
  const draft=sampleFrontier(request);
  draft.episode.playContract.chapterEnds[0].nextGoals=[{words:'问问洛安去关外的路',anchorId:white.rowan}];
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-followup-anchor-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const play=await writeEpisode(dir,draft,request,'river/event-d17702');
  const event={...basis,kind:'intent_expressed',causeEventIds:[],targetIds:[white.ivy]};
  const branch={events:new Map([[basis.eventId,event]])};
  const job={id:crypto.randomUUID(),request,basis,source:'mock'};
  const location={kind:'entity-at',entityId:white.rowan,regionId:white.village};
  assert.equal(game.catalog.locate(white.rowan).region.id,location.regionId);
  const envelope=await bindCandidate(dir,job,branch,play);
  assert.ok(envelope.affectedEntityIds.includes(white.rowan));
  assert.ok(envelope.readPredicates.some(p=>p.kind==='entity-at' && p.entityId===white.gate));
  assert.ok(!envelope.readPredicates.some(p=>p.kind==='entity-at' && p.entityId===white.rowan));
  const manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')));
  const files=new Map(await Promise.all(manifest.files.map(async name=>[name,await readFile(path.join(dir,name))])));
  const pack=await checkPayload(await describe(manifest,files,initial.buildId),files);
  const opened=structuredClone(initial);
  opened.whitebriar.victory=opened.branchId+':2';
  const after=new WorldStore(opened);
  assert.equal(after.catalog.locate(white.rowan).region.id,white.pass);
  assert.equal((await after.activate(pack,async()=>{})).phase,'active');
  const explicit=await bindCandidate(dir,{...job,authorBasis:{reads:[location]}},branch,play);
  assert.match(candidateProblem(explicit,factsForCandidate(after.state,after.catalog)),/已经不在原处/);
});

async function attachSample(game,installed,event,packageId,journey) {
  const eventId=event.eventId;
  const world=authorWorld(game.state,game.catalog);
  const anchor=journey?.kind==='chapter' ? world.places.find(place=>place.id===journey.anchorId) : undefined;
  const request={target:{worldId:game.state.worldId,branchId:game.state.branchId},
    ...(journey && {journey:{rootEventId:eventId,intentEventId:eventId,depth:1,...journey}}),
    ...(anchor && {story:{origin:journey.sourceRegion,place:anchor.area,speaker:anchor.name,detail:journey.goal,choice:'custom'}}),
    activity:{world,clues:[{eventId,text:event.text}],causalEvents:[event]}};
  const draft=sampleFrontier(request);
  assert.ok(!draft.capabilityGap,draft.reason);
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-early-site-'));
  try {
    const play=await writeEpisode(dir,draft,request,packageId);
    assert.deepEqual(play.editorial.sourceEventIds,[eventId]);
    const manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')));
    const files=new Map(await Promise.all(manifest.files.map(async name=>[name,await readFile(path.join(dir,name))])));
    const pack=await checkPayload(await describe(manifest,files,game.state.buildId),files);
    assert.equal((await game.activate(pack,async()=>{})).phase,'active');
    installed.set(pack.descriptor.contentHash,pack);
    return pack.region;
  } finally {
    await rm(dir,{recursive:true,force:true});
  }
}

for(const [source,choice,proofStep,aid] of [['bridge',1,'walk-bridge',true],['warehouse',0,'shield',false]]) {
  test('草药样稿从'+source+'的实际结果开始，查证、扣药和后续入口能在读档后核对',async()=>{
    const {game:original,site,prefix,observed,reload,installed}=await fixture(0);
    let game=original;
    const select=async (region,node,index,id=node.at.includes('/')?node.at:region.id.replace(/\/scene$/,'/'+node.at))=>{
      await approach(game,game.catalog.locate(id).place);
      const result=await game.perform(w=>w.decide(region.id,node.id,index));
      assert.ok(result.ok,JSON.stringify(result));
    };
    const passage=async (from,to)=>{
      await approach(game,game.catalog.locate(from).place);
      assert.ok((await game.perform(w=>w.takePassage(to))).ok);
    };
    const guild=game.catalog.get(site),clerk=prefix+'/clerk',merchant=prefix+'/east-carrier',enemy=prefix+'/buckler';
    assert.equal(game.catalog.locate(merchant),undefined);
    await select(guild,guild.episode.moments[0],choice);
    if(aid) await standOn(game,{x:15,y:8});
    else {
      await approach(game,game.state.encounters.members[enemy]);
      while(game.state.encounters.members[enemy].hp) assert.ok((await game.perform(w=>w.attack(enemy))).ok);
    }
    const proof=observed.findLast(e=>e.kind==='world_reacted' && e.payload.nodeId===proofStep);
    assert.ok(proof);
    assert.equal(!!game.catalog.locate(merchant),aid);
    if(aid) assert.ok(game.state.encounters.members[enemy].hp);
    assert.ok(topicsAt(game.state,game.catalog,game.catalog.locate(clerk).place).some(t=>t.sourceEventIds.includes(proof.eventId)));

    const caseRegion=await attachSample(game,installed,proof,'river/event-a10002');
    const [offer]=caseRegion.episode.moments;
    assert.equal(offer.choices.length,2);
    assert.ok(offer.choices[0].label.includes(aid?'祝芹':'北仓'));
    assert.equal(offer.choices[1].pay.amount,1);
    await approach(game,game.catalog.locate(clerk).place);
    assert.equal((await game.perform(w=>w.takePassage(caseRegion.id))).ok,false);
    const declined=await reload(forkWorld(game.state));
    assert.ok((await declined.perform(w=>w.refuseOpportunity(caseRegion.id,'search',clerk))).ok);
    assert.equal((await declined.perform(w=>w.takePassage(caseRegion.id))).ok,false);
    const gold=game.state.player.gold,herbs=game.state.player.bag.herb;
    const bought=await reload(forkWorld(game.state));
    assert.ok((await bought.perform(w=>w.decide(caseRegion.id,'search',1))).ok);
    assert.equal(bought.state.player.gold,gold-1);
    assert.equal(bought.state.player.bag.herb,herbs);
    assert.ok((await bought.perform(w=>w.takePassage(caseRegion.id))).ok);
    await select(caseRegion,offer,0);
    const lead=caseRegion.episode.moments.find(n=>n.id===(aid?'carrier':'ledger'));
    await select(caseRegion,lead,0);
    assert.equal(game.state.player.gold,gold);
    await passage(clerk,caseRegion.id);
    const box=caseRegion.episode.moments.find(n=>n.id==='box');
    await select(caseRegion,box,0);
    assert.equal(game.state.player.bag.herb,herbs+3);
    assert.equal((await game.perform(w=>w.decide(caseRegion.id,'box',0))).ok,false);
    await standOn(game,game.catalog.get(caseRegion.id).exits.find(e=>e.to===guild.id));
    const handOver=caseRegion.episode.moments.find(n=>n.id==='disposition');
    // Resources may be spent between opening the crate and coming back to the clerk.
    const short=await reload(forkWorld(game.state));
    short.state.player.bag.herb=1;
    await approach(short,short.catalog.locate(clerk).place);
    const refused=await short.perform(w=>w.decide(caseRegion.id,'disposition',0));
    assert.equal(refused.ok,false);
    assert.match(refused.text,/还差2份草药/);
    assert.equal(short.state.player.bag.herb,1);
    assert.equal(short.state.player.gold,gold);
    assert.ok((await short.perform(w=>w.refuseOpportunity(caseRegion.id,'disposition',clerk))).ok);

    await select(caseRegion,handOver,Number(aid));
    const caregiver=caseRegion.id.replace(/\/scene$/,'/caregiver');
    assert.equal(game.state.player.gold,gold+(aid?1:3));
    assert.equal(game.state.player.bag.herb,herbs+Number(aid));
    assert.equal(!!game.catalog.locate(caregiver),aid);
    if(aid) {
      await passage(clerk,caseRegion.id);
      game=await reload(forkWorld(game.state));
      await select(caseRegion,caseRegion.episode.moments.find(n=>n.id==='aid'),0);
      assert.equal(game.state.player.bag.herb,herbs);
      await standOn(game,game.catalog.get(caseRegion.id).exits.find(e=>e.to===guild.id));
    }
    const resolution=observed.findLast(e=>e.kind==='choice_committed' && e.payload.opportunityId===caseRegion.id && e.payload.terminal);
    assert.ok(resolution);
    const ending=await attachSample(game,installed,resolution,'river/event-a10003');
    await select(ending,ending.episode.moments[0],0);
    const offerAfter=ending.episode.playContract.chapterEnds[0].nextGoals[0];
    assert.deepEqual(offerAfter,{words:aid?dispensaryGoal:northGateGoal,anchorId:aid?caregiver:clerk});
    const visited=authorWorld(game.state,game.catalog);
    assert.ok(visited.localEvidence.some(e=>e.note.includes('账已结')));
    assert.ok(visited.people.find(p=>p.entityId===clerk).witnessed.length>=3);
    assert.ok(!visited.people.find(p=>p.entityId===white.rowan).witnessed.includes(resolution.eventId));

    const goal=aid?'回药房查查蓝绳药箱的来路':'去北门看看货仓那副铁甲';
    const next=await attachSample(game,installed,resolution,'river/event-a10004',{kind:'chapter',goal,
      anchorId:offerAfter.anchorId,sourceRegion:aid?caseRegion.id:guild.id});
    if(aid) await passage(clerk,caseRegion.id);
    await passage(offerAfter.anchorId,next.id);
    const fight=aid?null:await reload(forkWorld(game.state));
    await select(next,next.episode.moments[0],Number(!aid));
    if(aid) {
      const part=id=>next.episode.moments.find(n=>n.id===id);
      await select(next,part('check-tags'),1);
      await select(next,part('check-seal'),0);
      const forked=await reload(forkWorld(game.state));
      await select(next,part('match-stub'),0);
      await select(next,part('file-sample'),0);
      assert.equal(game.state.player.bag.herb,herbs);
      assert.ok(authorWorld(game.state,game.catalog).localEvidence.some(e=>e.id.endsWith('/sample-filed')));
      game=forked;
      await select(next,part('match-stub'),1);
      await select(next,part('carry-sample'),0);
      assert.equal(game.state.player.bag.herb,herbs+1);
      assert.ok(authorWorld(game.state,game.catalog).localEvidence.some(e=>e.id.endsWith('/sample-taken')));
      const origin=observed.findLast(e=>e.kind==='choice_committed' && e.payload.opportunityId===next.id);
      for(const end of next.episode.playContract.chapterEnds) {
        assert.deepEqual(end.nextGoals,[{words:stoneFieldGoal,anchorId:'orders'}]);
      }
      const orders=next.id.replace(/\/scene$/,'/orders');
      const third=await attachSample(game,installed,origin,'river/event-a10005',{
        kind:'chapter',anchorId:orders,sourceRegion:next.id,goal:stoneFieldGoal
      });
      await passage(orders,third.id);
      await select(third,third.episode.moments[0],1);
      await select(third,third.episode.moments.find(n=>n.id==='check-rack'),0);
      assert.ok(authorWorld(game.state,game.catalog).localEvidence.some(e=>e.id.endsWith('/rack-batch')));
    } else {
      await select(next,next.episode.moments.find(n=>n.id==='mark-bypass'),0);
      const bypass=game,guardId=next.id.replace(/\/scene$/,'/watch');
      assert.equal(bypass.state.encounters.members[guardId].hp,5);
      game=fight;
      await select(next,next.episode.moments[0],0);
      const guard=()=>game.state.encounters.members[guardId];
      const turn=()=>game.perform(w=>w.enemyTurn());
      const seen=new Set();
      while(guard().hp) {
        await approach(game,guard());
        for(let pulse=0;pulse<2 && !guard().aim;pulse++) await turn();
        assert.ok(guard().aim);
        seen.add(guard().guard.kind);
        const player=game.state.player, warned=dangerTiles(guard());
        assert.ok(warned.some(t=>distance(player,t)===0));
        const safe=game.catalog.route(next.id,player,p=>warned.every(t=>distance(p,t)!==0),[guard()]);
        assert.ok(safe.length<=2,'完整预警期间有可步行离开的格子');
        for(const tile of safe) assert.ok(await game.perform(w=>w.step(face(w.state.player,tile))));
        const hp=game.state.player.hp;
        while(guard().aim) await turn();
        assert.equal(game.state.player.hp,hp);
        await approach(game,guard());
        assert.ok((await game.perform(w=>w.attack(guardId))).ok);
        while(guard().guard?.recovery) await turn();
      }
      assert.deepEqual([...seen],['line','shock']);
      await select(next,next.episode.moments.find(n=>n.id==='mark-count'),0);
      assert.ok(authorWorld(game.state,game.catalog).localEvidence.some(e=>e.id.endsWith('/clear-hall')));
      game=bypass;
    }
    const resumed=await reload(forkWorld(game.state));
    assert.deepEqual(resumed.state.player.bag,game.state.player.bag);
    assert.deepEqual(resumed.catalog.locate(clerk).place,game.catalog.locate(clerk).place);
    assert.ok([guild,caseRegion,next].every(r=>r.presentationProfile && r.places.length));
  });
}

test('先清掉盾灵再修桥时，同一个药案给出两种免费的实地证据',async()=>{
  const {game,site,prefix,observed,installed}=await fixture(0);
  const board=game.catalog.locate(prefix+'/board').place,enemy=prefix+'/buckler';
  await approach(game,game.state.encounters.members[enemy]);
  while(game.state.encounters.members[enemy].hp) assert.ok((await game.perform(w=>w.attack(enemy))).ok);
  await approach(game,board);
  assert.ok((await game.perform(w=>w.decide(site,'bounty',1))).ok);
  await standOn(game,{x:15,y:8});
  const bridge=observed.findLast(e=>e.kind==='world_reacted' && e.payload.nodeId==='walk-bridge');
  const region=await attachSample(game,installed,bridge,'river/event-a10002'),[offer]=region.episode.moments;
  assert.deepEqual(offer.choices.map(c=>[c.next,c.pay]),[['carrier',null],['ledger',null]]);
  const text=JSON.stringify([region.note,region.episode.playContract.localGoal,offer]);
  assert.doesNotMatch(text,/侧屋|封签|巳时/);
});

test('生成区复用居民图集和树群，原地交互与读档沿用锁定资源',async()=>{
  const {game,site,prefix,reload}=await fixture(1);
  const region=game.catalog.get(site);
  const clerk=game.catalog.locate(prefix+'/clerk').place;
  assert.ok(region.props.some(p=>p.kind.endsWith('-grove')));
  assert.match(clerk.presentationTexture,/^shared\/npcs\/1\//);
  assert.match(clerk.portraitTexture,/^shared\/npcs\/1\//);
  await approach(game,clerk);
  assert.equal(distance(game.state.player,clerk),1);
  const restored=await reload(game.state);
  assert.deepEqual(restored.catalog.locate(clerk.id).place,clerk);
});

for (const [stop,start,option,goal,closing,appearance] of [
  [0,'bounty',1,{x:15,y:8},'walk-bridge','red-satchel'],
  [1,'trace',0,{x:16,y:7},'axle','ferryman']
]) {
  test('布景中的'+closing+'路线能实走、回关和重访',async()=>{
    const {game,site,prefix,observed,authoredProps}=await fixture(stop);
    const region=game.catalog.get(site);
    const clerk=game.catalog.locate(prefix+'/clerk').place;
    assert.equal(clerk.appearance,appearance);
    assert.ok(region.props.some(p=>p.kind===(stop?'ruin':'lodge')));
    assert.ok(region.props.length>authoredProps,'预设在手放地标之外添了布景');
    await approach(game,clerk);
    await approach(game,game.catalog.locate(prefix+'/board').place);
    assert.ok((await game.perform(w=>w.decide(site,start,option))).ok);
    await standOn(game,goal);
    assert.ok(observed.some(e=>e.kind==='world_reacted' && e.payload.nodeId===closing && e.payload.terminal));
    const exit=region.exits.find(e=>e.to===white.pass);
    assert.ok(exit);
    await standOn(game,exit);
    assert.equal(game.state.player.region,white.pass);
    await approach(game,game.catalog.locate(white.gate).place);
    assert.ok((await game.perform(w=>w.takePassage(site))).ok);
    await approach(game,clerk);
    assert.deepEqual(game.state.decisions[site],[option,0]);
  });
}

for (const [stop,work,step,choice,proofType] of [
  [0,'bounty','shield',0,'combat_resolved'],[1,'trace','sample',1,'resources_gathered']
]) {
  test('先完成本站'+(stop?'蓝布采集':'盾灵战斗')+'，再接任务，保存后按原实绩结算一次',async()=>{
    const {game,site,observed,prefix,reload}=await fixture(stop);
    const beforeExploration=structuredClone(game.state);
    const target=prefix+(stop?'/sprig':'/buckler');
    if(stop) {
      await approach(game,game.catalog.locate(target).place);
      assert.ok((await game.perform(w=>w.interact(target))).ok);
    } else {
      await approach(game,game.state.encounters.members[target]);
      while(game.state.encounters.members[target].hp) assert.ok((await game.perform(w=>w.attack(target))).ok);
    }
    const receipt=observed.findLast(e=>e.kind===proofType && e.targetIds.includes(target));
    assert.ok(receipt);
    assert.equal(game.state.decisions?.[site],undefined);
    assert.equal(game.state.pendingWork[site]['moment/'+step].eventId,receipt.eventId);
    const accept=async w=>{
      await approach(w,w.catalog.locate(prefix+'/board').place);
      assert.ok((await w.perform(d=>d.decide(site,work,choice))).ok);
    };
    const abandoned=await reload(forkWorld(beforeExploration));
    await accept(abandoned);
    assert.deepEqual(abandoned.state.decisions[site],[choice],'早于实绩的存档不能引用被舍弃的分支');
    assert.ok(!observed.some(e=>e.branchId===abandoned.state.branchId && e.causeEventIds.includes(receipt.eventId)));
    const misplaced=forkWorld(beforeExploration);
    misplaced.pendingWork=structuredClone(game.state.pendingWork);
    const earlier=await reload(misplaced);
    await accept(earlier);
    assert.deepEqual(earlier.state.decisions[site],[choice],'旧检查点之后的回执不能提前兑现');

    const branch=await reload(forkWorld(game.state));
    if(!stop) {
      const wrong=structuredClone(branch.state);
      wrong.pendingWork[site]['moment/'+step].targetId='seed/woods/moss';
      const wrongTarget=await reload(wrong);
      await approach(wrongTarget,wrongTarget.catalog.locate(prefix+'/board').place);
      assert.equal((await wrongTarget.perform(w=>w.decide(site,work,choice))).ok,false);
      assert.equal(wrongTarget.state.promiseLedger,undefined);
    }
    const gold=branch.state.player.gold;
    await accept(branch);
    assert.deepEqual(branch.state.decisions[site],[choice,0]);
    const events=observed.filter(e=>e.branchId===branch.state.branchId);
    const accepted=events.find(e=>e.kind==='choice_committed');
    const settled=events.find(e=>e.kind==='world_reacted' && e.payload.nodeId===step);
    assert.ok(settled?.payload.terminal);
    assert.ok(settled.causeEventIds.includes(accepted.eventId));
    assert.ok(settled.causeEventIds.includes(receipt.eventId));
    assert.equal(branch.state.player.gold,gold+(stop?0:3));
    if(!stop) {
      const key=site+'|north-storehouse';
      assert.equal(abandoned.state.promiseLedger[key].state,'progress');
      assert.equal(earlier.state.promiseLedger[key].state,'progress');
      const promise=branch.state.promiseLedger[key];
      assert.equal(promise.state,'completed');
      assert.equal(promise.acceptedEventId,accepted.eventId);
      assert.equal(promise.progressEventId,settled.eventId);
      assert.equal(promise.effectIds.length,1);
      assert.ok(promise.revisitRefs.includes(prefix+'/clerk'));
    }
    assert.equal(branch.state.pendingWork?.[site],undefined);
    const reopened=await reload(branch.state);
    assert.equal((await reopened.perform(w=>w.decide(site,work,choice))).ok,false);
    assert.equal(reopened.state.player.gold,branch.state.player.gold);
    assert.deepEqual(reopened.state.promiseLedger,branch.state.promiseLedger);
    if(!stop) {
      const missingMetadata=structuredClone(branch.state);
      delete missingMetadata.promiseLedger;
      const migrated=await reload(missingMetadata);
      assert.deepEqual(migrated.state.promiseLedger,branch.state.promiseLedger);
      assert.equal(migrated.state.player.gold,branch.state.player.gold);
      delete missingMetadata.experienceLedger;
      const unknown=await reload(missingMetadata);
      assert.equal(unknown.state.promiseLedger,undefined);
      assert.equal(unknown.state.player.gold,branch.state.player.gold);
    }
    assert.equal(observed.filter(e=>e.kind==='world_reacted' && e.payload.nodeId===step).length,1);
  });
}

test('提前采到同站的另一种草料不会算作商队药样',async()=>{
  const {game,site,prefix}=await fixture(1,e=>{
    e.site.people.push({id:'fodder',role:'grain',name:'路边草料',x:6,y:10,text:'马车留下的粮袋。'});
  });
  const fodder=prefix+'/fodder';await approach(game,game.catalog.locate(fodder).place);
  assert.ok((await game.perform(w=>w.interact(fodder))).ok);
  assert.equal(game.state.pendingWork?.[site]?.['moment/sample'],undefined);
  await approach(game,game.catalog.locate(prefix+'/board').place);
  assert.ok((await game.perform(w=>w.decide(site,'trace',1))).ok);
  assert.deepEqual(game.state.decisions[site],[1]);
});

test('分期必须先有可执行的台账进展，跨包结算凭原接受记录且只发一次奖',async()=>{
  const {game,site,prefix,reload}=await fixture(0,e=>{
    const p=e.playContract.promises[0],shield=e.moments.find(n=>n.id==='shield');
    p.completionNodeIds=[];
    p.targetRefs=['clerk'];
    p.allowPriorEvidence=false;
    p.payoffRefs=[{nodeId:'shield',choiceIndex:0,expectedEffect:{kind:'witness',at:'clerk'}}];
    p.defer={nextStepNodeId:'shield',remaining:'核完公会存账后支付三枚金币',withinParts:1,
      finalEffect:{kind:'gain',item:'gold',amount:3}};
    Object.assign(shield,{on:'choice',at:'clerk',text:'请泰丝登记你已查到的仓库旧账。'});
    Object.assign(shield.choices[0],{label:'出示旧账',outcome:'泰丝在册中注明需要复核的账目。',
      gain:null,witness:{at:'clerk',text:'已收旧账，待复核。'}});
    e.changes=e.changes.filter(p=>p.node!=='shield');
  });
  await approach(game,game.catalog.locate(prefix+'/board').place);
  assert.ok((await game.perform(w=>w.decide(site,'bounty',0))).ok);
  const key=site+'|north-storehouse';
  const before=await reload(game.state);
  assert.equal(before.state.promiseLedger[key].state,'progress');
  const at=prefix+'/clerk';
  await approach(before,before.catalog.locate(at).place);
  assert.ok((await before.perform(w=>w.decide(site,'shield',0))).ok);
  const source=before.state.promiseLedger[key];
  assert.equal(source.state,'deferred');
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-deferred-site-'));
  const request={target:{worldId:before.state.worldId,branchId:before.state.branchId},
    activity:{world:authorWorld(before.state,before.catalog),clues:[{eventId:source.progressEventId}]},
    continuationBudget:{remainingParts:0,currentAttempts:1,due:[source]}};
  const draft={name:'库账复核',english:'The Ledger',arrival:'泰丝在柜台等你核对仓本。',basisIndex:0,possibility:'当面结清。',
    episode:{anchor:at,site:null,playContract:{purpose:'closure',intentEventRefs:[],localGoal:'完成原约',promises:[],factsUsed:[],
      settlements:[{promiseId:source.promiseId,acceptedEventId:source.acceptedEventId,by:{nodeId:'receipt',choiceIndex:0},state:'completed'}]},
      moments:[{id:'receipt',at,on:'choice',text:'旧账已核对，请确认领取报酬。',
        choices:[{label:'领取报酬',outcome:'泰丝实付三枚金币。',next:null,pay:null,gain:{item:'gold',amount:3},
          open:false,land:null,visitor:null,witness:{at,text:'库账已清，实付三枚金币。'}}]}]}};
  try {
    const stalled=structuredClone(draft);stalled.episode.playContract.settlements=[];
    await assert.rejects(writeEpisode(dir,stalled,request,'river/event-a10002'),/已到续写界限/);
    await writeEpisode(dir,draft,request,'river/event-a10002');
    const manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')));
    const files=new Map(await Promise.all(manifest.files.map(async name=>[name,await readFile(path.join(dir,name))])));
    const pack=await checkPayload(await describe(manifest,files,before.state.buildId),files);
    assert.equal((await before.activate(pack,async()=>{})).phase,'active');
    const settlementMarker=w=>deriveQuestMarkers(w.state,w.catalog).find(m=>m.goalId===pack.region.id && m.kind==='turn_in');
    assert.equal(settlementMarker(before).targetId,at);
    const missingAgreement=new WorldStore(structuredClone(before.state),before.catalog);
    delete missingAgreement.state.promiseLedger[key];
    assert.equal(settlementMarker(missingAgreement),undefined);
    assert.equal(missingAgreement.decide(pack.region.id,'receipt',0).ok,false);
    const gold=before.state.player.gold,commit=w=>w.decide(pack.region.id,'receipt',0);
    assert.ok((await before.perform(commit)).ok);
    assert.equal(before.state.promiseLedger[key].state,'completed');
    assert.equal(settlementMarker(before),undefined);
    assert.equal(before.state.player.gold,gold+3);
    assert.equal((await before.perform(commit)).ok,false);
    assert.equal(before.state.player.gold,gold+3);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('同一份早期战斗回执只兑现一个节点，普通走动不会拿它继续结算',async()=>{
  const {game,site,observed,prefix}=await fixture(0,episode=>{
    const first=episode.moments.find(m=>m.id==='shield');
    episode.moments.push({...structuredClone(first),id:'another-shield'});
    first.choices[0].next='another-shield';
  });
  const id=prefix+'/buckler',enemy=game.state.encounters.members[id];
  await approach(game,enemy);
  while(game.state.encounters.members[id].hp) assert.ok((await game.perform(w=>w.attack(id))).ok);
  await approach(game,game.catalog.locate(prefix+'/board').place);
  const gold=game.state.player.gold;
  assert.ok((await game.perform(w=>w.decide(site,'bounty',0))).ok);
  assert.deepEqual(game.state.decisions[site],[0,0]);
  await game.perform(w=>w.step('down'));
  await game.perform(w=>w.step('up'));
  assert.deepEqual(game.state.decisions[site],[0,0]);
  assert.equal(game.state.player.gold,gold+3);
  assert.deepEqual(observed.filter(e=>e.kind==='world_reacted').map(e=>e.payload.nodeId),['shield']);
});

test('较长的说明完整装配，分段文书能翻页并在读档后原样回看',async()=>{
  const paragraph='沿着浅沟往北走，断掉的车轮就在石堆旁边。车夫把自己的记号刻在一枚小铅印上。'+
    '车队每次出发都要把车号写在木牌上。数到最后一辆车时，车夫会用铅印在木牌背面压出一条浅痕。'+
    '这次回来的人只带回了木牌。你走到断轮旁，看看那枚铅印还能不能辨认。看清楚以后，回来告诉车夫。';
  assert.ok(paragraph.length>100);
  const {game,prefix,reload}=await fixture(1,episode=>{
    episode.moments[0].text=paragraph;
    episode.moments[0].reading.paragraphs.push(paragraph);
  });
  const board=game.catalog.locate(prefix+'/board').place;
  await approach(game,board);
  const topic=topicsAt(game.state,game.catalog,board).find(topic=>topic.condition==='choice');
  assert.equal(topic.text,paragraph);
  const talk=dialogue(),pages=new DialoguePages();
  talk.lines.push(topic.text,...topic.node.reading.paragraphs);
  pages.update(talk);
  assert.ok(pages.move(1));
  while(pages.move(1)) {}
  assert.equal(talk.lines[pages.page],paragraph);
  const inventory=structuredClone(game.state.player.bag);
  await game.perform(w=>w.hearTopic(board.id,topic.topicId));
  const record=Object.values(game.state.readingRecords).find(r=>r.sourceId===board.id);
  assert.equal(record.body.at(-1),paragraph);
  const again=await reload(game.state);
  assert.deepEqual(again.state.readingRecords[record.id],record);
  const event=again.state.eventSeq;
  await again.perform(w=>w.hearTopic(board.id,topic.topicId));
  assert.equal(again.state.eventSeq,event);
  assert.deepEqual(again.state.player.bag,inventory);
});

test('旧哨所一份首稿内救人、借车、交粮；不同路线的收费、近道、物件和存档一致',async()=>{
  const {game:original,site,prefix,reload,observed}=await fixture(2);
  const plant=original.catalog.locate(prefix+'/sprig').place;
  await approach(original,plant);
  assert.ok((await original.perform(w=>w.interact(plant.id))).ok);
  const snapshot=structuredClone(original.state);
  for(const route of [2,0,1]) {
    const game=await reload(forkWorld(snapshot)), id=key=>prefix+'/'+key;
    const piece=key=>game.catalog.locate(id(key)).place;
    const decide=async(node,option=0)=>{
      const at=game.catalog.get(site).episode.moments.find(n=>n.id===node).at;
      await approach(game,game.catalog.locate(at.includes('/')?at:id(at)).place);
      const result=await game.perform(w=>w.decide(site,node,option));
      assert.ok(result.ok,result.text);
    };
    const gold=game.state.player.gold,bags=game.state.player.bag.grain;
    await decide('inspect-sack');await decide('pick-route',route);
    if(route===0) {
      const target=id('sentry');
      const foe=()=>game.state.encounters.members[target];
      for(let swing=0;foe().hp && swing<3;swing++) {
        await approach(game,foe());
        while(!foe().aim) await game.perform(w=>w.enemyTurn());
        const danger=dangerTiles(foe());
        await walkTo(game,tile=>danger.every(p=>distance(tile,p)!==0));
        while(foe().aim) await game.perform(w=>w.enemyTurn());
        await approach(game,foe());
        assert.ok((await game.perform(w=>w.attack(target))).ok);
        while(foe().guard?.recovery) await game.perform(w=>w.enemyTurn());
      }
      assert.equal(game.state.encounters.members[target].hp,0);
    } else await decide(route===2?'lift-helped':'lift-latch');
    assert.equal(game.catalog.walkable(site,piece('store-door')),false);
    assert.equal(game.catalog.route(site,game.state.player,p=>p.x===15 && p.y===4),null);
    assert.equal(piece('cart').fixture.state,'empty');
    await decide(route===2?'rescue-helped':'rescue-front');
    assert.ok(game.catalog.locate(id('ano')));
    assert.ok(game.catalog.walkable(site,piece('store-door')));
    assert.ok(game.catalog.route(site,game.state.player,p=>p.x===15 && p.y===4)?.length);
    const signal=game.state.encounters.members[id('sentry')].hp;
    await decide(route===2?'borrow-helped':'borrow-cart',route===1?1:0);
    assert.equal(piece('cart').fixture.state,route===1?'empty':'loaded');
    assert.equal(piece('safe-post').fixture.state,route===1?'stacked':'empty');
    assert.equal(game.state.player.bag.grain,bags);
    const restored=await reload(game.state);
    assert.deepEqual(restored.catalog.locate(id('cart')).place.fixture,piece('cart').fixture);
    assert.equal(restored.state.player.bag.grain,bags);
    await decide(route===1?'take-shoulder':'take-cart');
    assert.equal(piece('cart').fixture.state,'empty');
    assert.equal(piece('safe-post').fixture.state,'empty');
    assert.equal(game.state.player.bag.grain,bags+1);
    const leave=async to=>{const exit=game.catalog.get(game.state.player.region).exits.find(e=>e.to===to);
      assert.ok(exit);await standOn(game,exit);assert.equal(game.state.player.region,to);};
    await leave(white.pass);await leave(white.village);
    await decide('give-grain');
    assert.equal(game.state.player.bag.grain,bags);
    assert.equal(game.state.player.gold,gold+(route===0?1:0));
    assert.equal(game.state.player.bag.herb,snapshot.player.bag.herb-(route===2?1:0));
    assert.equal(game.state.activePackages.length,1);
    assert.equal(signal,route===0?0:5);
    const after=await reload(game.state);
    assert.equal(after.catalog.walkable(site,{x:15,y:9}),route!==1);
    assert.equal(after.catalog.walkable(site,{x:19,y:9}),route!==0);
    assert.ok(after.catalog.walkable(site,piece('store-door')));
    assert.equal(after.catalog.locate(id('cart')).place.fixture.state,'empty');
    assert.equal(after.catalog.locate(id('safe-post')).place.fixture.state,'empty');
    assert.equal(after.catalog.locate(id('sack')).place.fixture.state,'stacked');
    assert.equal(after.state.decisions[site].length,7);
    assert.ok(observed.some(e=>e.kind==='choice_committed' && e.payload.nodeId==='give-grain' && e.payload.terminal));
  }
});

test('演出允许旁听、让位或现场照谱，同一场曲子结束后保存舞台状态',async()=>{
  const {game:initial,prefix,site,reload}=await fixture(3);
  for(const option of [0,1,2]) {
    const game=await reload(forkWorld(initial.state));
    const stage=()=>game.catalog.locate(prefix+'/instruments').place.fixture;
    assert.deepEqual(stage(),{kind:'music-stage',state:'playing'});
    await approach(game,game.catalog.locate(prefix+'/instruments').place);
    assert.ok((await game.perform(w=>w.decide(site,'performance',option))).ok);
    if(option===2) {
      assert.equal(stage().state,'playing');
      for(const [person,node] of [['sheet','read-cue'],['instruments','lantern-cue']]) {
        await approach(game,game.catalog.locate(prefix+'/'+person).place);
        assert.ok((await game.perform(w=>w.decide(site,node,0))).ok);
      }
      assert.ok(authorWorld(game.state,game.catalog).localEvidence.some(e=>e.id.endsWith('/band-lit')));
    }
    assert.equal(stage().state,'resting');
    const restored=await reload(game.state);
    assert.deepEqual(restored.catalog.locate(prefix+'/instruments').place.fixture,stage());
    assert.equal(Boolean(restored.catalog.locate(prefix+'/lamp-worker')),option===0);
  }
});

test('粮棚靠车辙和有限证词展开调查，猜错能实地核对，查完能踩上近路',async()=>{
  const initial=await fixture('去粮棚查清是谁动了粮袋，别先告诉我。');
  const bridge={x:6,y:7};
  for(const wrong of [false,true]) {
    const {site,prefix,reload}=initial,game=await reload(forkWorld(initial.game.state));
    const notes=()=>Object.values(game.state.edits?.evidence ?? {});
    const decide=async (id,option=0)=>{
      const node=game.catalog.get(site).episode.moments.find(n=>n.id===id);
      const place=game.catalog.locate(prefix+'/'+node.at).place;
      await approach(game,place);
      const result=await game.perform(w=>w.decide(site,id,option));
      assert.ok(result.ok,result.text);
      return result.text;
    };
    const inventory=structuredClone(game.state.player.bag),gold=game.state.player.gold;
    await decide('read-tracks');
    await decide('hear-watch');
    assert.deepEqual(notes().map(n=>n.at),[prefix+'/tracks',prefix+'/watch']);
    assert.match(notes()[0].text,/豁口/);
    assert.match(notes()[1].text,/没听清方向/);
    assert.equal(game.catalog.walkable(site,bridge),false);
    await decide('infer',wrong?0:1);
    const branch=game.state.decisions[site].length;
    if(wrong) assert.match(await decide('count-sacks'),/三袋都在这里/);
    assert.equal(game.state.decisions[site].length,branch+Number(wrong));
    await decide('check-cart');
    await decide('read-beam');
    await decide('explain');
    assert.equal(game.catalog.walkable(site,bridge),true);
    await standOn(game,bridge);
    assert.equal(game.state.decisions[site].length,7+Number(wrong));
    assert.deepEqual(game.state.player.bag,inventory);
    assert.equal(game.state.player.gold,gold);
    const restored=await reload(game.state);
    assert.ok(restored.catalog.walkable(site,bridge));
    assert.deepEqual(restored.state.decisions[site],game.state.decisions[site]);
  }
});

test('帮蕙宁包扎后能借巡路拓片；未帮忙仍可请洛安认碑，两条路留下不同的对样',async()=>{
  const {game:initial,site,prefix,reload,installed,observed}=await fixture(2);
  await approach(initial,initial.catalog.locate(prefix+'/sprig').place);
  assert.ok((await initial.perform(w=>w.interact(prefix+'/sprig'))).ok);
  for(const aid of [false,true]) {
    const game=await reload(forkWorld(initial.state));
    async function choose(region,id,index=0) {
      const node=region.episode.moments.find(n=>n.id===id);
      const ref=node.at.includes('/')?node.at:region.id.replace(/\/scene$/,'/'+node.at);
      await approach(game,game.catalog.locate(ref).place);
      const result=await game.perform(w=>w.decide(region.id,id,index));
      assert.ok(result.ok,result.text);
    }
    const post=game.catalog.get(site),rescue=aid?'rescue-helped':'rescue-front';
    await choose(post,'inspect-sack');await choose(post,'pick-route',aid?2:1);
    await choose(post,aid?'lift-helped':'lift-latch');await choose(post,rescue,1);
    const ano=prefix+'/ano';
    assert.equal(game.catalog.locate(ano).region.id,site);
    const proof=observed.findLast(e=>e.kind==='choice_committed' && e.payload.nodeId===rescue);
    const goal=post.episode.playContract.chapterEnds.find(e=>e.nodeId===rescue).nextGoals[0];
    const seal=await attachSample(game,installed,proof,aid?'river/event-c17101':'river/event-c17102',
      {kind:'chapter',goal:goal.words,anchorId:prefix+'/safe-post',sourceRegion:site});
    assert.equal(seal.episode.moments[0].choices.length,aid?2:1);
    await choose(seal,'check-badge',Number(aid));
    if(aid) await choose(seal,'borrow-rubbing');
    const exit=game.catalog.get(site).exits.find(e=>e.to===white.pass);
    await standOn(game,exit);
    if(aid) await choose(seal,'fit-rubbing');
    else {await choose(seal,'ask-rowan');await choose(seal,'compare-seals');}
    const restored=await reload(game.state),expected=aid?'badge-rubbing':'badge-compare';
    assert.ok(authorWorld(restored.state,restored.catalog).localEvidence.some(e=>e.id.endsWith('/'+expected)));
    assert.equal(restored.catalog.locate(ano).region.id,white.village);
    assert.ok(!restored.catalog.get(site).places.some(p=>p.id===ano));
    const village=restored.catalog.get(white.village),mara=restored.catalog.locate(white.mara).place;
    assert.ok(distance(mara,village.places.find(p=>p.id===ano))<=4);
    const baking=seal.episode.playContract.chapterEnds.at(-1).nextGoals.find(goal=>goal.anchorId===ano);
    assert.ok(baking);
    if(!aid) {
      const trigger=observed.findLast(e=>e.kind==='choice_committed' && e.payload.nodeId==='compare-seals');
      const bakery=await attachSample(game,installed,trigger,'river/event-c17103',
        {kind:'chapter',goal:baking.words,anchorId:ano,sourceRegion:white.village});
      const villageExit=game.catalog.get(white.pass).exits.find(e=>e.to===white.village);
      await standOn(game,villageExit);
      await approach(game,game.catalog.locate(ano).place);
      const before=structuredClone(game.state),results=[];
      for(const preference of [0,1]) {
        const branch=await reload(forkWorld(before));
        const response=await branch.perform(w=>w.decide(bakery.id,'kneading',preference));
        assert.ok(response.ok,response.text);
        results.push(response.text);
        assert.deepEqual(branch.state.player.bag,before.player.bag);
        assert.equal(branch.state.player.gold,before.player.gold);
        assert.deepEqual(branch.state.edits,before.edits);
        assert.equal(branch.catalog.locate(ano).region.id,white.village);
        const reopened=await reload(branch.state);
        const {place}=reopened.catalog.locate(ano);
        const memory=topicsAt(reopened.state,reopened.catalog,place).find(topic=>
          topic.condition==='witness' && topic.node?.id==='kneading');
        assert.match(memory.text,preference===0?/脆边/:/软边/);
      }
      assert.match(results[0],/脆边/);
      assert.match(results[1],/软边/);
    }
  }
});

test('共享操作拒绝原样装粮却 empty、错误资源与不可用的来源状态',async()=>{
  for(const [mutate,reason] of [
    [e=>e.fixtureActions[0].node='missing-trigger',/唯一且存在/],
    [e=>e.site.people.find(p=>p.id==='store-door').fixture.initial='loaded',/没有状态/],
    [e=>e.site.people.find(p=>p.id==='cart').fixture.changes.push({node:'borrow-cart',option:0,state:'empty'}),/共享操作/],
    [e=>e.site.people.find(p=>p.id==='safe-post').fixture.initial='empty',/必须处于 stacked/],
    [e=>e.moments.find(n=>n.id==='borrow-cart').choices[0].gain={item:'grain',amount:1},/只由宿主结算一次/],
    [e=>e.moments.find(n=>n.id==='give-grain').choices[0].pay={item:'grain',amount:2},/资源与宿主结算不符/],
    [e=>e.fixtureActions.find(a=>a.node==='take-cart').kind='rest-stage',/目标类型不符/]
  ]) await assert.rejects(fixture(2,mutate),reason);
  const {game,manifest,files}=await fixture(2);
  const scene=JSON.parse(files.get('regions/scene.json'));
  scene.episode.site.people.find(p=>p.id==='cart').fixture.changes.push({node:'borrow-cart',option:0,state:'empty'});
  files.set('regions/scene.json',Buffer.from(JSON.stringify(scene)));
  await assert.rejects(async()=>checkPayload(await describe(manifest,files,game.state.buildId),files),/不能同时生效/);
});

test('普通侧门救援同档对照中，付费板车让同一袋粮走更短的真实路线',async t=>{
  const {game,site,prefix,reload,observed}=await fixture(2);
  const piece=(w,id)=>w.catalog.locate(prefix+'/'+id).place;
  const decide=async(w,node,option=0)=>{
    const at=w.catalog.get(site).episode.moments.find(n=>n.id===node).at;
    const place=at.includes('/')?w.catalog.locate(at).place:piece(w,at);
    const route=await approach(w,place);
    const result=await w.perform(d=>d.decide(site,node,option));
    assert.ok(result.ok,result.text);
    return route;
  };
  assert.equal(siteInteraction(game.state,game.catalog,piece(game,'cart')).verb,'靠近查看');
  await decide(game,'inspect-sack');await decide(game,'pick-route',1);await decide(game,'lift-latch');
  await approach(game,piece(game,'store-door'));
  assert.equal(siteInteraction(game.state,game.catalog,piece(game,'store-door')).verb,'抬起门闩');
  await decide(game,'rescue-front');
  assert.equal(siteInteraction(game.state,game.catalog,piece(game,'store-door')).verb,'查看门闩');
  const snapshot=structuredClone(game.state),routes=[];
  for(const paid of [true,false]) {
    const branch=await reload(forkWorld(snapshot));
    await approach(branch,piece(branch,'cart'));
    assert.equal(siteInteraction(branch.state,branch.catalog,piece(branch,'cart')).verb,'装粮');
    let steps=(await decide(branch,'borrow-cart',paid?0:1)).length;
    const cart=piece(branch,'cart'),rack=piece(branch,'safe-post'),stock=paid?cart:rack;
    assert.equal(branch.state.player.bag.grain,0);
    assert.equal(cart.fixture.state,paid?'loaded':'empty');
    assert.equal(rack.fixture.state,paid?'empty':'stacked');
    if(!paid) steps+=(await approach(branch,stock)).length;
    assert.equal(siteInteraction(branch.state,branch.catalog,stock).verb,'取粮');
    const pick=paid?'take-cart':'take-shoulder';
    const transfers=await Promise.all([branch.perform(w=>w.decide(site,pick,0)),branch.perform(w=>w.decide(site,pick,0))]);
    assert.deepEqual(transfers.map(r=>r.ok),[true,false]);
    assert.equal(branch.state.player.bag.grain,1);
    assert.equal(piece(branch,'cart').fixture.state,'empty');
    assert.equal(piece(branch,'safe-post').fixture.state,'empty');
    const exit=branch.catalog.get(site).exits.find(p=>p.to===white.pass);
    const crossings=(await standOn(branch,exit));
    steps+=crossings.length;
    const bridge=crossings.find(p=>p.y===9);
    assert.equal(bridge.x===15,paid);
    const passExit=branch.catalog.get(white.pass).exits.find(p=>p.to===white.village);
    steps+=(await standOn(branch,passExit)).length;
    const receiver=branch.catalog.locate(white.mara).place;
    steps+=(await approach(branch,receiver)).length;
    const noGrain=structuredClone(branch.state);noGrain.player.bag.grain=0;
    const cannotDeliver=new WorldStore(noGrain,branch.catalog);
    const failed=await cannotDeliver.perform(w=>w.decide(site,'give-grain',0));
    assert.match(failed.text,/粮/);
    assert.equal(failed.ok,false);
    assert.deepEqual(cannotDeliver.state,noGrain);
    assert.equal(cannotDeliver.catalog,branch.catalog);
    assert.equal(siteInteraction(branch.state,branch.catalog,receiver).verb,'交粮');
    const receipts=await Promise.all([branch.perform(w=>w.decide(site,'give-grain',0)),branch.perform(w=>w.decide(site,'give-grain',0))]);
    assert.deepEqual(receipts.map(r=>r.ok),[true,false]);
    assert.equal(branch.state.player.bag.grain,0);
    const restored=await reload(branch.state);
    const {branchId,edits,player}=restored.state;
    const source=edits.evidence[`${site}/post-delivery`].eventId;
    const events=observed.filter(e=>e.branchId===branchId && e.kind==='choice_committed' && e.payload.nodeId==='give-grain');
    assert.deepEqual(events.map(e=>e.eventId),[source]);
    const scout=piece(restored,'scout'),returnVisit=topicsAt(restored.state,restored.catalog,scout).find(t=>t.node?.id==='borrow-cart');
    assert.equal(Boolean(returnVisit),paid);
    assert.equal(player.region,white.village);
    const nearbyFacts=authorWorld(restored.state,restored.catalog).fixtures;
    assert.equal(nearbyFacts.find(f=>f.id===piece(restored,'cart').id).state,'empty');
    assert.equal(nearbyFacts.find(f=>f.id===piece(restored,'safe-post').id).state,'empty');
    assert.equal(restored.catalog.walkable(site,{x:15,y:9}),paid);
    assert.equal(player.gold,snapshot.player.gold-(paid?1:0));
    routes.push({route:paid?'板车和南桥':'肩扛和原桥',steps,bridge,costGold:snapshot.player.gold-player.gold,receipt:source,
      nearBridgeAfterReload:paid,scoutOnRevisit:returnVisit?.text});
  }
  assert.ok(routes[0].steps<routes[1].steps,JSON.stringify(routes));
  t.diagnostic(JSON.stringify({from:'已开门救出阿诺，比较从同一板车前到玛菈收粮的步数',routes}));
});

test('物件现状随选择重放进入作者提示，发布只重查声明的一件物品',async t=>{
  const {game,site,prefix,reload,observed}=await fixture(2);
  const id=key=>prefix+'/'+key;
  const at=key=>game.catalog.locate(id(key)).place;
  const decide=async(node,option=0)=>{
    await approach(game,at(game.catalog.get(site).episode.moments.find(n=>n.id===node).at));
    assert.ok((await game.perform(w=>w.decide(site,node,option))).ok);
  };
  await decide('inspect-sack');await decide('pick-route',1);await decide('lift-latch');
  const trigger=observed.findLast(e=>e.kind==='choice_committed' && e.payload.nodeId==='lift-latch');
  const basis={eventId:trigger.eventId,text:trigger.text,kind:'quest'};
  const state=game.state,target={worldId:state.worldId,branchId:state.branchId};
  const makeWorld=()=>authorWorld(game.state,game.catalog);
  const context=makeWorld(),cart=context.fixtures.find(f=>f.id===id('cart'));
  assert.equal(cart.state,'empty');
  assert.equal(cart.contentHash,game.catalog.get(site).contentHash);
  assert.equal(cart.lastChangedBy,undefined);
  assert.deepEqual(cart.actions,[]);
  const read={kind:'fixture-state',fixtureId:cart.id,state:cart.state};
  const req={target,basedOnEventSeq:state.eventSeq,planningFacts:factsForCandidate(state,game.catalog),
    story:{origin:site,place:'旧哨所',speaker:'巡路人蕙宁',detail:'找蕙宁问问何时换过车轴。',choice:'custom'},
    activity:{world:context,clues:[basis],evidence:[basis],causalEvents:[trigger]}};
  const {parseDestinationDraft}=await import('../src/server/journey-agent.mjs');
  const shape={proposal:{kind:'episode',causes:[trigger.eventId],reads:[read],content:{name:'车轴上的泥',english:'Mud on the Axle',
    arrival:'蕙宁在侧桥旁歇脚。',basisIndex:0,possibility:'问一问板车的来历。',editorial:null,episode:{anchor:id('scout'),choiceContract:'choice-actions/v1',
      site:null,route:null,changes:[],playContract:null,moments:[{id:'axle',at:id('scout'),on:'choice',tile:null,
        reading:null,text:'板车空着。车轴刚换过，蕙宁认得上面的松木楔。',choices:[{label:'问车轴的来历',next:null,
          outcome:'蕙宁说，替她换车轴的是村口的老木匠。',action:{kind:'observe'},pay:null,gain:null,open:false,land:null,witness:null,visitor:null}]}]}}}};
  const draft=parseDestinationDraft(req,shape);
  const unseen=structuredClone(shape);unseen.proposal.reads[0].fixtureId='river/other/cart';
  assert.throws(()=>parseDestinationDraft(req,unseen));
  const prompt=episodePrompt(req);
  assert.match(prompt,/world.fixtures/);
  assert.ok(prompt.includes(JSON.stringify(cart)));
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-fixture-current-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const play=await writeEpisode(dir,draft,req,'river/event-fa6010');
  const branch={visibleEvent:id=>observed.find(e=>e.eventId===id)};
  const job={id:crypto.randomUUID(),request:req,basis,source:'mock',authorBasis:draft.authorBasis};
  job.candidate=await bindCandidate(dir,job,branch,play);
  assert.deepEqual(job.candidate.readPredicates.filter(r=>r.kind==='fixture-state'),[read]);
  assert.ok(job.candidate.requiredCapabilities.includes('choice-actions/v1'));
  assert.ok(job.candidate.requiredPackageHashes.includes(cart.contentHash));
  const setLatest=()=>{branch.latest={worldSummary:{candidateFacts:factsForCandidate(game.state,game.catalog)}};};
  await decide('rescue-front');
  setLatest();
  assert.equal(latestProblem(job,branch),undefined);
  const door=makeWorld().fixtures.find(f=>f.id===id('store-door'));
  assert.equal(door.state,'open');
  assert.equal(door.lastChangedBy,observed.findLast(e=>e.kind==='choice_committed').eventId);
  const ready=await reload(game.state);
  const manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8')));
  const files=new Map(await Promise.all(manifest.files.map(async f=>[f,await readFile(path.join(dir,f))])));
  const pack=await checkPayload(await describe(manifest,files,game.state.buildId),files);
  assert.equal((await ready.activate(pack,async()=>{})).phase,'active');
  await decide('borrow-cart');
  setLatest();
  assert.match(latestProblem(job,branch),/物件已有变化/);
  const loaded=makeWorld().fixtures.find(f=>f.id===cart.id);
  assert.equal(loaded.state,'loaded');
  assert.equal(loaded.lastChangedBy,observed.findLast(e=>e.kind==='choice_committed').eventId);
  assert.deepEqual(loaded.actions,['take-grain']);
  const stale=await game.activate(pack,async()=>{assert.fail('过期候选不能写入存档');});
  assert.equal(stale.phase,'stale');
  assert.ok(!game.state.activePackages.some(p=>p.contentHash===pack.descriptor.contentHash));
  t.diagnostic(JSON.stringify({read,initial:cart,unrelated:door,changed:loaded,delivery:stale.phase}));
});

test('伊芙提前下单时还未决定伤药，相反决定仅影响引用这件事的后续稿',async t=>{
  const {changedPremise}=await import('../src/contracts/candidate.ts');
  const initial=newAdventure('receipt-comparison');
  const events=[],main=new WorldStore(initial,seedCatalog,async(_a,_b,batch)=>events.push(...batch));
  await approach(main,main.catalog.locate(white.ivy).place);
  assert.ok((await main.perform(d=>d.chooseFirstStop(firstStops[2]))).ok);
  const intent=events.find(e=>e.kind==='intent_expressed');
  const story={origin:white.village,place:'木桥村',speaker:'伊芙',choice:'custom',detail:firstStops[2]};
  const basis={eventId:intent.eventId,text:intent.text,kind:'quest'};
  const dir=await mkdtemp(path.join(tmpdir(),'river-premise-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  async function candidate(game,factId) {
    const target={worldId:game.state.worldId,branchId:game.state.branchId};
    const request={target,story,basedOnEventSeq:game.state.eventSeq,planningFacts:factsForCandidate(game.state,game.catalog),
      activity:{world:authorWorld(game.state,game.catalog),clues:[basis],evidence:[basis],causalEvents:[intent]}};
    const draft=sampleFrontier(request);
    if(factId) draft.episode.playContract.factsUsed=[factId];
    const play=await writeEpisode(dir,draft,request,'river/event-fa6021');
    const map=await readFile(path.join(dir,'regions/scene.json'),'utf8');
    const envelope=await bindCandidate(dir,{id:crypto.randomUUID(),request,basis,source:'mock'},
      {visibleEvent:id=>events.find(e=>e.eventId===id)},play);
    return {map,envelope};
  }
  const first=await candidate(main);
  assert.equal(authorWorld(main.state,main.catalog).frontier.medicine,'undecided');
  const branches=[];
  for(const action of ['give','keep']) {
    const save=forkWorld(main.state);
    // Both local branches start after the same fixed village encounter.
    save.whitebriar.sword=true;save.whitebriar.alarm=true;save.whitebriar.soldiers.forEach(foe=>{foe.hp=0;});
    const game=new WorldStore(save,main.catalog,async(_a,_b,batch)=>events.push(...batch));
    await approach(game,game.catalog.locate(white.rowan).place);
    assert.ok((await game.perform(d=>d.whiteAction(action,white.rowan))).ok);
    const facts=factsForCandidate(game.state,game.catalog);
    assert.ok(!changedPremise(first.envelope.readPredicates,facts));
    assert.equal((await candidate(game)).map,first.map);
    branches.push({game,facts});
  }
  const [aid,kept]=branches;
  const used=await candidate(aid.game,aid.facts.medicineReceipt.eventId);
  assert.ok(!changedPremise(used.envelope.readPredicates,aid.facts));
  assert.match(changedPremise(used.envelope.readPredicates,kept.facts),/伤药/);
  assert.equal(kept.facts.medicineReceipt.decision,'kept');
});

test('同一扇门之后的目标按实际分支验路，可以先开门，关着门的分支不能越过',async()=>{
  function room(lockedBranch) {
    return ep=>{
      const choice=(next,label)=>({next,label,outcome:'你看看手边的木闩。',pay:null,gain:null,land:null,witness:null,open:false,visitor:null});
      const p=(id,x,y)=>({id,role:'sign',name:id==='door'?'储藏门':'室内木箱',text:'可以走近查看。',x,y});
      const door={...p('door',15,6),fixture:{kind:'barred-door',initial:'closed',changes:[]}};
      ep.site.people=[door,p('box',15,4)];
      ep.site.patches=[];ep.site.encounters=[];ep.site.scenery=null;
      ep.site.props=[[15,3],...[14,16].flatMap(x=>[4,5,6].map(y=>[x,y]))].map(([x,y])=>({kind:'fence',x,y,variant:0}));
      ep.moments=[{id:'latch',on:'choice',at:'door',text:'扳开这扇门吗？',choices:[
        choice('look','打开储藏门'),choice(lockedBranch?'look':null,'留下门闩，先离开')]},
        {id:'look',on:'choice',at:'box',text:'箱底还有点麦壳。',choices:[choice(null,'看一眼箱底')]}];
      ep.fixtureActions=[{node:'latch',option:0,kind:'open-latch'}];
      ep.playContract=null;ep.changes=[];
    };
  }
  await fixture(0,room(false));
  await assert.rejects(fixture(0,room(true)),/没打开|走不到/);
});
