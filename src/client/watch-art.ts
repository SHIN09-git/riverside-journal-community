import {Pixels} from './pixels';
import type {Direction} from '../../content/seed/regions';
import type {WildPose} from './bestiary-art';

const ink='#1e2131',violet='#333548',shadow='#414758',iron='#536172',slate='#687685',pewter='#8995a0',
  silver='#aeb7b6',shine='#cccfbf',cold='#1e3542',blue='#284758',azure='#407787',ice='#77b8b3',mint='#c2e4d1',
  blood='#722438',red='#cf5142',orange='#e67547',brass='#b99670',honey='#f6b44f',gold='#ffda76',white='#fff5da';

// A raised face, a single glaring eye, then a low rim and an unprotected
// chest. Even with the attack palette removed, all three poses read differently.
function plate(p:Pixels,x:number,y:number,awake:boolean,n:number){
  const trim=brass,high=gold;
  const lo=awake?blood:cold,mid=awake?red:blue,hi=awake?orange:azure;
  p.poly([[x-9,y+1],[x-4,y+1],[x,y-1],[x+4,y+1],[x+10,y+1],[x+9,y+12],
    [x+6,y+16],[x,y+19],[x-5,y+16],[x-8,y+12]],ink);
  p.poly([[x-8,y+2],[x-4,y+2],[x,y],[x+4,y+2],[x+9,y+2],[x+8,y+12],[x+5,y+15],[x,y+17],[x-5,y+14],[x-7,y+11]],trim);
  p.poly([[x-6,y+4],[x,y+2],[x+7,y+4],[x+6,y+11],[x+4,y+13],[x,y+15],[x-4,y+12],[x-5,y+10]],lo);
  p.poly([[x-5,y+4],[x,y+2],[x+6,y+4],[x+5,y+7],[x,y+14],[x-5,y+8]],mid);
  p.line(x-7,y+2,x-6,y+10,high);p.line(x-4,y+2,x,y,high);p.rect(x+2,y+1,6,1,high);
  p.rect(x-6,y+2,4,1,white);p.rect(x+6,y+3,2,1,ink);p.rect(x-7,y+3,2,1,ink);
  p.line(x-5,y+4,x-1,y+3,hi);p.rect(x-3,y+5,2,3,hi);p.rect(x+4,y+7,1,4,hi);
  p.line(x-5,y+13,x-1,y+16,high);
  const a=x,b=y+8;
  p.poly([[a-6,b],[a,b-5],[a+7,b],[a,b+5]],ink);
  p.poly([[a-4,b],[a,b-4],[a+5,b],[a,b+4]],awake?gold:ice);
  if(awake) {
    p.rect(a-1,b-2,3,5,ink);p.rect(a,b-3,1,6,white);p.rect(a-5,b,2,1,white);p.rect(a+4,b,2,1,white);
  }else if(n===3)p.rect(a-4,b,9,1,blue);
  else {p.rect(a-1,b-2,3,4,ink);p.rect(a-1,b-2,2,2,white);}
}

export function buckler(p:Pixels,f:number,pose:WildPose) {
  const awake=pose==='windup',floating=[1,0,1,2][f],y=awake?2:3+floating;
  const hot=awake?'#cf5142':'#365769',spark=awake?gold:ice;
  for(const s of [-1,1]){
    const x=16+10*s;
    p.line(x,15,x+s,11,hot);p.line(x+s,11,x+3*s,8+floating,spark);
    p.rect(x-1,14,3,3,cold);p.rect(x,13,1,2,spark);
    p.rect(x+s,6+f*2,2,2,spark);
    if(awake){
      p.line(x,8,x+4*s,4+f,red);p.rect(x+4*s,3+f,2,2,white);
      p.line(x+2*s,18,x+4*s,20+floating,gold);
    }
  }
  plate(p,16,y,awake,f);
}

export function sentinel(p:Pixels,f:number,pose:WildPose,dir:Direction){
  const bowed=pose==='dazed'||pose==='rest',brace=pose==='windup',v=bowed?4:brace?0:f===1?1:0;
  const side=dir==='left'||dir==='right',x=side?13:16;
  for(const s of [-1,1]){
    const u=x+4*s;
    p.rect(u-2,18,5,7,ink);p.rect(u-1,19,3,4,iron);
    p.rect(u-2+Number(s<0)*-1,23,6,3,ink);p.rect(u-1,23,3,1,pewter);
  }
  // Crimson plume and the narrow visor stay visible over the shield.
  p.rect(x-2,2+v,4,6,violet);
  p.poly([[x-1,5+v],[x-7,5+v],[x-8,6+v],[x-7,1+v],[x,1+v],[x+1,4+v]],blood);
  p.rect(x-7,2+v,6,2,red);p.rect(x-6,2+v,4,1,orange);
  p.rect(x-6,9+v,12,12-v,ink);p.rect(x-4,12+v,8,7-v,iron);
  p.rect(x-4,17,8,2,blood);p.rect(x-1,17,2,2,gold);
  for(const s of [-1,1]){
    const a=x+7*s,b=(bowed?18:12)+Number(s===1);
    p.oval(a,b,4,4,ink);p.oval(a,b,3,3,iron);
    p.rect(a-2,b-2,5,2,slate);p.rect(a-2,b-2,4,1,silver);
    p.rect(a-1,b+1,4,1,shadow);
    p.rect(a-2,b+3,5,5,ink);p.rect(a-1,b+4,3,3,slate);
  }
  const u=x+Number(side),b=4+v;
  p.rect(u-6,b+1,12,8,ink);p.rect(u-4,b-1,8,11,ink);
  p.rect(u-5,b+1,10,4,iron);p.rect(u-4,b,8,3,slate);
  p.rect(u-4,b+1,5,2,pewter);p.rect(u-3,b,5,1,silver);
  p.rect(u-5,b+3,10,1,silver);p.rect(u-6,b+4,13,1,slate);
  p.rect(u-5,b+6,1,2,iron);p.rect(u+4,b+6,1,2,iron);
  if(!bowed){
    p.rect(u-2+Number(side)*2,b+5,5,1,brace?orange:azure);
    for(const a of [-2,2])p.rect(u+a+Number(side),b+5,2,2,brace?gold:mint);
    p.rect(u,b,1,5,brass);p.rect(u,b+1,1,2,gold);
  }else{
    p.rect(u-3,b+5,6,1,shadow);p.rect(u-2,b+7,5,1,iron);
    for(const j of [0,1]){
      const a=x-6+j*12+(f%2),t=3+(j*2+f)%3;
      p.rect(a-1,t,3,1,gold);p.rect(a,t-1,1,3,white);
    }
  }
  if(bowed){
    p.rect(x-4,21,17,5,ink);p.rect(x-3,22,15,3,iron);
    p.rect(x-2,22,12,1,pewter);p.rect(x+1,21,5,3,brass);
    p.rect(x+2,21,3,1,gold);
  }else{
    const a=side?22:brace?17:20,b=brace?10:13;
    const rim=brace?honey:pewter,field=brace?blood:blue;
    // A squared, riveted tower shield, unlike the round brass spirit.
    p.rect(a-7,b,15,12,ink);p.rect(a-5,b+11,11,2,ink);
    p.rect(a-6,b+1,13,10,rim);p.rect(a-5,b+2,11,8,field);
    p.rect(a-6,b+1,11,1,brace?white:shine);p.rect(a-6,b+2,1,7,silver);
    p.rect(a-4,b+10,9,2,rim);
    for(const c of [-4,4]){
      p.rect(a+c,b+2,1,1,gold);p.rect(a+c,b+8,1,1,brass);
      p.line(a+c,b+5,a,b+8,brace?orange:azure);
    }
    p.rect(a-1,b+3,3,6,brace?white:gold);
    p.rect(a-3,b+4,7,2,brace?white:gold);p.rect(a,b+4,1,2,brace?red:ink);
    if(brace)for(const a of [4,27]){p.rect(a,3+f*2,1,4,red);p.rect(a,3+f*2,1,2,gold);}
  }
}
