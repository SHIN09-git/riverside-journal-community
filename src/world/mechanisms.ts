import {distance,same,type Region,type RegionCatalog} from '../../content/seed/regions';
import {canonical,type PreparedMap} from '../contracts/content';
import {checkState,projectResult,type AuthorizedView,type InstalledMechanic,type MechanicAction,type MechanicBinding,
  type MechanicInput,type MechanicResult} from '../contracts/interaction';
import type {World} from './store';

export class MechanicConflict extends Error {}
export type Evaluation=(input:MechanicInput)=>Promise<unknown>;
export type CalculatedTurn={actionId:string;action:MechanicAction;region:string;worldId:string;branchId:string;hash:string;revision:number;
  tick:number;view:AuthorizedView;steps:{input:MechanicInput;result:MechanicResult}[]};
const connection=(r:Region,key:string)=>r.id+(key==='own-a'?'/road-a':'/road-b');
export function installMechanic(pack:PreparedMap,tick:number):InstalledMechanic {
  const r=pack.descriptor.manifest.mechanic!;
  const codeHash=pack.descriptor.payloadFiles.find(f=>f.path===pack.descriptor.compiledRuleEntry)!.sha256;
  return {contentHash:pack.descriptor.contentHash,codeHash,revision:0,lastAppliedGameTick:tick,stateSchemaVersion:1,
    state:{...r.initialState},land:{},roads:{},facts:Object.fromEntries(r.facts.map(k=>[k,false])),chest:{grain:0,herb:0},receipts:{}};
}
function localView(s:World,catalog:RegionCatalog,r:Region,m:InstalledMechanic):AuthorizedView {
  const rule=r.mechanic!,land:AuthorizedView['land']={},roads:AuthorizedView['roads']={};
  for(const g of rule.land) {
    const surface=r.grid!.terrain[g.y][g.x];
    for(let y=g.y;y<g.y+g.h;y++) for(let x=g.x;x<g.x+g.w;x++) if(r.grid!.terrain[y][x]!==surface)
      throw new MechanicConflict('渠底已被其他行动改变，请重新查看现场。');
    land[g.id]=surface as AuthorizedView['land'][string];
  }
  for(const k of rule.roads) {
    const edge=catalog.connections[connection(r,k)];
    if(!edge || edge.mode!=='walk' || edge.sourceHash!==m.contentHash) throw new MechanicConflict('原来约定的路口已不在现场。');
    roads[k]=edge.open;
  }
  const player={grain:0,herb:0},chest={grain:0,herb:0};
  for(const item of rule.items) {player[item]=s.player.bag[item];chest[item]=m.chest[item];}
  return {land,roads,player,chest,facts:{...m.facts}};
}
function validateAction(s:World,r:Region,action:MechanicAction) {
  const rule=r.mechanic!,device=r.places.find(p=>p.id===rule.objectId);
  if(!device || s.player.region!==r.id) throw new MechanicConflict('先回到机关所在的地区。');
  if(action.kind==='interact') {
    const control=rule.controls.find(f=>f.key===action.targetId);
    if(distance(s.player,device)!==1 || !control || !Number.isSafeInteger(action.value) || action.value<control.min || action.value>control.max)
      throw new MechanicConflict('走到机关旁，选择牌上标明的档位。');
  } else if(action.targetId!==rule.objectId) throw new MechanicConflict('需要在这个机关处看水势。');
}
export async function calculateTurn(s:World,catalog:RegionCatalog,region:string,action:MechanicAction,actionId:string,
  mode:MechanicInput['mode'],evaluate:Evaluation):Promise<CalculatedTurn> {
  const r=catalog.get(region), rule=r.mechanic, m=rule && s.mechanisms?.[rule.moduleId];
  if(!rule || !m || m.suspended) throw new MechanicConflict(m?.suspended ?? '机关尚未接入。');
  validateAction(s,r,action);
  const tick=s.gameTick ?? 0,delta=tick-m.lastAppliedGameTick;
  if(delta<0) throw new MechanicConflict('机关存档时间超过了当前游戏时间。');
  const view=localView(s,catalog,r,m), steps:CalculatedTurn['steps']=[];
  let projected=view, state=m.state;
  async function compute(command:MechanicAction,elapsed:number) {
    const input:MechanicInput={actionId,moduleId:mRule.moduleId,moduleRevision:m!.revision,mode,action:command,gameTick:tick,
      deltaTicks:elapsed,seed:r.seed,state,view:projected};
    const {result,view:after}=projectResult(mRule,input,await evaluate(input));
    steps.push({input,result});projected=after;state=result.nextState;
  }
  const mRule=rule;
  if(delta || action.kind==='advance') await compute({kind:'advance',targetId:rule.objectId},delta);
  if(action.kind==='interact') await compute(action,0);
  return {actionId,action,region,hash:m.contentHash,revision:m.revision,worldId:s.worldId,branchId:s.branchId,tick,view,steps};
}
export function checkTurn(s:World,catalog:RegionCatalog,t:CalculatedTurn) {
  const r=catalog.get(t.region),rule=r.mechanic,m=rule && s.mechanisms?.[rule.moduleId];
  if(!m || !rule || m.suspended || s.worldId!==t.worldId || s.branchId!==t.branchId || t.hash!==m.contentHash || t.revision!==m.revision ||
    t.tick!==(s.gameTick ?? 0) || canonical(localView(s,catalog,r,m))!==canonical(t.view)) throw new MechanicConflict('水势或物资已经改变，请重新查看。');
  validateAction(s,r,t.action);
  return {r,rule,m};
}
function exitSafe(catalog:RegionCatalog,rid:string,p:{x:number;y:number}) {
  const r=catalog.get(rid);
  return catalog.walkable(rid,p) && !!catalog.route(rid,p,q=>r.exits.some(e=>same(q,e)));
}
function landChange(catalog:RegionCatalog,r:Region,rule:MechanicBinding,key:string,tile:AuthorizedView['land'][string]) {
  const g=rule.land.find(g=>g.id===key);
  if(!g?.allowed.includes(tile)) throw Error('机关记录的地块超出授权。');
  return catalog.changeLand(r.id,{x:g.x,y:g.y,w:g.w,h:g.h,tile});
}
export function enactTurn(s:World,catalog:RegionCatalog,t:CalculatedTurn) {
  const {r,rule,m}=checkTurn(s,catalog,t);
  const notices:string[]=[];
  let changedLand=false,adjusted=false;
  const delta=t.tick-m.lastAppliedGameTick;
  const advance:MechanicAction={kind:'advance',targetId:rule.objectId};
  const actions:{action:MechanicAction;elapsed:number}[]=[];
  if (delta || t.action.kind==='advance') actions.push({action:advance,elapsed:delta});
  if (t.action.kind==='interact') actions.push({action:t.action,elapsed:0});
  if(delta<0 || actions.length!==t.steps.length) throw new MechanicConflict('机关的这段时间已经结算。');
  let current=t.view;
  for(const [index,step] of t.steps.entries()) {
    const {action,elapsed}=actions[index];
    const input:MechanicInput={actionId:t.actionId,moduleId:rule.moduleId,moduleRevision:m.revision,mode:'commit',action,
      gameTick:t.tick,deltaTicks:elapsed,seed:r.seed,state:m.state,view:current};
    if(canonical(input)!==canonical(step.input)) throw new MechanicConflict('这次操作的档位或先前水势已经改变。');
    // Validate against the transaction's own projected state, including the preceding elapsed-time step.
    const {view,changed}=projectResult(rule,input,step.result);
    if(action.kind==='interact') adjusted=changed;
    current=view;
    for(const cmd of step.result.commands) {
      if(cmd.kind==='patchLand') {
        try {catalog=landChange(catalog,r,rule,cmd.targetId,cmd.tile);}
        catch {throw new MechanicConflict('这会截断现有通路，机关停在上一次的水位。');}
        m.land[cmd.targetId]=cmd.tile;changedLand=true;
      } else if(cmd.kind==='setConnection') {
        try {catalog=catalog.setConnection(connection(r,cmd.targetId),cmd.open);}
        catch {throw new MechanicConflict('路口的前提已经改变，机关保持原状。');}
        m.roads[cmd.targetId]=cmd.open;changedLand=true;
      } else if(cmd.kind==='emitWorldNotice') notices.push(cmd.text);
    }
    for(const item of rule.items) {s.player.bag[item]=view.player[item];m.chest[item]=view.chest[item];}
    m.facts=view.facts;m.state=step.result.nextState;m.ui=step.result.ui;
  }
  if(changedLand && (!exitSafe(catalog,r.id,s.player) || !exitSafe(catalog,r.id,r.episodeSpawn!)))
    throw new MechanicConflict('这次涨水会淹住脚下或挡住退路。先走到稳固地面。');
  const text=notices.join(' ').slice(0,200) || m.ui!.status;
  m.lastAppliedGameTick=t.tick;m.revision++;
  if(t.action.kind==='interact') m.receipts[t.actionId]={action:t.action,tick:t.tick,revision:m.revision,text};
  return {catalog,text,adjusted,visible:changedLand || notices.length>0};
}
export function restoreMechanic(s:World,catalog:RegionCatalog,pack:PreparedMap) {
  const r=catalog.get(pack.region.id),rule=r.mechanic;
  if(!rule) return catalog;
  const m=s.mechanisms?.[rule.moduleId], initial=installMechanic(pack,0);
  if(!m || m.contentHash!==initial.contentHash || m.codeHash!==initial.codeHash || m.lastAppliedGameTick>(s.gameTick ?? 0))
    throw Error('机关记录与原先的程序版本或时间不符。');
  checkState(rule,m.state);
  for(const [id,tile] of Object.entries(m.land)) catalog=landChange(catalog,r,rule,id,tile);
  for(const [id,open] of Object.entries(m.roads)) {
    if(!rule.roads.some(k=>k===id)) throw Error('机关存档的路口不在授权内。');
    catalog=catalog.setConnection(connection(r,id),open);
  }
  return catalog;
}
