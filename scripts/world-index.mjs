// Reproducible public *metadata* index. This does not relicense or copy sprites.
// Run with node --import tsx. Unrecognized credit sources are never published.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {sceneKits} from '../content/authoring/scene-kits.mjs';
import {trialDrafts,lanternFoxDraft} from '../content/authoring/sample-playbooks.mjs';
import {fieldJobs,trialInputs} from '../src/contracts/field-trial.ts';
import {hostCommand} from '../src/contracts/interaction.ts';
import {verbs,capabilities} from '../src/world/next/contract.ts';
import {signalPlaces,signalPresets} from '../src/contracts/signal.ts';
const read=file=>readFile(new URL('../'+file,import.meta.url));
const json=async file=>JSON.parse(await read(file));
const hash=value=>createHash('sha256').update(Buffer.isBuffer(value)?value:JSON.stringify(value)).digest('hex');
const assets=await json('docs/assets.json'),sounds=await json('content/presentation/sound-v1.json');
const art=await json('content/presentation/adventure-v1.json'),scores=await json('src/client/scores.json');
const credits='docs/玩家包素材署名.txt';
const rows=[],groups=[];
const group=(author,license,source,description,detail={})=>groups.push({author,license,source,description,...detail})-1;
const add=(id,kind,group,terms,info,bytes,version=1)=>rows.push({id,kind,group,terms,info,version,
  hash:bytes??hash([groups[group],id,info]),scope:bytes?'source':'metadata'});
const existing=new Set();
function licenseFor(source){
  if(source.includes('Cute Fantasy Free'))return ['Kenmi + Riverside','Game-only NC'];
  if(source.includes('Tiny RPG'))return ['Zerie','Game-only NC'];
  if(source.includes('white-village/'))return ['Cup Nooble','Sprout Lands Basic NC'];
  if(source.includes('pvfx-foundry'))return ['Studio Deimos','CC0-1.0'];
  if(/^(src\/client\/|Riverside|content\/packs\/north-fair|Site_Fixtures)/.test(source))return ['Riverside','Bundled original'];
}
for(const family of assets.families){
  const credit=licenseFor(family.source);
  if(!credit)continue;
  const g=group(...credit,family.source,family.purpose,{anchor:family.anchor,collision:family.collision,states:family.states});
  for(const a of family.assets) {
    if(existing.has(a.id))continue;
    existing.add(a.id);
    add('sprite/'+a.id,'sprite',g,family.purpose,{px:a.px,ink:a.ink,blocks:a.blocks,sourceRect:a.sourceRect});
  }
}
async function verify(file,expected){
  if(hash(await read(file))!==expected)throw Error('内容指纹已变化：'+file);
}
for(const a of art){
  const license=licenseFor(a.licenseRef);
  if(!license)continue;
  const path='src/client/assets/adventure/'+a.file;
  await verify(path,a.contentHash);
  add('atlas/'+a.id,'atlas',group(...license,path,a.licenseRef),a.id,{px:[a.width,a.height]},a.contentHash,a.version);
}
const cue=group('Chequered Ink','CC0-1.0',assets.sourceAssets.sampledAudio.source,'交互反馈：静音时保留按钮或操作闪光');
for(const a of sounds) {
  await verify('src/client/assets/sfx/'+a.file,a.contentHash);
  add('sfx/'+a.id,'cue',cue,a.id,{file:a.file,interval:a.intervalMs,voices:a.concurrent},a.contentHash,a.version);
}
const music=group('Riverside','Bundled original','src/client/scores.json','配乐 · 循环，淡出转场；静音不隐藏提示');
for(const [id,v] of Object.entries(scores)){
  const src=assets.sourceAssets.music.find(m=>m.file.endsWith('/'+v.file+'.ogg'));
  if(!src)continue;
  await verify(src.file,src.sha256);
  add('score/'+id,'music',music,v.title,v,src.sha256);
}
const kits=group('Riverside','MIT','content/authoring/scene-kits.mjs','布局与角色插槽 · 从实图生成');
for(const [id,kit] of Object.entries(sceneKits))for(const [variant,v] of Object.entries(kit.variants)) {
  add(id+'/'+variant,'layout',kits,kit.name+' '+kit.use,{limits:kit.limits,dimensions:[v.width,v.height],
    slots:Object.entries(v.slots).map(([k,{role,x,y}])=>[k,role,x,y])},hash(v));
}
const books=group('Riverside','MIT','content/authoring/sample-playbooks.mjs','可玩片段 · 可退出、回访、再练习');
for(const [id,v] of Object.entries({...trialDrafts,foxfire:lanternFoxDraft})) {
  const [input,goal,recovery,feedback]=fieldJobs[id]??['选灯','找刻画','返回山路','狐狸举灯'];
  add('activity/'+id,'activity',books,v.name+' '+goal,{input,goal,recovery,feedback,options:trialInputs[id]},hash(v));
}
const rules=group('Riverside','MIT','src/contracts/interaction.ts','0.12 的授权效果 · 状态输入受白名单和数值范围约束');
for(const effect of hostCommand.options) {
  const kind=effect.shape.kind.value;
  add('effect/'+kind,'rule',rules,kind,{fields:Object.keys(effect.shape),mode:'preview / commit'});
}
const action=group('Riverside','MIT','src/world/next/contract.ts','有界状态转移 · 点击 / 方向键 + 确认；Esc 退出，不代选');
const cues=['接通','分配','查验','比对','追踪','协商','闪避','反击','跟拍','歇息','探索','烘焙','送达','关门'];
for(const [i,v] of verbs.entries())add('verb/'+v,'verb',action,cues[i],{requires:'near + proof',feedback:'view + cue',
  undo:'preview before commit, recover edge, or exit',revisit:'state + result'});
const render=group('Riverside','MIT','src/client/world-pixels.ts','16 像素网格，脚底居中，前景按脚底排序');
const facility={oven:'烘炉 砖窑',house:'木屋 邮箱',relay:'配电站 电路 金属',tower:'玻璃楼 广告',clinic:'诊所 医疗',rail:'列车 铁路',
  kiosk:'售电亭 存储',person:'居民 证人',archive:'档案 证词',lamp:'照明 路灯',gate:'检票闸机 斜上方 金属 闸臂 可穿行 通电 断电',
  sluice:'水闸 分流 田渠',boat:'摆渡 木船',field:'灌溉 田地',mill:'水车 磨坊',stage:'舞台 演奏',sentry:'守卫 危险 前摇',custom:'自制像素'};
for(const [role,traits] of Object.entries(capabilities))add('facility/'+role,'facility',render,facility[role],{
  traits,px:[16,16],anchor:[8,15],blocks:role==='gate'?'closed only':'one tile',states:role==='gate'?['off','on','open']:['off','on'],
  style:['rail','relay','tower','kiosk','gate','clinic'].includes(role)?'metro':['sluice','boat','field','mill'].includes(role)?'delta':'coast',
  preview:role==='gate'?['1.....1','1.....1','1222221','1.....1','1.....1']:['..11..','.1111.','112211','112211','111111']});
const signals=group('Riverside','MIT','src/contracts/signal.ts','三拍暗号 · 试听、传信、辨认回拍、查证与撤回');
const styles={harbour:'港口 码头 水线 试绳',neon:'赛博 高架 霓虹 热源',aerie:'天空 云海 风铃 回响',orbit:'星际 太空 轨道 热源'};
for(const [id,spec] of Object.entries(signalPresets)){
  const place=signalPlaces[id];
  add('activity/signal/'+id,'activity',signals,styles[id]+' '+spec.unit+' '+spec.watcher+' 暗号 真伪 三拍',{
    proposal:'field-v1',kind:'signal',signal:id,spec,place,goal:'接回载人的'+spec.unit,recovery:place.reset,
    feedback:'两边回拍、独立查验、按人收录见闻',input:'约定三拍后选择谁能听见'
  },hash([spec,place]));
}
const index={version:1,credits,groups,rows};
const output=JSON.stringify(index)+'\n',file='content/presentation/world-index-v1.json';
if(process.argv.includes('--check')) {
  if((await read(file)).toString()!==output)throw Error('索引与已登记素材不一致');
}else await writeFile(new URL('../'+file,import.meta.url),output);
console.log(JSON.stringify({version:1,count:rows.length,groups:groups.length,sha256:hash(Buffer.from(output))}));
