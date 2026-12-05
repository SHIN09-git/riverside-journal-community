import test from 'node:test';
import assert from 'node:assert/strict';
import {newAdventure,WorldStore} from '../src/world/store.ts';
import {authorWorld} from '../src/world/episodes.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {destinationSchema} from '../src/server/journey-agent.mjs';
import {knownEpisodeFacts} from '../src/server/episode-author.mjs';
import {applyDraftPatch,digest,draftDiagnostics,repairablePaths} from '../src/server/generation-recovery.mjs';

test('现场作者误用地点或整句作事实编号时，只能更正该项为已发生的事件',()=>{
  const game=new WorldStore(newAdventure('fact-repair')),world=authorWorld(game.state,game.catalog);
  const id='branch:1',other='branch:2',request={activity:{world,clues:[],causalEvents:[{eventId:id},{eventId:other}]}};
  const schema=destinationSchema(request),facts=knownEpisodeFacts(request);
  const editorial={question:'想不想听一首曲子？',decision:'站在炉边听曲。',consequence:'乐手收起了琴。',distinction:'可以听完离开。',sourceEventIds:[id]};
  const contract={purpose:'breather',intentEventRefs:[id],factsUsed:[id],localGoal:'听完一首歌',promises:[],settlements:[],
    ...(world.chapter && {chapterEnds:[]})};
  const draft={name:'炉边的琴声',english:'By the Hearth',arrival:'屋里有琴声。',basisIndex:0,possibility:'去听曲子。',editorial,
    episode:{anchor:white.mara,site:null,route:null,changes:[],playContract:contract,moments:[{id:'listen',on:'choice',at:white.mara,
      tile:null,reading:null,text:'琴声渐轻。',choices:[{label:'听完再走',outcome:'乐手收起了琴。',pay:null,gain:null,visitor:null,witness:null,
        land:null,open:false,next:null}]}]}};
  assert.ok(schema.safeParse(draft).success);
  for(const wrong of [white.ivy,'玩家说过想去听演出。']) {
    const raw=structuredClone(draft);raw.episode.playContract.factsUsed=[wrong,id];
    const errors=draftDiagnostics(schema,raw,world),[issue]=errors;
    assert.equal(issue.code,'invalid_fact_reference');
    const paths=repairablePaths(errors,raw),base={sha256:digest(JSON.stringify(raw))};
    const op={op:'replace',path:issue.pointer,oldValue:wrong,value:other};
    const apply=(operation,allowed=paths,proof=errors)=>applyDraftPatch(base,raw,{baseDraftHash:base.sha256,operations:[operation]},allowed,proof,facts);
    assert.ok(schema.safeParse(apply(op)).success);
    assert.throws(()=>apply({...op,value:'foreign:1'}));
    assert.throws(()=>apply({...op,op:'remove'}));
    const validPath=op.path.replace(/0$/,'1');
    assert.throws(()=>apply({...op,path:validPath,oldValue:id},[validPath],[{...issue,pointer:validPath}]));
    assert.deepEqual(raw.episode.playContract.factsUsed,[wrong,id]);
  }
});
