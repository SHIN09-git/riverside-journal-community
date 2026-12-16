import {H,W,T,anchors,fixtures,floor,point,tile,type Anchor,type Point} from '../content/isle.ts';
import {aqua,box,cream,gold,ink,line,makeWorld,noise,oval,shine,type C} from './art.ts';
import {figure,gateHulls,object,pos,tow} from './figures.ts';
import {fleet} from './fleet.ts';
import {type Code,type State} from '../core/model.ts';

export type Preferences={mute:boolean,quiet:boolean,big:boolean,contrast:boolean,volume:number};
export class Sound{
  context?:AudioContext;
  prefs:Preferences;
  constructor(p:Preferences){this.prefs=p}
  unlock(){
    if(this.prefs.mute||!window.AudioContext)return;
    this.context??=new AudioContext();
    if(this.context.state==='suspended')void this.context.resume();
  }
  chime(f=440,delay=0,hold=.28,tone:OscillatorType='sine',gain=.1){
    const c=this.context;
    if(!c||this.prefs.mute)return;
    const start=c.currentTime+delay;
    const o=c.createOscillator(),g=c.createGain();
    o.type=tone;o.frequency.value=f;
    g.gain.setValueAtTime(0,start);g.gain.linearRampToValueAtTime(gain*this.prefs.volume/100,start+.012);
    g.gain.exponentialRampToValueAtTime(.0001,start+hold);
    o.connect(g);g.connect(c.destination);o.start(start);o.stop(start+hold+.03);
    o.onended=()=>{o.disconnect();g.disconnect()};
  }
  single(k:string,echo=false,delay=0){
    const f=(k==='s'?659.25:440)*(echo?.75:1),hold=k==='s'?.28:.65;
    this.chime(f,delay,hold,echo?'triangle':'sine',.15);
    this.chime(f*2.01,delay,hold*.7,'sine',.04);
  }
  play(q:Code,echo=false){
    let t=0;
    for(const k of q){this.single(k,echo,t);t+=k==='s'?.34:.66}
  }
}
export class View{
  canvas:HTMLCanvasElement;
  world=makeWorld();
  c:C;
  prefs:Preferences;
  x=0;y=0;scale=2;
  face=1;
  start=0;wave:Code|null=null;
  fleetKey='';fleetBegins=0;
  path:Point[]=[];
  target:Anchor|null=null;
  selected:Anchor|null=null;
  constructor(canvas:HTMLCanvasElement,prefs:Preferences){
    this.prefs=prefs;this.canvas=canvas;this.c=canvas.getContext('2d',{alpha:false})!;
    this.size();window.addEventListener('resize',()=>this.size());
  }
  size(){
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    this.scale=w<600?1.55:w>1660?2.5:2;
    this.canvas.width=Math.ceil(w/this.scale);this.canvas.height=Math.ceil(h/this.scale);
    this.c.imageSmoothingEnabled=false;
  }
  surface(p:Point){
    const a=pos(p);
    return point((a.x-this.x)*this.canvas.clientWidth/this.canvas.width,(a.y-this.y)*this.canvas.clientHeight/this.canvas.height);
  }
  tileAt(x:number,y:number){
    const u=Math.floor((this.x+x*this.canvas.width/this.canvas.clientWidth)/T);
    const v=Math.floor((this.y+y*this.canvas.height/this.canvas.clientHeight)/T);
    return point(u,v);
  }
  pulse(q:Code){this.wave=q;this.start=performance.now()}
  draw(s:State,p:Point,now:number,moving:boolean){
    const c=this.c,w=this.canvas.width,h=this.canvas.height;
    const hero=pos(p),t=this.prefs.quiet?0:now;
    this.x=Math.round(hero.x-w*(w>400?.46:.50));
    const clamp=(n:number)=>Math.min(1,Math.max(0,n));
    const upperDeck=clamp((p.x-47)/4)*clamp((67-p.x)/4);
    this.y=Math.round(hero.y-h*(.47+.09*upperDeck));
    const key=s.worldId+'/'+s.branchId+'/'+s.berth;
    if(this.fleetKey!==key){
      this.fleetBegins=this.fleetKey.startsWith(s.worldId+'/'+s.branchId+'/')?now:now-1000;
      this.fleetKey=key;
    }
    const elapsed=this.prefs.quiet?1:clamp((now-this.fleetBegins)/820);
    const boats=fleet(s,Math.round(Math.sin(t/580)),elapsed);
    // A portrait view at the reply curtain and baffles can see both anchored
    // hulls, their side plates and the traveler. Only the camera is affected.
    if(s.entered&&s.berth==='empty'&&boats.length===2){
      const mix=clamp((p.x-47)/3)*clamp((67-p.x)/4)*clamp((28-p.y)/3);
      const left=Math.min(boats[0].hull.x-33,hero.x-15);
      const right=Math.max(boats[1].hull.x+33,hero.x+15);
      const framing=w>=right-left?Math.min(left,Math.max(right-w,this.x)):(left+right-w)/2;
      this.x=Math.round(this.x+(framing-this.x)*mix);
      const focus=Math.min(this.y,boats[0].hull.y-(w<360?111:84));
      this.y=Math.round(this.y+(focus-this.y)*mix);
    }
    // A wide monitor still shows water (rather than blank bounds).
    this.x=Math.min(Math.max(0,this.x),Math.max(0,W*T-w));this.y=Math.min(Math.max(0,this.y),Math.max(0,H*T-h));
    c.fillStyle='#102e3c';c.fillRect(0,0,w,h);c.drawImage(this.world,-this.x,-this.y);
    c.save();c.translate(-this.x,-this.y);
    for(let i=0;i<190;i++){
      const u=Math.floor(this.x+((noise(7,i)*w+t*.004)%w)),v=Math.floor(this.y+noise(17,i)*h);
      if(floor[tile(point(Math.floor(u/T),Math.floor(v/T)))])continue;
      const f=Math.sin(t/870+i*3.33);
      if(f>.2)box(c,u,v,Math.ceil(10*f),1,f>.9?'#aee5c5aa':'#83d3c36c');
    }
    for(let i=0;i<38;i++){
      const x=this.x+((noise(i,199)*w+t*.006)%w),y=this.y+noise(i,106)*h+Math.sin(i+t*.001)*3;
      if(floor[tile(point(Math.floor(x/T),Math.floor(y/T)))])continue;
      if(i%8===0)shine(c,x,y,9,gold,.35);
      box(c,x,y,2,1,i%8===0?gold:'#eaced071');
    }
    for(const id of anchors)object(c,id,s,t,hero);
    tow(c,boats);
    gateHulls(c,s,boats,t);
    if(s.events.some(e=>e.type==='SignalSent')){
      // Three output teeth and a physical keeper at a station that actually
      // sent a signal. No preview may turn these on.
      for(const id of ['bell.wheel','cove.lamp','cove.reflect','cove.far'] as const){
        const sent=[...s.events].reverse().find(e=>e.type==='SignalSent'&&e.fixtureId===id);
        if(!sent)continue;
        const u=pos(fixtures[id]);const q=String(sent.payload.code);
        const x=u.x-18,y=u.y-(id==='bell.wheel'?58:36);
        box(c,x,y,36,9,ink);box(c,x+1,y+1,34,7,'#245464');
        for(let k=0;k<3;k++)box(c,x+6+k*11-(q[k]==='s'?1:4),y+3,q[k]==='s'?3:8,3,cream);
        shine(c,x+36,y+2,12,gold,.54);box(c,x+35,y,4,4,gold);
      }
    }
    if(s.crew&&hero.x<1000){
      if(hero.y<420)figure(c,hero.x<720?640:872,293,'worker',t);
    }
    const seen=s.observations.filter(o=>o.receiver==='lookout');
    if(seen.length&&hero.x<1000){
      const roof=hero.y<480?point(915,160):point(910,817);
      shine(c,roof.x,roof.y,22,aqua,.45);
      for(let j=0;j<3;j++)box(c,roof.x+j*5,roof.y,3,seen.at(-1)!.code[j]==='s'?3:7,cream);
    }
    for(const next of this.path){const q=pos(next);box(c,q.x-2,q.y,4,2,'#ffe4a29c')}
    for(const id of anchors){
      const q=pos(fixtures[id]);
      if(q.x<this.x||q.x>this.x+w||q.y<this.y||q.y>this.y+h)continue;
      const active=this.target===id||this.selected===id;
      const x=q.x,y=q.y+10+Math.round(1.5*Math.sin(t*.005));
      if(active){
        oval(c,x,y,7,4,ink);oval(c,x,y,5,2,gold);
        line(c,x-3,y-1,x,y+2,cream);line(c,x,y+2,x+3,y-1,cream);
      }else{oval(c,x,y,3,3,ink);oval(c,x,y,2,2,aqua)}
    }
    figure(c,hero.x,hero.y+2,'traveler',t,moving&&!this.prefs.quiet,this.face);
    const passed=now-this.start;
    if(this.wave&&passed<3800){
      const q=this.wave;
      for(let k=0;k<3;k++){
        const x=hero.x-19+k*19, y=hero.y-34;
        const long=q[k]==='l';
        oval(c,x,y,long?8:6,6,ink);
        oval(c,x,y,long?6:2,long?1:2,cream);
        if(passed>k*170){
          const radius=this.prefs.quiet?5:Math.floor(((passed-k*170)%1000)/95)+2;
          const v=hero.y+54+k*4;
          for(let a=0;a<18;a++){
            const angle=Math.PI*a/9;
            box(c,hero.x+12+radius*Math.cos(angle)*(long?1.8:1),v+radius*Math.sin(angle)*.47,2,1,cream);
          }
        }
      }
    }
    c.restore();
    const v=c.createRadialGradient(w*.48,h*.48,Math.min(w,h)*.2,w*.5,h*.52,Math.hypot(w,h)*.57);
    v.addColorStop(0,'#0b112200');v.addColorStop(.69,'#0b162633');v.addColorStop(1,'#09101fc9');
    c.fillStyle=v;c.fillRect(0,0,w,h);
  }
}
