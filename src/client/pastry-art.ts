import {Pixels,random} from './pixels';
import {apple,bun,leek} from './bakery-art';
import {grain} from './handwork-art';
import type {RoutinePlay} from './routine-play';

const ink='#231927',wine='#722438',wood='#7c4036',nut='#914b39',toast='#af6145',flax='#e89963',brown='#503332',
  ochre='#c78054',dough='#f0d8a4',cream='#ffedbf',white='#fff5da',orange='#e67547',sun='#f6b44f',gold='#ffda76',
  sage='#70c34e',leaf='#246545',lime='#b5be74',stone='#365769',red='#cf5142',mist='#9dd6ce',pine='#284758';

function counter(p:Pixels,sweet:boolean) {
  grain(p,0);
  // A tea towel folded underneath the board and a dusting of flour.
  p.rect(18,6,155,70,brown);p.rect(19,6,153,68,cream);
  for(let x=23;x<172;x+=12)p.rect(x,6,4,68,'#e9a881');
  for(const y of [8,11,68,71])p.rect(19,y,153,1,red);
  p.rect(34,10,123,58,ink);p.rect(35,11,121,56,wood);p.rect(36,11,119,52,flax);
  p.rect(37,13,117,48,ochre);p.rect(36,63,119,1,nut);
  const rng=random(81);
  for(let j=0;j<50;j++)p.rect(39+rng()*97,14+rng()*45,4+rng()*17,1,j%2?flax:nut);
  for(let j=0;j<145;j++)p.rect(41+rng()*108,14+rng()*44,1+rng(),1,j%6?dough:white);
  for(const [x,y] of [[21,24],[171,51]]) {
    p.oval(x,y+2,15,13,brown);p.oval(x,y,15,13,ink);p.oval(x,y,14,12,cream);
    p.oval(x,y,13,11,stone);p.oval(x,y,12,10,x>90?sun:pine);
    if(x<90){
      for(const [dx,dy] of [[-6,-4],[2,-6],[7,0],[-7,3],[0,4]]) {
        if(sweet)apple(p,x+dx,y+dy,dx===2);
        else leek(p,x+dx,y+dy+4,dx<0?-1:1);
      }
    }else if(sweet) {
      p.oval(x,y,11,9,toast);p.oval(x,y+2,10,6,orange);p.oval(x,y+2,9,5,sun);
      p.line(x-8,y+1,x-4,y-2,cream);p.rect(x+3,y+4,2,1,cream);
      for(const dx of [-2,-1,0,1])p.line(x+dx,y,x+dx+12,y-21,dx===0?flax:brown);
      for(let j=0;j<4;j++){p.line(x-3+j,y-j*2,x+2+j,y+3-j*2,wood);p.rect(x-3+j,y-j*2,2,1,gold);}
    }else{
      for(let j=0;j<8;j++){p.oval(x-7+j*5%17,y-4+j*3%10,4,3,ochre);p.oval(x-7+j*5%17,y-5+j*3%10,4,3,cream);}
    }
  }
  p.oval(16,64,14,4,brown);bun(p,14,62,true);bun(p,21,56);
  if(sweet)apple(p,170,23);else leek(p,170,23,-1);
}

function turnover(p:Pixels,x:number,y:number,left:number,right:number,sweet:boolean) {
  const shade=[ochre,toast,nut],crust=[dough,sun,orange],glaze=[cream,gold,flax];
  p.oval(x,y+10,41,6,brown);p.oval(x,y+5,42,10,ink);p.oval(x,y,39,15,ink);
  for(const d of [-1,1]){
    const n=d<0?left:right;
    p.ctx.save();p.ctx.translate(x,y);p.ctx.scale(d,1);
    p.ctx.beginPath();p.ctx.rect(-1,-21,45,44);p.ctx.clip();
    p.oval(0,5,41,9,shade[n]);p.oval(0,1,39,12,shade[n]);p.oval(0,0,38,14,shade[n]);
    p.oval(0,-1,37,12,crust[n]);p.oval(0,-5,33,8,glaze[n]);p.oval(0,-6,30,6,crust[n]);
    for(let j=0;j<14;j++)p.rect(2+j*7%28,-10+j*11%18,1+j%2,1,j%3?glaze[n]:shade[n]);
    p.rect(34,4,6,3,crust[n]);p.line(33,1,38,4,glaze[n]);
    if(!sweet){
      for(const u of [6,18]){p.line(u-3,-9,u+4,0,shade[n]);p.line(u-2,-9,u+5,0,cream);p.rect(u+2,3,2,1,leaf);}
    }
    p.ctx.restore();
  }
  if(sweet) {
    p.oval(x,y-2,19,6,nut);p.oval(x,y-3,18,6,toast);p.oval(x,y-2,17,5,sun);
    for(let i=-12;i<=12;i+=8)p.oval(x+i,y-2,4,3,gold);
    p.oval(x,y-7,20,6,left?orange:dough);p.line(x-10,y-3,x+10,y-3,left?flax:cream);
    p.rect(x-4,y+1,3,1,white);
  }
}

export function filling(p:Pixels,a:RoutinePlay,picked:number,t:number,clock:number){
  const sweet=a.task==='apple',i=a.step;
  counter(p,sweet);
  const bump=Math.round(Math.sin(t*Math.PI)*3);
  if(a.done){turnover(p,95,40-bump,0,0,sweet);return;}
  if(!sweet&&i>=3){
    turnover(p,95,40-bump,0,0,false);
    if(i===3){
      p.line(64,41,125,41,wood);p.line(64,42,125,42,white);
      for(let x=79;x<=110;x+=5)p.line(x,39,x+2,41,ochre);
    }else{p.rect(71,53,46,1,cream);p.rect(79,54,31,1,nut);}
    return;
  }
  p.oval(95,41,49,19,nut);p.oval(95,38,48,19,brown);p.oval(95,38,47,18,dough);
  p.oval(95,36,46,16,cream);p.oval(95,36,43,14,dough);
  if(sweet){
    for(let j=0;j<3;j++){
      const x=68+j*27,y=37-(picked===j?bump:0);
      const pinch=i>=4&&(a.mask&(1<<j));
      if(i<3 && !(a.mask&(1<<j))) {
        p.oval(x,y,9,6,cream);p.oval(x,y,7,5,white);p.oval(x,y,6,4,cream);
        p.rect(x-3,y-1,7,1,ochre);p.rect(x,y-4,1,7,ochre);continue;
      }
      for(const u of [-6,0,6]){
        p.oval(x+u,y,6,9,wine);p.oval(x+u,y-1,6,8,red);p.oval(x+u,y-2,5,7,cream);
        p.oval(x+u+1,y-2,3,5,white);p.rect(x+u+2,y-3,1,3,ochre);
      }
      if(i<4)continue;
      for(let v=-1;v<2;v++)p.line(x-12,y+v*4-2,x+12,y+v*4+2,sun);
      p.rect(x-8,y-1,3,2,gold);
      if(pinch){p.oval(x,y,15,12,ochre);p.oval(x,y-1,15,11,cream);p.line(x-10,y,x+10,y,ochre);}
    }
    if(i===3){
      const u=95+Math.round(Math.sin(clock/4)*8);
      p.rect(u-1,21,2,11,sun);p.oval(u,33,2,2,gold);
      for(let j=0;j<3;j++)p.line(u+j,19,u+20+j,6,j===1?flax:wood);
      for(let j=-3;j<=3;j+=2)p.line(u-4+j,15-j,u+2+j,21-j,j<0?toast:orange);
    }
  }else if(i===2){
    for(let j=0;j<13;j++){
      const x=61+j*6,y=37+Math.round(Math.sin(j*7)*3);
      p.oval(x,y,7,6,ochre);p.oval(x,y-1,6,5,cream);p.oval(x,y-3,4,2,white);
      p.rect(x-3,y-4,2,2,leaf);p.rect(x,y-1,3,2,sage);p.rect(x-2,y+2,2,1,leaf);
    }
  }else{
    p.oval(95,40,25,16,ink);p.oval(95,38,24,15,stone);p.oval(95,36,23,14,mist);p.oval(95,36,21,12,pine);
    if(!i)for(let j=-1;j<=1;j++)leek(p,95+j*9,41,j<0?-1:1);
    else{
      p.oval(95,37,19,10,leaf);p.oval(95,37,16,8,sage);
      for(let j=0;j<19;j++)p.rect(83+j*5%25,30+j*3%14,2+j%4,2,j%2?leaf:lime);
    }
    for(let j=0;j<8;j++)p.line(97+j,36+bump,120+j,12,[ink,stone,mist,mist,stone,stone,pine,ink][j]);
    p.oval(124,12,5,3,ink);p.oval(124,12,4,2,mist);
  }
}

export function oven(p:Pixels,a:RoutinePlay,offset:number,clock:number){
  const i=a.step,sweet=a.task==='honey';
  p.rect(0,0,192,80,ink);
  for(let j=0;j<4;j++)for(let k=-1;k<10;k++){
    const x=k*22+j%2*11,y=j*10+2;
    p.rect(x,y,21,9,brown);p.rect(x+1,y+1,19,7,wood);p.rect(x+1,y+7,18,1,nut);
  }
  for(let j=0;j<4;j++){p.rect(2,42+j*10,188,9,j%2?nut:wood);p.rect(2,42+j*10,188,1,ochre);}
  for(let j=0;j<10;j++) {
    const x=132+j*6,y=41+j%4*3,n=13+(clock*5+j*11)%18;
    p.oval(x,y-6,8,12,wine);
    for(const k of [0,1,2]){
      const h=n-k*4;
      p.poly([[x-6,y],[x-5,y-h*.7],[x-2,y-h*.5],[x+2+(clock+j)%4,y-h],[x+6,y-h*.4],[x+6,y]],[red,orange,gold][k]);
    }
    p.oval(x,y,5,3,toast);p.rect(x-2,y-2,6,2,sun);
  }
  // The cast iron lip and its rivets stay cool at the mouth of the oven.
  p.rect(1,1,12,78,ink);p.rect(2,1,8,76,pine);p.rect(8,2,3,71,stone);
  p.rect(11,3,1,72,ochre);
  for(const y of [11,33,66]){
    p.oval(6,y,4,4,ink);p.oval(6,y,3,3,stone);p.oval(5,y-1,2,2,'#8995a0');
    p.rect(4,y-2,2,1,mist);p.rect(8,y,1,1,flax);
  }
  for(let j=0;j<16;j++){
    const u=129+j*17%59,v=47+j*7%12;
    p.oval(u,v,3,1,ink);p.rect(u-2,v-1,4,1,j%2?'#536172':toast);
    p.rect(u-1,v-1,1,1,j%2?orange:gold);
  }
  const mag=sweet?(i?0:28):18,x=62+mag+(i===1&&sweet?Math.round(offset*28):0)-(a.done?16-Math.round(offset*16):0);
  const y=49-(i===3&&!sweet?Math.round(4*Math.sin(offset*Math.PI*2)**2):0);
  p.oval(x,57,48,9,brown);p.rect(2,57,x,7,ink);p.rect(2,58,x,4,ochre);p.rect(2,58,x,2,dough);
  p.oval(x,54,48,9,ink);p.oval(x,53,47,8,flax);p.oval(x,51,46,6,nut);
  const left=sweet?(i<=1?0:i===2?1:2):i<1?0:1;
  const right=sweet?(i>=2?2:0):i===1?0:1;
  turnover(p,x,y,left,right,sweet);
  if(sweet&&i===0){
    for(let j=0;j<3;j++){
      const u=x-5+j*7,v=y-3-j*3,r=3+(clock+j)%2;
      p.oval(u,v,r+1,r+1,toast);p.oval(u,v,r,r,sun);p.rect(u-2,v-2,2,2,white);
    }
  }
  for(let j=0;j<3;j++){
    const u=x-16+j*15;
    for(let dy=0;dy<14;dy++)if((dy+clock+j)%8<5)p.rect(u+Math.sin((dy+clock)/3)*2,y-17-dy,1,1,dy<7?gold:flax);
  }
  if(!sweet&&i===3)for(let j=0;j<2;j++){
    const u=x-30+58*j,v=22-(clock%5);
    p.rect(u,v,2,6,gold);p.oval(u-1,v+6,2,1,gold);p.line(u,v,u+4,v+2,cream);
  }
}
