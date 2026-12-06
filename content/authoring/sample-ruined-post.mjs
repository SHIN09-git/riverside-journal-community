import {white} from '../../src/contracts/whitebriar.ts';

const local=id=>'local/'+id;
const step=(nodeId,choiceIndex=0)=>({nodeId,choiceIndex});
const outcome=(label,text,changes={})=>({label,outcome:text,next:null,pay:null,gain:null,open:false,land:null,
  witness:null,visitor:null,...changes});
const select=(kind,label,text,changes)=>({...outcome(label,text,changes),action:{kind}});
const manual=(id,at,text,choices,reading=null)=>({id,at:local(at),on:'choice',tile:null,text,choices,reading});
const triggered=(id,on,text,choice,tile=null)=>({id,on,at:'site',tile,text,choices:[choice]});
const actor=(slot,id,name,text,details={})=>({slot,id,name,text,role:'sign',persona:null,fixture:null,...details});
const note=(key,at,node,text,option=0)=>({kind:'evidence',key,at:local(at),node,option,text});
const sign=(title,...paragraphs)=>({title,paragraphs});
const segment=(nodes,action,information,response,estimateSeconds)=>({
  steps:nodes.map(node=>typeof node==='string'?step(node):node),action,information,response,estimateSeconds
});

export function sampleRuinedPost(request) {
  const anchor=request.journey?.anchorId ?? white.gate;
  const basis=request.activity.clues[0]?.eventId;
  const courier={id:'courier',near:local('safe-post'),name:'送信人陆安',role:'traveller',
    text:'我还在这里歇脚。信上的星印少了一角，我在北埠街口见过同一个印。',
    persona:{appearanceId:'red-satchel',bundleId:null,occupation:'给驿站送信的人',want:'把夹在信封里的路向交代清楚，再歇一会儿。',
      knowledge:'他看见马车在水渠旁转弯，信上的北埠印可以核对。',voice:'先报位置，记不清的事直说。',relationships:[local('watcher')]}};
  const goals=[{words:'去北埠找公主留下的马车线索',anchorId:local('watcher')}];
  const start=[
    segment(['intro'],'循求救声找到出事的哨所','送信人被困，门闩在外面','知道救援目标与位置',[35,50]),
    segment(['stone','witness'],'读邮路碑，向南岸目击者核对','两类邮印不同。桥北旧甲卫会先抬盾。','行纪留下碑文和目击证词',[75,100])
  ];
  const finish=[
    segment(['release'],'抬起门闩，在门内找到歇脚台','门闩在外侧，可以直接打开','门打开，送信人出现在歇脚位',[45,65]),
    segment(['testimony','compare-letter','settle'],'将送信人的证词与印信对照并留下回执','印记指向北埠，马车在水渠边转向','记下两条线索能够共同支持的去向',[50,75])
  ];
  return {
    name:'桦林旧哨所',english:'The Birchwood Watch Post',basisIndex:0,
    arrival:'土路通往北岸的旧哨所。门后传来喊声，南岸有人在向你招手。先到路旁的告示下看看。',
    possibility:'出关时得知有个送信人走过桦林。他亲眼见过那辆北上的马车。',
    sceneKitPlan:{kitId:'kit/ruined-post/v1',variant:'courtyard-sidepath',overrides:[]},
    experiencePlan:{
      scope:'complete_scene',goal:'救出送信人，用可核实的证据查清马车去向。',
      connection:'送信人目击公主的马车转弯，旧邮印能校对他记得的方向。',
      earlyLead:{after:step('intro'),anchorId:local('watcher'),label:'办完这里的事后，去北边打听公主',
        words:'从桦林旧哨所出发，去北边打听公主的去向。'},
      optionalExits:[{...step('compare-letter',1),state:'failed',reason:'玩家可以先离开，未核实的去向不登记。'}],
      routes:[
        {id:'front-guard',kind:'main',payoff:{...step('settle'),effect:'evidence'},segments:[
          ...start,segment(['choose-method'],'比较正面石桥和侧桥','正桥不用解绳，但要应付旧甲卫','选择正桥进场',[30,45]),
          segment(['fight'],'躲开旧甲卫的招式，在收招时反击','直线攻击和落点警告分别需要避让','旧甲卫倒下，清出正桥通路',[65,95]),...finish
        ]},
        {id:'side-bridge',kind:'alternate',payoff:{...step('settle'),effect:'evidence'},segments:[
          ...start,segment([step('choose-method',1)],'比较正面石桥和侧桥','侧桥可以绕开守卫，桥闩和桥板需要查看','选择沿南岸东走',[30,45]),
          segment(['check-ropes','side-bridge','cross-bridge'],'查水线、认绳、放桥并从桥上过渠',
            '蓝绳连着能搭到对岸石台的上层板，白绳压着断板','上层板搭成通路，旧甲卫仍守正桥',[80,115]),...finish
        ]}
      ]
    },
    ...(basis && {editorial:{sourceEventIds:[basis],question:'谁看见过公主的马车转向？',
      decision:'沿正桥对付旧甲卫，或核对桥板和绳扣后从侧桥绕过去。',
      consequence:'打开储藏间，送信人在歇脚台出现。对照印信和证言后，可以留下北埠邮路的记载。',
      distinction:'两种方法分别改变守卫和通路，随后用邮路碑与送信人留下的信核对去向。'}}),
    episode:{
      choiceContract:'choice-actions/v1',anchor,route:null,
      site:{open:true,passage:'沿桦林土路去旧哨所',
        people:[
          actor('distress','distress','南岸的指路牌','沿石桥是北岸仓房。路牌下沿能听见那边有人喊。'),
          actor('clue','stone','刻着邮印的旧碑','碑上还看得清一个圆印和一颗缺了角的星。'),
          actor('witness','watcher','巡路人柳青','我在南岸。你想进哨所，就先把两个走法听全。',{
            role:'traveller',persona:{appearanceId:'headcloth',bundleId:null,occupation:'照看河渠步道的人',
              want:'把人救出来，也想让别的过路人避开旧甲卫。',
              knowledge:'她看见北岸门闩的位置，认得侧桥坏掉的绳。',voice:'说到路就指出哪一边，下错脚会直说。',relationships:[]}
          }),
          actor('side-sign','bridge-mark','东渠旧桥详图','把蓝白两道漆顺着看，可以找到它们各自吊的板子。'),
          actor('side-lever','latch','侧桥的绳扣','两股绳扣在石柱上。白绳压着断板，蓝绳的扣子可以解开。'),
          actor('sealed-gate','door','仓房的门闩','门的外边有根铁闩。闩上刻着一颗缺角的小星。',{
            fixture:{kind:'barred-door',initial:'closed',changes:[]}
          }),
          actor('safe-post','safe-post','仓房里的歇脚台','台面铺着干木板，雨水漫不上来。'),
          actor('letter','letter','窗边的小桌','桌边亮一些，可以看清纸上的邮印。'),
          actor('notice','notice','南岸的邮路记录牌','过路人可以在这里留下亲自核对过的消息。')
        ],
        encounters:[{slot:'guard',id:'guard',name:'旧甲卫',behavior:'guard',loot:'herb'}]
      },
      moments:[
        manual('intro','distress','北岸仓房里有人喊：“我是送信的陆安。门闩在外面。你能听见我吗？”路牌指向石桥，路西还有一块刻字的旧碑。',[
          select('decision','应一声，去看看旧碑','你朝门后应了一声。柳青从南岸招手：“这里办好之后，你若还要往北找人，我可以给你指路。先去看西边那块旧碑。”',{next:'stone'})
        ]),
        manual('stone','stone','碑上有两块刻印。上面画了个圆圈。下面那颗星右边缺了一角，旁边有一段小字。',[
          select('observe','记下圆印和缺角星印','你记住两枚邮印的去处。向南岸的柳青打听门闩和过渠的路。',{next:'witness'})
        ],sign('桦林邮路碑','圆印。王宫邮道从正门外向南折，僻静时仍能看见界石。','缺角星印。北埠邮道沿水渠向北，到木埠外才离开河边。')),
        manual('witness','watcher','柳青压住帽边：“我隔着渠看见门闩，在北岸仓房的外面。旧甲卫站在石桥北头，它一举盾，桥面就没处直走。东边还有一副吊桥板，昨天我见底下那块撞断了。”',[
          select('observe','问清正桥和吊桥的位置','“正桥在你前面。侧桥到南岸最东边找。先看石柱上的蓝漆和白漆，别踩还没落下的板子。”',{next:'choose-method'})
        ]),
        manual('choose-method','watcher','“走石桥，就要和甲卫交手。它的盾一放低，才好还击。要躲开它，就往东看桥板。两条路都能走到仓房门前。”',[
          select('decision','过石桥，对付旧甲卫','过正前方的石桥。甲卫举盾时横着躲开，等它收招再还击。',{next:'fight'}),
          select('decision','沿南岸东走，查侧桥','顺渠往东。先停在刻着桥图的石柱，看看哪一块板能搭到北岸。',{next:'check-ropes'})
        ]),
        triggered('fight','victory','过石桥对付旧甲卫。等它把盾放低再近身。',outcome('清开石桥','旧甲卫倒在石板上。仓房在石桥北头右手边。走到门前抬起门闩。',{next:'release'})),
        manual('check-ropes','bridge-mark','石柱脚下有两条水线。上面一条刮了蓝漆，连到北岸的石台。下面的白漆线绕进水里，一块断木卡在那儿。',[
          select('observe','对比两条绳的落点','蓝绳吊着一整块板。白绳那边只剩半块。绳扣就在这块石柱的北边。',{next:'side-bridge'})
        ],sign('东渠吊桥图','蓝线往上，对岸有石台接板。白线往下，老木桩沉在水里。','上板放平才可以走。白绳下面的木板断了，别把断板拖到水面上。')),
        manual('side-bridge','latch','蓝绳上的扣子还扣着。顺着新磨的那道痕摸过去，蓝绳连的就是更长的那块板。',[
          select('decision','解开蓝绳的扣子，放下长板','长板搭上了北岸石台。从脚边的木板走过去，再沿北岸往西找仓房。',{
            next:'cross-bridge',land:{x:20,y:9,w:2,h:1,tile:'b'}
          })
        ]),
        triggered('cross-bridge','reach','亲脚踩上刚放下的侧桥。',outcome('走过新搭的板','木板搭得稳。仓房在北岸西边，旧甲卫还留在正桥边。',{next:'release'}),'changed-land'),
        manual('release','door','陆安贴着门说：“门闩就在你这边。抬起来，我能自己挪到里面的歇脚台。”',[
          {action:{kind:'fixture',operation:'open-latch',from:null,cost:null,followup:null},
            flavor:'陆安坐到歇脚台旁，松开攥着的信封。“我见过你说的马车。让我先说清它是在哪儿转的。”',
            next:'testimony',open:false,land:null,witness:null,visitor:courier}
        ]),
        manual('testimony','courier','陆安指了指渠：“公主那辆车挨着水渠走。我看着她的车在这里拐了弯。信封上盖的是她在岔路口停靠过的驿站印，你拿到窗边去看。”',[
          select('observe','听完证词，去窗边看印','陆安指着窗边的小桌。车走的是临水那条路，信上的邮印还能帮你分清去处。',{next:'compare-letter'})
        ]),
        manual('compare-letter','letter','蜡上的星右边缺了一角。信里写着“入埠后沿外码头走”。你在南岸的碑上见过这个邮印。现在能确认到哪一步？',[
          select('decision','对上碑文，记下北埠邮路','星印与水渠的证词都指向北埠。回南岸的邮路记录牌，把这条线索留在这里。',{next:'settle'}),
          select('decision','暂不确认去向，先离开','你把信放回桌上。门保持打开，陆安可以在歇脚台休息。邮路记录牌没有新增去向。')
        ],sign('陆安的信封','信印是一颗缺右角的星。信内一行写着“入埠后沿外码头走”。','南岸碑把缺角星印归到北埠邮路。陆安能确定马车沿水渠走，没看见马车到北埠后的事。')),
        manual('settle','notice','桦林的邮路仍有人走。你可以把已核对的消息留在南岸，其他人也能从这里找到歇脚处。',[
          select('decision','写下救援结果和北埠线索','你在牌上记下仓房的门已打开，陆安平安。缺角星印和马车的走向都指向北埠外的码头。',{witness:{
            at:local('watcher'),text:'陆安在北岸仓房歇脚。我看见你把消息写在了牌上。往北找马车，可以从外码头开始。'
          }})
        ])
      ],
      changes:[
        note('birch-post-seals','stone','stone','圆印是王宫邮道。缺右角的星印是沿水渠北上的北埠邮道。'),
        note('birch-post-watcher','watcher','witness','柳青看见仓房门闩在外侧。正桥有甲卫，侧桥底下一块木板断了。'),
        note('birch-post-ropes','bridge-mark','check-ropes','蓝绳连着能搭上北岸石台的长板。白绳牵着断板。'),
        note('birch-post-side-road','bridge-mark','cross-bridge','侧桥板搭妥，你从新搭的木板过了渠。'),
        note('birch-post-rescue','safe-post','release','仓门外闩已打开。送信人陆安在歇脚台旁。'),
        note('birch-post-carriage','letter','compare-letter','陆安说马车沿水渠走。信封的缺角星印与北埠邮路的标记相同。'),
        note('birch-post-north-route','notice','settle','陆安已脱困。公主的马车沿北埠邮路走，外码头是下一处可查地点。')
      ],
      playContract:{
        purpose:'objective',localGoal:'救出送信人陆安，核对他见过的马车走向。',intentEventRefs:basis?[basis]:[],factsUsed:[],
        promises:[],settlements:[],
        chapterEnds:[{...step('settle'),state:'completed',nextGoals:goals},{...step('compare-letter',1),state:'failed',nextGoals:[]}]
      }
    }
  };
}
