import type {Region,Point} from '../../content/seed/regions';
import type {Light} from '../contracts/landscape';
import {Pixels,random} from './pixels';
import {inkCanvas} from './world-ink';
import {smallLantern} from './clue-art';

const dark='#231927',outline='#423043',beam='#633634',cedar='#914b39',oak='#af6145',rim='#d59074',
  straw='#daba8d',brass='#f6b44f',ivory='#ffedbf',indigo='#284758';
function pole(p:Pixels,x:number,y:number,h:number) {
  p.rect(x,y,4,h,outline);p.rect(x+1,y,2,h-1,cedar);p.rect(x+1,y,1,h-1,'#c78054');
  p.rect(x,y,4,2,straw);p.rect(x+1,y,2,1,'#f0d8a4');
}
function awning(p:Pixels,x:number,y:number,columns:number,w:number,colors:string[],umbrella=false) {
  const width=w*columns;
  p.poly([[x-1,y+12],[x+4,y],[x+width-5,y],[x+width+1,y+12],[x+width-1,y+15],[x+1,y+15]],outline);
  for(let i=0;i<columns;i++) {
    const u=x+i*w,t=x+4+i*(width-8)/columns;
    const a=colors[i%2*2],b=colors[i%2*2+1];
    p.poly([[u,y+11],[t,y+1],[t+(width-8)/columns,y+1],[u+w,y+11]],a);
    p.line(t,y+2,t+(width-8)/columns-1,y+2,b);
    p.rect(u,y+9,w,3,b);p.rect(u,y+11,w,2,a);
    p.rect(u+1,y+13,w-2,1,a);p.rect(u+1,y+13,w-2,1,b);
    if(umbrella) p.rect(u+2,y+14,1,2,brass);
  }
  p.line(x+4,y,x+width-4,y,outline);p.line(x+5,y+1,x+width-5,y+1,straw);
}

export function traderStall(variant:number) {
  const p=new Pixels(56,46),blue=variant%2;
  p.oval(28,42,25,3,outline);p.rect(8,15,40,20,beam);
  p.rect(11,18,34,12,outline);
  for(let i=0;i<6;i++) p.rect(11+6*i,19,2,10,beam);
  for(const x of [6,46]) pole(p,x,5,38);
  p.rect(6,32,44,8,dark);p.rect(7,32,42,7,cedar);
  for(let i=0;i<7;i++) p.rect(8+i*6,33,5,6,oak);
  p.rect(4,30,48,5,outline);p.rect(4,30,48,2,straw);p.rect(5,32,46,1,oak);
  if(blue) {
    for(let i=0;i<4;i++) {
      const x=10+i*7;
      p.rect(x,26-i%2*2,6,4+i%2*2,ivory);
      p.rect(x+1,25-i%2*2,4,4+i%2*2,'#b97a88');
      p.rect(x+2,23-i%2*2,2,3,'#f6b44f');p.rect(x+1,26,1,2,'#ffdeba');
    }
    p.rect(26,33,13,7,'#365769');p.rect(27,39,11,1,'#77b8b3');
    p.line(29,35,32,37,ivory);p.line(32,37,35,35,ivory);
  } else {
    for(let i=0;i<3;i++) for(let j=0;j<3;j++) {
      const x=14+i*10+(j-1)*3,y=28-j%2*3;
      p.oval(x,y,3,3,beam);
      p.oval(x,y-1,2,2,['#cf5142','#819e62','#f39030'][i]);p.rect(x-1,y-2,2,1,ivory);
      p.rect(x+1,y-4,2,1,'#70c34e');
    }
    p.rect(25,33,12,7,'#722438');p.rect(25,39,12,1,brass);p.oval(31,36,2,2,straw);
  }
  awning(p,4,3,8,6,blue?[indigo,'#59909b','#c3b493',ivory]:['#a33740','#e67547','#daba8d',ivory],true);
  p.rect(43,16,1,4,outline);smallLantern(p,43,23,Boolean(blue));
  return inkCanvas(p.canvas);
}

export function canalBoat(variant:number=0) {
  const p=new Pixels(68,44);
  p.oval(33,39,23,3,'#215371');
  for(const x of [11,25,31,36,44,52]) p.rect(x,41+x%3,3,1,'#69bfc2');
  p.poly([[1,24],[13,28],[54,28],[66,23],[61,33],[52,39],[13,39],[5,32]],dark);
  p.poly([[3,26],[13,30],[54,30],[64,25],[60,32],[52,37],[13,37],[6,31]],cedar);
  p.line(6,30,14,34,'#c78054');p.line(14,34,53,34,oak);p.line(53,34,60,30,'#c78054');
  p.line(2,25,14,29,straw);p.rect(14,29,41,1,straw);p.line(54,29,65,24,straw);
  p.rect(9,26,48,2,beam);p.rect(10,26,44,1,rim);
  if(variant===2){
    // A fishing skiff with baskets and its net strung out to dry.
    for(const x of [17,45]) pole(p,x,x===17?2:11,x===17?26:17);
    p.line(9,4,47,13,dark);p.line(9,3,47,12,straw);
    for(let x=20;x<45;x++){
      const top=Math.floor(7+(x-20)*.23);
      for(let y=top;y<=top+6;y++){
        if((x+y)%6&&(x-y)%6) continue;
        p.rect(x,y,1,1,(x-y)%6?'#a0cdbe':'#407787');
      }
    }
    for(const x of [24,34,51]) {
      p.rect(x-5,20,10,8,outline);p.rect(x-4,21,8,6,cedar);p.rect(x-4,22,8,1,straw);
      p.rect(x-4,25,8,1,rim);p.rect(x-3,20,5,1,'#cccfbf');p.rect(x,19,3,1,'#9dd6ce');
    }
    p.rect(13,2,10,2,brass);p.rect(13,4,2,4,oak);
    smallLantern(p,11,12);smallLantern(p,50,13,true);
    p.line(52,18,64,35,outline);p.line(52,17,64,34,rim);
    p.rect(59,30,4,4,rim);p.rect(62,33,4,3,cedar);
    return inkCanvas(p.canvas);
  }
  p.rect(18,12,29,15,outline);
  for(const x of [20,30,40]) {
    p.rect(x,17,6,9,'#f39030');p.rect(x+1,17,4,7,'#ffda76');
    p.rect(x+3,17,1,9,cedar);p.rect(x,22,6,1,cedar);
  }
  p.poly([[12,15],[15,11],[17,7],[22,4],[40,4],[46,8],[49,13],[53,14],[51,17],[14,17]],dark);
  for(let i=0;i<3;i++) {
    const y=6+i*3,u=20-2*i,w=23+4*i;
    p.rect(u,y,w,4,variant%2?'#722438':indigo);p.rect(u,y,w,1,variant%2?'#cf5142':'#407787');
    for(let j=0;j<w;j+=5) p.rect(u+j,y+1,3,1,variant%2?'#98536a':'#59909b');
  }
  p.rect(14,15,37,1,straw);
  p.rect(11,8,2,19,beam);p.rect(7,8,10,1,rim);smallLantern(p,8,15);
  p.line(52,11,60,35,outline);p.line(51,11,59,35,rim);
  p.rect(36,39,11,1,'#d59074');p.rect(12,39,9,1,'#f6b44f');
  return inkCanvas(p.canvas);
}

export function riverLight(cool:boolean) {
  const p=new Pixels(18,22),rim=cool?'#a0cdbe':'#f6b44f',petal=cool?'#59909b':'#cf5142';
  p.oval(9,13,8,2,'#215371');p.rect(1,13,5,1,'#59909b');p.rect(12,13,4,1,'#59909b');
  for(const x of [5,12]){
    p.rect(x-2,8,5,3,outline);p.rect(x-1,9,3,3,petal);p.rect(x-1,9,2,1,rim);
  }
  p.rect(5,5,8,7,outline);p.rect(6,5,6,6,petal);p.rect(7,4,4,7,rim);
  p.rect(8,5,2,4,'#fff5da');p.rect(5,11,8,2,oak);p.rect(6,11,6,1,straw);
  p.rect(7,14,5,1,rim);p.rect(6,16,3,1,petal);p.rect(9,18,3,1,rim);p.rect(7,21,2,1,petal);
  return inkCanvas(p.canvas);
}

export function votiveSeats(r:Region) {
  const grid=r.grid;
  if(!grid) return [];
  const keys:Point[]=[],rng=random(r.seed);
  for(let i=0;i<100;i++){
    const x=1+Math.floor(rng()*(grid.width-2)),y=1+Math.floor(rng()*(grid.height-2));
    if(grid.terrain[y]?.slice(x-1,x+2)!=='www'||grid.terrain[y-1]?.[x]!=='w'||grid.terrain[y+1]?.[x]!=='w')continue;
    if(r.props.some(q=>q.kind==='boat' && Math.abs(x-q.x)<4 && y>=q.y-3 && y<=q.y+1) ||
      r.places.some(q=>Math.abs(x-q.x)<2 && Math.abs(y-q.y)<2) ||
      keys.some(q=>Math.abs(q.x-x)+Math.abs(q.y-y)<4))continue;
    keys.push({x,y});
    if(keys.length===7) break;
  }
  return keys;
}

export function wheel(frame:number) {
  const p=new Pixels(56,53);
  p.oval(29,48,22,3,'#215371');
  for(const x of [6,43]) pole(p,x,18,27);
  p.rect(4,22,47,6,outline);p.rect(5,23,45,2,oak);
  const c=28,y=24;
  const point=(n:number,r:number)=>{
    const a=2*Math.PI*(n+frame/10)/10;
    return [Math.round(c+r*Math.cos(a)),Math.round(y+r*Math.sin(a))];
  };
  for(let i=0;i<10;i++) {
    const [x,v]=point(i,19),[a,b]=point(i+1,19);
    for(let j=-2;j<=2;j++) {
      p.line(c+j,y,x+j,v,outline);p.line(c,y+j,x,v+j,outline);
      p.line(x+j,v,a+j,b,outline);p.line(x,v+j,a,b+j,outline);
    }
  }
  for(let i=0;i<10;i++) {
    const [x,v]=point(i,19),[a,b]=point(i+1,19);
    p.line(c,y,x,v,cedar);p.line(c-1,y-1,x-1,v-1,rim);
    p.line(x,v,a,b,oak);p.line(x,v-1,a,b-1,straw);
    const [u,t]=point(i,21);
    p.rect(u-4,t-2,9,5,outline);p.rect(u-3,t-1,7,3,cedar);p.rect(u-3,t-1,7,1,rim);
    p.rect(u-2,t,1,1,outline);p.rect(u+2,t,1,1,outline);
  }
  p.oval(c,y,7,7,outline);p.oval(c,y-1,6,6,cedar);p.oval(c,y-1,4,4,oak);
  p.oval(c,y,3,3,outline);p.oval(c,y,2,2,'#aeb7b6');p.rect(c-1,y-1,2,1,ivory);
  for(let i=0;i<9;i++) {
    const u=9+(i*11+frame*2)%34,v=48-(i*5+frame)%6;
    p.rect(u,v,i%4+2,1,i%2?'#c2e4d1':'#4dabb8');
    if(i%2) p.rect(u+1,v-(frame+i)%4,1,1,'#9dd6ce');
  }
  return inkCanvas(p.canvas);
}

export function millSeat(r:Region):Point|undefined {
  const grid=r.grid;
  if(!grid) return;
  const clue=r.places?.find(p=>p.name?.includes('水轮')) ?? r.props.find(p=>p.kind==='lodge'||p.kind==='cottage');
  let chosen:Point|undefined,score=-Infinity;
  for(let y=1;y<grid.height;y++) for(let x=1;x<grid.width-1;x++) {
    if(grid.terrain[y][x]!=='w') continue;
    const free=[-1,1].filter(n=>grid.terrain[y][x+n]==='w').length;
    if(free<2) continue;
    // A 56 × 53 wheel should clear both the bridge and the quest panel.
    // Sliding downstream is preferable to obscuring the clue at the bank.
    const side=Math.max(0,grid.width*.31-Math.min(x+.5,grid.width-x-.5));
    const rating=-(clue?Math.abs(clue.x-x)+Math.abs(clue.y-y):Math.abs(x-grid.width/2))+
      (grid.terrain[y-1][x]!=='w'?3:0)-side*4-
      (r.places?.filter(p=>Math.abs(p.x-x)<2 && y>=p.y && y-p.y<3).length ?? 0)*8;
    if(rating>score) {score=rating;chosen={x,y};}
  }
  return chosen;
}

export function crystals(variant:number) {
  const p=new Pixels(38,42),rng=random(variant+271);
  const tones=variant%3===2?['#333548','#584b71','#977d9e','#d7adac','#796a8c']:['#1e3542','#407787','#77b8b3','#c2e4d1','#59909b'];
  p.oval(18,39,17,3,'#1e2131');
  for(let i=0;i<5;i++){
    const x=[12,26,17,7,29][i],y=Math.floor(rng()*7)+[8,11,3,19,21][i]+(variant%3===2?7:0);
    const lean=(i-2)*2;
    p.poly([[x-6,38],[x+lean-5,y+7],[x+lean,y],[x+lean+5,y+6],[x+6,38]],tones[0]);
    p.poly([[x-5,37],[x+lean-4,y+7],[x+lean,y+2],[x+lean+3,y+8],[x+5,37]],tones[1]);
    p.poly([[x-4,33],[x+lean-3,y+7],[x+lean,y+3],[x+lean+1,y+9],[x,37]],tones[2]);
    p.line(x+lean,y+3,x+lean-3,y+8,tones[3]);p.line(x+lean-3,y+8,x-3,31,tones[4]);
    p.rect(x+lean-1,y+6,2,3,ivory);
  }
  return inkCanvas(p.canvas);
}

export function festoon(width:number,light:Light,seed:number) {
  const p=new Pixels(width,29),count=Math.max(2,Math.floor(width/19));
  const curve=(x:number)=>Math.round(2+Math.sin(Math.PI*x/width)*8);
  let last=2;
  for(let x=0;x<width;x++) {
    p.line(x-1,last,x,curve(x),outline);last=curve(x);
  }
  for(let i=0;i<count;i++) {
    const x=Math.round((i+.5)*width/count),y=curve(x);
    if(light==='moon'||light==='amber') {
      p.rect(x,y,1,6,outline);smallLantern(p,x,y+8,(i+seed)%4===1);
    } else {
      p.poly([[x-4,y],[x+4,y],[x,y+8]],['#a33740','#f6b44f','#407787'][i%3]);
      p.line(x-3,y+1,x+3,y+1,straw);
    }
  }
  return inkCanvas(p.canvas);
}
