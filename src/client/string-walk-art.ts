import {Pixels} from './pixels';
import {clockBird} from './clockwork-art';

const line='#1e2131',brass='#f6b44f',red='#a33740',sun='#ffda76',cream='#fff5da',
  sky='#284758',lake='#215371',turquoise='#77b8b3',wood='#af6145',cedar='#633634';
export const bridgeX=(key:number)=>24+key*28;

// The brass bird from the workshop walks across the player's pentatonic phrase.
export function stringBridge(notes:readonly number[],key:number,from:number,phase:number,beat:number,p=new Pixels(160,64)){
  p.rect(0,0,160,64,line);p.rect(1,1,158,62,cedar);p.rect(2,2,156,60,sky);
  p.rect(2,13,156,20,'#365769');p.rect(2,19,156,15,'#407787');
  for(const [x,y] of [[8,14],[39,17],[94,16],[132,15]]){
    p.rect(x,y,19,1,'#59909b');p.rect(x+6,y-1,9,1,'#59909b');p.rect(x+8,y-1,5,1,'#77b8b3');
  }
  for(let i=0;i<43;i++){
    const x=3+(i*83)%154,y=4+(i*53)%24;
    p.rect(x,y,1,1,i%5?turquoise:cream);
    if(i%11===0){p.rect(x-1,y,3,1,sun);p.rect(x,y-1,1,3,sun);}
  }
  for(let i=0;i<6;i++){
    const x=i*27+6,y=12+(i*17)%13;
    p.poly([[Math.max(2,x-23),35],[x,y],[Math.min(157,x+21),35]],lake);
    p.line(x,y,Math.min(157,x+4),y+4,'#9dd6ce');
    p.line(x,y,Math.max(2,x-5),y+5,'#69bfc2');
    p.poly([[Math.max(2,x-21),35],[x,y+4],[Math.min(157,x+18),35]],'#1e3542');
  }
  p.rect(2,34,156,28,lake);
  for(let i=0;i<34;i++)p.rect(2+(137*i)%146,35+i*21%26,3+i%7,1,i%5?sky:turquoise);
  for(const y of [31,53]){
    p.rect(5,y,150,6,line);p.rect(6,y+1,148,4,cedar);p.rect(7,y+1,146,2,wood);
    p.rect(8,y+1,144,1,brass);
    for(const x of [5,146]){
      p.rect(x,y-2,9,9,line);p.rect(x+1,y-1,7,7,wood);p.rect(x+2,y,5,5,red);
      p.rect(x+3,y+1,3,3,brass);p.rect(x+4,y+2,1,1,cream);
    }
  }
  for(let n=0;n<5;n++){
    const x=bridgeX(n),on=notes.includes(n),active=key===n;
    const bend=active?Math.round(3*Math.sin(phase*18)*(1-phase)):0;
    const color=active?cream:on?sun:turquoise;
    for(let v=0;v<=20;v++){
      const u=x+Math.round(bend*Math.sin(Math.PI*v/20));
      p.rect(u-1,34+v,3,1,line);p.rect(u,34+v,1,1,color);
    }
    p.rect(x-7,30,15,4,line);p.rect(x-6,31,13,2,color);
    p.oval(x,55,5,5,line);p.oval(x,55,4,4,on?brass:lake);
    p.oval(x,55,3,3,on?red:sky);
    p.line(x-2,55,x+2,55,color);if(on)p.line(x,53,x,57,cream);
    if(on)for(const i of [-1,1])p.rect(x+i*9,54,2,2,sun);
    if(active)for(const i of [-1,1])p.rect(x+i*5,37+Math.round(10*phase),2,2,sun);
  }
  const x=Math.round(bridgeX(from)+(bridgeX(Math.max(0,key))-bridgeX(from))*phase);
  const y=30-Math.round(Math.sin(Math.PI*phase)*6);
  clockBird(p,x,y,beat,notes.length>0||key>=0);
  return p.canvas;
}
