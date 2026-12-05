import { z } from 'zod';

const key = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/).refine(k => !['constructor','prototype'].includes(k));
const id = z.string().min(1).max(160);
const label = z.string().trim().min(1).max(48);
const integer = z.number().int().min(-1000000).max(1000000);
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const point = z.number().int().min(0).max(63);
const distinct = (values: string[]) => new Set(values).size === values.length;
export const mechanicTile = z.enum(['w','b','p','g','s','c']);
export const mechanicItem = z.enum(['grain','herb']);
const range = z.strictObject({key, min:integer, max:integer});
const inventory = z.strictObject({grain:count,herb:count});
const stateValues = z.record(key,integer);
const tileValues = z.record(key,mechanicTile);
const flags = z.record(key,z.boolean());
export const mechanicBinding = z.strictObject({
  handlerId:z.literal('interaction/v1'), moduleId:id, objectId:id, sourceEntry:z.string().regex(/^rules\/[a-z][a-z0-9-]*\.ts$/),
  stateSchemaVersion:z.literal(1), stateSchema:z.array(range).min(1).max(12), initialState:stateValues,
  controls:z.array(range.extend({label})).min(1).max(4),
  land:z.array(z.strictObject({id:key,x:point,y:point,w:z.number().int().min(1).max(6),h:z.number().int().min(1).max(6),
    initial:mechanicTile,allowed:z.array(mechanicTile).min(2).max(6)})).max(4),
  roads:z.array(z.enum(['own-a','own-b'])).max(2), items:z.array(mechanicItem).max(2), facts:z.array(key).max(8)
});
export type MechanicBinding=z.infer<typeof mechanicBinding>;
export const mechanicAction=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('advance'),targetId:id}),
  z.strictObject({kind:z.literal('interact'),targetId:key,value:integer})
]);
export type MechanicAction=z.infer<typeof mechanicAction>;
export const mechanicView=z.strictObject({land:tileValues, roads:flags, facts:flags, player:inventory, chest:inventory});
export type AuthorizedView=z.infer<typeof mechanicView>;
export const mechanicInput=z.strictObject({actionId:id,moduleId:id,moduleRevision:count,mode:z.enum(['preview','commit']),action:mechanicAction,
  gameTick:count,deltaTicks:count,seed:count,state:stateValues,view:mechanicView});
export type MechanicInput=z.infer<typeof mechanicInput>;
const account=z.enum(['player','chest']);
export const hostCommand=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('patchLand'),targetId:key,expected:mechanicTile,tile:mechanicTile}),
  z.strictObject({kind:z.literal('setConnection'),targetId:key,expected:z.boolean(),open:z.boolean()}),
  z.strictObject({kind:z.literal('transferItem'),from:account,to:account,item:mechanicItem,amount:z.number().int().min(1).max(24)}),
  z.strictObject({kind:z.literal('setLocalFact'),targetId:key,value:z.boolean()}),
  z.strictObject({kind:z.literal('emitWorldNotice'),targetId:id,text:z.string().trim().min(1).max(120)})
]);
export const mechanicUi=z.strictObject({status:label,trend:label,risk:label,
  meters:z.array(z.strictObject({key,label,value:integer,min:integer,max:integer})).min(1).max(6)});
export const mechanicResult=z.strictObject({nextState:stateValues,commands:z.array(hostCommand).max(8),ui:mechanicUi});
export type MechanicResult=z.infer<typeof mechanicResult>;
export type MechanicState=MechanicResult['nextState'];
export const mechanicReceipt=z.strictObject({action:mechanicAction,tick:count,revision:count,text:z.string().max(200)});
export const installedMechanic=z.strictObject({contentHash:digest,codeHash:digest,stateSchemaVersion:z.literal(1),revision:count,
  lastAppliedGameTick:count,state:stateValues,land:tileValues,roads:flags,chest:inventory,facts:flags,
  receipts:z.record(id,mechanicReceipt),lastAdjustment:id.optional(),crossed:z.record(key,id).optional(),
  ui:mechanicUi.optional(),suspended:z.string().max(240).optional()});
export type InstalledMechanic=z.infer<typeof installedMechanic>;

export function checkState(rule:MechanicBinding,state:MechanicState) {
  if(Object.keys(state).length!==rule.stateSchema.length || rule.stateSchema.some(f=>
    !Object.hasOwn(state,f.key) || !Number.isSafeInteger(state[f.key]) || state[f.key]<f.min || state[f.key]>f.max))
    throw Error('机关状态与声明的字段或范围不符。');
}
export function checkBinding(rule:MechanicBinding) {
  if(!distinct(rule.stateSchema.map(f=>f.key)) || !distinct(rule.controls.map(f=>f.key)) || !distinct(rule.land.map(f=>f.id)) ||
    !distinct(rule.facts) || !distinct(rule.roads) || !distinct(rule.items) || rule.controls.some(c=>c.min>=c.max) ||
    rule.stateSchema.some(f=>f.min>f.max) || rule.land.some(g=>!g.allowed.includes(g.initial) || !distinct(g.allowed)))
    throw Error('机关授权的标识或范围有误。');
  checkState(rule,rule.initialState);
}
export function projectResult(rule:MechanicBinding,input:MechanicInput,raw:unknown) {
  const result=mechanicResult.parse(raw),v=input.view;
  const view:AuthorizedView={land:{...v.land},roads:{...v.roads},facts:{...v.facts},player:{...v.player},chest:{...v.chest}};
  checkState(rule,result.nextState);
  if(!distinct(result.ui.meters.map(m=>m.key)) || result.ui.meters.some(m=>m.min>=m.max || m.value<m.min || m.value>m.max ||
    !Object.hasOwn(result.nextState,m.key) || result.nextState[m.key]!==m.value)) throw Error('仪表读数与计算结果不符。');
  let changed=Object.entries(result.nextState).some(([k,v])=>input.state[k]!==v);
  for(const c of result.commands) {
    switch(c.kind) {
      case 'patchLand': {
        const land=rule.land.find(p=>p.id===c.targetId);
        if(!land?.allowed.includes(c.tile) || view.land[c.targetId]!==c.expected || c.expected===c.tile) throw Error('这块地或原先的地面不在本次授权内。');
        view.land[c.targetId]=c.tile;changed=true;break;
      }
      case 'setConnection':
        if(!rule.roads.some(id=>id===c.targetId) || view.roads[c.targetId]!==c.expected || c.expected===c.open) throw Error('这条路或原先的路况不在本次授权内。');
        view.roads[c.targetId]=c.open;changed=true;break;
      case 'transferItem':
        if(c.from===c.to || !rule.items.includes(c.item) || view[c.from][c.item]<c.amount ||
           !Number.isSafeInteger(view[c.to][c.item]+c.amount)) throw Error('箱中与行囊的物资不足以完成这次交换。');
        view[c.from][c.item]-=c.amount;view[c.to][c.item]+=c.amount;changed=true;break;
      case 'setLocalFact':
        if(!rule.facts.includes(c.targetId)) throw Error('这条记录不属于本机关。');
        if(view.facts[c.targetId]!==c.value) changed=true;
        view.facts[c.targetId]=c.value;break;
      case 'emitWorldNotice':
        if(c.targetId!==rule.objectId && !rule.land.some(p=>p.id===c.targetId)) throw Error('机关的消息没有可回访的地点。');
        break;
    }
  }
  if(!changed && result.commands.some(c=>c.kind==='emitWorldNotice')) throw Error('机关没有实际变化可供记录。');
  return {result,view,changed};
}
