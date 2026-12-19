import type {Place} from '../../content/seed/regions';
import {Pixels} from './pixels';
import {inkCanvas} from './world-ink';
import {diamondKite} from './trade-art';

const ink='#302336',night='#231927',brown='#633634',leather='#914b39',amber='#c78054',bright='#ffda76';
const silver='#aeb7b6',cream='#ffedbf',paper='#fff5da';
const dyes={
  moss:['#1b3534','#246545','#51ad47'],ocean:['#1e3542','#365769','#59909b'],
  plum:['#4d3054','#784663','#b97a88'],brick:['#722438','#a33740','#e67547'],
  honey:['#775140','#ad8c67','#f6b44f'],blue:['#333548','#584b71','#977d9e'],
  reed:['#205343','#407787','#77b8b3']
} as const;
type Dye=keyof typeof dyes;
const liveries={
  radio:'plum',orbiter:'blue',
  beekeeper:'honey',ringer:'ocean',scribe:'plum',baker:'ocean',skater:'brick',wick:'reed',
  captain:'ocean',fiddler:'plum',jester:'brick',painter:'reed',maker:'honey',kitewright:'brick',pilot:'ocean',gardener:'moss',
  post:'ocean',forest:'moss',mine:'brick',flour:'reed',river:'ocean',herb:'plum',cook:'honey',
  stall:'brick',lamp:'plum',guard:'ocean',wayfarer:'moss',cloth:'blue',builder:'honey',story:'reed'
} as const;
type Job=keyof typeof liveries;
const trades:[RegExp,Job][]=[
  [/高架通讯员/,'radio'],[/轨道领航员/,'orbiter'],[/风铃塔敲钟人/,'ringer'],
  [/面包师|烘焙师|烤饼师|面包匠|面点师|烤包人/,'baker'],
  [/排戏人|排演师|领舞|滑冰|冰舞|领滑|滑手/,'skater'],
  [/留灯人|掌灯人|剪灯人|点灯姑娘|守灯女/,'wick'],
  [/看蜂|蜂农|蜂匠|养蜂|守蜡|采蜜|护蜂|蜂场主|蜂房主/,'beekeeper'],
  [/鸣钟|司钟|守钟|敲钟|撞钟|掌钟|报晓人|钟楼看守/,'ringer'],
  [/记时员|抄写员|见习文书|誊抄|抄经|记录官|书记官|记事员|报时员/,'scribe'],
  [/园丁|花匠|园艺师|花农|育苗师|种花人|种花匠/,'gardener'],
  [/风筝|纸鸢|制鸢|扎鸢|鸢匠/,'kitewright'],[/引港|引水员|守塔|引航|守雾|听号员|灯塔|雾号手/,'pilot'],
  [/绘窗|绘师|画师|画家|画匠|壁画|绘图|画工|画摊/,'painter'],[/玩具匠|玩具木匠|发条匠|钟表匠|机械师|修表匠|机关师|木偶匠/,'maker'],
  [/小丑|丑角|弄臣|滑稽艺人/,'jester'],[/船长|船老大|舵手|领航长/,'captain'],[/琴师|乐手|乐师|乐工|提琴|琴手|琴娘|琴童/,'fiddler'],
  [/邮|驿使|信差|信使|送信/,'post'],[/林人|护林|猎户|守林|巡林|牧羊|猎人|巡山/,'forest'],
  [/矿|井下|支柱工|看轨|采石|绞盘|凿石|掘进|采煤/,'mine'],[/面包|果酱|厨|烤|酒馆|客栈|掌柜|糕|厨娘/,'cook'],
  [/灯|焰火|火匠/,'lamp'],[/磨坊|面粉|磨工|麦农|粮仓|农人/,'flour'],
  [/渔|船|水手|海员|摆渡|舟|渡夫|钓|水兵/,'river'],[/药|医|养蜂/,'herb'],
  [/哨兵|守卫|守军|巡守|骑士|巡夜|卫士|守备/,'guard'],[/账|摊|行商|商贩|货郎|老板|盐|买卖|商人/,'stall'],
  [/铁匠|营造|工匠|修理|木工|木匠|石匠|修桥/,'builder'],[/裁缝|纺|织|布商/,'cloth'],
  [/诗|乐|讲述|学者|先生|老师|祭司|歌|书|馆员/,'story']
];
const defaults:Record<string,Job>={elder:'story',merchant:'stall',ferryman:'river',headcloth:'cloth',braid:'herb','red-satchel':'post'};
const hairColors=[
  [ink,'#503332','#906043'],[ink,'#633634','#b67257'],['#1e2131','#333548','#536172'],
  [ink,'#775140','#d59074'],['#414758','#8995a0','#cccfbf']
] as const;
const skins=[
  ['#914b39','#d59074','#f4bd93','#ffdeba'],['#7c4036','#b67257','#e9a881','#ffcfa5'],
  ['#633634','#914b39','#c78054','#e9a881']
];
export function localStyle(place:Pick<Place,'name'|'persona'|'kind'|'occupation'>,skin:string) {
  const bio=place.name+' '+(place.persona?.occupation ?? place.occupation ?? '');
  let seed=0;
  for(const c of place.name)seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
  const job=trades.find(([pattern])=>pattern.test(bio))?.[1] ?? defaults[skin] ?? 'wayfarer';
  const age=/婆婆|大爷|老[者汉太爷人头]|伯伯|爷爷|老翁|老船长|退休|[伯叟]$/u.test(place.name) ||
    skin==='elder' && !/小|少年|少女|学徒|丫头/.test(place.name);
  const beard=age && !/婆|婶|奶|娘|姑|姐|姨/u.test(place.name);
  const hair=age?4:seed%4,tone=(seed>>>7)%5<2?(seed>>>12)%2+1:0;
  const braid=skin==='braid'||/婆|婶|娘|奶|姐|姨|姑|女|阿梅|留灯人/.test(place.name);
  const part=braid?2:(seed>>>6)%2;
  const dye:Dye=job==='mine' ? (/领班|工头|矿长/.test(bio)?'brick':/看轨|学徒|采石/.test(bio)?'reed':'honey') :
    job==='post'&&age?'plum':liveries[job];
  const accent:Dye=(['honey','brick','reed','plum'] as const)[(seed>>>9)%4];
  return {job,age,beard,braid,part,hair:hairColors[hair],skin:skins[tone],cloth:dyes[dye],accent:dyes[accent],
    key:[skin,job,dye,hair,tone,part,Number(beard),accent].join('-')};
}
export type LocalStyle=ReturnType<typeof localStyle>;

// Garments sit on top of the licensed 16×24 resident frame. The world and
// portrait share the same hair, complexion, occupation and trim.
export function dressedResident(source:HTMLCanvasElement,style:LocalStyle,pose=0) {
  const p=new Pixels(20,26);
  p.ctx.drawImage(source,2,2);
  const {job,hair:[edge,hair,shine],skin:[shade,blush,skin,lit],cloth:[dark,mid,light],accent,braid,beard}=style;
  if(braid) {
    p.rect(3,9,5,11,edge);p.rect(4,10,3,8,hair);p.rect(4,15,2,3,shine);
    p.rect(3,16,4,2,accent[2]);
  }
  p.oval(10,11,5,5,edge);p.oval(10,10,5,4,hair);
  p.rect(7,7,6,1,shine);p.rect(6,8,2,1,shine);
  p.rect(7,10,8,4,skin);p.rect(8,14,6,1,blush);p.rect(8,10,6,1,lit);
  p.rect(5,11,2,2,blush);p.rect(7,10,1,2,hair);
  p.rect(10,11,1,pose===1?1:2,night);p.rect(14,11,1,pose===1?1:2,night);
  p.rect(8,13,2,1,blush);p.rect(12,13,1,1,shade);
  if(beard){p.rect(7,13,2,3,shine);p.rect(9,14,5,2,shine);p.rect(10,16,3,1,hair);}
  if(braid){p.rect(6,13,1,2,bright);p.rect(5,9,2,1,accent[2]);}
  p.rect(6,16,8,6,dark);p.rect(7,17,7,4,mid);p.rect(11,17,2,4,light);
  p.rect(5,21,10,2,dark);p.rect(6,21,8,1,light);p.rect(7,20,7,1,brown);p.rect(11,20,2,1,bright);
  p.rect(5,16,3,5,dark);p.rect(5,17,2,3,mid);p.rect(5,19,2,1,light);
  p.rect(5,20,2,2,skin);p.rect(14,17,2,4,mid);
  p.rect(7,15,7,2,accent[1]);p.rect(9,15,5,1,accent[2]);
  if(job==='baker'){
    p.oval(10,7,7,4,dark);p.oval(9,6,5,3,'#23698b');
    p.rect(5,7,11,2,'#4dabb8');p.rect(6,7,7,1,'#9dd6ce');
    p.rect(3,7,4,3,cream);p.rect(5,6,2,1,paper);p.rect(6,16,2,5,cream);
    p.rect(8,17,6,6,'#daba8d');p.rect(9,18,4,4,cream);
  }else if(job==='skater'){
    p.oval(10,6,6,5,ink);p.oval(10,6,5,4,mid);p.rect(5,6,11,2,paper);
    p.rect(8,1,4,2,light);p.rect(9,0,2,2,paper);p.rect(4,7,2,4,bright);
    p.rect(6,15,9,2,cream);p.rect(9,16,2,5,cream);p.rect(9,19,3,1,'#23698b');
  }else if(job==='wick'){
    for(let i=0;i<5;i++){p.rect(2+i%2,10+i*2,4,3,edge);p.rect(3+i%2,10+i*2,2,2,shine);}
    p.rect(2,8,5,2,'#cf5142');p.rect(3,19,3,2,'#cf5142');p.rect(4,19,1,1,bright);
    p.rect(6,8,4,1,cream);p.rect(7,7,1,3,cream);p.rect(7,8,1,1,bright);
    p.rect(9,16,4,2,cream);p.rect(10,17,2,2,bright);
  }else if(job==='painter'){
    p.oval(9,6,7,4,ink);p.oval(9,6,6,3,'#a33740');p.oval(7,5,4,2,'#cf5142');
    p.rect(9,2,2,1,dark);p.rect(6,8,10,2,ink);p.rect(6,8,9,1,mid);
    p.rect(7,5,2,1,'#e9a881');p.rect(9,13,1,1,mid);
    p.rect(8,17,5,4,cream);p.rect(9,18,1,2,'#a33740');p.rect(11,19,2,1,mid);
  }else if(job==='maker'){
    p.rect(5,7,12,2,brown);
    for(const x of [6,12]){
      p.rect(x,5,5,5,ink);p.rect(x+1,6,3,3,amber);p.rect(x+1,6,2,2,'#407787');p.rect(x+1,6,1,1,cream);
    }
    p.rect(8,17,5,5,brown);p.rect(9,17,3,1,bright);
    p.line(7,16,8,19,leather);p.line(13,16,12,19,leather);
  }else if(job==='jester') {
    p.poly([[1,9],[1,5],[5,2],[10,4],[14,1],[18,4],[18,8],[15,5],[15,10],[5,10],[5,5]],ink);
    p.poly([[2,7],[3,4],[5,3],[10,5],[11,9],[6,9],[5,4]],mid);
    p.poly([[9,6],[14,2],[17,5],[14,4],[14,9],[10,9]],'#407787');
    p.rect(5,8,10,1,bright);p.rect(7,5,1,2,light);
    for(const [x,y] of [[2,8],[17,7]]){
      p.oval(x,y,2,2,ink);p.oval(x,y,1,1,bright);p.rect(x,y-1,1,1,paper);
    }
    p.rect(12,12,2,2,'#cf5142');p.rect(12,12,1,1,'#e9a881');
    for(let x=6;x<15;x+=2)p.rect(x,15+(x%4===0?0:-1),2,2,cream);
    p.rect(7,17,3,4,'#407787');p.rect(11,17,1,2,bright);p.rect(8,19,1,1,bright);
  } else if(job==='beekeeper') {
    p.oval(10,7,9,4,ink);p.oval(10,7,8,3,cream);p.oval(10,6,6,5,ink);p.oval(10,6,5,4,light);
    p.rect(4,7,13,2,dark);p.rect(3,8,15,1,bright);p.rect(7,4,6,1,cream);
    for(const x of [4,16]){
      p.rect(x,9,2,8,dark);p.rect(x,10,1,6,cream);p.rect(x,12,2,1,mid);
    }
    p.rect(7,16,8,2,cream);p.rect(10,18,3,2,dark);p.rect(11,18,1,1,bright);
  } else if(job==='ringer') {
    p.oval(9,7,7,4,night);p.oval(9,6,6,3,dark);p.rect(5,5,7,2,mid);
    p.rect(4,7,12,3,ink);p.rect(4,8,11,1,light);p.rect(10,7,3,2,bright);
    p.rect(6,16,9,2,'#a33740');p.rect(7,17,3,5,'#a33740');p.rect(6,17,4,1,paper);
  } else if(job==='scribe') {
    p.oval(9,7,7,4,ink);p.oval(9,6,6,3,mid);p.rect(4,8,12,2,dark);
    p.line(5,8,3,2,bright);p.line(5,6,5,1,cream);p.line(4,6,3,3,paper);p.rect(4,7,2,2,bright);
    p.rect(8,17,6,2,paper);p.rect(9,19,3,2,mid);
  } else if(job==='gardener'){
    p.oval(10,8,9,3,ink);p.oval(10,7,8,3,amber);p.oval(10,5,6,4,ink);p.oval(10,5,5,3,'#e7ad61');
    p.rect(5,6,11,2,dark);p.rect(3,8,14,1,'#ffda76');
    p.rect(13,5,4,3,'#cf5142');p.rect(14,4,2,5,cream);p.rect(14,6,2,1,amber);
    p.rect(8,16,6,6,cream);p.rect(9,18,4,2,'#b67257');
  } else if(job==='kitewright') {
    p.rect(5,7,10,2,'#23698b');p.rect(7,7,7,1,'#9dd6ce');
    p.line(7,10,3,2,leather);p.rect(2,1,2,3,bright);
    p.rect(4,7,3,4,'#cf5142');p.rect(5,8,2,2,paper);
    p.line(5,9,1,12,'#23698b');p.rect(1,12,3,1,'#9dd6ce');
    p.rect(9,17,5,4,cream);p.rect(11,17,1,4,'#407787');p.rect(9,18,5,1,'#407787');
  } else if(job==='pilot'){
    p.oval(10,7,6,5,ink);p.oval(10,7,5,4,'#f6b44f');
    p.rect(5,6,10,2,'#914b39');p.rect(7,4,4,1,cream);p.rect(6,5,2,1,bright);
    p.rect(2,8,16,2,ink);p.rect(3,8,14,1,bright);p.rect(3,9,3,2,amber);
    p.rect(10,6,3,2,cream);p.rect(11,6,1,1,'#23698b');
    p.rect(6,15,9,2,'#f6b44f');p.rect(8,15,6,1,bright);p.rect(7,17,2,3,amber);
  } else if(job==='captain') {
    p.poly([[1,5],[6,6],[9,2],[14,2],[16,6],[19,4],[17,10],[4,10]],ink);
    p.poly([[3,6],[7,7],[10,3],[13,3],[15,7],[18,6],[16,9],[5,9]],mid);
    p.line(3,6,7,8,bright);p.line(14,8,17,6,bright);
    p.rect(11,4,1,4,cream);p.rect(10,6,3,1,bright);p.rect(4,9,13,1,dark);
    p.rect(5,16,3,1,bright);p.rect(14,16,2,1,bright);
    for(const x of [9,13])for(const v of [17,19])p.rect(x,v,1,1,bright);
    if(beard) {p.rect(9,14,6,2,silver);p.rect(10,15,4,2,shine);p.rect(12,14,2,1,hair);}
  } else if(job==='fiddler') {
    p.oval(9,7,7,3,dark);p.oval(9,6,6,2,mid);p.rect(5,8,11,1,bright);
    p.line(7,8,3,2,cream);p.rect(2,1,3,3,'#77b8b3');p.rect(4,3,2,2,cream);
    p.rect(6,7,2,2,bright);
  } else if(job==='mine'||job==='builder') {
    p.rect(4,8,13,2,ink);p.rect(6,5,9,4,'#775140');p.rect(7,5,7,2,amber);
    p.rect(5,8,11,1,'#f6b44f');p.rect(11,5,4,4,ink);p.rect(12,5,2,3,bright);p.rect(12,6,2,1,paper);
    p.rect(10,17,3,2,leather);p.rect(11,17,1,1,cream);
  } else if(job==='forest'||job==='flour'||job==='river') {
    const straw=job!=='forest';
    p.poly([[2,10],[6,6],[9,3],[13,5],[16,8],[19,10]],ink);
    p.poly([[5,9],[8,5],[11,4],[16,9]],straw?'#daba8d':mid);
    p.rect(6,7,9,1,leather);p.rect(3,9,15,1,straw?bright:light);
    if(!straw){p.line(7,8,4,3,'#9bd65d');p.rect(3,3,2,2,cream);}
    p.line(3,14,3,24,brown);p.rect(3,15,1,4,amber);
  } else if(job==='post'||job==='guard') {
    p.rect(5,6,11,4,ink);p.rect(6,6,9,2,mid);p.rect(8,5,6,1,light);
    p.rect(7,8,9,1,job==='guard'?silver:'#cf5142');p.rect(12,7,2,2,bright);p.rect(11,9,6,1,dark);
    p.line(7,16,12,21,bright);p.rect(11,19,5,4,brown);p.rect(12,20,3,1,cream);p.rect(13,21,1,1,'#cf5142');
  } else if(job==='cook'||job==='cloth'||job==='herb') {
    p.rect(5,7,9,2,job==='cook'?paper:accent[2]);p.rect(7,6,6,1,cream);
    p.rect(4,8,2,2,light);p.rect(6,8,1,1,bright);
    p.rect(9,17,4,5,'#daba8d');p.rect(9,18,3,3,cream);
    if(job==='herb'){p.rect(13,17,4,2,'#3c9546');p.rect(14,16,2,2,'#d7adac');}
  } else if(job==='stall'||job==='lamp'||job==='story') {
    p.rect(6,8,9,1,accent[2]);p.rect(4,8,3,3,accent[1]);
    p.rect(5,8,1,1,paper);p.rect(5,10,1,2,bright);
    p.rect(7,17,2,3,amber);p.rect(8,18,1,1,bright);
  }
  const y=pose===2?15:19;
  if(pose===2){p.rect(15,15,2,3,dark);p.rect(15,13,2,3,skin);}
  else p.rect(14,19,2,2,skin);
  if(job==='baker'){
    p.oval(15,y,4,3,brown);p.oval(15,y-1,4,2,amber);p.rect(12,y-2,6,1,bright);
    for(const x of [12,15])p.line(x,y-2,x+1,y,paper);
  }else if(job==='skater'){
    p.rect(14,y-1,5,5,ink);p.rect(15,y-2,3,4,mid);p.rect(16,y-1,3,2,cream);
    p.rect(13,y+3,7,1,silver);
  }else if(job==='wick'){
    p.rect(16,y-4,1,4,brown);p.rect(14,y-2,6,7,ink);p.rect(15,y-1,4,5,'#f39030');
    p.rect(15,y,3,3,bright);p.rect(16,y,2,2,paper);p.rect(14,y-3,5,1,amber);
  }else if(job==='beekeeper'){
    p.rect(14,y,5,6,ink);p.rect(15,y+1,3,4,bright);p.rect(15,y,3,1,amber);
    p.rect(15,y+2,1,2,paper);p.rect(14,y+3,2,1,skin);
  }else if(job==='ringer'){
    p.rect(17,y-3,1,6,bright);p.oval(17,y+1,2,2,brown);p.oval(17,y,1,1,amber);
    p.rect(14,y+2,6,1,ink);p.rect(15,y+1,4,1,bright);p.rect(15,y,1,1,paper);
  }else if(job==='scribe'){
    p.rect(13,y,6,6,brown);p.rect(14,y,4,5,cream);
    for(const j of [1,3])p.rect(15,y+j,2,1,amber);
  }else if(job==='gardener'){
    p.line(17,y+3,15,y-4,dark);p.rect(13,y-2,3,2,bright);p.rect(16,y-3,3,2,mid);
    p.rect(13,y-5,5,2,cream);p.rect(14,y-6,3,4,cream);p.rect(15,y-5,2,2,amber);p.rect(15,y+1,2,2,skin);
  }else if(job==='kitewright'){
    p.rect(14,y-2,6,6,brown);p.rect(14,y-2,5,1,bright);p.rect(14,y-1,5,3,'#23698b');
    p.rect(15,y-1,2,3,'#9dd6ce');p.line(18,y+1,19,y-6,'#9dd6ce');p.rect(14,y+3,5,1,amber);
  }else if(job==='pilot'){
    p.rect(16,y-2,1,4,ink);p.rect(14,y,5,6,brown);p.rect(15,y+1,3,4,bright);
    p.rect(16,y+1,1,3,paper);p.rect(14,y,5,1,amber);
  }else if(job==='painter'){
    p.oval(6,20,4,3,ink);p.oval(6,20,3,2,cream);p.rect(5,19,1,1,'#a33740');p.rect(4,20,1,1,mid);
    p.rect(6,21,2,1,bright);p.rect(8,20,1,1,brown);
    p.line(14,y+2,17,y-4,brown);p.rect(16,y-4,2,2,cream);p.rect(17,y-6,2,3,'#a33740');p.rect(14,y,2,2,skin);
  }else if(job==='maker'){
    p.oval(15,y,3,3,ink);p.oval(15,y,2,2,amber);
    for(const [dx,dy] of [[3,0],[-3,0],[0,3],[0,-3]])p.rect(15+dx,y+dy,1,1,bright);
    p.oval(15,y,1,1,brown);p.rect(14,y-1,1,1,bright);
  }else if(job==='fiddler'){
    p.oval(9,20,4,4,ink);p.oval(9,20,3,3,amber);p.oval(10,19,1,1,brown);
    p.line(10,20,17,13,brown);p.line(10,19,17,12,cream);
    p.rect(16,12,3,2,leather);p.rect(17,12,1,1,bright);
    p.rect(7,pose===2?18:20,2,2,lit);p.rect(13,16,2,2,skin);
  } else if(job==='lamp') {
    p.rect(15,y-2,4,7,ink);p.rect(16,y-1,2,4,'#e67547');p.rect(16,y,2,2,bright);
  } else if(job==='story') {
    p.rect(13,y,5,4,brown);p.rect(14,y,3,2,cream);
  }
  if(job==='radio'||job==='orbiter'){
    const suit=job==='radio'?'#ea427a':'#fb8747',led='#91deff';
    p.rect(5,6,11,2,ink);p.rect(6,6,9,1,suit);p.rect(4,8,3,6,night);
    p.rect(4,9,2,4,led);p.rect(6,13,3,1,ink);p.rect(8,14,2,1,suit);
    p.rect(8,9,9,3,ink);p.rect(9,10,7,1,led);p.rect(13,10,2,1,paper);
    p.rect(4,16,3,5,suit);p.rect(7,15,9,2,suit);p.rect(10,18,5,1,led);
    p.rect(14,18,3,5,ink);p.rect(15,19,1,2,suit);
    if(job==='orbiter'){
      p.rect(4,5,12,3,paper);p.rect(7,4,7,2,silver);
      p.rect(3,7,2,9,silver);p.rect(4,15,13,2,cream);
    }
  }
  return inkCanvas(p.canvas);
}

export function localPortrait(style:LocalStyle) {
  const p=new Pixels(48,48);
  const {job,hair:[edge,hair,shine],skin:[shade,blush,skin,lit],cloth:[dark,mid,light],part,accent,braid,beard,age}=style;
  const row=(x:number,y:number,w:number,c:string)=>p.rect(x,y,w,1,c);
  // Far shoulder, back hair and a three-quarter face.
  p.oval(23,19,14,15,ink);p.oval(23,18,13,14,hair);
  if(braid) {
    p.oval(11,17,7,9,edge);p.oval(10,16,6,7,hair);p.oval(9,14,4,4,shine);
    p.rect(7,20,6,4,accent[1]);p.rect(8,20,4,2,accent[2]);
    for(let i=0;i<5;i++) {
      const x=i%2===0?10:12;
      p.oval(x,24+i*4,4,4,edge);p.oval(x,23+i*4,3,3,hair);row(x-2,22+i*4,3,shine);
    }
  }
  p.poly([[17,24],[31,23],[31,34],[42,38],[46,48],[2,48],[5,38],[16,33]],ink);
  p.rect(18,26,12,11,shade);p.rect(19,31,9,5,blush);
  p.poly([[14,12],[31,9],[36,16],[36,24],[33,30],[29,34],[24,34],[16,30],[13,23]],edge);
  p.poly([[15,13],[31,10],[35,16],[35,24],[32,30],[29,33],[24,33],[17,29],[14,23]],blush);
  p.poly([[18,15],[32,13],[35,16],[35,24],[31,30],[28,32],[25,32],[19,28]],skin);
  p.oval(26,18,6,4,lit);p.oval(24,24,5,2,lit);p.rect(31,23,4,2,lit);
  p.oval(14,23,3,4,edge);p.oval(14,23,2,3,skin);p.rect(14,22,2,3,blush);p.rect(15,23,1,1,shade);
  p.line(17,18,16,23,hair);p.rect(16,16,3,5,hair);
  if(part!==1) {
    p.poly([[11,17],[18,9],[32,9],[35,12],[28,12],[24,16],[26,12],[19,17],[17,18]],hair);
    p.line(15,15,21,11,shine);row(19,11,6,shine);
  } else {
    p.poly([[13,19],[15,9],[30,8],[37,15],[31,13],[25,12],[21,13],[19,17]],hair);
    p.line(23,10,32,12,shine);
  }
  for(const x of [21,31]) {
    const w=x===21?5:4;
    row(x,18,w,shade);row(x+1,17,w-2,hair);
    row(x,21,w,ink);p.rect(x+1,22,w-1,2,cream);p.rect(x+w-3,21,2,3,night);
    p.rect(x+w-3,22,1,1,light);p.rect(x+w-2,21,1,1,paper);
    row(x,24,3,blush);
  }
  p.rect(29,22,1,4,blush);p.rect(30,25,1,2,shade);row(28,26,2,blush);
  p.rect(20,25,4,1,blush);row(32,25,2,blush);
  row(25,28,5,shade);row(26,29,3,blush);row(30,28,1,brown);
  if(age){row(19,22,2,shade);row(23,16,5,blush);p.line(23,27,22,29,blush);row(26,31,3,lit);}
  if(beard){
    p.poly([[16,24],[22,29],[25,29],[28,31],[32,29],[30,35],[25,36],[19,32]],hair);
    p.line(18,27,21,31,shine);p.line(21,30,26,34,shine);row(23,28,4,shine);
    row(27,27,4,shine);row(30,28,2,hair);
  } else if(braid) {p.rect(12,26,2,4,amber);p.rect(12,26,2,2,bright);p.rect(12,29,1,1,cream);}
  p.poly([[4,48],[6,39],[17,34],[25,39],[31,34],[41,39],[45,48]],dark);
  p.poly([[6,48],[7,40],[17,35],[24,40],[31,35],[40,40],[43,48]],mid);
  p.line(8,40,16,36,light);p.line(31,36,39,40,light);
  p.rect(8,41,2,5,light);p.rect(11,43,2,5,dark);p.rect(38,42,1,6,dark);
  p.poly([[14,33],[17,32],[24,36],[30,35],[32,32],[36,37],[25,41],[16,38]],accent[0]);
  p.poly([[15,33],[17,33],[24,36],[31,35],[32,33],[34,36],[25,40],[16,37]],accent[1]);
  p.line(16,33,25,37,accent[2]);p.line(26,37,32,35,accent[2]);
  p.rect(24,39,4,3,leather);p.rect(25,39,2,2,bright);
  for(let i=0;i<2;i++)p.rect(25,43+3*i,2,1,bright);
  switch(job) {
    case 'radio': case 'orbiter': {
      const suit=job==='radio'?'#eb437d':'#f68946',led='#95ddff';
      if(job==='orbiter'){
        p.oval(22,11,16,9,ink);p.oval(22,11,15,8,silver);p.oval(21,10,13,6,paper);
        p.rect(6,13,5,18,silver);row(9,10,13,cream);
      }
      p.rect(13,10,4,14,ink);p.rect(11,11,4,14,suit);p.line(12,11,22,5,ink);
      p.oval(12,23,6,7,ink);p.oval(12,23,5,6,dark);p.oval(12,23,3,4,led);p.oval(12,23,2,3,mid);
      p.line(13,27,19,31,ink);p.rect(18,30,5,2,night);p.rect(19,30,2,1,suit);
      p.rect(17,17,21,7,ink);p.rect(18,18,19,5,'#463974');row(18,18,18,led);row(20,21,15,led);
      p.line(21,22,25,18,paper);p.line(27,22,31,18,led);p.rect(36,19,2,3,suit);
      p.poly([[7,42],[12,32],[21,37],[27,38],[35,33],[39,37],[31,44],[26,46],[22,42]],suit);
      p.line(12,35,22,40,led);p.line(31,40,35,36,led);
      break;
    }
    case 'wick': {
      p.oval(10,16,5,3,'#cf5142');p.oval(10,13,3,4,'#b97a88');
      p.oval(12,15,3,3,paper);p.rect(11,14,3,3,bright);
      p.line(9,17,8,24,cream);p.rect(7,22,3,4,bright);
      p.rect(35,39,11,9,ink);p.rect(36,40,9,7,'#f39030');p.rect(38,41,5,5,bright);
      p.rect(39,42,2,4,paper);p.rect(38,36,5,3,brown);break;
    }
    case 'baker':
      p.poly([[6,16],[12,6],[21,3],[32,5],[37,11],[21,9],[12,15]],'#23698b');
      p.line(10,12,19,7,'#9dd6ce');row(19,7,14,'#4dabb8');row(24,8,10,cream);
      p.rect(7,10,8,4,cream);p.rect(10,8,3,7,paper);p.rect(10,11,3,2,bright);
      p.rect(16,37,3,10,cream);p.rect(34,38,3,10,cream);p.rect(16,43,20,5,cream);
      p.oval(36,46,9,5,brown);p.oval(36,45,8,4,amber);row(30,43,11,bright);
      for(const x of [32,36,40])p.line(x,42,x+2,45,paper);break;
    case 'skater':
      p.poly([[6,16],[11,6],[18,2],[25,1],[33,5],[38,13],[20,11]],dark);
      p.poly([[8,14],[13,7],[22,3],[31,5],[35,10],[19,9]],mid);
      p.oval(15,5,4,4,cream);p.oval(14,4,2,2,paper);
      p.line(8,13,21,9,paper);p.line(9,14,22,10,cream);p.rect(22,9,15,2,paper);
      p.rect(11,14,2,5,bright);p.rect(12,32,22,5,cream);p.rect(15,35,7,13,paper);p.rect(15,43,7,2,'#23698b');break;
    case 'beekeeper': {
      p.oval(23,13,22,6,ink);p.oval(23,13,21,5,cream);p.oval(23,10,15,10,ink);p.oval(23,10,14,9,light);
      p.oval(22,10,12,7,'#e89963');p.oval(20,7,9,4,bright);
      row(8,10,31,dark);row(8,11,31,dark);row(5,14,37,amber);row(7,13,34,bright);
      for(const x of [8,35]){
        p.rect(x,16,4,18,mid);p.rect(x,15,2,18,cream);
        for(let j=18;j<33;j+=4)p.rect(x,j,4,1,amber);
        p.rect(x+3,17,1,14,bright);
      }
      p.poly([[10,33],[23,39],[37,33],[36,37],[23,43],[11,38]],cream);
      p.oval(31,11,4,3,ink);p.oval(31,11,3,2,bright);p.rect(30,10,2,4,brown);
      for(const x of [28,32])p.oval(x,8,2,2,paper);
      break;
    }
    case 'ringer':
      p.poly([[7,15],[11,5],[19,1],[30,2],[36,9],[38,16]],night);
      p.poly([[10,12],[13,6],[19,3],[29,4],[36,13]],mid);
      p.line(13,7,19,4,light);row(7,13,32,dark);row(7,12,31,light);row(8,14,29,ink);
      p.oval(26,11,4,4,night);p.oval(26,11,3,3,amber);p.rect(25,9,3,3,bright);row(24,12,5,cream);
      p.poly([[10,35],[17,34],[25,38],[34,34],[36,38],[24,44],[18,42],[17,48],[11,48],[13,39]],'#a33740');
      p.line(11,36,24,41,amber);p.line(24,41,34,36,bright);
      p.oval(33,43,4,4,night);p.oval(33,42,3,3,amber);row(30,43,7,bright);row(31,41,2,cream);
      break;
    case 'scribe':
      p.oval(21,10,17,8,night);p.oval(21,9,16,6,mid);p.oval(17,7,10,4,light);
      p.oval(21,10,12,4,mid);p.rect(8,12,29,3,dark);row(10,13,25,amber);
      p.poly([[11,12],[4,9],[2,1],[10,4],[13,9]],cream);p.line(11,13,5,4,amber);p.oval(12,12,2,2,bright);
      p.poly([[13,34],[26,39],[21,44],[14,38]],paper);p.poly([[35,34],[26,39],[30,44],[36,37]],cream);
      break;
    case 'painter':
      p.oval(20,10,17,8,ink);p.oval(20,9,16,6,'#a33740');p.oval(16,8,11,5,'#cf5142');
      p.oval(18,10,10,3,'#a33740');p.line(16,5,18,1,ink);row(18,2,3,brown);
      p.line(7,9,12,6,'#e9a881');row(12,5,6,'#e67547');
      p.poly([[9,12],[24,11],[34,13],[36,17],[23,14],[10,17]],dark);
      p.line(12,13,23,12,mid);p.line(23,12,31,14,light);
      p.rect(11,14,4,3,amber);p.rect(12,14,2,2,bright);p.line(8,15,4,20,bright);
      p.rect(20,25,2,2,mid);p.rect(22,26,2,1,light);
      p.poly([[14,37],[23,41],[32,38],[35,48],[12,48]],cream);
      p.rect(17,43,3,5,mid);p.rect(19,44,2,1,light);p.rect(29,41,2,3,'#cf5142');
      p.rect(24,45,4,1,amber);p.rect(25,46,2,2,amber);
      for(let i=0;i<3;i++)p.line(34+i,47,42+i,28,i===2?amber:brown);
      p.line(40,31,43,32,silver);p.line(41,30,44,31,cream);
      p.poly([[40,29],[41,23],[46,18],[46,26],[44,30]],ink);
      p.poly([[41,28],[42,24],[45,21],[45,26],[43,29]],'#cf5142');row(43,24,2,'#e9a881');
      break;
    case 'maker':
      p.rect(9,9,28,6,ink);p.rect(10,10,26,3,leather);row(11,11,25,amber);
      for(const x of [18,31]){
        p.oval(x,11,6,6,ink);p.oval(x,11,5,5,amber);p.oval(x,11,4,4,'#1e3542');
        p.oval(x,11,3,3,'#407787');row(x-2,8,4,bright);p.line(x-3,11,x,8,cream);row(x+1,12,2,'#77b8b3');
      }
      p.rect(17,39,16,9,brown);
      for(const x of [17,31]){p.rect(x,35,3,10,leather);p.rect(x+1,40,1,2,bright);}
      for(let x=0;x<4;x++)p.rect(35+x*2,40-x+(x%2)*2,2,7,x%2?amber:cream);
      p.rect(33,44,12,4,brown);row(34,44,10,amber);
      p.oval(9,41,7,7,ink);p.oval(9,41,6,6,amber);p.oval(9,41,4,4,brown);p.oval(9,41,2,2,bright);
      for(const [x,y] of [[1,40],[15,40],[8,33],[8,46],[3,35],[13,35],[3,45],[13,45]])p.rect(x,y,3,3,amber);
      p.line(3,40,8,35,bright);
      break;
    case 'captain':
      p.poly([[2,5],[13,10],[18,2],[30,1],[36,9],[46,4],[43,14],[37,17],[11,17],[5,14]],ink);
      p.poly([[4,7],[14,11],[19,3],[29,2],[35,11],[44,6],[42,13],[35,15],[12,15],[6,13]],dark);
      p.poly([[14,12],[19,5],[28,3],[32,10],[24,8]],mid);
      p.line(5,8,15,13,bright);p.line(34,13,43,7,bright);row(14,14,21,amber);
      p.rect(25,6,2,6,cream);p.rect(24,6,4,1,bright);row(23,9,6,bright);
      p.line(22,10,25,12,cream);p.line(27,12,30,10,cream);row(12,16,28,dark);
      for(const [x,dx] of [[7,1],[41,-1]]){
        p.line(x,38,x+8*dx,35,bright);p.line(x,39,x+8*dx,36,amber);
        for(let i=0;i<4;i++)p.rect(x+i*dx*2,39-i,1,4,bright);
        for(let i=0;i<2;i++)p.rect(x+12*dx,41+i*4,2,2,bright);
      }
      break;
    case 'jester':
      p.poly([[1,13],[2,6],[9,2],[17,3],[23,7],[30,1],[38,2],[45,7],[46,13],[39,8],[34,6],[37,15],[23,12],[11,19],[11,7],[6,9]],ink);
      p.poly([[3,11],[4,6],[10,3],[17,4],[25,10],[24,13],[12,17],[12,6],[6,8]],mid);
      p.poly([[22,9],[30,2],[37,3],[43,7],[44,11],[39,7],[33,5],[35,14],[24,12]],'#407787');
      p.line(6,6,11,4,light);p.line(12,5,18,6,light);p.line(26,6,32,3,'#77b8b3');
      p.line(13,16,23,12,bright);p.line(23,12,36,14,bright);
      for(const x of [4,44]){
        p.oval(x,13,3,3,ink);p.oval(x,13,2,2,'#f6b44f');row(x-1,12,2,paper);
      }
      p.oval(30,25,3,3,'#a33740');p.oval(30,24,2,2,'#cf5142');row(29,23,2,paper);
      p.rect(20,24,3,2,'#e67547');p.line(19,20,22,17,mid);
      p.poly([[4,48],[9,38],[24,40],[23,48]],'#407787');
      for(let i=0;i<7;i++){
        const y=39-Math.abs(i-3)*2,x=10+i*5;
        p.oval(x,y,4,3,'#daba8d');p.oval(x,y-1,3,2,paper);
      }
      break;
    case 'fiddler':
      p.oval(21,10,18,7,ink);p.oval(21,9,16,6,mid);p.oval(20,6,11,3,light);p.oval(24,8,10,3,mid);
      p.line(10,15,25,11,bright);p.line(25,11,37,14,bright);
      p.poly([[13,15],[5,10],[1,3],[3,1],[10,5],[12,10]],'#407787');
      p.line(4,2,11,8,'#77b8b3');p.line(3,3,13,14,cream);p.oval(12,14,2,2,amber);
      p.rect(11,13,2,2,bright);p.line(7,37,20,47,brown);p.line(8,37,21,47,amber);
      for(let i=0;i<5;i++)p.line(24+i,47,42+i,29,i===1?bright:brown);
      p.oval(43,29,3,3,leather);p.rect(42,27,3,3,amber);p.rect(39,29,2,2,bright);
      break;
    case 'gardener':
      p.oval(22,10,21,7,ink);p.oval(22,9,20,6,'#b67257');
      p.oval(22,6,14,6,ink);p.oval(22,6,13,5,amber);p.rect(13,3,13,2,cream);
      p.rect(9,8,27,3,dark);p.rect(10,8,23,1,mid);p.rect(3,12,38,2,amber);
      p.line(14,36,19,47,cream);p.line(31,36,27,47,cream);p.rect(17,41,13,7,cream);
      for(const [x,y]of [[34,9],[29,10],[37,6],[9,39],[6,32]]){
        p.rect(x-4,y+1,5,3,'#3c9546');p.rect(x-1,y-3,3,7,cream);p.rect(x-3,y-1,7,3,cream);
        p.rect(x-1,y-1,3,3,'#cf5142');p.rect(x,y-1,1,2,amber);
      }
      break;
    case 'pilot':
      p.poly([[2,18],[7,10],[11,4],[17,1],[31,1],[37,5],[38,11],[46,15],[44,17],[30,15],[16,16],[5,21]],ink);
      p.poly([[4,17],[9,10],[12,5],[18,2],[30,2],[35,5],[38,12],[28,12],[16,14],[4,20]],amber);
      p.poly([[9,13],[13,5],[19,2],[30,2],[33,5],[31,10],[18,10]],'#f6b44f');
      p.line(12,10,17,4,bright);row(17,4,9,bright);row(18,4,5,cream);
      p.poly([[8,13],[18,9],[37,9],[38,12],[18,12],[6,17]],brown);
      p.poly([[3,17],[18,12],[38,12],[45,15],[31,14],[18,15],[4,19]],bright);
      p.oval(28,10,4,4,leather);p.oval(28,10,3,3,cream);
      p.line(28,8,28,12,mid);row(26,10,5,mid);p.rect(27,9,2,2,bright);
      p.poly([[8,34],[16,32],[26,37],[34,33],[41,37],[26,41],[20,47],[12,47],[18,39]],amber);
      p.poly([[10,34],[17,33],[25,38],[31,36],[26,40],[21,39]],bright);row(14,34,5,cream);
      p.line(5,46,24,38,brown);p.rect(31,42,2,2,bright);p.rect(40,42,2,2,bright);
      break;
    case 'kitewright':
      p.line(4,2,12,16,brown);p.line(5,2,13,16,amber);p.rect(3,1,4,4,bright);
      p.line(8,13,20,10,'#23698b');p.line(8,14,20,11,'#9dd6ce');
      p.line(20,10,34,11,'#23698b');p.line(20,11,34,12,'#9dd6ce');
      p.line(10,15,4,22,'#23698b');p.line(10,16,3,23,'#77b8b3');
      diamondKite(p,11,13,5,'#23698b','#cf5142');
      p.poly([[10,37],[15,35],[21,41],[31,41],[36,36],[39,37],[35,47],[16,47]],cream);
      p.line(22,41,33,41,'#23698b');p.line(26,43,29,45,'#23698b');
      p.rect(37,35,8,12,leather);p.rect(36,37,10,8,'#23698b');p.rect(38,37,3,8,'#77b8b3');
      row(37,36,8,bright);p.line(42,40,46,26,'#9dd6ce');
      break;
    case 'post': case 'guard':
      p.poly([[8,16],[9,9],[17,4],[32,4],[38,8],[37,12],[42,14],[40,16],[28,14],[17,13]],ink);
      p.poly([[9,14],[10,9],[17,5],[31,5],[37,8],[36,12],[26,11],[17,11]],mid);
      p.line(12,9,18,6,light);row(18,6,11,light);
      p.rect(15,11,21,2,job==='guard'?silver:'#cf5142');row(28,13,10,dark);
      p.rect(27,8,5,5,amber);p.rect(28,8,3,4,bright);row(28,9,2,paper);
      for(let n=0;n<4;n++) p.line(12+n,36,26+n,48,n===1?amber:brown);
      p.rect(31,42,9,5,cream);p.line(31,42,36,45,amber);p.line(36,45,39,42,amber);p.rect(35,44,2,2,'#cf5142');
      break;
    case 'mine': case 'builder':
      p.poly([[7,16],[8,10],[14,5],[20,3],[29,3],[36,8],[38,13],[41,15],[40,17],[26,15],[12,16]],ink);
      p.poly([[9,14],[10,9],[16,5],[26,4],[34,7],[37,13],[27,12]],'#906043');
      p.poly([[11,12],[14,7],[19,5],[28,5],[33,8],[35,11]],amber);
      row(17,6,10,'#f6b44f');p.rect(12,12,24,2,leather);row(10,14,29,bright);
      p.oval(29,10,5,5,dark);p.oval(29,10,4,4,silver);p.oval(29,10,3,3,bright);
      p.rect(27,8,3,3,paper);p.rect(15,37,3,11,brown);p.rect(16,38,1,10,amber);p.rect(15,41,3,2,bright);
      break;
    case 'river': case 'flour': case 'forest': {
      const wild=job==='forest';
      p.poly([[2,17],[9,11],[16,6],[23,3],[32,7],[36,12],[45,15],[44,17],[28,14],[12,16]],ink);
      p.poly([[5,16],[12,10],[22,4],[32,8],[35,12],[43,16],[28,13],[13,15]],wild?mid:'#daba8d');
      p.line(13,10,22,5,wild?light:cream);p.line(14,10,29,10,leather);row(13,11,21,brown);
      p.line(6,15,25,12,wild?'#9bd65d':bright);
      if(wild) {
        p.poly([[13,12],[8,10],[6,4],[6,1],[10,4],[13,9]],'#9bd65d');p.line(7,3,13,11,cream);
      }
      break;
    }
    case 'cook': case 'cloth': case 'herb':
      p.poly([[9,15],[11,8],[19,5],[29,5],[34,10],[23,9],[14,12]],job==='cook'?cream:accent[1]);
      p.line(11,11,20,6,accent[2]);row(19,6,10,paper);
      p.rect(11,10,4,5,'#51ad47');p.rect(9,10,7,3,cream);p.rect(11,8,3,7,cream);p.rect(11,10,3,3,'#f6b44f');
      p.rect(17,39,3,9,'#daba8d');p.rect(32,38,3,10,'#daba8d');p.rect(19,43,14,5,cream);
      break;
    default:
      p.line(11,13,22,9,accent[1]);p.line(10,14,22,10,accent[2]);row(22,10,12,accent[2]);
      p.rect(10,11,5,6,accent[0]);p.rect(10,11,4,4,accent[1]);p.rect(11,12,2,2,bright);
      if(job==='lamp') {p.rect(11,15,2,7,bright);p.rect(10,19,4,2,'#cf5142');}
      if(job==='story') {
        for(const x of [20,30]) {row(x,20,6,'#97785e');row(x,24,6,'#97785e');p.rect(x,21,1,3,'#97785e');p.rect(x+6,21,1,3,'#97785e');}
        row(27,21,3,amber);
      }
  }
  return inkCanvas(p.canvas);
}
