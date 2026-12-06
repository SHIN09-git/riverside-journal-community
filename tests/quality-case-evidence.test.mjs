import assert from 'node:assert/strict';
import test from 'node:test';
import {caseEventsForJob} from '../scripts/play-report.mjs';
import {readCaseEvidence} from '../scripts/quality-case-evidence.mjs';

const target={worldId:'world',branchId:'branch'}, regionId='journey/site/scene', hash='a'.repeat(64);
const job={target,regionId,hash,buildId:'build',intentEventId:'wish',activation:{id:'active'},arrival:{id:'entered'}};
const place=name=>'journey/site/'+name;
const observation=(id,sequence,kind,payload,targetIds,extra={})=>({id,sequence,kind,payload,targetIds,at:sequence*100,
  origin:'player',causeEventIds:[],factsChanged:[],...extra});
const choice=(id,sequence,node,other={})=>observation(id,sequence,'choice_committed',
  {opportunityId:regionId,nodeId:node,option:0},[regionId,place(node)],other);
const pack=episode=>({descriptor:{contentHash:hash,manifest:{target}},region:{id:regionId,journey:{intentEventId:'wish'},episode}});
const node=(id,action,fields={})=>({id,at:id,on:'choice',choices:[{action:{kind:action},...fields}]});
const saved=fields=>({...target,buildId:job.buildId,eventSeq:30,activePackages:[{regionId,contentHash:hash}],...fields});

test('案例事件限于已接入的内容和实际游玩的地图，跨图、旧分支和换稿不能归到同一案例',()=>{
  const raw=(id,seq,kind,payload,targetIds,extra={})=>({...target,eventId:id,eventSeq:seq,kind,payload,targetIds,
    origin:'player',recordedAt:seq*100,causeEventIds:[],factsChanged:[],...extra});
  const dodge=(id,seq,region,extra)=>raw(id,seq,'combat_evaded',{region,tile:{x:0,y:0}},['guard',region],extra);
  const first=raw('active',1,'package_activated',{contentHash:hash},[regionId]);
  const entered=raw('entered',3,'region_entered',{to:regionId},[regionId]);
  const good=dodge('local',5,regionId);
  const reset=raw('failed',6,'combat_resolved',{hpBefore:1,hpAfter:8,rescued:true},['player',regionId],{factsChanged:['player.region']});
  const returned=raw('return',8,'region_entered',{to:regionId},[regionId]);
  const newer=raw('replacement',10,'package_activated',{contentHash:'b'.repeat(64)},[regionId]);
  assert.deepEqual(caseEventsForJob(job,[first,dodge('before-entry',2,regionId),entered,dodge('wrong-branch',4,regionId,{branchId:'other'}),
    good,good,reset,dodge('while-away',7,regionId),returned,dodge('back-on-site',9,regionId),newer,dodge('new-hash',11,regionId)]).map(event=>event.id),
    ['local','failed','back-on-site']);
  assert.deepEqual(caseEventsForJob(job,[first,{...newer,eventSeq:2},entered,good]),[]);
});

test('实际观察和写入的两处线索支持推断回执，重复来源或普通结章不算调查后果',()=>{
  const book=choice('book-read',6,'book'),a=observation('mark-read',7,'clue_found',{clueId:'mark'},[place('mark')]);
  const b=observation('witness-heard',8,'clue_found',{clueId:'witness'},[place('person')]);
  const compare=observation('compare',9,'clues_compared',{clueIds:['mark','witness'],conclusion:'inference'},[place('board')],
    {causeEventIds:[a.id,b.id]});
  const ending={id:'ending',state:'completed',causeEventIds:[compare.id]};
  const clues={mark:{eventId:a.id,region:regionId,placeId:place('mark')},witness:{eventId:b.id,region:regionId,placeId:place('person')},
    inference:{eventId:compare.id,kind:'inference',region:regionId,placeId:place('board'),causes:[a.id,b.id]}};
  const episode={moments:[node('book','observe')],changes:[{kind:'evidence',node:'book',option:0,key:'book-note'}]};
  const endSave=saved({waterDay:{clues},edits:{evidence:{[regionId+'/book-note']:{eventId:book.id,hash}}}});
  const context={packages:{[hash]:{pack:pack(episode)}},endSave};
  const current={...job,caseEvents:[book,a,b,compare]};
  const confirmed=readCaseEvidence('S-02',current,ending,context);
  assert.equal(confirmed.activity.eventId,book.id);
  assert.deepEqual(confirmed.trace.observations[0].records,[regionId+'/book-note']);
  assert.deepEqual(confirmed.payoff.sourceEvents.map(event=>event.eventId),[a.id,b.id]);
  assert.equal(confirmed.payoff.chapterResultEventId,ending.id);

  const samePlace={...context,endSave:saved({waterDay:{clues:{...clues,witness:{...clues.witness,placeId:place('mark')}}}})};
  assert.equal(readCaseEvidence('S-02',{...current,caseEvents:[book,a,{...b,targetIds:[place('mark')]},compare]},ending,samePlace).payoff,null);
  assert.equal(readCaseEvidence('S-02',current,{...ending,causeEventIds:[book.id]},context).payoff,null);
  assert.equal(readCaseEvidence('S-02',{...job,caseEvents:[choice('keyword-only',15,'claim-mystery-solved')]},ending,context).activity,null);
});

test('玩家倒地撤回是战斗回执，只有同次开门和持久人物状态才支持救援后果',()=>{
  const rescue=choice('released',12,'latch',{factsChanged:['visitors.'+place('traveller')+'.region']});
  rescue.payload.fixtureReceipt={operation:'open-latch',targetId:place('latch'),
    transitions:[{fixtureId:place('latch'),before:'closed',after:'open'}],resources:[]};
  const fall=observation('fall',7,'combat_resolved',{hpBefore:1,hpAfter:8,rescued:true},['player',regionId],{origin:'world'});
  const evade=observation('evade',10,'combat_evaded',{region:regionId,tile:{x:3,y:4}},['guard',regionId]);
  const chapter={id:'ending',state:'completed',causeEventIds:[rescue.id]};
  const body={moments:[node('latch','fixture',{visitor:{id:'traveller'}})],site:{people:[{id:'latch',fixture:{kind:'barred-door'}}]}};
  const context={packages:{[hash]:{pack:pack(body)}},endSave:saved({visitors:{[place('traveller')]:{region:regionId,x:3,y:5}}})};
  const unchecked=readCaseEvidence('S-03',{...job,caseEvents:[fall,evade]},chapter,context);
  assert.deepEqual(unchecked.trace.combat.map(event=>event.kind),['player_recovered','evaded_attack']);
  assert.equal(unchecked.payoff,null);
  const released=readCaseEvidence('S-03',{...job,caseEvents:[fall,evade,rescue]},chapter,context);
  assert.equal(released.payoff.kind,'door_and_person_state_changed');
  assert.equal(released.payoff.people[0].personId,place('traveller'));
  assert.equal(released.payoff.chapterResultEventId,chapter.id);
  const ignored=readCaseEvidence('S-03',{...job,caseEvents:[rescue]},chapter,{...context,endSave:{...context.endSave,branchId:'other'}});
  assert.equal(ignored.trace.unlocked.length,1);
  assert.equal(ignored.payoff,null);
  assert.equal(readCaseEvidence('S-03',{...job,caseEvents:[{...rescue,factsChanged:[]}]},chapter,context).payoff,null);
});

test('旧包须按确切存档选项重放门闩，后续人物变化仍需与原开门动作相连',()=>{
  const opened=choice('opened',9,'latch',{factsChanged:['decisions.'+regionId]});
  opened.payload.step=0;
  const freed=choice('freed',12,'help',{causeEventIds:[opened.id],factsChanged:['visitors.'+place('traveller')+'.region']});
  const chapter={id:'ending',state:'completed',causeEventIds:[freed.id]};
  const episode={moments:[node('latch','decision',{next:'help'}),node('help','decision',{visitor:{id:'traveller'}})],
    fixtureActions:[{node:'latch',option:0,kind:'open-latch'}],site:{people:[{id:'latch',fixture:{kind:'barred-door',initial:'closed'}}]}};
  const fields={decisions:{[regionId]:[0,0]},visitors:{[place('traveller')]:{region:regionId,x:3,y:5}}};
  const context={packages:{[hash]:{pack:pack(episode)}},endSave:saved(fields)};
  const current={...job,caseEvents:[opened,freed]};
  const result=readCaseEvidence('S-03',current,chapter,context);
  assert.equal(result.payoff.door.source,'saved_choice_replay');
  assert.equal(result.payoff.door.eventId,opened.id);
  assert.equal(result.payoff.eventId,freed.id);
  assert.equal(readCaseEvidence('S-03',current,chapter,{...context,endSave:saved({...fields,decisions:{[regionId]:[1,0]}})}).payoff,null);
  assert.equal(readCaseEvidence('S-03',{...current,caseEvents:[opened,{...freed,causeEventIds:[]}]},chapter,context).payoff,null);
});
