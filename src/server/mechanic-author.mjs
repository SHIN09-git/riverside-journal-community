import {z} from 'zod';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {writeEpisode} from './episode-author.mjs';
import {sluiceCases} from './verify-mechanic.mjs';
import {mechanicBinding,checkBinding} from '../contracts/interaction.ts';

const word=z.string().trim().min(1).max(90),key=z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/);
const prose=z.string().trim().min(1).max(300);
const coord=z.number().int().min(0).max(33),size=z.number().int().min(1).max(6);
const point=z.strictObject({x:coord,y:coord});
const rect=point.extend({w:size,h:size});
const stateField=z.strictObject({key,min:z.number().int(),max:z.number().int(),initial:z.number().int()});
export function mechanicShapeFor(world) {
  const ids=world.ports?.map(p=>p.id) ?? [];
  return z.strictObject({name:word.max(24),english:word.max(44),arrival:prose,basisIndex:z.number().int().min(0).max(11),possibility:word,
    anchor:z.enum(world.places.map(p=>p.id)),passage:word.max(32),route:ids.length>=2?z.strictObject({from:z.enum(ids),to:z.enum(ids),label:word.max(28)}).nullable():z.null(),
    width:z.number().int().min(14).max(30),height:z.number().int().min(10).max(20),
    ground:z.enum(['g','s','c']),banks:z.array(rect.extend({tile:z.enum(['g','s','c','w','b','p'])})).max(12),
    device:point.extend({name:word.max(20),text:prose}),crossing:rect.extend({initial:z.enum(['w','b','p','s'])}),
    state:z.array(stateField).min(4).max(12),controls:z.array(z.strictObject({key,label:word.max(16)})).length(2),
    sourceText:z.string().min(80).max(22000),cases:sluiceCases});
}
export const mechanicPrompt=[
  '玩家想调双闸、比较开度和操作顺序时，用 mechanic 设计地点、闸口和流量。一般调查与分配物资用 episode。',
  'mechanic 的 crossing 是一块可淹没且能实际走上的地块。只能写本图，地块授权名用 cases.crossing。旁边放一个设备 device，两者避开出生点与南出口。可令 route=null，经旧地点 anchor 的 passage 进入。ground 与 banks 可绘出水道和可绕行的堤岸。不要将地块铺满所有退路。',
  '玩家约定从一个旧地区穿过新机关去另一个旧地区，且 world.ports 有两端的空路口时，用 route.from 和 route.to 接通这两个地区，把出口方向写进现场线索。只约定来看机关时可以原路往返。',
  '地图左上为 (0,0)。出生点在 (floor(width/2),height-3)，南口在同一列的 height-1。留出连接这两点的干路，也要从出生点走到 device 的一个邻格。device 本身挡路，避免放在出生点和出口。矩形 w、h 计入起点。可以用几段短水道和留白的岸线。',
  '排水后须能从入口踩上 crossing 并走回岸上。若承诺跨岸，踏脚处的两边要连到入口和第二处实际路口。涨水时要保留稳定的岸上绕路和控制台旁的落脚格，玩家才能再次排水。不要把踏脚处整个包在固定水面里。',
  'sourceText 交付纯 TS。可写 import type {MechanicInput,MechanicResult} from "@riverside/interaction"; export function evaluate(i:MechanicInput):MechanicResult。i={actionId,moduleId,moduleRevision,mode,action,gameTick,deltaTicks,seed,state,view}。state 为你声明的整数记录，上下游水位以及两闸开度都存这里。action.kind=advance 时按旧开度模拟 deltaTicks 个游戏步，interact 时按 targetId 改变 i.action.value（可用 ?? 0）；此时 deltaTicks 恒为零。不要读墙钟或 Math.random。每次独立执行。预览与确认在同一输入下给出相同结果。',
  '返回 {nextState,commands,ui:{status,trend,risk,meters:[{key,label,value,min,max},...]}}。两处水位必须各有一个 meter，key、value 对应 nextState。commands 可用 const commands:MechanicResult["commands"]=[]。踏脚处的现状是 i.view.land[地块名]。需要通行时 tile 用 b（桥面）或 s（浅滩），淹没时用 w。仅在变化时返回 {kind:"patchLand",targetId:地块名,expected:当前值,tile:新值}。不从 i.action.targetId 猜模块名。水位标签写明地点，当前状态说明发生了什么。操作缘由放在设备说明里。',
  '两闸均为 0、1、2、3、4 档。上下游水位由你设计的流量、蓄水与排水共同决定。持续满进与持续满排要在现场可观察的几十步内产生相反的通行状态。中档与开闸先后须实际有用。拆开经过的时间，结果要与一次推进相同。状态是有界整数。cases 的 inlet/outlet 是控制 key，upper/lower 是水位 key，crossing 是可变地块名。自行给出至少一个已算过的短用例，标明从初始状态设闸后某个字段的确切值。发布器另有独立用例。'
].join('\n');
export function requestsSluice(request) {
  const words=request.story?.detail ?? '';
  return request.planningFacts?.capabilities.includes('interaction/v1') && /双闸|两道闸|进闸.*排闸/.test(words) &&
    /调|开度|排水|进水/.test(words);
}
export function sluiceBrief(request,feedback) {
  const a=request.activity;
  return ['你是《无名旅人拒绝终章》的本地世界作者。玩家提出了明确的机关玩法。为这次行动写出可操作的新装置。提交所给 JSON，直接写源码，不调用工具。根据 clues 顺序选 basisIndex，causes 引用真实事件。reads 只填行动必需的额外前提。',
    JSON.stringify({story:request.story,journey:request.journey,clues:a.clues,events:a.causalEvents.map(({eventId,kind,text})=>({eventId,kind,text})),
      world:{places:a.world.places,ports:a.world.ports,valley:a.world.valley,mechanisms:a.world.mechanisms},previous:request.previous}),
    mechanicPrompt,
    '控制名、状态名、cases.crossing 和 examples.field 都用简短小写英文标识符。核对闸门关掉后池子有没有合理的去水途径，避免蓄、排两种操作都把同一池子推至相同上下限。趋势应反映现场，踏脚处要留一条岸上的退路。',
    feedback && '上一稿的实际校验结果：'+feedback].filter(Boolean).join('\n\n');
}
export async function writeMechanic(dir,draft,request,packageId) {
  const {authorBasis,_mechanic,...raw}=draft;
  const d=mechanicShapeFor(request.activity.world).parse(raw), c=d.cases;
  const {initial,...tile}=d.crossing;
  const rule=mechanicBinding.parse({handlerId:'interaction/v1',moduleId:packageId+'/works',objectId:packageId+'/device',
    sourceEntry:'rules/operate.ts',stateSchemaVersion:1,stateSchema:d.state.map(({initial,...f})=>f),
    initialState:Object.fromEntries(d.state.map(f=>[f.key,f.initial])),controls:d.controls.map(f=>({...f,min:0,max:4})),
    land:[{id:c.crossing,...tile,initial,allowed:['w','b','p','s']}],roads:[],items:[],facts:[]});
  checkBinding(rule);
  const site={width:d.width,height:d.height,ground:d.ground,open:true,passage:d.passage,props:[],
    patches:[...d.banks,{...tile,tile:initial}],people:[{...d.device,id:'device',role:'sign'}]};
  const base={name:d.name,english:d.english,arrival:d.arrival,possibility:d.possibility,basisIndex:d.basisIndex,episode:{
    anchor:d.anchor,site,route:d.route,changes:[],moments:[{id:'arrival',on:'enter',at:'site',text:'到'+d.name+'看'+d.device.name+'。',tile:null,
      choices:[{label:'走到渠边',outcome:d.device.text,open:false,pay:null,gain:null,land:null,witness:null,visitor:null,next:null}]}]}};
  const structure=createHash('sha256').update('interaction/v1:two-controls:time:water:walkable-threshold').digest('hex');
  const play=await writeEpisode(dir,base,request,packageId,{structure,operation:'adjust-controls',completion:'change-passability',
    decision:'gate-order-and-timing',space:d.route?'through-site':'local-crossing',effects:['simulate-levels','change-passability'],rhythm:'observe-adjust-walk',relation:'new-and-old'});
  const file=path.join(dir,'manifest.json'),m=JSON.parse(await readFile(file,'utf8'));
  m.mechanic=rule;m.files.push(rule.sourceEntry,'rules/operate.js','cases/operation.json');
  await mkdir(path.join(dir,'rules'),{recursive:true});await mkdir(path.join(dir,'cases'),{recursive:true});
  await writeFile(path.join(dir,rule.sourceEntry),d.sourceText);await writeFile(path.join(dir,'cases/operation.json'),JSON.stringify(c));
  await writeFile(file,JSON.stringify(m));return play;
}
