import {distance,same,type Point,type RegionCatalog} from '../../content/seed/regions';
import {bellRopeTile} from '../../content/seed/white-maps';
import {abilities,type AbilityId} from '../contracts/abilities';
import {freshWarden,wardenRule,wardenSecondPhase,white,type CombatPresentation,type WhiteAction,type WhiteOpening} from '../contracts/whitebriar';
import type {EventDetail} from '../contracts/observation';
import {inscriptionBody,inscriptionRecordId} from './readings';
import {eventIdAt} from './events';
import {applyPlayerDamage,clearBrace,damageText,rowanWall} from './abilities';
import {landingTiles,straightTiles} from './encounters';
import type {World} from './store';

type Pose=WhiteOpening['boss']['pose'];
type Cue=NonNullable<WhiteOpening['event']>['kind'];
export type WhiteResult={text:string;category?:'quest'|'find'|'battle'|'rest';detail?:EventDetail;changed:boolean;presentation?:CombatPresentation[]};
export const gateOrder='“国王留下的命令：谁都不准出关！谁敢闯过去，就当成逃跑的士兵！”';
export const gateRelease='“封关的命令撤销。现在可以过关了。”';
const wardenAt={x:19,y:11};
const wardenRange=6;
const wardenAttacks={windup:'warden_slam',shock:'landing_shock',echo:'warden_echo'} as const;
const wardenWinding=(pose:Pose):pose is keyof typeof wardenAttacks=>Object.hasOwn(wardenAttacks,pose);
const tile=({x,y}:Point):Point=>({x,y});
const attackId=(s:World)=>s.branchId+':attack:'+(s.stateRevision+1);
function direction(from:Point,to:Point) {
  return Math.abs(to.x-from.x)>=Math.abs(to.y-from.y) ? (to.x<from.x?'left':'right') : (to.y<from.y?'up':'down');
}
function attack(p:World['player'],attackKind:Extract<CombatPresentation,{kind:'attack'}>['attackKind'],
  sourceId:string,sourceTile:Point,aim:Point,phase:'telegraph'|'resolve'='resolve',dangerTiles:Point[]=[]):
  Extract<CombatPresentation,{kind:'attack'}> {
  return {kind:'attack',regionId:p.region,attackKind,phase,sourceId,sourceTile:tile(sourceTile),
    facing:direction(sourceTile,aim),dangerTiles:dangerTiles.map(tile),impactTile:tile(aim),outcomes:[]};
}
export const villageClear=(w:WhiteOpening)=>w.alarm && w.soldiers.every(s=>s.hp===0);
export function wardenEngaged(s:World) {
  const w=s.whitebriar;
  return !!w && s.player.region===white.pass && !w.victory &&
    (w.boss.pose!=='idle' || distance(s.player,wardenAt)<=wardenRange);
}
export const wardenOpenForCounter=(boss:WhiteOpening['boss'])=>boss.pose==='stunned' && !boss.struck;
export function wardenCombatHint(boss:WhiteOpening['boss'],attackKey?:string) {
  const combo=boss.rulesVersion===2 && wardenSecondPhase(boss);
  switch(boss.pose) {
    case 'windup': return '重锤，横移离开锤印。';
    case 'shock': return '跑出有圆点的震击范围。 格挡挡不住震击。';
    case 'combo': return '还有一锤。先看下一排锤印。';
    case 'echo': return combo?'第二锤，横移离开锤印。':'走到锤印的侧面。';
    case 'impact': return '守门人正在收招。';
    case 'stunned': return boss.struck?'留意下一招。':
      (boss.bellOpening?'军钟让守门人停手了。':'锤头卡住了。')+
      (attackKey?'靠近守门人，按 '+attackKey+' 反击。':'靠近守门人，挥剑反击。');
    case 'idle': return combo?'守门人会先震地，接着再打一锤。':'留意地上的标记。';
    case 'kneel': return '';
  }
}
export const wardenBellAvailable=(w:WhiteOpening)=>!w.boss.bellUsed && (w.boss.rulesVersion===2 || !w.bellEvent);
export const wardenBellTiming=(w:WhiteOpening)=>wardenSecondPhase(w.boss) && wardenWinding(w.boss.pose);
export const canPullWardenBell=(w:WhiteOpening)=>!w.victory && w.inscription && !!w.ropeTraceEvent &&
  wardenBellAvailable(w) && wardenBellTiming(w);
export const canDiscussBread=(w:WhiteOpening)=>!w.victory && (!w.alarm || villageClear(w));
export function breadPlacement(w:WhiteOpening) {
  const to=w.breadSack?.decision?.to;
  if(to==='village') return w.victory?'shared':'inn';
  if(w.victory) return 'on-wagon';
  return to==='old-post'?'packed':'shelf';
}
export function returnedBaker(s:World) {
  const edits=s.edits;
  if(!edits) return;
  return Object.entries(edits.evidence).find(([id,proof])=>id.endsWith('/post-baker') && edits.people[proof.at]?.region===white.village)?.[1];
}
const feedback=(w:WhiteOpening,kind:Cue)=>{w.event={id:(w.event?.id ?? 0)+1,kind};};
function notice(text:string):WhiteResult {return {changed:false,text};}
function fact(action:string,text:string,targets:string[],causes:string[]=[]):WhiteResult {
  return {changed:true,text,category:'quest',detail:{kind:'frontier_action',targetIds:targets,causeEventIds:causes,payload:{action}}};
}
export function whiteBattle(state:World) {
  const w=state.whitebriar,region=state.player.region;
  if(!w || region!==white.village && region!==white.pass) return;
  const foes:{id:string;name:string;x:number;y:number;hp:number;maxHp:number;pose:Pose;boss:boolean}[]=[];
  if(region===white.village && w.alarm) w.soldiers.forEach((s,i)=>{
    if(s.hp) foes.push({...s,id:white.soldiers[i],name:'残甲兵',maxHp:2,pose:'idle',boss:false});
  });
  if(region===white.pass) foes.push({...wardenAt,id:white.warden,name:'旧王守门人',hp:w.boss.hp,maxHp:wardenRule(w.boss).maxHp,pose:w.boss.pose,boss:true});
  const danger=region===white.pass?w.boss.targets:w.soldiers.flatMap(s=>s.hp && s.aim?[s.aim]:[]);
  return {foes,danger,event:w.event,gateOpen:!!w.victory};
}
export function soundAlarm(next:World):WhiteResult {
  const w=next.whitebriar!;
  if(w.alarm) return notice('村东的警钟已经响过。');
  if(w.interview) delete w.interview.farewell;
  w.alarm=true; feedback(w,'bell');
  return {...fact('alarm','车上的通行印亮了一下，关里随即响起一声重钟。马车猛地停住。'+gateOrder+' 洛安扶着肩退回来，两副会动的盔甲已经冲进村口。去旅店找玛菈拿剑。',[white.wagon,white.rowan,white.warden]),
    presentation:[{kind:'alarm',regionId:next.player.region,tile:{x:23,y:10},text:'村东受袭。回旅店找玛菈拿剑。'}]};
}
export function openingAction(next:World,action:WhiteAction,at:string):WhiteResult {
  const w=next.whitebriar!,p=next.player;
  if(action==='sword' && at===white.mara && w.alarm && !w.sword) {
    w.sword=true;
    return fact(action,'玛菈闩好旅店的门，从柜台下抽出短剑和一包伤药。她把剑柄递给你：“握紧。伤药也带上，受伤了就用。门口交给我。”',[white.mara]);
  }
  const bread=w.breadSack;
  if(action==='bread-find' && at===white.breadSack && !w.victory && !bread?.foundEvent) {
    (w.breadSack ??= {}).foundEvent=eventIdAt(next,next.eventSeq+1);
    return {...fact(action,'布袋是空的，袋底还粘着新鲜的面粉。袋口的纸条画着一条红线，旁边写着“玛菈的第一炉面包，送老驿站，钱未付”。',[at]),category:'find'};
  }
  if(action==='bread-shelf' && at===white.breadShelf && breadPlacement(w)==='shelf' && !w.breadShelfSeenEvent) {
    w.breadShelfSeenEvent=eventIdAt(next,next.eventSeq+1);
    return {...fact(action,'木架上的面包还温着。盘边的木签上画了一条红线，写着“第一炉”。',[at]),category:'find'};
  }
  if((action==='bread-ask' || action==='bread-ask-missing') && at===white.mara && canDiscussBread(w) && !bread?.decision &&
    !bread?.testimonyEvent && (action==='bread-ask' || bread?.foundEvent)) {
    (w.breadSack ??= {}).testimonyEvent=eventIdAt(next,next.eventSeq+1);
    const answer=action==='bread-ask-missing'?'“第一炉一块也没少。':'“还没装呢。';
    const statement=bread?.foundEvent?'托比先拿走布袋，准是把它落在路上了。':'托比先拿走布袋，到现在也没回来装。';
    return {...fact('bread-ask',answer+statement+'架上那炉有红线的，本来要给老驿站。你要是得空，帮我拿个主意？”',
      [at,...(bread?.foundEvent?[white.breadSack]:[]),...(w.breadShelfSeenEvent?[white.breadShelf]:[])],
      [bread?.foundEvent,w.breadShelfSeenEvent].filter((id):id is string=>!!id)),category:'find'};
  }
  if((action==='bread-village' || action==='bread-old-post') && at===white.mara && canDiscussBread(w) && bread && !bread.decision) {
    const local=action==='bread-village';
    bread.decision={to:local?'village':'old-post',eventId:eventIdAt(next,next.eventSeq+1)};
    return fact(action,local?
      '玛菈用炭笔在账本上改了这炉的去向，把面包挪到柜台下：“先给守村和避难的人分，给你也留一份。”':
      '玛菈把面包装进干净的木匣，贴上新货签：“老驿站的人正在修屋顶，他们那边还烤不了面包。关门一开，我就叫车夫来装。”',
    [white.mara,...(bread.foundEvent?[white.breadSack]:[]),white.wagon],
    [bread.foundEvent,bread.testimonyEvent,w.breadShelfSeenEvent].filter((id):id is string=>!!id));
  }
  if(action==='bread-receipt' && bread?.decision && !bread.receiptEvent && w.victory) {
    const local=bread.decision.to==='village';
    if(at===(local?white.mara:white.wagon)) {
      bread.receiptEvent=eventIdAt(next,next.eventSeq+1);
      if(local) p.bag.grain++;
      return fact(action,local?
        '门边两个人已经吃上了。玛菈把包好的那份递给你。你收下一份口粮。':
        '车夫掀开油布给你看。玛菈的木匣扎在车上，纸条上写着“送到老驿站，第一炉面包一盒”。老驿站的修屋匠在马车北边，他特意赶来接货。',
      [at,...(bread.foundEvent?[white.breadSack]:[])],[bread.decision.eventId,w.victory]);
    }
  }
  if(action==='bread-followup' && w.victory && bread?.decision && !bread.followup) {
    const local=bread.decision.to==='village';
    if(at===(local?white.breadNeighbor:white.postReceiver) && (local || bread.receiptEvent)) {
      bread.followup=eventIdAt(next,next.eventSeq+1);
      return fact(action,local?
        '阿禾掰开面包，让出门边的椅子：“多亏你说了那句话。我常走河边那条旧路。沿旅店门前的路往西，到桥东头朝南看，路桩还在。”':
        '修屋匠抱着面包匣：“我师父以前在断旗关收货。我过来时，又见到了他的货签。靠关门的南侧，墙脚下就是。想知道老驿站还用哪条路，就看看那张签。”',
      [at],[bread.receiptEvent ?? bread.decision.eventId]);
    }
  }
  if(action==='bread-inspect' && bread?.followup && !bread.inspected) {
    const local=bread.decision?.to==='village';
    if(at===(local?white.villageTrail:white.postTag)) {
      bread.inspected=eventIdAt(next,next.eventSeq+1);
      return {...fact(action,local?
        '离桥不远的路桩上，阿禾刷白了两道旧刻痕。桩背还留着一行小字：“水涨时走村道，等水退了，再沿河去晒场。”':
        '货签下压着一张小纸。上面画了两条路。车货顺王道走，修屋的人从断旗关离开后，沿着低处的石墙抄近路。',[at],[bread.followup]),category:'find'};
    }
  }
  if((action==='keep' || action==='give') && at===white.rowan && villageClear(w) && !w.victory && w.medicine==='undecided' && !w.used) {
    w.medicine=action==='keep'?'kept':'given';w.guardEvent=next.branchId+':'+(next.eventSeq+1);
    return fact(action,action==='give'?'你替洛安绑紧肩膀。他试了试手臂：“我能走城墙那条梯子。等你打裂守门人的胸甲，我敲一次钟，让它停手。”':'你把伤药放回背包。洛安替你扣紧背带：“受伤了就用，别逞强。”',[white.rowan]);
  }
  if(action==='use' && w.sword && !w.used && w.medicine!=='given' && p.hp<6) {
    const old=p.hp; w.medicine='kept';w.used=true;p.hp=Math.min(6,p.hp+4);
    return {...fact(action,'你用掉随身伤药，恢复 '+(p.hp-old)+' 点体力。',[white.mara]),category:'rest'};
  }
  if(action==='read' && at===white.inscription && !w.inscription) {
    w.inscription=true;
    return {...fact(action,inscriptionBody.join(''),[at]),category:'find'};
  }
  if(action==='rope-trace' && at===white.ropeTrace && !w.ropeTraceEvent) {
    w.ropeTraceEvent=eventIdAt(next,next.eventSeq+1);
    return {...fact(action,'绳结被磨得发亮，旁边的木轮刻着一道红斜纹。绳子从木轮绕出去，沿村东的石墙通向断旗关。',[at]),category:'find'};
  }
  if(action==='bell-rope' && at===white.bellRope && p.region===white.pass && !w.victory) {
    if(!w.inscription || !w.ropeTraceEvent) return notice('手边这根绳子通到墙上。你还不知道拉动它会发生什么。');
    if(!wardenBellAvailable(w)) return notice('这次交手已经用过军钟。');
    if(!canPullWardenBell(w)) return notice('等它胸甲裂开、地上又出现攻击标记时再拉。');
    return ringBell(next,false);
  }
  if(action==='rowan-followup' && at===white.rowan && w.victory && w.medicine==='given' && !w.rowanFollowup) {
    w.rowanFollowup=eventIdAt(next,next.eventSeq+1);
    return fact(action,'洛安松了松肩带：“你给的药让我能抬起这只手。西北边墙脚下有我的巡关笔记。我把避风歇脚的地方都记在上面了。你可以去看看。”',[at],[w.guardEvent,w.victory].filter((v):v is string=>!!v));
  }
  if(action==='rowan-note' && at===white.rowanNote && w.rowanFollowup && !w.rowanNote) {
    w.rowanNote=eventIdAt(next,next.eventSeq+1);
    return {...fact(action,'洛安在图上圈出了断旗关西口的背风处。他写道：“从村里进关，过路口别急着往东。退到断旗下，石墙挡风，伤口可以在那里重新包扎。”',[at],[w.rowanFollowup]),category:'find'};
  }
  if(at===white.rowan && w.victory && !next.abilities?.learned) {
    const id:AbilityId|undefined=action==='try-quick-step' || action==='learn-quick-step'?'ability/quick-step':
      action==='try-brace' || action==='learn-brace'?'ability/brace':undefined;
    if(id) {
      if(action==='try-quick-step' || action==='try-brace') {
        next.abilities={version:1,trial:id};
        return {changed:true,text:id==='ability/quick-step'?'在洛安身边试一次侧步。保持方向，按招式键。':'朝向洛安，按招式键。他会举起木剑，再轻轻碰一下你的护手。'};
      }
      next.abilities={version:1,learned:id};
      return fact(action,'洛安确认你学会了'+abilities[id].name+'。这项招式可以带到下一站。',[at,id],[w.victory]);
    }
  }
  if(action==='seal' && at===white.seal && !w.seal) {
    w.seal=true;next.player.bag.grain++;
    return {...fact(action,'断旗下面有一份干粮。封蜡上的王冠与伊芙带回的通行印相同。你收起干粮。',[at]),category:'find',presentation:[{kind:'rune',regionId:p.region,tile:tile(p)}]};
  }
  if(action==='later' && (at===white.ivy || at===white.gate && w.victory) && !w.destination && !w.deferred && (!w.alarm || villageClear(w))) {
    const interview=w.interview ??= {version:1};
    delete interview.draft;
    interview.farewell=true;
    w.deferred=true;
    return fact(action,'你暂缓选第一站。等想好了，可以找伊芙，也可以到关门处写路引。',[at]);
  }
  return notice('眼下用不上这个动作。');
}
function ringBell(next:World,assisted:boolean):WhiteResult {
  const w=next.whitebriar!,p=next.player,b=w.boss;
  const causes=assisted?[w.guardEvent]:[w.ropeTraceEvent,next.readingRecords?.[inscriptionRecordId]?.eventId];
  const source=assisted?white.rowan:white.bellRope;
  const first=!w.bellEvent;
  const bell={eventId:eventIdAt(next,next.eventSeq+1),by:assisted?'rowan' as const:'player' as const};
  if(first) w.bellEvent=bell.eventId;
  else causes.push(w.bellEvent);
  Object.assign(b,{bellUsed:true,bell,bellOpening:true,pose:'stunned',ticks:4,struck:false,targets:[]});
  delete b.actionId;delete b.aim;
  feedback(w,'bell');
  return {changed:true,category:'battle',text:assisted?
    '洛安在墙上敲响军钟。守门人放下重锤，你可以趁现在反击。':'你拉响了军钟。守门人听到旧军令的信号，放下重锤。现在可以反击。',
    presentation:[{kind:'bell',regionId:p.region,tile:assisted?rowanWall:bellRopeTile},
      {kind:'opening',regionId:p.region,tile:wardenAt,text:'军钟让守门人停手了，可以反击。'}],
    detail:{kind:'frontier_action',targetIds:[source,white.warden],causeEventIds:causes.filter((v):v is string=>!!v),
      payload:{action:first?'bell':'bell-retry'}}};
}
function damage(next:World,amount:number,foe:string,strike:Extract<CombatPresentation,{kind:'attack'}>):WhiteResult {
  const w=next.whitebriar!,p=next.player,region=p.region;
  const {before,damage,rescued,guarded}=applyPlayerDamage(next,amount,
    strike.attackKind==='landing_shock'?undefined:direction(p,strike.sourceTile));
  strike.outcomes.push({targetId:'player',targetTile:tile(p),result:guarded?'blocked':'hit',damage,rescued});
  const attackName=strike.attackKind==='landing_shock'?'脚下的震击':strike.attackKind==='warden_echo'?'第二锤':
    foe===white.warden?'重锤':'残甲兵的剑';
  let text=damageText(attackName,damage,guarded);
  if(rescued) {
    if(region===white.pass) {
      const old=w.boss,version=old.rulesVersion ?? 1;
      Object.assign(p,{x:version===2?13:3,y:12,hp:6,facing:'right'});
      w.boss=freshWarden(version);
      if(version===1) {
        w.boss.bellUsed=old.bellUsed;
        if(old.bell) w.boss.bell=old.bell;
      }
      else clearBrace(next);
      text+=' 你退回关内西侧，包扎好伤口。走近守门人就能重试。';
      if(w.medicine!=='given') {
        if(w.used && version===2) text+=' 伤药也补回来了。';
        w.used=false;
      }
    } else {
      Object.assign(p,{x:8,y:12,hp:6,facing:'right'});
      w.soldiers.forEach(s=>{delete s.aim;delete s.actionId;});
      text='玛菈拉你回旅店门边，重新扎紧了伤口。';
    }
  }
  if(foe!==white.warden) feedback(w,'hurt');
  return {changed:true,text,category:'battle',presentation:[strike],detail:{kind:'combat_resolved',actorId:foe,targetIds:['player',region],
    payload:{hpBefore:before,hpAfter:p.hp,rescued}}};
}
export function whiteStrike(next:World,id?:string):WhiteResult {
  const w=next.whitebriar!,p=next.player;
  if(!w.sword) return notice('玛菈在旅店门边，她那里有一把短剑。');
  const foe=whiteBattle(next)?.foes.find(f=>f.hp && (!id || f.id===id) && distance(f,p)===1);
  const slash=attack(p,'player_slash','player',p,foe ?? p);
  slash.actionId=attackId(next);
  if(!foe) {
    slash.facing=p.facing;delete slash.impactTile;
    return {...notice('短剑挥空了。'),presentation:[slash]};
  }
  p.facing=slash.facing;
  if(foe.boss && !wardenOpenForCounter(w.boss)) {
    slash.outcomes.push({targetId:foe.id,targetTile:tile(foe),result:'blocked'});
    const chain=w.boss.rulesVersion===2 && wardenSecondPhase(w.boss) && ['shock','combo','echo'].includes(w.boss.pose);
    return {...notice('短剑被胸甲弹开。'+(chain?'守门人还有一锤。':'')),presentation:[slash]};
  }
  const presentation:CombatPresentation[]=[slash];
  const target=foe.boss?w.boss:w.soldiers[white.soldiers.findIndex(k=>k===foe.id)];
  const from=target.hp;target.hp=Math.max(0,target.hp-2);
  slash.outcomes.push({targetId:foe.id,targetTile:tile(foe),result:'hit',damage:from-target.hp});
  const detail:EventDetail={kind:'combat_resolved',targetIds:[foe.id,p.region],payload:{hpBefore:from,hpAfter:target.hp,rescued:false}};
  let text=foe.boss?(w.boss.bellOpening?'你趁守门人放下重锤，击碎一枚护甲钉。':'你从卡住的锤边切入，击碎一枚护甲钉。'):
    '两片残甲撞在石路上，散成一堆铁片。';
  feedback(w,'hit');
  if(foe.boss) {
    const b=w.boss,phaseHp=wardenRule(b).phaseHp;
    b.struck=true;
    if(b.rulesVersion===2 && b.phase==='opening') b.phase='first';
    if(!target.hp) {
      w.victory=eventIdAt(next,next.eventSeq+1);b.pose='kneel';b.targets=[];delete b.bellOpening;
      const bell=b.bell?.eventId ?? (b.bellUsed?w.bellEvent:undefined);
      detail.targetIds.push(white.gate);detail.causeEventIds=[w.guardEvent,bell].filter((v):v is string=>!!v);
      presentation.push({kind:'victory',regionId:p.region,tile:{x:23,y:12},text:'关门开了。去见洛安，或按自己的打算出发。'});
      feedback(w,'victory');text=''+gateRelease+' 守门人身上最后一个发光的记号熄了。它单膝跪下，两扇大门向内敞开。伊芙把盖过章的通行证交给你。';
    } else if(from>phaseHp && target.hp<=phaseHp) {
      if(b.rulesVersion===2) b.phase='second';
      presentation.push({kind:'phase',regionId:p.region,tile:wardenAt});
      feedback(w,'phase');
      text=b.rulesVersion===2?'胸甲裂开了，守门人换了招。':'胸甲裂开了，紫光从锤柄亮到肩头。';
      if(w.medicine==='given' && wardenBellAvailable(w)) text+='洛安在墙上握住了钟绳。';
    }
  } else if(villageClear(w)) text+=' 村口安静下来。伊芙扶正车轮，洛安靠着墙喘气。';
  return {changed:true,category:'battle',text,detail,presentation};
}
function warnWarden(next:World,catalog:RegionCatalog,pose:keyof typeof wardenAttacks):WhiteResult {
  const p=next.player,b=next.whitebriar!.boss;
  b.pose=pose;b.ticks=2;
  b.targets=pose==='shock'?landingTiles(p,p.region,catalog):straightTiles(wardenAt,p,wardenRange);
  if(b.rulesVersion===2 && pose!=='shock') {
    const wall=b.targets.findIndex(t=>!catalog.walkable(p.region,t));
    if(wall>=0) b.targets=b.targets.slice(0,wall);
  }
  b.aim=tile(b.targets[0] ?? p);b.facing=direction(wardenAt,b.aim);
  b.actionId=attackId(next);
  return {changed:true,text:'',
    presentation:[{...attack(p,wardenAttacks[pose],white.warden,wardenAt,b.aim,'telegraph',b.targets),actionId:b.actionId}]};
}
export function whiteTurn(next:World,catalog:RegionCatalog):WhiteResult {
  const w=next.whitebriar!,p=next.player,b=w.boss;
  const idle={changed:false,text:''},moved={changed:true,text:''};
  if(p.region===white.village && w.alarm && w.sword) {
    for(const [i,s] of w.soldiers.entries()) if(s.hp && (s.aim || distance(p,s)<=6)) {
      const id=white.soldiers[i],actionId=s.actionId;
      if(s.aim) {
        const aim=s.aim;delete s.aim;delete s.actionId;
        const strike={...attack(p,'soldier_slash',id,s,aim,'resolve',[aim]),actionId};
        if(same(p,aim)) return damage(next,1,id,strike);
        strike.outcomes.push({targetId:'player',targetTile:tile(p),result:'evaded'});
        return {...moved,presentation:[strike]};
      }
      if(distance(p,s)===1) {
        s.aim=tile(p);s.actionId=attackId(next);
        return {...moved,presentation:[{...attack(p,'soldier_slash',id,s,s.aim,'telegraph',[s.aim]),actionId:s.actionId}]};
      }
      if(i===0 || w.soldiers[0].hp>0 && distance(p,s)>2) continue;
      const step=catalog.route(p.region,s,q=>distance(p,q)===1,w.soldiers.filter(other=>other!==s && other.hp>0))?.[0];
      if(step) {Object.assign(s,step);return moved;}
    }
    return idle;
  }
  if(!wardenEngaged(next)) return idle;
  if(b.pose==='idle') {
    if(b.rulesVersion===2 && wardenSecondPhase(b)) return warnWarden(next,catalog,'shock');
    if(b.rulesVersion!==2 && w.medicine==='given' && wardenSecondPhase(b) && wardenBellAvailable(w)) return ringBell(next,true);
    const countered=b.rulesVersion===2?b.phase==='first':b.hp<wardenRule(b).maxHp;
    const shock=countered && (b.nextPattern ?? 'shock')==='shock';
    b.nextPattern=shock?'slam':'shock';
    return warnWarden(next,catalog,shock?'shock':'windup');
  }
  if(--b.ticks>0) return moved;
  if(b.pose==='combo') {
    if(w.medicine==='given' && wardenBellAvailable(w)) return ringBell(next,true);
    return warnWarden(next,catalog,'echo');
  }
  if(wardenWinding(b.pose)) {
    const echo=b.pose==='echo',shock=b.pose==='shock',impactTile=b.aim ?? b.targets[0],hit=b.targets.some(t=>same(t,p));
    const strike=attack(p,wardenAttacks[b.pose],white.warden,wardenAt,impactTile ?? p,'resolve',b.targets);
    strike.actionId=b.actionId;delete b.actionId;delete b.aim;
    if(b.rulesVersion===2 && b.phase==='second' && shock) b.pose='combo';
    else b.pose='impact';
    b.ticks=1;b.targets=[];b.struck=false;feedback(w,echo || shock?'echo':'impact');
    if(hit) return damage(next,2,white.warden,strike);
    strike.outcomes.push({targetId:'player',targetTile:tile(p),result:'evaded'});
    w.evaded=true;
    return {changed:true,presentation:[strike],text:shock?'你跑出了圆点范围，震击落在空地上。':echo?'你让开了第二锤。':'你让开了锤头。重锤落在地上。',category:'battle',
      detail:{kind:'combat_evaded',targetIds:[white.warden,white.pass],payload:{region:white.pass,tile:impactTile}}};
  }
  if(b.pose==='impact') {
    b.pose='stunned';b.ticks=3;b.struck=false;
    return {...moved,presentation:[{kind:'opening',regionId:p.region,tile:wardenAt}]};
  }
  b.pose='idle';b.ticks=0;b.targets=[];delete b.bellOpening;return moved;
}
