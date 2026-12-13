import {arrows,caches,channels,glide,moored,newRun,strokes,voyage,type BoatAction,type Boat,type Channel} from '../contracts/bridge-run';
import {villageClear,white} from '../contracts/whitebriar';
import {eventIdAt} from './events';
import type {World} from './store';
import type {WhiteResult} from './whitebriar';

export function riverHint(c:Channel,start:Boat) {
  if(moored(c,start)) return '小艇已经靠岸。';
  const queue=[{boat:start,first:-1}],visited=new Set<string>();
  for(const {boat,first} of queue) {
    if(moored(c,boat)) return '试试往 '+arrows[first]+' 划一桨。';
    const key=boat.at+':'+boat.aboard;
    if(visited.has(key)) continue;
    visited.add(key);
    for(let d=0;d<4;d++) queue.push({boat:glide(c,boat,d).boat,first:first<0?d:first});
  }
  return '退回上一桨，换个方向试试。';
}

export function row(s:World,action:BoatAction,at:string):WhiteResult {
  const w=s.whitebriar!;
  const fail=(text:string)=>({changed:false,text});
  const moved=(text='')=>({changed:true,text});
  if(!villageClear(w)) return fail('村口还不安全。');
  const run=w.bridgeRun ??= newRun();
  const {channel,landings,log}=run, c=channels[channel];
  const event=eventIdAt(s,s.eventSeq+1);
  if(action==='boat-dig') {
    const index=run.finds?.length ?? 0,cache=caches[index];
    if(!landings[0] || cache?.id!==at) return fail('船长已经往别处去了。');
    const previous=run.finds?.at(-1) ?? landings[0].event;
    (run.finds ??= []).push(event);
    if(index===0) s.player.gold++;
    if(index===1) s.player.bag.herb++;
    return {changed:true,category:'find',text:cache.result,detail:{kind:'frontier_action',
      targetIds:[at],causeEventIds:[previous],payload:{action}}};
  }
  if(action==='boat-inn' || action==='boat-captain') {
    if(at!==white.toby || !landings[3] || run.bell) return fail('托比手上没有待挂的铜铃。');
    const inn=action==='boat-inn';
    run.bell={event,to:inn?'inn':'captain'};
    if(inn) s.player.gold+=3;
    return {changed:true,category:'quest',text:inn?
      '托比把小铃挂到旅店门边。玛菈付了你 3 枚金币，试着摇了一下。最先来吃饭的是三只鸡。':
      '你把铃系在船长颈下。它挺起胸，对着自己的倒影啄了两下。'+(w.victory?'':'守门人胸甲裂开时，它还能再啄落一枚甲钉。'),
      detail:{kind:'frontier_action',targetIds:[white.toby,inn?white.mara:white.boat],causeEventIds:[landings[3].event],payload:{action}}};
  }
  if(at!==white.boat) return fail('先去木桥下解开小艇。');
  const boat=voyage(c,log),done=moored(c,boat);
  if(action==='boat-next' || action==='boat-first') {
    const index=action==='boat-first'?0:channel+1;
    if(!landings[channel] || !channels[index]) return fail('先把这一段划完。');
    run.channel=index;
    run.log='';
    return moved();
  }
  if(action==='boat-reset' && log) {
    run.log='';
    return moved('小艇回到了出发点。');
  }
  if(done) return fail('小艇已经靠岸。');
  if(action==='boat-undo' && log) {
    run.log=log.slice(0,-1);
    return moved();
  }
  const d=strokes.findIndex(dir=>action==='boat-'+dir);
  if(d<0) return fail('还没划出第一桨。');
  const {boat:next,wake}=glide(c,boat,d);
  if(wake.length===1) return fail('这里撑不开桨，换个方向。');
  run.log+=d;
  if(!moored(c,next)) return moved(next.at===c.dock?'还有遗漏，接齐再靠岸。':
    next.aboard!==boat.aboard?'接到了！':next.bottle && !boat.bottle?'捞到了漂流瓶。靠岸后拆开。':'');
  const old=landings[channel],found=next.bottle && !old?.bottle;
  if(found) s.player.gold++;
  landings[channel]={event:old?.event ?? event,best:Math.min(old?.best ?? Infinity,run.log.length),bottle:next.bottle || !!old?.bottle};
  if(old && !found) return moved('顺利靠岸。最佳成绩 '+landings[channel].best+' 桨。');
  const previous=old ?? landings[channel-1];
  const landed=['救起了名叫“船长”的母鸡。它跟上了你。','把两只雏鸡送回鸡舍。','把送面包的托比救上岸。','捞齐了铜铃的两块碎片，托比把它修好了。'];
  return {changed:true,category:old?'find':'quest',text:c.name+' · '+(old?'':landed[channel])+
    (found?'瓶里藏了 1 枚金币。'+c.note:''),
    detail:{kind:'frontier_action',targetIds:channel>=2?[at,white.toby]:[at],causeEventIds:previous?[previous.event]:[],
      payload:{action:old?'boat-bottle':'boat-land-'+channel}}};
}
