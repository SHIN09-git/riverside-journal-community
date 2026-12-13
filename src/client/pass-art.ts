import {Pixels,random} from './pixels';
import {inkCanvas} from './world-ink';

const night='#1e2131',ink='#333548',iron='#414758',shade='#536172',rock='#687685',ash='#8995a0',edge='#aeb7b6',
  granite='#314b49',moss='#405e50',lichen='#56625f',stone='#707c72',brick='#808881',cap='#95988a',cream='#cccfbf',
  beam='#503332',copper='#906043',bronze='#d59074',gold='#ffda76',honey='#f6b44f',white='#fff5da',
  midnight='#1e3542',blue='#284758',pond='#365769',pine='#205343',jade='#407787',mint='#9dd6ce',
  grape='#4d3054',violet='#584b71',wine='#722438',red='#a33740',flame='#cf5142',orange='#e67547';

function pineTree(p:Pixels,x:number,y:number,h:number,lit:boolean){
  const deep=lit?blue:midnight,tips=lit?jade:pond;
  p.rect(x-1,y-h,2,h,deep);
  for(let j=0;j<4;j++){
    const w=Math.ceil((j+1.5)*h*.055),v=y-h+Math.floor(j*h*.18);
    p.poly([[x,v],[x-w,v+Math.round(h*.34)],[x,v+Math.round(h*.28)],[x+w+1,v+Math.round(h*.34)]],deep);
    p.line(x,v,x-w+1,v+Math.round(h*.28),tips);
  }
}

// All scenery is behind the ridge lips, with an uninterrupted crossing at rows 11–13.
export function windGap(p:Pixels,upper:number,lower:number) {
  const {width:w,height:h}=p.canvas,roll=random(6203);
  for(const [y,c] of [[0,'#796a8c'],[8,'#b97a88'],[15,'#d59074'],[21,'#f0d8a4']] as const)
    p.rect(0,y,w,upper-y,c);
  p.oval(286,19,11,11,'#ffedbf');
  for(let i=0;i<40;i++)p.rect(roll()*w,3+roll()*20,2+roll()*30,1,i%3?bronze:'#ebb694');
  for(let k=0;k<2;k++){
    const tint=k?pond:violet;
    for(let i=-18;i<w+30;i+=23){
      const y=13+Math.floor(roll()*28)+k*9;
      p.poly([[i-47,upper],[i-7,y+6],[i,y],[i+12,y+10],[i+17,y+11],[i+54,upper]],tint);
      if(!k)p.poly([[i-10,y+10],[i,y],[i+7,y+6],[i,y+3],[i-2,y+7],[i-3,y+5]],'#d7adac');
    }
  }
  for(let i=-6;i<w;i+=5)pineTree(p,i,upper-5,7+Math.round(roll()*17),false);
  // A high aqueduct crosses the shadowed ravine beyond the portcullis.
  p.rect(368,upper-5,w-368,h,blue);
  for(let j=0;j<12;j++){
    const y=upper+Math.floor(roll()*242),x=381+Math.floor(roll()*67);
    p.poly([[x-14,y+31],[x,y+4],[x+1,y],[x+8,y+9],[x+23,y+28]],pond);
    p.line(x,y+2,x-9,y+22,jade);
  }
  for(let y=upper;y<h;y+=6) {
    const bank=450+Math.round(Math.sin(y*.04)*12+roll()*6);
    p.rect(bank,y,42,6,midnight);
    p.rect(bank+1,y,22,2,pond);p.rect(bank+4,y+2,1,4,jade);
    if(y%18===10)pineTree(p,bank+12,y,23,false);
  }
  // The two streams fall behind the bridge. Water highlights move independently.
  for(const x of [414,429]){
    const width=x===414?10:5;
    p.rect(x,upper-1,width,h-upper+1,jade);
    for(let j=0;j<width;j++) {
      const c=[pond,'#4dabb8',jade,'#59909b',jade][j%5];
      p.rect(x+j,upper-1,1,h-upper+1,c);
      for(let i=0;i<6;i++){
        const sy=upper+roll()*223;
        p.rect(x+j,sy,1,roll()*22,i%2?jade:'#77b8b3');
      }
    }
    for(let i=0;i<15;i++)p.rect(x+roll()*width-4,upper+2+roll()*6,2+roll()*9,1,i%2?edge:mint);
  }
  for(let y=upper-5;y<h;y+=9){
    const n=14+Math.round(roll()*22);
    p.rect(368,y,n,9,iron);p.rect(368+n,y,2,9,midnight);
    p.rect(370,y+1,n-6,4,shade);p.rect(369,y,n-9,1,rock);
    if(y%18===5)p.rect(369+n,y+7,7,2,midnight);
  }
  // Retain the licensed road surface across the span. Both the raised gate
  // and its open cutaway must show stone under the player's feet.
  p.ctx.clearRect(368,176,w-368,48);
  for(const x of [398,454]){
    for(let j=0;j<12;j++){
      const y=216+j*9;
      p.rect(x,y,16,9,night);p.rect(x+1,y,14,8,iron);
      p.rect(x+1,y,4,8,shade);p.rect(x+8,y+4,6,4,ink);
      if(j%4===0){p.rect(x-2,y,20,3,night);p.rect(x-2,y,20,1,rock);}
    }
  }
  for(let i=0;i<41;i++){
    const y=Math.floor(Math.sqrt(400-(i-20)**2)*.86);
    p.rect(414+i,222,1,32-y,night);p.rect(414+i,223,1,28-y,i%9?iron:ink);
    p.rect(414+i,247-y,1,4,i%6?shade:ink);
  }
  for(const y of [171,224]){
    p.rect(367,y,115,5,ink);p.rect(367,y,115,1,edge);p.rect(367,y+1,115,1,rock);
    for(let x=376;x<w;x+=16){
      p.rect(x,y-5,7,9,ink);p.rect(x+1,y-4,5,7,shade);p.rect(x,y-5,7,2,ash);
    }
  }
  p.rect(0,lower,374,h-lower,midnight);
  for(let x=0;x<380;x+=5)pineTree(p,x,h+4,8+Math.floor(roll()*24),true);
  for(let x=0;x<374;x+=8) {
    p.rect(x,lower,8,5,iron);p.rect(x+1,lower,7,2,rock);p.rect(x+2,lower,5,1,edge);
    if(x%32===0) {p.rect(x,lower,6,10,iron);p.rect(x,lower,2,9,shade);}
  }
  for(let x=0;x<368;x+=16) {
    p.rect(x,upper-14,16,9,iron);p.rect(x+1,upper-13,14,6,shade);p.rect(x,upper-14,16,1,ash);
    if(roll()>.28) {
      p.rect(x-1,upper-18,10,7,ink);p.rect(x,upper-17,9,5,shade);p.rect(x,upper-17,9,2,rock);
      p.rect(x-1,upper-19,11,2,ash);p.rect(x-1,upper-19,9,1,cream);
    }
  }
}

// A low-contrast compass in old brass. No red, alarm gold or combat silhouettes.
export function paradeStone(p:Pixels) {
  const r=random(9527),x=272,y=200;
  for(const side of [-1,1]){
    const left=x+side*92;
    const top=y+side*67;
    p.rect(x-94,top,188,3,lichen);p.rect(x-94,top,188,1,cap);
    p.rect(left,130,3,140,lichen);p.rect(left,130,1,140,cap);
    p.rect(0,y+side*22,460,1,lichen);
    p.rect(0,y+side*22-1,460,1,cap);
    for(let i=0;i<15;i++){
      const u=181+i*13;
      p.rect(u,top,3,2,moss);p.rect(u,top,2,1,'#c6a27a');
    }
    for(const dir of [-1,1]) {
      const a=x+dir*81,b=y+side*58;
      for(const [off,c] of [[0,lichen],[2,cap],[4,stone]] as const){
        const len=20-off;
        p.line(a+dir*(9-off),b+side*(9-off),a+dir*(9-off-len),b+side*(9-off),c);
        p.line(a+dir*(9-off),b+side*(9-off),a+dir*(9-off),b+side*(9-off-len),c);
      }
      for(const [size,color] of [[6,lichen],[4,'#b99670'],[2,stone]] as const)
        p.poly([[a-size,b],[a,b-size],[a+size,b],[a,b+size]],color);
    }
  }
  for(let v=-48;v<=48;v++) for(let u=-57;u<=57;u++) {
    const q=Math.hypot(u,v*1.18);
    const stripe=Math.floor((Math.atan2(v*1.18,u)+4)*15);
    if(stripe%8===0 || r()>.945)continue;
    if(Math.abs(q-52)<1.4||Math.abs(q-45)<1.2) p.rect(x+u,y+v,1,1,q>52||q<45?lichen:cap);
    if(Math.abs(q-49)<.72 && stripe%3) p.rect(x+u,y+v,1,1,'#ad8c67');
  }
  for(let j=0;j<8;j++){
    const a=j*Math.PI/4,dx=Math.cos(a),dy=Math.sin(a);
    const radius=j%2?30:48;
    const u=x+dx*radius,v=y+dy*radius*.85;
    p.poly([[u,v],[x-7*dy,y+6*dx],[x,y]],stone);
    p.line(u,v,x-6*dy,y+5*dx,cap);
    p.line(u,v,x+6*dy,y-5*dx,lichen);
  }
  p.oval(x,y,9,8,lichen);p.oval(x,y,7,6,cap);p.oval(x,y,5,4,brick);
  // Fallen flags left nails, straw and sparse grass up against the parapets.
  for(let i=0;i<165;i++){
    const px=Math.floor(366*r()),py=i%2?65+Math.floor(29*r()*r()):285-Math.floor(12*r()*r());
    p.oval(px,py,2+Math.floor(r()*5),1,lichen);
    p.rect(px-1,py-1,2,1,i%5?stone:cap);
    if(i%4===0){
      p.line(px-3,py-3,px,py,granite);p.line(px-2,py-3,px,py,stone);
      p.line(px+1,py-4,px,py,moss);p.line(px+3,py-3,px+1,py,lichen);
    }
  }
  for(const [u,v] of [[55,65],[255,63],[355,65],[369,287],[146,290],[22,291]]) {
    p.oval(u,v-1,15,4,granite);p.oval(u,v-1,9,3,moss);
    for(let j=0;j<5;j++){
      const dx=u+Math.round(r()*24)-12;
      p.oval(dx,v-1,3,2,lichen); p.rect(dx,v-3,3,1,'#819e62');
    }
  }
  return inkCanvas(p.canvas);
}

export const sconces=[[62,62],[249,62],[302,62],[387,105],[386,263],[156,295],[343,295]] as const;
export function wallFire(frame:number,open:boolean){
  const p=new Pixels(24,37);
  p.oval(12,34,10,2,ink);
  p.rect(8,21,8,14,night);p.rect(9,21,6,12,rock);p.rect(9,21,2,12,ash);p.rect(11,24,2,7,shade);
  p.rect(5,31,14,3,night);p.rect(6,31,12,1,edge);
  p.rect(6,18,12,6,night);p.rect(4,15,16,6,ink);p.rect(4,16,16,1,bronze);
  p.rect(7,20,10,1,copper);p.rect(9,22,6,1,bronze);p.rect(6,14,12,2,beam);
  const pos=open?mint:gold,hue=open?'#77b8b3':orange,hot=open?jade:flame;
  for(let i=0;i<4;i++){
    const x=7+i*3,h=[8,5,10,7,4,6][(i*3+frame)%6],d=(frame+i)%3;
    p.poly([[x-1,15],[x+1,16-h],[x+2+d,13-h],[x+3,14]],hot);
    p.line(x+1,15,x+d,17-h,hue);p.line(x,15,x+1,18-h,pos);
    p.rect(x,16,2,2,hue);
  }
  p.rect(10,13,4,3,pos);p.rect(11,12,2,3,white);
  if(frame<4)p.rect(9+frame,5-frame,1,2,pos);
  if(frame%3)p.rect(16+frame,6+frame,1,1,hue);
  return inkCanvas(p.canvas);
}

// Add a timber bell chamber above the existing portcullis. It keeps the
// existing arch width, approach and foot position used by the cutaway.
export function watchHouse(arch:HTMLCanvasElement,open:boolean) {
  const p=new Pixels(74,103);
  p.ctx.drawImage(arch,0,35);
  const sign=open?mint:gold;
  for(const x of [13,61]) {
    p.rect(x-1,26,3,30,night);p.rect(x,26,1,30,bronze);
    p.poly([[x+1,27],[x+9,27],[x+7,32],[x+8,37],[x+1,38]],open?pine:wine);
    p.rect(x+1,27,6,2,open?jade:red);p.rect(x+3,30,2,4,sign);
  }
  p.rect(21,25,32,21,night);p.rect(23,26,28,16,beam);
  p.rect(23,37,28,2,copper);
  for(const u of [24,35,46]) {
    p.rect(u-1,28,5,12,night);p.rect(u,28,3,9,open?pond:beam);
    p.rect(u+1,29,1,7,sign);p.rect(u+1,31,1,2,white);
  }
  for(const x of [20,29,43,51]){p.rect(x,27,3,15,night);p.rect(x,27,1,13,copper);}
  p.rect(18,40,38,5,night);p.rect(19,40,35,2,iron);p.rect(18,40,38,1,edge);
  for(let y=0;y<=20;y++) {
    const u=4+Math.round(19*(y/20)**1.3);
    p.rect(37-u,8+y,u*2+1,1,night);
    p.rect(38-u,8+y,u-1,1,y%4?pond:blue);
    p.rect(37,8+y,u-1,1,y%4?blue:midnight);
    if(y%4===2)p.rect(38-u,8+y,u-1,1,jade);
    p.rect(38-u,8+y,1,1,'#77b8b3');
  }
  p.rect(12,28,51,4,night);p.rect(12,28,51,1,copper);p.rect(14,30,45,1,beam);
  p.rect(36,1,2,11,night);p.rect(37,3,1,9,bronze);p.rect(35,0,4,3,sign);
  p.line(37,10,37,28,copper);p.line(38,11,38,29,beam);
  p.rect(34,24,7,7,night);p.rect(35,23,5,6,copper);p.rect(36,24,3,4,sign);p.rect(37,24,1,2,white);
  return inkCanvas(p.canvas);
}
