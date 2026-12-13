import {Pixels,random} from './pixels';
import {vale,type TravelerBell} from '../contracts/moon-vale';

const ink='#231927',shade='#1e3542',brown='#775140',light='#d59074',jade='#407787',teal='#9dd6ce',honey='#ffda76',snow='#fff5da';
function smallBell(p:Pixels,x:number,y:number,cool:boolean,lit:boolean) {
  p.rect(x-1,y,3,10,ink);p.rect(x-3,y+1,7,6,ink);p.rect(x-4,y+5,9,3,ink);
  p.rect(x-2,y+2,5,4,cool?jade:'#c78054');
  p.rect(x-2,y+2,3,3,cool?teal:honey);
  p.rect(x-1,y+2,1,2,snow);
  p.rect(x-3,y+6,7,1,cool?teal:honey);
  p.rect(x,y+8,1,1,lit?snow:light);
  if(lit) {
    for(const a of [-1,1]) {
      p.rect(x+6*a,y+3,1,5,honey);p.rect(x+6*a-1,y+5,3,1,snow);
    }
  }
}
export function bellPost(cool:boolean,lit:boolean,trail=false) {
  const p=new Pixels(28,36);
  p.oval(14,33,11,2,shade);
  for(const x of trail?[14]:[6,21]) {
    p.rect(x-2,8,5,26,ink);p.rect(x-1,9,3,23,brown);p.rect(x-1,10,1,20,light);
    p.rect(x-3,30,7,4,ink);p.rect(x-2,30,5,2,'#695456');p.rect(x-2,30,3,1,'#b0a084');
    p.rect(x-2,24,5,2,cool?'#69bfc2':'#a33740');
  }
  p.rect(2,7,24,5,ink);p.rect(3,7,22,3,brown);p.rect(3,7,22,1,light);
  p.rect(13,10,1,6,ink);
  if(!trail) {
    p.poly([[1,8],[14,0],[27,8]],ink);
    p.poly([[4,7],[14,1],[24,7]],cool?'#407787':'#a33740');
    p.line(6,6,14,2,cool?teal:'#e89963');
    p.rect(13,4,2,3,honey);p.rect(12,5,4,1,snow);
  } else {
    p.rect(5,10,1,13,light);p.rect(22,11,1,9,light);
    p.stamp(['.kkkkkk.','kwwwwwwk','kwngnwwk','kwnnwwwk','kwwnwwwk','kwwwlllk','.kkkkkk.'],{k:ink,w:'#f0d8a4',n:brown,l:light,g:jade},3,20);
    p.rect(20,19,6,4,'#cf5142');p.rect(21,20,4,2,snow);
  }
  smallBell(p,13,14,cool,lit);
  return p.canvas;
}
export function pearTree(called:boolean) {
  const p=new Pixels(80,80),r=random(418),stem='#423043';
  p.oval(40,75,29,4,shade);
  p.poly([[21,76],[31,70],[34,57],[20,41],[24,34],[38,41],[57,32],[62,39],[45,54],[48,69],[61,76]],ink);
  p.poly([[26,75],[34,69],[36,57],[22,41],[25,39],[38,46],[59,36],[58,42],[43,53],[47,69],[55,75]],brown);
  for(const x of [32,36,41,45]) p.line(x<38?x-4:x+3,73,Math.round(39+(x-39)*.5),54,x%2?stem:light);
  p.oval(40,67,5,7,ink);p.rect(35,68,11,7,ink);p.rect(34,74,13,2,brown);
  if(!called) {p.rect(38,69,1,2,snow);p.rect(42,69,1,2,snow);}
  const petals=['#4d3054','#784663','#98536a','#b97a88','#d7adac','#ffdeba',snow];
  const clump=(x:number,y:number,w:number)=>{
    const h=Math.round(.77*w);
    for(const [j,c] of [ink,...petals.slice(0,4)].entries())
      p.oval(x-(j>>1),y-j,w-j,h-Math.ceil(j*.66),c);
    for(let i=0;i<w*4;i++){
      const dx=r()*1.6-.8,dy=(r()*1.35-.95)*Math.sqrt(1-dx*dx);
      p.oval(Math.round(x+dx*w)-1,Math.round(y+dy*h)-1,1+Math.floor(r()*3),1+r()*2,
        petals[Math.min(6,Math.floor(3.7+r()*2.3-dy*1.7))]);
    }
    for(let i=0;i<5;i++) {
      const xx=x+Math.floor(r()*w-w/2),yy=y+Math.floor(r()*h-h*.76);
      p.rect(xx-1,yy,3,1,snow);p.rect(xx,yy-1,1,3,snow);p.rect(xx,yy,1,1,honey);
    }
  };
  for(const [x,y,w] of [[25,39,16],[47,38,20],[62,32,15],[14,34,12],[24,24,16],[46,23,20],[58,25,12],[36,16,16],[37,33,14]])
    clump(x,y,w);
  for(const [x,y] of [[16,39],[62,36],[27,31],[48,26],[39,13]]) {
    p.rect(x,y,1,5,stem);p.line(x+1,y+2,x+3,y,'#70c34e');p.oval(x,y+6,3,3,ink);
    p.oval(x,y+6,2,2,'#f6b44f');p.rect(x-1,y+4,3,2,honey);p.rect(x-1,y+5,1,1,snow);
  }
  for(const x of [22,58]) {
    p.rect(x,48,1,9,brown);smallBell(p,x,56,x>32,called);
    p.rect(x-1,65,2,4,x>32?teal:'#cf5142');
  }
  for(let i=0;i<18;i++) p.rect(12+Math.floor(55*r()),72+Math.floor(7*r()),2,1,petals[3+i%3]);
  return p.canvas;
}
export function lamb(bell?:TravelerBell,frame=0,left=false) {
  const p=new Pixels(20,17),step=frame%4;
  if(left) {p.ctx.translate(20,0);p.ctx.scale(-1,1);}
  p.oval(10,15,8,1,shade);
  for(const [i,x] of [5,7,12,14].entries()){
    const y=step===i?11:12;
    p.rect(x-1,y,2,4,ink);p.rect(x,y,1,3,brown);
  }
  p.stamp([
    '............kkk....',
    '..........kkhhhkk..',
    '.....kkkkkhwwwwhlk.',
    '...kkwwwwkwhaahhhk.',
    '.kkwhhaawwwwkhlkkbk',
    'kwhhwwwhhhlnnnbbnk.',
    'khlwhhhhhlhnbkbsbk.',
    '.kkwlhllhllnbkbsnk.',
    '...kllhllssbnnnkk..',
    '....kkssskkkkkk....',
    '......kkk..........'
  ],{k:ink,b:brown,s:'#97785e',h:'#f0d8a4',a:snow,w:'#ffedbf',l:'#daba8d',n:'#423043'},0,3-Number(step===2));
  if(bell) {
    p.rect(11,11,5,2,bell==='seek'?'#2683a4':'#a33740');p.rect(12,11,3,1,bell==='seek'?teal:'#e67547');
    p.rect(14,12,2,2,honey);p.rect(14,12,1,1,snow);
  }
  return p.canvas;
}
export function valeProp(id:string,lit=false) {
  if(id===vale.tree) return pearTree(lit);
  return bellPost(id===vale.south,lit,id===vale.trail);
}
export function shrine(lit:boolean,count:number) {
  const p=new Pixels(62,57),edge='#302336',red='#914b39',slate='#365769';
  p.oval(31,53,28,3,'#1b3534');
  p.rect(8,48,46,6,edge);p.rect(10,48,42,3,'#695456');p.rect(9,47,44,2,'#b0a084');
  for(const x of [14,44]) {
    p.rect(x,24,5,25,edge);p.rect(x+1,26,3,20,red);p.rect(x+1,27,1,17,light);
    for(const y of [25,44]) {p.rect(x-1,y,7,3,edge);p.rect(x,y,5,1,'#c78054');}
  }
  p.rect(16,40,29,4,edge);p.rect(17,40,27,2,red);p.rect(16,40,29,1,light);
  for(let i=0;i<6;i++) {
    const y=49+i;
    p.rect(23-Math.floor(i/2),y,16+2*Math.floor(i/2),1,i%2?'#695456':'#b0a084');
  }
  p.poly([[0,16],[8,17],[18,12],[30,2],[44,12],[54,17],[62,16],[54,24],[8,24]],edge);
  p.poly([[4,18],[12,17],[30,4],[50,17],[58,18],[53,21],[10,21]],slate);
  for(const dir of [-1,1]) for(let i=0;i<4;i++)
    p.line(30+dir*i,7+i,31+dir*(8+i*4),20,i%2?jade:'#284758');
  p.rect(8,21,45,2,'#407787');p.rect(10,22,42,1,'#77b8b3');
  p.rect(10,25,42,2,edge);p.rect(11,25,40,1,red);
  p.rect(29,1,3,6,edge);p.rect(30,1,1,4,honey);
  for(const x of [8,52]) {p.rect(x,23,1,5,ink);smallBell(p,x,27,true,lit);}
  p.rect(30,24,1,7,edge);p.rect(25,29,12,13,ink);p.rect(27,30,8,10,lit?'#a33740':'#284758');
  p.rect(28,31,6,8,lit?'#e67547':'#407787');p.rect(29,33,4,5,lit?honey:teal);
  if(lit) p.rect(30,31,2,7,snow);
  for(let i=0;i<Math.min(6,count);i++) {
    const x=20+(i%3)*2+(i>2?17:0);p.rect(x,26,1,6+i%2*2,honey);
    p.rect(x,30+i%2*2,2,5,[teal,light,snow][i%3]);
  }
  return p.canvas;
}
export function tent() {
  const p=new Pixels(58,41);
  p.oval(29,37,28,3,shade);
  p.poly([[1,36],[15,4],[42,4],[56,36]],ink);
  p.poly([[4,34],[16,6],[40,6],[29,34]],'#784663');
  for(let i=0;i<3;i++) {
    const a=i*7;
    p.poly([[16+a,6],[22+a,6],[11+a,32],[5+a,32]],i===1?'#98536a':'#b67257');
    p.line(16+a,6,5+a,32,'#d59074');
  }
  p.poly([[26,36],[41,5],[55,36]],'#d59074');
  p.poly([[32,36],[41,15],[49,36]],'#7c4036');p.poly([[35,36],[41,21],[46,36]],'#231927');
  p.rect(12,4,32,2,ink);p.rect(13,4,31,1,light);
  p.line(26,36,42,1,brown);p.line(39,2,55,36,brown);
  p.line(17,4,2,31,light);p.rect(1,31,3,6,ink);p.rect(2,31,1,4,light);
  p.rect(27,11,1,7,brown);smallBell(p,27,18,false,false);
  p.rect(12,29,11,7,ink);p.rect(13,30,9,5,'#b67257');p.rect(16,30,3,5,honey);
  return p.canvas;
}
