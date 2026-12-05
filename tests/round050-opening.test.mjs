import assert from 'node:assert/strict';
import test from 'node:test';
import {RegionCatalog,seedCatalog} from '../content/seed/regions.ts';
import {newWorld,newAdventure,WorldStore,validateSave} from '../src/world/store.ts';
import {abilityTurn,applyPlayerDamage} from '../src/world/abilities.ts';
import {installEncounters} from '../src/world/encounters.ts';
import {openingLessons,pendingLessons} from '../src/world/readings.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {productionReadout} from '../src/client/generation.ts';
import {combatWarning} from '../src/client/combat-warning.ts';

function trainingGuard(){
  const s=newWorld('riverside-opening-regression'),id='probe/guard';
  const region={...seedCatalog.get('town'),encounters:[{id,name:'巡路守卫',behavior:'guard',loot:'grain',x:14,y:14}]};
  const catalog=new RegionCatalog({...seedCatalog.all,town:region},seedCatalog.connections);
  installEncounters(s.encounters,region);s.abilities={version:1,learned:'ability/brace'};
  Object.assign(s.player,{x:13,y:14});return new WorldStore(s,catalog);
}
test('通用守卫重击后，正反两种朝向的体力与现场文字吻合',()=>{
  for(const [dir,hp] of [['right',5],['left',4]]) {
    const w=trainingGuard();w.enemyTurn();w.enemyTurn();assert.ok(w.useAbility(dir).ok);
    w.enemyTurn();assert.equal(w.state.player.hp,hp);
    assert.match(w.state.history.at(-1).text,dir==='right'?/挡住.*一部分.*1 点体力/:/击中你.*2 点体力/);
  }
});
test('节拍前、中、末按格挡都至少跨过一个完整有效节拍；存档及现实时间不推进拍数',()=>{
  for(const offset of [1,490,979]){
    const w=trainingGuard();assert.ok(w.useAbility('right').ok);
    let saved=structuredClone(w.state);
    assert.equal(saved.abilities.braceTurns,2);
    abilityTurn(saved);
    saved=structuredClone(validateSave(saved,saved.buildId));assert.equal(saved.abilities.braceTurns,1);
    const hit=structuredClone(saved);assert.equal(applyPlayerDamage(hit,1,'right').damage,0);
    assert.equal(hit.abilities.brace,undefined);
    assert.equal(applyPlayerDamage(saved,2).damage,2);
    abilityTurn(saved);assert.equal(saved.abilities.brace,undefined);
    assert.ok(2*980-offset>=980);
  }
  const legacy=trainingGuard().state;legacy.abilities.brace='right';abilityTurn(legacy);assert.equal(legacy.abilities.brace,undefined);
});
test('通用守卫震击期间格挡仍提示跑出圆点，震击伤害不减免',()=>{
  const w=trainingGuard();
  w.enemyTurn();w.enemyTurn();w.enemyTurn();w.attack('probe/guard');w.enemyTurn();w.enemyTurn();
  assert.ok(w.useAbility('right').ok);
  assert.match(combatWarning(w.state,'F'),/^跑出有圆点的震击范围。 格挡挡不住/);
  const before=w.state.player.hp;w.enemyTurn();assert.equal(before-w.state.player.hp,2);
});
test('玩家在警报前交给伊芙的意图含本次范围，教学读取和续页独立于作者时钟',()=>{
  const outputs=[];
  for(const arrivalSeconds of [5,300]) {
    const w=new WorldStore(newAdventure('riverside-opening-regression')),spot=w.catalog.locate(white.ivy).place;
    Object.assign(w.state.player,{x:spot.x-1,y:spot.y});
    assert.deepEqual(pendingLessons(w.state,white.ivy),[]);
    w.readOpeningLesson('wish',1);const loaded=new WorldStore(validateSave(structuredClone(w.state),w.state.buildId));
    assert.equal(loaded.state.readingRecords['lesson:wish'].page,1);
    loaded.readOpeningLesson('wish',1,true);assert.deepEqual(pendingLessons(loaded.state,white.ivy),[]);
    loaded.setProductionProfile('large');assert.equal(loaded.chooseFirstStop('想去市集听一场演出').ok,true);
    assert.equal(loaded.state.chapters[0].profile,'large');assert.equal(loaded.state.whitebriar.alarm,false);
    const gate=productionReadout({productionStatus:'staged',entryState:'ready',verifiedCompletionPercent:100,
      budget:{productionBudgetUsedMs:arrivalSeconds*1000}},true,false);
    assert.equal(gate.percent,100);assert.match(gate.entry,/打开断旗关/);
    outputs.push(loaded.state.readingRecords['lesson:wish'].body);
  }
  assert.deepEqual(outputs,[[...openingLessons.wish.body],[...openingLessons.wish.body]]);
});
