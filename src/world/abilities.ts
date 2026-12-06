import {distance,type Direction,type Point} from '../../content/seed/regions';
import type {AbilityId} from '../contracts/abilities';
import {villageClear,white,type WhiteOpening} from '../contracts/whitebriar';
import type {World} from './store';

export const rowanVillage:Point={x:21,y:11};
export const rowanWall:Point={x:16,y:8};
export const rowanTraining:Point={x:22,y:10};
export function rowanLocation(w:WhiteOpening) {
  if(w.victory) return {region:white.pass,tile:rowanTraining};
  if(w.medicine==='given' && !w.rowanAwaitingDeparture) return {region:white.pass,tile:rowanWall};
  return {region:white.village,tile:rowanVillage};
}
export function rowanCanTeach(s:World) {
  const w=s.whitebriar;
  return !!w && !s.abilities?.learned && (!!w.victory || villageClear(w) && rowanLocation(w).region===white.village);
}
export function abilityPracticeAt(s:World):Point|undefined {
  if(!s.whitebriar || !rowanCanTeach(s)) return;
  const {region,tile}=rowanLocation(s.whitebriar);
  if(s.player.region===region && distance(s.player,tile)<=4) return tile;
}
export function availableAbility(s:World):AbilityId|undefined {
  return s.abilities?.learned ?? (abilityPracticeAt(s)?s.abilities?.trial:undefined);
}
export function abilityTurn(s:World) {
  const a=s.abilities;
  if(!a || !a.cooldown && !a.brace && !a.practice) return false;
  if(a.cooldown) a.cooldown--;
  if(a.brace && a.braceTurns===2) a.braceTurns=1;
  else clearBrace(s);
  return true;
}
export function clearBrace(s:World) {
  if(!s.abilities) return;
  delete s.abilities.brace;
  delete s.abilities.braceTurns;
  delete s.abilities.practice;
}
export function damageText(attack:string,damage:number,guarded:boolean) {
  if(guarded) return damage?'你挡住了'+attack+'的一部分力道，仍失去 '+damage+' 点体力。':'你挡住了'+attack+'。';
  return attack+'击中你，失去 '+damage+' 点体力。';
}
export function applyPlayerDamage(s:World,amount:number,source?:Direction) {
  const before=s.player.hp;
  const guarded=!!source && s.abilities?.brace===source;
  if(guarded) clearBrace(s);
  s.player.hp=Math.max(0,before-Math.max(0,amount-Number(guarded)));
  const damage=before-s.player.hp;
  return {before,damage,rescued:s.player.hp===0,guarded};
}
