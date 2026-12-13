import {TILE,type Region} from '../../content/seed/regions';
import type {Venue} from '../contracts/venue';
import {noise,Pixels,random} from './pixels';
import {inkCanvas} from './world-ink';
import {smallLantern} from './clue-art';

const ink='#302336',iron='#1e3542',dark='#503332',oak='#914b39',cedar='#af6145',sand='#daba8d';
const gold='#f6b44f',lemon='#ffda76',cream='#fff5da',wine='#722438',red='#a33740',flame='#cf5142';

export function openWater() {
  const p=new Pixels(96,80),rng=random(62);
  p.rect(0,0,96,80,'#215371');
  for(let i=0;i<92;i++){
    const x=Math.floor(rng()*96),y=Math.floor(rng()*78),n=rng();
    p.rect(x,y,5+n*10,2,'#23698b');
    if(n>.6)p.rect(x+2,y,4+n*3,1,n>.96?'#4dabb8':'#2683a4');
  }
  return inkCanvas(p.canvas);
}

function pier(p:Pixels,r:Region) {
  const {terrain,width,height}=r.grid!;
  const plank=(x:number,y:number)=>terrain[y]?.[x]==='g'||terrain[y]?.[x]==='p';
  const rim=(i:number,j:number)=>j<2||i<3||i>=width-3||j>=height-4&&terrain[j][i]!=='p';
  const float=(i:number,j:number)=>rim(i,j) && (j<2?j===1&&i%6<3:
    j>=height-4?i%6<3&&j%4>1:(i<3?i!==0:i!==width-1) && j%5<2);
  // Old shows were made on a solid lawn. Every walkable centre and seam
  // stays connected, with tide visible in the gaps between pontoons.
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    if(!plank(i,j))continue;
    const x=i*TILE,y=j*TILE,seed=r.seed;
    const outer=rim(i,j),raft=float(i,j);
    if(outer && !raft){
      const n=noise(i,j,seed),v=2+Math.floor(n*10);
      p.rect(x,y,16,16,'#23698b');
      p.rect(x,y+v,16,3,'#2683a4');
      p.rect(x+1,y+v,5,1,n>.5?'#4dabb8':'#309ab3');
      p.rect(x+11,y+1,4,1,'#309ab3');
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        if(!plank(i+dx,j+dy))continue;
        const a=x+(dx>0?8:dx===0?6:0),b=y+(dy>0?8:dy===0?6:0);
        p.rect(a,b,dx?8:4,dy?8:4,'#215371');
        p.rect(a,b,dx?8:4,dy?8:3,'#775140');
        p.rect(a,b,dx?8:1,dy?8:1,'#b99670');
        if(n>.3)p.rect(a+2,b+2,dx?3:1,dy?3:1,'#5e403a');
      }
      const w=n>.52?10:8,u=x+8-w/2;
      p.rect(u,y+3,w,11,dark);
      for(let k=0;k<3;k++){
        p.rect(u,y+3+k*3,w,3,k===1?'#775140':'#85665a');
        p.rect(u,y+3+k*3,w,1,k===1?'#ad8c67':'#b99670');
      }
      p.rect(u+1,y+4,1,1,iron);p.rect(u+w-2,y+10,1,1,iron);
      if(n<.22)p.rect(x+11,y+14,4,1,'#9dd6ce');
      continue;
    }
    for(let k=0;k<16;k+=4) {
      const shade=noise(Math.floor((i+(j+k/4)%3)/3),j*8+k,seed);
      const w=outer?'#85665a':shade<.3?'#97785e':shade>.8?'#b99670':'#ad8c67';
      const join=(i+(j+k/4)%3)%3===0;
      p.rect(x,y+k,16,4,w);
      p.rect(x,y+k,16,1,outer?'#ad8c67':shade>.8?'#d3af80':'#c6a27a');
      p.rect(x,y+k+3,16,1,outer?'#5e403a':'#85665a');
      const u=Math.floor(noise(i,j+k,seed)*10);
      if(u>3)p.rect(x+u,y+k+1,4,1,outer?'#775140':'#97785e');
      if(join){p.rect(x+1,y+k,1,4,outer?'#5e403a':'#85665a');p.rect(x+3,y+k+1,1,1,'#695456');}
    }
    const rope=(a:number,b:number)=>{
      p.oval(a,b,3,3,iron);p.oval(a,b-1,3,2,dark);p.oval(a,b-2,2,1,sand);p.rect(a,b-2,1,1,oak);
    };
    if(!outer && !plank(i,j+1) && terrain[j+1]?.[i]!=='b' && terrain[j+1]?.[i]!=='c'){
      p.rect(x,y+13,16,3,dark);p.rect(x,y+13,16,1,cedar);
      if(i%3===0)rope(x+8,y+15);
    }
    if(!outer)for(const dx of [-1,1])if(terrain[j][i+dx]==='w'){
      const u=x+(dx===-1?0:13);
      p.rect(u,y,3,16,dark);p.rect(u+1,y,1,16,cedar);
      if(j%2===0)rope(u+1,y+14);
    }
    if(raft && !(i%3) && !(j%2))rope(x+3,y+13);
  }
}

// A hanging cloth sets the silhouette of the stage. All dimensions are
// derived from the platform, including the off-centre lantern-court layout.
export function proscenium(span:number) {
  const p=new Pixels(span+8,63),w=p.canvas.width,c=Math.floor(w/2),rng=random(247);
  p.rect(7,17,w-14,34,ink);p.rect(10,18,w-20,32,'#1e3542');
  p.rect(12,25,w-24,24,'#284758');
  for(let i=0;i<54;i++){
    const x=13+rng()*(w-26),y=25+rng()*25;
    p.rect(x,y,1+i%3,1,i%4?'#365769':'#59909b');
  }
  for(let i=0;i<9;i++) {
    const x=21+Math.round((w-42)*i/8),y=36+Math.round(Math.cos(i*4)*5);
    p.line(x,y-2,x,y+2,'#77b8b3');p.rect(x-1,y,3,1,lemon);p.rect(x,y,1,1,cream);
  }
  // painted waves at the back, brass rails and striped curtains
  for(let i=10;i<w-14;i+=8) {
    p.line(i,47,i+5,45,'#407787');p.line(i+5,46,i+8,47,'#407787');
    p.line(i,48,i+5,46,'#59909b');
  }
  p.rect(7,49,w-14,3,dark);p.rect(8,49,w-16,1,sand);
  for(const side of [0,1]) {
    const X=(x:number)=>side?w-1-x:x;
    const stripe=(x:number,y:number,n:number,h:number,t:string)=>p.rect(X(x)-(side?n-1:0),y,n,h,t);
    stripe(4,14,11,46,ink);stripe(5,15,8,45,oak);stripe(6,16,2,40,'#e89963');
    for(const v of [18,20,48,53]){stripe(3,v,13,3,dark);stripe(4,v,11,1,gold);}
    stripe(2,55,15,6,dark);stripe(3,55,13,4,oak);stripe(3,55,13,1,lemon);
    for(let v=17;v<55;v++){
      const len=5+Math.floor(Math.pow(Math.abs(v-40)/23,1.8)*25);
      stripe(7,v,len+3,1,ink);stripe(7,v,len+2,1,wine);
      stripe(8,v,Math.ceil(len*.45),1,red);stripe(9,v,Math.ceil(len*.16),1,flame);
      stripe(8+Math.floor(len*.56),v,Math.ceil(len*.28),1,red);
      stripe(7+len,v,1,1,v<40?gold:cedar);
    }
    stripe(6,39,10,3,dark);stripe(6,39,11,1,gold);stripe(8,40,6,1,lemon);
    stripe(15,41,1,5,gold);stripe(14,45,3,3,lemon);
    stripe(6,6,6,11,ink);stripe(8,4,2,11,gold);p.oval(X(9),6,3,3,ink);p.oval(X(9),6,2,2,gold);
    stripe(8,5,2,1,cream);
    for(const [x,h] of [[26,32],[47,37]]){
      stripe(x,18,1,h-17,oak);smallLantern(p,X(x),h,x===47);
    }
  }
  for(let x=3;x<w-3;x++){
    const f=Math.sin((x-3)/(w-6)*4*Math.PI),n=Math.round(10*Math.abs(f)),y=12-Math.round((1-Math.abs(x-c)/c)*5);
    p.rect(x,y,1,8+n,ink);p.rect(x,y+2,1,5+n,wine);
    p.rect(x,y+1,1,1,gold);p.rect(x,y+3,1,1,cedar);
    p.rect(x,y+5,1,n,x%6<2?flame:red);
    p.rect(x,y+5+n,1,1,gold);p.rect(x,y+6+n,1,1,'#e89963');
    if((x+1)%8===0)p.rect(x,y+7+n,1,3,lemon);
  }
  // Compass rose on the pediment, white sails on an enamel ground.
  for(const [r,t] of [[13,ink],[12,oak],[11,gold],[10,dark],[9,'#23698b']] as const)p.oval(c,14,r,r,t);
  p.rect(c,5,1,15,lemon);p.poly([[c-1,7],[c-1,16],[c-7,16]],cream);
  p.poly([[c+2,9],[c+7,16],[c+2,16]],'#c2e4d1');
  p.rect(c-7,17,14,1,lemon);p.rect(c-5,18,10,2,cedar);p.rect(c-3,20,6,1,'#77b8b3');
  p.rect(c,0,1,3,cream);p.rect(c-1,1,3,1,lemon);
  return inkCanvas(p.canvas);
}

export function houseFloor(p:Pixels,r:Region,stage:Venue) {
  if(stage.quay)pier(p,r);
  const x=stage.a*TILE,y=stage.top*TILE,w=(stage.b-stage.a+1)*TILE,h=(stage.bottom-stage.top+1)*TILE;
  p.rect(x-1,y,w+2,h,ink);p.rect(x,y,w,h-3,oak);
  const rng=random(174);
  for(let j=0;j<h-4;j+=5) {
    for(let i=0;i<w;i+=4){
      const q=rng();
      p.rect(x+i,y+j,4,4,q>.5?cedar:'#b67257');
      if(q<.4)p.rect(x+i,y+j+2,3,1,'#c78054');
    }
    p.rect(x,y+j,w,1,'#d59074');
    for(let i=(j*3)%34;i<w;i+=34){
      p.rect(x+i,y+j,1,4,oak);if(i+2<w)p.rect(x+i+2,y+j+2,1,1,dark);
    }
  }
  p.rect(x,y+h-4,w,4,dark);p.rect(x,y+h-4,w,1,gold);p.rect(x,y+h-2,w,1,wine);
  for(let i=8;i<w;i+=16) {
    p.rect(x+i-3,y+h-5,7,4,ink);p.rect(x+i-2,y+h-5,5,3,'#e67547');
    p.rect(x+i-1,y+h-5,3,2,lemon);p.rect(x+i,y+h-5,1,1,cream);
  }
  const house=proscenium(w);
  p.ctx.drawImage(house,x-4,y-32);
  // Runner up the walk. Never paint over a changed floor or open water.
  if(!stage.quay)return;
  const terrain=r.grid!.terrain;
  const a=(stage.x-1)*TILE,b=(stage.x+2)*TILE;
  for(let j=stage.bottom+1;j<terrain.length;j++) {
    if(terrain[j].slice(stage.x-1,stage.x+2)!=='ccc')break;
    const top=j*TILE;
    p.rect(a,top,b-a,TILE,'#365769');p.rect(a+6,top,b-a-12,TILE,'#407787');
    for(const u of [a+1,b-5]){
      p.rect(u,top,1,TILE,sand);p.rect(u+3,top,1,TILE,sand);
      for(const k of [3,11])p.rect(u+1,top+k,2,2,gold);
    }
    const c=(a+b)/2;
    p.line(c-8,top+8,c,top+2,'#59909b');p.line(c,top+2,c+8,top+8,'#59909b');
    p.line(c-8,top+8,c,top+14,'#59909b');p.line(c,top+14,c+8,top+8,'#59909b');
    if(terrain[j+1]?.[stage.x]!=='c'){
      p.rect(a,top+14,b-a,2,sand);for(let i=1;i<b-a;i+=3)p.rect(a+i,top+16,1,2,lemon);
    }
  }
}

export function sailMast() {
  const p=new Pixels(42,62);
  p.oval(21,59,15,2,'#695456');
  p.rect(18,5,5,55,ink);p.rect(19,5,3,53,oak);p.rect(19,8,1,46,'#e89963');
  p.rect(20,0,2,6,dark);p.poly([[22,1],[36,4],[22,7]],red);p.rect(22,2,5,1,'#e67547');
  p.line(20,9,3,54,dark);p.line(20,9,39,55,dark);
  p.rect(2,12,37,3,ink);p.rect(3,12,35,1,sand);
  for(let y=14;y<43;y++){
    const dx=Math.round(3*Math.sin((y-14)*Math.PI/29));
    p.rect(6-dx,y,29+dx,1,ink);p.rect(7-dx,y,27+dx,1,sand);
    p.rect(9-dx,y,23+dx,1,'#ffedbf');p.rect(12-dx,y,10+dx,1,cream);
    if(y===16||y===39)p.rect(7-dx,y,27+dx,2,flame);
  }
  p.rect(5,43,31,1,dark);p.rect(18,22,3,10,'#365769');p.rect(14,26,11,2,'#365769');
  p.oval(19,23,2,2,'#365769');p.rect(19,22,1,2,cream);
  for(const x of [13,25]){p.line(x,30,19,35,'#365769');p.line(x,31,19,36,'#365769');p.rect(x-1,29,3,3,'#365769');}
  for(let i=0;i<4;i++){
    p.rect(16,51+i*2,9,2,dark);p.rect(17,51+i*2,7,1,sand);
  }
  p.oval(10,54,6,6,ink);p.oval(10,54,5,5,flame);p.oval(10,54,3,3,dark);p.oval(10,54,2,2,'#97785e');
  p.rect(9,49,3,2,cream);p.rect(9,58,3,2,cream);p.rect(5,53,2,3,cream);p.rect(14,53,2,3,cream);
  return inkCanvas(p.canvas);
}
