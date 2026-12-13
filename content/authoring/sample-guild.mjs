// Deterministic guild playtest. What happened to the crate is fixed across routes.
export const northGateGoal='去北门巡查货仓的铁甲守卫';
export const dispensaryGoal='去药房核对蓝绳药箱的进货记录';
export const stoneFieldGoal='去南坡石田核对蓝绳药材的采收批次';

const pick=(label,outcome,effects={})=>({label,outcome,next:null,pay:null,gain:null,open:false,land:null,witness:null,visitor:null,...effects});
const node=(id,at,text,choices,reading)=>({id,on:'choice',at,text,choices,...(reading && {reading})});
const item=(item,amount)=>({item,amount});
const witness=(at,text)=>({at,text});
const record=(key,at,node,option,text)=>({kind:'evidence',key,at,node,option,text});
const prop=(kind,x,y,variant=0)=>({kind,x,y,variant});
const tile=(x,y,w,h,tile='p')=>({x,y,w,h,tile});
const marker=(id,name,x,y,text)=>({id,name,x,y,text,role:'sign'});
const document=(title,...paragraphs)=>({title,paragraphs});
const at=(id,local)=>id.replace(/\/scene$/,'/'+local);
const facts=(eventId)=>eventId?[eventId]:[];
const explanation=(eventId,question,decision,consequence,distinction)=>({
  sourceEventIds:facts(eventId),question,decision,consequence,distinction
});
const profile=(appearanceId,occupation,want,knowledge,voice,relationships=[])=>({
  appearanceId,occupation,want,knowledge,voice,relationships
});

export const eastMerchant={
  id:'east-carrier',near:'east-post',name:'东岸药商祝芹',role:'traveller',
  text:'这车药今天才过桥。我亲眼看见车夫掉头去侧屋。要知道他卸了什么，得看车上那截封绳。',
  persona:profile('merchant','东岸药商','追到这趟药最后卸在哪儿','亲眼看见车夫把车赶进侧屋旁的小街','只报自己当场看到的经过',['local/clerk'])
};

export function missingMedicine(base,world,region,eventId) {
  const clerk=at(region,'clerk'), merchant=at(region,'east-carrier'), ledger=at(region,'north-ledger');
  const known=id=>world.places.some(place=>place.id===id);
  const bridge=known(merchant);
  const warehouse=known(ledger) && world.encounters?.some(foe=>foe.id===at(region,'buckler') && foe.hp===0);
  if(!known(clerk) || !bridge && !warehouse) return;
  const name='公会少了三份草药';
  const goal='查清三份草药去了哪里，再决定怎么交付';
  const opening=[],branches=[],changes=[];
  const carrier='west-copy', book='ledger-copy';
  if(bridge) {
    opening.push(pick('接找药的委托，问东桥的祝芹','祝芹刚跟着药车过桥。去东桥另一头问她。',{next:'carrier'}));
    branches.push(node('carrier',merchant,'祝芹把一截蓝封绳摊在掌心。她看见车夫把这一车赶进旁边的小街。',
      [pick('看封绳，问药车卸在哪','祝芹指向侧屋。车夫走时告诉过她，整箱都放在那里。他想问公会能不能匀一份药给病人。',{
        open:true,next:'box',witness:witness(merchant,'箱子放在侧屋，车夫怕药在街上淋坏。我没看过北仓的账。')
      })],document('祝芹掌心的封绳','蓝绳只在靠结的一端剪断。系在药箱上的结没有解开。')));
    changes.push(record('carrier-saw-cart',merchant,'carrier',0,'祝芹见过车夫把车赶进小街。车夫指认侧屋，还说自己想拿一份药给病人。'));
  }
  if(warehouse) {
    opening.push(pick('接找药的委托，去北仓对账','盾灵已经不在了。去北仓入口看卸货单和货架记录。',{next:'ledger'}));
    branches.push(node('ledger',ledger,'北仓里有两张单。卸货单在巳时写着“搬离货台”，收货账把这笔勾成了“已上货架”。架上那一格却空着。',
      [pick('对照两张单的时辰','两张单写的是同一箱货。卸货单背面还写着“侧屋”。收货账画勾时，仓管连箱子都没见着。',{
        open:true,next:'box',witness:witness(ledger,'北仓没签收这箱药。卸货单记着侧屋，车夫为什么把它送过去还不知道。')
      })],document('同一箱药的两张单','卸货单。巳时，蓝绳箱，搬离货台。','收货账。巳时，蓝绳箱，已上货架。货架上这格是空的。')));
    changes.push(record('books-disagree',ledger,'ledger',0,'同一箱药只离开货台，账上却勾成已经上架。卸货单指向侧屋。'));
  }
  if(!bridge || !warehouse) {
    const key=bridge?book:carrier, name=bridge?'卸货单':'车夫口信';
    const limits=bridge?'副本只能证明药箱的去向。':'口信只说箱子放在哪儿。';
    const copied=bridge?'副本背面写着“蓝绳箱，侧屋暂放”。':'车夫口信里说“蓝绳箱在侧屋，封口没动”。';
    const index=opening.length;
    opening.push(pick('花一枚金币买'+name+'的副本',copied+limits,{
      pay:item('gold',1),open:true,next:'box',witness:witness(clerk,copied+limits)
    }));
    changes.push(record(key,clerk,'search',index,copied+limits));
  }
  const site={
    width:20,height:15,ground:'c',scenery:'quay',open:false,passage:'去蓝绳药箱所在的侧屋',
    patches:[tile(0,0,20,3,'g'),tile(17,3,3,12,'g'),tile(8,5,4,10),tile(5,6,7,3)],
    props:[prop('cottage',5,6),prop('lantern',8,8),prop('crate',15,6),prop('barrel',14,5),prop('oak',18,3)],
    people:[
      marker('door','侧屋门口的小灯',9,10,'灯是亮的。顺着墙边往里走能看见码货的地方。'),
      marker('box','蓝绳药箱',12,6,'箱盖上刻着三道细线，提手旁搭着一截蓝绳。')
    ]
  };
  const caregiver={
    id:'caregiver',near:'door',name:'照料者许冬',role:'resident',
    text:'我来找车夫。临出门时，家里还有人在等我照料。',
    persona:profile('headcloth','照料病人的邻居','为家里发热的人取得一份药','知道病人的情况，能带人查自己的药房收据','说起自家事很直接')
  };
  changes.push(
    record('sealed-box','box','box',0,'蓝绳箱的封签完整，箱里有三份草药。已把三份草药取出。'),
    record('all-returned',clerk,'disposition',0,'泰丝收回三份草药，付了三枚金币。这箱药没有分给病人。'),
    record('two-returned',clerk,'disposition',1,'泰丝收回两份草药，付了一枚金币。剩下的一份还要亲手交给许冬。'),
    record('caregiver-received','door','aid',0,'许冬亲手收下一份草药，愿意让旅人查自己手里的药房收据。')
  );
  const promises=opening.map((_choice,choiceIndex)=>({
    id:'missing-medicine-'+choiceIndex,acceptedBy:{nodeId:'search',choiceIndex},
    completionNodeIds:['disposition'],targetRefs:[clerk],revisitRefs:[clerk],allowPriorEvidence:false,defer:null,
    payoffRefs:[{nodeId:'disposition',choiceIndex:0,expectedEffect:{kind:'gain',...item('gold',3)}},
      {nodeId:'disposition',choiceIndex:1,expectedEffect:{kind:'gain',...item('gold',1)}}]
  }));
  return {...base,name,english:'The Blue Cord Medicine',arrival:'公会的单上记着三份草药，货架上却空着。泰丝在柜台旁，愿意把手上的线索给你看。',
    editorial:explanation(eventId,'为什么三份草药记成到了北仓，却不在货架上？',
      '沿车辙问东岸药商或对照北仓的两张单，找到药箱以后选择交回多少。',
      '药箱只能取一次。回交扣药，分药给许冬后另记一份当面收据。','此前开路或清仓使查药成为可能，这次查同一批货的实际去处。'),
    episode:{anchor:clerk,site,playContract:{purpose:'objective',localGoal:goal,intentEventRefs:[],factsUsed:facts(eventId),promises},
      moments:[
        node('search',clerk,'药商送来三份草药，仓管却没在货架上找到。你打算从哪儿找？'+
          (!bridge || !warehouse?'手里缺的那一路，我这里有一份副本，抄一份要一枚金币。':''),opening),
        ...branches,
        node('box','box','侧屋里摆着蓝绳药箱。封签还在。打开看一眼，核对箱里的数目。',
          [pick('开箱清点，取走三份草药','蓝绳下的封签完整。你清点过，箱里正好有三份草药。你把药收进包里，空箱留在侧屋。',{
            gain:item('herb',3),next:'disposition',witness:witness('box','蓝绳药箱已经空了。三份草药都从这里取出。')
          })]),
        node('disposition',clerk,'三份都交回，我按原价付三枚金币。想留一份给病人也行，公会收两份，付一枚金币。留的那份请亲手交给许冬。',
          [pick('交回三份草药，领三枚金币','你交出三份草药。泰丝付给你三枚金币，把这批货重新点收入账。',{
            pay:item('herb',3),gain:item('gold',3),witness:witness(clerk,'三份药都回仓了。我把货架上的数目重新记了一遍。许冬还没从这箱拿到药。')
          }),pick('交回两份草药，留一份救人','你交出两份草药。泰丝付给你一枚金币。许冬已经到了侧屋门口，她还在等留下的那一份。',{
            next:'aid',pay:item('herb',2),gain:item('gold',1),visitor:caregiver,
            witness:witness(clerk,'两份回仓，留的一份可交给许冬。她是否收下，要问她本人。')
          })]),
        node('aid','caregiver','许冬在侧屋门口等着。给她一份草药，她愿意把手里的药房收据拿出来供你查对。',
          [pick('把一份草药交给许冬','许冬接过草药。她把自家的药房收据留在身边，答应你下次可以拿来核对。',{
            pay:item('herb',1),witness:witness('caregiver','药是你亲手交给我的。以后要对药房的单子，来找我拿我手里的收据。')
          })])
      ],changes}};
}

export function closeMedicine(base,clerk,caregiver,eventId) {
  const helped=!!caregiver;
  const nextGoals=helped
    ? [{words:dispensaryGoal,anchorId:caregiver}]
    : [{words:northGateGoal,anchorId:clerk}];
  return {...base,name:'泰丝结清这笔药账',english:'Close the Medicine Ledger',
    arrival:'泰丝翻到蓝绳药箱那一页。她还没在账边盖章，想先听你核对最后一笔。',
    editorial:explanation(eventId,'药箱找回之后，仓管到底应该怎样记这笔？','亲手核对进仓数量；确认以后另有与去向对应的机会。',
      '收货数写入泰丝手里的回访记录。下一章须再次明确选择。','这里结的是货账，不再查药箱去处。'),
    episode:{anchor:clerk,site:null,playContract:{purpose:'closure',localGoal:'回公会与泰丝核对蓝绳箱的收货数',
      intentEventRefs:[],factsUsed:facts(eventId),promises:[],chapterEnds:[{nodeId:'close-ledger',choiceIndex:0,nextGoals}]},
      moments:[node('close-ledger',clerk,helped
        ?'我这里收了两份药。柜里还空着一格，账上该写那份没入仓。看看这样记对不对？'
        :'我已经点过三份草药。这次我想等药真放上架，再在账上盖章。你来看看数目。',
      [pick(helped?'确认公会收到两份':'确认公会收到三份',
        helped?'泰丝只登记实际入仓的两份。未入仓的那份单独记在账边，免得下次又算重。':'泰丝按货架上的三份盖了收讫章，把旧的勾划销。',{
          witness:witness(clerk,helped?'这页有两份实收。留给许冬的那份，我们没有盖进仓的章。':'这页有三份实收。以后北门货仓的收货记录，也等实物到手再盖章。')
        })])],
      changes:[record(helped?'closed-partial':'closed-full',clerk,'close-ledger',0,
        helped?'账已结，两份进仓，另一份没入仓。':'账已结，三份都进了北仓。')]}};
}

export function nextGuildChapter(base,world,goal,anchor,eventId) {
  const requests=goal?.split(/[，。；、]/u).filter(clause=>!/不去|不想|不要|不查|别去/.test(clause) &&
    /去|回|问|查|核|看|巡|找|对/.test(clause)) ?? [];
  const wantsDispensary=goal===dispensaryGoal || requests.some(clause=>/药房/.test(clause) &&
    !/(?:南坡|东岸|西岸|北岸|旧驿|木桥村|断旗关).{0,5}药房/.test(clause) &&
    /蓝绳|药箱|收据|进货|发货|来路|来源/.test(clause));
  const wantsNorthGate=goal===northGateGoal || requests.some(clause=>/北门/.test(clause) && /货仓|守卫|铁甲/.test(clause));
  if(wantsDispensary) {
    const caregiver=world.people?.find(person=>person.entityId===anchor && anchor.endsWith('/caregiver'));
    if(!caregiver || !world.localEvidence?.some(e=>e.at===anchor.replace(/\/caregiver$/,'/door') &&
       e.id.endsWith('/caregiver-received') && caregiver.witnessed.includes(e.eventId))) return;
    const chapterEnds=['file-sample','carry-sample'].map(nodeId=>({
      nodeId,choiceIndex:0,nextGoals:[{words:stoneFieldGoal,anchorId:'orders'}]
    }));
    const site={width:18,height:14,ground:'s',scenery:'quay',open:true,passage:'进石埠药房',
      patches:[tile(8,3,3,11),tile(5,5,8,3),tile(0,0,18,3,'g'),tile(0,3,2,11,'g')],
      props:[prop('lodge',4,6),prop('barrel',5,8),prop('lantern',8,8),prop('garden',14,4)],
      people:[marker('orders','石埠药房的收据簿',11,6,'柜上有两张湿过的进货单，日期紧挨着。'),
        marker('rack','后院晒架',14,7,'两捆药并排晾着，各挂了一块木签。'),
        {id:'grower',name:'药农钟荷',role:'worker',x:7,y:10,text:'我在这儿等店里验货。绳子是谁打的，看结就认得出。'},
        marker('shelf','分药柜',7,8,'柜里放着两只药样匣，盖上留着插签的缝。')]};
    return {...base,name:'石埠药房',english:'The Stone Quay Dispensary',arrival:'药房入口挂着低低的一盏灯。沿柜台边往前走，蓝绳的一头压在收据簿下面。',
      editorial:explanation(eventId,'两张进货单都写着蓝绳，该拿哪批药留样？','对照收据、晒架和采药人的绳结，再决定药样放在哪里。',
        '可以在分药柜留下对样，也可以从钟荷手里领走一份。','已结清的三份药仍归原主，这次查的是留样批次。'),
      episode:{anchor,site,playContract:{purpose:'discovery',localGoal:'用许冬的收据查清该留哪批药作样',
        intentEventRefs:facts(eventId),factsUsed:[],promises:[],chapterEnds},
        moments:[
          node('compare','orders','两张进货单都写着蓝绳，一张雨前，一张雨后。许冬的收据边上画了三个结，日期被水洇开了。',[
            pick('去后院看两捆药的货签','后院两捆药各有一块木签，先从那里查。',{next:'check-tags'}),
            pick('拿收据问来交药的钟荷','钟荷收了手里的绳，招呼你去柜台西头。',{next:'ask-knots'})],
            document('两张进货单','雨前收，蓝绳。雨后收，蓝绳。','许冬的收据只看得清三个结。')),
          node('check-tags','rack','旧签上写着“南坡，雨前”，签孔只剩绳头。新签写着“南坡，雨后”，绳上是两个结。',[
            pick('先把三结收据配给雨前那张','得问清旧绳断以前有几个结。钟荷还在店里。',{next:'ask-knots'}),
            pick('看看新签背面的墨印','新签背面透着一个圆印。把它拿到分药柜的灯下，能看清印子压在什么上面。',{next:'check-seal'})]),
          node('check-seal','shelf','印泥从纸背一直印到第二个结上，中间的墨线没有断。柜上的废签盒还留着旧绳和一小角纸。',[
            pick('放回新签，取旧绳比缺口','雨后这一捆没有换过绳。你拿起旧绳和纸角，去晒架试试撕口。',{next:'match-stub'})]),
          node('ask-knots','grower','钟荷从围裙兜里摸出一截旧绳。她每次只剪开最外面的活结，里面的结就是采药日的记号。',[
            pick('把旧绳放到许冬的收据旁','三个结的位置都合得上。钟荷指给你看，剪口边还夹着旧签的一角。',{next:'match-stub'})]),
          node('match-stub','rack','把旧绳上的纸角放到雨前的货签旁，撕口刚好合上。雨后那张完整无缺。钟荷留了雨前的一份样草。',[
            pick('给药房留一份对样','你请钟荷把样草留在店里。分药柜有只空匣，可以把签插好。',{next:'file-sample'}),
            pick('向钟荷领一份对样','钟荷说愿意把自己的备用样草送你，去她那里拿。',{next:'carry-sample'})]),
          node('file-sample','shelf','空匣的插签槽里还塞着一张没写的纸。',[
            pick('写好雨前的采药日，把样草入匣','你把样草放进左匣，插好签。收据簿里补上了那行小字，南坡石田，雨前采收，蓝绳三结。',{
              witness:witness('shelf','左匣里是南坡雨前的样草，插签上画着三个绳结。')})]),
          node('carry-sample','grower','钟荷用旧绳把一份样草扎好，递给你。',[
            pick('收下钟荷留的一份样草','你带走一份雨前的样草。钟荷在收据簿里添上你的名字，旁边是产地，南坡石田。',{
              gain:item('herb',1),witness:witness('grower','我把雨前那捆的样草交给你了。雨后的那捆还在架上。')})])],
        changes:[...[0,1].map(i=>record('medicine-origin','orders','match-stub',i,'旧签和纸角吻合，收据对应南坡石田雨前那一批。')),
          record('sample-filed','shelf','file-sample',0,'雨前样草已留在药房分药柜的左匣。'),
          record('sample-taken','grower','carry-sample',0,'钟荷把自己留的一份样草交给旅人。')]}}; 
  }
  if(goal===stoneFieldGoal || requests.some(clause=>/南坡石田/.test(clause) && /采收|批次|采药|蓝绳/.test(clause))) {
    if(!anchor?.endsWith('/orders') ||
       !world.localEvidence?.some(e=>e.at===anchor && e.id.endsWith('/medicine-origin'))) return;
    const site={width:20,height:15,ground:'g',scenery:'woodland',open:true,passage:'沿田埂去南坡石田',
      patches:[tile(9,0,3,15),tile(4,7,12,3),tile(14,3,5,5,'s')],
      props:[prop('ruin',4,4),prop('garden',15,4),prop('garden',17,4),prop('fence',16,7),prop('lantern',9,8),
        prop('crate',14,8),prop('crate',16,8),prop('rock',4,9)],
      people:[
        marker('fork','南坡田埂的分路牌',9,10,'西边是药农休息的石棚。东边的晒架旁挂着还没送走的货签。'),
        {id:'grower',name:'石田药农钟荷',x:6,y:6,role:'worker',text:'田埂下那块石板还能坐。想查哪批药，给我看看你手上的记号。',
          persona:profile('braid','南坡石田的药农','分清雨前和雨后扎起来的两批药','亲手采了雨前的药，知道哪条绳是自己打的','先看绳结，再说哪一天的事')},
        marker('rack','晒架上的两张批次签',14,6,'一张旧签上画着三个结。架上的新药只扎了两个结。')
      ]};
    return {...base,name:'南坡石田',english:'The South Slope Herb Beds',arrival:'田埂把石棚与晒架分在两边。沿脚下的土路往北，先看分路牌。',
      editorial:explanation(eventId,'蓝绳箱来自石田的哪次采收？','向亲手采药的钟荷出示记号，或亲自在晒架对照两份批次签。',
        '药农给一份备用草药作为样品，或在晒架记录另一批仍没出货的药。','沿药房查明的真实产地核对采收日期与绳结。'),
      episode:{anchor,site,playContract:{purpose:'discovery',localGoal:'到石棚或晒架，核对蓝绳药箱的采收批次',
        intentEventRefs:facts(eventId),factsUsed:[],promises:[],
        chapterEnds:[{nodeId:'ask-grower',choiceIndex:0},{nodeId:'check-rack',choiceIndex:0}]},
        moments:[
          node('field-path','fork','药房记着蓝绳打了三个结。西边的钟荷亲手捆过药，东边的晒架也有批次签。先去哪边？',
            [pick('去石棚问钟荷','你收好收据，沿西边的田埂去石棚。',{next:'ask-grower'}),
              pick('去晒架对批次签','两张货签都挂在东边晒架上。去核对绳上的结。',{next:'check-rack'})]),
          node('ask-grower','grower','钟荷见到收据上的三个结，把手边捆了一份的药草递到你面前。她说这份是同一天采了留着对样的。',
            [pick('核对三个结，领走一份药样','钟荷认出三个结是她自己打的，记的是下雨前一天的收成。你带走她留的一份药样。',{
              gain:item('herb',1),witness:witness('grower','三个结是下雨前一天的药。你带走的样草就留自那一批。')
            })]),
          node('check-rack','rack','旧签写着下雨前一天采的药，三个结，送石埠。新签写着雨后采的药，两个结，还在晒架上。',
            [pick('把两批药的去向分开记','你把旧签和新签的记号分开记下。三个结那批已送石埠，两个结这批还没发货。',{
              witness:witness('rack','三个结那批是雨前采的，已送石埠。两个结是雨后新药，仍在晒架上。')
            })],document('石田的两张采收签','雨前一天，三结，已发石埠。','雨后，二结，留晒架。'))
        ],changes:[
          record('grower-batch','grower','ask-grower',0,'钟荷认出三个结是雨前一日亲手打的，认出了送往石埠的那批药。'),
          record('rack-batch','rack','check-rack',0,'晒架对单确认雨前药送石埠。雨后药是另一批，还没出货。')
        ]}};
  }
  if(!wantsNorthGate || !anchor?.endsWith('/clerk') ||
     !world.localEvidence?.some(e=>e.at===anchor && e.id.endsWith('/closed-full'))) return;
  const site={width:20,height:15,ground:'g',scenery:'woodland',open:true,passage:'去北门货仓巡查',
    patches:[tile(9,4,3,11),tile(6,5,9,3),tile(14,3,4,3,'s')],
    props:[prop('ruin',5,4),prop('rock',15,10),prop('pine',18,4),prop('lantern',8,10),
      prop('crate',15,4),prop('crate',16,4),prop('crate',17,4)],
    people:[marker('shift','北门巡查牌',9,10,'一副空盔甲守在北面的货仓边。它一举锤，留意地上的预警。'),
      marker('hook','货仓记数牌',13,5,'前几次巡查的人都在这里只写了货的件数。')],
    encounters:[{id:'watch',name:'北门铁甲守卫',behavior:'guard',loot:'grain',x:12,y:6}]};
  return {...base,name:'北门货仓',english:'The North Gate Storehouse',arrival:'北门的货仓藏在塌了一半的墙后。巡查牌就在路边，牌后能看见铁甲守卫。',
    editorial:explanation(eventId,'旧守卫让哪条取货路过不去？','先赶走守卫，或绕过它的警戒去看货牌。','在货牌留下实走路线，或登记守卫已经散去。','把实际查清的货路留给下一班取货的人。'),
    episode:{anchor,site,playContract:{purpose:'objective',localGoal:'在北门货仓试一条安全的取货路',
      intentEventRefs:facts(eventId),factsUsed:[],chapterEnds:[{nodeId:'mark-count',choiceIndex:0},{nodeId:'mark-bypass',choiceIndex:0}],
      promises:[{
        id:'north-watch',acceptedBy:{nodeId:'scout',choiceIndex:0},completionNodeIds:['stop-guard'],targetRefs:['watch'],
        payoffRefs:[{nodeId:'stop-guard',choiceIndex:0,expectedEffect:{kind:'witness',at:'hook'}}],
        revisitRefs:['hook'],allowPriorEvidence:true,defer:null
      }]},
      moments:[node('scout','shift','货仓的铁甲会向前挥锤。挨过打，它还会盯住一处砸地。可以等它收招再打，也可以绕外墙去查货。',
        [pick('先赶走铁甲守卫','要走货仓中间的路，先打败铁甲守卫。',{next:'stop-guard'}),
          pick('绕开铁甲，去看外排货','可以沿外墙绕出去。去货仓记数牌试试这条路。',{next:'mark-bypass'})]),
      {id:'stop-guard',at:'site',on:'victory',text:'赶走横在货仓前的铁甲守卫。',choices:[
        pick('铁甲已经散去','铁甲倒在墙边。现在可以到货牌旁记下巡查结果。',{
          next:'mark-count',witness:witness('hook','铁甲已倒在墙边。货物还没点数。')
        })]},
      node('mark-count','hook','你已经赶走铁甲，核对中间这排货的数目。',[pick('记下中间的路已通','你把亲眼数过的三箱货记进牌里。',{
        witness:witness('hook','铁甲已散，中间通路可以取货。这一排数过了，共三箱。')})]),
      node('mark-bypass','hook','从外墙边到了记数牌。前方还有铁甲出没的地方，你只核对这一侧。',
        [pick('把外墙走法留在牌上','你记下外墙能到这里，也提醒后来的人别从这份记录断定铁甲已经走了。',{
          witness:witness('hook','外墙边能到这块牌。中间那排货是否能取，这份记录没有查。')})])],
      changes:[record('clear-hall','hook','mark-count',0,'北门铁甲已被击败。中间这排货数过了，共三箱。'),
        record('outer-path','hook','mark-bypass',0,'外墙路能到记数牌。没有核对中间区域。')]}};
}
