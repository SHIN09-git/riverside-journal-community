import {speech} from './recordings';
import {arrows,caches,channels,glide,moored,newRun,strokes,voyage} from '../contracts/bridge-run';
import type {WhiteOpening} from '../contracts/whitebriar';
import type {Dialogue} from './dialogue';
import {btn} from './panels';

export function tobyDialogue(talk:Dialogue,w:WhiteOpening) {
  const run=w.bridgeRun!;
  if(!run.landings[3]) {
    talk.lines.push('我提着面包袋出来，就看见船长往河里跳。袋子呢？……糟了，我把它落在大路上了。');
    talk.notes.push('小艇还能去沉铃湾。把船铃的两半捞上来，托比就能修好它。');
  } else if(!run.bell) {
    talk.lines.push(speech.toby.text);
    talk.replies.push(btn('white:boat-captain',w.victory?'系给船长，做个纪念':'系给船长，破甲后再助攻一次'),
      btn('white:boat-inn','挂到旅店门口，收下 3 枚金币'));
  } else talk.lines.push(run.bell.to==='inn'?'听！开饭了。这回我可比船长快。':'我刚才问谁是这条船的主人。它摇了一下铃。');
  const cache=caches[run.finds?.length ?? 0];
  if(cache) talk.notes.push(cache.clue);
  talk.replies.push(btn('close','离开'));
  return talk;
}

export function boatDialogue(talk:Dialogue,w:WhiteOpening) {
  const {channel,log,landings,bell}=w.bridgeRun ?? newRun(),c=channels[channel];
  const boat=voyage(c,log),done=moored(c,boat),record=landings[channel];
  const count=c.targets.filter((_,i)=>boat.aboard & 1<<i).length;
  const positions=(i:number)=>'第 '+(1+Math.floor(i/c.width))+' 行第 '+(1+i%c.width)+' 列';
  const label='船在'+positions(boat.at)+'。'+c.targets.flatMap((n,i)=>boat.aboard & 1<<i?[]:[c.cargo+'在'+positions(n)]).join('。');
  const pad=strokes.map((d,i)=>{
    const {wake}=glide(c,boat,i);
    return '<button class="action oar" aria-label="往'+'上右下左'[i]+'划" data-act="white:boat-'+d+'" '+
      (wake.length<2?'disabled':'')+'>'+arrows[i]+'</button>';
  }).join('');
  const gold=record?.bottle?'瓶中信已收好':boat.bottle?'漂流瓶在船上':'顺路捞瓶可得 1 金币';
  talk.context='桥下的船长　／　'+(channel+1)+' · '+c.name;
  talk.lines.push(done?channel===3 && bell?'铃已经有了好去处。船长站在船头，朝你点了点头。':c.result:c.story);
  const job=(c.mark==='bell'?'捞齐两片铜铃':'接上'+c.cargo)+'，再到右上红旗靠岸。';
  const stats='<div class="river-score"><b>'+c.cargo+' '+count+' / '+c.targets.length+'</b><span>'+log.length+' 桨'+
    (record?' · 最佳 '+record.best+' 桨':'')+'</span></div>';
  const play='<p>'+job+'</p><p>按方向键或点箭头划船，悬停可预览。一桨滑到岸边或礁石前。'+
    (channel?'顺流转弯，逆流停下。':'')+'</p><div class="oars">'+pad+'</div><div class="boat-tools">'+
    btn('white:boat-undo','退一桨',false,!log)+btn('white:boat-reset','重来',false,!log)+btn('boat-hint','指路')+'</div>';
  const next=channels[channel+1];
  const after='<p class="river-landed">平安靠岸</p>'+
    (channel===0 && !w.victory?'<p>船长跟上了你！迎战守门人时，它会帮你多啄掉一枚甲钉。</p>':'')+
    (channel===0 && !w.bridgeRun?.finds?.length?'<p>'+caches[0].clue+'</p>':'')+
    (record?.bottle?'<p>'+c.note+'</p>':'<p>还有一只漂流瓶藏在这段水路上。</p>')+
    btn('white:boat-reset','再划一次')+(channel===channels.length-1?btn('white:boat-first','从第一段重游'):'');
  talk.composer='<section class="river-run" data-channel="'+channel+'">'+
    '<div class="river-lake" style="aspect-ratio:'+c.width+'/'+c.map.length+'">'+
    '<canvas class="river-water" role="img" aria-label="'+label+'"></canvas><canvas class="river-skiff" aria-hidden="true"></canvas></div>'+
    '<div class="river-bank">'+stats+'<small>'+gold+'</small>'+(done?after:play)+'</div></section>';
  if(record && next) talk.replies.push(btn('white:boat-next',(channel===2?'去捞铜铃 · ':'下一段 · ')+next.name,true));
  talk.replies.push(btn('close',done?channel===3 && !bell?'上岸找托比':'回到村里':'先上岸，保留进度'));
  return talk;
}
