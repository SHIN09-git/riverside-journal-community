import {distance,type Direction,type Point} from '../../content/seed/regions';
import type {AbilityId} from '../contracts/abilities';
import {white} from '../contracts/whitebriar';
import type {World} from './store';

export const rowanWall:Point={x:16,y:8};
export const rowanTraining:Point={x:22,y:10};
export const canPracticeAbility=(s:World)=>!!s.whitebriar?.victory && s.player.region===white.pass && distance(s.player,rowanTraining)<=4;
export function availableAbility(s:World):AbilityId|undefined {
  return s.abilities?.learned ?? (canPracticeAbility(s)?s.abilities?.trial:undefined);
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
