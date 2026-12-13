import {Pixels} from './pixels';
import {inkCanvas} from './world-ink';
import type {marineTrial} from '../contracts/field-trial';

type Instrument=NonNullable<ReturnType<typeof marineTrial>>|'paper'|'podium'|'mime-stage'|'screen';
const night='#302035',rim='#643444',ink='#42243c',gold='#ffbb46',honey='#d47737',shell='#fff3c8',red='#c7384f',
  rose='#ff8760',cherry='#92224a',sea='#4573aa',foam='#b6def0';

// Only paint what is in front of the player. The mark on the paper lamp
// is reconstructed from that player's last choice when they come back.
export function shoreSign(name:string):Instrument|undefined {
  if(name==='谢幕的纸灯')return 'paper';
  if(name==='领拍木台')return 'podium';
  if(name==='浮台上的小戏台')return 'mime-stage';
  if(name==='台边的空窗框')return 'screen';
}

export function shoreProp(kind:Instrument,done=false,mark?:'fish'|'palm'|'brows'|'star') {
  const p=new Pixels(32,30);
  p.oval(16,27,15,2,night);
  const panel=(x:number,y:number,w:number,h:number,c:string)=>{
    p.rect(x,y,w,h,night);p.rect(x+1,y+1,w-2,h-2,c);
  };
  const fish=(x:number,y:number)=>{
    p.rect(x,y-1,5,3,red);p.rect(x+1,y-2,3,5,red);
    p.rect(x+1,y-1,3,1,rose);p.rect(x+3,y-1,1,1,ink);
    p.rect(x-2,y-2,1,5,red);p.rect(x-1,y-1,1,3,red);
  };
  const palm=(x:number,y:number)=>{
    p.oval(x,y+1,3,2,red);
    for(const d of [-2,0,2])p.rect(x+d,y-(d?3:4),1,d?4:5,red);
    p.line(x-4,y-1,x-2,y+1,red);
  };
  if(kind==='paper'){
    panel(6,2,4,25,rim);panel(4,24,10,4,honey);panel(4,2,22,4,rim);
    p.rect(5,3,20,1,gold);
    p.rect(18,6,2,20,gold);p.rect(19,24,2,4,red);
    p.oval(19,15,9,9,night);p.oval(19,15,8,8,done?gold:red);
    p.rect(13,9,13,12,done?shell:rose);p.rect(15,9,9,12,done?'#fffadb':gold);
    panel(14,7,11,3,red);panel(14,21,11,3,red);
    if(mark==='fish')fish(18,15);
    else if(mark==='palm')palm(19,15);
    else if(mark==='star')p.poly([[17,10],[20,13],[24,13],[21,16],[22,19],[18,17],[15,19],[16,15],[14,13],[17,13]],red);
    else p.rect(17,12,2,6,shell);
  } else if(kind==='winch'){
    panel(5,5,4,21,rim);panel(3,4,26,4,honey);
    p.rect(4,5,24,1,gold);panel(3,23,26,4,rim);
    panel(20,7,3,5,rim);p.oval(21,16,5,6,night);p.oval(21,16,4,5,honey);
    p.rect(18,14,5,5,gold);p.rect(18,14,1,4,shell);
    panel(15,18,13,4,gold);p.rect(21,21,2,2,honey);
    p.oval(9,18,7,7,ink);p.oval(9,18,6,6,honey);p.oval(9,18,4,4,night);
    p.line(5,15,13,21,gold);p.line(12,14,6,22,gold);
    p.line(9,18,done?13:3,done?12:23,shell);
    p.oval(9,18,2,2,rose);p.rect(8,17,2,2,shell);
    if(done){p.line(27,13,30,11,shell);p.line(28,15,31,15,gold);}
  } else if(kind==='mime'){
    panel(5,9,22,11,cherry);panel(8,11,16,8,ink);
    for(let i=0;i<3;i++){
      const x=6+i*7,y=i===1&&done?6:12;
      panel(x,y,7,9,i===1&&done?shell:sea);
      if(i===1&&done)fish(x+2,y+4);
      else p.oval(x+3,y+4,1,2,gold);
    }
    panel(3,19,26,8,red);p.rect(4,20,24,2,rose);p.rect(14,21,4,4,gold);
  } else if(kind==='clap'){
    panel(3,16,26,10,rim);
    for(let i=0;i<5;i++){
      const x=3+5*i,y=9+(i%2)*2;
      panel(x,y,6,16-y+7,honey);p.rect(x+1,y+1,4,2,done?shell:gold);
      p.rect(x+1,y+4,1,18-y,rose);p.rect(x+2,20,2,2,gold);
    }
    if(done)fish(16,5);
  } else if(kind==='podium'){
    panel(12,13,8,14,rim);panel(7,23,18,4,honey);
    panel(4,10,24,10,red);panel(6,8,20,10,shell);
    p.rect(15,9,1,8,honey);
    for(let n=0;n<3;n++){p.rect(8,10+n*2,5,1,cherry);p.rect(18,10+n*2,5,1,ink);}
    p.line(21,21,29,11,night);p.line(21,20,29,10,gold);
  } else {
    panel(3,6,26,20,cherry);panel(6,9,20,15,kind==='screen'?foam:ink);
    panel(1,23,30,4,honey);
    for(const x of [4,23]){p.rect(x,8,5,15,red);p.rect(x+1,9,1,13,rose);p.rect(x,16,5,2,gold);}
    p.rect(2,5,28,3,night);p.rect(3,6,26,1,gold);
    for(let i=0;i<5;i++)p.oval(6+5*i,8,2,2,i%2?gold:red);
    if(kind==='screen'&&mark==='brows'){
      p.line(11,14,14,13,ink);p.line(17,13,20,14,ink);
      p.rect(13,16,1,2,ink);p.rect(18,16,1,2,ink);
    }else if(kind==='mime-stage')fish(15,16);
  }
  return inkCanvas(p.canvas);
}
