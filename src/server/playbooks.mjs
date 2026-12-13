import {z} from 'zod';
import {sceneKits} from '../../content/authoring/scene-kits.mjs';
import {trialKinds,trialNames,trialTrips} from '../contracts/field-trial.ts';
import {foxTrip} from '../contracts/encounter.ts';
import {firstStops,white} from '../contracts/whitebriar.ts';
import {openingRoutes} from '../world/opening-interview.ts';

// A field encounter has its own overworld inputs. Only a device can accept a puzzle proof.
const destinations={...trialTrips,foxfire:foxTrip};
const names={...trialNames,foxfire:'追随灯尾狐'};
const books=[...trialKinds,'foxfire'];
const schemes={
  clockwork:{
    kit:'roadside-station',variant:'sheltered-bend',english:'The Clockwork Post',actor:'reception',skin:'headcloth',job:'玩具匠',
    spots:[['notice','发条修理台','台钳旁摆着四根小皮带，还有一张蜡纸做的传动图。'],['trail','蓝窗台','漆已经磨掉了一小片，像被什么东西啄过。'],['rest','窗下的信箱','箱盖上有个正好能伸进鸟嘴的小孔。']],
    start:'让我看看木鸟的发条',request:'到发条修理台调好传动带。木鸟要是走得动，就听听它想去哪儿。',
    work:'小家伙走一步，退两步。把发条接上试车架，看看是哪几根带子绞错了。',button:'试转木鸟的发条',result:'轮子一齐转起来。木鸟跑到窗下，笃、笃笃，拿嘴敲着窗框。',
    fork:'木鸟的喙里夹着一张小纸条。让它亲自叫醒收信人，还是悄悄塞进信箱？',
    options:[['跟它去敲窗','木鸟正踮着脚，去蓝窗台帮它一把。','把木鸟托到窗台上','屋里传来一声带着笑的呵欠。有人从窗缝接过纸条，轻轻摸了摸木鸟的头。'],
      ['让屋里的人多睡一会儿','把纸条投进窗下的信箱。','把纸条塞进箱盖','纸条滑了进去。木鸟从箱脚衔来一枚金币，放在你手心。']],
    final:['窗里很静。木鸟仰着头，只差半个手掌高。','木鸟叼着纸条，跟着你停在信箱前。'],reward:'gold',payoff:'窗里有人回应，或信箱里多了一张纸条。'
  },
  foxfire:{
    kit:'wild-trail',variant:'lantern-ridge',english:'A Lamp at Every Turn',actor:'reception',skin:'reed-cape',job:'守灯人',
    spots:[['trail','褪色的风灯','里面有两根灯芯，长的那根烧过，短的那根还新。'],['notice','桥头的引路灯','罩子开了半扇。山里的风把灯芯吹得直点头。'],['cache','林边的草药篮','薄荷的清香里夹着一点松脂味。']],
    start:'我去和它打个招呼',request:'先看过桥那盏褪色的风灯。找到灯尾狐，两声响后离开爪印，别拔剑。',
    work:'褪色的风灯，上面有个爪形的搭扣。',button:'按下搭扣',result:'灯罩一开，一排发亮的爪印沿着山路出现。',
    fork:'灯尾狐的爪子底下亮着一缕火。要借它给过山的人引路，还是让它留给自己的客人？',
    options:[['给过山的人照路','带它去桥头的引路灯旁。','就借一点火','灯芯噼啪响了两声。小狐狸蹲在灯下，等最后一个晚归的人过桥。'],
      ['把这缕火留给它','去草药篮旁，把篮底的松针拨开。','藏好备用的松针','小狐狸用鼻尖把松针拢到一处。篮沿挂着一束薄荷，你收了起来。']],
    final:['灯罩被风吹得直响。灯尾狐抬起了头。','爪印在篮子底下转了个圈。'],reward:'herb',payoff:'留在桥头的灯火，或篮边一束薄荷。'
  },
  millrace:{
    kit:'river-town',variant:'mill-island',english:'A Song in the Race',actor:'reception',skin:'braid',job:'看磨人',
    spots:[['trail','九节水槽','闸口的木槽冻歪了，水在脚边打转。'],['notice','共磨簿','第一页的面粉沾得最厚。'],['cargo','槽边的粮袋','袋口穿了双股线。']],
    start:'我试试接回水槽',request:'转动九节水槽，让水流到磨轮。磨盘抬起来时，看看底下压着什么。',
    work:'水从左岸流入。转好弯槽，接到右边的磨轮。',button:'接通水槽',result:'磨轮沉沉地转过半圈，磨盘底下露出一道缝。',
    fork:'水只够再磨最后一袋。按老规矩给村里凑一炉，还是替自己留点路粮？',
    options:[['留给村里','到共磨簿上落印，今天的磨钱就免了。','落下第一枚手印','一只干巴巴的小手跟着按了上来。人们提着口袋，排到了桥头。'],
      ['留一份路粮','去槽边的粮袋里装一小份粗面。','扎好小口袋','你在袋上系了结，把剩下的面倒回斗里。']],
    final:['薄薄的共磨簿里，今天那一栏还空着。','细线的一头是个活结，正好够扎一只口袋。'],reward:'grain',payoff:'最后一份磨粮有了去处。'
  },
  boatman:{
    kit:'river-town',variant:'tide-lanterns',english:'Last Ferry Home',actor:'boatman',skin:'ferryman',job:'摆渡人',
    spots:[['pier','末班船的缆绳','最后一只灯船还在等三位特别的乘客。'],['notice','渡船名册','船票按手印，不写名字。'],['trail','系着蓝绳的木箱','里头是今晚的船资。']],
    start:'把船桨给我吧',request:'去长栈桥解缆，照看三位会互相追咬的乘客，把他们送到对岸。',
    work:'一趟只带一位。人不在的那头，可别留下互相追咬的一对。',button:'解缆开船',result:'三位乘客挤上对岸，没人少一根毛。船底轻轻碰了岸。',
    fork:'摆渡人给了你最后一张船票。可以留下来给夜班的伙计，也可以退回去换一枚船钱。',
    options:[['送给赶不上船的人','把票夹进渡船名册。','替下一位乘客留票','长椅上等了半宿的人站起来，往你手心塞了朵湿纸花。'],
      ['退票领船钱','旧木箱里有枚铜钱，留给今晚帮忙的人。','拿走一枚船钱','船票折了角，一枚金币落进你的掌心。']],
    final:['名册里夹着一页没有人按过的纸。','箱盖有个小小的退票孔。'],reward:'gold',payoff:'末班船票送给夜归人或换成了船钱。'
  },
  quarry:{
    kit:'wild-trail',variant:'quarry-pool',english:'Light on the Rails',actor:'reception',skin:'merchant',job:'凿石匠',
    spots:[['trail','矿车扳手','铁轨沿石壁拐了个弯。'],['notice','洞口的风灯','灯罩里的石屑已经暗了。'],['cache','旧药箱','白漆画的叶子还在。']],
    start:'我去开那辆小车',request:'到矿车扳手旁，把三颗照明石带回装车台。途中要借岩壁刹车。',
    work:'矿车一推就会滑到底，直撞上岩壁才停。经过照明石时把它收进车里。',button:'推车下轨',result:'车轮咬上木闸。三颗照明石的光连成了一条细线。',
    fork:'三颗照明石能把洞口照亮一夜，也能借给医工拣药。你要把它们放在哪里？',
    options:[['点亮洞口','把石头装进洞口的风灯。','给晚班人留灯','一线绿光穿过坑道。有人摘下头盔，朝洞口挥了挥。'],
      ['借给医工','把照明石装进旧药箱。','替医工照一晚','箱底一簇干草被挑了出来。医工把其中一株送给你作谢礼。']],
    final:['风灯里有三颗空扣。','药箱里潮气太重，得把照明石放进上层。'],reward:'herb',payoff:'坑道或药箱亮了起来。'
  },
  patrol:{
    kit:'ruined-post',variant:'western-ford',english:'The Owls Keep Watch',actor:'witness',skin:'headcloth',job:'守门人',
    spots:[['distress','守关的铜鸮','两只铜鸮一左一右，金眼睛轮流照过地砖。'],['clue','门楼的铜铃','铃绳分了叉，一束通向每家每户。'],['notice','小门边的绳梯','最末一根横木上，歪歪扭扭地刻着身高。']],
    start:'趁铜鸮转头，我去取钥匙',request:'避开铜鸮的灯，拿到铜钥匙，从右边的小门穿过去。',
    work:'每走一步，铜鸮就转一次头。让灯光从身边扫过去，带着钥匙走到右门。',button:'摸进巡灯阵',result:'钥匙在锁眼里轻轻一转，门外立刻有人屏住了呼吸。',
    fork:'开大门得敲响全关的铃。或者放下绳梯，悄悄接人回来。你来选。',
    options:[['敲铃开大门','去门楼的铜铃旁，抓住铃绳。','拉响铜铃','窗户一扇扇亮起来。门外的脚步乱成一团，迎出来的人抱住了跑得最慢的那一个。'],
      ['悄悄放下绳梯','去小门边放下绳梯。','松开绳结','你接住最后一个人。她在你掌心塞了一小包烤麦粒，回头比了个噤声的手势。']],
    final:['第一声铃响过，就再也藏不住是谁开的门了。','梯脚悬在墙沿，刚好够一个人落脚。'],reward:'grain',payoff:'让全关见证归来，或替晚归的人保密。'
  },
  tracks:{
    kit:'wild-trail',variant:'fern-gully',english:'Nine Quiet Hollows',actor:'reception',skin:'reed-cape',job:'护林人',
    spots:[['trail','林间的足迹','树下的枯叶被轻轻拱起。'],['notice','护林人的手札','每一页都描着动物的脚印。'],['cache','没收完的草药','药草上挂着一丝细细的绒毛。']],
    start:'我来认脚印',request:'翻开落叶，辨认四对脚印，从剩下那一枚追到幼鹿。',
    work:'沿着足迹翻开落叶。相同的脚印成对，幼鹿只有一枚蹄印。',button:'俯身辨认',result:'第四对脚印在水边合拢。幼鹿在叶子后面露出一只耳朵。',
    fork:'护林人要画一张兽径图。幼鹿藏身的地方，要不要留给下一班巡林的人？',
    options:[['只记在巡林手札里','把蹄印描在护林人的手札上。','描下幼鹿的蹄印','下班的巡林人照图绕远了些。这一带今夜不会再响起梆子声。'],
      ['不留下地点','去草药丛收起会暴露兽径的那根红绳。','解下采药绳','红绳裹着一株晒干的药草。你把它收好，拨回遮路的枝条。']],
    final:['手札上还剩最后一角空白。','草丛里，红绳的一端绕在一束干药草上。'],reward:'herb',payoff:'兽径留给巡林人，或重新藏进林子。'
  },
  balance:{
    kit:'roadside-station',english:'The Last Measure',actor:'reception',skin:'headcloth',job:'过秤人',
    spots:[['notice','公秤','秤下压着半张货单。'],['trail','赈粮木牌','木牌上钉着一列领粮人的名字。'],['rest','歇脚凳','凳上放着一只还没装满的口袋。']],
    start:'借秤验货',request:'去公秤配平一袋无人认领的粮，看封口下藏着什么。',
    work:'秤盘的指针偏在一侧。封口的印模要等横梁平了才合得上。',button:'放砝码',result:'指针归正，两枚半印拼出了完整的落款。',
    fork:'公秤下滑出一块双面木签。凭它领一份干粮，或把整份余粮记入公仓？',
    options:[['挂上公仓的木牌','把木签送去赈粮木牌。','把余粮记入公仓','公仓添了一袋粮，木牌上留下了封印的落款。'],
      ['自己留一份口粮','歇脚凳上有一只空袋。','装好这份口粮','你从余粮里分了一份，随身带走。']],
    final:['公仓的木牌背面还空着一行。','凳上的布袋刚好能装一人份的干粮。'],reward:'grain',payoff:'赈粮木牌多了一行新记号。'
  },
  echo:{
    kit:'inn-courtyard',english:'A Refrain for Two',actor:'musician',skin:'braid',job:'领奏人',
    spots:[['score','五弦琴谱架','五条弦分别系着五种颜色的丝带。'],['audience','末排长凳','凳脚刻着历代乐手的曲名。']],
    start:'听领奏的起音',request:'谱架前留着五弦琴。照着领奏弹一遍，让藏在末尾的应答响起来。',
    work:'卷边的谱子上只有五个墨点。琴师朝你点头，指了指空出来的一小节。',button:'试弹五弦琴',result:'最后一音落下，长凳底下有人轻轻和了一声。',
    fork:'那个声音又哼了一遍。你要让满院的人跟唱，还是把这段应答留给领奏人？',
    options:[['教给末排听众','去末排长凳边再弹一遍。','把副歌传给听众','连端着汤的伙计也学会了。凳脚添了这首曲子的记号。'],
      ['只给领奏人听','到领奏人身边，压低声音。','合上谱页','领奏人收起这段曲子，把今晚的一枚演出钱分给了你。']],
    final:['末排的听众停下筷子，等着跟你学那一句。','领奏人把谱子翻到最后一页，手指悬在空白处。'],reward:'gold',payoff:'长凳那头响起了合唱。'
  },
  beacon:{
    kit:'ruined-post',english:'Nine Embers',actor:'witness',skin:'reed-cape',job:'守烽人',
    spots:[['side-lever','九格灯盘','灯盘后连着收桥的绞索。'],['letter','对岸信匣','匣顶有一块能翻转的告示板。'],['clue','旧药箱','随军药箱上压着一本密封的值守簿。']],
    start:'查验断桥的灯号',request:'去河边的九格灯盘试一试。对岸看见信号，就会接应。',
    work:'九盏灯共用一张铜网。按一格，会牵动它上下左右的灯。',button:'拨动九格灯盘',result:'对岸的绞盘转了，水面上落下一段木桥。',
    fork:'对岸打回了两种灯号。旧事可以公示给过河的人，也能只报给守烽人。',
    options:[['过桥给大家留信','过河去对岸信匣。','翻出信匣上的告示','过桥的人都能看见这份记录。'],
      ['把灯号留在值守簿里','去河岸旧药箱旁找值守簿。','合上值守簿','你把灯号留在值守簿里，领走值守用的草药。']],
    final:['信匣的铜扣已经松开，只消把告示翻过来。','值守簿有两层封皮。写在夹页，只有当班的人能读到。'],reward:'herb',payoff:'信匣上的告示翻到了正面。'
  }
};
const text=z.string().trim().min(4).max(90);
const name=z.string().trim().min(1).max(12);
const label=z.string().trim().min(2).max(18);
// A puzzle can be reused without inheriting the sample's dilemma. The
// author writes the stakes, the runtime owns the visit, reward and route.
const aftermath=z.strictObject({visitor:name,greeting:text,fork:text,call:label,quiet:label,
  publicOutcome:text,privateOutcome:text}).refine(d=>d.call!==d.quiet && d.publicOutcome!==d.privateOutcome,
    '两个去处须有不同的行动和结果。');
const input=z.strictObject({
  playbook:z.enum(books),name:z.string().trim().min(2).max(20),keeper:name,
  hook:text,discovery:text,publicReply:text,privateReply:text,next:text,aftermath:aftermath.nullable().optional()
}).refine(d=>d.publicReply!==d.privateReply,'两个选择须有不同的回访反应。')
  .refine(d=>d.keeper!==d.aftermath?.visitor,'来客与当地人需要不同的名字。');

export const playbookText=['hook','discovery','publicReply','privateReply','next'];
export function submittedPlaybook(raw) {
  if(raw?.proposal?.kind!=='episode')return;
  const checked=input.safeParse(raw.proposal.content);
  if(checked.success)return checked.data.playbook;
}

export function availablePlaybooks(request) {
  const j=request.journey;
  if(!['opening','chapter'].includes(j?.kind)||request.deliveryScope==='entry_fragment'||
    !request.planningFacts?.capabilities?.includes('choice-actions/v1')||!request.activity?.clues?.length||
    request.continuationBudget?.due?.length||firstStops.includes(j.goal)||
    openingRoutes.music.answers.some(a=>a.words===j.goal)) return [];
  const recent=[...(request.recentPlay??[]).slice(-5),...(request.publicOpportunities??[]),...(request.storylinePlay??[])];
  const selected=books.find(kind=>destinations[kind]===j.goal);
  return books.filter(kind=>(!selected||kind===selected)&&
    !recent.some(p=>p.novelty?.experience?.actions?.includes(kind==='foxfire'?'evade':kind)));
}
export function selectedPlaybook(request) {
  const allowed=availablePlaybooks(request);
  return allowed.find(k=>destinations[k]===request.journey.goal) ?? allowed.find(k=>k===request.repriseTrial);
}
export function playbookShape(request) {
  const allowed=availablePlaybooks(request);
  if(!allowed.length)return;
  const chosen=selectedPlaybook(request);
  return input.safeExtend({playbook:chosen?z.literal(chosen):z.enum(allowed),
    ...(chosen && {aftermath:chosen===request.repriseTrial?aftermath:z.null().optional()})});
}
export function playbookPrompt(request) {
  const allowed=availablePlaybooks(request);
  if(!allowed.length) return '';
  const menu=allowed.map(k=>{
    const b=schemes[k];
    return k+'='+names[k]+' · '+b.job+' · '+b.result+' '+b.fork+' → '+b.options.map(playbookOutcome).join(' / ');
  });
  return ['简写可选。只在操作吻合时选用。另有目标可写完整故事借用 trial。',
    ...menu,'proposal 仍填 kind=episode、causes、reads。content 写 playbook，name 地名，keeper 当地人的名字，hook 此人的开场白，discovery 紧接操作结果写新发现，publicReply 和 privateReply 按上面斜线左右的顺序写此人分别回访的原话。'+replyGuide+'后五项各 4–90 字。宿主处理物资、地图、路线与兑现，其余完整稿规则只适用于手写稿。',
    '保留上面的结局填 aftermath=null。也可保留操作，自己写结局。'+aftermathGuide].join('\n');
}
const aftermathGuide='自定结局用 aftermath。fork 是发现后才面对的两难。call 和 quiet 是两个简短动作。选 call 后到公告处邀来新角色 visitor，写 publicOutcome 和来客开口说的 greeting。选 quiet 则私下处理，写 privateOutcome，没人来，另有一份小谢礼。领取和到场由游戏写出。两条路线都要兑现心愿。不要代玩家约好下次交付。';
const gift={herb:'一株草药',grain:'一份口粮',gold:'一枚金币'};
const replyGuide='人物用第一人称说话，回应上面相应的结果，不添加玩家拿走或交付的物件。next 是发现线索后、分流前可见的问路意愿，只使用 hook 和 discovery 已经揭晓的事实，不假定玩家怎么选。两种结局都要能继续做这件事，不能要求还持有可能送出去的东西。';
const playbookOutcome=([label,task,button,result])=>label+'：'+task+'「'+button+'」后，'+result;

export function revisePlaybookBrief(request,kind,revision) {
  const b=schemes[kind];
  return ['只修订这个简稿，返回与原稿同结构的完整 JSON。保留 playbook、name、keeper、causes、reads 不变。'+
      '你能改动的只有 '+playbookText.join('、')+'。每项 4–90 字。尽量保留原话。'+replyGuide,
    '玩家的心愿：'+request.journey.goal,
    '开场读 hook，实际操作是'+b.work+' 操作结果：'+b.result+' 接着显示 discovery 和可选的 next。',
    ...(revision.draft.proposal.content.aftermath?[aftermathGuide+'已定的分支、人物和结果都保留。私下处理会另得'+gift[b.reward]+'。']:
      [b.fork,...b.options.map((o,i)=>(i?'privateReply':'publicReply')+' 对应的实际后果：'+playbookOutcome(o))]),
    '校验意见：'+revision.scopeReason,'原稿：'+JSON.stringify(revision.draft)].join('\n');
}
// A specific puzzle chosen in dialogue already defines the mechanism. Keep its author turn small.
export function selectedBrief(request,kind,feedback) {
  const b=schemes[kind],j=request.journey;
  const reprise=request.repriseTrial===kind;
  return ['给《无名旅人拒绝终章》写这次现场对白。只返回一个 JSON 对象，不调用工具。人物只知道亲眼所见，旧事以给定事实为准。',
    (reprise?'这条路引重新委托。保留已经试通的现场操作 ':'玩家已指定 ')+kind+'='+names[kind]+'。按玩家说的地名写 name。keeper 是当地'+b.job+'的名字。',
    'hook 用人物口吻说出难处。玩家将亲手操作：'+b.work+' 完成时：'+b.result+' discovery 写解开后证实的新事实，回答玩家的问题。',
    (reprise?aftermathGuide+'私下另得'+gift[b.reward]+'。publicReply、privateReply 是 keeper 对相应分支的回访反应。两位都取未用过的新名字。':
      '接着让玩家决定：'+b.fork+' publicReply 对应'+playbookOutcome(b.options[0])+' privateReply 对应'+playbookOutcome(b.options[1]))+replyGuide+'后五项各 4–90 字。',
    '返回示意，causes 用列出的事实编号，若不依赖旧物件状态则 reads 为空。保留每个字段。',
    JSON.stringify({proposal:{kind:'episode',causes:[j.intentEventId],reads:[],content:{playbook:kind,name:'地名',keeper:'姓名',hook:'开场白',discovery:'发现',publicReply:'公开后的回应',privateReply:'私下的回应',next:'去哪里做什么',
      ...(reprise && {aftermath:{visitor:'来客名',greeting:'来客自己的话',fork:'此刻的两难',call:'邀来谁',quiet:'私下的动作',publicOutcome:'邀请的后果',privateOutcome:'私下处理的后果'}})}}}),
    JSON.stringify({journey:j,clues:request.activity.clues,events:request.activity.causalEvents,previous:request.previous,
      recent:request.relatedHistory?.slice(-4),upcoming:!!request.upcoming}),feedback].filter(Boolean).join('\n');
}
const local=id=>'local/'+id;
const step=(nodeId,choiceIndex=0)=>({nodeId,choiceIndex});
const choice=(label,outcome,next,extra={})=>({label,outcome,next,action:{kind:'decision'},
  pay:null,gain:null,open:false,land:null,witness:null,visitor:null,...extra});
const moment=(id,at,text,choices)=>({id,at:local(at),on:'choice',tile:null,text,choices,reading:null});
const segment=(n,i=0)=>({steps:[step(n.id,i)],action:n.choices[i].label,information:n.text.slice(0,160),
  response:n.choices[i].outcome.slice(0,160),estimateSeconds:n.trial?[15,85]:[5,22]});

// The last unpublished draft may have proved a device works, even if its
// story was inconsistent. Reuse only that operation, never its claims.
export function repriseDevice(request,prior) {
  const j=request.journey, old=prior?.request?.journey;
  if(!j || !old || j.goal!==old.goal || j.kind!==old.kind || j.anchorId!==old.anchorId ||
    j.intentEventId===old.intentEventId || prior.hash || !['failed','timed_out','suspended','interrupted'].includes(prior.stage) ||
    !prior.attempts.at(-1)?.storyReview?.started || prior.attempts.at(-1).storyReview.issues?.some(issue=>issue.kind==='intent')) return;
  const devices=prior.play?.novelty?.experience?.actions?.filter(a=>trialKinds.includes(a));
  if(devices?.length===1 && availablePlaybooks(request).includes(devices[0]) &&
    trialTrips[devices[0]]!==j.goal) return devices[0];
}

function withVisitor(base,d) {
  const a=d.aftermath;
  if(!a) return base;
  const [,board,cache]=base.spots;
  return {...base,request:'先到'+base.spots[0][1]+'旁，'+base.button+'。',fork:a.fork,
    options:[
      [a.call,'去'+board[1]+'旁，给'+a.visitor+'捎个信。','请'+a.visitor+'来这里',a.publicOutcome+' '+a.visitor+'来了，可以去听听对方怎么说。'],
      [a.quiet,cache?'到'+cache[1]+'旁，私下处理。':'回到'+d.keeper+'身边，压低声音。',a.quiet,a.privateOutcome+' 你收下了'+gift[base.reward]+'。']
    ],
    final:['这里能把消息递给'+a.visitor+'。','四下很静，只有'+d.keeper+'知道你的决定。'],
    payoff:'请'+a.visitor+'到场或私下处理，'+d.keeper+'会记住这次决定。'};
}

export function expandPlaybook(request,raw) {
  const d=input.parse(raw),kind=d.playbook,b=withVisitor(schemes[kind],d),j=request.journey;
  const clues=request.activity.clues;
  const match=clues.findIndex(c=>c.eventId===j.intentEventId),basisIndex=match<0?clues.length-1:match;
  const eventId=clues[basisIndex].eventId;
  const kitId='kit/'+b.kit+'/v1',layouts=sceneKits[kitId].variants;
  const variant=b.variant ?? Object.keys(layouts)[[...d.name].reduce((n,c)=>n+c.codePointAt(0),0)%Object.keys(layouts).length];
  const fox=kind==='foxfire';
  const entrance=moment('start','keeper',d.hook,[choice(b.start,b.request,'device'),choice('这回先不参加','你把位置让给了身后的人。',null)]);
  const device={...moment('device','tool',b.work,[choice(b.button,b.result+' '+d.discovery,'fork',
    kind==='beacon'?{land:{...layouts[variant].mutableLand[0]}}:{})]),...(fox?{}:{trial:kind})};
  const chase=fox?{id:'play',on:'evade',at:'site',tile:null,text:'走近灯尾狐，等第二声响起再离开爪印。',
    choices:[{label:'让开亮起的爪印',outcome:'灯尾狐用鼻子碰碰你的手，示意你回守灯人那里。',next:'fork',
      pay:null,gain:null,open:false,land:null,witness:null,visitor:null}]}:undefined;
  if(chase)device.choices[0].next=chase.id;
  const fork=moment('fork',['balance','boatman','tracks','foxfire'].includes(kind)?'keeper':kind==='echo'?'board':'tool',b.fork,
    b.options.map(([label,outcome],i)=>choice(label,outcome,i?'private':kind==='beacon'?'cross':'public')));
  const crossing=kind==='beacon'?{id:'cross',on:'reach',at:'site',tile:'changed-land',text:'踏上灯盘旁新放下的侧桥。',
    choices:[{label:'踏上新桥',outcome:'桥板晃了两下，又稳稳卡住。去北边的信匣看看。',next:'public',
      pay:null,gain:null,open:false,land:null,witness:null,visitor:null}]}:undefined;
  const ends=b.options.map((o,i)=>moment(i?'private':'public',i?kind==='echo'?'keeper':'cache':'board',
    b.final[i],[choice(o[2],o[3],null,{witness:{at:local('keeper'),text:i?d.privateReply:d.publicReply},
      ...(i&&{gain:{item:b.reward,amount:1}})})]));
  if(d.aftermath) {
    const {visitor:name,greeting:text}=d.aftermath;
    ends[0].choices[0].visitor={id:'guest',near:local('board'),name,text,role:'traveller',
      persona:{appearanceId:'red-satchel',bundleId:null,occupation:'旅人',want:'回应邀约',knowledge:text,voice:'先说来意。',relationships:[]}};
  }
  const connection=d.next,goal=b.request,anchorId=local('keeper');
  const experiencePlan={scope:'complete_scene',goal,connection,earlyLead:{after:step('device'),anchorId,
    words:d.next,label:'问'+d.keeper+'下一程的路'},
    routes:ends.map((n,i)=>({id:n.id,kind:i?'alternate':'main',segments:[segment(entrance),segment(device),
      ...(chase?[segment(chase)]:[]),segment(fork,i),...(!i&&crossing?[segment(crossing)]:[]),segment(n)],payoff:{...step(n.id),effect:i?'resource':'witness'}})),
    optionalExits:[{...step('start',1),state:'declined',reason:'这一次先不参加。'}]};
  const source=eventId?[eventId]:[];
  return {name:d.name,english:b.english,basisIndex,arrival:b.job+d.keeper+'在等人。'+d.hook,
    possibility:goal,sceneKitPlan:{kitId,variant,overrides:[]},experiencePlan,
    ...(eventId&&{editorial:{sourceEventIds:source,question:d.hook,decision:b.fork,consequence:b.payoff,distinction:b.work}}),
    episode:{anchor:j.anchorId??white.gate,route:null,choiceContract:'choice-actions/v1',
      site:{open:true,passage:d.name+'小道',people:[{slot:b.actor,id:'keeper',name:d.keeper,text:d.hook,role:'worker',
        fixture:null,persona:{appearanceId:b.skin,bundleId:null,occupation:b.job,want:goal,knowledge:d.hook,voice:'用眼前的实物说话。',relationships:[]}},
        ...b.spots.map(([slot,name,text],i)=>({slot,id:['tool','board','cache'][i],name,text,role:'sign',persona:null,fixture:null}))],
        encounters:fox?[{id:'lantern-fox',slot:'stalker',name:'灯尾狐',behavior:'fox',loot:'herb'}]:[]},
      moments:[entrance,device,...(chase?[chase]:[]),fork,...(crossing?[crossing]:[]),...ends],changes:[{kind:'evidence',key:'finding',node:'device',at:device.at,option:0,text:d.discovery}],
      playContract:{purpose:kind==='echo'?'breather':'discovery',localGoal:goal,intentEventRefs:source,
        factsUsed:[],promises:[],settlements:[],chapterEnds:ends.map(n=>({...step(n.id),state:'completed',nextGoals:[{words:d.next,anchorId}]}))}
    }};
}
