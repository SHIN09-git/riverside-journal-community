import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {sampleEpisode} from '../content/authoring/sample-episode.mjs';
import {sampleMechanic} from '../content/authoring/sample-mechanic.mjs';
import {millEpisode} from '../content/authoring/sample-mill.mjs';
import {whiteDialogue} from '../src/client/white-dialogue.ts';
import {firstStops,white} from '../src/contracts/whitebriar.ts';
import {assertPlayerText,collectPlayerText,collectWorldPlayerText} from '../src/server/player-text.mjs';
import {authorWorld} from '../src/world/episodes.ts';
import {describeGoal,goals} from '../src/world/goals.ts';
import {newAdventure,newWorld,WorldStore} from '../src/world/store.ts';

function checkPlayerText(source,fields) {
  assert.ok(fields.length,source+' 没有提取到玩家可见文字');
  assert.doesNotThrow(()=>assertPlayerText(fields),source);
}

test('同一个地点编号可以做结构化目标，出现在选项文字里会标出字段',()=>{
  const choice={label:'问伊芙',next:'seed/town/elder'};
  const draft={episode:{moments:[{id:'ask',choices:[choice]}]}};
  assertPlayerText(collectPlayerText(draft));
  for(const text of ['问 seed/town/elder','去找伊�芙','承接前情并核验']) {
    choice.label=text;
    assert.throws(()=>assertPlayerText(collectPlayerText(draft)),/moments\[0\]\.choices\[0\]\.label/);
  }
});

test('检查开场地图、任务提示和村关对白中的禁用用语、内部 ID 和乱码',()=>{
  for(const start of [newAdventure,newWorld]) {
    const world=new WorldStore(start('player-language-test'));
    const views=goals(world.state,world.catalog).map(goal=>describeGoal(world.state,world.catalog,goal));
    for(const region of Object.values(world.catalog.all)) {
      const dialogues=region.places.flatMap(place=>{
        const talk=whiteDialogue(world.state,place.id);
        if(!talk) return [];
        const labels=talk.replies.map(html=>html.match(/>([^<]*)<\/button>$/)?.[1] ?? '');
        return [{id:place.id,lines:[...talk.lines,...talk.notes,...labels]}];
      });
      const current=region.id===world.state.player.region;
      checkPlayerText(region.name,collectWorldPlayerText({region,dialogues,goals:current?views:[],readings:[]}));
    }
  }
});

test('检查渡口、首站、磨坊和双闸样稿中的禁用用语、内部 ID 和乱码',async()=>{
  const ferry=JSON.parse(await readFile(new URL('../content/authoring/ferry-sample.json',import.meta.url),'utf8'));
  checkPlayerText('渡口样稿',collectPlayerText(ferry));

  const world=new WorldStore(newAdventure('player-language-test'));
  const activity={world:authorWorld(world.state,world.catalog),clues:[{kind:'quest',text:'当面告诉伊芙想去哪里。'}]};
  for(const detail of [...firstStops,'去粮仓查清谁动了粮袋。']) {
    const draft=sampleEpisode({activity,story:{origin:white.village,choice:'custom',detail}});
    checkPlayerText(detail,collectPlayerText(draft));
  }

  for(const repair of [false,true]) {
    const episode=millEpisode({repair,divertWater:repair});
    checkPlayerText('磨坊样稿',collectPlayerText({episode}));
  }
  const mechanic=sampleMechanic({activity:{world:activity.world,clues:[{kind:'quest',text:'试试双闸怎么放水。'}]}});
  checkPlayerText('双闸样稿',collectPlayerText(mechanic));
});
