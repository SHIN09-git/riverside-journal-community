import {seedProfileWorld} from './game-input.mjs';
import {register} from 'tsx/esm/api';

let worldModule;
export async function seedRiverside(page,origin,buildId,{originalLayout=false,openedPass=false,oldOpeningAlarm=false,openingGoal}={}) {
  if(!worldModule) {
    register();
    worldModule=import('../src/world/store.ts');
  }
  const {newWorld,newAdventure}=await worldModule;
  const state=openedPass || oldOpeningAlarm?newAdventure(buildId):newWorld(buildId);
  if(oldOpeningAlarm) {
    state.whitebriar.alarm=true;
    delete state.whitebriar.interview;
    delete state.whitebriar.boss.rulesVersion;
    state.whitebriar.boss.hp=8;
    Object.assign(state.player,{x:7,y:12});
  }
  if(openedPass) {
    Object.assign(state.whitebriar,{alarm:true,sword:true,victory:state.branchId+':1'});
    for(const soldier of state.whitebriar.soldiers) soldier.hp=0;
    Object.assign(state.whitebriar.boss,{hp:0,pose:'kneel'});
    Object.assign(state.player,{region:'banner-pass',x:23,y:12});
    state.facts.visited.push('banner-pass');
    if(openingGoal) {
      state.eventSeq=2;
      const eventId=state.branchId+':2';
      state.whitebriar.destination={words:openingGoal,eventId};
      state.chapters=[{kind:'opening',anchorId:'seed/white/gate',sourceRegion:'banner-pass',goal:openingGoal,
        rootEventId:eventId,intentEventId:eventId}];
    }
  }
  if(originalLayout) delete state.waterDay;
  const url=origin+'/__test-riverside-profile';
  await page.route(url,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>河谷测试存档</title>'}));
  try {
    await page.goto(url);
    await seedProfileWorld(page,state,{preserve:true});
  } finally {
    await page.unroute(url);
  }
}
