// Local playtest author. The live author receives the same world facts and uses the normal episode validator.
import {white} from '../../src/contracts/whitebriar.ts';
import {closeMedicine,eastMerchant,missingMedicine,nextGuildChapter} from './sample-guild.mjs';
import {sampleAdventure} from './sample-adventures.mjs';
import {sampleRuinedPost} from './sample-ruined-post.mjs';
import {courtyardWish,sampleCourtyardConcert,sampleStationInquiry,stationWish} from './sample-station-courtyard.mjs';

const pick=(label,outcome,effects={})=>({label,outcome,next:null,pay:null,gain:null,open:false,land:null,witness:null,visitor:null,...effects});
const token=(id,name,role,x,y,text,persona)=>({id,name,role,x,y,text,...(persona && {persona})});
const note=(key,at,node,option,text)=>({kind:'evidence',key,at,node,option,text});
const prop=(kind,x,y,variant=0)=>({kind,x,y,variant});
const land=(x,y,w,h,tile)=>({x,y,w,h,tile});

function firstSite(road) {
  // Keep the middle column clear at the southern spawn and return.
  // Houses occupy five tiles across and three rows up from their anchor.
  const layout = road ? {
    ground:'g',
    patches:[
      land(11,9,3,8,'p'),land(3,8,18,3,'p'),land(3,7,7,1,'s'),
      land(15,3,1,10,'w'),land(16,5,1,6,'s'),land(19,4,4,3,'s')
    ],
    props:[
      prop('ruin',6,4,1),prop('ruin',20,5,2),prop('pine',2,3,1),
      prop('rock',8,6,1),prop('rock',13,5),
      prop('log',7,12),prop('log',18,11),prop('crate',19,8),prop('lantern',11,9)
    ]
  } : {
    ground:'c',
    patches:[
      land(0,0,24,2,'g'),land(0,2,3,13,'g'),land(21,2,3,13,'g'),
      land(4,7,10,5,'p'),land(11,12,3,5,'p'),land(15,4,1,8,'w'),
      land(18,7,3,4,'p'),land(5,13,4,2,'g')
    ],
    props:[
      prop('lodge',6,4),prop('cottage',21,14),prop('oak',2,3),
      prop('fence',3,5),prop('fence',3,6),prop('fence',3,7),prop('fence',21,6),
      prop('garden',6,14),prop('barrel',9,5),prop('stall',6,9,1),prop('lantern',9,7),
      prop('lantern',11,9),prop('crate',19,8),prop('crate',20,9)
    ]
  };
  const clerk = road ? {
    appearanceId:'ferryman',occupation:'留守车夫',want:'找回掉队的蓝篷车',
    knowledge:'亲自沿着浅沟认过商队的车辙和车签',voice:'报车号时总会念两遍',relationships:[]
  } : {
    appearanceId:'red-satchel',occupation:'公会管事',want:'恢复北仓和东货桥的通行',
    knowledge:'掌管柜台的悬赏钱和货桥木板',voice:'把工作和赏钱分开说，金额说得很清楚',relationships:[]
  };
  return {width:24,height:17,...layout,scenery:road?'woodland':'courtyard',open:true,
    passage:road?'去旧王道':'去边境城的冒险者公会',
    people:[token('board',road?'车辙旁的旧纸条':'铜钉悬赏板','sign',11,11,road?'一张写着商队记号的纸条被雨水泡软了。':'这里可以接悬赏。赶走北边仓库的盾灵，能拿三枚金币。东边的货桥也坏了，修好并走过去，能拿两份口粮。'),
      token('clerk',road?'留守车夫勒安':'公会管事泰丝','resident',9,9,road?'最后一辆车还没回来。去看车辙旁的旧纸条，再决定从哪边找。':'我是泰丝，管着这里的赏钱和修桥用的木板。看看悬赏板，选一件你愿意帮忙的事。',clerk)],
    ...(road?{}:{encounters:[{id:'buckler',name:'散落的旧盾灵',behavior:'mark',loot:'grain',x:17,y:6}]})};
}

import {trialDrafts,trialTrips} from './sample-playbooks.mjs';
import {expandPlaybook} from '../../src/server/playbooks.mjs';
export function sampleFrontier(request) {
  const a=request.activity, index=a.clues.length-1, clue=a.clues[index];
  const base={basisIndex:index,possibility:'接着旅人亲手留下的经过，在当地办成一件可回访的小事。'};
  const words=request.journey?.goal ?? request.story?.detail;
  if(['chapter','opening'].includes(request.journey?.kind)&&request.deliveryScope!=='entry_fragment') {
    const key=Object.keys(trialTrips).find(id=>words?.replace(/[。！？]$/u,'')===trialTrips[id].slice(0,-1));
    if(key) return expandPlaybook(request,trialDrafts[key]);
  }
  if(words?.replace(/[。！？]$/u,'')==='去桦林旧哨所，救出被困的送信人')
    return sampleRuinedPost(request);
  if(words===stationWish && request.journey?.kind!=='continuation') return sampleStationInquiry(request);
  if(words===courtyardWish && request.journey?.kind!=='continuation') return sampleCourtyardConcert(request);
  const adventure=sampleAdventure(base,request);
  if(adventure) return adventure;
  if(request.journey?.kind==='chapter') {
    const {goal,anchorId}=request.journey;
    const draft=nextGuildChapter(base,a.world,goal,anchorId,clue.eventId);
    if(draft) return draft;
    return {capabilityGap:true,reason:'这份试玩样稿还没有你说的地点。先前到过的地方仍可以回访。'};
  }
  if(request.story?.origin===white.village && request.journey?.kind!=='continuation') {
    const guild=/公会|悬赏/.test(request.story.detail);
    const road=!guild && /商队|驿道|王道/.test(request.story.detail);
    if(!road && !guild) return {capabilityGap:true,reason:'回到伊芙或关门处，可以换一条路引。你也可以去旧哨所找人，或去听一场演出。'};
    const site=firstSite(road);
    if(road) {
      site.people.push(token('sprig','挂着商队蓝布的青叶','herb',17,10,'车辙在长着青叶的背风处拐了弯。'));
      return {...base,name:'旧王道',english:'The Missing Wagon',arrival:'出了断旗关，两道车辙在浅沟旁分开。旁边有一张画着蓝色车篷的纸条。',
        episode:{anchor:white.gate,site,playContract:{purpose:'discovery',localGoal:'查看断轮或蓝布，找最后一辆车',
          intentEventRefs:clue.eventId?[clue.eventId]:[],factsUsed:[],promises:[],
          chapterEnds:[{nodeId:'axle',choiceIndex:0,state:'completed',nextGoals:[]},
            {nodeId:'sample',choiceIndex:0,state:'completed',nextGoals:[]}]},moments:[
          {id:'trace',on:'choice',at:'board',text:'浅沟那边有个断车轮，另一边挂着块蓝布。先查哪一处？',
            reading:{title:'车队留下的纸条',paragraphs:['纸条左上角画着一块蓝布，布上有三道纹。','纸条下面还空着一格，等找到最后一辆车，再填上车号。']},choices:[
            pick('用旧板接通断轮那一边','旧木板搭住浅沟，轮辙通向北边的废栈。',{next:'axle',land:{x:15,y:7,w:1,h:1,tile:'b'}}),
            pick('沿蓝布去找商队的药样','车夫指出东边背风地那团挂布的青叶。',{next:'sample'}),
            pick('猜他们已经把车拉回村了','勒安翻开车簿。进村的车要割下布角交给他，你可以去比比车簿上最后一块布。',{next:'check-book'})]},
          {id:'check-book',on:'choice',at:'clerk',text:'勒安把最后进村的车签摊给你。上面缝着两道白纹，纸条上的末车却画了三道。',
            choices:[pick('放下原来的猜测，查东边的蓝布','两辆车的纹数不同。背风处还挂着一角蓝布，看看上面有几道纹。',{next:'sample'}),
              pick('回浅沟，拿车轴上的印来比','你把旧板搭过浅沟。可以从这里走到断轮旁，再看轴上的铅印。',{next:'axle',land:{x:15,y:7,w:1,h:1,tile:'b'}})]},
          {id:'axle',on:'reach',at:'site',tile:{x:16,y:7},text:'走过浅沟上的木板，看看断轮旁的小铅印。',choices:[
            pick('查看车轮旁的铅印','铅印上的缺口与失车货号吻合。车夫把最后一辆车的位置填进名册。',{witness:{at:'clerk',text:'那辆缺轮的蓝篷还在废栈，你留的木板正好够我推车过去。'}})]},
          {id:'sample',on:'harvest',at:'site',item:'herb',text:'去采挂着蓝布的青叶草，看看布上有没有车号。',choices:[
            pick('认出商队车号','布角上的车号与旧签相同。车夫终于知道最后一辆车往哪里走了。',{witness:{at:'clerk',text:'布角上的车号找到啦。剩下的车马我自己去接。'}})]}],
          changes:[note('wagon-book','board','axle',0,'末车已定位于废栈，浅沟可推车。'),note('cloth-book','board','sample',0,'末车的蓝布已认出，名册补上了车号。')]}};
    }
    site.people.push(
      token('east-post','东货桥的卸货牌','sign',18,8,'这里是东岸货车卸货的地方。车到了，会在牌边停下。'),
      token('north-ledger','北仓的单据箱','sign',18,4,'北仓把卸货单和收货账放在这里。')
    );
    return {...base,name:'边境城的冒险者公会',english:'The Grey Thorn Guild',arrival:'边境城的冒险者公会开着门。冒险者来这里找活干、领报酬。进门就能看见柜台旁的悬赏板。',
      ...(clue.eventId && {editorial:{sourceEventIds:[clue.eventId],question:'公会哪一条货路可以先恢复？',
        decision:'选择解决北仓盾灵或修好东货桥，再亲手验证。',consequence:'盾灵倒下后才能按战斗结算；过桥时商人实地出现。',
        distinction:'兑现路引提出的公会目标，为后面的药箱去向留下两种现场入口。'}}),
      episode:{anchor:white.gate,site,playContract:{purpose:'objective',localGoal:'赶走北边仓库的盾灵，或修好东边的货桥',
        intentEventRefs:clue.eventId?[clue.eventId]:[],factsUsed:[],promises:[{
          id:'north-storehouse',acceptedBy:{nodeId:'bounty',choiceIndex:0},completionNodeIds:['shield'],
          targetRefs:['buckler'],payoffRefs:[{nodeId:'shield',choiceIndex:0,expectedEffect:{kind:'gain',item:'gold',amount:3}}],
          revisitRefs:['clerk','board'],allowPriorEvidence:true,defer:null
        },{
          id:'east-cargo-bridge',acceptedBy:{nodeId:'bounty',choiceIndex:1},completionNodeIds:['walk-bridge'],
          targetRefs:['site'],payoffRefs:[{nodeId:'walk-bridge',choiceIndex:0,expectedEffect:{kind:'gain',item:'grain',amount:2}}],
          revisitRefs:['clerk','board'],allowPriorEvidence:false,defer:null
        }]},moments:[
        {id:'bounty',on:'choice',at:'board',text:'北边仓库门口有一面会动的盾，工人不敢去拿货。东边的货桥也塌了一截，车过不去。你愿意先帮哪一件？',
          reading:{title:'公会要请人帮的忙',paragraphs:['赶走北边仓库的盾灵，可拿三枚金币。','东边的货桥铺上木板后，要走过去试试稳不稳。走过去可拿两份口粮。']},choices:[
          pick('接下赶走盾灵的悬赏','泰丝记下了你的名字。悬赏写着，打败北边仓库的盾灵，就能拿三枚金币。',{next:'shield'}),
          pick('领木板搭通货桥','你把公会的木板扣在东侧的断口，货桥通了。',{next:'walk-bridge',land:{x:15,y:8,w:1,h:1,tile:'b'}})]},
        {id:'shield',on:'victory',at:'site',text:'到北边的仓库，打败门口的盾灵。',choices:[
          pick('确认盾灵已经散去','盾灵的残片掉在北仓门口。泰丝当场结清三枚赏金。',{gain:{item:'gold',amount:3},witness:{at:'clerk',text:'三枚赏金已付清。北仓工人今天敢来取货了。'}})]},
        {id:'walk-bridge',on:'reach',at:'site',tile:{x:15,y:8},text:'走上刚铺好的木板，试试桥稳不稳。',choices:[
          pick('确认桥走得稳','木板稳稳托住脚步。公会发了两份口粮，东岸药商祝芹到了卸货牌旁。',{
            gain:{item:'grain',amount:2},visitor:eastMerchant,
            witness:{at:'clerk',text:'你把东货桥走通了。祝芹跟着药车到了卸货牌旁，北仓那边还得看仓管手里的账。'}
          })]}],
        changes:[note('reward','board','shield',0,'北仓悬赏已结，实付三枚金币。'),note('bridge','board','walk-bridge',0,'东货桥已验，实付两份粮。')]}};
  }
  const evidence=a.causalEvents?.find(e=>e.eventId===clue.eventId);
  const previous=request.recentPlay?.findLast(p=>p.lastAction && p.lastAction.eventId &&
    (p.lastAction.eventId===clue.eventId || evidence?.causeEventIds.includes(p.lastAction.eventId)));
  const step=previous?.lastAction?.nodeId ?? evidence?.payload.nodeId;
  if(!step) return {capabilityGap:true};
  const sourceId=previous?.lastAction?.regionId ?? evidence?.payload.opportunityId;
  const board=sourceId?.replace(/\/scene$/,'/board');
  const guildSite=a.world.frontier?.firstSite ??
    a.world.places.find(place=>place.id.endsWith('/north-ledger'))?.region;
  const clerk=guildSite?.replace(/\/scene$/,'/clerk');
  if((step==='aid' || step==='disposition' && evidence?.payload.terminal) && clerk &&
     a.world.places.some(p=>p.id===clerk)) {
    const caregiver=step==='aid' && a.world.places.find(place=>place.id===sourceId?.replace(/\/scene$/,'/caregiver'))?.id;
    return closeMedicine(base,clerk,caregiver,clue.eventId);
  }
  if((step==='shield' || step==='walk-bridge') && sourceId)
    return missingMedicine(base,a.world,sourceId,clue.eventId) ?? {capabilityGap:true};
  if(!board || !a.world.places.some(p=>p.id===board)) return {capabilityGap:true};
  if(step==='trace') {
    const repairing=evidence?.payload.option===0;
    const at=sourceId.replace(/\/scene$/,'/clerk');
    return {...base,name:'车夫留下的纸条',
      english:'The Carter’s Mark',
      arrival:'旁边放着一张小纸条。你可以把刚才选的做法记在上面。',
      episode:{anchor:at,site:null,playContract:{purpose:'reaction',localGoal:'留下纸条，记下你刚才的做法',
        intentEventRefs:[],factsUsed:[clue.eventId].filter(Boolean),promises:[]},moments:[{id:'mark',on:'choice',at,
        text:repairing?'要在纸条上写下木板从哪里来吗？':'纸条还空着。要把你打算往哪边找画上去吗？',
        choices:[pick('在纸条上记下做法','你把刚才选的做法记下来，把纸条夹在旁边。',{
          witness:{at,text:repairing?'纸条上写着木板是从哪里来的。':'纸条上画着你要去找的方向。还得去那边看看才能知道结果。'}})]}]}};
  }
  if(!['axle','sample'].includes(step))
    return {capabilityGap:true,reason:'这件事已经办妥。可以回访经手的人，或找路引上的其他线索。'};
  const at=white.inscription;
  return {...base,name:'断旗关的末车记录',english:'The Last Wagon on the Gate Record',
    arrival:'你核对过的末车线索可以带回断旗关。军令碑旁的旧钉还挂得住一张车签。',
    episode:{anchor:at,site:null,playContract:{purpose:'closure',localGoal:'回军令碑旁留下已查实的末车线索',
      intentEventRefs:[],factsUsed:[clue.eventId].filter(Boolean),promises:[],chapterEnds:[{nodeId:'record',choiceIndex:0}]},moments:[{id:'record',on:'choice',at,
      text:'旧碑脚下留着挂车签的铁钉。把你亲自查出的末车线索留给往来的车夫吗？',
      choices:[pick('把末车记录挂在碑旁','你写下线索的出处，把这张可以核对的记录挂到旧钉上。',{
        witness:{at,text:'碑旁这张末车记录出自你的亲手查验。'}})]}],
      changes:[note('wagon-record',at,'record',0,'军令碑旁多了一张写着末车线索的车签。')]}};
}
