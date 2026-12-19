import {displayedClue} from './displayed-clue';
import {river} from '../../content/seed/water-day';
import {FERRY_DOCK,HEIGHT,ROAD_LOOKOUT,SUPPLIES,WIDTH,type RegionCatalog} from '../../content/seed/regions';
import type {WaterDay} from '../contracts/water-day';
import {episodeChoiceProblem,episodeEntries,episodesForQuestion,eventPlace,experiences,gateDeparture} from './episodes';
import {elderDetail,elderRoutes} from '../contracts/story';
import {episodeState,reachArea} from '../contracts/episode';
import {departure,knownGeography,routeTo,type MapMarker} from './navigation';
import {offerableErrand,reportableErrand,sceneErrand,type World} from './store';
import {white} from '../contracts/whitebriar';
import {vale} from '../contracts/moon-vale';
import {valeLead,valeGoal,findSpot} from './moon-vale';
import {caches} from '../contracts/bridge-run';
import {abilities} from '../contracts/abilities';
import {rowanCanTeach} from './abilities';
import {canDiscussBread,canPreparePass,canPullWardenBell,villageClear,wardenBellAvailable,wardenCombatHint,wardenEngaged,whiteBattle} from './whitebriar';
import {localEncounters} from './encounters';
import {resolveRoad} from '../contracts/connections';
import {whitePlaceNames} from './white-place-names';
import {canTravel} from './caravan';
import {canGuideOpeningActivity,firstStopSite} from './opening-interview';
import {arrivalTopic} from './topics';
import {instrumentJob,fieldTrial,validTrialMoves} from '../contracts/field-trial';
import {windowRhythm} from '../contracts/window-rhythm';
import {memories} from './river-lights';

export type Goal = {id:string;title:string;area:string;target?:string;text:string;hint?:string;done:boolean;declined?:boolean};
export function availableActivities(s:World,catalog:RegionCatalog,excludePerson?:string) {
  const result:{id:string;title:string;action:string}[]=[];
  const geo=knownGeography(s,catalog);
  // The nearest offer can be beyond the old three-item cutoff. Keep authored
  // order within each group and prefer actions in the current scene.
  const here=(g:Goal)=>Number(g.area===s.player.region);
  for(const g of goals(s,catalog).sort((a,b)=>here(b)-here(a))) {
    if(g.done || g.declined || excludePerson && g.target===excludePerson || g.id==='seed/white/wish' || g.id===s.whitebriar?.destination?.eventId) continue;
    const view=describeGoal(s,catalog,g,geo);
    if(!view.reachable || view.waiting || view.ended) continue;
    result.push({id:g.id,title:g.title,action:view.action});
    if(result.length===3) break;
  }
  return result;
}

function channelInquiry(d:WaterDay,region:string,catalog:RegionCatalog):Goal {
  const clues=d.clues;
  const hint=(target:string,text:string):Goal=>({id:'seed/goals/channel',title:'昨夜的水往哪边走？',
    area:catalog.locate(target)!.region.id,target,text,done:!!clues['north-track']});
  if(clues['north-track']) return hint(region==='road'?ROAD_LOOKOUT:river.survey,
    '你认出了脚夫绕过积水的山路。北驿望台和林地界桩各有一处北坡入口。');
  if(region==='woods' && (clues.compared || clues['cargo-route'])) return hint(river.survey,clues['tow-knot']?
    '低岸的深痕是拖木留下的。界桩东北的碎石上，还留着另一道浅辙。':'林地北坡界桩东北是碎石浅辙，西南靠渠有道深痕。去现场看看是哪种东西压出来的。');
  if(clues['cargo-route']) return hint(ROAD_LOOKOUT,
    '拿货签去北驿东边的望台。望台正北有碎石浅辙，西南低岸有拖痕。林地界桩旁也能查到。');
  if(clues.compared) return hint(river.survey,'水尺与石缝里的麦壳对上了。去林地北坡界桩，找水线以上的车辙。');
  if(!clues['town-mark']) {
    if(clues['cargo-mark']) return hint(river.ruler,'货签画着一条绕山的路。回镇对照井西水尺，看哪条路昨夜被淹了。');
    if(clues['silt-mark']) return hint(river.ruler,'石缝里的麦壳朝着山。回镇看看井西水尺两面的泥线。');
    if(region==='road') return hint(river.freight,'北驿货台压着昨夜的旧货签，可以从脚夫走过的路查起。');
    return hint(river.ruler,'先去井西看看水尺两面的泥线。');
  }
  if(clues['cargo-mark'] && (region==='road' || !clues['silt-mark'])) return hint(region==='town'?river.ruler:river.freight,
    '已经看过水尺和货签。可以在北驿货台或镇上水尺旁摊开货签，对照两处的泥色。');
  if(clues['silt-mark']) return hint(region==='town'?river.ruler:river.silt,'已经看过两处水痕。把水尺泥线和石缝里的麦壳放在一起比较。');
  return hint(region==='road'?river.freight:river.silt,'水尺留有倒灌的痕迹。可以去林地查石缝，也可以在北驿货台翻旧货签。');
}

export function goals(s:World,catalog:RegionCatalog):Goal[] {
  const d=s.waterDay, result:Goal[]=[];
  const w=s.whitebriar;
  if(w) {
    const seed=(id:string,title:string,target:string,text:string,done=false)=>({id,title,target,area:catalog.locate(target)!.region.id,text,done});
    const fighting=wardenEngaged(s);
    if(!w.alarm) {
      if(w.interview?.farewell) result.push(seed('seed/white/chapter','出村前再说两句',white.ivy,w.destination?
        '听伊芙说完，收好第一站的路引。':'听伊芙说完，再回村里看看。'));
      else if(!w.destination) result.push(seed('seed/white/chapter','先定一个去处',white.ivy,'去村中找引路人伊芙，告诉她第一站想去哪儿。'));
      else if(s.caravan!=='join')result.push(seed('seed/white/chapter','商队或城门',white.ivy,'问伊芙能否跟商队出发，或选择留下守村。'));
    }
    else if(!w.sword) result.push(seed('seed/white/chapter','护住村口',white.mara,'玛菈守在旅店门口。她想请你带上剑和伤药，去赶走马车旁的两副残甲。'));
    else if(!villageClear(w)) result.push(seed('seed/white/chapter','护住村口',white.wagon,'两副会动的盔甲堵在村口。玛菈给了你一把短剑和一包伤药。'));
    else if(fighting) result.push({id:'seed/white/chapter',title:'打开断旗关',area:white.pass,
      text:'避开重锤。等锤头卡住，再近身出手。',done:false});
    else if(!w.victory) {
      const approach=w.passApproach;
      const wagon=s.player.region===white.village && !approach?.stampEvent && !s.facts.visited.includes(white.pass);
      if(wagon) result.push(seed('seed/white/chapter','残甲在追什么？',white.wagon,
        w.bridgeRun?.landings[2]?'可以查看车轮下的东西，或沿村东的路去断旗关。':
          '车轮下夹着东西。桥下有人喊救命！问问车夫，或直接往东闯关。'));
      else if(s.player.region===white.pass && !approach?.plan && canPreparePass(w,'screen')) {
        const target=!approach?.stampEvent?white.passCrank:w.inscription?white.passSignal:white.inscription;
        result.push(seed('seed/white/chapter','进入断旗关',target,target===white.passCrank?
          '守门人在路的东端。可以查看西侧的旧绞盘，再过去迎战。':target===white.inscription?
            '找找军令碑上有没有铜签的刻纹。也可以沿关道直接迎战。':'看看验印铃旁的两道窄槽。也可以直接迎战。'));
      } else result.push({id:'seed/white/chapter',title:'最后一道王命',area:white.pass,
        text:'沿村东的大路去断旗关。',done:false});
    }
    else result.push(seed('seed/white/chapter','断旗关已开',white.gate,'命令符文熄灭了。你带着通行路引，可以从敞开的关门出发。',true));
    if(w.victory && memories(s,catalog).length>=3 && catalog.locate(white.mara)) {
      result.push(seed('seed/white/lanterns','三盏归灯',white.mara,w.riverLight?
        '桥下的灯漂远了。有一盏跟着我上了路。':'玛菈留了三盏河灯，等你拿沿途的故事来换。',!!w.riverLight));
    }
    if((villageClear(w) || !w.alarm && s.pinnedGoal==='seed/white/wish') && !w.destination &&
        !s.activePackages.some(p=>p.anchorId===white.gate))
      result.push(seed('seed/white/wish','路引上的第一站',w.victory?white.gate:white.ivy,'告诉伊芙想去哪里，到了要做什么。'));
    if(w.destination) {
      const site=firstStopSite(s,catalog);
      const visited=!!site && s.facts.visited.includes(site.id);
      const step=visited?'你已持路引到过'+site.name+'。':site?(w.victory?'从关门出发，前往':s.caravan==='join'?'从伊芙处出发，前往':'在伊芙处选好路线后前往')+site.name+'。':
        '路引已托给伊芙。回音送到时，可以向她或关门处打听。';
      result.push({...seed('seed/white/wish','路引上的第一站',w.victory?white.gate:white.ivy,w.destination.words,visited),
        ...(site && canTravel(s) && {area:site.id,target:undefined}),hint:step});
    }
    const bread=w.breadSack;
    const learned=s.abilities?.learned;
    if(catalog.locate(white.watchSignals)) result.push(seed(white.watchSignals,'关墙上的回号',white.watchSignals,
      w.watchSignals?.deliveryEvent?'背篓人进了关，药车也把药送到了墙根。':w.watchSignals?.entryEvent?
        '背篓人已经进关。可以去旧号台给药车指路。':'石棚里有人朝城门挥旗。可以去城门内侧偏南的旧号台回号。',!!w.watchSignals?.deliveryEvent));
    if(catalog.locate(white.saddle)) result.push(seed(white.saddle,'替粮仓配平驮架',white.saddle,
      w.packSaddle?.completedEvent?'货装稳了，你收下了一份口粮。':'去村南粮仓前，把货分到驮架两边，牵驴试走。',!!w.packSaddle?.completedEvent));
    if(w.victory && catalog.locate(vale.trail)) {
      const lead=valeLead(s);
      result.push(seed(vale.journey,valeGoal,lead.at,lead.text,!!w.vale?.bond));
    }
    const here=catalog.get(s.player.region),warm=findSpot(s,here);
    if(warm) result.push(seed(vale.footprint,'栗米的发现',warm.id,'青铃在响。去「'+displayedClue(here,warm,s.decisions).name+'」旁看看栗米找到了什么。'));
    const run=w.bridgeRun;
    if(run?.landings[0]) {
      const cache=caches[run.finds?.length ?? 0];
      result.push({id:'seed/white/patrol',title:'船长的私藏',area:white.village,
        text:cache?.clue ?? '巡队的蓝帽子回到了船长头上。',done:!cache});
    }
    if(catalog.locate(white.boat)) result.push(seed(white.boat,'桥下的船长',white.boat,
      run?.landings[2]?'托比和三只鸡都平安上岸了。':run?.landings[1]?'驾小艇进旧磨坊急弯，救起托比。':
        run?.landings[0]?'回到木桥下的小艇，接回两只雏鸡。':'到旅店西南的木桥边，划小艇去救落水的船长。',!!run?.landings[2]));
    if(run?.landings[2]) result.push(seed('seed/white/sunken-bell','沉铃湾的金光',run.landings[3]?white.toby:white.boat,
      run.bell?run.bell.to==='inn'?'旅店门口又响起了开饭铃。':'船长带着铜铃上路了。':
        run.landings[3]?'找岸边的托比，决定把铜铃挂在哪里。':'从木桥边划去沉铃湾，捞起两片铜铃。',!!run.bell));
    if(learned || rowanCanTeach(s)) result.push(seed('seed/white/ability','向洛安学招式',white.rowan,
      learned?'跟洛安学会了'+abilities[learned].name+'。':w.victory?'关门西北边能见到洛安。出发前可以试招，选一招学。':
        '村口安全了。马车西边的洛安愿意教你一招。可以先去试招，也可以直接进关。',!!learned));
    if(w.ropeTraceEvent || w.inscription || w.bellEvent) {
      const id='seed/white/bell',title='断旗关的旧军钟';
      const by=w.boss.bell?.by;
      if(!wardenBellAvailable(w)) result.push(seed(id,title,by==='rowan'?white.rowan:white.bellRope,
        (by==='rowan'?'洛安敲响了军钟。':by==='player'?'你拉响了军钟。':'军钟已经响过。')+'守门人听见钟声就放下了锤子。',true));
      else if(!w.ropeTraceEvent) result.push(seed(id,title,white.ropeTrace,
        '军令说听见停战钟就停止攻击。回村看看瞭望楼下的旧绳，找刻着斜纹的木轮。'));
      else if(!w.inscription) result.push(seed(id,title,white.inscription,
        '瞭望楼下的绳子通向断旗关。去读关里的旧军令，看看这根绳有什么用。'));
      else if(w.victory) result.push(seed(id,title,white.bellRope,w.bellEvent?
        '前一次交手时军钟响过。这次关门已经打开，墙上的绳子还在。':
        '旧绳连着关里的军钟，守门人听见钟声会停手。现在关门已经打开。',true));
      else result.push(seed(id,title,white.bellRope,
        '旧绳接着侧墙上的军钟。等守门人的胸甲裂开、地上再出现攻击标记时，就能拉响它。'));
    }
    if(bread || w.breadShelfSeenEvent) {
      const id='seed/white/bread',title='这炉面包给谁';
      if(!bread?.decision) {
        const evidence=bread?.foundEvent?white.breadSack:w.breadShelfSeenEvent?white.breadShelf:white.mara;
        result.push(seed(id,title,w.victory?evidence:white.mara,w.victory?
          '关门打开后，玛菈按原来的货单把这炉面包装上车。老驿站还没传来回信。':
          bread?.testimonyEvent?'玛菈说，托比还没来装第一炉面包。先把这一炉留给谁，可以和她商量。':
          bread?.foundEvent?'袋口纸条写着第一炉面包原本要送老驿站，那边还没付钱。可以看看旅店门边的面包架，或直接问玛菈。':
          '旅店门边的面包架上有一块画着红线的木签。可以问问玛菈这炉面包留给谁。',!!w.victory));
      }
      else if(bread.decision.to==='village') result.push(seed(id,title,white.mara,bread.receiptEvent?
        '玛菈在旅店分面包。你从她手里领走了一份口粮。':'玛菈把第一炉面包留给了村里，也给你留了一份。',!!bread.receiptEvent));
      else result.push(seed(id,title,white.wagon,bread.receiptEvent?
        '你亲眼看见装面包的木匣扎在马车上。纸条上写着“送到老驿站，第一炉面包一盒”。':w.victory?
        '关门打开后，车夫把面包装上马车。':'玛菈把第一炉面包装进一只木匣。',!!bread.receiptEvent));
      if(w.victory && bread?.decision?.to==='village' && bread.followup) result.push(seed('seed/white/bread-followup','阿禾说的旧路',white.villageTrail,
        '阿禾说，从旅店门前往西，到桥东头朝南看。',!!bread.inspected));
      if(w.victory && bread?.decision?.to==='old-post' && bread.followup) result.push(seed('seed/white/bread-followup','老驿站的旧货签',white.postTag,
        bread.postGiftEvent?'你拿走了修屋匠留的一株草药。':'修屋匠把草药压在关门南边的旧货签下。',!!bread.postGiftEvent));
    }
    if(w.rowanFollowup) result.push(seed('seed/white/rowan-note','洛安的巡关笔记',white.rowanNote,
      '洛安把巡关笔记留在关里西北边的墙脚下。',!!w.rowanNote));
  }
  for(const id of s.facts.visited) {
    for(const p of catalog.all[id]?.places ?? []) {
      if(!p.visitor || !p.text) continue;
      const done=!!s.readTopics?.[arrivalTopic(p)];
      if(!done || s.pinnedGoal===p.id) result.push({id:p.id,title:p.name+'来了',target:p.id,area:id,
        text:done?'你和'+p.name+'说过话了。':'去听听'+p.name+'想说什么。',done});
    }
  }
  if (d) {
    result.push(channelInquiry(d,s.player.region,catalog),
      {id:'seed/goals/supply',title:'谁在等这股水？',area:'town',target:river.gate,done:!!d.allocationEvent,
        text:d.allocationEvent?'三槽闸还能重新分水，出发的货担会按原单运送。':'谷生守着停转的磨轮，何青照看林地的苗畦。听听他们各自看见了什么。'});
    if (d.shipments.mill || d.shipments.nursery || d.shipments.carriers) {
      const loads=Object.values(d.shipments), delivered=loads.every(q=>q?.deliveredBy);
      result.push({id:'seed/goals/freight',title:'北驿收到了什么？',area:'road',target:river.freight,done:delivered,
        text:delivered?'货台上的账记着已到的粮和药。可以留下自用的份额，再与陶叔商量交换。':'看北驿货台的货签，与刚才出发的担子核对。'});
    }
    if(d.allocation!=='undecided' || d.clues['silt-mark'] || d.clues['tow-knot']) result.push({id:'seed/goals/crossing',title:'涨水后怎样过旧渠？',area:'woods',target:!d.bridge && d.clues['north-track']?river.survey:river.log,
      text:d.bridge?'杉木已搭稳，两岸之间有了落脚处。':d.clues['north-track']?'沿碎石上的车辙翻过北坡，就能绕开渠口的积水。':d.clues['tow-knot']?
        '低岸的桩眼留着回绳的穿法。可以到旧渠杉木旁，从侧面收绳搭桥。':'林地旧渠旁有一根套绳的杉木，北坡界桩东北也留有车辙。',
      done:d.bridge || !!d.clues['north-track']});
  }
  if(!w) result.push({id:'seed/supplies',title:'取回补给',area:s.quest.stage==='active' && s.player.bag.grain<SUPPLIES?'woods':'town',
    target:s.quest.stage==='active' && s.player.bag.grain<SUPPLIES?undefined:river.elder,done:s.quest.stage==='complete' || s.quest.stage==='declined',declined:s.quest.stage==='declined',
    text:s.quest.stage==='available'?'桑婆婆想请人带回三份粮食。':s.quest.stage==='complete'?'你已经决定了这批粮食的去向。':
      s.quest.stage==='declined'?'你跟桑婆婆说过这趟不收麦。以后若想帮忙，可以当面告诉她。':
      s.player.bag.grain<3?'镇东林地有野麦。带回三份后可以决定去向。':'把粮交给婆婆、带去出售或留作自己的口粮。'});
  if(catalog.locate(FERRY_DOCK) && catalog.locate(ROAD_LOOKOUT)) {
    const target=s.ferryErrand==='requested'?ROAD_LOOKOUT:FERRY_DOCK;
    result.push({id:'seed/watermark',title:'替阿芦看水痕',area:catalog.locate(target)!.region.id,target,done:s.ferryErrand==='paid',
      text:s.ferryErrand==='paid'?'阿芦听你说水退了，给了你三枚金币。':s.ferryErrand==='seen'?
        '望台下的石柱露出了第二道刻痕，浅船已经能过。':'阿芦想知道水退了多少，好决定能不能开船。'});
  }
  const entries=new Map(episodeEntries(s,catalog).map(e=>[e.id,e]));
  for(const e of experiences(s,catalog).reverse()) {
    const entry=entries.get(e.region.id), n=e.node;
    const rule=e.region.mechanic, module=e.module;
    if (rule && module && e.open && !e.declined) {
      const here=s.player.region===e.region.id;
      result.push({id:e.region.id,title:e.region.name,area:e.region.id,
        target:here?rule.objectId:undefined,done:e.completed,
        text:module.suspended ?? (e.completed?'你已经亲脚走过这里的踏脚处。':
          here?module.ui?.risk ?? '到渠边看水尺，试试两道闸的开度。':e.episode.site!.passage)});
      continue;
    }
    result.push({id:e.region.id,title:e.region.name,area:entry?.area ?? catalog.locate(e.episode.anchor)?.region.id ?? 'town',
      target:n?entry?.target:e.episode.anchor,
      text:entry?.text ?? (e.declined?'你已当面谢绝这件事。':e.past.at(-1)?.outcome ?? e.region.note),hint:entry?.hint,done:!n,declined:e.declined});
  }
  for(const r of Object.values(catalog.all)) if(r.story && (s.errands?.[r.id] || s.activePackages.some(ref=>ref.regionId===r.id))) {
    const stage=s.errands?.[r.id], q=r.story.errand;
    if(!stage) {
      const giver=catalog.locate(r.story.giverId);
      if(giver && offerableErrand(s,catalog,r.id)) result.push({id:r.id,title:q.title,area:giver.region.id,target:r.story.giverId,text:q.request,done:false});
      continue;
    }
    const target=stage==='found'?q.returnTo==='elder'?river.elder:q.returnTo==='merchant'?river.merchant:r.story.giverId:r.story.objectiveId;
    result.push({id:r.id,title:q.title,area:catalog.locate(target)?.region.id ?? r.id,target,
      text:stage==='done'?q.reply:stage==='found'?q.finding:q.request,done:stage==='done'});
  }
  if(!w && (s.elderLead || s.quest.stage==='complete')) {
    const site=s.activePackages.map(ref=>catalog.all[ref.regionId]).find(r=>r?.story && !s.facts.visited.includes(r.id));
    result.push({id:'seed/elder-news',title:site?site.name+'的船讯':typeof s.elderLead==='string'?elderRoutes[s.elderLead].subject:
      s.elderLead?'托婆婆打听的去处':'井边的约定',area:'town',target:site?FERRY_DOCK:river.elder,
      text:site?'去渡口问阿芦，可以坐船前往'+site.name+'。':s.elderLead?elderDetail(s.elderLead):'去井边听桑婆婆说说芦湾的药船和梯田的粮仓。',done:false});
  }
  return result;
}

export const goalStates={active:'进行中', ready_to_turn_in:'可以交差', waiting:'等待结果', clue:'线索', offer:'可接取', done:'已完成', declined:'已谢绝', ended:'已结束'} as const;
export type GoalState=keyof typeof goalStates;
export type NextActionView = {
  goalId:string;
  state:GoalState;
  actionKind:'talk'|'inspect'|'collect'|'fight'|'reach'|'turn_in'|'wait';
  instruction:string;
  regionId?:string;
  targetId?:string;
  targetArea?:{x:number;y:number;w:number;h:number};
  nextExit?:MapMarker;
  requirementText?:string;
};
export type QuestMarker = {
  goalId:string;
  targetId?:string;
  regionId:string;
  kind:'offer'|'turn_in'|'tracked';
  label:string;
  priority:number;
  marker:MapMarker;
};

function episodeAction(s:World,catalog:RegionCatalog,g:Goal) {
  const region=catalog.all[g.id], episode=region?.episode;
  if(!episode) return;
  const {node,past,steps}=episodeState(episode,s.decisions?.[g.id]);
  const contract=episode.playContract;
  const at=node?.on==='choice'?catalog.locate(eventPlace(region,node.at)):undefined;
  const promises=contract?.promises ?? [];
  if(!node || !at) return {node,past,steps,offer:false,turnIn:undefined,blocked:undefined};
  const offer=promises.some(p=>p.acceptedBy.nodeId===node.id && !episodeChoiceProblem(s,catalog,region,node,p.acceptedBy.choiceIndex,false));
  const payoffs=promises.flatMap(p=>{
    const record=s.promiseLedger?.[region.id+'|'+p.id];
    const acceptedChoice=episode.moments.find(n=>n.id===p.acceptedBy.nodeId)?.choices[p.acceptedBy.choiceIndex];
    const accepted=record?record.state==='progress':acceptedChoice && past.includes(acceptedChoice);
    if(!accepted || !p.completionNodeIds.includes(node.id) || !p.revisitRefs.some(id=>eventPlace(region,id)===at.place.id)) return [];
    return p.payoffRefs.filter(payoff=>payoff.nodeId===node.id).map(payoff=>payoff.choiceIndex);
  });
  const settlements=contract?.settlements?.filter(entry=>entry.state==='completed' && entry.by.nodeId===node.id &&
    Object.values(s.promiseLedger ?? {}).some(p=>p.state==='deferred' && p.promiseId===entry.promiseId && p.acceptedEventId===entry.acceptedEventId))
    .map(entry=>entry.by.choiceIndex) ?? [];
  const choices=[...payoffs,...settlements];
  const turnIn=choices.find(index=>!episodeChoiceProblem(s,catalog,region,node,index,false));
  return {node,past,steps,at,offer,turnIn,blocked:turnIn===undefined?choices[0]:undefined};
}
function status(s:World,catalog:RegionCatalog,g:Goal,step=episodeAction(s,catalog,g)):GoalState {
  const records=Object.values(s.promiseLedger ?? {}).filter(p=>p.regionId===g.id);
  if(g.declined) return 'declined';
  if(records.some(p=>p.state==='deferred')) return 'waiting';
  if(g.done) return records.some(p=>p.state==='failed' || p.state==='abandoned')?'ended':'done';
  if(g.id==='seed/white/ability' || g.id==='seed/white/lanterns') return 'offer';
  if(g.id===white.saddle) return s.whitebriar?.packSaddle?'active':'offer';
  if(g.id===white.boat) return s.whitebriar?.bridgeRun?'active':'offer';
  if(g.id==='seed/white/sunken-bell') return g.target===white.toby?'ready_to_turn_in':'offer';
  if(g.id===white.watchSignals) return s.whitebriar?.watchSignals?'active':'offer';
  if(g.id===vale.journey) return s.whitebriar?.vale?.call?'ready_to_turn_in':s.whitebriar?.vale?'active':'offer';
  if(g.id==='seed/white/chapter' && s.whitebriar?.alarm && !s.whitebriar.sword) return 'offer';
  if(g.id==='seed/white/wish' && s.whitebriar?.destination && (!canTravel(s) || !firstStopSite(s,catalog))) return 'waiting';
  if(g.id==='seed/white/bread') {
    const w=s.whitebriar!, decision=w.breadSack?.decision;
    if(!decision) return canDiscussBread(w)?'clue':'waiting';
    if(!w.victory) return 'waiting';
    return decision.to==='village' && catalog.locate(white.mara)?'ready_to_turn_in':'active';
  }
  if(g.id==='seed/elder-news') return s.elderLead && g.target!==FERRY_DOCK?'waiting':'clue';
  if(g.id==='seed/supplies') return s.quest.stage==='available'?'offer':
    s.player.bag.grain>=SUPPLIES && catalog.locate(river.elder)?'ready_to_turn_in':'active';
  if(g.id==='seed/watermark') return !s.ferryErrand?'offer':s.ferryErrand==='seen'?'ready_to_turn_in':'active';
  if(catalog.all[g.id]?.episode) {
    if(step?.turnIn!==undefined) return 'ready_to_turn_in';
    if(step?.offer) return 'offer';
    return records.some(p=>p.state==='progress') || s.decisions?.[g.id]?.length?'active':'clue';
  }
  if(catalog.all[g.id]?.story) {
    if(!s.errands?.[g.id]) return 'offer';
    if(s.errands[g.id]==='found') return reportableErrand(s,catalog,g.id)?'ready_to_turn_in':'waiting';
  }
  return g.id==='seed/white/chapter'?'active':g.id.startsWith('seed/')?'clue':'active';
}

function automatic(s:World,catalog:RegionCatalog,list:Goal[]) {
  const actionable=list.filter(g=>{
    const state=status(s,catalog,g);
    return state!=='waiting' && state!=='ended' && state!=='declined' && !g.done;
  });
  const by=(id:string)=>actionable.find(g=>g.id===id);
  const intent=s.whitebriar?.destination?.eventId ?? s.intentEvents?.[river.elder];
  const sequence=(id?:string)=>Number(id?.split(':').at(-1) ?? 0);
  const chapter=by('seed/white/chapter');
  if(s.player.region===vale.id && by(vale.journey)) return by(vale.journey);
  if(chapter && !chapter.done) return chapter;
  if(!s.whitebriar && s.quest.stage==='active' && (!intent || sequence(s.quest.eventId)>sequence(intent))) return by('seed/supplies');
  const here=actionable.find(g=>g.area===s.player.region && catalog.all[g.id]?.story && s.errands?.[g.id]);
  if(here) return here;
  const related=intent?episodesForQuestion(s,catalog,intent):undefined;
  if(!s.whitebriar && s.elderLead && intent && !related?.size) {
    const request=list.find(g=>g.id==='seed/elder-news');
    if(request)return request;
  }
  const episodes=actionable.filter(g=>catalog.all[g.id]?.episode);
  const allEpisodes=list.filter(g=>catalog.all[g.id]?.episode);
  const promised=episodes.filter(g=>!related || related.has(g.id));
  const relatedEpisodes=allEpisodes.filter(g=>!related || related.has(g.id));
  const answered=relatedEpisodes.length>0 && relatedEpisodes.every(g=>g.done);
  const pending=answered?episodes:promised;
  const declined=new Set(Object.values(s.experienceLedger ?? {}).filter(e=>e.state==='declined').map(e=>e.eventId));
  // After a lead closes, favor consequences of the player's work over incidental travel.
  const followup=answered?s.history.slice().reverse()
    .filter(e=>e.eventId && e.origin!=='world' && e.kind!=='travel' && !declined.has(e.eventId))
    .map(e=>pending.find(g=>!g.done && catalog.all[g.id]?.causeEventIds?.includes(e.eventId!))).find(Boolean):undefined;
  const engaged=Object.values(s.experienceLedger ?? {}).filter(e=>e.state==='engaged' && (!related || related.has(e.regionId) || e.eventSeq>sequence(intent)))
    .sort((a,b)=>b.eventSeq-a.eventSeq).map(e=>by(e.regionId)).find(g=>g && !g.done);
  const openingActivity=s.whitebriar?.victory && s.whitebriar.destination && !firstStopSite(s,catalog)
    ? actionable.find(g=>g.area===s.player.region && (g.id===white.watchSignals || g.id===white.saddle ||
      g.id===white.boat || g.id===vale.journey || g.id==='seed/white/ability')) : undefined;
  const arrival=actionable.find(g=>g.area===s.player.region && g.id===g.target && catalog.locate(g.id)?.place.visitor);
  const local=pending.find(g=>g.area===s.player.region);
  const chapterNow=s.chapters?.at(-1),plan=s.upcomingPlan;
  const leaving=chapterNow && (!chapterNow.result || (plan?.parentChapterRoot===chapterNow.rootEventId &&
    plan.status!=='cancelled' && plan.status!=='promoted'));
  // Arrivals are optional. Don't hide the work a route or a promise has just opened here.
  return engaged ?? pending.find(g=>s.decisions?.[g.id]?.length)
    ?? (followup?.area===s.player.region?followup:local) ?? arrival ?? followup ?? pending[0]
    ?? actionable.find(g=>s.errands?.[g.id]) ?? by('seed/white/bread') ?? (s.whitebriar?by('seed/white/wish'):by('seed/elder-news'))
    ?? openingActivity ?? by(vale.footprint) ?? (s.ferryErrand && by('seed/watermark')) ?? by('seed/goals/channel') ?? by('seed/supplies')
    ?? (!leaving?by('seed/white/lanterns'):undefined);
}

function instructions(s:World,catalog:RegionCatalog,g:Goal,state:GoalState,step:ReturnType<typeof episodeAction>,name?:string):Pick<NextActionView,'actionKind'|'instruction'|'requirementText'> {
  const say=(actionKind:NextActionView['actionKind'],instruction:string,requirementText?:string)=>({actionKind,instruction,requirementText});
  if(state==='ended' || state==='done' || state==='declined') return say('wait',g.text);
  const w=s.whitebriar;
  if(g.id===g.target && catalog.locate(g.id)?.place.visitor) return say('talk',g.text);
  switch(g.id) {
    case 'seed/white/chapter':
      if(!w?.alarm) return say(g.target===white.ivy?'talk':'inspect',g.text);
      if(!w.sword) return say('talk','回旅店门口找玛菈，拿短剑和伤药。');
      if(!villageClear(w)) return say('fight','去马车旁打退两副残甲兵。');
      if(g.target) return say('inspect',g.text);
      if(s.player.region!==white.pass) return say('reach','沿村东的大路去断旗关。');
      if(wardenEngaged(s)) return say('fight',wardenCombatHint(w.boss));
      if(w.passApproach?.plan && !w.passApproach.plan.usedEvent) return say('fight',w.passApproach.plan.kind==='screen'?
        '站在挡板西边，引守门人朝这里落锤。':'沿关道向前。验印铃一响，就靠近守门人出剑。');
      return say('fight','避开守门人的重锤，等锤头卡住再出剑。');
    case 'seed/white/ability':
      return say('talk',w?.victory?'去关门西北边找洛安试招。':'出村前可以找马车西边的洛安试招。');
    case 'seed/white/sunken-bell': return say(g.target===white.toby?'turn_in':'inspect',g.text);
    case 'seed/white/lanterns': return say('talk',s.player.region===white.village?
      '去旅店找玛菈，一起到桥头放河灯。':'想歇脚时，回木桥村找玛菈放河灯。也可以继续赶路。');
    case vale.journey: return say(g.target===vale.camp?'turn_in':'inspect',g.text);
    case vale.footprint: case 'seed/white/patrol': case white.boat: case white.saddle: case white.watchSignals:
      return say('inspect',g.text);
    case 'seed/white/bread':
      if(!w?.breadSack?.decision) return state==='waiting'?
        say('wait','先打退村口的残甲，再问玛菈这炉面包怎么分。','村口还不安全。'):
        say('talk','去旅店找玛菈，问这炉面包怎么分。',w?.breadSack?.foundEvent && !w.breadShelfSeenEvent && !w.breadSack.testimonyEvent?
          '想核实纸条上的红线，也可以看看旅店门边的面包架。':undefined);
      if(w.breadSack.decision.to==='village') return state==='waiting'?
        say('wait','先打开断旗关，再回旅店找玛菈领面包。','还没有决定走哪条路。'):
        say('turn_in','回旅店找玛菈，领取她留的面包。','和玛菈说话，选择“领取面包”。');
      return state==='waiting'?say('wait','先打开断旗关，再去马车旁核对面包。','关门打开后，车夫才会装车。'):
        say('inspect','去村东马车旁，核对装在车上的面包和货签。');
    case 'seed/white/bell':
      if(g.target===white.bellRope && w && canPullWardenBell(w)) return say('inspect','现在可以拉响侧墙上的军钟。');
      return say('inspect',g.text);
    case 'seed/white/wish':
      if(state==='waiting') return !canTravel(s) && firstStopSite(s,catalog)?
        say('wait','可跟伊芙的商队走，也可以去守村。','还没有决定走哪条路。'):
        say('wait','等伊芙带回第一站的消息。','第一站的路还没有消息。');
      if(w?.destination) return say('reach',(s.caravan==='join'&&!w.victory?'从伊芙处去':'从断旗关去')+catalog.all[g.area]?.name+'。');
      return say('talk',w?.victory?'到关门处写下第一站，写明去哪儿、到了想做什么。':'去找伊芙，告诉她第一站想去哪儿。');
    case 'seed/supplies':
      if(state==='offer') return say('talk','去井边问桑婆婆需要什么。');
      if(state==='ready_to_turn_in') return say('turn_in','回井边找桑婆婆，决定这三份粮食怎么用。','带齐 3 份粮食。');
      return say('collect','去镇东林地采野麦，凑齐三份粮食。','已有 '+s.player.bag.grain+' / '+SUPPLIES+' 份粮食。');
    case 'seed/watermark':
      if(state==='offer') return say('talk','去渡口问阿芦要帮什么忙。');
      if(state==='ready_to_turn_in') return say('turn_in','回渡口告诉阿芦，石柱露出了几道刻痕。','选择“报水痕，领 3 金币”。');
      return say('inspect','去北路东边的望台，看石柱上露出了几道水痕。');
    case 'seed/elder-news':
      if(state==='waiting') return say('wait',g.text+'　有了消息，再去井边问桑婆婆。');
      return say('talk',g.target===FERRY_DOCK?'去渡口找阿芦，问下一趟船去哪。':'去井边找桑婆婆，问附近的去处。');
    case 'seed/goals/channel':
      return say('inspect','去'+(name ?? '北坡')+'查看水痕，找昨夜的水从哪边退走。');
    case 'seed/goals/supply':
      return say('inspect','查看三槽闸，决定先把水引到哪边。');
    case 'seed/goals/freight':
      return say('inspect','去北驿查看货台的货签。');
    case 'seed/goals/crossing':
      return say('inspect','去旧渠旁查看套绳的杉木。');
  }
  const region=catalog.all[g.id];
  if(region?.story) {
    const errand=sceneErrand(region,catalog);
    if(state==='waiting' || !errand) return say('wait','收信人眼下不在，暂时交不了差。');
    if(state==='ready_to_turn_in') return say('turn_in','去找'+errand.receiver.name+'，告诉对方你查到了什么。','当面交差可领 2 金币。');
    if(state==='offer') return say('talk','去找'+errand.giver.name+'，听听对方想请你帮什么忙。');
    return say({ask:'talk',gather:'collect',inspect:'inspect'}[errand.task] as NextActionView['actionKind'],errand.action+'。');
  }
  const node=step?.node;
  const recipient=step?.at?.place;
  const handInAt=recipient && ['speaker','elder','merchant','ferryman'].includes(recipient.kind)
    ? '找'+recipient.name : '到'+(name ?? '约好的地点');
  if(state==='waiting') return say('wait',Object.values(s.promiseLedger ?? {}).find(p=>p.regionId===g.id && p.state==='deferred')?.defer?.remaining ?? '等这件事有了消息，再回来看看。');
  if(state==='ready_to_turn_in' && node && step?.turnIn!==undefined)
    return say('turn_in',handInAt+'交差。','选择“'+node.choices[step.turnIn].label+'”。');
  if(step?.blocked!==undefined && node)
    return say('talk',handInAt+'问清还缺什么。',episodeChoiceProblem(s,catalog,region,node,step.blocked,false));
  if(region?.mechanic && !node) return s.player.region===region.id?say('inspect','查看水尺，调整两道闸，再试着过渠。'):
    say('reach','去'+region.name+'看看水尺。');
  const place=name ?? '约好的地方';
  switch(node?.on) {
    case 'choice': {
      const field=region.episode?.field;
      if(field&&node.id==='field-'+field.kind&&g.hint&&s.player.region===region.id)
        return say(g.target?.endsWith('/witness')?'talk':'inspect',g.hint);
      const trial=fieldTrial(region.episode,node);
      if(trial){
        const memo=s.trialNotes?.[region.id];
        if(memo && memo.hash===region.contentHash && memo.node===node.id && memo.moves.length && validTrialMoves(trial,memo.moves)){
          const saved=trial==='echo'?'上次的 '+memo.moves.length+' 个音还在。':'上次的进度还在。';
          return say('inspect','回到'+place+'继续'+instrumentJob(trial,place)[0]+'。'+saved);
        }
        return say('inspect','到'+place+'，'+instrumentJob(trial,place)[1]+'。');
      }
      const rhythm=windowRhythm(region.episode,node);
      if(rhythm)return say('inspect','去找'+place+'，试试'+(rhythm.well?'井边':rhythm.rail?'木轨上':'敲窗')+'的暗号。');
      const single=node.choices.length===1?node.choices[0]:undefined;
      if(single?.action?.kind==='fixture' && single.action.operation==='start-performance')
        return say('inspect','到'+place+'，给乐手开场的信号。');
      if(single?.action?.kind==='fixture' && single.action.operation==='rest-stage')
        return say('inspect','听够了就回到'+place+'，示意收场。');
      if(step?.steps.some(s=>s.node.trial && s.node.at===node.at) && node.choices.length>1)
        return say('inspect','在'+place+'旁，决定下一步怎么做。');
      const depart=gateDeparture(s,region);
      if(depart?.node===node.id) return say('reach','在关门处选择“'+node.choices[depart.index].label+'”。');
      const target=g.target && catalog.locate(g.target);
      const cost=node.choices.length===1 && node.choices[0].pay;
      if(cost && cost.item!=='gold' && step?.past.at(-1)?.gain?.item===cost.item && name)
        return say('turn_in','带'+cost.amount+'份'+(cost.item==='grain'?'粮食':'草药')+'去找'+name+'。');
      if(target && ['sign','anchor'].includes(target.place.kind)) {
        const action=node.choices.length===1 && node.choices[0].label.trim();
        if(action && !cost && !node.choices[0].gain && !node.choices[0].open && !node.choices[0].via &&
          action.length<=22 && /^(跟着|沿着|托起|顺着|照着|拨动|推开|取下|转动|扶起|扶正|点亮|摇响|拼回|敲响|点起|对照|翻开|比对|调好|拉动|绕过)/.test(action))
          return say('inspect',action.replace(/[。！]$/,'')+'。');
        return say('inspect','查看'+place+'。');
      }
      return say('talk',name?'去找'+name+'，听听对方怎么说。':'位置还没找到。');
    }
    case 'reach': return say('reach',name?(node.tile?'走到'+name+'上。':'走到'+name+'附近。'):'走到地图标出的地点。');
    case 'enter': return say('reach','前往'+(catalog.all[g.area]?.name ?? '约好的地区')+'。');
    case 'harvest': return say('collect',name?'采集'+name+'。':'到当地采'+(node.item==='herb'?'草药':node.item==='grain'?'野麦':'约好的东西')+'。');
    case 'victory': return say('fight','击退'+(name ?? '当地的敌人')+'。');
    case 'evade': {
      const ghost=localEncounters(s,g.id).find(e=>e.observation==='trace');
      const fox=localEncounters(s,g.id).find(e=>e.behavior==='fox' && e.observation==='evade');
      const moth=localEncounters(s,g.id).find(e=>e.behavior==='moth' && e.observation==='evade');
      if(moth) return say('fight','走近'+moth.name+'，先留在圆心。外圈一散就走开一步。');
      if(fox)return say('fight','走近'+fox.name+'，等第二声再离开爪印。');
      return say('fight',ghost?'靠近'+ghost.name+'留下的余影，脚下亮起蓝叉后走开一步。':'避开攻击，躲过'+(name ?? '当地的敌人')+'。');
    }
    case 'rest': return say('reach','到当地的营火旁休息。');
    case 'buy': case 'sell': return say('talk','去当地货摊'+(node.on==='buy'?'买下':'卖掉')+(node.item==='herb'?'草药':node.item==='grain'?'粮食':'约好的东西')+'。');
    case 'traverse': return say('reach',g.hint ?? '沿约好的路口走过去。');
    case 'work': return say('inspect','去'+place+'，选择“'+node.choices[0].label+'”。');
    default: return say('inspect',name?'去查看'+name+'。':'位置还没找到。');
  }
}

export function describeGoal(s:World,catalog:RegionCatalog,g:Goal,geo=knownGeography(s,catalog)) {
  const step=episodeAction(s,catalog,g), state=status(s,catalog,g,step);
  const ended=state==='done' || state==='ended' || state==='declined', waiting=state==='waiting';
  const target=g.target && catalog.locate(g.target);
  const areaId=target?target.region.id:g.area;
  const area=geo.known.has(areaId)?catalog.get(areaId):undefined;
  const targetPlace=target && target.region.id===area?.id?displayedClue(target.region,target.place,s.decisions):undefined;
  const path=routeTo(s,catalog,areaId,geo);
  const here=area?.id===s.player.region;
  let marker:MapMarker|undefined=path.marker;
  let actionTarget=targetPlace?.id, targetArea:NextActionView['targetArea'];
  if(here && targetPlace) marker=placeMarker(targetPlace);
  if(g.id==='seed/white/chapter' && !g.target && s.player.region===white.pass && s.whitebriar?.sword && !ended) {
    const foe=whiteBattle(s)?.foes.find(f=>f.hp);
    if(foe) {
      actionTarget=foe.id;
      marker=wardenEngaged(s)?undefined:{x:foe.x,y:foe.y,name:foe.name,kind:'area'};
    }
  }
  if(step && !targetPlace && area && !ended) {
    const {node,past}=step;
    const bounds=node?.on==='reach' && reachArea(node.tile,past.flatMap(c=>c.land?[c.land]:[]));
    if(bounds) {
      if(node.tile==='changed-land') targetArea=bounds;
      else {
        const x=Math.floor(bounds.x/4)*4,y=Math.floor(bounds.y/4)*4;
        targetArea={x,y,w:Math.min(4,(area.grid?.width ?? WIDTH)-x),h:Math.min(4,(area.grid?.height ?? HEIGHT)-y)};
      }
      if(here) {
        const east=(bounds.x+bounds.w/2)/(area.grid?.width ?? WIDTH);
        const south=(bounds.y+bounds.h/2)/(area.grid?.height ?? HEIGHT);
        const side=(east<.35?'西':east>.65?'东':'')+(south<.35?'北':south>.65?'南':'');
        const land=node.tile==='changed-land' && past.flatMap(c=>c.land?[c.land.tile]:[]).at(-1);
        const noun=land?{b:'新铺的木板',p:'新开的土路',c:'石路',s:'浅滩',g:'草地',w:'水边'}[land]:'标记点';
        marker={...targetArea,kind:'area',name:(side?side+'侧':'中间')+noun};
      }
    }
    if(here && node?.on==='traverse') {
      marker=node.choices.map(c=>catalog.connections[resolveRoad(g.id,c.via!)]).flatMap(road=>{
        const exit=road && departure(s,catalog,road);
        return exit?[exit]:[];
      })[0];
    }
    if(here && (node?.on==='victory' || node?.on==='evade')) {
      const promise=Object.values(s.promiseLedger ?? {}).find(p=>p.regionId===g.id && p.state==='progress');
      const foes=localEncounters(s).filter(f=>node.on==='evade'? f.behavior!=='pursue' && (f.hp>0||f.observation==='trace') :
        f.hp>0 && (!promise || promise.targetRefs.includes(f.id)));
      if(foes.length===1) {
        const foe=foes[0];
        actionTarget=foe.id;
        marker={x:foe.x,y:foe.y,name:foe.name+(foe.observation==='trace'?'的余影':''),kind:'area'};
      }
    }
  }
  if(g.id==='seed/supplies' && !targetPlace && area && here) {
    const grain=area.places.find(p=>p.kind==='grain' && !s.entities.harvested.includes(p.id));
    if(grain) {
      marker=placeMarker(grain);
      actionTarget=grain.id;
    }
  }
  const location=area?area.name+(marker && here?' · '+marker.name:targetPlace?' · '+targetPlace.name:''):'地点待查';
  const promises=Object.values(s.promiseLedger ?? {}).filter(p=>p.regionId===g.id);
  const receipts=Object.values(s.experienceLedger ?? {}).filter(e=>e.regionId===g.id).sort((a,b)=>b.eventSeq-a.eventSeq);
  const evidence=Object.values(s.edits?.evidence ?? {}).filter(e=>receipts.some(r=>r.eventId===e.eventId) || e.at===g.target);
  const note=promises.find(p=>p.state==='deferred')?.defer?.remaining;
  const actionDetails=instructions(s,catalog,g,state,step,here?marker?.name ?? targetPlace?.name:targetPlace?.name);
  if((step || g.id==='seed/white/lanterns') && !here && !waiting && !ended && path.marker && path.path.length) {
    const first=path.path[0].ends.find(end=>end.region!==s.player.region);
    const via=first && catalog.get(first.region).name;
    if(g.id==='seed/white/lanterns' && via && path.path.length>1) {
      actionDetails.instruction='玛菈邀你回木桥村放河灯。想回去的话，先往'+via+'走。';
    }else if(via && step?.node?.on==='traverse' && g.hint && path.path.length===1 && path.marker.kind==='exit'){
      actionDetails.instruction=g.hint;
    }else if(via) {
      const how=path.marker.kind!=='place'?'沿出口':
        path.marker.action==='map-person:'+white.gate?'从断旗关出发，':'从'+path.marker.name+'身旁的通道';
      actionDetails.instruction=(path.path.length>1?'先':'')+how+'去'+via+'。'+
        (path.path.length===1 && targetPlace?'到那里找'+targetPlace.name+'。':'');
    }
  }
  const nextAction:NextActionView={goalId:g.id,state,...actionDetails,
    ...(!waiting && !ended && {regionId:area?.id,targetId:actionTarget,targetArea,nextExit:!here?path.marker:undefined}),
    ...(!waiting && !ended && !here && !path.marker && {requirementText:path.reason})};
  const action=nextAction.instruction;
  const evidenceText=evidence.map(e=>e.text).concat(receipts.slice(0,2).map(e=>e.summary));
  const source=promises.length?'当面接受的约定':receipts.length?'旅途中亲历的事件':g.id==='seed/white/wish'?'伊芙手里的路引':
    g.id==='seed/white/bread'?'旅店里的第一炉面包':g.id==='seed/white/chapter'?whitePlaceNames.village+'与'+whitePlaceNames.pass:g.id==='seed/supplies' || g.id==='seed/elder-news'?'桑婆婆':area?.name ?? '沿途见闻';
  const readings=Object.values(s.readingRecords ?? {}).filter(r=>r.sourceId===g.target || receipts.some(e=>e.eventId===r.eventId) ||
    (g.id==='seed/white/bread' && r.id.includes('bread')) ||
    (g.id==='seed/white/bell' && (r.sourceId===white.inscription || r.sourceId===white.ropeTrace)) ||
    (g.id==='seed/white/chapter' && r.sourceId===white.inscription));
  return {goal:g,state,ended,waiting,action,nextAction,source,location,area:area?.id,target:targetPlace?.id,marker:ended || waiting?undefined:marker,
    reachable:!!area && (area.id===s.player.region || path.path.length>0),route: path,readings,evidence:evidenceText,
    result:note ?? evidenceText[0] ?? (ended?g.text:waiting?g.text:'尚未记录兑现结果。')};
}
function placeMarker(place:{id:string;name:string;x:number;y:number}):MapMarker {
  return {x:place.x,y:place.y,name:place.name,action:'map-person:'+place.id,kind:'place'};
}

export function deriveQuestMarkers(s:World,catalog:RegionCatalog,entries=goals(s,catalog)):QuestMarker[] {
  if(wardenEngaged(s)) return [];
  const geo=knownGeography(s,catalog);
  const markers:QuestMarker[]=entries.flatMap((goal):QuestMarker[]=>{
    const state=status(s,catalog,goal);
    if(state!=='offer' && state!=='ready_to_turn_in') return [];
    const target=goal.target && catalog.locate(goal.target);
    if(!target || !geo.known.has(target.region.id)) return [];
    const offer=state==='offer';
    return [{goalId:goal.id,targetId:target.place.id,regionId:target.region.id,kind:offer?'offer':'turn_in',
      label:offer?(goal.id==='seed/white/ability'?'可以试招':'有事找你'):goal.id==='seed/white/bread'?'可以领取':'可以交差',
      priority:offer?1:2,marker:placeMarker(target.place)}];
  });
  const active=resolveActiveGoal(s,catalog,entries).detail;
  if(active?.marker) markers.push({goalId:active.goal.id,
    targetId:active.nextAction.nextExit?undefined:active.nextAction.targetId,
    regionId:s.player.region,kind:'tracked',label:'找这里',priority:0,marker:active.marker});
  return markers;
}
export function resolveActiveGoal(s:World,catalog:RegionCatalog,entries=goals(s,catalog)) {
  const local=s.openingActivity && canGuideOpeningActivity(s,catalog,s.openingActivity)
    ? entries.find(g=>g.id===s.openingActivity) : undefined;
  const mode=local?'temporary':s.pinnedGoal===null?'none':s.pinnedGoal===undefined?'auto':'pinned';
  const combat=wardenEngaged(s);
  const goal=combat?entries.find(g=>g.id==='seed/white/chapter'):
    local ?? (mode==='auto'?automatic(s,catalog,entries):entries.find(g=>g.id===s.pinnedGoal));
  const detail=goal && describeGoal(s,catalog,goal);
  const resolved=detail && !(mode==='pinned' && detail.ended)?detail:undefined;
  return {mode,combat,detail:resolved,finished:mode==='pinned' && detail?.ended?goal:undefined,
    title:resolved?.goal.title ?? '自由探索',action:resolved?.action ?? (detail?.ended?'「'+goal!.title+'」已结束，可在日志里选择新目标。':'在《河岸行记》里选择想追踪的事。'),
    location:resolved?.location ?? '',marker:resolved?.marker};
}
