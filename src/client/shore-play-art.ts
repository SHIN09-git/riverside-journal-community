import {border} from './handwork-art';
import type {Pixels} from './pixels';
import type {ShorePlay} from './shore-play';
const ink='#291834',auburn='#743443',red='#ba3347',coral='#ff7755',honey='#ffb846',white='#fff9de',
  paper='#ffe095',toast='#be623a',blue='#435698',deep='#303466',lavender='#9caaff';

function spark(p:Pixels,x:number,y:number){
  p.rect(x-2,y,5,1,honey);p.rect(x,y-3,1,7,honey);p.rect(x-1,y-1,3,3,white);
}
function fish(p:Pixels,x:number,y:number,size:number,light:boolean){
  const c=light?honey:coral;
  p.poly([[x-size+1,y],[x-size-4,y-size],[x-size-4,y+size]],c);
  p.oval(x,y,size+1,size,c);p.oval(x,y+1,size-1,size-2,light?white:paper);
  p.rect(x+size-2,y-1,2,2,ink);p.rect(x-2,y-1,2,1,red);
}
function sea(p:Pixels,f:number) {
  p.rect(0,0,192,80,ink);
  p.oval(149,16,9,9,paper);p.oval(145,14,8,8,ink);
  for(let i=0;i<14;i++)p.rect(5+i*14,6+i*5%13,1,1,white);
  for(let i=0;i<7;i++){
    const x=i*37-30,y=26+i%3*2;
    p.oval(x,y,18,4,deep);p.rect(x+7,y-5,13,6,deep);
    p.poly([[x+5,y-4],[x+13,y-11],[x+22,y-4]],auburn);
    p.rect(x+10,y-3,2,2,honey);
  }
  p.rect(0,26,192,54,deep);
  for(let i=0;i<90;i++){
    const x=3+(i*47)%188,y=27+(i*11)%50;
    p.rect(x+Math.sin(f/6+i)*3,y,(i%7)+2,1,Math.abs(x-149)<6+y/14&&i%3===1?paper:blue);
  }
}
function measure(p:Pixels,a:ShorePlay,f:number){
  sea(p,f);
  p.rect(17,26,158,35,ink);p.rect(19,27,154,31,auburn);p.rect(19,27,154,3,toast);
  for(let n=0;n<27;n++)p.rect(31+n*5,30,1,n%5?3:6,coral);
  const wet=a.step===0?0:2;
  for(let i=0;i<3;i++){
    const x=46+i*50,y=45;
    const marked=a.notes.includes(i);
    p.oval(x,y,11,10,ink);p.oval(x,y,10,9,i===1?lavender:honey);p.oval(x,y,8,7,i===1?'#73688a':toast);
    p.rect(x-3,y-2,6,2,i===1?lavender:paper);
    if(i===wet)spark(p,x+4,y-5);
    for(let k=0;k<=i;k++)p.rect(x-2*i+4*k,y+3,2,2,paper);
    if(marked){p.line(x-14,49,x-8,54,paper);p.line(x-8,54,x+3,39,white);}
    if(i===1)for(let j=0;j<21;j++)p.rect(x+j*7%15-7,y+j*3%10-4,1,1,'#b7afd2');
  }
  const x=46+50*wet,y=64+Math.sin(f/7)*1.5;
  p.oval(x,y,8,7,ink);p.oval(x,y,6,6,white);p.rect(x-6,y-1,13,4,red);
  p.rect(x-1,y-11,2,7,honey);p.rect(x-5,y-12,7,3,coral);
}
function fold(p:Pixels,a:ShorePlay,f:number){
  p.rect(0,0,192,80,ink);
  for(let i=0;i<8;i++){
    p.rect(1,i*10+1,190,9,i%2?'#783042':'#893b43');
    p.rect(i*73%160+3,i*10+3,24,1,'#a65247');
  }
  const y=44+Math.sin(f/6)*(a.done?1.5:0),raised=a.step>2;
  if(!raised){
    p.rect(35,18,122,47,ink);p.rect(37,19,118,44,white);
    for(let x=0;x<20;x++)p.rect(43+x*5,y+Math.sin(x)*4,3,1,red);
    p.oval(96,40,16,10,honey);p.oval(93,37,10,6,paper);
    for(let i=0;i<2;i++){
      const edge=i?155:37,d=i?-1:1;
      p.oval(edge+36*d,41,3,3,red);
      if(a.notes.includes(i))p.poly([[edge,20],[edge+32*d,41],[edge,63]],honey);
      else for(let j=0;j<8;j++)p.rect(edge+16*d,21+j*5,1,3,red);
    }
  }else{
    p.oval(96,y+19,47,5,ink);
    p.poly([[28,y-16],[96,y-2],[162,y-16],[121,y+18],[68,y+18]],white);
    p.poly([[68,y+18],[96,y-2],[121,y+18]],honey);
    p.line(28,y-16,162,y-16,toast);
    for(const x of [48,143]){if(!a.done)spark(p,x,y+4);else p.oval(x,y-6,3,3,red);}
    if(a.done){
      p.rect(95,y-34,2,34,honey);p.poly([[97,y-32],[113,y-28],[97,y-22]],coral);
      fish(p,97,y+10,4,false);
    }
  }
}
function phrase(p:Pixels,a:ShorePlay,f:number,playing:number){
  sea(p,f);
  const w=168/a.chart.length;
  for(let i=0;i<a.chart.length;i++){
    const note=a.notes[i]??a.chart[i],hot=playing===i||playing<0&&i===a.step,played=i<a.step;
    const x=Math.round(12+w*(i+.5)),y=46+Math.round(Math.sin(f/4+i)*Number(hot));
    if(hot){p.oval(x,y,10,11,auburn);p.poly([[x-4,29],[x+4,29],[x,34]],honey);}
    if(note===2){
      for(let k=-6;k<=6;k++)p.rect(x+k,y+Math.sin(k*.6)*1.5,1,2,played?honey:lavender);
    }else if(a.part==='shoal')fish(p,x,y,note===1?6:3,played);
    else if(a.part==='net'){
      p.rect(x-5,y-7,1,16,paper);
      p.poly([[x-4,y-7],[x+6,y-2],[x-4,y+4]],note===0?coral:paper);
      p.rect(x-4,y+(note===0?-7:3),8,1,white);
    }else{
      p.oval(x,y,note===0?7:5,note===0?7:5,played?honey:coral);p.oval(x-1,y-1,3,3,white);
      if(note===-1)p.oval(x,y,2,2,red);
    }
    p.rect(x-6,62,12,2,played?goldColor(i):blue);
    if(hot)spark(p,x,69);
  }
}
const goldColor=(i:number)=>i%2?paper:honey;
export function shoreWorkArt(a:ShorePlay,p:Pixels,clock:number,playing:number) {
  if(a.part==='ship')fold(p,a,clock);
  else if(a.part==='gauge')measure(p,a,clock);
  else phrase(p,a,clock,playing);
  return border(p);
}
