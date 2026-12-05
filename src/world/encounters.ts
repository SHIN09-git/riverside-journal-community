import {dirs,distance,HEIGHT,same,seedCatalog,WIDTH,type Point,type Region,type RegionCatalog} from '../../content/seed/regions';
import type {Encounter,EncounterBook,EncounterDesign} from '../contracts/encounter';
import type {World,WorldV1} from './store';

export function installEncounters(book:EncounterBook,region:Region) {
  for(const design of region.encounters ?? []) {
    if(book.members[design.id]) throw Error('这项遭遇的身份已经存在。');
    book.members[design.id]={...design,regionId:region.id,home:{x:design.x,y:design.y},hp:encounterHealth(design),aim:null,drop:null,dodges:0};
  }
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
    if(e.id.startsWith('seed/') && !e.drop) Object.assign(e,e.home,{hp:encounterHealth(e)});
  }
  s.encounters.grace=0;
  mirrorWoods(s);
}
export function encounterHealth(e:Pick<EncounterDesign,'behavior'>) {return e.behavior==='guard'?5:3;}
export function clearEncounterAttack(e:Encounter) {e.aim=null;delete e.guard;delete e.actionId;}
export function range(e:Encounter) {return e.behavior==='mark'?3:5;}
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
  if(!e.hp) return [];
  if(e.behavior==='mark') return e.aim?[e.aim]:[];
  if(e.behavior==='guard') return e.aim?e.guard?.tiles ?? []:[];
  return Object.values(dirs).map(d=>({x:e.x+d.x,y:e.y+d.y}));
}
export function closestFoe(s:World,id?:string) {
  const p=s.player,front=dirs[p.facing];
  const adjacent=localEncounters(s).filter(e=>e.hp && distance(p,e)===1);
  if(id) return adjacent.find(e=>e.id===id);
  return adjacent.find(e=>e.x===p.x+front.x && e.y===p.y+front.y) ?? adjacent[0];
}
export const encounterVulnerable=(foe:Encounter)=>foe.behavior!=='guard' || !!foe.guard?.recovery;
export function nearbyDrop(s:World,id?:string) {
  return localEncounters(s).find(e=>(!id || e.id===id) && e.drop && distance(s.player,e.drop)<=1);
}
export function enemyStep(e:Encounter,s:World,catalog:RegionCatalog):'hit'|'evade'|'move'|undefined {
  const player=s.player,d=distance(player,e);
  if(e.behavior==='guard') {
    const guard=e.guard;
    if(e.aim && guard) {
      if(--guard.ticks>0) return 'move';
      const hit=guard.tiles.some(tile=>same(tile,player));
      e.aim=null;guard.recovery=3;
      if(!hit) e.dodges++;
      return hit?'hit':'evade';
    }
    if(guard?.recovery) {guard.recovery--;return 'move';}
    if(d>range(e)) return;
    const kind=e.hp<encounterHealth(e)?'shock':'line';
    const tiles=kind==='shock'?landingTiles(player,e.regionId,catalog):straightTiles(e,player,5).filter(q=>catalog.walkable(e.regionId,q));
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
  const region=catalog.get(e.regionId);
  const blocked:Point[]=[player,...localEncounters(s).filter(other=>other.id!==e.id && other.hp),
    ...region.exits,...region.places];
  if(region.episodeSpawn) blocked.push(region.episodeSpawn);
  for(const edge of Object.values(catalog.connections)) for(const p of edge.ends)
    if(p.region===region.id) blocked.push(p.arrival,p.tile);
  const step=catalog.route(e.regionId,e,q=>distance(q,player)===1,blocked)?.[0];
  if(step && distance(step,e.home)<=6) {Object.assign(e,step);return 'move';}
}
// Land and residents can change while the player is elsewhere. Keep the same entity (and any unclaimed loot).
export function settleEncounterTiles(s:World,catalog:RegionCatalog,prior:RegionCatalog) {
  for(const e of Object.values(s.encounters.members)) {
    const r=catalog.get(e.regionId);
    if(prior.all[r.id]===r || (!e.hp && !e.drop)) continue;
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
  for(const [id,e] of Object.entries(s.encounters.members)) {
    const region=catalog.all[e.regionId];
    if(e.id!==id || !region?.encounters?.some(d=>d.id===id) || e.hp>encounterHealth(e) ||
        (e.hp>0 && (e.drop || !catalog.walkable(e.regionId,e))) || (e.aim && (e.behavior==='pursue' || !e.hp)) ||
        (e.guard && e.behavior!=='guard') || (e.behavior==='guard' && e.aim && (!e.guard?.ticks || !same(e.aim,e.guard.tiles[0] ?? {x:-1,y:-1}))) ||
        (e.hp && s.player.region===e.regionId && same(s.player,e)))
      throw Error('存档中的遭遇位置或状态无效。');
  }
}
