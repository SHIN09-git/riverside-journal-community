import presentationAssets from '../../content/presentation/adventure-v1.json' with {type:'json'};
import {sceneKits} from '../../content/authoring/scene-kits.mjs';
import {siteRecipeIds,siteSoundscapes} from '../contracts/scenery.ts';
import {choiceActionContract,fixtureActionKind,fixtureKind} from '../contracts/site-fixtures.ts';

const brokenText=/承接前情并核验|\uFFFD/u;
const escapePattern=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const technicalNames=[
  'market-reel', choiceActionContract,
  ...presentationAssets.map(asset=>asset.id), ...Object.keys(sceneKits),
  ...Object.values(sceneKits).flatMap(kit=>Object.keys(kit.variants)),
  ...siteRecipeIds, ...siteSoundscapes, ...fixtureKind.options, ...fixtureActionKind.options
].filter(name=>/[-/]/u.test(name));
const structuredReferences=[
  String.raw`(?:seed|local)/[-a-z0-9_]+(?:/[-a-z0-9_]+)*`,
  String.raw`river/(?:event|letter|voyage)-[-a-z0-9_]+(?:/[-a-z0-9_]+)*`,
  String.raw`(?:builtin|composition|character|shared)/[-a-z0-9_]+(?:/[-a-z0-9_]+)*`,
  String.raw`(?:scene-authoring|site-fixtures|field-work|route-choice|episode|map|market|interaction)/v\d+`,
  String.raw`(?:riverside-seed-|whitebriar-adventure-v)\d+`,
  String.raw`[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}:\d+`
];
const technicalId=new RegExp(String.raw`(?<![\w/-])(?:${[
  ...structuredReferences,...new Set(technicalNames.map(escapePattern))
].join('|')})(?![\w/-])`,'iu');

export function playerTextIssues(fields) {
  return fields.flatMap(({path,text})=>{
    const match=text.match(brokenText) ?? text.match(technicalId);
    return match ? [{kind:'language',path,quote:match[0],fix:'请把这处玩家可见文字改成地名、动作或人物的原话。'}] : [];
  });
}

export function assertPlayerText(fields) {
  const first=playerTextIssues(fields)[0];
  if(first) throw Error(first.path+' 含有「'+first.quote+'」。'+first.fix);
}

export function collectPlayerText(draft) {
  const fields=[];
  const add=(path,text,use,entity,nodeId)=>{
    if (typeof text==='string') fields.push({path,text,use,...(entity && {entity}),...(nodeId && {nodeId})});
  };
  const listing=(prefix,items,callback)=>items?.forEach((item,index)=>callback(item,prefix+'['+index+']'));
  add('name',draft.name,'名称');
  add('english',draft.english,'英文名');
  add('arrival',draft.arrival,'抵达');
  add('possibility',draft.possibility,'线索');
  for(const key of ['merchant','guide','featureName','greeting','donorGreeting','rumor','featureText','passage'])
    add(key,draft[key],key);
  for(const key of ['title','request','finding','reply','onward']) add('errand.'+key,draft.errand?.[key],key);
  add('device.name',draft.device?.name,'机关名');
  add('device.text',draft.device?.text,'机关说明');
  add('route.label',draft.route?.label,'通道名');
  listing('controls',draft.controls,(control,p)=>add(p+'.label',control.label,'机关控件'));
  for(const key of ['status','trend','risk']) add('ui.'+key,draft.ui?.[key],'机关读数');
  listing('ui.meters',draft.ui?.meters,(meter,p)=>add(p+'.label',meter.label,'水位表标签'));
  const episode=draft.episode;
  if(!episode) return fields;
  const lead=draft.experiencePlan?.earlyLead;
  if(lead) {
    add('experiencePlan.earlyLead.label',lead.label,'预约入口',lead.anchorId,lead.after.nodeId);
    add('experiencePlan.earlyLead.words',lead.words,'下一旅程目标',lead.anchorId,lead.after.nodeId);
  }
  add('episode.site.passage',episode.site?.passage,'通道名');
  add('episode.route.label',episode.route?.label,'通道名');
  add('episode.playContract.localGoal',episode.playContract?.localGoal,'任务摘要');
  listing('episode.playContract.chapterEnds',episode.playContract?.chapterEnds,(ending,p)=>{
    listing(p+'.nextGoals',ending.nextGoals,(goal,key)=>add(key+'.words',goal.words,'下一旅程目标',goal.anchorId,ending.nodeId));
  });
  listing('episode.site.people',episode.site?.people,(person,p)=>{
    add(p+'.name',person.name,'人物或物件名',person.id);
    add(p+'.text',person.text,'初始对白或调查说明',person.id);
  });
  listing('episode.site.encounters',episode.site?.encounters,(encounter,p)=>add(p+'.name',encounter.name,'敌人名',encounter.id));
  listing('episode.changes',episode.changes,(change,p)=>add(p+'.text',change.text,'世界证据',change.at,change.node));
  listing('episode.moments',episode.moments,(node,p)=>{
    const line=(key,text,use,entity=node.at)=>add(p+'.'+key,text,use,entity,node.id);
    line('text',node.text,'正文');
    line('reading.title',node.reading?.title,'文书标题');
    listing('reading.paragraphs',node.reading?.paragraphs,(paragraph,key)=>line(key,paragraph,'文书段落'));
    listing('choices',node.choices,(choice,key)=>{
      line(key+'.label',choice.label,'选项');
      line(key+'.outcome',choice.outcome,'结果');
      line(key+'.action.followup',choice.action?.followup,'共享动作后续');
      line(key+'.flavor',choice.flavor,'动作后人物反应');
      line(key+'.witness.text',choice.witness?.text,'证词',choice.witness?.at);
      line(key+'.visitor.name',choice.visitor?.name,'来客名',choice.visitor?.id);
      line(key+'.visitor.text',choice.visitor?.text,'来客对白',choice.visitor?.id);
    });
  });
  return fields;
}
export function collectWorldPlayerText({region,dialogues,goals,readings}) {
  const fields=[];
  const add=(path,text,use,entity)=>{
    if(typeof text==='string' && text.length) fields.push({path,text,use,entity});
  };
  add('region.name',region.name,'地名',region.id);
  add('region.english',region.english,'英文名',region.id);
  add('region.note',region.note,'地图说明',region.id);
  for(const place of region.places) {
    add('places.'+place.id+'.name',place.name,'人物或物件名',place.id);
    add('places.'+place.id+'.text',place.text,'对象说明',place.id);
  }
  for(const {id,lines} of dialogues) lines.forEach((text,index)=>add('dialogues.'+id+'['+index+']',text,'当前对白',id));
  for(const view of goals) {
    const {id,title,text}=view.goal, path='goals.'+id;
    add(path+'.title',title,'任务标题',id);
    add(path+'.text',text,'任务正文',id);
    add(path+'.action',view.action,'下一步',id);
    add(path+'.result',view.result,'结果',id);
    view.evidence.forEach((item,index)=>add(path+'.evidence['+index+']',item,'世界证据',id));
  }
  for(const reading of readings) {
    add('readings.'+reading.id+'.title',reading.title,'文书标题',reading.sourceId);
    reading.body.forEach((item,index)=>add('readings.'+reading.id+'.body['+index+']',item,'文书正文',reading.sourceId));
  }
  return fields;
}
