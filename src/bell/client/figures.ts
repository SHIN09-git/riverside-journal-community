import {aqua,box,cream,gold,honey,ink,lamp,peg,line,oval,red,roof,shine,teal,wood,type C} from './art.ts';
import {fixtures,T,type Anchor,type Point} from '../content/isle.ts';
import {type Side,type State} from '../core/model.ts';
import {portName,type Boat} from './fleet.ts';

export const pos=(p:Point)=>({x:Math.round((p.x+.5)*T),y:Math.round((p.y+.5)*T)});
const traveler=[
  '      ooooo      ',
  '    ooowwhhoo    ',
  '   ohhhwwwwhho   ',
  '  ohwwwwhhhhwho  ',
  ' ohwwwooooooowo  ',
  ' ohwooooododdoo  ',
  '  ooddfffffddo   ',
  '  oddfofffofdo   ',
  '   odfpfpffofo   ',
  '    oorrrrrooo   ',
  ' rrdoohhhhrro    ',
  '  roowwwhhwddo   ',
  '  oowhwwwshhdo   ',
  '  ofhwwsshwwfo   ',
  '  oowwwhwwwwdo   ',
  '  owwhhhhhhhho   ',
  '   ooosoosooo    ',
  '     odoodo      ',
  '     oo  oo      '
];
export function figure(c:C,x:number,y:number,role:'traveler'|'ivy'|'worker'|'sailor',time=0,walking=false,face=1){
  const skin=role==='traveler'?['#ffe79b','#eca84f','#85523c',red]:
    role==='ivy'?['#a7ebbf','#529e88','#316674','#f59c67']:
    role==='worker'?['#e69c58','#a94d3f','#633744',honey]:['#e0e8e2','#5c95a0','#324461',aqua];
  const pal:Record<string,string>={o:ink,w:skin[0],h:skin[1],s:skin[2],r:skin[3],d:'#432d37',f:'#ffcf9d',p:'#f8916a'};
  const j=walking?Math.round(1.6*Math.abs(Math.sin(time/55))):0;
  oval(c,x,y+2,10,3,'#14202c95');
  for(let row=0;row<traveler.length;row++){
    const data=traveler[row];
    for(let i=0;i<data.length;i++){
      const v=pal[data[i]];if(!v)continue;
      const shift=walking&&row>=17?Math.round(Math.sin(time/50)*(i<8?2:-2)):0;
      box(c,x+(i-8)*face+shift,y-19+row-j,1,1,v);
    }
  }
  if(role==='traveler'){box(c,x-11*face,y-8-j,5,2,red);box(c,x-12*face,y-8-j,3,1,gold)}
  if(role==='ivy'){box(c,x+5,y-17,4,3,'#ff9780');box(c,x+6,y-18,2,5,'#ffb05e')}
}
export function smallBoat(c:C,x:number,y:number,t:number,empty=false,light=true,identity?:Side,bobAlready=false){
  const bob=bobAlready?0:Math.round(Math.sin(t/580));y+=bob;
  oval(c,x,y+3,26,3,'#102f42');
  for(let i=0;i<4;i++){
    const k=23-i*3;box(c,x-k,y-7+i*2,k*2,2,[ink,'#d98049','#804438','#452d35'][i]);
  }
  box(c,x-16,y-11,32,5,ink);box(c,x-14,y-10,29,4,'#916149');
  line(c,x-17,y-7,x-26,y-14,ink,2);line(c,x+17,y-7,x+25,y-13,ink,2);
  box(c,x-25,y-15,3,3,gold);lamp(c,x+14,y-8,light);
  if(!empty)figure(c,x-4,y-9,'sailor',t);
  if(identity){
    // Each hull carries a distinct notch instead of a color alone.
    box(c,x-17,y-6,9,3,cream);
    if(identity==='right')box(c,x-14,y-6,2,3,ink);
    oval(c,x+18,y-9,3,3,ink);oval(c,x+18,y-9,2,2,honey);
  }
  for(let i=1;i<5;i++)box(c,x-12+Math.round(Math.sin(i+t/300)*4),y+1+i*3,20-i*2,1,i===1?'#d6e7aa8c':'#65bbbf9d');
}
function tower(c:C,x:number,y:number,t:number){
  box(c,x-27,y-53,54,53,'#2c2734');
  for(const sign of [-1,1]){
    const i=x+sign*25;
    box(c,i-4,y-64,9,65,ink);box(c,i-3,y-60,6,60,'#bc5833');box(c,i-3,y-59,2,57,'#ef975a');
    box(c,i-4,y-5,9,4,gold);lamp(c,i+sign*7,y-30);
  }
  box(c,x-2,y-99,5,23,ink);box(c,x-1,y-99,2,20,gold);
  roof(c,x,y-85,42,22,true);roof(c,x,y-63,37,15);
  const a=x+Math.round(Math.sin(t/560));
  line(c,x,y-47,a,y-35,wood,2);
  for(let j=0;j<21;j++){
    const r=6+Math.round((j/20)**2*6);
    box(c,a-r-2,y-36+j,r*2+4,1,ink);box(c,a-r,y-36+j,2*r,1,'#c77f36');
    box(c,a-r+2,y-36+j,4,1,'#f5c667');box(c,a+r-3,y-36+j,3,1,'#915432');
  }
  box(c,a-14,y-17,28,4,gold);box(c,a-13,y-15,26,1,honey);
  box(c,a-1,y-12,3,13,red);oval(c,a,y-11,3,2,cream);
  line(c,x+13,y-14,x+16,y-3,honey);oval(c,x+16,y,5,4,red);
}
function gear(c:C,x:number,y:number,r:number,color:string){
  oval(c,x,y,r,r,ink);oval(c,x,y,r-2,r-2,color);oval(c,x,y,r-4,r-4,'#50343c');
  for(let k=0;k<8;k++){const a=Math.PI*k/4;line(c,x,y,x+Math.cos(a)*r,y+Math.sin(a)*r,color,1)}
  oval(c,x,y,3,3,ink);oval(c,x,y,1,1,cream);
}
export function object(c:C,id:Anchor,s:State,t:number,hero:Point){
  const f=fixtures[id],{x,y}=pos(f);
  if(Math.abs(hero.x-x)>600||Math.abs(hero.y-y)>550)return;
  oval(c,x,y+4,10,3,'#17243a99');
  switch(id){
    case 'bridge.home':
      figure(c,x,y,'ivy',t);
      if(s.home){
        smallBoat(c,x-14,y+105,t);
        if(s.decision==='shared')figure(c,x+16,y+23,'worker',t);
      }
      break;
    case 'bridge.rope':{
      const a=x+Math.round(Math.sin(t/700)*2);
      box(c,x-3,y-26,7,30,ink);box(c,x-2,y-25,4,29,wood);
      box(c,x-5,y-28,20,5,ink);box(c,x-4,y-27,18,2,'#e99c4c');
      line(c,x+9,y-24,a+9,y-9,honey,2);
      box(c,a+6,y-10,7,7,red);box(c,a+5,y-5,9,2,gold);box(c,a+8,y-3,2,4,cream);
      line(c,x+9,y,x+12,y+47,'#50393d',2);line(c,x+9,y,x+12,y+47,'#ce9650');
      shine(c,x+8,y-8,18,'#ffc340',.34);
      const dock=s.code?x+11:x+35;
      if(!s.entered)smallBoat(c,dock,y+85,t,false);
      if(!s.code){
        line(c,dock-7,y+63,dock-12,y+54,'#fff3c0',2);box(c,dock-13,y+51,4,5,'#ffd8a2');
        for(let i=0;i<3;i++){const v=(t/1250+i/3)%1;oval(c,dock-24,y+79,Math.floor(4+7*v),1,'#a8dfd388')}
      }
      break;
    }
    case 'bridge.practice':
      box(c,x-8,y-6,17,10,ink);for(let i=0;i<3;i++)box(c,x-7+i*5,y-4,4,6,i===1?gold:'#ba7340');break;
    case 'bell.wheel':tower(c,x,y,t);break;
    case 'bell.shutter':
      for(let i=0;i<4;i++){const z=s.screen==='open'?i*4:i;
        box(c,x-7+z,y-17,4,22,ink);box(c,x-7+z,y-16,2,18,red)}
      if(s.screen==='aimed')line(c,x-5,y-16,x+12,y-7,honey,2);break;
    case 'cove.mirror':
      box(c,x-2,y-16,5,20,ink);oval(c,x,y-15,10,12,ink);oval(c,x,y-15,8,10,gold);oval(c,x,y-15,6,8,teal);
      line(c,x-4,y-12,x+4,y-19,cream,2);line(c,x-2,y-10,x+3,y-14,aqua);
      break;
    case 'cove.lamp':
    case 'cove.far':
    case 'cove.reflect':{
      peg(c,x,y);lamp(c,x,y-9,s.lamp===id);box(c,x-8,y-27,17,3,ink);
      if(s.lamp===id){const y1=id==='cove.lamp'?y+85:y-72;
        const grad=c.createLinearGradient(x,y,x+100,y1);
        grad.addColorStop(0,'#f8ffacc4');grad.addColorStop(1,'#a1ffe907');
        c.fillStyle=grad;c.beginPath();c.moveTo(x,y-19);c.lineTo(x+140,y1-16);c.lineTo(x+120,y1+26);c.fill();}
      if(id==='cove.lamp'&&!s.entered)smallBoat(c,x+100,y+52,t);
      if(id==='cove.reflect')lamp(c,x+73,y-31,!!s.observations.find(o=>o.receiver==='lookout'));
      break;
    }
    case 'gate.entrance':
      for(const v of [-1,1]){peg(c,x+35,y+v*34);lamp(c,x+35,y+v*34-7)}
      if(!s.entered)for(let i=-2;i<=2;i++)box(c,x+39,y+12*i-6,5,12,i%2===0?red:cream);
      box(c,x-9,y-12,18,12,ink);box(c,x-8,y-11,16,8,'#547067');
      line(c,x-5,y-8,x+4,y-8,cream,2);line(c,x+4,y-8,x,y-11,cream,2);break;
    case 'gate.reply':
      for(const sign of [-1,1]){
        box(c,x+sign*8-3,y-22,6,25,ink);
        box(c,x+sign*8-1,y-21,2,23,wood);
        if(!s.replies)box(c,x+sign*4-3,y-20,7,14,sign===1?teal:red);
        else lamp(c,x+sign*8,y-9);
      }
      box(c,x-14,y-24,28,4,gold);break;
    case 'gate.catwalk':
      if(!s.crew)for(let i=0;i<7;i++){
        oval(c,x+21,y-31+i*7,3,5,ink);oval(c,x+21,y-31+i*7,1,3,gold)}
      else figure(c,x,y,'worker',t);
      peg(c,x-4,y+1);break;
    case 'gate.service':box(c,x-8,y-5,16,9,ink);box(c,x-7,y-4,14,6,'#a36c4b');
      for(let i=0;i<4;i++)box(c,x-6+i*3,y-4,2,6,ink);break;
    case 'gate.observer':box(c,x-2,y-17,5,21,ink);line(c,x-11,y-14,x+11,y-24,ink,7);
      line(c,x-9,y-13,x+10,y-22,gold,4);box(c,x+9,y-24,5,9,aqua);break;
    case 'gate.baffleLeft':
    case 'gate.baffleRight':{
      const k=id==='gate.baffleLeft'?'left':'right';
      const drop=s.ropes[k]===undefined?0:9;
      for(const side of [-1,1])box(c,x+side*11-2,y-34,4,39,ink);
      box(c,x-12,y-31+drop,24,17,'#456169');
      for(let j=0;j<4;j++)box(c,x-10,y-29+drop+j*4,21,2,teal);
      gear(c,x,y-4,8,gold);
      box(c,x-7,y-49,14,13,ink);
      c.fillStyle=cream;c.font='9px sans-serif';c.textAlign='center';c.fillText(portName[k],x,y-39);
      break;
    }
    case 'dock.berth':
      for(const sign of [-1,1]){peg(c,x+sign*8,y);lamp(c,x+sign*8,y-8,s.berth==='empty')}
      break;
    case 'dock.winch':
      gear(c,x,y-10,12,s.berth==='wrong'?honey:'#cd7248');line(c,x,y,x-9,y+37,honey);
      oval(c,x-9,y+38,6,4,ink);oval(c,x-9,y+37,4,4,red);box(c,x-12,y+37,7,2,cream);break;
    case 'dock.cargo':
      if(s.berth==='right'&&!s.home)figure(c,x,y,'sailor',t);
      if(s.berth==='right'){const u=x+(s.cargo?10:-14);
        box(c,u-5,y-10,11,10,ink);box(c,u-4,y-9,9,8,gold);box(c,u-1,y-9,2,8,red)}
      break;
  }
}
export function tow(c:C,boats:Boat[]){
  for(const b of boats){
    if(b.returned)continue;
    for(let i=1;i<b.bent.length;i++){
      const u=b.bent[i-1],v=b.bent[i];
      line(c,u.x,u.y,v.x,v.y,ink,3);
      line(c,u.x,u.y,v.x,v.y,b.tight?cream:b.tight===false?honey:'#b2855b',2);
    }
    if(b.bent.length){
      const n=b.bent[0];oval(c,n.x,n.y,3,3,ink);oval(c,n.x,n.y,2,2,honey);
    }
  }
}
export function gateHulls(c:C,s:State,boats:Boat[],time:number){
  for(const b of boats){
    if(b.returned)continue;
    const {x,y}=b.hull;
    smallBoat(c,x,y,time,b.pilotAshore,true,b.side,true);
    if(b.cargoVisible){
      box(c,x-10,y-18,12,10,ink);box(c,x-9,y-17,10,8,'#e46d48');
      box(c,x-5,y-17,2,8,honey);
    }
    const y0=b.flag.y;
    line(c,x+3,y-16,x+3,y0+19,'#53515a',1);
    box(c,x-24,y0,48,20,ink);box(c,x-23,y0+1,46,18,'#23454d');
    box(c,x-11,y0+2,1,16,'#88a6a6');
    c.font='10px sans-serif';c.textAlign='center';c.fillStyle=cream;
    c.fillText(portName[b.side],x-17,y0+14);
    if(b.reply&&s.replies){
      [...b.reply].forEach((bit,i)=>{
        if(bit==='s')oval(c,x-5+i*10,y0+10,2,2,cream);
        else box(c,x-8+i*10,y0+9,7,3,cream);
      });
    }else{
      // A covered plate is raised even before revealing; the small rings
      // appear only for a real, silent reply rather than guessing a code.
      if(s.replies)for(let i=0;i<3;i++){oval(c,x-5+i*10,y0+10,2,2,cream);oval(c,x-5+i*10,y0+10,1,1,ink)}
      else{box(c,x-7,y0+5,24,10,'#604349');line(c,x-4,y0+13,x+13,y0+6,honey,1)}
    }
  }
}
