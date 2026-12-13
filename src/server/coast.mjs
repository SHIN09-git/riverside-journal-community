// Five specific wishes have registered locations and physical rules. Only
// exact matches take this path. Other wishes still have the full author API.
import {z} from 'zod';
import {coastGoals,coastStop} from '../contracts/coast.ts';
import {white} from '../contracts/whitebriar.ts';
import {coastSite} from './coast-sites.mjs';
import {kitchen,canal,bay,theatre,finale} from './coast-scenes.mjs';

const stops={
  oven:['退潮面包房','The Ebb Bakery','海边石炉。只做淋蜜的苹果面包和葱薯卷。窗外等船的老水手老柯怕面包凉了','窗外的老柯',kitchen,
    ['潮水刚刚退到最后一级石阶，店里有股烤苹果皮的香气。','我从前一闻这香味，就知道船要晚了。','船小，风会把帽子吹进炉膛。','雾']],
  reef:['珊瑚城','The Sunken Street','东西两条潮沟、沉铃、抱铃的巨蟹、等潮的守夜人','守夜人温朔',canal,
    ['一阵风吹过潮沟，门下的海草全倒向东边。','看见我胳膊上的印儿了吗？一只小螃蟹给我盖的章。','南岸有条系着白布的缆绳。','雨']],
  ice:['北雪湾海豹戏团','Two Marks on Ice','冰场、海豹豆皮、在冰面排练的戏团、远处的雾','排戏人弗萝',bay,
    ['冰上拖着一道好长的红线。走近了看，原来是条围巾。','豆皮今天偷了三条鱼，还在我的靴子里存了一条。','下船时先试试脚下的冰。','风']],
  sail:['白帆港的水上剧团','The Canvas Theatre','浮台、失声的小丑豆帽、夜场的两排听众、船上的琴师','琴师芦青',theatre,
    ['一排空凳子在晃。水面一平，凳上便坐满了倒影。','木板也有音准。试试踩我左脚边这块。','走到船头时，记得给琴弓让个位置。','星']],
  stage:['潮汐戏台','The Tidal Encore','潮水中临时搭起的谢幕戏台、纸灯、带着小铃的剧团','领奏芦青',finale,
    ['海风把灯影拖得很长，像有人在水面铺好了一床被子。','我最喜欢最后一段。拉完，能听见木板底下的浪。','两岸末班船在灯灭后离开。','风']]
};
// An author owns one additional decision, its immediate response and a
// persistent trace. Passing this point is always possible without choosing it.
// The named witness, transition and hard effects stay under engine control.
const sideAction={
  oven:{node:'ship',link:null,witness:'press',prefix:'你把装着热面包的纸船递过窗去。',type:'decision',
    brief:'老柯等在面包房窗外。你正在把装着热面包的海图纸船递给他。用海图纸的边角做一个小记号，再把装着面包的纸船递给老柯。回应是老柯俏皮的回话。回访只写长凳上剩下的那一角纸，纸船在老柯手里。',
    sample:['撕下纸角立小旗，再递过纸船','老柯竖起手掌，歪歪扭扭敬了个礼。“船长，准我咬掉船头吗？”','长凳上还有一小块海图纸。风一吹，三角形的纸角也像小旗一样招手。']},
  reef:{node:'guess',link:'order',witness:'watch',suffix:'温朔把值更簿和潮尺指给你看。',type:'express',
    brief:'守夜人温朔请你猜旧街那阵响动的用处。提一个和动物有关的小猜想，他好笑却保留意见。尚无证据。回访由温朔说，他只能记得这个玩笑。',
    sample:['会不会是螃蟹在磨钳子','“那得是只戴怀表的蟹，天天都挑一个钟点儿。”','“我在这儿听了十年，头一回想到螃蟹还得磨钳子。”']},
  ice:{node:'plate',link:'listen',witness:'star',suffix:'旧图上两道细纹朝着船舷。去看看船上的声谱。',type:'observe',
    brief:'在冰心白星翻看一块铜片和旧港池图。另选一个用光影辨认刻度的动作。回访时只写在白星能看到的光影。不能写信号含义。',
    sample:['让星形冰纹把铜片照亮','铜片底下的两道细缝突然透出光，像条眯起眼的鱼。','白星上映着那条鱼。它的眼睛正是两条窄缝。']},
  sail:{node:'mime',link:'pairs',witness:'clown',suffix:'豆帽指了指台边的翻画箱，里面还缺最后几幕。',type:'decision',
    brief:'在白帆港看哑剧，窗里一根胡子，黑板有猫爪和船锚，咸鱼不见了。想个逗笑失声小丑豆帽的无声动作。回访和现场他都只能比动作或在黑板画画。不揭秘。',
    sample:['用手指给自己画两撇胡子','豆帽瞪圆了眼睛，一口气给黑板上的猫添了八撇胡子。','豆帽在黑板角上画了个长胡子的观众，冲你眨眼。']},
  stage:{node:'lights',link:null,witness:'curtain',type:'decision',
    brief:'演出已毕，谢幕时用朱砂在纸灯上画一枚小小的星形记号，给这个晚上取个有趣的名字。回访时写灯上仍能看见的星纹。无角色名，无后续约定。',
    sample:['画颗歪星星，叫它晕船夜','歪歪的红星在水面一摇，琴师立刻伸出手掌，要接住它。','纸灯上的小星星还歪着。风一吹，连天上的星星都好像跟着晃。']}
};
function addPersonalChoice(stop,moments,writing) {
  const a=sideAction[stop],node=moments.find(n=>n.id===a.node);
  const [label,response,memory]=writing?[writing.action,writing.response,writing.memory]:a.sample;
  const words=label+response+memory;
  if(/阿汐|许可|返港|归航|返航|两声|回音|引路|领航|信号|报信|指路|通行|获准|登台|委托|邀约|奖励|交付|答应|同意|领取|许诺|金币|换取|收下|你曾|上一次|之前你|改变路线|开门|死亡|过关|通关|下一站|[<>]/u.test(words))
    throw Error('现场小插曲只能写眼下可见的动作、回应和回访，不能决定谜底、授权、承诺或物品。');
  if(node.choices.some(c=>c.label===label))throw Error('新的动作需要与原选项不同。');
  node.choices.push({label,outcome:(a.prefix??'')+response+(a.suffix??''),next:a.link,pay:null,gain:null,open:false,
    land:null,visitor:null,witness:{at:'local/'+a.witness,text:memory},action:{kind:a.type}});
}

export const registeredCoast=request=>request.activity?.world && request.planningFacts && ['opening','chapter'].includes(request.journey?.kind) && coastStop(request.journey.goal);
const sentence=z.string().trim().min(5).max(62);
export const coastShape=z.strictObject({proposal:z.strictObject({kind:z.literal('episode'),content:z.strictObject({
  arrival:sentence,voice:sentence,notice:sentence,weather:z.enum(['雾','雨','风','星']),
  action:z.string().trim().min(4).max(24),response:sentence,memory:sentence
})})});

export function coastBrief(request,feedback) {
  const [name,,scenery,speaker]=stops[registeredCoast(request)];
  return ['你是中文像素游戏《无名旅人拒绝终章》的场景作者。只输出约定的 JSON，不使用工具。',
    '本次愿望：'+request.journey.goal+'。地点：'+name+'。可用细节：'+scenery+'。',
    '写三句不同的原创短句，各不超过四十字。arrival 是初到的感官特写。voice 是'+speaker+'的一句俏皮闲话，直接写台词。notice 是码头木牌上的安全小提醒，不编造班次、条件和任务。weather 从雾、雨、风、星选一种作今晚的环境意象。',
    '地图、操作与决定由宿主负责。只写此刻此地的人与物。不要写谜底、预告、身世、过去任务、私人信件、获准、奖励或替旅人做决定。',
    '再为玩家写一条可选的现场小插曲。action 是短短的第一人称动作按钮（4 到 18 字），response 是当场可见的直接回应，memory 是如果稍后回来当事人或物件还保留什么，后两项各一整句。三者必须互相关联。只改变这处小细节，不能新增道具、奖惩、任务、能力、未来剧情或消息。',
    sideAction[registeredCoast(request)].brief,
    feedback].filter(Boolean).join('\n');
}

// Only these six authored strings can be changed. The weather key selects a
// fixed dock prefix. Never let a text correction mutate a route or a fact.
export const coastLines=['arrival','voice','notice','action','response','memory'];
export function coastReading(request,draft,raw,revision) {
  const stop=registeredCoast(request),art=raw?.proposal?.content;
  if(!stop||!coastShape.safeParse(raw).success)return;
  const [name,,scenery,speaker]=stops[stop],action=sideAction[stop];
  const node=draft.episode.moments.find(n=>n.id===action.node);
  const choice=node.choices.at(-1);
  const fields=coastLines.map(path=>({path,text:art[path]}));
  const adjacent=draft.episode.moments.filter(n=>n.id===node.id || n.id===choice.next || n.choices.some(c=>c.next===node.id));
  const context=adjacent.map(n=>[n.text,...n.choices.map(c=>[c.label,c.outcome,c.pay,c.gain].filter(Boolean))]);
  return {fields,prompt:[
    '审读《无名旅人拒绝终章》里新写的六行。核对人、物、行动、回访、已知范围以及与前后场的衔接。只报明确矛盾、误导选择或泄露谜底的问题。没有则 issues 为空。每个问题用一个 fields 的键作 path，quote 照抄该键全文，replacement 给出修好的整句。相同键只报一次。不要改规则。',
    '本站是'+name+'。'+scenery+'。voice 是'+speaker+'的闲话。notice 只是'+art.weather+'中码头的提醒。action 是按钮，response 当场发生，memory 在稍后回访看见。三句须一致。'+action.brief,
    '程序已核对固定地点、可走路线、物品和效果。检查六行放进去会不会改变玩家理解。相邻场景各选项是不同可能，不能当作同时发生。只看本次稿，不沿用上次的未来剧情。',
    JSON.stringify({goal:draft.episode.playContract.localGoal,context,fields:Object.fromEntries(fields.map(f=>[f.path,f.text])),revision})
  ].join('\n')};
}

export function coastDraft(request,raw) {
  const stop=registeredCoast(request);
  const [name,english,,,build,[arrival,voice,notice,weather]]=stops[stop];
  const art=raw??{arrival,voice,notice,weather};
  const lines=art.arrival+art.voice+art.notice;
  if(/阿汐|返航|返港|归港|靠岸信号|两声|两拍|回音|公开|托付|授权|允许|同意|答应|你已|你曾|上次|此前|你送|你交|给你|金币|收下|带来|教过|学会|刚才你|你们又|[<>]/u.test(lines))
    throw Error('只可写本站眼前的环境和闲话。请删去未核实的往事、决定、谜面或消息。');
  const layout=structuredClone(request.coastLayout??coastSite(stop));
  const {people,moments,passage,changes,lead,goal,purpose='objective',music}=build(art,request.coastFacts??{});
  addPersonalChoice(stop,moments,raw);
  const first=moments[0].id;
  const entrance={id:'arrive',on:'enter',at:'site',tile:null,text:art.arrival,choices:[{
    label:'环顾四周',outcome:goal,next:first,open:false,pay:null,gain:null,land:null,witness:null,visitor:null}]};
  const local='local/dock',seed=request.upcoming?.selectedAtEventId??request.journey.intentEventId;
  const clues=request.activity.clues;
  const chosen=clues.findIndex(c=>c.eventId===seed);
  const basisIndex=chosen<0?clues.length-1:chosen;
  const refs=[clues[basisIndex].eventId];
  const source=request.coastFacts?.sources??[];
  const ends=moments.flatMap(n=>n.choices.flatMap((a,i)=>a.next?[]:[{nodeId:n.id,choiceIndex:i,state:'completed',nextGoals:[]}]));
  const earlyLead={after:{nodeId:lead[0],choiceIndex:0},anchorId:local,words:coastGoals[lead[1]]??lead[1],label:lead[2]};
  const scene={...layout,passage,open:true,people,encounters:[],...(music&&{music})};
  return {name,english,arrival:art.arrival,possibility:goal,basisIndex,
    customScene:{reason:'different-terrain',explanation:'沿海各站的潮线、地标和实地操作位置相互依赖。'},
    experiencePlan:{scope:'complete_scene',goal,connection:earlyLead.words,earlyLead,routes:null,optionalExits:[]},
    episode:{anchor:request.journey.anchorId??white.gate,choiceContract:'choice-actions/v1',route:null,
      site:scene,moments:[entrance,...moments],changes,
      playContract:{purpose,localGoal:goal,intentEventRefs:refs,factsUsed:source,promises:[],settlements:[],chapterEnds:ends}},
    authorBasis:{causes:refs,reads:[]}};
}
