import {dirs,distance,HEIGHT,same,seedCatalog,WIDTH,type Point,type Region,type RegionCatalog} from '../../content/seed/regions';
import {encounterRange,type Encounter,type EncounterBook,type EncounterDesign} from '../contracts/encounter';
import {episodeState} from '../contracts/episode';
import type {World,WorldV1} from './store';

export function installEncounters(book:EncounterBook,region:Region) {
  for(const design of region.encounters ?? []) {
    if(book.members[design.id]) throw Error('这项遭遇的身份已经存在。');
    book.members[design.id]={...design,regionId:region.id,home:{x:design.x,y:design.y},hp:encounterHealth(design),aim:null,drop:null,dodges:0};
  }
  syncObservation(book,region);
}

// In a single-animal observation episode, no interaction may kill the only
// subject before the task starts. Mixed dodge/defeat episodes keep combat.
export function syncObservation(book:EncounterBook,region:Region,world?:World,catalog?:RegionCatalog) {
  const {episode,encounters}=region;
  if(!episode?.site || !encounters?.length || !episode.moments.some(n=>n.on==='evade' && n.at==='site'))return;
  const {node,steps}=episodeState(episode,world?.decisions?.[region.id]);
  const candidates=encounters.filter(e=>e.behavior!=='pursue').map(e=>book.members[e.id]).filter(Boolean);
  // A player may have already driven away the last animal before being asked
  // to dodge. Its footprint can replay one harmless mark, never health or loot.
  const trace=node?.at==='site' && node.on==='evade' && !candidates.some(e=>e.hp) ? candidates[0] : undefined;
  for(const foe of candidates) {
    if(foe===trace)foe.observation='trace';
    else if(foe.observation==='trace'){delete foe.observation;clearEncounterAttack(foe);}
  }
  if(encounters.length!==1 || episode.moments.some(n=>n.on==='victory' && n.at==='site'))return;
  const animal=book.members[encounters[0].id];
  if(!animal?.hp) return;
  const role=node?.at==='site' && node.on==='evade'?'evade':
    steps.some(s=>s.node.at==='site' && s.node.on==='evade')?'friendly':'waiting';
  animal.observation=role;
  if(role==='evade') return;
  clearEncounterAttack(animal);
  if(role!=='friendly' || !world || !catalog) return;
  const guest=steps.at(-1)?.choice.visitor;
  if(!guest) return;
  const other=region.places.find(p=>p.visitor && p.id.endsWith('/'+guest.id));
  if(!other || distance(animal,other)===1) return;
  // Show the reunion in the world. Never put the two on top of one another.
  const available=(p:Point)=>catalog.walkable(region.id,p) && !region.places.some(o=>same(p,o)) &&
    !region.exits.some(o=>same(p,o)) && (world.player.region!==region.id || !same(world.player,p)) &&
    (!region.episodeSpawn || catalog.route(region.id,region.episodeSpawn,q=>same(q,p)));
  const spaces=[{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1},{x:-1,y:-1},{x:1,y:-1},{x:-1,y:1},{x:1,y:1}];
  const spot=spaces.map(d=>({x:d.x+other.x,y:d.y+other.y})).find(available);
  if(spot) Object.assign(animal,spot);
}
export function activeEncounter(e:Encounter) {
  return e.observation==='trace' || e.hp>0 && (!e.observation || e.observation==='evade');
}
export function observeAnimal(e:Encounter) {
  if(e.observation==='trace') return '足迹里还有一道余影。等脚下出现蓝色的叉，再走开一步。';
  if(e.observation==='waiting') return e.name+'正听着远处的声音。先问问附近的人。';
  if(e.observation==='evade') return '先收剑。看清标记，给它让一条路。';
  if(e.behavior==='fox')return e.name+'绕着你的靴子转了一圈。它抬起爪，你的脚背就亮起一朵小小的火。';
  return e.behavior==='charge'?e.name+'把额头贴在你的掌心，温热的鼻息吹动了衣袖。':
    e.behavior==='moth'?e.name+'在你手背停了一会儿，留下一点发亮的鳞粉。':e.name+'安静地挨了过来。';
}
export function seedEncounters(legacy?:WorldV1['entities']):EncounterBook {
  const book:EncounterBook={members:{},grace:0};
  installEncounters(book,seedCatalog.get('woods'));
  if (legacy) Object.assign(book.members['seed/woods/moss'],legacy.enemy,{drop:legacy.drop});
  else installEncounters(book,seedCatalog.get('road'));
  return book;
}
export function localEncounters(s:World,region=s.player.region) {
  return Object.values(s.encounters.members).filter(e=>e.regionId===region);
}
// The old fields are a read-only projection for existing save readers.
export function mirrorWoods(s:World) {
  if(!s.encounters.members['seed/woods/moss']) return;
  const {x,y,hp,drop}=s.encounters.members['seed/woods/moss'];
  s.entities.enemy={x,y,hp};s.entities.drop=drop && {...drop};
}
export function restEncounters(s:World) {
  if(!s.whitebriar && !s.encounters.members['seed/road/reed-crab']) installEncounters(s.encounters,seedCatalog.get('road'));
  for(const e of Object.values(s.encounters.members)) {
    clearEncounterAttack(e);
    if(e.id.startsWith('seed/') && !e.id.startsWith('seed/vale/') && !e.drop) Object.assign(e,e.home,{hp:encounterHealth(e)});
  }
  s.encounters.grace=0;
  mirrorWoods(s);
}
export function encounterHealth(e:Pick<EncounterDesign,'behavior'>) {return e.behavior==='guard'?5:e.behavior==='charge'?4:3;}
export function clearEncounterAttack(e:Encounter) {e.aim=null;delete e.guard;delete e.actionId;}
export function range(e:Encounter) {return e.observation==='trace'?4:encounterRange(e.behavior);}
export function straightTiles(from:Point,aim:Point,length:number):Point[] {
  const dx=aim.x-from.x,dy=aim.y-from.y,horizontal=Math.abs(dx)>=Math.abs(dy);
  const sx=horizontal?(Math.sign(dx)||-1):0,sy=horizontal?0:(Math.sign(dy)||1);
  return Array.from({length},(_,i)=>({x:from.x+sx*(i+1),y:from.y+sy*(i+1)}));
}
export function landingTiles(target:Point,region:string,catalog:RegionCatalog):Point[] {
  const center={x:target.x,y:target.y};
  return [center,...Object.values(dirs).map(d=>({x:center.x+d.x,y:center.y+d.y})).filter(p=>catalog.walkable(region,p))];
}
export function dangerTiles(e:Encounter):Point[] {
  if(e.observation==='trace')return e.aim?[e.aim]:[];
  if(!e.hp) return [];
  if(e.behavior==='mark') return e.aim?[e.aim]:[];
  if(e.behavior!=='pursue') return e.aim?e.guard?.tiles ?? []:[];
  return Object.values(dirs).map(d=>({x:e.x+d.x,y:e.y+d.y}));
}
export function closestFoe(s:World,id?:string) {
  const p=s.player,front=dirs[p.facing];
  const adjacent=localEncounters(s).filter(e=>e.hp && distance(p,e)===1);
  if(id) return adjacent.find(e=>e.id===id);
  return adjacent.find(e=>e.x===p.x+front.x && e.y===p.y+front.y) ?? adjacent[0];
}
export const encounterVulnerable=(foe:Encounter)=>!['guard','charge','fox'].includes(foe.behavior) || !!foe.guard?.recovery;
export function nearbyDrop(s:World,id?:string) {
  return localEncounters(s).find(e=>(!id || e.id===id) && e.drop && distance(s.player,e.drop)<=1);
}
function blockedTiles(e:Encounter,s:World,catalog:RegionCatalog) {
  const region=catalog.get(e.regionId);
  const blocked:Point[]=[...localEncounters(s,e.regionId).filter(other=>other.id!==e.id && (other.hp || other.drop)),
    ...region.exits,...region.places];
  if(region.episodeSpawn) blocked.push(region.episodeSpawn);
  for(const edge of Object.values(catalog.connections)) for(const p of edge.ends)
    if(p.region===region.id) blocked.push(p.arrival,p.tile);
  return blocked;
}
function clearRay(e:Encounter,aim:Point,catalog:RegionCatalog,blocks:Point[],length:number) {
  const tiles:Point[]=[];
  for(const p of straightTiles(e,aim,length)) {
    if(!catalog.walkable(e.regionId,p) || blocks.some(q=>same(p,q))) break;
    tiles.push(p);
  }
  return tiles;
}
export function enemyStep(e:Encounter,s:World,catalog:RegionCatalog):'hit'|'evade'|'move'|undefined {
  if(!activeEncounter(e)) return;
  const player=s.player,d=distance(player,e);
  if(e.observation==='trace') {
    if(e.aim) {
      const left=!same(player,e.aim);
      e.aim=null;
      if(left) {e.dodges++;return 'evade';}
    } else if(d<=range(e))e.aim={x:player.x,y:player.y};
    return 'move';
  }
  // The fox takes two readings of the traveller's position. Waiting for the
  // second one stacks both prints, so a single step always suffices in a lane.
  if(e.behavior==='fox') {
    const g=e.guard;
    if(g && e.aim) {
      if(--g.ticks>0) {
        if(!same(e.aim,player))g.tiles.push({x:player.x,y:player.y});
        return 'move';
      }
      const hit=g.tiles.some(t=>same(t,player));
      e.aim=null;g.recovery=3;
      if(hit)return 'hit';
      // Bound back onto a reachable print, never onto a gate, actor or drop.
      const blocks=[player,...blockedTiles(e,s,catalog)];
      for(const spot of [...g.tiles].reverse()) {
        if(distance(spot,e.home)>6 || blocks.some(b=>same(b,spot)))continue;
        const path=catalog.route(e.regionId,e,p=>same(p,spot),blocks);
        if(path?.length && path.length<=6){Object.assign(e,spot);break;}
      }
      e.dodges++;return 'evade';
    }
    if(g?.recovery){g.recovery--;return 'move';}
    if(d>range(e))return;
    e.aim={x:player.x,y:player.y};
    e.guard={kind:'prints',ticks:2,recovery:0,tiles:[{...e.aim}]};
    return 'move';
  }
  if(e.behavior==='guard' || e.behavior==='charge' || e.behavior==='moth') {
    const guard=e.guard;
    if(e.aim && guard) {
      if(--guard.ticks>0) return 'move';
      let hit=guard.tiles.some(tile=>same(tile,player));
      if(guard.kind==='rush') {
        const blocks=blockedTiles(e,s,catalog);
        hit=false;
        for(const tile of guard.tiles) {
          if(!catalog.walkable(e.regionId,tile) || blocks.some(o=>same(o,tile))) break;
          if(same(tile,player)) {hit=true;break;}
          Object.assign(e,tile);
        }
      }
      e.aim=null;guard.recovery=guard.kind==='ring'?1:guard.kind==='bloom'?2:3;
      if(guard.kind==='ring' && !hit && guard.center && same(guard.center,player)) guard.heldCenter=true;
      if(!hit) e.dodges++;
      return hit?'hit':'evade';
    }
    // The second beat stays on the old centre even if the traveller has stepped away.
    if(guard?.kind==='ring' && guard.center && catalog.walkable(e.regionId,guard.center)) {
      e.aim={...guard.center};e.guard={kind:'bloom',tiles:[{...guard.center}],ticks:1,recovery:0};
      if(guard.heldCenter) e.guard.heldCenter=true;
      return 'move';
    }
    if(guard?.recovery) {guard.recovery--;return 'move';}
    if(d>range(e)) return;
    if(e.behavior==='moth') {
      const center={x:player.x,y:player.y},tiles:Point[]=[];
      for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
        const p={x:center.x+dx,y:center.y+dy};
        if((dx||dy) && !same(e,p) && catalog.walkable(e.regionId,p)) tiles.push(p);
      }
      if(!tiles.length) return;
      e.aim=center;e.guard={kind:'ring',center,tiles,ticks:2,recovery:0};
      return 'move';
    }
    if(e.behavior==='charge') {
      const blocks=blockedTiles(e,s,catalog);
      const tiles=clearRay(e,player,catalog,blocks,Math.min(5,d+1));
      if(!tiles.some(t=>same(t,player))) {
        const move=catalog.route(e.regionId,e,t=>distance(t,player)===1,[player,...blocks])?.[0];
        if(move && distance(move,e.home)<=6) {Object.assign(e,move);return 'move';}
        return;
      }
      e.aim={...tiles[0]};e.guard={kind:'rush',tiles,ticks:2,recovery:0};
      return 'move';
    }
    const kind=e.hp<encounterHealth(e)?'shock':'line';
    const tiles=kind==='shock'?landingTiles(player,e.regionId,catalog):clearRay(e,player,catalog,[],5);
    if(!tiles.length) return;
    e.aim={...tiles[0]};e.guard={kind,tiles,ticks:2,recovery:0};
    return 'move';
  }
  if(e.behavior==='mark') {
    if(e.aim) {
      const onMark=same(e.aim,player);
      e.aim=null;
      if(!onMark) e.dodges++;
      return onMark?'hit':'evade';
    }
    if(d<=range(e)) {e.aim={x:player.x,y:player.y};return 'move';}
    return;
  }
  if(d===1) return 'hit';
  if(d>range(e)) return;
  const blocked=[player,...blockedTiles(e,s,catalog)];
  const step=catalog.route(e.regionId,e,q=>distance(q,player)===1,blocked)?.[0];
  if(step && distance(step,e.home)<=6) {Object.assign(e,step);return 'move';}
}
// Land and residents can change while the player is elsewhere. Keep the same entity (and any unclaimed loot).
export function settleEncounterTiles(s:World,catalog:RegionCatalog,prior:RegionCatalog) {
  for(const e of Object.values(s.encounters.members)) {
    const r=catalog.get(e.regionId);
    if(prior.all[r.id]===r || (!e.hp && !e.drop && e.observation!=='trace')) continue;
    const from=e.drop ?? e;
    const open=(p:Point)=>catalog.walkable(r.id,p) && !r.places.some(o=>same(o,p)) && !r.exits.some(o=>same(o,p)) &&
      !(e.hp && s.player.region===r.id && same(s.player,p)) &&
      !localEncounters(s,r.id).some(other=>other!==e && other.hp && same(other,p));
    if(open(from)) continue;
    const w=r.grid?.width ?? WIDTH,h=r.grid?.height ?? HEIGHT;
    const spots=Array.from({length:w*h},(_,i)=>({x:i%w,y:Math.floor(i/w)})).sort((a,b)=>distance(a,from)-distance(b,from));
    const pos=spots.find(q=>open(q) && catalog.route(r.id,q,p=>r.exits.some(exit=>same(exit,p))));
    if(!pos) throw Error('水边没有安置'+e.name+'或其掉落物的干地。');
    if(e.drop) e.drop=pos;
    Object.assign(e,pos);clearEncounterAttack(e);
  }
  mirrorWoods(s);
}
export function checkEncounters(s:World,catalog:RegionCatalog) {
  for(const region of Object.values(catalog.all)) for(const design of region.encounters ?? []) {
    const e=s.encounters.members[design.id];
    // A pre-encounter save gains the optional road encounter after its next night in town.
    if(!e && design.id==='seed/road/reed-crab') continue;
    if(!e || e.regionId!==region.id || e.name!==design.name || e.behavior!==design.behavior || e.loot!==design.loot ||
       !same(e.home,design)) throw Error('存档中的遭遇与原地图不符。');
  }
  const roles=new Map(Object.values(s.encounters.members).map(e=>[e.id,e.observation]));
  for(const e of Object.values(s.encounters.members))delete e.observation;
  for(const region of Object.values(catalog.all))syncObservation(s.encounters,region,s,catalog);
  for(const [id,e] of Object.entries(s.encounters.members)) {
    const region=catalog.all[e.regionId];
    if(roles.get(id) && roles.get(id)!==e.observation) throw Error('存档中的观察记录与这段经历不符。');
    if(e.id!==id || !region?.encounters?.some(d=>d.id===id) || e.hp>encounterHealth(e) ||
        (e.hp>0 && (e.drop || !catalog.walkable(e.regionId,e))) || (e.aim && (e.behavior==='pursue' || !e.hp && e.observation!=='trace')) ||
        !validTelegraph(e) ||
        (e.hp && e.observation!=='friendly' && s.player.region===e.regionId && same(s.player,e)))
      throw Error('存档中的遭遇位置或状态无效。');
  }
}
// A trace left by a defeated creature only has one beat.
export function completedEvasion(e:Encounter) {
  return e.behavior!=='moth' || e.observation==='trace' ||
    (e.guard?.kind==='bloom' && !e.guard.ticks && e.guard.heldCenter===true);
}

function validTelegraph(e:Encounter) {
  const g=e.guard;
  if(e.observation==='trace')return !e.hp && !g;
  if(!g) return !e.aim || e.behavior==='mark';
  const behavior=g.kind==='prints'?'fox':g.kind==='rush'?'charge':g.kind==='ring'||g.kind==='bloom'?'moth':'guard';
  if(behavior!==e.behavior || !e.hp || !!g.ticks!==!!e.aim || (e.aim && g.recovery)) return false;
  if(g.heldCenter && (!e.dodges || !(g.kind==='bloom' || (g.kind==='ring' && !g.ticks && g.recovery===1)))) return false;
  if(g.kind==='ring') {
    const c=g.center;
    return !!c && (!e.aim || same(c,e.aim)) && g.tiles.every(p=>Math.max(Math.abs(p.x-c.x),Math.abs(p.y-c.y))===1);
  }
  if(g.center || (e.aim && !same(e.aim,g.tiles[0]))) return false;
  if(g.kind==='prints')return g.tiles.length===1 ||
    g.ticks!==2 && g.tiles.length===2 && !same(g.tiles[0],g.tiles[1]);
  if(g.kind==='rush' && e.aim) {
    const path=straightTiles(e,e.aim,g.tiles.length);
    return path.length<=5 && g.tiles.every((p,i)=>same(p,path[i]));
  }
  return g.kind!=='bloom' || g.tiles.length===1;
}
