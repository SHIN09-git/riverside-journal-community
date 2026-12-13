import {cols,rows,type patrol} from '../contracts/patrol';
import {Pixels} from './pixels';
type Yard=ReturnType<typeof patrol>;
const ink='#231927',shadow='#142533',walnut='#633634',copper='#c78054',bronze='#af6145',brass='#f6b44f',
  gold='#ffda76',ice='#9dd6ce',white='#fff5da',stone='#365769',steel='#687685',
  cyan='#9bd65d',jade='#318044';
const pitch=14,inset=2;
const xOf=(n:number)=>inset+n%cols*pitch+7,yOf=(n:number)=>inset+Math.floor(n/cols)*pitch+7;

// The same little automaton sits on the map and on the board.
export function owl(p:Pixels,x:number,y:number,asleep=false) {
  p.rect(x-5,y-5,11,10,ink);p.rect(x-3,y+4,7,2,ink);
  p.rect(x-3,y+2,7,3,copper);
  for(const s of [-1,1]) {
    const u=x+s*3;
    p.rect(x+s*4-1,y-6,3,2,ink);
    p.rect(x+s*4,y-5,1,2,gold);
    p.rect(u-1,y-4,3,9,walnut);p.rect(u-1,y-4,3,1,brass);
    p.rect(u-2,y-3,5,5,copper);p.rect(u-2,y-3,4,1,gold);
    p.rect(u-1,y-2,3,3,ink);
    if(!asleep){p.rect(u-1,y-2,2,2,gold);p.rect(u,y-2,1,1,white);}
    else {p.rect(u-1,y-2,3,2,bronze);p.rect(u-1,y,3,1,ink);}
    p.rect(x+s*4,y+2,1,2,brass);p.rect(x+s*2-1,y+5,2,1,gold);
  }
  p.rect(x-1,y-3,3,2,ink);p.rect(x-1,y,3,1,brass);p.rect(x,y+1,1,1,gold);
  p.rect(x-1,y+3,3,1,asleep?ice:gold);
}

function traveller(p:Pixels,x:number,y:number) {
  p.rect(x-4,y+4,9,3,shadow);p.rect(x-2,y+5,1,1,white);p.rect(x+2,y+5,1,1,white);
  p.rect(x-4,y,9,5,ink);p.rect(x-3,y+1,7,3,jade);p.rect(x,y+1,2,3,cyan);
  p.rect(x-5,y-4,11,6,ink);p.rect(x-3,y-6,7,2,ink);
  p.rect(x-4,y-3,9,4,jade);p.rect(x-3,y-4,7,2,cyan);p.rect(x-2,y-5,4,1,white);
  p.rect(x-3,y-2,7,3,ink);p.rect(x-2,y-1,1,2,white);p.rect(x+2,y-1,1,2,white);
  p.rect(x-3,y+2,7,1,'#e67547');p.rect(x-5,y+3,3,1,'#f4bd93');
}
function door(p:Pixels,x:number,y:number,open:boolean) {
  p.rect(x-6,y-4,12,10,ink);p.rect(x-4,y-6,8,2,ink);
  p.rect(x-5,y-3,10,9,open?jade:walnut);p.rect(x-3,y-5,6,2,open?cyan:bronze);
  for(const i of [-5,4])p.rect(x+i,y-3,1,9,open?cyan:brass);
  if(!open){
    p.rect(x-3,y-1,6,5,ink);p.rect(x-2,y,4,3,gold);
    p.rect(x-1,y-2,2,2,gold);p.rect(x-1,y+1,1,1,ink);
  }else{
    p.rect(x-3,y,6,1,white);p.line(x,y-2,x+2,y,white);p.line(x,y+2,x+2,y,white);
  }
}
export function patrolBoard(v:Yard) {
  const p=new Pixels(pitch*cols+inset*2,pitch*rows+inset*2);
  p.rect(0,0,p.canvas.width,p.canvas.height,ink);
  for(let at=0;at<cols*rows;at++) {
    const x=xOf(at),y=yOf(at),lit=v.light.includes(at)&&!v.done;
    p.rect(x-7,y-7,13,13,lit?'#914b39':at%2?stone:'#284758');
    p.rect(x-6,y-7,11,1,lit?gold:'#407787');
    p.rect(x-7,y-6,1,11,lit?brass:stone);
    if(lit) {
      // Hatching remains visible beneath the key/door and in grayscale.
      for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++)if(((i+j+12)%6)<2)p.rect(x+i,y+j,1,1,brass);
      p.rect(x-5,y,10,1,gold);p.rect(x-1,y-1,2,3,white);
    } else if(at%3===0){p.rect(x-4,y+3,3,1,'#536172');p.rect(x,y+2,1,1,'#536172');}
    if(v.walls.includes(at)){
      p.rect(x-6,y-5,12,11,shadow);
      for(const i of [-5,0]){
        p.rect(x-5,y+i,10,4,'#536172');p.rect(x-5,y+i,10,1,steel);
        p.rect(x+(i?-2:1),y+i,1,4,shadow);
      }
      p.rect(x-5,y-5,5,1,ice);
    }
  }
  v.owls.forEach((at,i)=>{
    const x=xOf(at),y=yOf(at);
    owl(p,x,y,v.done);
    if(v.done)return;
    const dx=[-1,0,0,1][v.facing[i]],dy=[0,-1,1,0][v.facing[i]];
    for(let j=0;j<3;j++) for(let k=-j;k<=j;k++)
      p.rect(x+dx*(7-j)+dy*k,y+dy*(7-j)+dx*k,1,1,j===2?bronze:gold);
  });
  if(!v.held){
    const x=xOf(v.key),y=yOf(v.key);
    p.rect(x-5,y-6,9,8,ink);p.rect(x-2,y,6,5,ink);
    p.rect(x-4,y-5,7,6,cyan);p.rect(x-2,y-4,3,3,shadow);
    p.rect(x-2,y-1,2,6,cyan);p.rect(x,y+1,3,1,white);p.rect(x,y+3,3,2,cyan);
    p.rect(x-3,y-5,4,1,white);p.rect(x-4,y-4,1,2,white);
  }
  door(p,xOf(v.exit),yOf(v.exit),v.held);
  const x=xOf(v.at),y=yOf(v.at);
  for(const i of [-1,1])for(const j of [-1,1]){
    p.line(x+i*6,y+j*5,x+i*6,y+j*6,white);
    p.line(x+i*4,y+j*6,x+i*6,y+j*6,white);
  }
  traveller(p,x,y);
  return p.canvas;
}
export function tileMove(canvas:HTMLCanvasElement,x:number,y:number,at:number){
  const r=canvas.getBoundingClientRect();
  const dx=Math.floor(((x-r.left)*canvas.width/r.width-inset)/pitch)-at%cols;
  const dy=Math.floor(((y-r.top)*canvas.height/r.height-inset)/pitch)-Math.floor(at/cols);
  if(Math.abs(dx)+Math.abs(dy)>1) return -1;
  return dx<0?0:dy<0?1:dy>0?2:dx>0?3:4;
}
