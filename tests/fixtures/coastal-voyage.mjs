import assert from 'node:assert/strict';
import {white} from '../../src/contracts/whitebriar.ts';
import {episodeState} from '../../src/contracts/episode.ts';
import {distance} from '../../content/seed/regions.ts';
import {face} from '../../src/world/store.ts';
import {chapterInvitation} from '../../src/world/chapters.ts';
import {previewTrial} from '../../src/contracts/field-trial.ts';
import {routeTo} from '../../src/world/navigation.ts';
import {topicsAt} from '../../src/world/topics.ts';
import {simulation,eventually} from './continuous-game.mjs';
import {coastGoals} from '../../src/contracts/coast.ts';

export async function voyage(server,seed,catalog) {
  const sim=await simulation(server,seed,catalog);
  const {world,act,pulse}=sim;
  if(!seed){
    const s=world.state;
    s.player.region=white.pass;s.facts.visited.push(white.pass);
    const spot=world.catalog.locate(white.gate).place;
    Object.assign(s.player,world.catalog.route(white.pass,spot,p=>distance(p,spot)===1).at(-1));
  }
  const current=()=>world.catalog.get(world.state.player.region);
  const here=()=>current().episode&&episodeState(current().episode,world.state.decisions?.[current().id]).node;
  async function walk(goal) {
    const p=world.state.player;
    const route=world.catalog.route(p.region,p,goal);
    assert.ok(route,'无路可走 '+p.region+' / '+here()?.id);
    for(const q of route)assert.ok(await world.perform(w=>w.step(face(w.state.player,q))));
  }
  async function released(stage) {
    const item=await eventually(()=>{const status=sim.status();return world.state.upcomingPlan && !['cancelled','withdrawn','activated'].includes(world.state.upcomingPlan.status)?
      status.upcomingPlan?.generation??(status.latest?.id===status.upcomingPlan?.jobId?status.latest:undefined):status.latest;},j=>j && !(stage==='published'&&world.state.activePackages.some(r=>r.contentHash===j.hash)) && [stage,'failed','stale','budget_exhausted','interrupted','cancelled'].includes(j.stage),stage,6000);
    if(item.stage!==stage){
      const job=await sim.durable(item.id);
      assert.fail(JSON.stringify([job.stage,job.error,job.attempts?.map(a=>a.error)]));
    }
    return item;
  }
  async function activate(){
    const item=await released('published');
    const pack=await sim.content(item.hash);
    const {phase,message}=await world.activate(pack,async()=>{});
    assert.equal(phase,'active',message);await pulse();
    return world.state.activePackages.find(r=>r.contentHash===item.hash).regionId;
  }
  async function enter(id){
    const {path,reason}=routeTo(world.state,world.catalog,id);
    assert.ok(path.length,reason);
    const spot=world.catalog.locate(world.catalog.get(id).episode.anchor);
    assert.ok(spot);
    await walk(q=>distance(q,spot.place)===1);
    await act(w=>w.takePassage(id));await pulse();
    assert.equal(world.state.player.region,id);
  }
  async function choose(id,index=0) {
    const r=current(),node=here();
    assert.equal(node?.id,id,r.name+' / '+node?.text);
    if(node.on==='reach') {
      await walk(q=>q.y===10 && q.x===5);
      assert.notEqual(here()?.id,node.id);
    }else{
      const person=world.catalog.locate(r.id.slice(0,r.id.lastIndexOf('/')+1)+node.at).place;
      await walk(q=>distance(person,q)===1);
      if(node.reading) {
        const topic=topicsAt(world.state,world.catalog,person).find(t=>t.episode?.region.id===r.id && t.node?.id===id);
        assert.ok(topic);await world.perform(w=>w.hearTopic(person.id,topic.topicId));
      }
      let proof;
      if(node.trial){
        proof=[];
        for(let n=0;n<40;n++){
          const board=previewTrial(node.trial,r.seed,proof);
          if(board.done)break;
          proof.push(board.hint);
        }
      }
      const result=await world.perform(w=>w.decide(r.id,id,index,undefined,proof));
      assert.ok(result.ok,id+' '+(result.message??result.text));
    }
  }
  async function play(picks={},until) {
    for(let i=0;here()&&here().id!==until;i++){
      assert.ok(i<18);
      const id=here().id;
      await choose(id,picks[id]);
    }
    await pulse();
  }
  async function answer(follow=true) {
    const {link,trip}=chapterInvitation(world.state,world.catalog);
    if(follow)assert.ok(trip);
    await act(w=>w.noteInvitation(link.triggerEventId,'seen'));
    await act(w=>w.acceptInvitation(link.triggerEventId,undefined,follow));
    await pulse();
    return link;
  }
  async function initial(){
    await act(w=>w.chooseFirstStop(coastGoals.oven));await pulse();
    await enter(await activate());
  }
  return {...sim,initial,walk,enter,choose,play,here,answer,activate,released,current};
}
