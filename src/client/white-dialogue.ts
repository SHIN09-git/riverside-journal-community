import {speech} from './recordings';
import {white,type WhiteOpening} from '../contracts/whitebriar';
import type {RegionCatalog} from '../../content/seed/regions';
import {openingAnswerLimit,openingWordLimit} from '../contracts/opening-interview';
import {abilities} from '../contracts/abilities';
import type {World} from '../world/store';
import {rowanCanTeach} from '../world/abilities';
import {inscriptionBody,inscriptionRecordId} from '../world/readings';
import {breadPlacement,canDiscussBread,canPreparePass,canPullWardenBell,gateOrder,gateRelease,ivyRecount,returnedBaker,villageClear,wardenBellAvailable} from '../world/whitebriar';
import {composeReply,dialogue,type Dialogue} from './dialogue';
import {btn} from './panels';
import {valeDialogue} from './vale-dialogue';
import {vale} from '../contracts/moon-vale';
import {canGuideOpeningActivity,firstStopSite,hasOpeningInterview,openingRoutes} from '../world/opening-interview';
import {packSaddleDialogue} from './pack-saddle';
import {watchSignalsDialogue} from './watch-signals';
import {boatDialogue,tobyDialogue} from './bridge-run';
import {caches} from '../contracts/bridge-run';
import {travelStamps} from '../world/travel-pins';
import {lightStories} from '../world/river-lights';

function openingDialogue(talk:Dialogue,w:WhiteOpening,gate:boolean) {
  const draft=w.interview?.draft;
  if(w.interview?.farewell) {
    if(w.destination) {
      talk.lines.push(gate?'路引写好了。等路也准备好，你就能从这里出发。':
        speech.route.text);
      talk.notes.push('你的第一站：「'+w.destination.words+'」');
      talk.waybill=true;
      if(!gate&&!w.alarm){
        talk.notes.push('绕过断旗关可以先出发，守村则会进入战斗。');
        talk.replies.push(btn('caravan:join','随商队先行 · 不战斗',true),btn('caravan:defend','留下守村 · 进入战斗'));
      }
      talk.replies.push(btn('close','收好路引',gate||w.alarm),btn('opening-progress','查看新地图进度'));
    } else {
      talk.lines.push('路引我先收好。等你想好了，再来告诉我。也可以到关门那儿再写。');
      talk.replies.push(btn('close','回村里看看',true));
    }
    return;
  }
  if(!draft) {
    talk.lines.push(gate?'断旗关开了。出关后，你最想做什么？':
      speech.ivy.text);
    talk.replies.push(btn('opening:interest:coast','去海边给老柯烤面包'));
    for(const [id,route] of Object.entries(openingRoutes)) talk.replies.push(btn('opening:interest:'+id,route.label));
    talk.replies.push(btn('opening:interest:own','我有自己的打算'));
  } else if(draft.step==='detail') {
    const route=openingRoutes[draft.interest];
    talk.lines.push(route.question);
    route.answers.forEach((answer,index)=>talk.replies.push(btn('opening:detail:'+index,answer.label)));
  } else if(draft.step==='own') {
    const known=draft.known,limit=openingAnswerLimit(draft);
    const ask=known?.part==='place'?'到了想做什么？':known?.part==='activity'?'你想去哪里做这件事？':'你想去哪里，到了想做什么？';
    talk.lines.push(known?'你刚才说「'+known.words+'」。'+ask:ask+' 如果只想好了一件，也可以先说那一件。');
    talk.composer=composeReply('opening-intent','写下你的打算（最多 '+limit+' 字）',ask,limit,
      btn('opening:answer',known?'核对路引':'两件都写好了，核对路引',true),draft.text);
    if(!known) talk.composer+='<div class="talk-partial">'+btn('opening:answer:place','只写了去处')+
      btn('opening:answer:activity','只写了想做的事')+'</div>';
  } else {
    talk.lines.push('我记下了：「'+draft.words+'」就按这个准备？');
    talk.notes.push('确认后，你的下一站会按这份路引准备。');
    talk.replies.push(btn('opening:confirm','就按这个准备',true),btn('opening:revise','改一改'));
  }
  if(draft && draft.step!=='review') talk.replies.push(btn('opening:restart','换个方向'));
  if(!w.deferred) talk.replies.push(btn('opening:defer','第一站晚点再想'));
  talk.replies.push(btn('close','离开'));
}

function rowanGreeting(w:WhiteOpening) {
  const bell=w.boss.bell?.by;
  if(!w.alarm) return '我再看看侧栅的闩。等马车过去，就该关上了。';
  if(!villageClear(w)) return '肩膀还抬不起来。往旅店退，别让那两副盔甲堵住门！';
  if(w.victory) {
    if(bell==='player') return '你一拉绳，它就放下了锤子。那道军令还管用。';
    if(bell==='rowan') return '你打裂了它的胸甲，我才有机会敲钟。配合得不错。';
    if(w.boss.bellUsed && w.bellEvent) return '钟一响，它就放下了锤子。那道军令还管用。';
    if(w.medicine==='given') return '你包扎得结实，我的胳膊已经能抬起来了。现在这道门也开了。';
    return '门开了。这段路的石头松，出了关留神脚下。';
  }
  if(w.rowanAwaitingDeparture) return '肩带扎稳了。我在这儿等你。你动身，我就从梯子上墙。';
  if(w.medicine==='given') return wardenBellAvailable(w)?
    '我能抬胳膊了，绳子就在手边。它的胸甲裂开后，我会找机会敲钟。':
    bell==='rowan'?'我敲过军钟了。接着看锤头，等它收招再靠近。':'军钟已经响过一次。接着看锤头，等它收招再靠近。';
  if(w.used) return '伤口包好了？能站稳就进关。先看脚下，别急着出剑。';
  if(w.medicine==='kept') return '药收好。别站在锤印上，等它砸下去再靠近。';
  return speech.rowan.text;
}

function maraDialogue(talk:Dialogue,s:World,w:WhiteOpening) {
  const bread=w.breadSack,delivery=bread?.decision?.to;
  if(w.alarm && !w.sword) {
    talk.lines.push(speech.alarm.text);
    talk.replies.push(btn('white:sword','接下这件事，拿上短剑',true));
    return;
  }
  if(w.alarm && !villageClear(w)) {
    talk.lines.push('我守着旅店。过去时走车轮外侧，留点空地好躲。');
    return;
  }
  const baker=returnedBaker(s);
  if(baker) talk.lines.push('阿诺的腿刚好些，就过来抢面盆。你瞧，这盆揉得还挺像样。');
  if(delivery==='village') {
    talk.lines.push(w.victory?bread?.receiptEvent?'阿禾和邻居正在门边吃面包。你那一份也拿好了。':
      '阿禾和邻居在门边吃上了。我给你另包了一份，带着路上吃。':'我把长凳挪到门边了。受了伤就来坐一会儿，篮子里有给你留的热面包。');
    if(w.victory && !bread?.receiptEvent) talk.replies.push(btn('white:bread-receipt','领取面包'));
  } else if(delivery==='old-post') {
    talk.lines.push(w.victory?bread?.receiptEvent?'车上的木匣你已经看过了。等到了老驿站，车夫会捎个信回来。':
      '留给老驿站的木匣已经装上车了。去村东看看，车上贴了我的货签。':'木匣在架子上，盖扣好了。等关门打开，车夫就来装。');
  } else if(w.victory) {
    talk.lines.push('听，轮子又响起来了。我把第一炉照原来的货单装上车。老驿站还得等车过去。');
  } else if(canDiscussBread(w)) {
    if(bread) {
      const evidence=w.bridgeRun?.landings[2]?'托比还在晾衣服呢，头炉还在这儿。':bread.testimonyEvent?'托比没来装，头炉还在这儿。':w.breadShelfSeenEvent?
        '木签和袋口都有红线，是同一炉。布袋落在路上，面包还在这儿。':
        '布袋原来落在路上了。托比还没来装，第一炉面包还在架上。';
      talk.lines.push(evidence+'修屋顶的人在老驿站等着，村里也有几户没吃上饭。下炉得等麦车，这一炉先给谁？');
      talk.replies.push(btn('white:bread-village','先让村里避难的人吃上饭'),btn('white:bread-old-post','给还开不了炉的老驿站'));
      if(bread.foundEvent && !bread.testimonyEvent) talk.moreReplies.push(btn('white:bread-ask','袋子空了，是还没装吗？'),
        btn('white:bread-ask-missing','有人把面包拿走了吗？'));
    } else {
      talk.lines.push(w.alarm?'车旁安静了，我去把面包架擦一擦。':'进来歇脚吧。靴底蹭两下，堂屋的地刚擦过。');
      talk.replies.push(btn('white:bread-ask',w.breadShelfSeenEvent?'问架上这炉留给谁':'问问第一炉面包'));
    }
  }
}

export function whiteDialogue(s:World,person:string,catalog?:RegionCatalog) {
  const w=s.whitebriar;
  const valley=valeDialogue(s,person,catalog);
  if(valley) return valley;
  const index=w?.bridgeRun?.finds?.length ?? 0,cache=caches[index];
  if(w?.bridgeRun?.landings[0] && cache?.id===person) {
    const talk=dialogue();
    talk.lines.push(cache.find);
    talk.replies.push(btn('white:boat-dig',['取出盒底的铜币','解下哨子上的小包','给船长戴上蓝帽'][index],true),btn('close','先放回去'));
    return talk;
  }
  if(!w || ![white.ivy,white.mara,white.rowan,white.wagon,white.breadSack,white.breadShelf,white.inscription,white.seal,white.gate,
    white.ropeTrace,white.bellRope,white.breadNeighbor,white.breadGuest,white.postReceiver,white.villageTrail,white.postTag,white.rowanNote,
    white.passCrank,white.passScreen,white.passSignal,white.breadRest,white.ivyWaymark,white.saddle,white.watchSignals,
    white.boat,white.toby,white.watchFirstArrival,white.watchSecondArrival].some(id=>id===person)) return;
  const talk=dialogue(),bread=w.breadSack,delivery=bread?.decision?.to;
  if(person===white.boat) return boatDialogue(talk,w);
  if(person===white.toby) return tobyDialogue(talk,w);
  if(person===white.saddle) {
    packSaddleDialogue(talk,s);
    return talk;
  } else if(person===white.watchSignals) {
    watchSignalsDialogue(talk,s);
    return talk;
  } else if(person===white.watchFirstArrival) {
    talk.lines.push(w.watchSignals?.deliveryEvent?
      '我们在石棚挤了一夜。瞧，连药车都过来了。今晚总算能回村吃顿热的。':
      '我在石棚等了一夜。看见你回号，我才敢把背篓背过门。后头还有辆药车，赶车的人也认旧号牌。');
  } else if(person===white.watchSecondArrival) {
    talk.lines.push('车轮绕开了路心的碎石，药已经卸在墙根。那株给你的草药，留着路上用。');
  } else if(person===white.mara) {
    maraDialogue(talk,s,w);
    const songs=w.victory && travelStamps(s);
    if(songs && (!delivery || bread?.receiptEvent)) {
      // Keep the bread receipt and the new invitation on one page. A pending
      // delivery, however, still gets the innkeeper's full attention.
      const receipt=talk.lines.pop();
      if(receipt && delivery)talk.notes.push(receipt);
      talk.lines.push(speech.home.text);
    }
    if(catalog && songs && songs>=3 && lightStories(s,catalog).length>=3)
      talk.replies.push(btn('lights:enter',w.riverLight?'再去桥头放一次灯':'去桥头放河灯 · 三盏归灯'));
    if(w.victory) talk.replies.push(btn('box:open','转一转窗台上的回声匣'),btn('inn:enter','进屋烤火 · 可以留宿'));
    if(villageClear(w) && bread?.decision?.to!=='village')
      talk.replies.push(btn('sky:page','请玛菈教我看星图'));
    if(w.bridgeRun?.landings[2] && !songs) {
      talk.lines.unshift(w.bridgeRun.bell?.to==='inn'?'我只摇了一下铃，门口就排了三只鸡。你说，我还得给它们留个座？':
        '托比回来了，连人带鸡湿得跟刚洗过似的。多亏你！炉子边挂着两只靴子，进门别碰着头。');
    } else if(canGuideOpeningActivity(s,catalog,white.boat)) {
      talk.replies.push(btn('news-activity:'+white.boat,'桥下谁在喊救命？去看看'));
    }
  } else if(person===white.ivy || person===white.gate && w.victory) {
    const gate=person===white.gate;
    if(hasOpeningInterview(w,person,s.activePackages)) {
      openingDialogue(talk,w,gate);
      return talk;
    }
    if(w.alarm && !villageClear(w)) talk.lines.push(w.sword?
      '那枚旧印刚亮过，关里的钟就响了。先避开那两副盔甲，回头再看看这印是怎么回事。':
      '村东出事了。我去看看马车。你先回旅店找玛菈，她的柜台下有把短剑。');
    else {
      const site=catalog && firstStopSite(s,catalog);
      if(w.destination) {
        if(!gate && w.victory && !w.ivyReturnEvent) {
          const start=w.firstDestination?'出村前你说':'你的路引上写着';
          talk.lines.push(start+'「'+(w.firstDestination ?? w.destination).words+'」刚才在关里，守门人抬锤时，你是怎么闯过去的？');
          talk.replies.push(btn('white:ivy-return',ivyRecount(w),true));
        }
        if(!gate&&!w.alarm&&!s.caravan)
          talk.replies.unshift(btn('caravan:join','随商队先行 · 不战斗',true),btn('caravan:defend','留下守村 · 进入战斗'));
        if(!gate&&!w.victory&&s.caravan==='join'&&site)
          talk.replies.unshift(btn('passage:'+site.id,'上车 · 去'+site.name,true));
        talk.lines.push(s.caravan==='join'&&!w.victory?
          (site?'车夫已经来了。这班车到「'+site.name+'」。':'车还在路上。等路接上了，再来找我。'):
          site?w.victory?'路接上了。第一站是「'+site.name+'」，从关门出去就能到。':
          '第一站是「'+site.name+'」。断旗关打开以后，就能照路引走了。':
          gate?'关门开了。看看路引上有没有新的消息。':w.ivyReturnEvent?'村里这段路的箭头转好了。照着路牌往东，到关门处再接着走。':
            w.victory?'等关外有了消息，可以在关门处看路引。':'我记着你的打算。路引上写着「'+w.destination.words+'」。');
        if(gate && site) talk.notes.push('路引上写着「'+w.destination.words+'」。');
        if(!site) talk.replies.push(btn('opening-progress','查看新地图进度'));
        if(gate && !site && canGuideOpeningActivity(s,catalog,white.watchSignals))
          talk.replies.push(btn('news-activity:'+white.watchSignals,'看看南边号台的来信'));
      } else if(gate) talk.lines.push(gateRelease);
      if(gate && !s.abilities?.learned) talk.notes.push('想在出关前学一项招式，可以去关门西北边找洛安。');
      if(gate && w.victory && !w.vale?.bond && catalog?.locate(vale.trail))
        talk.replies.push(btn('map-person:'+vale.trail,w.vale?'回月铃谷找羊':'南墙下怎么有羊叫？'));
    }
  } else if(person===white.rowan) {
    talk.lines.push(rowanGreeting(w));
    if(w.bridgeRun?.landings[0]) talk.notes.push(!cache?'洛安朝蓝帽子敬礼：“队长好！” 船长一脚踩在他靴子上。':
      w.victory?'洛安郑重地向船长行了个礼。':
      '洛安指着船长说：“你出第一剑，它就帮你啄掉一枚甲钉。它比我升得快啊。”');
    if(villageClear(w) && !w.victory && w.medicine==='undecided' && !w.used) {
      talk.replies.push(btn('white:give','用伤药替洛安包扎'),btn('white:keep','留下伤药，自己带进关'));
    }
    if(rowanCanTeach(s)) {
      talk.lines.push(w.victory?speech.wall.text:
        '那把锤子一抬，你就得给自己留个办法。看看这两招，合手的再学。');
      talk.notes.push('侧步最多迈两格。格挡能减轻正面的重击，脚下的震击要走开。两招都可以试，选一招带走。');
      talk.replies.push(btn('white:try-quick-step','试试侧步'),btn('white:try-brace','试试格挡'),btn('white:learn-quick-step','学快速侧步'),btn('white:learn-brace','学稳住格挡'));
    }
    if(s.abilities?.learned) talk.notes.push('已学会'+abilities[s.abilities.learned].name+'。');
    if(w.victory) {
      if(w.boss.lessonApplied==='ability/quick-step')
        talk.lines.push('听你说用侧步跨出了守门人的攻击范围，洛安点点头：“先找准落脚的地方。下次换条路，地上也未必是平的。”');
      if(w.boss.lessonApplied==='ability/brace')
        talk.lines.push('听你说格挡卸掉了重锤的一部分力道，洛安这才松开握着木剑的手：“这就对了。震地那一下，还是得走。”');
      if(w.medicine==='given' && !w.rowanFollowup) {
        talk.notes.push('洛安抬起包扎过的胳膊，指向城墙。可以问问他的巡关笔记。');
        talk.replies.push(btn('white:rowan-followup','问洛安怎样走这段路'));
      } else if(w.medicine==='kept') talk.notes.push(w.used?'带进关的伤药已经用来包扎了。':'当时留下的伤药还在背包里，受伤后可以用。');
    }
  } else if(person===white.inscription) {
    if(w.inscription) talk.lines.push(...(s.readingRecords?.[inscriptionRecordId]?.body ?? inscriptionBody));
    else talk.lines.push('风把旧旗翻了个面，墙下露出半行刻了王冠的字。');
    if(!w.inscription) talk.replies.push(btn('white:read','拂去灰土，读旧军令'));
    else if(!w.ropeTraceEvent) talk.notes.push('瞭望楼下的木轮也许和石碑上的军钟有关。');
  } else if(person===white.passCrank) {
    const plan=w.passApproach?.plan;
    talk.lines.push(w.victory?'旧绞盘上的铁索垂了下来。':plan?.kind==='screen'?
      plan.usedEvent?'铁索松了。挡板倒回了地槽里。':'铁索绷得很紧。挡板立在路中间。':
      '绞盘连着路中间的挡板，木板还能从石槽里拉起来。');
    if(canPreparePass(w,'screen')) talk.replies.push(btn('white:pass-prepare-screen','摇起挡板',true));
  } else if(person===white.passScreen) {
    const plan=w.passApproach?.plan;
    talk.lines.push(plan?.kind==='screen' && plan.usedEvent?'挡板倒在槽里，木头上留了道锤痕。':
      plan?.kind==='screen' && !w.victory?'挡板立在路心。木板的西边能避开正面落来的锤。':'石槽里伏着块木板，一头还拴着铁索。');
  } else if(person===white.passSignal) {
    const plan=w.passApproach?.plan;
    talk.lines.push(w.victory || plan?.usedEvent?'验车用的小铃安静下来。':plan?.kind==='signal'?
      '铜签卡住了铃簧，细绳的另一头系在你的腰带上。':'小铃下有两道窄槽。左边铸着王冠，右边铸着斜纹。');
    if(canPreparePass(w,'signal')) {
      if(w.passApproach?.stampEvent) talk.replies.push(btn('white:pass-signal-crown','把王冠那头插进槽里'),
        btn('white:pass-prepare-signal','把红斜纹那头插进槽里'));
      else talk.notes.push('槽里缺一片验车用的铜签。也许能在商队马车旁找到。');
      if(w.passApproach?.stampEvent && !w.inscription) talk.notes.push('两枚印记也刻在关西的军令碑上。');
    }
  } else if(person===white.ivyWaymark) {
    talk.lines.push('伊芙把木箭头朝东固定好。牌上写着“断旗关”。'+
      (w.destination?'路引里另写了关外的打算。':''));
  } else if(person===white.seal) {
    talk.lines.push(w.seal?'旧蜡上的王冠还在，包干粮的布已经空了。':'旗根夹着一个干瘪的布包，上面有一块王冠封蜡。');
    if(!w.seal) talk.replies.push(btn('white:seal','查看封蜡，收下干粮'));
  } else if(person===white.breadSack) {
    if(bread?.foundEvent) talk.lines.push(...(s.readingRecords?.['white:bread-find']?.body ?? ['布袋还是空的。纸条写着“第一炉面包，送老驿站，钱未付”。']));
    else talk.lines.push(w.victory?'车轮溅湿了布袋。里面还是空的，袋口那张纸条只剩几个墨团。':
      '布袋落在车辙边。磨薄的袋角有些面粉，袋口露出一小截纸条。');
    if(!bread?.foundEvent && !w.victory) talk.replies.push(btn('white:bread-find','翻看布袋上的纸条'));
  } else if(person===white.breadShelf) {
    const placement=breadPlacement(w);
    talk.lines.push(placement==='shelf'?w.breadShelfSeenEvent?'面包还有余温。木签上画着红线，写着“第一炉”。':
      '旅店门边的木架上摆着一盘面包。盘边斜插了一块木签。':
      placement==='packed'?'面包已经装进盖好的木匣，红线木签系在盖扣旁。':
      placement==='inn'?'木架空了。木签翻了面，炭字写着“留给村里”。':
      placement==='shared'?'木架空了。门边的篮子里还放着几块切好的面包。':'木架空了，只在木签下留了一点面粉。');
    if(placement==='shelf' && !w.breadShelfSeenEvent) talk.replies.push(btn('white:bread-shelf','看看面包架上的木签'));
  } else if(person===white.breadRest) {
    talk.lines.push(bread?.restEvent?'长凳上剩着一块盖篮子的布。':
      w.alarm && !villageClear(w)?'门里还有人在避难。等村口安静了再坐下歇息。':'玛菈把长凳拖到了门边。篮子里有一份留给你的面包。');
    if(villageClear(w)){
      talk.lines.push('木头背面有一串小孔。透过它们，几颗星正好落在村子的屋顶上。');
      talk.replies.push(btn('sky:page','把长凳上的星图拓进手记'));
    }
    if(!bread?.restEvent && (!w.alarm || villageClear(w))) {
      if(s.player.hp<6) talk.replies.push(btn('white:bread-rest','坐下吃面包，恢复最多 3 点体力',true));
      else talk.notes.push('现在体力充沛，受伤后可以回来吃。');
    }
  } else if(person===white.ropeTrace) {
    talk.lines.push(w.ropeTraceEvent?'绳结被磨得发亮，木轮刻着一道红斜纹。绳子顺着墙伸向断旗关。':'瞭望楼脚下有一截旧绳，套在一个木轮上。');
    if(!w.ropeTraceEvent) talk.replies.push(btn('white:rope-trace','看看旧绳通到哪儿'));
    else if(!w.inscription) talk.notes.push('可以去断旗关看看那块军令碑。');
  } else if(person===white.bellRope) {
    if(w.victory || !wardenBellAvailable(w)) talk.lines.push('铃绳垂在墙边。军钟已经安静下来了。');
    else if(canPullWardenBell(w)) {
      talk.lines.push('胸甲裂开了，地上的锤印又亮了。现在拉绳，军钟会让它放下重锤。');
      talk.replies.push(btn('white:bell-rope','拉响军钟',true));
    } else if(w.inscription && w.ropeTraceEvent) talk.lines.push('两头的木轮刻着一样的斜纹。等守门人的胸甲裂开、地上又亮起攻击标记时，再拉绳。');
    else if(w.inscription) talk.lines.push('这根绳穿过了刻斜纹的木轮。回村看看瞭望楼下的那头，确认它接到哪里。');
    else if(w.ropeTraceEvent) talk.lines.push('木轮的斜纹和瞭望楼那头一样。检查关内的军令碑，看看拉绳会发生什么。');
    else talk.lines.push('旧绳从墙上的木轮里垂下来，旁边刻了一道红斜纹。');
  } else if(person===white.breadNeighbor) {
    talk.lines.push('玛菈给我留了块热的。来，针线篮挪一挪，这边有座。我常走河边，你想不想认识那条路？');
    if(!bread?.followup) talk.replies.push(btn('white:bread-followup','问河边的小路'));
    else talk.notes.push('从旅店门前往西，到桥东头朝南看。');
  } else if(person===white.breadGuest) talk.lines.push('刚才我一直躲在门后。现在能坐下来吃口热面包了。');
  else if(person===white.postReceiver) {
    talk.lines.push('我从老驿站赶过来的。玛菈还真给我们留了面包。屋顶先钉了两排瓦，这一炉够几个人吃。');
    if(!bread?.followup) talk.replies.push(btn('white:bread-followup','问他路上带了什么'));
    else if(!bread.postGiftEvent) talk.notes.push('关门南边的旧货签下，有一包他留给你的草药。');
  } else if(person===white.villageTrail || person===white.postTag || person===white.rowanNote) {
    const note=person===white.rowanNote;
    const record=s.readingRecords?.[note?'white:rowan-note':'white:bread-inspect'];
    talk.lines.push(...(record?.body ?? [note?'墙边压着一本纸角卷起来的小册子。':
      person===white.villageTrail?'木桩上露出两道白痕。':bread?.postGiftEvent?'货签下的草药已经取走。':'褪色的货签下面压着一包草药。']));
    if(person===white.postTag && !bread?.postGiftEvent) talk.replies.push(btn('white:bread-post-gift','取走旧货签下的草药',true));
    if(!record && (note || !bread?.inspected)) talk.replies.push(btn(note?'white:rowan-note':'white:bread-inspect',
      note?'读巡关笔记':'查看旧记号'));
  } else if(person===white.gate) talk.lines.push('守门人挡在关门前。两扇门关得死紧，一点光也透不进来。');
  else if(w.alarm && !villageClear(w)) {
    talk.lines.push(gateOrder,'车轮压着一支折断的旗杆，马在原地踏步。');
  } else talk.lines.push(w.victory?'商人重新绑紧了车轴，拉车的马正等着套上缰绳。':
    villageClear(w)?'马终于肯吃料了。村外的关门仍关着。':'车轮压着一支折断的旗杆，马在原地踏步。');
  if(person===white.wagon) {
    if(w.victory) talk.replies.push(btn('supply-cart','看看车上的粮食和草药'));
    if(canGuideOpeningActivity(s,catalog,white.boat)) {
      talk.notes.push(w.bridgeRun?.landings[0]?'桥洞里还有人！你那只鸡一直在往回看。':
        '车夫侧耳听了一会儿。“托比在喊救命！快去旅店西边，桥头拴着一条小艇。”');
      talk.replies.push(btn('news-activity:'+white.boat,w.bridgeRun?'回桥头接着救人':'去桥下救船长',true));
    }
    if(villageClear(w) && !w.victory) {
      if(!w.passApproach?.stampEvent) {
        talk.lines.push('两串靴印都朝着车上的印记。车轮下面还卡着件东西。');
        talk.replies.push(btn('white:pass-stamp','查看车印和车轮下的东西'));
      } else talk.notes.push('你拿走了验车铜签。');
      if(canGuideOpeningActivity(s,catalog,white.saddle))
        talk.moreReplies.push(btn('news-activity:'+white.saddle,'问问村南粮仓缺什么人手'));
    }
    if(breadPlacement(w)==='on-wagon') {
      talk.lines.unshift('车板上扎着一只木匣。车夫把写着“老驿站”的货签朝外系好。');
      if(delivery==='old-post' && !bread?.receiptEvent) talk.replies.push(btn('white:bread-receipt','查看车上的面包'));
    } else if(w.victory && delivery==='village') {
      talk.lines.unshift('这一炉面包分给了村里。车上空出来的地方装了一卷油布，正好带去老驿站补屋顶。');
    }
  }
  talk.replies.push(btn('close','离开'));
  return talk;
}
