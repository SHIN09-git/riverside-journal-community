import type {InnCrest} from '../contracts/whitebriar';
import {Pixels,noise} from './pixels';

// The same weave and device hang beside the inn door the following morning.
const devices:Record<InnCrest,[string,string,string[]]>={
  skiff:['#1e3542','#407787',[
    '.....o.....','....oo.....','...ooo.o...','..oooo.oo..','.ooooo.ooo.','.....o.....','oooooo.oooo',
    '.opppppppo.','..ooooooo..','pp..pp..pp.','..pp..pp..p']],
  wheat:['#722438','#cf5142',[
    '.....o.....','....ooo....','.oo.ooo.oo.','.ooo.o.ooo.','..ooooooo..','.o...o...o.',
    '.ooo.o.ooo.','..ooooooo..','.....o.....','..pp.oppp..','....ooo....']],
  bells:['#205343','#318044',[
    '....ooo....','...o...o...','..o.....o..','.ooo...ooo.','.opo...opo.','ooopo.ooopo',
    'ooooo.ooooo','..p.....p..','...........','....ppp....','.....p.....']],
  lamb:['#503332','#906043',[
    '..oo...oo..','.oooo.oooo.','oo..ooo..oo','o.oo...oo.o','o.o.ooo.o.o','.oo.ooo.oo.',
    '...ooooo...','...opopo...','....ooo....','.....o.....','.....p.....']],
  star:['#302336','#784663',[
    '.....o.....','.p...o...p.','....ooo....','....opo....','..oopppoo..','ooopppppooo',
    '..oopppoo..','....opo....','....ooo....','.p...o...p.','.....o.....']],
  fern:['#1b3534','#246545',[
    '......oooo.','.....ooooo.','.....o.oo..','.oo..o.....','.ooooo.ooo.','..oooo.ooo.',
    '.....oooo..','.ooo.o.....','..oooo.pp..','.....oo....','.....o.....']]
};
export function pennant(crest:InnCrest) {
  const p=new Pixels(17,24),[base,thread,rows]=devices[crest];
  p.rect(0,1,17,3,'#34232c');p.rect(0,1,17,1,'#f6b44f');
  p.rect(3,0,2,4,'#e89963');p.rect(12,0,2,4,'#e89963');
  for(let x=1;x<16;x++){
    const h=19-Math.floor(Math.abs(x-8)*.58);
    p.rect(x,3,1,h+2,'#231927');p.rect(x,3,1,h,'#f6b44f');
    if(x!==1 && x!==15)p.rect(x,3,1,h-1,base);
    p.rect(x,4,1,1,'#ffda76');p.rect(x,5,1,1,thread);
    if(x%4===2)p.rect(x,h+1,1,1,thread);
  }
  p.stamp(rows,{o:'#ffda76',p:thread},3,7);
  p.rect(8,22,1,2,'#ffda76');
  return p.canvas;
}

const ink='#170f21',dark='#231927',plum='#302336',wall='#34232c',mahogany='#492929',oak='#633634',
  cherry='#914b39',amber='#e89963',sun='#f6b44f',gold='#ffda76',milk='#fff5da';
function plank(p:Pixels,x:number,y:number,w:number) {
  p.rect(x,y,w,5,ink);p.rect(x,y,w,3,oak);p.rect(x,y,w,1,'#af6145');
  for(let i=2;i<w-2;i+=9)p.rect(x+i,y+2,4,1,mahogany);
}

function windowLight(p:Pixels,t:number) {
  p.rect(191,4,89,59,ink);p.rect(194,6,83,55,'#142533');
  for(const [y,c] of [[15,'#1e3542'],[23,'#284758'],[28,'#365769'],[33,'#407787'],[41,'#59909b']] as const)
    p.rect(194,y,83,60-y,c);
  for(let i=0;i<16;i++){
    const x=197+(i*29)%75,y=9+(i*17)%21;
    p.rect(x,y,1,1,(i+t)%6===1?milk:'#77b8b3');
  }
  p.oval(247,18,10,10,'#365769');p.oval(247,18,8,8,'#77b8b3');
  p.oval(247,18,7,7,'#c2e4d1');p.oval(246,18,6,6,'#ffedbf');
  p.rect(241,20,3,1,'#c2e4d1');p.rect(248,14,2,2,'#f0d8a4');p.rect(250,18,2,1,'#f0d8a4');
  p.rect(249,22,15,1,'#a0cdbe');p.rect(255,21,13,1,'#77b8b3');
  p.poly([[195,33],[211,24],[224,33],[234,28],[249,39],[267,25],[276,28],[276,59],[195,59]],'#284758');
  p.poly([[195,31],[222,45],[252,38],[268,32],[276,34],[276,60],[195,60]],'#1e3542');
  p.rect(196,47,80,13,'#365769');p.rect(196,47,80,1,'#59909b');
  for(let i=0;i<5;i++)p.rect(241+(i*3+t%3)%11,48+i*2,3+(i+t)%4,1,i%2?'#77b8b3':'#59909b');
  for(const [x,y] of [[206,35],[211,40],[216,33],[234,41],[260,32],[265,28],[271,30]]) {
    p.poly([[x-6,49],[x,y],[x+6,49]],'#142533');
  }
  for(const [x,y] of [[218,41],[227,37],[255,40],[265,38]]) {
    p.rect(x,y,9,48-y,'#142533');p.poly([[x-2,y+1],[x+4,y-6],[x+11,y+1]],'#142533');
    p.line(x-2,y,x+4,y-6,'#59909b');p.rect(x+6,y-4,2,4,'#142533');
    p.rect(x+3,y+2,2,2,(x+t)%9?sun:gold);
  }
  for(const x of [195,231,271]) {
    p.rect(x,6,4,54,ink);p.rect(x+1,6,1,54,'#365769');p.rect(x+3,6,1,54,'#503332');
  }
  p.rect(197,26,78,3,ink);p.rect(197,26,78,1,'#365769');
  for(const side of [0,1]){
    for(let y=6;y<=59;y++){
      const width=y<42?8+Math.floor(((41-y)/10)**2):8+Math.floor((y-42)*.3);
      for(let x=0;x<width;x++){
        const c=x===width-1?'#77b8b3':x===width-2?'#407787':
          y>39 && y<44?'#c78054':['#205343','#1b3534','#142533','#1b3534'][Math.floor(6*x/width)%4];
        p.rect(side?277-x:193+x,y,1,1,c);
      }
    }
  }
  plank(p,189,59,92);
}

// Stone arch. Keep the light change confined to a few bricks and embers.
function fire(p:Pixels,t:number){
  p.rect(4,0,81,76,ink);
  for(let row=0;row<10;row++){
    for(let x=7-row%2*8;x<83;x+=16){
      const left=Math.max(x,6),y=row*7,w=Math.min(x+15,83)-left;
      const c=noise(x,row,72);
      p.rect(left,y,w,6,c<.3?plum:c<.6?'#423043':'#503332');
      p.rect(left,y,w-1,1,'#5e403a');
      if(c<.25)p.rect(left+2,y+1,1,2,plum);
    }
  }
  p.rect(15,32,59,40,mahogany);p.oval(44,54,28,23,'#7c4036');
  p.rect(19,52,51,19,ink);p.oval(44,54,25,19,ink);
  p.rect(22,51,46,20,mahogany);p.oval(44,54,22,16,mahogany);
  for(let i=0;i<9;i++) {
    const a=i*Math.PI/9,b=a+Math.PI/10;
    const pt=(r:number,d:number):[number,number]=>[44+Math.cos(d)*r,54-Math.sin(d)*r*.75];
    p.poly([pt(25,a),pt(33,a),pt(33,b),pt(25,b)],i%2?'#775140':'#906043');
    p.line(...pt(25,a),...pt(25,b),'#c78054');
  }
  for(const x of [11,70])for(let j=0;j<3;j++){
    p.rect(x,53+6*j,9,5,'#775140');p.rect(x,53+6*j,9,1,'#906043');
    p.rect(x===11?19:70,53+6*j,1,5,amber);
  }
  p.oval(44,61,22,14,'#7c4036');p.oval(44,64,21,12,'#a33740');
  p.oval(44,64,19,10,'#cf5142');
  for(let j=0;j<5;j++){
    const x=29+j*7,cycle=Math.sin((t+j*3)*Math.PI/6);
    const h=Math.round([10,17,23,12,14][j]+[3,2,6,4,3][j]*cycle);
    for(let i=0;i<h;i++){
      const cx=x+Math.sin((t+j*4)*Math.PI/6+i*.39)*i*.2;
      const dx=Math.floor(5*(1-i/h));
      p.rect(cx-dx,65-i,1+dx*2,1,i>h*.76?'#f39030':'#f6b44f');
      if(dx>0)p.rect(cx-dx+1,65-i,dx*2-1,1,i<h*.46?milk:gold);
    }
  }
  for(let j=0;j<10;j++){
    const a=(t+j*5)%12;p.rect(29+j*3+(a%4),61-a*2,1,1,a<8?gold:'#e67547');
  }
  for(const [x,y] of [[25,64],[44,65],[34,61]]) {
    p.rect(x,y,16,6,wall);p.rect(x,y,16,1,'#f39030');p.rect(x+4,y+3,10,1,cherry);
    p.oval(x,y+3,3,3,oak);p.oval(x,y+3,2,2,'#e67547');p.rect(x,y+3,1,1,mahogany);
  }
  p.rect(5,70,79,7,ink);p.rect(6,70,77,5,'#775140');p.rect(7,70,73,1,'#c78054');
  p.rect(28,70,31,1,sun);
  for(const x of [22,37,54,72])p.rect(x,71,1,4,wall);
  p.rect(9,28,72,3,dark);plank(p,1,24,87);
  p.rect(5,24,77,1,'#c78054');
}
function pottery(p:Pixels,x:number,y:number,h:number,c:string,shine:string){
  p.oval(x,y-4,4,4,ink);p.oval(x,y-4,3,3,c);p.rect(x-2,y-h,5,h-3,c);p.rect(x-3,y-h,7,2,c);
  p.rect(x-1,y-h,4,1,shine);p.rect(x-2,y-5,1,3,shine);p.rect(x-2,y-1,5,1,wall);
}
function candle(p:Pixels,x:number,y:number,t:number){
  p.rect(x-4,y-2,9,2,'#c78054');p.rect(x-2,y-7,4,6,'#f0d8a4');p.rect(x,y-7,1,5,milk);
  p.oval(x,y-10,2,3,'#f39030');p.rect(x-1,y-11,2,3,milk);
  p.rect(x+Math.round(Math.sin(t*Math.PI/6)),y-13,1,3,gold);
}
function room(t:number){
  const p=new Pixels(288,96);
  p.rect(0,0,288,96,ink);
  for(let i=0;i<11;i++){
    const y=i*7;
    p.rect(73,y,215,6,i%2?wall:mahogany);p.rect(73,y,215,1,'#503332');
    for(let j=0;j<14;j++)p.rect(75+(j*57+i*5)%201,y+2+j%3,3+j%6,1,j%2?oak:dark);
  }
  for(let row=0;row<6;row++){
    const y=70+row*5;
    for(let i=-1;i<7;i++){
      const x=i*46+row%2*21;
      p.rect(x,y,45,4,x<90?oak:wall);p.rect(x+1,y,44,1,x<90?'#af6145':'#5e403a');
      p.rect(x+6,y+2,13+row,1,mahogany);p.rect(x+38,y+1,1,1,dark);
    }
  }
  windowLight(p,t);fire(p,t);
  for(const x of [0,85,180,279]){
    p.rect(x,0,9,71,ink);p.rect(x+1,0,6,70,wall);p.rect(x+1,0,1,70,x>178?'#775140':cherry);
    p.rect(x+3,10,1,38,mahogany);p.rect(x,60,9,3,plum);
    p.rect(x,11,9,3,dark);p.rect(x+2,12,1,1,amber);
  }
  plank(p,0,1,288);
  p.rect(96,10,43,29,ink);plank(p,94,22,47);plank(p,94,38,47);
  for(const [x,y] of [[104,22],[113,22],[131,22],[101,38],[134,38],[69,24],[18,24],[208,59]]){
    pottery(p,x,y,8+x%6,x%2?'#246545':'#284758',x%2?'#819e62':'#59909b');
  }
  for(let i=0;i<3;i++){p.rect(111+i,36-i*3,15-i*2,2,'#c6a27a');p.rect(112+i,36-i*3,13-i*2,1,'#ffedbf');}
  candle(p,31,24,t);candle(p,256,59,t+3);
  for(const [x,y] of [[48,16],[56,11],[24,14],[265,51]]) {
    p.line(x,y-8,x,y,oak);
    for(let i=0;i<5;i++) {
      const side=i%2===0?1:-1;
      p.line(x,y-i,x+side*4,y+3-i,i%2?'#507153':'#819e62');
      p.rect(x+side*3,y+2-i,2,2,i%2?'#a33740':'#e67547');
    }
  }
  // Handwoven rug and shadows.
  p.poly([[92,74],[205,74],[225,96],[71,96]],mahogany);
  p.poly([[97,75],[199,75],[218,95],[78,95]],'#722438');
  p.line(84,91,211,91,'#c78054');p.line(79,94,217,94,'#c78054');
  for(let x=87;x<212;x+=6)p.rect(x,92,3,2,'#cf5142');
  for(let x=94;x<207;x+=14)p.poly([[x,83],[x+5,86],[x,89],[x-5,86]],'#a33740');
  return p;
}

function table(p:Pixels,t:number){
  const clothes={i:ink,h:mahogany,b:'#814d4b',o:cherry,a:amber,w:'#f0d8a4',l:'#ffedbf',
    s:'#f4bd93',d:'#d59074',r:'#98536a',v:'#722438',m:'#4d3054',g:'#318044',f:'#9bd65d',u:'#284758',j:'#407787',z:'#77b8b3'};
  p.oval(145,81,58,6,dark);
  for(const x of [92,178]){
    p.rect(x,66,21,5,ink);p.rect(x,66,21,2,'#906043');
    for(const j of [x+1,x+16]){
      p.rect(j,71,4,11,ink);p.rect(j+1,71,2,9,oak);
    }
    const post=x===92?x:x+18;
    p.rect(post,43,4,26,ink);p.rect(post,43,2,24,cherry);
    p.rect(post-1,42,6,3,oak);p.rect(post,42,4,1,amber);
  }
  const nod=Number(t===7||t===8);
  p.stamp([
    '.....iiiiiiiii....',
    '...iihbbbbbbbhii..',
    '..ihbooobbbbbbbhi.',
    '.ihboobbbbbbhbbbhi',
    '.ihbbbbbhbbhhbbhhi',
    'ihbbbbbhhhihhhhibi',
    'ihbbbhhiissihhii.i',
    'ihbbhhidssssiissi.',
    'ihbbhiiddsssssssi.',
    '.ihhhhhdsissssisi.',
    '..iihhhdsissssisi.',
    '....iiiddssddsssi.',
    '......idddsssssi..',
    '.....igiiidddii...',
    '....igfgiiiiii....',
    '...igfgfgffgugi...',
    '...iggffgggguui...',
    '...iuffgggguuui...',
    '...iuuiiggiiijii..',
    '...iuujisssiisssi.',
    '...ijjjissdiiiddi.',
    '....iuiiiiiiiiiii.',
    '....iuujjjjuui....',
    '....iujjjjujjii...',
    '....iuiiiuuuijji..',
    '........ijjiijji..',
    '........iuuiiuui..',
    '........ihhiihhi..',
    '........ihhhiihhi.',
    '........iiiiiiiii.'
  ],clothes,97,46+nod);
  if(t===9) {p.rect(106,55,1,1,'#f4bd93');p.rect(111,55,1,1,'#f4bd93');}
  p.stamp([
    '...............iiiiii..',
    '......iiiiiii.ihoobobi.',
    '....iioooooooihoobbbbhi',
    '...iobboooooooihbbbhhhi',
    '..ioboaaoooobbbihhhhhi.',
    '..ioooobbbbhbbbihhiii..',
    '.iooobbhhhhhhbbbhi.....',
    '.iobbhhidsddhhhbhhi....',
    '.ibhhdsssssddhhhbhhi...',
    '.iidslssssssssdhbhhi...',
    '..isssssssddssdihhhi...',
    '..ississssisssdddihhi..',
    '..ississssisssdsdihhi..',
    '..isdssssdssddddiihi...',
    '...isssssosssssiiih....',
    '....iddssssssdiivvii...',
    '......iiddsdiwwivvrvi..',
    '.....iwriiiiwwwwrvvvi..',
    '....ivwllwwlwwwwrvvvi..',
    '....irwlwllwwwwwmvvvi..',
    '....imwlwwwwwwwwivvvi..',
    '...iiiwlwwwwiwiivrvi...',
    '..issiwlwwwisssivvmi...',
    '..iddiwwwwwiddhimmi....',
    '..iiilwwwwwiiiiiwwi....',
    '....iwwwwwwwwwwwwwi....',
    '....illwwwwwwwwwwwi....',
    '....iwllllllllllwwi....',
    '....iimmmmmmmmmmmii....',
    '......ihhhi.ihhhi......',
    '.....ihhhhiihhhhi......',
    '.....iiiiiiiiiiii......',
  ],clothes,168,42);
  if(t===3||t===4){
    p.rect(173,53,1,2,'#f4bd93');p.rect(178,53,1,2,'#f4bd93');
    for(const x of [172,177]){p.rect(x,54,3,1,oak);p.rect(x+1,53,1,1,oak);}
  }
  for(const x of [117,162]) {
    p.rect(x,69,7,16,ink);p.rect(x+1,69,4,14,oak);p.rect(x+1,69,1,14,'#af6145');
    p.rect(x,75,7,2,mahogany);p.rect(x-1,81,9,3,mahogany);p.rect(x-1,81,9,1,'#906043');
  }
  p.rect(124,76,38,3,mahogany);p.rect(124,76,38,1,oak);
  p.poly([[118,60],[169,60],[179,68],[107,68]],ink);
  p.poly([[119,61],[168,61],[177,68],[109,68]],'#906043');
  plank(p,107,67,72);p.rect(111,67,62,1,amber);
  p.poly([[132,61],[153,61],[155,68],[130,68]],'#cf5142');
  p.rect(130,67,25,7,'#a33740');p.rect(130,72,25,1,sun);
  for(let i=131;i<154;i+=4){
    p.rect(i,68,2,2,'#f0d8a4');p.rect(i,74,2,2,'#daba8d');
  }
  for(const x of [121,163]){
    p.oval(x,65,6,1,oak);p.rect(x-4,59,10,5,ink);p.rect(x-3,60,7,5,'#c6a27a');
    p.rect(x-3,60,6,1,milk);p.rect(x-2,61,1,3,'#ffedbf');p.rect(x+4,60,2,3,amber);
    for(let i=0;i<9;i++)p.rect(x+2*Math.sin(i*.7+t*Math.PI/6),58-i,1,1,i<4?'#f0d8a4':'#b97a88');
  }
  p.oval(143,64,11,2,'#f0d8a4');
  p.oval(143,62,8,3,'#b67257');p.oval(143,61,7,3,'#e89963');
  for(let i=0;i<3;i++)p.line(138+i*4,60,140+i*4,62,'#ffda76');
  candle(p,153,61,t+7);
}

function friends(p:Pixels,t:number,lamb:boolean){
  // Cat sunning its feet in the light; 栗米 tucks its nose under a foreleg.
  p.oval(57,87,19,3,dark);
  p.stamp([
    '.....i....i.............',
    '....iai..iai....iiiii...',
    '....iaaiiaaiiiiaaaaaooi.',
    '...iaaaaaaaaaoaaaaaooooi',
    '...iaooaaooaaooooaoaoooi',
    '...iaaaaaaaaaoaaoooooooi',
    '...iaiiwaaiiwaaaaaooooi.',
    '....iwwiwwwiaoooooaaai..',
    '..iwwwwwwwoowwaaaoooi...',
    '...iiiiiiiiiiiiiiiii....'
  ],{i:dark,a:amber,o:'#af6145',w:'#ffedbf'},41,78);
  p.oval(62,82,7,3+(t>6?1:0),'#af6145');p.oval(62,81,6,2,amber);
  p.line(68,83,73,86,cherry);p.rect(63,86,11,2,'#af6145');p.rect(63,86,3,1,milk);
  p.oval(246,85,34,5,dark);p.oval(246,82,31,4,'#633634');
  p.oval(246,80,29,4,'#c78054');p.oval(246,79,26,3,'#775140');
  if(lamb){
    p.oval(249,74,13,6,ink);p.oval(249,73,12,6+(t<5?1:0),'#f0d8a4');
    for(let j=0;j<4;j++)p.oval(241+j*5,70-j%2,4,3,'#ffedbf');
    p.oval(240,75,9,5,ink);p.oval(240,75,8,5,plum);
    p.oval(235,71,4,3,'#775140');p.oval(246,71,4,3,'#775140');
    p.oval(240,70,6,3,'#ffedbf');p.rect(234,75,4,1,ink);p.rect(242,75,4,1,ink);
    p.rect(239,77,2,1,'#b97a88');p.rect(249,77,3,3,sun);
  }else{
    p.rect(225,75,41,6,'#284758');p.oval(234,74,10,3,'#407787');
    p.oval(253,75,15,5,'#407787');p.rect(247,74,16,2,'#77b8b3');
    p.rect(250,71,3,10,'#77b8b3');p.rect(257,71,2,10,'#77b8b3');
  }
}
export function hearthPicture(crest?:InnCrest,frame=0,lamb=false){
  const t=frame%12,p=room(t);
  if(crest)p.ctx.drawImage(pennant(crest),147,8);
  else{
    p.rect(144,12,25,18,ink);p.rect(145,13,23,16,'#906043');
    p.rect(146,14,21,14,'#365769');p.oval(161,18,3,3,'#f6b44f');
    p.poly([[146,25],[152,18],[157,23],[162,21],[167,25],[167,28],[146,28]],'#1b3534');
    p.rect(146,25,21,3,'#407787');p.rect(159,26,5,1,'#a0cdbe');
  }
  table(p,t);friends(p,t,lamb);
  return p.canvas;
}
