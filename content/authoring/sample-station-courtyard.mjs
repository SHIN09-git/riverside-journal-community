import {white} from '../../src/contracts/whitebriar.ts';

export const stationWish='去关外驿站核对交接簿，打听公主最后从哪里离站。';
export const courtyardWish='去歇铃旅店听《集市回旋曲》，自己选个位置。';

const local=id=>'local/'+id;
const choose=(kind,label,outcome,next=null,witness=null)=>({label,outcome,next,witness,action:{kind},
  pay:null,gain:null,open:false,land:null,visitor:null});
const stageAction=(operation,next)=>({action:{kind:'fixture',operation,from:null,cost:null,followup:null},
  next,flavor:null,open:false,land:null,witness:null,visitor:null});
const moment=(id,at,text,choices,reading=null)=>({id,at:local(at),on:'choice',tile:null,text,choices,reading});
const document=(title,...paragraphs)=>({title,paragraphs});
const sign=(slot,id,name,text,fixture=null)=>({slot,id,name,text,role:'sign',persona:null,fixture});
const person=(slot,id,name,text,appearanceId,occupation,want,knowledge,voice,role='resident')=>({slot,id,name,text,role,
  persona:{appearanceId,bundleId:null,occupation,want,knowledge,voice,relationships:[]},fixture:null});
const evidence=(key,node,at,text)=>({kind:'evidence',key,node,at:local(at),option:0,text});
const witness=(at,text)=>({at:local(at),text});
const end=(nodeId,state='completed',choiceIndex=0,nextGoals=[])=>({nodeId,state,choiceIndex,nextGoals});
const kit=(name,variant)=>({kitId:'kit/'+name+'/v1',variant,overrides:[]});

export function sampleStationInquiry(request) {
  const basisIndex=request.activity.clues.length-1;
  const eventId=request.activity.clues[basisIndex]?.eventId;
  const conclusion='陶恩在换马桩旁认出了公主。交接簿记有两匹驿马，东岔出马簿也记了两匹。公主离站时走的是东岔，后来有没有到柳渡，还要再问。';
  return {
    name:'驿站的两份凭据',english:'The Station Records',basisIndex,
    arrival:'石屋前是值驿人唐茵。土路边的低案上放着交接簿，换马桩旁站着陶恩。',
    possibility:'去关外驿站，查清公主从哪里离站。',
    sceneKitPlan:kit('roadside-station','oak-crossroads'),
    ...(eventId && {editorial:{sourceEventIds:[eventId],question:'公主离开驿站后，先走了哪条路？',
      decision:'查王室三号车是否载客，或去东岔认出马的签号。两条查验从不同地点开始。',
      consequence:'查北路时看到空车回执，玩家可以提出新判断。东岔记录和证词对上后，玩家能在唐茵处记下有范围的结论。',
      distinction:'判断决定下一件核验的物件。回执打开新的判断节点，票号及站口目击交叉核对。'}}),
    episode:{choiceContract:'choice-actions/v1',anchor:request.journey?.anchorId ?? white.gate,route:null,
      site:{open:true,passage:'关外驿道',encounters:[],people:[
        person('reception','keeper','值驿人唐茵','昨儿的簿子还摊在低案上。换马的事，你得问陶恩。','braid',
          '驿站值驿人','让原件留站，方便别人查阅。','保管交接簿和车场回执，昨日不在换马桩旁。','指给人看原件在哪里。'),
        person('inquiry','ostler','旧王厩马夫陶恩','昨儿申时是我当值。你问的是王室的那辆车？','headcloth',
          '驿站马夫','把自己眼见的事说清。','曾替公主备马，昨日亲见她到驿站换马。','先说自己当时站在哪儿。','worker'),
        sign('notice','ledger','低案上的交接簿','昨日的账页压在木尺下。背面夹着车场寄来的一联回执。'),
        sign('trail','trail','换马桩道路图','木板上刻着车场和柳渡两条路。板边钉着一本薄薄的出马簿。'),
        sign('rest','table','核对用的石桌','桌上有一块压纸石。可以在这里对照行记里的线索。')
      ]},
      moments:[
        moment('brief','keeper','“昨儿申时，王室三号车在这儿停过。低案上摊着那一页。换马的时候我在屋里，陶恩在场，你稍后问他。”',[
          choose('continue','去低案翻交接簿','交接簿就在进站土路边。','ledger'),
          choose('decision','先不查了','“回关沿南边那条土路。”')
        ]),
        moment('ledger','ledger','木尺压着昨日的账页，两行字是同一班次写的。',[
          choose('observe','抄下车号和领马签号','你抄下了两行。接着去东边换马桩旁找陶恩。','eyewitness')
        ],document('昨日交接留存联',
          '申时。王室三号车。原车去北路车场，查左后轮轴。',
          '同班领用。驿马两匹，签号十七。随马鞍袋两件。拟往柳渡。领用姓名空白。')),
        moment('eyewitness','ostler','“公主小时候骑马，我替她勒过好些年鞍带。昨儿她一下车，张口就叫我陶恩。她和同行的人把鞍袋移到了驿马上。我站在马槽边，只见两人牵着马绕过东侧的木桩。再往哪儿拐，我就没看见了。”',[
          choose('observe','记下陶恩看到的经过','陶恩说他身后还有一槽缰绳要收。出站那一段只能找别的凭据。到石桌边理一理。','hypothesis',
            witness('ostler','她认得我，我也认得她。两个人牵马经过东侧的桩，我看到的就到那儿。'))
        ]),
        moment('hypothesis','table','交接簿有车号，也有领马签号。陶恩能认出人，目光却止在换马桩。你打算先验证哪种走法？',[
          choose('decision','她可能仍跟车走了北路','回低案翻车场寄来的回执，看看三号车入场时载着谁。','north-receipt'),
          choose('decision','她可能换马取了东岔','去换马桩道路图旁，用领马签号查出马簿。','east-board')
        ]),
        moment('north-receipt','ledger','唐茵把夹在账页背面的回执露给你看。车场的签押还在右下角。',[
          choose('observe','比对车号和载客栏','车号是三号，载客栏盖着“空车入场”。','reconsider')
        ],document('车场收车回执','昨日酉初。王室三号车。载客栏：空车入场。左后轮轴待检。')),
        moment('reconsider','ledger','“车场是在酉初接的车。”唐茵把回执压回账页边。“你还想查人从哪个口走的吗？”',[
          choose('decision','改查领马签，看看东岔','交接簿上的领马签是十七。拿这个号去查东岔的出马簿。','east-board'),
          choose('decision','保留回执，暂缓判断','你把回执的车号和时刻留在行记里。唐茵收好原件。')
        ]),
        moment('east-board','trail','马槽正对木板的南箭头。北边朝车场，东岔通柳渡。木板旁的出马簿按离站时刻排列。',[
          choose('observe','查找十七号领马签','两匹马从东岔过去，用的正是十七号签。你带着这行记录去找唐茵。','report')
        ],document('东岔出马簿',
          '昨日申末。签号十七。驿马两匹，东岔出站。',
          '柳渡回签栏：空。')),
        moment('report','keeper','唐茵把笔递过来：“簿子往后还有一行空的。你愿意把昨天最后能查到的那一段写下来吗？”',[
          choose('decision','记下公主从东岔离站',conclusion,null,
            witness('keeper','我把你留下的几行抄在账页边。下次有人来找，得从柳渡那头接着问。')),
          choose('decision','只留查到的材料','你把几份材料的出处记好。原簿上留着空行。')
        ])
      ],
      changes:[
        evidence('transfer-entry','ledger','ledger','申时，王室三号车登记北路车场。十七号签领驿马两匹，领用栏没写姓名。'),
        evidence('ostler-account','eyewitness','ostler','陶恩认得公主，见到她和同行人将鞍袋移到驿马，牵马经过东侧的木桩。'),
        evidence('empty-coach-receipt','north-receipt','ledger','北路车场在酉初收到王室三号车。回执载客栏盖了“空车入场”。'),
        evidence('east-ledger-entry','east-board','trail','申末，东岔出马簿收记十七号领马签，两匹驿马出站。柳渡回签栏空白。'),
        evidence('station-finding','report','keeper',conclusion)
      ],
      playContract:{purpose:'discovery',localGoal:'核对驿站的材料与陶恩的证词，查公主最后从哪里离站。',
        intentEventRefs:eventId?[eventId]:[],factsUsed:[],promises:[],settlements:[],chapterEnds:[
          end('report','completed',0,[{words:'去柳渡打听昨晚有谁从东岔过来。',anchorId:local('trail')},
            {words:courtyardWish,anchorId:local('ledger')}]),
          end('brief','failed',1),end('reconsider','failed',1),end('report','failed',1)
        ]}
    }
  };
}

export function sampleCourtyardConcert(request) {
  const basisIndex=request.activity.clues.length-1;
  const eventId=request.activity.clues[basisIndex]?.eventId;
  return {
    name:'挑个座位听回旋曲',english:'A Place for the Reel',basisIndex,
    arrival:'歇铃旅店的木台两边点着灯。西边有招待米芮，阿榆在台前左侧。',
    possibility:'去歇铃旅店，找个喜欢的位置听《集市回旋曲》。',
    sceneKitPlan:kit('inn-courtyard','lantern-court'),
    ...(eventId && {editorial:{sourceEventIds:[eventId],question:'听众想在什么地方听这一首？',
      decision:'亲手招呼开演。在阿榆身旁听，或绕去庭院东侧听。',
      consequence:'两处各有可交互的听曲点，近席有听众回应。开演、收场都改变舞台画面和声音。',
      distinction:'从调查转为观演和自选位置，节目独立于驿站调查结果。'}}),
    episode:{choiceContract:'choice-actions/v1',anchor:request.journey?.anchorId ?? white.gate,route:null,
      site:{open:true,passage:'歇铃旅店庭院小径',encounters:[],people:[
        sign('stage','stage','庭院木舞台','今晚台上演《集市回旋曲》。',{kind:'music-stage',initial:'resting',changes:[]}),
        person('musician','fiddler','乐手露珂','老路边的集市有了这首曲子。你听上两句，就知道为什么叫回旋了。','braid',
          '旅店乐手','让过路人听一曲熟悉的调子。','熟悉旅店的曲目。','乐名说得清楚，乐理只在来客追问时讲。','worker'),
        person('accompanist','drummer','乐手斐恩','露珂最爱弹这首。我记得她第一次在灯下演它，这里还只有两盏灯。','headcloth',
          '旅店乐手','和露珂一起演完今晚的曲目。','记得庭院最早演出的样子。','说话简短，偶尔提一段往事。','worker'),
        person('listener','listener','听众阿榆','这边有地方。赶了一天路，听一会儿再走吧。','elder',
          '过路听众','在回程前歇一歇。','从北边回来，熟悉这首调子。','提起家乡时才多说两句。','traveller'),
        person('host','host','庭院招待米芮','今晚演《集市回旋曲》。想听就来，阿榆旁边还有空位。','merchant',
          '旅店招待','给来听曲的人指地方。','知道台前和庭院东侧都能落脚。','报完曲名就说空位在哪儿。'),
        sign('score','score','台边曲目牌','今晚一曲：《集市回旋曲》。'),
        sign('audience','audience','东侧听曲处','从庭院东侧沿外沿走，可以绕回南口。')
      ]},
      moments:[
        moment('welcome','host','“阿榆在左前边，东侧也空着。等你想听了，就到台边招呼一声。”',[
          choose('continue','到台边听《集市回旋曲》','曲目牌挂在台边。露珂和斐恩已经在木台上。','start'),
          choose('decision','今天先走','“路上慢些。南口沿小径回去。”')
        ]),
        moment('start','stage','台边亮着灯，露珂和斐恩正在等来客。',[
          stageAction('start-performance','seating')
        ]),
        moment('seating','host','《集市回旋曲》响起来了。米芮说：“左边靠阿榆，东边空着。你想去哪边听？”',[
          choose('express','去左边，跟阿榆一起听','阿榆就在台前左边。','front-listen'),
          choose('express','去东侧，在空地边听','绕过台右边的灯，去东侧听曲处。','side-listen')
        ]),
        moment('front-listen','listener','“我以前在家门口的集市听过这首。”阿榆说，“出去久了，回来还认得这个调。”',[
          choose('observe','留在阿榆旁边听一会儿','阿榆陪你听着。准备走时，可以到台边向乐手打声招呼。','end-performance',
            witness('listener','刚才你在我旁边听曲。下回来，左边这个地方好找。'))
        ]),
        moment('side-listen','audience','你走到庭院东侧。《集市回旋曲》还在响。沿庭院外边的小路可以回南口。',[
          choose('observe','在东侧听一会儿','你在庭院东边停了一会儿。准备走时，可以到台边向乐手打声招呼。','end-performance')
        ]),
        moment('end-performance','stage','台上仍在演奏。你什么时候听够，就什么时候和乐手道声谢。',[
          stageAction('rest-stage','farewell')
        ]),
        moment('farewell','host','米芮说：“这一曲我从小听。下回顺路，过来歇歇脚。”',[
          choose('decision','向米芮道别','“小径在南边。路上当心。”',null,
            witness('host','你听的是《集市回旋曲》。下回顺路，过来歇歇脚。'))
        ])
      ],
      changes:[evidence('heard-from-east','side-listen','audience','在歇铃旅店东侧听过《集市回旋曲》。')],
      playContract:{purpose:'breather',localGoal:'在歇铃旅店选一处位置，听《集市回旋曲》。',
        intentEventRefs:eventId?[eventId]:[],factsUsed:[],promises:[],settlements:[],chapterEnds:[
          end('farewell'),end('welcome','failed',1)
        ]}
    }
  };
}
