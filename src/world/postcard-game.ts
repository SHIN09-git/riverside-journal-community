import type {CoastStop} from '../contracts/coast';
import {postcard,type Postcard} from '../contracts/postcard';

export const stops=['oven','reef','ice','sail','stage'] as const;
export const studios={
  oven:{at:'baker',after:'baker',action:'借榛婶的饼模，拼一盘小饼',title:'一盘船饼',voice:'饼模',
    intro:'“边角料也够装一盘。每种模子用一次，从金星那格开始，别剩一点儿面皮。”'},
  reef:{at:'bell',after:'ring',action:'帮铃绳上的两家小蟹换岸',title:'螃蟹借道',voice:'蟹钳',
    intro:'铃绳上，两家小蟹要互换位置。只肯往前走一步，或跨过一只迎面来的蟹。'},
  ice:{at:'star',after:'plate',action:'陪豆皮去白星边捡鱼',title:'三条小银鱼',voice:'冰鞋',
    intro:'豆皮想捡齐三条小鱼，再溜回红旗。冰太滑，撞到雪堆或岸边才停得住。'},
  sail:{at:'window',after:'mime',action:'躲到窗后，和豆帽编一出影戏',title:'借月亮',voice:'竹板',
    intro:'豆帽往你手里塞了四根影签。“我的月亮掉海里了，劳驾给它编个去处。”'},
  stage:{at:'curtain',after:'lights',action:'借纸灯写一首自己的散场曲',title:'留给末班船',voice:'纸灯',
    intro:'芦青在纸灯上剪了十二个小孔。“三个小节，任你写。路上攒下的声音会给你伴奏。”'}
} as const;

// The next biscuit always covers the first vacant square in reading order.
// A move encodes the mould and its rotation, not the desired result.
export const moulds=['方糖','长笛','靴子','小浪','风帆'];
const cuts=[[[0,0],[1,0],[0,1],[1,1]],[[0,0],[1,0],[2,0],[3,0]],[[0,0],[0,1],[0,2],[1,2]],
  [[0,0],[1,0],[1,1],[2,1]],[[0,0],[1,0],[1,1],[1,2]]];
export function cutout(move:number){
  let points=cuts[move%5];
  for(let i=5;i<=move;i+=5)points=points.map(([x,y])=>[-y,x]);
  const [u,v]=points.reduce((a,b)=>a[1]*5+a[0]<b[1]*5+b[0]?a:b);
  return points.map(([x,y])=>[x-u,y-v]);
}
export function stencil(tray:number[],move:number){
  const i=tray.indexOf(-1);
  return cutout(move).map(([dx,dy])=>[i%5+dx,Math.floor(i/5)+dy]);
}
export function pressCake(tray:number[],move:number){
  if(move<0||move>=20||tray.includes(move%5)||!tray.includes(-1))return;
  const spots=stencil(tray,move);
  if(spots.some(([x,y])=>x<0||x>=5||y>=4||tray[5*y+x]!==-1))return;
  const next=tray.slice();
  for(const [x,y] of spots)next[5*y+x]=move%5;
  return next;
}
export function crabMove(crabs:number[],move:number){
  const empty=crabs.indexOf(0),colour=move<2?1:-1,step=move%2+1;
  const i=empty-step*colour;
  if(move>3||crabs[i]!==colour || step===2&&crabs[empty-colour]!==-colour)return;
  const next=crabs.slice();
  next[empty]=colour;next[i]=0;
  return next;
}

export const floes=[36,23,38,17,6,29,9],fish=[33,16,3],directions=['向右','向下','向左','向上'];
export function glide(from:number,collected:number,move:number){
  const d=[1,8,-1,-8][move];
  if(!d)return;
  let p=from;
  const path:number[]=[];
  while(p+d>=0 && p+d<40 && Math.abs((p+d)%8-p%8)<=1 && !floes.includes(p+d)){
    p+=d;path.push(p);
    const found=fish.indexOf(p);
    if(found>=0)collected|=1<<found;
  }
  if(path.length)return {p,collected,path};
}

const ending=[
  ['一锅月亮','猫照着菜单把月亮煎得双面金黄。散场时，每人碗里都浮起一轮。'],
  ['给船长的夜灯','小船终于把月亮送上了桅杆。船长说从今晚起，他可以摸黑读报了。'],
  ['海里的第二个天','月亮在海底一住下，鱼群便倒过身来游。豆帽也倒立着谢了幕。'],
  ['捉月亮的猫','月亮在猫尾上轻轻打了个结。猫追了自己一整夜，天亮才肯睡。']
];
export function puppet(m:readonly number[]){
  const [who,how,where,turn]=m;
  const name=['小猫','小鱼','船长'][who],prop=['鱼竿','汤勺','网兜'][how],place=['灶边','船头','水底'][where];
  const id=turn===1?3:where;
  const text=[
    '第一幕 · 月亮扑通掉进了海里。谁先发现它？',
    name+'看见水里有一轮月亮，伸手去取什么？',
    '一捞就捞上来了！'+name+'用'+prop+'托着月亮，往哪儿去？',
    '到了'+place+'，一根毛茸茸的尾巴从幕后探过来……',
    ending[id]?.[1]
  ][m.length];
  const buttons=[['小猫','小鱼','船长'],['递鱼竿','递汤勺','抛网兜'],['往灶边','上船头','到水底'],['照原样演','让尾巴偷走它'],[]][m.length];
  return {text,buttons,id,recap:name+'用'+prop+'捞起月亮，一路带到'+place+'。'};
}
export const bells=['宫','商','角','徵','羽','空拍'];
export function readyVerse(moves:readonly number[]){
  return moves.length===12 && moves.some(m=>m<5);
}
export function board(stop:CoastStop,moves:readonly number[]){
  let tray:number[]=Array(20).fill(-1),crabs=[1,1,1,0,-1,-1,-1],ice={p:0,collected:0,path:[] as number[]},done=false;
  for(const [i,m] of moves.entries()){
    if(done || !Number.isInteger(m) || m<0 || m>19)return;
    if(stop==='oven'){
      const placed=pressCake(tray,m);
      if(!placed)return;
      tray=placed;done=!tray.includes(-1);
    }else if(stop==='reef'){
      const next=crabMove(crabs,m);
      if(!next)return;
      crabs=next;done=crabs.slice(0,3).every(n=>n===-1)&&crabs.slice(4).every(n=>n===1);
    }else if(stop==='ice'){
      const next=glide(ice.p,ice.collected,m);
      if(!next)return;
      ice=next;done=ice.p===39 && ice.collected===7;
    }else if(stop==='sail'){
      if(m>=(i>=3?2:3))return;
      done=i===3;
    }else{
      if(m>5||i>=12)return;
      done=readyVerse(moves.slice(0,i+1));
    }
  }
  return {tray,crabs,ice,done};
}
export type CardBoard=NonNullable<ReturnType<typeof board>>;

// Shortest remaining move is only offered on request. Bread and crabs
// advance monotonically. The ice rink may be revisited, so search by state.
export function hint(stop:CoastStop,state:CardBoard){
  if(state.done)return;
  if(stop==='oven'||stop==='reef'){
    const advance=stop==='oven'?pressCake:crabMove;
    function search(cells:number[]):number|undefined {
      for(let i=0;i<(stop==='oven'?20:4);i++){
        const next=advance(cells,i);
        if(!next)continue;
        const won=stop==='oven'?!next.includes(-1):next.join()==='-1,-1,-1,0,1,1,1';
        if(won||search(next)!==undefined)return i;
      }
    }
    return search(stop==='oven'?state.tray:state.crabs);
  }
  if(stop==='ice'){
    const queue=[{...state.ice,first:-1}],seen=new Set<number>();
    for(const s of queue){
      const key=s.p*8+s.collected;
      if(seen.has(key))continue;
      seen.add(key);
      for(let i=0;i<4;i++){
        const n=glide(s.p,s.collected,i);
        if(!n)continue;
        const first=s.first<0?i:s.first;
        if(n.p===39&&n.collected===7)return first;
        queue.push({...n,first});
      }
    }
  }
}

export function printCard(data:Postcard){
  const parsed=postcard.safeParse(data);
  if(!parsed.success)return;
  const {stop,moves:m,voices}=parsed.data;
  if((stop==='stage')!==!!voices || !board(stop,m)?.done)return;
  const cover=studios[stop].title;
  switch(stop){
    case 'oven':return {title:cover,tone:m[0]%5,body:[
      '从一块'+moulds[m[0]%5]+'饼开始，五种花样挤得严丝合缝。榛婶把烤盘翻过来，啪，面纸上多了一幅饼画。',
      '“一块也没浪费。老柯小时候还拿小刀，把空位齐齐挖走了。”'],again:'榛婶给新来的学徒看你那张满满当当的饼画。'};
    case 'reef':return {title:cover,tone:m[0]===0?1:3,body:[
      (m[0]===0?'金钳':'红钳')+'小蟹先挪了一步。等到两家换过岸，它们才发现原来对方住在自己家的镜子里。',
      '两只大钳子蘸了点珊瑚泥，在纸边并排剪了个花。'],again:'两边的小蟹这回抢着给你让路，铃绳上一下空出六个座来。'};
    case 'ice':return {title:cover,tone:m.length%5,body:[
      '豆皮滑了'+m.length+'趟，在红旗边一条条数鱼。数到第三条时，第一条已经进了肚子。',
      '它想了想，把沾着雪的鳍摁到纸上。纸一干，掌心就浮出三条银鱼。'],again:'雪地里又多了三道鳍印。豆皮还记得你带它滑过的那个弯。'};
    case 'sail':{
      const show=puppet(m);
      return {title:ending[show.id][0],tone:show.id,body:[show.recap+show.text,'豆帽用剩下的黑纸剪了张小小的戏票，塞给自己的新搭档。'],again:'窗框背面刻着《'+ending[show.id][0]+'》。豆帽给你留着下回的影签。'};
    }
    case 'stage':{
      const players=voices!.flatMap((v,i)=>v===null?[]:[studios[stops[i]].voice]);
      const line=[0,4,8].map(i=>m.slice(i,i+4).map(k=>k===5?'○':bells[k]).join(' ')).join('　');
      return {title:cover,tone:m.find(k=>k<5)!,body:[
        players.length?'纸灯亮了十二次。'+players.join('、')+'也来给你的铃声伴奏。':'芦青松开手，整座台子只剩下你的铃声。末班船绕着它多转了一圈。',
        line,'芦青用针尖把这段曲子留在了纸灯上。'],again:'散场后，纸灯上的十二个针眼还会唱你的曲子。'};
    }
  }
}
