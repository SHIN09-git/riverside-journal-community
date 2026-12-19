import type {SignalSpec} from '../contracts/signal';
import type {FieldState} from '../world/field';
import {sides,type Code} from '../world/signal';
import {Pixels} from './pixels';

type Plot=(x:number,y:number,w:number,h:number,c:number,alpha?:number)=>void;
const ink=0x21182e,shade=0x51334c,shine=0xffedba,peach=0xffad6d,brass=0xd9864a,
  red=0xc84c4e,cream=0xffda91,sky=0x8cb6ef,plum=0x634369;
const themes={
  harbour:{night:0x272441,air:0x634267,dusk:0xe58568,ground:0x3b476d,pulse:0xffb749,rail:0x8cb6ef},
  neon:{night:0x181738,air:0x4c2764,dusk:0xcb396e,ground:0x252141,pulse:0xff6093,rail:0x81dffc},
  aerie:{night:0x574776,air:0xbe7581,dusk:0xffb57e,ground:0xe99676,pulse:0xffca68,rail:0xfff0c6},
  orbit:{night:0x151729,air:0x212143,dusk:0x384576,ground:0x1d1c37,pulse:0xff804b,rail:0x9fc9ff}
};

// Keep the sag in world pixels. Both silhouette and caption work without colour.
export function ropePoints(x:number,y:number,endX:number,endY:number,loose:boolean){
  const n=Math.max(1,Math.abs(endX-x));
  return Array.from({length:n+1},(_,i)=>{
    const t=i/n;
    return {x:x+Math.sign(endX-x)*i,y:Math.round(y+(endY-y)*t+(loose?4*t*(1-t)*14:0))};
  });
}

export function paintSignals(rect:Plot,r:SignalSpec,q:FieldState,frame:number){
  const s=q.signal!,{stage}=r,T=themes[stage],sea=stage==='harbour',cloud=stage==='aerie',
    neon=stage==='neon',space=stage==='orbit',t=frame%4,bob=[0,-1,0,1][t];
  const box=(x:number,y:number,w:number,h:number,c:number)=>{
    rect(x,y,w,h,ink);rect(x+1,y+1,w-2,h-2,c);
  };
  const disc=(x:number,y:number,d:number,c:number)=>{
    for(let i=-d;i<=d;i++){
      const a=Math.round(Math.sqrt(d*d-i*i));
      rect(x-a,y+i,2*a+1,1,c);
    }
  };
  const lamp=(x:number,y:number,c:number)=>{
    rect(x-4,y-3,10,8,c,.2);rect(x-2,y-2,6,6,c,.48);
    rect(x-1,y-1,4,4,c);rect(x,y,2,2,shine);
  };
  const panel=(x:number,y:number,code:Code|null)=>{
    const color=code?cream:0xb3a6bc;
    rect(x-17,y-4,35,9,ink);rect(x-15,y-5,31,11,ink);
    rect(x-14,y-5,29,1,color);rect(x-14,y+4,29,1,brass);
    for(let i=0;i<3;i++){
      const a=x-9+i*9;
      if(!code){box(a-2,y-2,5,5,plum);rect(a-1,y-1,3,3,ink);}
      else if(code[i]==='s'){rect(a-1,y-2,3,5,shine);rect(a-2,y-1,5,3,shine);}
      else rect(a-3,y-1,7,3,cream);
    }
  };

  // Distant silhouettes and a moving line of light above the local stations.
  rect(0,0,416,65,T.night);
  for(let j=1;j<5;j++)rect(0,j*6,416,6,T.air,j*.22);
  rect(0,30,416,15,T.dusk);rect(0,45,416,21,T.ground);
  for(let i=0;i<62;i++)rect((i*79+11)%415,(i*47+7)%29,1,1,i%7===t?shine:sky,.8);
  if(space){
    disc(211,29,24,T.air);disc(209,29,23,0x4e629b);
    for(let j=0;j<8;j++)rect(194+j%3*4,17+j*3,25-j%4*4,2,j%2?0x5d81af:0x4763a0);
    for(let i=-38;i<38;i++){
      const y=30-Math.round(i*.32);
      if(i>17||i< -17||y>23)rect(210+i,y,1,3,i%4?peach:cream);
    }
    rect(0,53,416,2,ink);rect(0,55,416,2,0x4e6096);
  }else{
    disc(211,22,13,T.air);disc(211,22,11,cream);disc(211,22,9,shine);
    if(neon)for(let y=21;y<32;y+=3)rect(200,y,23,1,T.dusk);
    if(!cloud)for(let i=0;i<39;i++){
      const x=i*11,h=(neon?13:4)+(i*43%17);
      const y=45-h;
      rect(x,y,11,h,neon?0x2b204c:shade);rect(x,y,11,1,neon?plum:brass);
      for(let j=0;j<h-2;j+=4)for(let k=0;k<2;k++){
        const lit=(i*37+j*3+k)%7<3;
        rect(x+2+4*k,y+j+2,2,2,lit?(neon?T.rail:peach):T.night);
      }
      if(neon&&i%3===1){
        rect(x+4,y-9,1,10,plum);rect(x+4,y-9,1,2,red);
        box(x-1,y+3,5,h-4,T.pulse);
        for(let j=5;j<h-3;j+=4)rect(x,y+j,3,1,shine);
      }
    }
    if(cloud){
      for(let j=0;j<3;j++)for(let i=0;i<21;i++){
        const x=i*21+j*5,h=4+i*11%7;
        disc(x,36+j*10-(i*37%5),h+4,[0xc77a87,0xf8a87b,0xffcf91][j]);
        rect(x-8,37+j*10,22,9,[0xc77a87,0xf8a87b,0xffcf91][j]);
      }
      for(const x of [53,103,319,363]){
        box(x-6,24,13,37,brass);rect(x-3,28,7,16,shade);
        for(let i=0;i<8;i++)rect(x-1-i,17+i,3+2*i,1,i%2?red:0x933944);
        rect(x,12,1,9,ink);lamp(x-1,31,cream);
      }
    }
    if(sea){
      // A striped lighthouse is also the fixed watcher. No boat is marked yet.
      box(205,23,13,23,shade);
      for(let i=0;i<4;i++)rect(206,25+5*i,11,4,i%2?red:cream);
      box(203,15,17,10,ink);rect(206,16,11,7,peach);
      for(let i=0;i<7;i++)rect(211-i,9+i,1+2*i,1,red);
      for(const x of [207,214])rect(x,16,1,7,ink);
      rect(200,23,23,2,ink);rect(199,44,25,2,ink);
      lamp(210,18,s.echo?T.pulse:T.rail);
    }
  }
  if(!cloud)for(let i=0;i<77;i++){
    const color=i%7===0?T.pulse:T.rail;
    rect((i*193+t*2)%407,46+i*13%19,(i%7)+2,1,color,space?.33:.56);
  }
  rect(0,65,416,3,ink);rect(0,66,416,1,brass);

  // The platform is walkable. Its lit inlays stay below signs and characters.
  if(neon||space){
    rect(0,68,416,204,space?0x383951:0x372344);
    for(let i=0;i<13;i++)for(let j=0;j<7;j++){
      const x=i*32,y=j*30+68;
      rect(x,y,31,29,space?0x505673:0x453351);rect(x,y,31,1,0x78618b);
      rect(x+3,y+3,2,1,T.night);rect(x+27,y+25,2,1,T.night);
    }
    for(const x of [8,50,355,397]){
      rect(x,68,11,204,ink);rect(x+2,68,6,204,T.air);
      for(let j=0;j<9;j++)rect(x+3,72+j*23,4,j%2?8:16,j%2?T.rail:T.pulse);
    }
    for(const y of [92,213]){
      rect(66,y,284,4,ink);rect(66,y,284,1,T.rail);
      for(let x=68;x<349;x+=14)rect(x,y+2,8,1,T.pulse);
    }
    for(const x of [148,188])rect(x,221,2,51,T.pulse);
    for(let x=75;x<343;x+=19)rect(x,165,13,2,sky,.55);
    // Recesses and parallel floor markings delineate the two bays.
    for(const x of [76,336]){
      for(const y of [104,175]){
        box(x-4,y,13,26,plum);
        for(let i=0;i<5;i++)rect(x-2,y+3+i*4,9,2,T.night);
        rect(x,y+24,5,1,T.rail);
      }
    }
    for(const x of [124,216,308]){
      for(let j=0;j<3;j++){
        const w=7-j*2;
        rect(x-w,80+j,2*w,1,T.pulse);rect(x-w,228-j,2*w,1,T.rail);
      }
    }
    for(let j=0;j<3;j++)for(const x of [20,361]){
      box(x,105+35*j,34,23,plum);rect(x+2,107+35*j,30,18,T.night);
      for(let k=0;k<9;k++)rect(x+4+3*k,110+35*j,1,12,k%5?T.air:T.rail);
      rect(x+9,124+j*35,17,1,j===t?shine:T.pulse);
    }
  }else{
    for(let j=0;j<2;j++)for(let x=0;x<416;x+=32){
      rect(x+j*11,68+j*4,31,3,j?0x94533e:0xb66748);
      rect(x+2+j*11,68+j*4,27,1,j?brass:peach);
    }
    if(sea)rect(0,76,416,196,0x37213d,.19);
  }
  for(const x of [14,65,103,311,350,401]){
    box(x-2,61,6,14,shade);rect(x-3,61,8,2,ink);rect(x-1,62,4,1,peach);
    if(x!==103&&x!==311)lamp(x,60,T.pulse);
  }
  // Draw only the replies and measurements already observed by the player.
  for(const side of sides){
    const left=side==='left',dir=left?1:-1,colour=left?T.pulse:T.rail,
      test=s.checks[side],wrong=s.wrong===side,accepted=s.admitted===side;
    const x=(left?148:274)+(accepted||wrong?dir*25:0);
    const y=(accepted||wrong?61:50)+bob;
    if(sea||cloud){
      rect(x-20,y+5,40,2,ink,.58);
      if(cloud){
        for(let j=-10;j<=10;j++){
          const radius=9+Math.round(Math.sqrt(100-j*j));
          rect(x-radius,y-18+j,radius*2,1,ink);
          if(Math.abs(j)<10)rect(x-radius+1,y-18+j,radius*2-2,1,j< -1?shine:peach);
        }
        for(let j=-12;j<=12;j+=8)rect(x+j,y-26,2,18,red);
        rect(x-18,y-18,36,2,brass);rect(x-11,y-9,1,9,ink);rect(x+10,y-9,1,9,ink);
      }else{
        rect(x-3,y-26,2,27,ink);rect(x-1,y-25,1,24,brass);
        for(let j=0;j<16;j++){
          rect(x,y-23+j,j+2,1,ink);rect(x,y-23+j,j+1,1,j%7?shine:cream);
        }
        for(let j=0;j<11;j++)rect(x-5-j,y-18+j,j+1,1,j%5?peach:brass);
        rect(x-3,y-26,9,3,red);rect(x+6,y-26,3,1,red);
        box(x-16,y-7,16,8,0x784053);
        for(let j=0;j<3;j++)rect(x-14+j*4,y-5,2,3,cream);
        rect(x-17,y-8,18,2,red);rect(x+14,y-12,2,13,ink);
        lamp(x+14,y-12,wrong?red:cream);
      }
      for(let j=0;j<7;j++)rect(x-24+j,y-1+j,48-j*2,1,j===0||j===6?ink:j===1?cream:j===4?shade:0x9b4c41);
      for(let j=-13;j<=13;j+=6)rect(x+j,y+2,2,2,ink);
      for(let j=0;j<3;j++)rect(x-18+((j+t)%4)*4,y+6+j*2,17-j*2,1,cloud?shine:sky,.69);
    }else if(neon){
      // Taxi number strips, roof sign and a reflected jet under the fender.
      for(let j=0;j<6;j++)rect(x-9-j,y-13+j,19+j*2,1,j===0?ink:0x71abda);
      rect(x-1,y-13,2,6,ink);box(x-6,y-18,12,6,cream);
      rect(x-4,y-16,8,2,shade);box(x-23,y-8,47,12,peach);
      rect(x-21,y,43,2,red);rect(x-4,y-4,9,4,ink);
      for(let j=0;j<6;j++)rect(x-12+4*j,y-6+(j%2)*2,2,2,ink);
      for(const i of [-1,1]){
        const a=x+i*17;
        box(a-3,y-6,7,5,shine);box(a-5,y+3,10,4,plum);
        rect(a-4,y+5,8,2,T.rail);rect(a-5,y+8,10,1,T.pulse);
      }
    }else{
      for(let j=-10;j<=10;j++){
        const radius=9+Math.round(Math.sqrt(100-j*j));
        rect(x-radius,y-6+j,2*radius,1,ink);
        if(Math.abs(j)<10)rect(x-radius+1,y-6+j,2*radius-2,1,j>4?plum:0xcfdeed);
      }
      box(x-10,y-13,20,9,T.air);rect(x-9,y-12,12,1,T.rail);rect(x-7,y-11,3,2,sky);
      for(const a of [x-24,x+15]){
        box(a,y-10,9,14,0x8994b5);rect(a+2,y-7,5,6,T.pulse);
        rect(a+1,y+4,7,3,T.rail);
      }
    }
    if(s.replies)panel(x,cloud?12:14,s.replies[side]);
    const post=left?195:227;
    if(test!==undefined&&r.test==='load'){
      const rope=ropePoints(x+dir*20,y+1,post,60,!test);
      for(const pt of rope)rect(pt.x-1,pt.y-1,3,4,ink);
      for(const pt of rope)rect(pt.x,pt.y,1,2,shine);
      box(post-3,56,7,12,brass);rect(post-4,55,9,2,ink);lamp(post-1,56,test?peach:sky);
    }
    if(test!==undefined&&r.test==='thermal'){
      const a=x-dir*32;
      box(a-6,30,13,21,0x291b43);rect(a-4,32,9,1,sky);
      if(test){
        disc(a,37,2,T.pulse);rect(a-3,40,7,5,peach);rect(a-1,40,3,8,shine);
      }else rect(a-3,40,7,2,sky);
    }
    if(test!==undefined&&r.test==='resonance'){
      for(let j=0;j<(test?1:2);j++){
        const a=x-dir*(25+j*7);
        rect(a,30,3,11,ink);rect(a+1,31,1,9,cream);
        rect(a-dir*2,32,3,7,ink);rect(a-dir*2+1,33,1,5,shine);
      }
    }
    if(wrong){
      for(let j=-4;j<=4;j++){rect(x+j,47+j,3,3,red);rect(x-j,47+j,3,3,red);}
    }
    if(accepted){
      box(x+4,49,7,6,shine);box(x+2,54,11,7,red);
      rect(x+10,55,5,2,shine);
    }
    const a=left?120:312,on=left?!!s.latest:!!s.replies;
    const start=left?a:216;
    rect(a-1,120,3,33,ink);rect(start,150,96,3,ink);
    if(on){
      rect(a,120,1,32,colour);rect(start,151,96,1,colour);
      for(let i=0;i<6;i++)rect(start+i*16+t*3,150,4,3,colour);
      lamp(a-1,99,colour);
    }
    if(s.admitted===side||s.wrong===side){
      for(let i=0;i<3;i++)rect(start+30+16*i,149,6,5,wrong?red:shine);
    }
  }
  if(s.latest&&!s.replies)panel(120,84,s.latest.code);
  if(s.mask){box(110,184,7,7,brass);rect(112,186,3,3,cream);}
}

export function signalEdge(stage:SignalSpec['stage']){
  const tile=new Pixels(96,80),night=stage==='harbour'?'#292642':stage==='neon'?'#1a1733':stage==='aerie'?'#764c74':'#11152b';
  tile.rect(0,0,96,80,night);
  for(let i=0;i<45;i++)tile.rect((17*i)%96,(43*i)%80,1,1,i%5?'#645277':'#957699');
  if(stage==='neon'){
    for(let i=0;i<4;i++){
      const x=i*24,y=i*23%38;
      tile.rect(x,y,21,80-y,'#272042');
      tile.rect(x+1,y,19,1,i%2?'#803769':'#3d5584');
      for(let j=0;j<8;j++)for(let k=0;k<3;k++)
        tile.rect(x+3+5*k,y+6*j+5,3,2,(i*7+k*3+j)%6?'#403556':'#8b537b');
    }
  }else if(stage!=='orbit'){
    for(let i=0;i<68;i++)tile.rect(i*43%96,i*37%80,3+i%8,1,stage==='aerie'?'#a16577':'#3c4166');
  }
  return tile.canvas;
}

export function signalDevice(art:Pixels,r:SignalSpec,at:string){
  const put=(x:number,y:number,w:number,h:number,c:string)=>art.rect(x,y,w,h,c);
  const stroke='#23172f',lit='#ffe3a2',cool='#87d9fa',hot=r.stage==='neon'?'#ff5b97':'#ff9949';
  const box=(x:number,y:number,w:number,h:number,c:string)=>{
    put(x,y,w,h,stroke);put(x+1,y+1,w-2,h-2,c);
  };
  const soft=r.stage==='aerie';
  put(3,25,24,2,stroke);box(5,20,20,6,soft?'#af5b41':'#756386');
  if(at==='dock'){
    box(12,10,6,13,'#7d566d');box(4,4,22,13,hot);
    put(8,9,12,2,stroke);for(let i=0;i<4;i++)put(16+i,7+i,2,7-i*2,stroke);
  }else if(at==='ticket'){
    box(8,7,14,14,hot);box(10,9,10,10,stroke);put(11,10,7,7,cool);
    for(let j=0;j<4;j++){put(9+j*3,5,1,3,lit);put(9+j*3,20,1,3,lit);}
  }else if(soft){
    box(13,3,4,16,stroke);
    for(let j=0;j<12;j++){
      const k=Math.floor(j/4);
      put(9-k,7+j,12+k*2,1,stroke);
      if(j)put(10-k,7+j,10+k*2,1,j%4?lit:hot);
    }
    put(11,9,2,7,'#fff4c6');put(17,10,2,7,'#b86542');
    put(5,18,20,2,stroke);put(13,19,4,3,lit);
  }else if(at==='left'){
    box(11,11,8,11,'#897aae');
    for(let j=0;j<6;j++)put(3+j*2,8+j*2,4,3,stroke);
    for(let j=0;j<6;j++)put(5+j*2,7+j*2,4,3,cool);
    for(let j=0;j<8;j++)put(11+j,12-j,2,2,stroke);
    box(16,3,6,6,hot);
  }else{
    box(3,5,24,16,'#776582');box(5,7,20,10,stroke);
    for(let j=0;j<5;j++)put(7+j*3,10+(j%3),2,j%2?2:4,at==='right'?cool:lit);
    put(9,18,5,1,hot);put(16,18,3,1,cool);
  }
  return art.canvas;
}
