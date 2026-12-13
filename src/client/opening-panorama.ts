import {Pixels,random,type XY} from './pixels';

type Brush = Pixels;
const deep='#171c33',wood='#4b2b38',copper='#af5747',coal='#34243a',leaf='#233b43',honey='#ffd583',lit='#fff5be';
const rand=(r:()=>number,min:number,max:number)=>Math.floor(min+r()*(max-min+1));

function pine(p:Brush,x:number,y:number,h:number,shadow:string,light:string) {
  const w=h*.17;
  p.rect(x-1,y-h,2,h,shadow);
  for(let i=0;i<4;i++){
    const top=y-h+i*h*.173,base=top+h*.33,span=w*(.48+i*.22);
    p.poly([[x,top],[x-span,base],[x-1,base-2],[x+span,base]],shadow);
    p.line(x,top,x+span*.84,base-2,light);
    if(h>22) {
      p.line(x-span-1,base+1,x-span*.38,base-3,shadow);
      p.line(x+span*.23,base-3,x+span,base-1,light);
    }
  }
}

function sky(p:Brush,w:number,h:number,sun:XY,r:()=>number) {
  const [sx,sy]=sun;
  const ramp=['#11172f','#161e3d','#1c284a','#243154','#2c395f','#384269','#474b74','#5f5681',
    '#785e86','#97698b','#b67485','#d7807b','#eb9077','#f7a975','#ffd68a','#ffe7b3'];
  // Discrete steps without the regular dotted seams that appear when the sky is scaled up.
  const bands=ramp.flatMap((color,i)=>{
    const next=ramp[i+1] ?? color;
    const value=(s:string,k:number)=>parseInt(s.slice(k,k+2),16);
    const mid=[1,3,5].map(k=>Math.round((value(color,k)+value(next,k))/2));
    return [color,'rgb('+mid.join(',')+')'];
  });
  bands.forEach((color,i)=>p.rect(0,Math.floor(h*.59*i/bands.length),w,Math.ceil(h*.59/bands.length)+1,color));
  for(let i=0;i<Math.round(w*.28);i++){
    const x=rand(r,0,w),y=rand(r,0,h*.36);
    p.rect(x,y,1,1,r()<.31?'#d6baa9':'#64658b');
    if(r()<.056 && Math.abs(x-w*.5)>w*.34) {
      p.line(x-1,y,x+1,y,'#ae98ab');p.line(x,y-1,x,y+1,'#ae98ab');p.rect(x,y,1,1,lit);
    }
  }
  for(const [radius,color] of [[43,'#ffc08440'],[33,'#ffd87157'],[24,'#ffde8055'],[18,'#ffec98'],[16,lit]] as const)
    p.oval(sx,sy,radius,radius,color);
  for(let i=0;i<22;i++) {
    const x=rand(r,-50,w-8),y=rand(r,h*.31,h*.556),width=rand(r,12,70);
    const l=y>h*.45?'#f19973':y>h*.385?'#c9757e':'#915f81';
    for(let k=0;k<6;k++) {
      const j=r(),len=Math.floor(width*(.13+.21*r()));
      p.oval(x+width*j,y-Math.sin(j*Math.PI)*2,len,1+Math.floor(r()*3),l);
    }
    p.rect(x-4,y+1,width+8,1,l);
    p.rect(x+width*.11,y+2,width*.64,1,y>h*.45?'#ffcc83':'#ef8d7d');
    p.rect(x+width*.75,y+4,width*.38,1,l);
  }
  for(let i=0;i<3;i++) {
    const far=['#997287','#655782','#3e4766'][i],light=['#d18a83','#ad7285','#665973'][i];
    const row=h*(.59+i*.035);
    p.rect(0,row,w,h-row,far);
    for(let x=-12;x<w+45;x+=rand(r,29,55)){
      const y=row-rand(r,12,36)-Math.abs(x-w*.43)*.093;
      const sign=x<sx?1:-1;
      const f=(a:number,b:number):XY=>[x+a*sign,y+b];
      p.poly([f(-60,48),f(-18,16),f(-13,14),f(-5,5),f(-3,5),f(0,0),f(8,7),f(14,9),
        f(32,26),f(39,27),[x+76*sign,row+5],[x-56*sign,row+6]],far);
      p.poly([f(0,0),f(8,7),f(14,9),f(32,26),f(22,20),f(20,22),f(10,12),f(12,17),f(4,9),f(5,13)],light);
      if(i<2)p.poly([f(-7,9),f(0,0),f(6,5),f(1,4),f(2,8),f(-2,5)],i===0?'#ffd198':'#d6918c');
    }
  }
  for(let x=0;x<w;x+=3) pine(p,x,h*.68,rand(r,7,17),'#313b57','#564e68');
}

// The towers sit on opposite banks. Both the road and its reflection lead back to the traveller.
function keep(p:Brush,x:number,y:number,r:()=>number) {
  const wall=(cx:number,w:number,h:number)=>{
    const left=cx-Math.floor(w/2),top=y-h;
    p.rect(left-1,top,w+2,h,deep);p.rect(left,top,w,h,'#43415a');
    p.rect(left,top,Math.ceil(w*.3),h,'#866175');
    for(let i=0;i<h*w*.053;i++) {
      const u=rand(r,0,w-4);
      p.rect(left+u,top+rand(r,2,h-3),3,1,u<w*.3?'#ac766c':'#514861');
    }
    p.rect(left,top,w,2,'#765669');
    p.rect(left,top+3,w,1,'#282c4c');
    p.rect(left,top,1,h,'#c18068');
    p.rect(left-1,top-2,w+2,2,'#493d5a');
    for(let b=0;b<w;b+=5) {
      p.rect(left+b,top-5,3,4,'#4a4057');
      p.rect(left+b,top-5,3,1,'#d59374');p.rect(left+b,top-4,1,2,'#845569');
    }
  };
  wall(x+5,19,42);
  for(const dx of [-1,4,9])p.rect(x+dx,y-35,2,4,dx===4?honey:'#292643');
  wall(x,61,16);wall(x,25,23);
  p.oval(x,y-9,7,8,'#9d706d');p.rect(x-7,y-9,15,9,'#96666a');
  p.oval(x,y-9,6,7,'#221e37');p.rect(x-6,y-9,13,9,'#221e37');
  p.oval(x+2,y-5,3,4,'#9c5856');p.rect(x-1,y-5,7,5,'#e59b65');
  for(const side of [-1,1]) {
    const cx=x+side*18,h=side<0?31:36;
    wall(cx,13,h);p.rect(cx-1,y-h+9,2,6,'#28233e');
    p.rect(cx-1,y-h+9,1,4,honey);
    p.rect(cx-3,y-14,6,8,'#972f4c');
    p.rect(cx-3,y-14,1,10,'#d94b44');
    p.poly([[cx-3,y-7],[cx+3,y-7],[cx,y-3]],'#972f4c');
    p.oval(cx,y-10,1,1,honey);
  }
  p.rect(x+4,y-62,1,17,deep);p.rect(x+4,y-63,1,2,lit);
}

function inn(p:Brush,x:number,y:number,high:boolean,r:()=>number) {
  const w=high?31:25,h=high?17:12;
  p.rect(x-1,y-h-1,w+2,h+1,coal);p.rect(x,y-h,w,h,'#985044');
  p.rect(x+4,y-h,w-5,h-2,'#cc7e52');
  for(let i=3;i<w;i+=6) {
    p.rect(x+i-1,y-h,1,h,wood);p.rect(x+i,y-h+4,5,7,wood);
    p.rect(x+i+1,y-h+5,3,4,i===9&&!high?'#684049':honey);
    p.rect(x+i+2,y-h+5,1,4,'#e78a4d');
  }
  p.rect(x-2,y-h-1,w+4,3,coal);
  if(high){p.rect(x+6,y-h-17,4,9,wood);p.rect(x+5,y-h-18,6,3,'#753f42');}
  for(let i=0;i<12;i++) {
    const k=Math.floor(i*.75),left=x-4+k,span=w+8-2*k;
    p.rect(left,y-h-2-i,span,1,i%4===0?'#693446':high?copper:'#684359');
    p.rect(left,y-h-2-i,2,1,coal);p.rect(left+span-2,y-h-2-i,2,1,'#ff9d59');
    if(i%3===0)p.rect(left+rand(r,2,span-6),y-h-2-i,3,1,'#d87247');
  }
  p.rect(x+3,y-h-14,w-6,1,'#ffbd71');
  if(!high) return;
  p.poly([[x+12,y-h+2],[x+24,y-h-12],[x+36,y-h+2]],coal);
  p.rect(x+16,y-h,15,h,'#653543');p.rect(x+17,y-h+2,12,h-3,'#9b5045');
  p.poly([[x+15,y-h],[x+24,y-h-10],[x+33,y-h]],'#bb694d');
  p.line(x+24,y-h-12,x+36,y-h+1,'#ffab68');
  p.rect(x+22,y-h-5,4,6,wood);p.rect(x+23,y-h-4,2,4,honey);
  p.rect(x+20,y-12,8,12,wood);p.rect(x+22,y-10,4,10,'#f69a4b');
  p.rect(x+22,y-9,3,9,lit);
  p.rect(x+17,y-15,13,2,coal);
  p.rect(x+18,y-2,12,1,'#dd9162');
  p.rect(x+31,y-10,7,1,coal);
  p.rect(x+35,y-9,3,5,wood);p.rect(x+36,y-8,2,3,honey);
}

function valley(w:number,h:number) {
  const r=random(672),p=new Pixels(w,h),sun:XY=[Math.round(w*.39),Math.round(.505*h)];
  const cx=Math.round(w*.766),gate=Math.round(h*.595),water=Math.round(h*.663);
  const home=Math.round(.208*w),door=Math.round(h*.768);
  sky(p,w,h,sun,r);
  p.rect(0,water,w,h-water,'#595e81');
  for(let k=0;k<Math.floor(w*.9);k++){
    const x=rand(r,0,w),y=rand(r,water,h*.8);
    p.rect(x,y,rand(r,3,13),1,r()<.44?'#4b5577':'#81708b');
  }
  for(let k=0;k<60;k++) {
    const x=rand(r,-22,22);
    p.rect(sun[0]+x,rand(r,water,h*.79),rand(r,2,14),1,Math.abs(x)<7?'#ffda86':r()<.41?'#f4a269':'#ce7b71');
  }
  keep(p,cx,gate,r);
  const bank:XY[]=[[cx-34,gate-2],[cx+42,gate-1],[w,gate-21],[w,h],[w*.61,h*.84],[w*.54,h*.77],[w*.58,water+7],
    [cx-43,water-8],[cx-50,gate+6]];
  p.poly(bank,'#393b50');
  for(let i=0;i<56;i++){
    const x=rand(r,cx-32,w),y=rand(r,gate,water);
    p.rect(x,y,rand(r,3,12),rand(r,1,5),r()<.55?'#4d485b':'#292e45');
  }
  for(let x=cx+32;x<w+21;x+=5)pine(p,x,gate+9,rand(r,25,69),'#26344c','#534b59');
  for(let k=0;k<25;k++)pine(p,cx+rand(r,-51,-26),gate+7,rand(r,5,19),'#2d334a','#745761');
  // Far causeway and the road down to the little bridge.
  const br=Math.round(w*.488),by=water+Math.round(h*.063);
  const way:XY[]=[[cx-4,gate-1],[cx+6,gate-1],[cx,gate+6],[cx-25,gate+10],[cx-5,gate+17],
    [cx-12,gate+22],[br+25,by+2],[br+18,by-4],[cx-34,gate+19],[cx-27,gate+16],
    [cx-39,gate+10],[cx-31,gate+6],[cx-11,gate+4]];
  p.poly(way,'#bf7860');
  p.line(br+27,by-4,cx-27,gate+18,'#ffd183');
  for(let i=0;i<8;i++)pine(p,rand(r,cx-18,w),by+5,rand(r,8,33),leaf,'#715662');
  p.poly([[0,water-23],[home+10,water-6],[home+27,water+5],[br-42,by-3],[br-25,by+8],
    [br-39,by+17],[br-18,h],[0,h]],'#423c51');
  for(let x=0;x<home+39;x+=5)pine(p,x,door-10,rand(r,22,60),'#252d48','#6c505b');
  p.oval(home,door-8,home+23,13,'#7e5557');
  p.oval(home,door-9,home+8,11,'#a46558');
  for(let i=0;i<12;i++)pine(p,rand(r,12,home+34),door-6,rand(r,10,33),'#2e3246','#694853');
  // Lamp-lit wooden crossing. The deep piers have broken reflections.
  for(let i=-40;i<=36;i+=9){
    p.rect(br+i,by-6,2,15,deep);p.rect(br+i,by-6,1,12,copper);
    p.rect(br+i,by+10,4,1,'#bf7b66');
  }
  for(let i=-40;i<=40;i++) {
    const y=by+Math.floor(i*i/290)-6;
    p.rect(br+i,y,1,3,coal);p.rect(br+i,y,1,1,i%6===0?'#9c5853':'#f3ac6a');
    p.rect(br+i,y-4,1,1,'#572f42');
  }
  p.poly([[home+23,door-8],[br-40,by-2],[br-37,by+2],[home+50,door-4],[home+54,door-2],[home+26,door+1]],'#e39969');
  p.line(home+36,door-7,br-38,by-2,'#ffcc7d');
  for(const sign of [-1,1]) {
    const x=br+38*sign;
    p.rect(x-1,by-12,2,18,wood);p.rect(x-2,by-13,5,1,deep);
    p.rect(x-2,by-11,4,6,'#914348');p.rect(x-1,by-10,2,4,lit);
    p.oval(x,by-8,6,6,'#ffb75d36');
    p.rect(x,by+5,1,2,copper);
  }
  inn(p,home-31,door-7,false,r);
  inn(p,home,door,true,r);
  for(let i=0;i<80;i++) {
    const x=br+rand(r,-22,28),y=by+rand(r,9,32);
    p.rect(x,y,rand(r,2,6),1,r()<.65?'#61516a':'#3d4259');
  }
  for(let x=0;x<w;x++){
    const edge=Math.round(h*(.847-.12*Math.abs(2*x/w-1)) + Math.sin(x*.043)*3);
    p.rect(x,edge,1,h-edge,'#172433');
    p.rect(x,edge,1,3,'#885055');p.rect(x,edge+3,1,h*.022,'#433b4b');
    if(r()<.4)p.rect(x,edge-rand(r,1,4),1,4,'#443342');
  }
  for(let x=-15;x<w*.137;x+=11)pine(p,x,h*.88,rand(r,47,100),'#142639','#4f3e50');
  for(let x=w*.716;x<w+24;x+=9)pine(p,x,h*(.86-.19*(x/w-.76)),rand(r,28,91),'#132537','#493f50');
  for(let side of [0,1]) for(let i=0;i<5;i++)
    pine(p,side*w+(side?-1:1)*rand(r,0,Math.ceil(w*.067)),h*.925,rand(r,h*.36,h*.58),'#101b2d','#263047');
  // Two different colour ridges keep the dark figure legible against the sky.
  const foot=Math.round(h*.92),tx=Math.round(w*.506);
  p.oval(tx,foot+16,Math.floor(w*.37),h*.165,'#1e2837');
  p.poly([[tx-49,foot-13],[tx-7,foot-21],[tx+25,foot-20],[tx+71,foot-9],[tx+15,foot-11],
    [tx+6,foot-6],[tx+21,foot+1],[tx+85,h],[tx-39,h],[tx-18,foot+5],[tx-20,foot-2],[tx-27,foot-11]],'#5f4549');
  p.poly([[tx-22,foot-11],[tx+39,foot-16],[tx+17,foot-10],[tx-5,foot-8],[tx+12,foot-2],[tx+9,foot+2],
    [tx-19,foot-4]],'#9d6053');
  for(let i=0;i<w*1.7;i++){
    const x=rand(r,0,w),y=rand(r,Math.round(h*.867),h+5);
    if(Math.abs(x-tx)<(y>foot?57:34))continue;
    const c=r()<.56?'#314045':'#111f31';
    p.line(x,y,x+rand(r,-3,3),y-rand(r,2,6),c);
    if(r()<.082)p.rect(x,y-6,2,2,r()<.38?'#bf6555':'#eaa964');
  }
  for(let i=0;i<94;i++){
    const x=tx+rand(r,-39,52),y=foot+rand(r,-14,Math.ceil(h*.08));
    if((x<tx-15 || x>tx+10) && y<foot+6)continue;
    const warm=r()>.55;
    p.rect(x,y,rand(r,1,4),1,warm?'#885451':'#443544');
    if(i%3===0)p.rect(x,y-1,2,1,warm?'#aa6958':'#6e4648');
  }
  // Wayside post and travel ribbons, silhouetted against the water.
  const post=tx-Math.round(w*.143),bottom=foot+1;
  p.rect(post-2,bottom-39,5,40,deep);p.rect(post+1,bottom-38,1,36,'#774348');
  p.rect(post-10,bottom-36,22,7,deep);
  p.poly([[post+12,bottom-36],[post+16,bottom-32],[post+12,bottom-28]],deep);
  p.rect(post-9,bottom-35,20,5,'#643b40');p.rect(post-9,bottom-36,20,1,'#e18950');
  p.line(post+2,bottom-33,post+9,bottom-33,honey);
  p.line(post+6,bottom-35,post+9,bottom-33,honey);p.line(post+6,bottom-31,post+9,bottom-33,honey);
  p.rect(post-10,bottom-33,3,1,'#b37454');
  p.rect(post-7,bottom-33,3,1,'#b37454');
  p.rect(post-3,bottom-26,7,2,copper);
  p.line(post-3,bottom-26,post-9,bottom-15,'#d05846');
  p.line(post-1,bottom-25,post-4,bottom-18,'#b73f45');
  return {p,tx,foot,cx,gate,water,home,door,sun};
}

const traveller=[
  '          xx        ',
  '       xxrhhxx      ',
  '     xxhhrrrrhxx    ',
  '    xhrrrrrrrrrhx   ',
  '   xhrhhrrrrrrrrhx  ',
  '   xhhhrrrrhhrrrhx  ',
  '  xrhhrhrhhhhrrrrx  ',
  '  xhhhhhhhhhhhrhhx  ',
  '   xhhhhhxhhhhhhx   ',
  '   xhhxxxxhhhxxx    ',
  '    xbxxxxxxyyax    ',
  '    xgllgggggbbx    ',
  '   xbggeeeeeebbx    ',
  '   xgexooooooxggx   ',
  '  xggxeaaaeaaxbgx   ',
  '  xgbxooaeaooxbbx   ',
  '  xbbxoeoeeooxbbx   ',
  '   xpxoaeoeaoxpx    ',
  '    xxeoooooexx     ',
  '     xxxxxxxbx      ',
  '     xbbxbxbbx      ',
  '     xbbxxxbbx      ',
  '     xoxxxxoox      ',
  '    xrrxx xrrxx     ',
  '    xxxxx xxxxx     '
];
const coat={x:deep,h:'#392233',r:'#613443',p:'#d7805a',o:'#733942',a:'#a75745',e:'#dd8552',y:'#ffd786',
  g:'#33726a',l:'#89a36b',b:'#20374b'};
const sheep=['   xxxx    ', '  xwwwwxxxx',' xwwwawwppx','xwwawwawxgx',' xwwwwwaxx ',' xaaawwax  ','  xxaxxx   ','  x x x    '];
function animate(p:Brush,scene:ReturnType<typeof valley>,time:number) {
  const {tx:x,foot:y,cx,gate,home,door,water,sun}=scene,t=time*.001;
  p.ctx.drawImage(scene.p.canvas,0,0);
  const wave=(n:number)=>Math.sin(t*4+n*.45);
  // This fragment of the royal pennant streams away from the gate.
  for(let i=0;i<22;i++) {
    const by=gate-61+wave(i)*1.5+i*.1;
    p.rect(cx+5+i,by,1,Math.max(2,9-i*.27),i<8?'#c64648':'#a63747');
    p.rect(cx+5+i,by,1,1,'#f06d48');
    if(i>12&&i<20)p.rect(cx+5+i,by+6,1,1,copper);
  }
  for(let i=0;i<9;i++) {
    const u=(t*.31+i/9)%1,ox=home+8+u*14+Math.sin(u*10)*2;
    p.oval(ox,door-37-u*24,1+u*5,1+u*2,u<.6?'#ffdbb453':'#deb1a937');
  }
  for(let i=0;i<6;i++){
    const ox=sun[0]-21+(t*10+i*7)%92,oy=sun[1]-15-Math.sin(i*.76)*8;
    const a=Math.round(wave(i*3)*2);
    p.line(ox-2,oy+a,ox,oy,wood);p.line(ox,oy,ox+2,oy+a,wood);
  }
  for(let i=0;i<11;i++){
    const k=Math.sin(t*3+i*7);
    p.rect(sun[0]+k*8+Math.sin(i*2)*7,water+2+i*1.6,3+2*k,1,i%2?lit:honey);
  }
  p.oval(x+1,y+1,15,2,deep);
  const sway=wave(.7);
  for(let i=0;i<17;i++) {
    const arm=y-13+Math.sin(i*.31+t*4)*1.35+i*.2;
    p.rect(x-5-i,arm,1,Math.max(1,4-.16*i),'#2d7c70');p.rect(x-5-i,arm,1,1,'#b4bd70');
  }
  p.stamp(traveller,coat,x-10,y-24);
  p.line(x-6,y-21,x-3,y-23,'#c1654d');
  p.line(x+8,y-10,x+7,y-1,coal);
  p.rect(x+8,y-10,3,2,wood);p.rect(x+10,y-9,1,3,wood);
  p.oval(x+10,y-5,6,7,'#ff904526');
  p.rect(x+8,y-7,5,6,coal);p.rect(x+9,y-6,3,4,'#ed803e');p.rect(x+10,y-6,1,3,lit);
  p.stamp(sheep,{x:deep,w:'#ffe9bc',a:'#c1846e',g:'#4b3943',p:'#cab386'},x+16,y-8);
  p.rect(x+15,y-5+sway,2,2,honey);
  for(let i=0;i<36;i++) {
    const ox=x*(1+Math.sin(9.33*i)) + Math.sin(t+i)*4,oy=y-7+Math.cos(i*5.16)*19+Math.sin(t+i*2)*5;
    if(Math.abs(ox-x)<28)continue;
    const a=Math.sin(i*11.18+t*3);
    if(a>.66)p.oval(ox,oy,2,2,'#ffd38430');
    if(a>0)p.rect(ox,oy,1,1,a>.66?lit:'#e19761');
  }
}

export function playPanorama(opening:HTMLElement) {
  const art = opening.querySelector<HTMLElement>('.opening-art');
  if(!art || !window.ResizeObserver) return;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let layer:ReturnType<typeof valley>|undefined,screen:Pixels|undefined;
  let request=0,paintedAt=-100;
  const draw=(t:number)=>{
    if(opening.hidden){observer.disconnect();art.replaceChildren();return;}
    const {clientWidth:w,clientHeight:h}=opening;
    if(w<2||h<2)return;
    const scale=Math.max(1,Math.round(Math.min(w/390,h/241)));
    const cols=Math.max(314,Math.ceil(w/scale)),rows=Math.max(201,Math.ceil(h/scale));
    if(!screen || screen.canvas.width!==cols || screen.canvas.height!==rows) {
      screen=new Pixels(cols,rows);
      screen.canvas.style.width=cols*scale+'px';
      screen.canvas.style.height=rows*scale+'px';
      layer=valley(cols,rows);
      art.replaceChildren(screen.canvas);
      paintedAt=-100;
    }
    if(layer && t-paintedAt>=82) {animate(screen,layer,t);paintedAt=t;}
    if(!reduced.matches)request=requestAnimationFrame(draw);
  };
  const observer=new ResizeObserver(()=>{cancelAnimationFrame(request);paintedAt=-100;draw(performance.now());});
  observer.observe(opening);
  draw(0);
}
