import {z} from 'zod';

export const channels=[
  {
    name:'桥墩浅滩', cargo:'船长', mark:'captain',
    story:'“快！船长落水了！” 桥洞里有人在喊。你解开小艇，水上浮着一顶红冠。',
    result:'船长抖掉一身水，响亮地咯了一声。它是一只鸡。它用喙敲敲船帮，指向下游两团黄绒毛。',
    note:'托比的航海日志 ①　船长今天又抢了我的早饭。',
    map:['....#.E','#..#.#.','..*....','....#..','S...o..']
  },
  {
    name:'回水汊', cargo:'雏鸡', mark:'chick',
    story:'两只雏鸡各占一片木板。船长冲它们叫了两声，木板竟然也回了两声。',
    result:'两只雏鸡挤进你的帽子里。桥洞里那人还在喊。“还有我！我不会游泳！” 是旅店送面包的托比。',
    note:'托比的航海日志 ②　我在鸡窝门口写了「严禁登船」。',
    map:['##..#.oE','.*......','........','...#*..#','....^...','S...##.#']
  },
  {
    name:'旧磨坊急弯', cargo:'托比', mark:'toby',
    story:'托比抱着一只漏水的空桶，半个脑袋露在水面上。“那边的水会拐弯！我就是这么下来的！”',
    result:'托比一上岸，先数了三遍鸡。“村口的钟一响，船长就跳下去了。它准是听见了沉在水里的那只小铃。”',
    note:'托比的航海日志 ③　船长不识字。两只小的倒是很听话。',
    map:['...#....E','.....#.#.','.#*..#..#','.#...#.#.','......>.o','.#>v##...','S........']
  },
  {
    name:'沉铃湾', cargo:'铜铃碎片', mark:'bell',
    story:'河底有两处金光。托比递来一张捞网。“以前铃一响，船就靠岸。要是捞得齐，我能修好它。”',
    result:'托比把两半铜铃扣在一起。清脆的一声，远处鸡舍里的鸡全跑到了门边。去岸上找托比，决定把铃挂在哪里。',
    note:'托比的航海日志 ④　我把早饭吃了，留了半块给船长。明天还来。',
    map:['.....#..oE','#..#>.....','...^.#.#..','...*#.....','....#^.v..','.*#...#...','S.#.##.#.#']
  }
].map(channel=>{
  const tiles=channel.map.join('');
  const targets=Array.from(tiles.matchAll(/\*/g),m=>m.index!);
  return {...channel,tiles,width:channel.map[0].length,targets,start:tiles.indexOf('S'),dock:tiles.indexOf('E')};
});
export type Channel=typeof channels[number];

export const strokes=['up','right','down','left'] as const;
export const arrows=['↑','→','↓','←'];
const currents='^>v<';
export type Boat={at:number;aboard:number;bottle:boolean};
export const launched=(c:Channel):Boat=>({at:c.start,aboard:0,bottle:false});
export const moored=(c:Channel,b:Boat)=>b.at===c.dock && b.aboard===(1<<c.targets.length)-1;

// The landing, optional cargo and the animation all use the same wake.
export function glide(c:Channel,boat:Boat,d:number) {
  let {at,aboard,bottle}=boat;
  const wake=[at];
  // Each cell can be crossed in at most four directions before a current loops.
  while(wake.length<=4*c.tiles.length) {
    const next=at+[-c.width,1,c.width,-1][d];
    if(!c.tiles[next] || c.tiles[next]==='#' || Math.abs(next%c.width-at%c.width)>1) break;
    at=next;
    wake.push(at);
    const tile=c.tiles[at];
    if(tile==='*') aboard|=1<<c.targets.indexOf(at);
    if(tile==='o') bottle=true;
    const bend=currents.indexOf(tile);
    if(bend>=0) {
      if(Math.abs(d-bend)===2) break;
      d=bend;
    }
  }
  return {boat:{at,aboard,bottle},wake};
}
export function voyage(c:Channel,log:string) {
  let boat=launched(c);
  for(const digit of log) boat=glide(c,boat,Number(digit)).boat;
  return boat;
}

const event=z.string().min(1);
export const caches=[
  {id:'seed/white/pantry',name:'菜畦边的土包',x:13,y:16,
    clue:'船长盯着粮仓东边的菜畦。跟它去找闪光的土包。',
    find:'你从泥里摸出一只铁饭盒。盖上刻着“木桥巡队，伙食费”。船长把里面唯一一颗豌豆吃了。',
    result:'饭盒底下粘着一枚铜币，背面画着瞭望楼下的旧绳。'},
  {id:'seed/white/whistle',name:'木轮旁的旧哨子',x:18,y:9,
    clue:'饭盒底下画着瞭望楼的旧绳。船长一靠近就会叫。',
    find:'一只木哨埋在旧绳东边。哨身上全是小小的喙印。你轻轻一吹，远处鸡舍里齐齐探出两颗脑袋。',
    result:'哨子上拴着一小包草药，纸上写着“队长的行李，寄放在鸡舍门口”。'},
  {id:'seed/white/cap',name:'鸡舍前的小木盒',x:19,y:16,
    clue:'巡队的行李寄放在村南鸡舍门口。跟船长去翻翻看。',
    find:'盒里叠着一顶巴掌大的蓝帽。底下压着洛安的字条：“它比我早一个冬天来巡桥。论资历，该它当队长。”',
    result:'船长把脑袋伸进帽子，昂首走了两步。木桥巡队，今日复职。'}
] as const;
export const bridgeRunSchema=z.strictObject({
  channel:z.number().int().min(0).max(channels.length-1),
  log:z.string().regex(/^[0-3]*$/),
  landings:z.array(z.strictObject({event,best:z.number().int().positive(),bottle:z.boolean()})).max(channels.length),
  finds:z.array(event).max(caches.length).optional(),
  bell:z.strictObject({to:z.enum(['inn','captain']),event}).optional()
}).refine(r=>r.channel<=r.landings.length && (!r.bell || r.landings.length===channels.length) &&
  (!r.finds?.length || r.landings.length>0));
export type BridgeRun=z.infer<typeof bridgeRunSchema>;
export const newRun=():BridgeRun=>({channel:0,log:'',landings:[]});
const actions=['boat-up','boat-right','boat-down','boat-left','boat-undo','boat-reset',
  'boat-next','boat-first','boat-inn','boat-captain','boat-dig'] as const;
export type BoatAction=typeof actions[number];
export const isBoatAction=(a:string):a is BoatAction=>actions.some(id=>id===a);
