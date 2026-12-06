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
    await page.evaluate(state=>new Promise((resolve,reject)=>{
      const open=indexedDB.open('riverside-journal',2);
      open.onupgradeneeded=()=>{
        const db=open.result;
        if(!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds');
        if(!db.objectStoreNames.contains('author_outbox')) {
          const outbox=db.createObjectStore('author_outbox',{keyPath:['worldId','branchId','eventId']});
          outbox.createIndex('by_sequence',['worldId','branchId','eventSeq']);
        }
      };
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('worlds','readwrite'),worlds=tx.objectStore('worlds');
        const current=worlds.get('current');
        current.onsuccess=()=>{if(current.result===undefined) worlds.put(state,'current');};
        tx.oncomplete=()=>{db.close();resolve();};
        tx.onabort=()=>{db.close();reject(tx.error);};
      };
    }), state);
  } finally {
    await page.unroute(url);
  }
}
