import {Pixels,random} from './pixels';
import {inkCanvas} from './world-ink';
import {clockBird} from './clockwork-art';
import {smallLantern} from './clue-art';
import type {Rhythm} from '../contracts/window-rhythm';

const ink='#1e2131',night='#1e3542',lake='#284758',blue='#407787',light='#77b8b3',frost='#c2e4d1',
  cream='#fff5da',gold='#ffda76',brass='#c78054',wood='#633634',red='#a33740',wine='#722438';

function wellDrawing(p:Pixels,score:Rhythm,beat:number,frame:number,tap:boolean,done:boolean) {
  const rng=random(831),bend=tap?3:0,water='#225379',tile='#646581',rose='#d59074';
  p.rect(0,0,160,64,ink);p.rect(1,1,158,62,brass);p.rect(2,2,156,60,night);
  for(let y=3;y<61;y++){
    const ridge=20+Math.round(4*Math.sin(y*.13));
    for(let x=3;x<157;x++) {
      const z=Math.sin(x*.05+1)+Math.cos(x*.023+y*.017);
      if(y>ridge+z*3)p.rect(x,y,1,1,y>ridge+8+z*7?lake:blue);
    }
  }
  for(let i=0;i<36;i++)p.rect(4+Math.round(rng()*150),3+Math.round(rng()*13),1,1,i%3?blue:frost);
  p.oval(80,43,59,17,ink);p.rect(21,34,119,10,ink);
  p.oval(80,42,57,16,tile);p.rect(23,34,115,9,tile);
  for(const x of [29,42,63,92,116,131]){
    const y=42+Math.floor(16*Math.sqrt(1-((x-80)/57)**2));
    p.rect(x,y-10,2,11,night);p.rect(x+2,y-7,1,6,blue);
  }
  p.oval(80,34,59,18,ink);p.oval(80,33,57,17,'#9994a0');p.oval(80,33,54,15,'#b0b2b5');
  for(let i=0;i<14;i++){
    const a=Math.PI*i/7+.12,c=Math.cos(a),s=Math.sin(a);
    p.line(80+43*c,33+10*s,80+56*c,33+17*s,tile);
  }
  p.oval(80,33,46,13,tile);p.oval(80,34,45,12,ink);p.oval(80,37,43,9,night);
  p.oval(80,38,41,8,water);p.oval(80,39,35,6,blue);
  const phase=(frame%24)/24;
  for(let i=0;i<12;i++)p.rect(58+rng()*42+Math.sin((i+phase)*6),34+rng()*9,1+rng()*3,1,i%4?light:cream);
  p.oval(90,37,7,5,frost);p.oval(93,36,6,4,blue);p.rect(85,36,3,1,cream);
  if(tap||done){
    for(let i=0;i<2;i++){
      const x=done?81:60,r=3+Math.floor(((phase+i*.46)%1)*13);
      for(let k=0;k<38;k++)p.rect(x+r*Math.cos(k/6),38+r*.29*Math.sin(k/6),2,1,i?light:cream);
    }
  }
  const lamps=score.pauseFirst?[57,88,101]:[57,70,101];
  p.rect(54,9,51,1,wood);
  for(const [i,x] of lamps.entries()){
    p.oval(x,9,5,5,ink);p.oval(x,9,4,4,brass);p.oval(x,9,3,3,i<beat?gold:lake);
    p.rect(x-1,8,2,1,i<beat?cream:blue);
    if(tap && i===beat-1)p.rect(x-1,3,3,1,cream);
  }
  p.rect(134,4,4,27,ink);p.rect(135,5,1,25,brass);p.rect(113,7,30,3,wood);
  for(let x=117;x<124;x+=2)p.rect(x,6,1,6,rose);
  p.rect(120,11,1,6,brass);smallLantern(p,120,20);
  p.rect(134,32,7,5,brass);p.rect(135,33,5,3,gold);
  p.rect(8,11+bend,20,8,ink);p.rect(9,12+bend,18,6,red);
  p.rect(23,11+bend,5,8,brass);p.rect(24,12+bend,2,6,gold);
  p.oval(32,15+bend,7,4,ink);p.oval(32,15+bend,6,3,rose);
  for(let i=0;i<3;i++){
    const x=33+i*4,y=15+bend-i;
    p.rect(x,y,5,6,wood);p.rect(x,y,4,5,'#f4bd93');p.rect(x,y,4,1,cream);
  }
  if(tap)for(const [x,y]of [[34,26],[43,24],[48,18]]){
    p.rect(x-2,y,5,1,gold);p.rect(x,y-2,1,5,gold);p.rect(x,y,1,1,cream);
  }
  return inkCanvas(p.canvas);
}
export function windowDrawing(score:Rhythm,state:{beat:number;tap:boolean;frame:number;done:boolean},p=new Pixels(160,64)){
  const {beat,tap,frame,done}=state,rng=random(926),stage=score.theatre;
  if(score.well)return wellDrawing(p,score,beat,frame,tap,done);
  p.rect(0,0,160,64,ink);p.rect(1,1,158,62,brass);p.rect(2,2,156,60,night);
  p.rect(3,3,154,58,stage?lake:'#365769');
  const moon=stage?24:130;
  p.oval(moon,17,11,11,blue);p.oval(moon,17,9,9,'#ffedbf');
  p.oval(moon+4,14,8,8,stage?lake:'#365769');
  for(let i=0;i<39;i++){
    const x=5+Math.floor(150*rng()),y=5+(Math.floor(50*rng())+(stage?0:frame))%46;
    if((x-moon)**2+(y-17)**2<110)continue;
    p.rect(x,y,i%3===0?2:1,1,i%4===0?frost:light);
  }
  if(stage){
    p.rect(3,41,154,15,night);
    for(let i=0;i<34;i++)p.rect(4+Math.floor(rng()*144),42+rng()*11,2+i%6,1,i%5?blue:light);
    for(const u of [22,122]) {
      p.rect(u,23,1,19,ink);p.poly([[u-1,24],[u-9,37],[u-1,37]],frost);
      p.poly([[u+2,27],[u+8,37],[u+2,37]],light);
      p.poly([[u-10,38],[u+10,38],[u+6,42],[u-8,42]],ink);p.rect(u-8,38,16,1,brass);
    }
    for(let y=3;y<55;y++){
      const len=4+Math.round(18*((y-38)/35)**2);
      for(const u of [3,157-len]){p.rect(u,y,len,1,wine);p.rect(u+2,y,Math.ceil(len*.42),1,red);}
      p.rect(2+len,y,1,1,gold);p.rect(157-len,y,1,1,gold);
    }
  }else{
    for(let i=0;i<16;i++){
      const x=9+i*9,y=16+Math.floor(rng()*21),n=i%3===0?night:lake;
      for(let j=0;j<3;j++){
        const dy=y+j*6,w=5+j*2;
        p.poly([[x,dy],[x-w,dy+12],[x+w,dy+12]],n);
        if(i%3===0)p.line(x,dy,x-3,dy+4,light);
      }
    }
    p.rect(3,48,154,9,blue);p.rect(3,51,154,6,light);
    for(let i=0;i<10;i++)p.oval(11+i*15,54+i%3,8,3,frost);
    p.rect(6,19,1,28,wood);p.rect(6,19,18,2,ink);p.rect(20,20,1,8,wood);smallLantern(p,20,31);
  }
  // Blue panes, paper stars, and the warm silhouette of the kitchen beyond.
  const glow=done?gold:tap?'#f6b44f':'#c78054';
  p.rect(83,10,34,43,ink);p.rect(85,12,30,40,blue);
  p.rect(87,14,26,34,night);p.rect(88,15,24,31,glow);
  for(let i=0;i<6;i++){
    p.rect(88+i,15,1,18-i*2,i%2?red:wine);p.rect(111-i,15,1,18-i*2,i%2?red:wine);
    p.rect(88+i,32,1,14,i%2?wine:red);p.rect(111-i,32,1,14,i%2?wine:red);
  }
  if(!stage){
    p.oval(99,41,6,3,wood);p.rect(94,40,11,2,cream);p.rect(94,40,10,1,brass);
    for(let n=0;n<3;n++)p.rect(96+(frame+n)%3,37-n*2,1,1,cream);
  }else{
    p.stamp(['.XXX.','X...X','....X','..XX.','..X..','.....','..X..'],{X:wood},97,33);
  }
  p.rect(88,28,24,3,lake);p.rect(88,28,24,1,light);
  p.rect(98,15,3,14,lake);p.rect(98,15,1,14,light);
  for(const y of [9,46]){
    p.rect(80,y,40,6,ink);p.rect(81,y+1,38,3,blue);p.rect(81,y+1,38,1,frost);
  }
  p.rect(82,10,35,2,stage?gold:cream);
  p.rect(3,55,154,6,wood);p.rect(3,55,154,1,'#e9a881');p.rect(3,57,154,2,brass);
  if(score.rail){
    // The bird waits on the right. A moving hand taps the worn sleeper,
    // even when the player has disabled continuous motion.
    p.rect(3,47,154,14,ink);
    p.rect(3,49,154,9,wood);
    for(let x=6;x<145;x+=17) {
      p.rect(x,50,14,7,brass);p.rect(x,50,14,1,'#e9a881');
      p.rect(x+2,53,8,1,wood);p.rect(x+12,51,1,5,wood);
    }
    for(const y of [48,56]){
      p.rect(3,y,154,4,ink);p.rect(3,y,154,2,brass);p.rect(3,y,154,1,gold);
      for(let x=8;x<156;x+=17)p.rect(x,y,2,2,cream);
    }
    if(score.bird){
      p.oval(121,48,13,2,ink);
      clockBird(p,120-(done?8:beat*2),47-(tap?2:0),frame,true);
    }
  }
  if(score.bird&&!score.rail) {
    p.oval(65,54,14,2,ink);
    clockBird(p,tap?68:61,53-(tap?3:0),frame,true);
  }else{
    const x=score.rail?(tap?64:59):tap?76:68;
    p.oval(x-12,54,19,1,night);
    p.poly([[x-38,54],[x-36,43],[x-15,33],[x-8,36],[x-6,46],[x-25,55]],ink);
    p.poly([[x-36,53],[x-34,43],[x-15,34],[x-9,37],[x-8,45],[x-25,54]],wine);
    p.poly([[x-34,49],[x-33,43],[x-15,35],[x-11,40]],red);
    p.line(x-34,44,x-15,35,'#e67547');p.line(x-30,51,x-12,42,'#cf5142');
    p.rect(x-15,33,7,15,wood);p.rect(x-14,34,5,13,'#ffedbf');p.rect(x-12,34,2,9,cream);
    p.rect(x-14,44,5,2,brass);p.oval(x-18,41,2,2,wood);p.oval(x-18,41,1,1,gold);
    p.rect(x-9,32,16,12,ink);p.rect(x-6,30,10,16,ink);
    p.rect(x-8,33,13,10,'#d59074');p.rect(x-5,31,8,14,'#e9a881');
    for(let i=0;i<4;i++){
      const u=x+2-Math.abs(i-1),v=32+i*3;
      p.rect(u,v,4,3,'#914b39');p.rect(u,v,4,2,'#f4bd93');p.rect(u+2,v,2,1,'#ffdeba');
    }
    p.rect(x-5,32,6,3,'#ffdeba');p.rect(x-6,35,8,1,brass);p.rect(x-4,36,4,3,'#f4bd93');
  }
  if(tap)for(const [x,y] of score.rail?[[54,45],[73,49],[69,43],[77,45]]:[[76,31],[79,27],[72,39],[79,43]]){
    p.rect(x-1,y,3,1,gold);p.rect(x,y-2,1,5,gold);p.rect(x,y,1,1,cream);
  }
  const lamps=score.pauseFirst?[37,61,71]:[37,47,71];
  p.rect(33,11,44,1,night);
  for(const [i,x] of lamps.entries()){
    p.oval(x,11,5,5,ink);p.oval(x,11,4,4,brass);
    p.oval(x,11,3,3,i<beat?gold:lake);
    p.rect(x-1,10,2,1,i<beat?cream:blue);
    if(i===beat-1 && tap)p.rect(x-1,4,3,2,gold);
  }
  return inkCanvas(p.canvas);
}
