import {distance,same} from '../content/seed/regions.ts';

export async function respondToWarden(page,state,reader) {
  const boss=state.whitebriar.boss,player=state.player,foe={x:19,y:11};
  let goal;
  if(boss.targets.some(tile=>same(tile,player))) {
    goal=tile=>!boss.targets.some(danger=>same(tile,danger));
  } else if(boss.pose==='stunned' && !boss.struck) {
    if(distance(player,foe)===1) {await page.keyboard.press('Space');return;}
    goal=tile=>distance(tile,foe)===1;
  } else if(boss.pose==='idle' && distance(player,foe)>6) {
    goal=tile=>tile.x===18 && tile.y===12;
  }
  if(!goal) return;
  const world=await reader.world(state);
  const step=world.catalog.route(player.region,player,goal,[foe])?.[0];
  if(!step) return;
  const key=step.x<player.x?'ArrowLeft':step.x>player.x?'ArrowRight':step.y<player.y?'ArrowUp':'ArrowDown';
  await page.waitForTimeout(140);
  await page.keyboard.press(key);
}
