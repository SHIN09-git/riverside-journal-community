import {Pixels,random} from './pixels';
import type {Gesture} from '../contracts/handwork';
import {border,grain,workSurface} from './handwork-art';
import {tablet,type Rubbing} from './rubbing';
import {fanCoral} from './reef-art';

type Surface=Extract<Gesture,{kind:'rub'}>;
type Material=Surface['material'];
const ink='#231927',wood='#633634',auburn='#914b39',nut='#af6145',bronze='#c78054',gold='#f6b44f',glint='#ffda76',
  linen='#ffedbf',sun='#fff5da',stone='#536172',haze='#8995a0',pearl='#c2e4d1',aqua='#69bfc2',ice='#9dd6ce',teal='#215371',
  deep='#1e3542',leaf='#205343',moss='#246545',green='#51ad47',red='#a33740',clay='#e89963';

function plate(p:Pixels){
  grain(p,0);
  // The warm inner lip catches the light of the lamp, including the fasteners.
  for(let i=0;i<8;i++){
    const x=7+i*3;
    p.oval(161,39,49-i*4,46-i*4,[ink,bronze,wood,nut,gold,glint,linen,sun][i]);
    p.line(x,12,x,28,i%2?bronze:wood);
  }
  p.oval(82,42,79,26,ink);p.oval(83,40,78,26,auburn);
  p.rect(20,16,150,48,ink);p.rect(21,17,148,46,nut);
  p.oval(84,38,77,24,bronze);p.oval(84,38,75,22,clay);
  p.rect(26,18,138,42,gold);p.rect(27,19,137,40,bronze);p.rect(29,20,131,37,clay);
  p.line(34,21,149,21,glint);p.line(28,56,152,56,nut);p.line(32,59,153,59,clay);
  for(const [x,y,r] of [[165,30,7],[165,48,5]]){
    p.rect(x-r-2,y-r-1,r*2+4,r*2+4,wood);p.rect(x-r-1,y-r,r*2+2,r*2+1,auburn);
    p.rect(x-r+1,y-r,r*2-1,r*2-1,bronze);p.rect(x-r,y-r,r*2,2,glint);
    p.line(x-r,y-r,x-r,y+r-1,gold);p.rect(x-2,y-2,2,2,clay);
  }
  p.oval(19,39,11,15,wood);p.oval(19,38,10,14,glint);p.oval(19,38,9,12,ink);
  p.oval(20,39,7,11,auburn);p.oval(20,39,6,9,wood);
  for(let i=0;i<8;i++){
    const x=16+i*16;
    p.rect(x,67+i%3,9,1,bronze);p.rect(x+4,67+i%3,1,2,clay);
  }
}
function stoneFace(p:Pixels,wet:boolean) {
  const rng=random(53);
  p.rect(0,0,192,80,wet?teal:nut);
  for(let i=0;i<72;i++) {
    const x=rng()*191,y=rng()*79;
    p.rect(x,y,2+rng()*7,1,wet?i%2?aqua:deep:i%2?gold:wood);
  }
  p.poly([[9,78],[13,20],[29,5],[49,6],[56,10],[140,6],[163,9],[181,25],[186,78]],ink);
  p.poly([[11,78],[15,22],[30,7],[49,8],[56,12],[139,8],[161,11],[179,26],[183,78]],stone);
  p.poly([[15,71],[16,22],[32,8],[49,8],[56,12],[139,8],[161,11],[174,24],[177,67]],haze);
  p.line(18,22,32,9,pearl);p.line(57,12,139,9,pearl);
  p.rect(30,20,132,41,deep);p.rect(31,21,130,40,pearl);p.rect(32,22,128,37,stone);
  p.rect(34,24,124,32,haze);
  p.line(162,13,169,22,stone);p.line(169,22,166,35,stone);
  p.line(32,60,20,70,stone);p.line(20,70,22,76,stone);
  for(let i=0;i<190;i++)p.rect(20+rng()*150,18+rng()*47,1+rng()*2,1,i%2?stone:pearl);
  if(wet){
    for(const x of [14,170,185])fanCoral(p,x,74,x%11+10);
    for(let j=0;j<6;j++){
      p.oval(12+j*24,74+j%3,15,3,deep);p.rect(12+j*24,73+j%3,19,1,aqua);
    }
  }else for(let i=0;i<24;i++){
    p.oval(i*8,75+i%3,10,3,wood);p.oval(i*8,74+i%3,10,3,bronze);p.rect(i*8,73+i%3,5,1,gold);
    if(i%3===0){
      p.oval(i*8,72,5,3,wood);p.oval(i*8,71,4,2,'#814d4b');
      p.rect(i*8-2,70,4,2,'#e9a881');p.rect(i*8-1,69,3,1,linen);
    }
  }
}
function veil(p:Pixels,b:Rubbing,m:Material) {
  const pal=m==='kelp'?[deep,leaf,moss,green,'#9bd65d']:m==='rock'?[wood,auburn,bronze,gold,linen]:
    [ink,'#302336','#503332','#414758','#687685'];
  const rng=random(19);
  for(let v=0;v<tablet.h;v++)for(let u=0;u<tablet.w;u++){
    const r=rng(),x=tablet.x+u,y=tablet.y+v;
    if(!b.covered(x,y))continue;
    if(m==='kelp'){
      const lane=Math.floor(u+5*Math.sin((u+v)*.18)+v*.24)%16;
      if(lane===14&&r<.6)continue;
      p.rect(x,y,1,1,pal[lane<2?0:lane<6?1:lane<10?2:lane===12&&r<.5?4:3]);
    }else{
      const w=(Math.sin(u*.12+v*.34)+Math.cos(u*.31-v*.04))*.25;
      if((v<2||v>27||u<2||u>117)&&r<.5)continue;
      p.rect(x,y,1,1,pal[Math.max(0,Math.min(4,Math.floor(1.3+w*2+r*r*2)))]);
    }
  }
}
function engraving(p:Pixels,s:Surface){
  const metal=s.material==='bronze';
  for(const dy of [1,0]) {
    const c=metal?(dy?linen:wood):(dy?pearl:deep);
    const line=(x:number,y:number,u:number,v:number)=>p.line(x,y+dy,u,v+dy,c);
    for(const y of [28,51]){
      line(43,y,149,y);
      for(const x of [40,152])p.rect(x,y-1+dy,2,2,c);
    }
    if(s.inscription)continue;
    if(s.tide){
      // A bridge, the listener and the bell are already on this tablet.
      for(const x of [45,69]){line(x,34,x,45);line(x+1,33,x+1,44);}
      for(let i=0;i<8;i++)line(47+i*3,37,47+i*3,41);
      line(44,37,71,37);line(44,40,71,40);
      p.oval(96,41+dy,8,4,c);
      for(const d of [-1,1]){
        const u=96+d*11;
        line(96+d*2,39,96+d*4,35);p.rect(95+d*4,33+dy,3,3,c);
        line(96+d*4,41,u,36);line(u,37,u-d*2,33);line(u,37,u+d*3,34);
        for(const q of [0,3])line(96+d*4,40+q,u+d,42+q);
      }
      line(133,32,133,34);p.oval(133,32+dy,2,1,c);
      for(let y=34;y<=43;y++){
        const radius=y===34?3:y<=40?5:y-35;line(133-radius,y,133+radius,y);
      }
      line(124,44,142,44);line(132,46,134,46);
      for(const d of [-1,1])line(133+9*d,35,133+11*d,39);
    }else {
      // Neutral ornamentation leaves unknown writing to the original prose.
      for(const x of [53,96,139]){
        for(const d of [1,-1]){
          line(x,32,x+10*d,40);line(x+10*d,40,x,48);
          line(x,35,x+6*d,40);line(x+6*d,40,x,45);
          line(x-10,40,x+10,40);line(x,32,x,48);
        }
      }
      for(const x of [64,107])for(let j=0;j<21;j++){
        const h=Math.round(3*Math.sin(j*Math.PI/10));
        p.rect(x+j,40+h+dy,1,1,c);p.rect(x+j,40-h+dy,1,1,c);
      }
    }
  }
}
export function rubbingArt(job:Surface,b:Rubbing,clock=0,p=workSurface()){
  const material=job.material,metal=material==='bronze';
  if(metal)plate(p);else stoneFace(p,material==='kelp');
  engraving(p,job);
  veil(p,b,material);
  for(let j=0;j<3;j++){
    const x=40+j*40,n=36;
    p.rect(x-1,67,n+2,5,ink);
    p.rect(x,68,n,3,deep);
    let count=0;
    for(let u=0;u<8;u++)for(let v=0;v<6;v++)if(!b.covered(x+u*5-3,26+v*5))count++;
    if(count)p.rect(x,68,Math.min(n,count),3,b.finished(j)?glint:ice);
  }
  // Rosettes bracket the three tracks, one on either side of the work.
  for(const x of [29,163]){
    p.oval(x,69,6,6,ink);p.oval(x,69,5,5,red);p.oval(x,69,4,4,'#e67547');
    p.oval(x,69,3,3,'#284758');p.oval(x,69,2,2,'#309ab3');
    p.rect(x-1,68,2,1,ice);p.rect(x+2,70,1,1,pearl);p.rect(x-4,66,2,1,gold);
  }
  if(!b.done&&b.tool) {
    const {x,y}=b.tool;
    p.oval(x+1,y+3,13,8,wood);p.rect(x-10,y-7,21,15,ink);
    p.rect(x-9,y-6,19,13,linen);p.rect(x-9,y+3,19,4,clay);p.line(x-7,y+4,x+7,y-4,sun);
    p.rect(x+3,y-6,3,13,red);p.rect(x+7,y-6,1,13,red);
  }
  if(b.done)for(let j=0;j<3;j++){
    const x=47+39*j+(clock+j*7)%13,y=26+j%2*24;
    p.rect(x-2,y,5,1,sun);p.rect(x,y-2,1,5,sun);p.rect(x,y,1,1,glint);
  }
  return border(p);
}
