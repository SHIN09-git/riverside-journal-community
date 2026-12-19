import {z} from 'zod';
import {signalPlaces,signalProposal,signalPresets} from '../contracts/signal.ts';
import {wishes} from '../contracts/living-road.ts';

const name=z.string().trim().min(2).max(14),line=z.string().trim().min(5).max(62);
export const signalOffer=z.strictObject({kind:z.literal('field-v1'),content:z.strictObject({
  name,arrival:line,voice:line,kind:z.literal('signal'),challenge:z.literal('quiet'),
  channels:z.tuple([name,name]),signal:signalProposal,
  claims:z.array(z.strictObject({quote:z.string().trim().min(2).max(64),action:z.literal('signal')})).length(1)
})});
export const signalShape=z.strictObject({proposal:signalOffer});
const mystery=/真假|冒[名牌]|辨认|辨别|识破|识别|窃听|伪装|真假难辨|假冒|偷听|decoy|impostor/i;
export function signalIntent(req){
  if(!req.activity?.world||!req.planningFacts||!['opening','chapter'].includes(req.journey?.kind)||
    !req.activity.clues?.length||req.deliveryScope==='entry_fragment'||req.continuationBudget?.due?.length)return;
  const w=wishes(req.journey.goal);
  if(w.conflict||w.forbidden.includes('signal')||w.positives.some(a=>a!=='signal'&&a!=='quiet'))return;
  if(w.positives.includes('signal'))return 'requested';
  if(w.yes.some(x=>mystery.test(x)))return 'optional';
}
export function signalStageFor(goal){
  const words=wishes(goal).yes.join('，');
  if(/太空|航天|星际|星港|轨道环|宇宙|太空舱|穿梭舱|space|orbit/i.test(words))return 'orbit';
  if(/赛博|霓虹|高架|巡航车|科幻城|电子城|cyber|neon/i.test(words))return 'neon';
  if(/风铃塔|云海|云舟|浮空|天空|云端|飞船|sky|aerie/i.test(words))return 'aerie';
  if(/船|码头|港[口湾]|灯塔|harbou?r|dock/i.test(words))return 'harbour';
}
function recentRules(req){
  const visits=[...(req.recentPlay??[]).slice(-5),...(req.storylinePlay??[]),...(req.publicOpportunities??[])];
  return visits.flatMap(p=>{
    const e=p.novelty?.experience;
    if(!e?.actions?.includes('compare-replies'))return [];
    return [[e.constraints.find(key=>key.startsWith('copy-'))?.slice(5),e.actions[3],
      e.constraints.includes('help-isolated')?'solo':'assisted'].join('/')];
  });
}

export function signalBrief(req){
  const preferred=signalStageFor(req.journey.goal);
  const recent=[...new Set(recentRules(req))].slice(-8);
  return (recent.length?'最近已有 '+recent.join('、')+'。请用完整 signal 对象换一套规则，solo 为失联，assisted 为能联系。':'')+
    '三拍辨真伪可用 proposal.kind=field-v1。content 写 kind=signal、challenge=quiet、name、arrival、voice、channels=[发信设备名,接收设备名]、claims=[{action:signal,quote:逐字摘录玩家肯定句中约暗号或辨认的要求}]。'+
    'signal 可直接填 '+(preferred??'harbour 海港 / neon 霓虹 / aerie 云海 / orbit 星站')+'，也可填 {stage,copy:first或latest,test:load仅船/thermal热源/resonance回响,contact:约定者,unit:载人载具,watcher:偷听者,helper:帮手}。'+
    '可选 helperLine=public 只听广播、near 也听定向、far 也听诱信、isolated 收不到；recovery=desk 或 transmitter 选择撤回地点。用当地称呼，四者各不相同。玩家定三拍、决定谁能听见、看两边回拍、查证、放行。只写眼前景物和一句闲话，不能指定左右答案、节奏或结局。';
}
export function checkSignal(req,raw){
  const words=req.journey.goal,w=wishes(words),intent=signalIntent(req);
  const spec=typeof raw.signal==='string'?signalPresets[raw.signal]:raw.signal;
  const quote=raw.claims[0].quote,stage=signalStageFor(words),p=signalPlaces[spec.stage];
  const names=[...raw.channels,spec.contact,spec.helper,spec.watcher,spec.unit,p.desk,p.ticket];
  if(!intent||!(intent==='requested'?w.verify(quote,'signal'):mystery.test(quote)&&w.yes.some(x=>x.includes(quote))))
    throw Error('请逐字引用玩家要求约暗号或辨认的原话。');
  if(stage&&stage!==spec.stage||spec.test==='load'&&spec.stage!=='harbour')
    throw Error('场景和查验方法应符合原话。只有港口使用水线和缆绳。');
  if(new Set(names).size!==names.length||/左|右|正确|真船|假船|答案|冒牌|[长短]{2}|[●━]|\b(?:[sl]{3}|left|right)\b/i.test(
      [raw.name,raw.voice,raw.arrival,...names].join(' ')))
    throw Error('各处名称要分得清，地点和闲话中不能指定答案或私约。');
  return spec;
}

// Offline author fixture. The normal chat author supplies its own validated prose.
const samples={
  neon:['霓虹高架城','湿漉漉的高架下，两辆巡航车同时亮起顶灯。','你看那些天线，连没说完的话也要偷走。','脉冲发射器','回波屏'],
  aerie:['云海风铃塔','两艘云舟浮出雾海。帆脚的铃铛一声也没响。','风把今天的钟声吹到了昨天。','鸣风管','听风盏'],
  orbit:['轨道环站','日照线扫过两只相同的舷窗。通讯频道里只有噪音。','中继器还在学人说话。我们得换个法子。','引航发射台','应答接收机'],
  harbour:['月湾灯塔','潮水把两条小船推到了灯塔前。','每当灯塔亮起，远岸也亮一盏灯。','信号灯','瞭望架']
};
export function sampleSignal(req){
  if(signalIntent(req)!=='requested')return;
  const words=req.journey.goal,signal=signalStageFor(words)??'harbour',w=wishes(words);
  const [name,arrival,voice,...channels]=samples[signal];
  const clause=w.yes.find(x=>w.verify(x,'signal'));
  // Keep the exact evidence even for a long free-form itinerary.
  let quote=clause;
  if(quote.length>64){
    for(let i=0;i+64<=clause.length;i++){
      const part=clause.slice(i,i+64);
      if(w.verify(part,'signal')){quote=part;break;}
    }
  }
  const preset=signalPresets[signal],recent=recentRules(req);
  const variants=[signal,...['latest','first'].flatMap(copy=>['resonance','thermal'].flatMap(test=>
    ['isolated','public'].map(helperLine=>({...preset,copy,test,helperLine}))))];
  const value=variants.find(r=>{
    const {copy,test,helperLine}=typeof r==='string'?preset:r;
    return !recent.includes([copy,test,helperLine==='isolated'?'solo':'assisted'].join('/'));
  })??signal;
  return {name,arrival,voice,channels,signal:value,kind:'signal',challenge:'quiet',claims:[{quote,action:'signal'}]};
}
