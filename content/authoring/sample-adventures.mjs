import {white} from '../../src/contracts/whitebriar.ts';

const pick=(label,outcome,effects={})=>({label,outcome,next:null,pay:null,gain:null,open:false,land:null,witness:null,visitor:null,...effects});
const choose=(kind,label,outcome,effects)=>({...pick(label,outcome,effects),action:{kind}});
const fixture=(operation,followup,flavor,effects={})=>({action:{kind:'fixture',operation,followup},flavor,
  next:null,open:false,land:null,witness:null,visitor:null,...effects});
const actor=(id,name,role,x,y,text)=>({id,name,role,x,y,text});
const prop=(kind,x,y,variant=0)=>({kind,x,y,variant});
const land=(x,y,w,h,tile)=>({x,y,w,h,tile});
const note=(key,at,node,option,text)=>({kind:'evidence',key,at,node,option,text});
const manual=(id,at,text,...choices)=>({id,on:'choice',at,text,choices});
const offer=(words,anchorId)=>({words,anchorId});
const end=(nodeId, ...nextGoals)=>({nodeId,choiceIndex:0,state:'completed',nextGoals});

const sealGoal='去断旗关请洛安认一认阿诺说的缺角军徽。';
const cartGoal='问旧哨所的巡路人能不能借一辆板车去取粮。';
const carryGoal='把旧哨所取出的粮食送到木桥村的玛菈手里。';
const bakeGoal='回木桥村看看阿诺怎么帮玛菈和面。';
const songGoal='带台边的曲谱去找乐手阿铃，问问蓝点是什么意思。';

function contract(purpose,localGoal,chapterEnds,proof=[],promises=[]) {
  return {purpose,localGoal,factsUsed:proof.map(f=>f.eventId),intentEventRefs:[],promises,chapterEnds};
}

function oldPost(base) {
  const bridge=land(19,9,1,1,'b'), shortcut=land(15,9,1,1,'b');
  const rescueNodes=['rescue-front','rescue-helped'];
  const scout=actor('scout','巡路人蕙宁','traveller',7,12,'阿诺想保住村里的粮。我扭了脚，只看见他跑进储藏间。右边水渠也通到那边。');
  const survivor={id:'ano',near:'safe-post',name:'送粮人阿诺',role:'worker',text:'我跟玛菈学过和面。面团得揉到能从盆里整块揭下来，才好拿去发。'};
  const lift=(id,next)=>manual(id,'side-latch','木闩被水泡得发紧。抬起来，桥板就能放过水渠。',
    pick('放下侧桥，绕到储藏间','桥板落稳了。贴着墙往北走，就能到储藏间。',{next,land:bridge}));
  const rescue=(id,next)=>manual(id,'store-door','门里有人回应，是阿诺。他说门闩卡在外面，又问村里的人有没有面粉用。',
    pick('拉开门闩，再帮阿诺送粮','阿诺走到歇脚台坐下。“等腿有劲了，我就回村帮玛菈和面。”他指了指粮架旁的板车。',{visitor:survivor,next}),
    pick('拉开门闩，先陪阿诺看看军徽','阿诺画下门上的军徽，右下缺了一角。“等腿缓过来，我自己回村。玛菈还等着人帮她和面。”',{visitor:survivor,
      witness:{at:'safe-post',text:'阿诺在这里歇脚。他记得储藏间门闩上有枚缺角的军徽。'}}));
  const coin={item:'gold',amount:1};
  const sacks=actor('sack','路口的旧粮袋','sign',10,12,'袋口扎着，底下的拖痕一直拐向水渠。');
  const door=actor('store-door','储藏间的门','sign',15,5,'门闩上刻着一个缺了角的旧印。');
  const cart=actor('cart','歇脚台边的板车','sign',18,5,'板车停在台边。旁边的木匣刻着「南桥绳钱」。');
  const stack=actor('safe-post','歇脚台的粮架','sign',19,5,'石台旁的木架垫得很高，雨水漫不上来。');
  const borrow=(id,helped)=>manual(id,'cart',
    '把粮挪上板车，就能腾手放下南桥。'+(helped?'蕙宁让你用她的绳，下桥不用付钱。':'蕙宁说，放下南桥要留一枚金币修桥绳。')+
      '也可以从粮架拿粮，沿原桥走。',
    pick(helped?'装粮，请蕙宁借绳放南桥':'装粮并放南桥',
      '粮袋放上了板车。'+(helped?'你用蕙宁的绳放下桥板。':'你在木匣里留了一枚金币，拉下桥板。')+
        '南桥以后也能走。从车上取粮，沿歇脚台南边的桥走就能下到回村路上。',{
        pay:helped?null:coin,land:shortcut,next:'take-cart',witness:{at:'scout',
          text:helped?'你给我的药起了效，南桥的桥绳就用我的。桥板留着，回程也能走。':
            '我看见南桥放下来了。修桥匣里的绳钱先留着，等我脚好些，就去换根结实的绳。'}}),
    pick('肩扛粮袋，走原桥','你把板车留在原地，转向旁边的粮架。取粮后沿原桥下山。',{next:'take-shoulder'}));
  return {...base,name:'断旗关后的旧哨所',english:'The Watch Post',arrival:'送粮人阿诺过了水渠，一直没回来。路口有个翻倒的粮袋，旁边坐着巡路人。',
    episode:{anchor:white.gate,site:{width:24,height:17,ground:'g',open:true,passage:'去旧哨所找阿诺',
      patches:[land(10,10,3,7,'p'),land(5,12,5,1,'p'),land(13,13,7,1,'p'),land(0,9,24,1,'w'),land(10,9,2,1,'b'),
        land(7,2,15,7,'c'),land(15,3,6,3,'p'),land(18,10,3,3,'s')],
      people:[{...sacks,fixture:{kind:'grain-sacks',initial:'stacked',changes:[]}},scout,
        actor('sprig','野生草药','herb',5,14,'石头旁长着一株可采的草药。'),
        actor('side-latch','侧桥的木闩','sign',20,10,'木闩连着一块能放到水渠上的桥板。'),
        {...door,fixture:{kind:'barred-door',initial:'closed',changes:[]}},
        {...cart,fixture:{kind:'grain-cart',initial:'empty',changes:[]}},
        {...stack,fixture:{kind:'grain-sacks',initial:'stacked',changes:[]}}],
      props:[prop('ruin',8,3,1),prop('ruin',22,5,2),prop('crate',16,3),prop('lantern',14,6),
        prop('fence',14,4),prop('fence',16,4),prop('fence',15,3),
        prop('oak',3,4),prop('rock',8,10),prop('rock',4,14,1),prop('crate',14,13),prop('fence',18,11)],
      encounters:[{id:'sentry',name:'旧甲卫',behavior:'guard',loot:'grain',x:10,y:7}]},
    fixtureActions:[...rescueNodes.flatMap(node=>[0,1].map(option=>({kind:'open-latch',node,option}))),
      ...['borrow-cart','borrow-helped'].map(node=>({kind:'load-grain',node,option:0,from:'safe-post'})),
      ...['take-cart','take-shoulder'].map(node=>({kind:'take-grain',node,option:0})),
      {kind:'deliver-grain',node:'give-grain',option:0}],
    moments:[
      manual('inspect-sack','sack','粮袋底下的泥给蹭亮了，地上的印子从袋边拐向水渠。',
        pick('看看印子，再问巡路人','袋子一直扎着。坐在路边的巡路人抬手招呼你。',{next:'pick-route'})),
      manual('pick-route','scout','我叫蕙宁。阿诺过桥后，甲卫把他逼进了储藏间。你可以走正门，也可以到右边抬起侧桥。能替我包一下脚吗？',
        pick('从正门赶开旧甲卫','沿石桥接近旧甲卫，等它出手后还击。',{next:'face-guard'}),
        pick('沿拖痕去找侧门','右边水渠有木闩。放下桥就能绕开甲卫。',{next:'lift-latch'}),
        pick('给蕙宁一份草药，再走侧门','你替蕙宁包好了脚。她指给你看侧桥的木闩，还让你用她的绳放南桥。',{next:'lift-helped',
          pay:{item:'herb',amount:1},witness:{at:'scout',text:'我的脚能着地了。歇脚台的板车旁有放南桥的绳，你尽管用。'}})),
      {id:'face-guard',on:'victory',at:'site',text:'打倒石桥后面的旧甲卫，再去北边的储藏间。',choices:[
        pick('穿过正门去找阿诺','甲卫倒了。门边掉着两枚旧金币。',{next:'rescue-front',gain:{item:'gold',amount:2},
          witness:{at:'scout',text:'正门的甲卫倒了。'}})]},
      lift('lift-latch','rescue-front'),lift('lift-helped','rescue-helped'),
      rescue('rescue-front','borrow-cart'),rescue('rescue-helped','borrow-helped'),
      borrow('borrow-cart',false),borrow('borrow-helped',true),
      manual('take-cart','cart','板车上有一袋粮，南桥已经放下。',
        pick('取粮，走南桥回村','你从板车上取下一袋粮。空车留在歇脚台，往南过桥就可以回村。',{next:'give-grain'})),
      manual('take-shoulder','safe-post','粮袋在架子上。北岸原来的桥还能走。',
        pick('肩扛一袋粮回村','你从粮架上取下一袋粮。沿原桥回木桥村，去旅店找玛菈。',{next:'give-grain'})),
      manual('give-grain',white.mara,'玛菈见你从哨所回来，问阿诺的粮能不能入桶。',
        pick('交一份粮给玛菈','你交出一份粮。玛菈舀了一碗麦子去磨。阿诺留在哨所歇脚，你随时可以回去看他。',{
          witness:{at:white.mara,text:'阿诺的粮收到了。明早做面包就用它。'}}))
    ],changes:[note('drag','sack','inspect-sack',0,'袋边的拖痕拐向水渠。'),note('post-aid','scout','pick-route',2,'蕙宁用过旅人的草药，让旅人用她的绳放下南桥。'),
      ...rescueNodes.flatMap(node=>[0,1].map(option=>note('post-rescue','safe-post',node,option,'阿诺已在歇脚台。储藏间门闩上刻着缺角军徽。'))),
      note('post-delivery',white.mara,'give-grain',0,'哨所送来的一份粮已交给玛菈。')],
    playContract:contract('objective','找到阿诺，再决定是帮他运粮，还是去查门上的军徽。',[
      end('give-grain',offer(sealGoal,'safe-post')),...rescueNodes.map(node=>({...end(node,offer(sealGoal,'safe-post')),choiceIndex:1}))],[],[{
        id:'front-sentry',acceptedBy:{nodeId:'pick-route',choiceIndex:0},completionNodeIds:['face-guard'],targetRefs:['sentry'],
        payoffRefs:[{nodeId:'face-guard',choiceIndex:0,expectedEffect:{kind:'gain',item:'gold',amount:2}}],
        revisitRefs:['scout'],allowPriorEvidence:true,defer:null}])}};
}

function investigate(base,anchor) {
  return {...base,name:'雨后的粮棚',english:'Tracks by the Granary',arrival:'雨刚停。粮棚门边空了，泥上留下两道印。昨天卸在这里的粮去哪儿了？',
    episode:{choiceContract:'choice-actions/v1',anchor,site:{width:20,height:14,ground:'g',open:true,passage:'去粮棚查看',
      patches:[land(6,4,9,5,'c'),land(9,9,2,5,'p'),land(5,7,3,3,'s'),land(6,4,1,5,'w')],
      props:[prop('lodge',9,5),prop('stall',12,5,1),prop('barrel',8,9),prop('crate',6,8),prop('lantern',11,8),prop('oak',16,4)],
      people:[
        actor('tracks','门边的浅印','sign',7,10,'泥上有两道窄印。左边每隔一截就缺了一小口。'),
        actor('watch','看棚的乔青','traveller',8,11,'雨最大的那会儿，我在棚外收伞。'),
        actor('beam','有水痕的横梁','sign',12,7,'梁上有一段绳头，附近的石面湿了一大片。'),
        actor('keeper','管粮人文杏','worker',14,8,'昨天送来了十七、十八、十九号三袋。今天这块地上一个袋子也没了。'),
        {...actor('cart','棚外的空板车','sign',15,10,'左车轮少了一小块木头。把手上缠着半截麻绳。'),fixture:{kind:'grain-cart',initial:'empty',changes:[]}},
        {...actor('dry-rack','干地上的矮架','sign',5,6,'矮架旁有几个捆好的袋子。'),fixture:{kind:'grain-sacks',initial:'stacked',changes:[]}}
      ]},
      moments:[
        manual('read-tracks','tracks','左边的轮印每隔一截就缺了一小口。两道印一直到仓门。再往前，泥被雨打平了。',
          choose('observe','记下左轮的缺口','缺口重复了三次。棚外的乔青这会儿在收伞。',{next:'hear-watch'})),
        manual('hear-watch','watch','乔青说：“下大雨时，有辆车吱呀吱呀地走过西边那道门。我收着伞，看不见车上有没有东西。”',
          choose('observe','问她车还回来了没有','“后来又听着一次。雨打在伞上，我分不清是往哪边走的。”',{next:'infer'})),
        manual('infer','keeper','文杏说：“昨天放的是十七、十八、十九号。粮要是出了粮棚，我得报缺。要是还在，就先给它找个能挡雨的地方。”',
          choose('decision','料想有人把粮拉走了，先核对缺数','先绕到西边的矮架。各袋的小木签上都有号，可以对着数。',{next:'count-sacks'}),
          choose('decision','怀疑粮只是挪了地方，先找留下轮印的车','棚外停着辆板车。去看看它的左轮跟印子对不对得上。',{next:'check-cart'})),
        manual('count-sacks','dry-rack','矮架上的粮袋还绑着。你弯腰看清了三块木签。',
          choose('observe','核对十七、十八、十九号','三袋都在这里，可以先把报缺的事放下。棚外还有辆空车，去看看左轮。',{next:'check-cart'})),
        manual('check-cart','cart','左轮边上掉了一块木头。把手上的绳头散成了三股，其中一股缠着红线。',
          choose('observe','比对车轮，再看看绳子从哪儿来','左轮的缺口正好能压出一路上的小豁口。粮棚湿地上方的梁上也垂着段麻绳。',{next:'read-beam'})),
        manual('read-beam','beam','绳头散成三股，其中有股红线。梁正下方的石面还在滴水。',
          choose('observe','记下两段绳子，回去问文杏','车把和梁上各留了半截。你可以拿这两个记号问文杏。',{next:'explain'})),
        manual('explain','keeper','文杏听你说起红线，把手里那根麻绳举了起来。“漏雨时，我拿这段绳捆粮，把三袋都拉到了矮架。去矮架的水沟还积着水。”',
          choose('decision','用棚边的木板搭到矮架前','木板跨过了积水。可以踩着它去西边的矮架，把这条路留给下次装粮的人。',{
            next:'cross-dry',land:land(6,7,1,1,'b'),witness:{at:'keeper',text:'棚顶漏雨。板车把三袋粮送到了矮架。现在能从沟上的木板走过去。'}
          })),
        {id:'cross-dry',on:'reach',at:'site',tile:{x:6,y:7},text:'走上粮棚西边刚放下的木板。',
          choices:[pick('试过干地的近路','木板托住了脚步。往西就是放着三袋粮的矮架。')]}
      ],
      changes:[
        note('shed-track','tracks','read-tracks',0,'泥印左边每隔一截就有相同的豁口。'),
        note('shed-heard','watch','hear-watch',0,'乔青听见西门附近两次轮响，没看见装货，也没听清方向。'),
        note('shed-rope','beam','read-beam',0,'湿地上方的梁和板车上都留了缠着红线的三股绳。'),
        note('shed-count','dry-rack','count-sacks',0,'矮架上有十七、十八、十九号三袋粮。'),
        note('shed-answer','keeper','explain',0,'棚顶漏雨，文杏用板车移粮。积水上有木板能通矮架。')
      ],
      playContract:contract('discovery','找出昨天那三袋粮去了哪里。',[end('cross-dry')])
    }};
}

function band(base,anchor) {
  return {...base,name:'灯下的乐队',english:'The Lantern Square',arrival:'灯架下面就是乐队。台前能听曲子，后面的人还站在运货的小路上。',
    episode:{choiceContract:'choice-actions/v1',anchor,site:{width:23,height:16,ground:'g',open:true,music:'market-reel',
      scenery:'recipe/inn-courtyard-v1',passage:'去灯架下听曲子',
      patches:[land(5,3,13,4,'b'),land(4,7,15,5,'c'),land(9,12,5,4,'p'),land(17,7,2,5,'s')],
      props:[prop('fence',5,3),prop('fence',17,3),prop('lantern',5,7),prop('lantern',17,7),
        prop('lantern',8,3),prop('lantern',15,3),prop('stall',4,10,2),prop('barrel',19,6),prop('oak',19,3)],
      people:[
        actor('fiddler','乐手阿铃','resident',9,5,'我们在灯架下演出。站在木台前就能听见。'),
        actor('piper','吹笛的何冬','resident',12,5,'今晚曲子只有这一首。台前有空位，想听就来。'),
        {...actor('instruments','灯下的乐器架','sign',10,5,'台沿靠着一支木笛和一把小琴，后面是乐手站的地方。'),
          fixture:{kind:'music-stage',initial:'playing',changes:[]}},
        actor('listener','听曲的凌姨','traveller',7,9,'后排有人挡住车道了。右边沙地空着，可以给晚来的人让个位。'),
        actor('sheet','台边的曲谱','sign',14,7,'谱边有几处蓝点。蓝点和音符隔着一条黑线。'),
        actor('bench','右侧听曲处','sign',18,8,'旧木台外的沙地，够再站两三个人。')
      ]},
      moments:[
        manual('performance','instruments','琴声从灯下的木台传来。凌姨在台边招手：“这儿听得清。右边空着，等会儿还能多站几个人。”',
          fixture('rest-stage','给后排腾位置','送灯人小满站到了右边。她赶上了最后一段，直到阿铃放下琴才回过头来。',{
            land:land(17,7,2,5,'c'),visitor:{id:'lamp-worker',near:'bench',name:'送灯人小满',role:'worker',
              text:'站在这里能听清曲子了，也不用挡车。我下次还把灯提到这边。'},
            witness:{at:'listener',text:'右边的沙地整平了，晚来的人站那里听，车道就空了。'}
          }),
          fixture('rest-stage','站在台前旁听','凌姨指给你看曲谱边上的蓝点。',{
            witness:{at:'sheet',text:'曲谱的蓝点都落在休止处。刚才琴声一停，灯也跟着换了。'}
          }),
          choose('decision','跟着曲子，帮乐手照谱','凌姨把小灯借给你。先到台沿看看木笛从哪一行进来。',{next:'read-cue'})),
        manual('read-cue','sheet','台上的琴还在响。第一行挤满音符，下一行开头是个蓝点。何冬把笛子举到嘴边，等着看清下面那行。',
          choose('continue','把灯移到蓝点那一行','何冬看见了谱上的记号，朝灯边点了一下头。',{next:'lantern-cue'})),
        manual('lantern-cue','instruments','木笛接上了刚才空出的那一拍，阿铃松开琴弓，等最后一个长音落下。',
          fixture('rest-stage','照着最后一行','何冬把夹谱的小木架挪到灯下，这样下次也能看清。',{
            witness:{at:'sheet',text:'何冬把谱架挪到了灯边。蓝点标着木笛接进来的那一拍。'}}))
      ],
      changes:[
        note('band-space','bench','performance',0,'右侧沙地已整平，送灯人小满在那里听完了曲子。'),
        note('band-heard','sheet','performance',1,'凌姨指给听曲的旅人看过曲谱边的蓝点。'),
        note('band-lit','sheet','lantern-cue',0,'旅人替何冬照谱，木笛接完了最后一段。谱架已移到灯边。')
      ],
      playContract:contract('breather','到台前听曲子。愿意时也能给后排腾地方。',[
        end('performance'),{...end('performance',offer(songGoal,'sheet')),choiceIndex:1},end('lantern-cue')
      ])
    }};
}

function findNote(world,key) {
  return world.localEvidence?.findLast(e=>e.id.endsWith('/'+key));
}

function sealChapter(base,world,anchor,rescue,scout,helper,aid,sourceEvent) {
  const attended=world.frontier?.medicine==='given' && world.frontier.guardEvent;
  const post=world.places.find(p=>p.id===rescue.at)?.region;
  const ano=world.people?.find(p=>p.currentRegion===post && p.homeRegion===post && p.movable && p.entityId.endsWith('/ano'));
  const nextGoals=scout?[offer(cartGoal,scout)]:[];
  if(ano) nextGoals.push(offer(bakeGoal,ano.entityId));
  const returnToVillage=node=>ano?[{kind:'move-resident',node,option:0,person:ano.entityId,from:post,near:white.mara},
    note('post-baker',ano.entityId,node,0,'阿诺歇够了，自己回到木桥村，正在旅店帮玛菈和面。')]:[];
  return {...base,name:'缺角的军徽',english:'The Chipped Badge',arrival:'阿诺叫你把旧哨所门上的缺角军徽告诉洛安。洛安身边就有旧王国的军令碑。',
    editorial:{sourceEventIds:[sourceEvent],question:'哨所门闩上缺了哪个记号？',
      decision:helper && aid?'去认碑，或借蕙宁的拓片找洛安比对。':'去找洛安，由他指出关口能对照的军徽。',
      consequence:'留下一张可以回看的比对记录。',distinction:'用救人时发现的缺角认军徽。'},
    episode:{anchor,site:null,moments:[
      manual('check-badge',anchor,'阿诺把军徽的样子画在纸上。他只记得门上的军徽少了右下角。',
        pick('记下缺角的位置','右下角空着。去断旗关，请洛安看看他是否见过这种军徽。',{next:'ask-rowan'}),
        ...(helper && aid?[pick('去找蕙宁借一张旧拓片','阿诺想起蕙宁拓过那个门闩。她的脚已经能着地了，去问她能不能从巡路包里找出拓片。',{next:'borrow-rubbing'})]:[])),
      manual('ask-rowan',white.rowan,
        attended?'我还记着你给我的伤药。军令碑下沿也刻了军徽，我以前守关时常看。咱们比比缺的是不是同一角。':
          '我守关时常看那块军令碑。碑下沿也刻了军徽，去比比缺的是不是同一角。',
        pick('问洛安该比哪里','洛安指向军令碑的下沿。旧军徽刻在石缝上方。',{next:'compare-seals'})),
      manual('compare-seals',white.inscription,'碑上的军徽有完整的四个角。右下角刻着一枚小麦穗。旧哨所留下的正好缺这一角。',
        pick('把这处差别记在碑旁','碑上的麦穗还在。哨所门上的军徽少了一角，暂时看不出是磨坏的还是有人凿过。',{
          witness:{at:white.inscription,text:'碑上的军徽右下角有麦穗。阿诺指出的那枚少了这个角。'}
        })),
      ...(helper && aid?[
        manual('borrow-rubbing',helper,'蕙宁站稳了，从包里翻出一张炭拓。纸上印着门闩的旧轮廓，右下留着三条浅斜线。',
          pick('借拓片，带去给洛安','你把炭拓夹在行记里。去断旗关找洛安，他能把实物比给你看。',{next:'fit-rubbing'})),
        manual('fit-rubbing',white.rowan,'洛安翻出自己守关时的扣带，把那枚铜扣压在拓片上。缺口的三条斜线正好接上铜扣上的麦芒。',
          pick('把两样排在一起，留下对样','洛安在拓片上描出铜扣的麦穗，把对好的图留在关口。以后想认这枚军徽，可以直接来找他。',{
            witness:{at:white.rowan,text:'蕙宁拓下来的门闩和我的旧铜扣能拼出同一枚麦穗。两样对过的图就在这里。'}}))]:[])
    ],changes:[note('badge-compare',white.inscription,'compare-seals',0,'洛安指的军徽有麦穗，阿诺指出的军徽恰好缺了这个角。'),
      ...returnToVillage('compare-seals'),...(helper && aid?[
        note('badge-rubbing',white.rowan,'fit-rubbing',0,'洛安用巡路人的旧拓片比过自己的铜扣，关口留下了对样。'),
        ...returnToVillage('fit-rubbing')]:[])],
    playContract:contract('discovery','去找洛安，核实哨所门闩上缺角的军徽。',[end('compare-seals',...nextGoals),
      ...(helper && aid?[end('fit-rubbing',...nextGoals)]:[])],
      [rescue,...(helper && aid?[aid]:[]),...(attended?[{eventId:attended}]:[])])}};
}

function bakeChapter(base,ano,proof) {
  const report=text=>({witness:{at:ano,text}});
  return {...base,name:'旅店前的第一盆面',english:'A Bowl of Dough',arrival:'阿诺回到了木桥村。玛菈在旅店里找盆，他正等着下手揉面。',
    editorial:{sourceEventIds:[proof.eventId],question:'阿诺回村后在做什么？',decision:'和正在揉面的阿诺聊喜欢的面包口感。',
      consequence:'两种偏好得到各自的回应，面团和旅人的行囊照旧。',distinction:'以一次可选的闲聊回访已经发生的搬迁和日常打算。'},
    episode:{choiceContract:'choice-actions/v1',anchor:ano,site:null,moments:[
      manual('kneading',ano,'阿诺挽起袖子：“腿走得动了，我就自己下山。刚帮玛菈揉了第一盆。你平常喜欢烤脆一点，还是留着软边？”',
        choose('express','我喜欢脆一点的边','阿诺笑了：“我掰面包时也总先掰那圈脆边。一咬就响。”',
          report('我也喜欢脆边。木炉一热，我先听见的就是面包皮里那点响动。')),
        choose('express','我喜欢软一点的边','阿诺把揉好的面团拢圆：“我奶奶也爱软边。她喜欢趁面包还温着的时候掰开。”',
          report('我奶奶爱吃软边。面包一出炉，她就拿块布盖着，等热气慢慢散。')))
    ],playContract:contract('breather','看看阿诺回村后在忙什么。',[end('kneading'),{...end('kneading'),choiceIndex:1}],[proof])}};
}

function cartChapter(base,anchor,rescue,aid) {
  const platform=rescue.at;
  return {...base,name:'歇脚台旁的粮车',english:'A Cart for the Grain',arrival:'去找蕙宁借板车，再回阿诺歇脚的地方取一份粮。',
    episode:{anchor,site:null,moments:[
      manual('borrow-cart',anchor,aid?'多亏你给的草药，我今天能靠着腿站一会儿。板车在这里，你尽管借。':
        '我能借你板车。车轮刚换了小轴，借一趟收一枚金币。',
        pick(aid?'借板车':'付一枚金币借板车',aid?'蕙宁把车把交给你，说取完粮就把车停在歇脚台旁。':
          '你付了一枚金币。蕙宁把车把交给你，说取完粮就把车停在歇脚台旁。',
        {next:'check-platform',pay:aid?null:{item:'gold',amount:1},
          witness:{at:anchor,text:aid?'你帮过我的腿。板车借给你了，这趟没收费。':'板车借给你了，这趟收了一枚金币。'}})),
      {id:'check-platform',on:'reach',at:platform,tile:null,text:'走回旧哨所北边的歇脚台，看看阿诺带出的粮袋。',
        choices:[pick('到歇脚台旁','粮袋已经挪到歇脚台旁。袋口系得好好的。',{next:'take-grain'})]},
      manual('take-grain',platform,'阿诺愿意让你带一份粮回村。装好粮，再去看看要不要向玛菈交粮。',
        pick('装上一份粮','你领到一份粮。阿诺把板车留在台边，说回村的粮可以从这儿带走。',{
          gain:{item:'grain',amount:1},witness:{at:platform,text:'阿诺交出了一份粮，板车停在歇脚台边。'}
        }))
    ],changes:[note('post-grain',platform,'take-grain',0,'阿诺从哨所带出的粮实付一份，板车留在歇脚台边。')],
    playContract:contract('reaction','借板车，去歇脚台从阿诺那里取一份粮。',[end('take-grain',offer(carryGoal,platform))],
      [rescue,...(aid?[aid]:[])])}};
}

function carryChapter(base,anchor,grain,aid) {
  return {...base,name:'回村的粮食',english:'Grain for the Village',arrival:'歇脚台边的粮已经装好了。把粮送到木桥村，再找玛菈交接。',
    episode:{anchor,site:null,moments:[
      manual('tie-load',anchor,aid?'蕙宁把她的捆粮绳放在歇脚台旁。她说你帮过她，绳子可以借。':
        '台边的捆粮绳是阿诺留下的。钱放在木匣里，一枚金币就能用这把绳。',
        pick(aid?'用蕙宁借来的绳系好粮':'付一枚金币，用台边的绳系好粮',aid?
          '你用蕙宁借给你的绳子把粮袋系紧。这次没有付钱。':'你付了一枚金币，用阿诺留下的绳子把粮袋系紧。',
          {next:'give-grain',pay:aid?null:{item:'gold',amount:1},witness:{at:anchor,text:'回村的粮袋已经系好。'}})),
      manual('give-grain',white.mara,'你回到旅店。玛菈看见你带来的粮，腾出了一个空桶。',
        pick('交一份粮给玛菈','你交出一份粮。玛菈把粮放进旅店的桶里，明早就能和面。',{
          pay:{item:'grain',amount:1},witness:{at:white.mara,text:'哨所送来了一份粮。我把粮放进桶里，明早拿来和面。'}
        }))
    ],changes:[note('post-delivery',white.mara,'give-grain',0,'从旧哨所带来的一份粮交给了木桥村的玛菈。')],
    playContract:contract('closure','系紧粮袋，回村当面交给玛菈。',[end('give-grain')],[grain,...(aid?[aid]:[])])}};
}

function songChapter(base,world,anchor,room,heard) {
  const fiddler=world.places.find(place=>place.region===world.places.find(p=>p.id===anchor)?.region && place.id.endsWith('/fiddler'));
  if(!fiddler) return;
  return {...base,name:'曲谱边的蓝点',english:'Blue Dots on the Score',
    arrival:'灯架后面有一座抄谱棚。进棚看看摊开的曲谱，再回木台找阿铃。',
    episode:{anchor,site:{width:16,height:12,ground:'c',open:true,passage:'走进抄谱棚',
      patches:[land(6,5,4,7,'p'),land(3,3,10,2,'b')],
      props:[prop('fence',4,3),prop('fence',11,3),prop('lantern',5,6),prop('lantern',11,6)],
      people:[actor('score-copy','抄谱桌','sign',8,5,'桌上摊着台上这首曲子的抄本。蓝点画在音符之间。')]},
      moments:[
      manual('look-tune','score-copy','蓝点隔得很开。有一处蓝点画在音符的空当上。',
        pick('数清曲谱边上的蓝点','蓝点有三处，都画在这首曲子的空当。去问问木台上的阿铃。',{next:'ask-tune'})),
      manual('ask-tune',fiddler.id,room?
        '蓝点是给送灯人的提醒。曲子歇一拍，就能换灯。小满现在有地方站，下一次可以在右边看灯。':
        '蓝点是给送灯人的提醒。曲子歇一拍，就能换灯。今晚三回都换好了。',
        pick('在曲谱上记下换灯的拍子','阿铃请你在谱边补了一个小灯记号。下回来看谱，就能认出蓝点的用处。',{
          witness:{at:anchor,text:'每个蓝点都是一次换灯的时机。等曲子歇一拍，再叫送灯人过去。'}
        }))
    ],changes:[note('band-lanterns',anchor,'ask-tune',0,'阿铃确认曲谱上的三个蓝点都是换灯的时机。')],
    playContract:contract('reaction','看完曲谱，问阿铃蓝点的用处。',[end('ask-tune')],[room ?? heard])}};
}

export function sampleAdventure(base,request) {
  const {world}=request.activity, journey=request.journey;
  if(journey?.kind==='continuation') return;
  const words=journey?.goal ?? request.story?.detail ?? '';
  const anchor=journey?.anchorId ?? white.gate;
  const rescue=findNote(world,'post-rescue');
  const aid=findNote(world,'post-aid');
  const grain=findNote(world,'post-grain');
  if(journey?.kind==='chapter') {
    const scout=world.places.find(p=>p.region===world.places.find(k=>k.id===rescue?.at)?.region && p.id.endsWith('/scout'));
    if(words===sealGoal && rescue?.at===anchor) {
      // Old published rescues offered the cart as a separate chapter.
      const freightInOriginal=world.places.some(p=>p.region===scout?.region && p.id.endsWith('/cart'));
      return sealChapter(base,world,anchor,rescue,freightInOriginal?null:scout?.id,scout?.id,aid?.at===scout?.id?aid:null,
        request.activity.clues[0]?.eventId ?? rescue.eventId);
    }
    if(rescue && scout?.id===anchor && (words===cartGoal || /帮过.{0,8}人.{0,18}(变化|怎么样)/.test(words)))
      return cartChapter(base,anchor,rescue,aid);
    if(words===carryGoal && grain?.at===anchor) return carryChapter(base,anchor,grain,aid);
    const baking=findNote(world,'post-baker');
    if(words===bakeGoal && baking?.at===anchor && world.places.some(p=>p.id===anchor && p.region===white.village))
      return bakeChapter(base,anchor,baking);
    if(words===songGoal) {
      const room=findNote(world,'band-space'),heard=findNote(world,'band-heard');
      if(room || heard) return songChapter(base,world,anchor,room,heard);
    }
  }
  if(/查清.*(?:谁|怎么).*动了粮袋|粮袋.*(?:谁动|别告诉我)/.test(words)) return investigate(base,anchor);
  if(/乐队|看演出|听演出/.test(words)) return band(base,anchor);
  if(/旧哨所.*(?:救人|找.{0,6}送粮人)/.test(words) && anchor===white.gate) return oldPost(base);
}
