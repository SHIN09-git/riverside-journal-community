import type {SiteSoundscape} from './scenery';

// Terrain and lighting are independent. A port in daylight and a midnight
// forest can share the same tiles without inheriting the other's time of day.
export function landscapeFor(name:string, bed?:SiteSoundscape) {
  const night=/夜|潮汐戏台|月下|月光|月铃谷|子时|灯船|灯海|灯会|宵|暮色|入暮|薄暮|星空|萤火|星河|黄昏|落日|晚市|鬼市|night|moonlit/iu.test(name);
  const sunset=/暮|落日|黄昏|夕阳|残阳|晚霞|夕照|秋灯|枫岭|红枫/u.test(name);
  const desert=/(?:沙海|沙漠|沙丘|沙城|沙原|沙暴|沙驿|沙洲古|沙之国|沙中|沙谷|黄沙|风沙|鸣沙|流沙|月牙泉|荒漠|大漠|绿洲|戈壁|沙砾镇|\b(?:oasis|desert|dunes?)\b)/iu.test(name);
  const kind=bed==='desert-wind'?'oasis':bed==='working-mill'?'mill':bed==='tidal-quay'?'quay':bed==='deep-wood'?'wood':bed==='hollow-quarry'?'quarry':
    desert?'oasis':
    /磨坊|水磨|水碾|磨房|磨粉|水车|水轮|mill\b/iu.test(name)?'mill':
    /港|码头|河埠|渡口|船坞|灯船|渔市|渔村|水市|水集|夜市|水寨|退潮面包房|市舶|溪畔|江畔|海湾|雪湾|海岸|海边|潮沟|潮汐戏台|珊瑚(?:城|礁|湾|海|岛|宫)|滩头|渔船|灯会|(?:海上|水上|浮岛)(?:剧|戏|舞台)|wharf|harbou?r|dock|\b(?:coral|reef|seashore)\b/iu.test(name)?'quay':
    /矿|地窟|山洞|洞穴|洞窟|石窟|采石|石坑|岩洞|岩窟|深井|地下|地宫|墓穴|quarry|mine\b|cavern/iu.test(name)?'quarry':
    /树海|林|密丛|鹿谷|丛谷|菌谷|蘑菇|药谷|花谷|绿谷|兽谷|月铃谷|森林|forest|woodland|grove/iu.test(name)?'wood':
    bed==='ruined-post'?'fort':bed==='roadside-inn'?'court':'road';
  const mist=kind!=='quarry' && !/晴|无雾|雾散|雾退|拨雾|雾后|云开/u.test(name) &&
    /雾中|海雾|起雾|雾锁|迷雾|晨雾|浓雾|薄雾|雾港|雾海|烟霭|白雾|foggy|misty/iu.test(name);
  return {kind,light:sunset?'amber':night?'moon':mist?'mist':kind==='quarry'?'grotto':kind==='wood'?'shade':'sun'} as const;
}
export type Landscape=ReturnType<typeof landscapeFor>;
export type Light=Landscape['light'];

type LocalLandmark={name:string;persona?:{occupation?:string}|null};
// Only public nouns are considered here. Spoilers and outcomes never select
// a landmark, and set dressing must not become a new collision or a task.
export function tradeAt(title:string,places:readonly LocalLandmark[]=[]) {
  const features=[
    ['bakery',/面包(?:房|坊|铺|店|师|窑|作坊)|烘焙(?:屋|坊|铺|师)|烤饼铺|面饼坊|烤面包的石炉|\b(?:bakery|bakehouse)\b/iu],
    ['reef',/珊瑚(?:城|礁|湾|海|岛|宫|塔|门|镇)|贝壳(?:城|宫|街)|潮汐遗城|海底(?:城|宫殿|村|古镇)|沉海古城|\b(?:coral (?:reef|city|palace)|reefs?)\b/iu],
    ['rink',/滑冰场|溜冰场|雪湾海豹戏团|冰上(?:剧|戏|舞|乐园|舞台|马戏|表演)|冰场|冰舞|起滑线|双人滑|花样滑冰|冰面.{0,4}(?:滑道|舞台|赛道)|\b(?:skating|ice rink)\b/iu],
    ['kite',/风筝|纸鸢|放鸢|筝坊|鸢坊|kite\b/iu],
    ['glass',/花房|温室|暖房花圃|育苗棚|玻璃(?:园|苗圃|花舍|花厅|暖棚)|植物园|\b(?:glasshouse|greenhouse|conservatory)\b/iu],
    ['chapel',/教堂|圣堂|礼拜堂|修道院|祈祷堂|修道所|祭礼堂|祷告堂|\b(?:chapel|cathedral|church|abbey|basilica)\b/iu],
    ['belfry',/钟楼|钟塔|钟亭|钟阁|钟台|守钟人|鸣钟台|报时塔|报晓塔|\b(?:belfry|bell ?tower|campanile)\b/iu],
    ['post',/邮局|邮所|邮馆|邮亭|邮站|邮船|邮政|信局|信使会馆|信件所|邮差|post office|mailroom/iu],
    ['pilot',/灯塔|听号|引港|引水站|雾号|航标|船号|引航|信号塔|守塔人|lighthouse|foghorn/iu]
  ] as const;
  const placeName=features.find(([,name])=>name.test(title));
  if(placeName)return placeName[0];
  const trades=places.map(p=>p.name+' '+(p.persona?.occupation??'')).join(' ');
  return features.find(([,pattern])=>pattern.test(trades))?.[0];
}
export type Trade=NonNullable<ReturnType<typeof tradeAt>>;
export const fronts=['post','pilot','kite','glass','chapel','belfry','bakery','reef','rink','net','boathouse','wind-gate'] as const;
export type TradeFront=typeof fronts[number];

export function tradeFronts<P extends {kind:string;y:number}>(trade:Trade|undefined,props:readonly P[],quay:boolean){
  const selected=new Map<P,TradeFront>();
  if(!trade)return selected;
  const stalls=props.filter(p=>['stall','lodge','cottage'].includes(p.kind) && p.y>=3);
  const hill=trade==='chapel'||trade==='belfry';
  const arch=props.find(p=>p.kind==='ruin' && p.y>=3);
  const first=(hill?arch:undefined)??stalls[0]??props.find(p=>p.kind==='entry-grove' && p.y>=4)??arch;
  if(first)selected.set(first,trade);
  if(trade==='kite'){
    const gate=props.find(p=>p.kind==='ruin' && p!==first && p.y>=3);
    if(gate)selected.set(gate,'wind-gate');
  }else if(!hill && stalls[1] && quay && !['glass','rink','reef'].includes(trade))selected.set(stalls[1],trade==='post'?'net':'boathouse');
  return selected;
}

// Only named, visible scenery can change the time of day. A recollection in
// dialogue (or a line from a future outcome) must not turn daylight into night.
export function sceneLight(title:string,base:Light,places:readonly {name:string}[]):Light {
  if(base!=='sun' && base!=='shade' || /晨曦|清晨|晨光|朝阳|破晓|正午|午后|晴昼|白昼|白天|日光|烈日|艳阳/u.test(title))return base;
  return places.some(o=>/月光下|月色中|月下的|星空下|星光下|夜幕下|夜色中|夜半的|深夜的|午夜的|夜里的|灯火下|moonlit\s/iu.test(o.name))?'moon':base;
}

// Named interactables take priority over a kit's generic desk or bench.
export function clueFor(name:string) {
  if(/苹果(?:盆|筐|篮|桶|箱|盘|堆)|(?:装|盛).{0,4}苹果的(?:盆|篮|筐)|apple basket/iu.test(name))return 'apples';
  if(/(?:青葱|小葱|葱|葱薯|香葱)(?:篮|盆|筐|篓|捆|盘)|捣葱.{0,2}石臼/u.test(name))return 'scallions';
  if(/石炉|面包(?:窑|炉)|烤面包|烤饼炉|烘炉|烘焙炉|烤箱|砖砌.{0,3}烤炉|\boven\b/iu.test(name))return 'oven';
  if(/食谱|菜谱|烘焙笔记|配方板|recipe book/iu.test(name))return 'recipe';
  if(/沉铃|水下.{0,3}铃|铃的拉环|沉钟/u.test(name))return 'diveBell';
  if(/绞索|浮桥.{0,3}绞盘|吊桥.{0,3}绞盘/u.test(name))return 'bridgeDrum';
  if(/贝壳门|海螺门|贝门|蓝贝.{0,3}门|蚌壳门/u.test(name))return 'shellDoor';
  if(/潮沟石碑|潮汐碑|潮汐石碑|碑刻|刻字石碑|海潮碑/u.test(name))return 'tideStone';
  if(/戏服箱|戏衣箱|戏装箱|服装箱|道具箱|化妆箱|戏箱|costume trunk/iu.test(name))return 'costumes';
  if(/起滑线|起跑线|出发线|起点线|起滑处/u.test(name))return 'startLine';
  if(/(?:蓝|靛蓝|蓝色|深蓝)(?:的)?(?:小|三角|长)?旗|blue flag/iu.test(name))return 'blueFlag';
  if(/(?:红|朱红|红色|绯红)(?:的)?(?:小|三角|长)?旗|red flag/iu.test(name))return 'redFlag';
  if(/白星|星形标记|冰.{0,4}星标|冰.{0,4}星印|冰.{0,4}星纹/u.test(name))return 'iceStar';
  if(/蜂箱|蜂巢|蜂房|蜂窝|蜂窠|蜂桶|六角巢|巢脾|巢室|\b(?:beehive|honeycomb)\b/iu.test(name))return 'comb';
  if(/晒翅石|晒翼石|暖翅石|歇翅台|落蜂台|晒翅台/u.test(name))return 'sunStone';
  if(/听声石|听风石|回声石|听音台|听音石|传音石|听浪石|听泉石/u.test(name))return 'echoStone';
  if(/(?:花房|玻璃屋|温室|暖棚|花圃|霜|冰花).{0,5}窗|窗.{0,4}(?:冰花|霜纹|霜花)/u.test(name))return 'casement';
  if(/蓝盆|蓝釉.{0,2}盆|蓝色.{0,2}盆/u.test(name))return 'bluepot';
  if(/花盆|盆栽|水仙盆|育苗盆|陶盆|盆花|苗盆|\bflowerpot\b/iu.test(name))return 'planter';
  if(/(?:铜管|气管|风管|藏冬管|水管|汽管|暖管|管道).{0,5}(?:拉柄|手柄|把手|阀|拉杆|旋钮|扳手|开关|拉环)|管阀|气阀|铜阀|汽阀|水阀/u.test(name))return 'valve';
  if(/听号|雾号|传声筒|号角|号筒|扩音筒|听音筒|声筒|听风筒|海螺号|foghorn/iu.test(name))
    return /西|左|低音|west/iu.test(name)?'hornWest':'hornEast';
  if(/扎[船筝鸢]|糊筝|风筝架|鸢架|做纸鸢|放线案/u.test(name))return 'kiteBench';
  if(/放飞台|放筝台|放鸢台|风筝线|风筝台|纸鸢台|筝线|放线台/u.test(name))return 'kiteRail';
  if(/铜夹|信夹|晒信|认信画|夹信|信架|挂信|晾信|画夹/u.test(name))return 'clips';
  if(/邮筒|信筒|信箱|邮包|寄信口|投递口|邮箱|邮袋|收信箱|mailbox/iu.test(name))return 'mailbox';
  if(!/矿井|井架|井绳|天井|竖井/.test(name) && /(?:井沿|井口|井台|井栏|井圈|石井|水井|古井|老井|枯井|星井|深井|泉井|风井|^井|\bwell)[」』）)]?$/iu.test(name))return 'well';
  if(/空窗框|戏窗|道具窗/u.test(name))return 'frame';
  if(/戏单|剧目单|节目单|海报|招贴画|戏报|演出单/u.test(name))return 'playbill';
  if(/窗台|窗棂|小窗|蓝窗|窗框|玻璃窗|花窗|窗户|天窗|窗扇/u.test(name))return 'window';
  if(/悬赏板|悬赏榜|告示牌|告示板|布告栏|告示栏|委托板|通缉令|公告栏|悬赏单|委托栏/u.test(name))return 'notice';
  if(/指路牌|路标|卸货牌|泊船牌|导向牌|路牌|驿牌/u.test(name))return 'waymark';
  if(/单据箱|票据箱|捐款箱|钱箱/u.test(name))return 'coffer';
  if(/投递箱/u.test(name))return 'mail';
  if(/修理台|维修台|工作台|工具台|零件台|修配台|木工台|齿轮组/u.test(name))return 'bench';
  if(/草药篮|菜篮|花篮|果篮|藤篮|竹篮|柳条篮/u.test(name))return 'basket';
  if(/木轨|松针铺|林间小路|林中小径|林间小径/u.test(name))return 'track';
  if(/铜锅|铁锅|锅盖|汤锅|大锅|炊锅/u.test(name)) return 'cauldron';
  if(/价签|价牌|标价|货价|价目|摊牌/u.test(name)) return 'price';
  if(/水尺|潮尺|潮汐表|刻度尺|水位标|测深杆/u.test(name)) return 'gauge';
  if(/工牌|铭牌|名牌|腰牌|徽章|令牌|通行牌/u.test(name)) return 'badges';
  if(/木楔|楔子|止动楔|车挡|刹车木/u.test(name)) return 'chock';
  if(/牵引环|铁环|吊环|吊钩|承重环/u.test(name)) return 'pulley';
  if(/绞盘|辘轳|卷扬|卷筒/u.test(name)) return 'winch';
  if(/树根|松根|树洞|树桩|老树|枯树/u.test(name)) return 'root';
  if(/卷角|鹿角|兽角|羊角|牛角/u.test(name)) return 'horn';
  if(/羽毛|翎毛|鸟羽|羽翎/u.test(name)) return 'feather';
  if(/矿车|运石车|手推车|采石车/u.test(name)) return 'cart';
  if(/木箱|药箱|铁箱|箱子|工具箱|宝箱|货箱|匣|柜|木盒|箱盖|箱底|箱角/u.test(name)) return 'chest';
  if(/簿|账|帐本|册|笔记|书本|名录|卷宗|日记|名册|曲谱|乐谱|货单|号谱|值班表|船期表/u.test(name))return 'ledger';
  if(/工具台|裁剪台|案板|矮桌|长桌|工台|操作台/u.test(name))return 'worktable';
  if(/晾|晒|架子/u.test(name)) return 'rack';
  if(/麻袋|布袋|麦袋|粮袋|破袋|面粉|粮包|口袋|米袋|麦包/u.test(name)) return 'sacks';
  if(/蹄印|脚印|足迹|足印|爪印|脚迹|泥印|拖痕|车辙|划痕|擦痕|轮印|血迹/u.test(name)) return 'trail';
  if(/桥板|断栏|断板|断木|断桩|木桩|木板|木料|朽木|破栏/u.test(name)) return 'planks';
  if(/歇脚石|岩石|石墩|石块|礁石|石堆|碎石|矿石|石柱|石台|墓碑|界石|碑文|石碑/u.test(name)) return 'stone';
  if(/布条|破布|绷带|碎布|残旗|衣角|布片|丝巾|红绸|围巾|披风/u.test(name)) return 'cloth';
  if(/灯笼|油灯|风灯|火盆|灯架|提灯|烛台|引路灯|灯芯/u.test(name)) return 'lantern';
  if(/钓|鱼篓|网兜|鱼网|渔网|绳|缆|吊索/u.test(name)) return 'rope';
  if(/花丛|药丛|草丛|草药|药草|菌菇|蘑菇|水草|苔藓|兽窝|鸟窝/u.test(name)) return 'sprig';
  if(/水闸|转轮|绞盘|扳手|摇柄|阀|拉杆|机关|机括|闸柄/u.test(name)) return 'handle';
  if(/钟|铃/u.test(name)) return 'bell';
  if(/渠弯|水渠|水沟|浅滩|水痕|水洼|水线|河沿|河滩|泉眼/u.test(name)) return 'reeds';
  if(/信件|信封|字据|纸|便条|票根|回执|封条|来信|手札|信笺|借条|契约/u.test(name)) return 'note';
  if(/烤炉|炉火|篝火|营火|炭火|火堆/u.test(name)) return 'fire';
  if(/秤盘|天平|秤砣|杆秤|台秤|量斗/u.test(name)) return 'scale';
}
export type Clue=NonNullable<ReturnType<typeof clueFor>>;
