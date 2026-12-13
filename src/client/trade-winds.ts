import {TILE,type Region} from '../../content/seed/regions';
import {clueFor,type Trade} from '../contracts/landscape';
import type Phaser from 'phaser';
import {Pixels,noise,random} from './pixels';
import {diamondKite} from './trade-art';
import {inkCanvas} from './world-ink';
import type {Choice} from '../contracts/episode';

const far='#a0cdbe',close='#77b8b3',hull='#365769',wave='#59909b',dark='#407787';

// Bake the distant bank into continuous sea only. A player-authored island or
// a pier touching the upper edge retains its entire navigable silhouette.
export function mistyHorizon(p:Pixels,x0:number,x1:number,top:number,seed:number) {
  const rand=random(seed+795);
  p.rect(x0,top,x1-x0,12-top,far);
  for(let x=x0;x<x1;x++){
    const a=21+Math.floor(Math.sin(x*.039)*5+Math.cos(x*.083)*1.6+noise(x>>2,0,seed)*3);
    const b=34+Math.floor(Math.cos(.025*x)*4+noise(x>>3,12,seed)*2);
    p.rect(x,8,1,a-8,close);p.rect(x,a,1,b-a,wave);
    if(noise(x>>2,b,seed)>.4)p.rect(x,b,1,3,dark);
  }
  for(let x=x0-20;x<x1;x+=12+Math.floor(rand()*28)){
    const y=12+Math.floor(rand()*6),high=3+Math.floor(rand()*12);
    p.poly([[x-11,y],[x-4,y-high+6],[x,y-high],[x+8,y-high+1],[x+14,y-4],[x+31,y]],close);
    p.rect(x+2,y-1,17,2,close);
    if(rand()>.35){
      p.rect(x+2,y-high-3,1,4,close);
      p.rect(x+1,y-high-2,3,2,close);
    }
  }
  for(let i=0;i<(x1-x0)*.22;i++){
    const x=x0+rand()*(x1-x0),y=Math.floor(rand()*27)+11;
    const c=y>27?dark:y>20?close:far;
    p.rect(x,y,4+rand()*27,1,c);
    if(i%6===2)p.rect(x-6,y+2,5,1,c);
  }
  for(let i=0;i<-top/2;i++)p.rect(x0+rand()*(x1-x0),top+rand()*(3-top),8+rand()*22,1,'#9dd6ce');
  // A small two-masted silhouette, its waterline dissolved in the fog.
  for(let x=66;x<x1-10;x+=224){
    const y=23;
    p.poly([[x-16,y-4],[x+15,y-4],[x+11,y],[x-11,y]],dark);
    for(const a of [x-5,x+4]){
      const t=a<x?5:9;
      p.rect(a,t,1,y-t-2,dark);
      p.poly([[a+1,t+1],[a+7,y-6],[a+1,y-6]],wave);
      p.line(a,t+2,a-5,y-4,dark);
    }
    p.rect(x-11,y-5,2,2,'#ffda76');p.rect(x-8,y-5,2,2,'#f6b44f');
    p.rect(x-13,y-2,7,1,close);p.rect(x-19,y,42,1,close);
    p.rect(x,y+2,16,1,wave);p.rect(x-8,y+4,11,1,dark);
  }
}

export function paperFlight(frame:number,blue:boolean){
  const p=new Pixels(70,63),t=frame*Math.PI/6;
  const x=44+Math.round(Math.sin(t)*6),y=14+Math.round(Math.cos(t)*4);
  const colors=blue?['#23698b','#f6b44f']:['#cf5142','#407787'];
  p.line(0,62,x/2,44,'#f0d8a4');p.line(x/2,44,x,y,'#ffedbf');
  let a=x,b=y+9;
  for(let i=0;i<4;i++){
    const u=x+Math.round(Math.sin(t-i*.82)*4)+6+i*3,v=b+5;
    p.line(a,b,u,v,'#775140');
    if(i<3) {
      p.rect(u-2,v,6,2,'#503332');p.rect(u-2,v-1,3,2,colors[i%2]);p.rect(u+2,v-1,2,2,colors[i%2]);
      p.rect(u,v,2,2,'#ffda76');
    }
    a=u;b=v;
  }
  diamondKite(p,x,y,blue?7:9,colors[0],colors[1]);
  return inkCanvas(p.canvas);
}

type Image=Phaser.GameObjects.Image;
type Bank={x:number;y:number;span:number};
type Flight={g:Phaser.GameObjects.Graphics;path:{x:number;y:number}[]};
export class TradeWinds {
  private kites:{sprite:Image;frames:string[]}[]=[];
  private fog?:Phaser.GameObjects.Graphics;
  private banks:Bank[]=[];
  private light?:{x:number;y:number};
  private garden?:{at:Image;glints:Phaser.GameObjects.Graphics;snow:boolean};
  private bees?:Flight;
  private birds?:{g:Phaser.GameObjects.Graphics;w:number};
  begin(scene:Phaser.Scene,r:Region,trade:Trade|undefined,mist:boolean){
    this.kites=[];this.fog=undefined;this.banks=[];this.light=undefined;this.garden=undefined;
    this.bees=undefined;this.birds=undefined;
    if(trade==='belfry' && r.grid){
      this.birds={g:scene.add.graphics().setDepth(-81),w:r.grid.width*TILE};
    }
    const hive=r.places.find(o=>o.kind==='sign' && clueFor(o.name)==='comb');
    if(hive){
      const door=r.places.find(o=>o.fixture?.kind==='barred-door');
      const ledge=r.places.find(o=>o.kind==='sign' && clueFor(o.name)==='sunStone');
      const path=[{x:hive.x*TILE+8,y:hive.y*TILE-5}];
      if(ledge && (!door || door.fixture?.state==='open')){
        if(door)path.push({x:door.x*TILE+8,y:door.y*TILE+8});
        path.push({x:ledge.x*TILE+8,y:ledge.y*TILE+1});
      }
      this.bees={g:scene.add.graphics().setDepth((hive.y+1)*TILE+.5),path};
    }
    if(mist && r.grid) {
      this.fog=scene.add.graphics().setDepth(-86);
      const {terrain}=r.grid;
      for(let y=1;y<terrain.length;y+=2){
        // Allow for the edges of the drifting bank at both extremes.
        const row=terrain[y];
        for(const m of row.matchAll(/w{4,}/g)){
          if(m.index===undefined)continue;
          const n=m[0].length,w=n*TILE;
          for(let x=8;x<w-40;x+=86)this.banks.push({x:m.index*TILE+x,y:y*TILE+6+x%9,span:Math.min(59,w-18-x)});
        }
        if(this.banks.length>18)break;
      }
    }
    if(trade!=='kite')return;
    const lamps=r.props.filter(o=>o.kind==='lantern' && o.y>=7);
    const paths=lamps.flatMap(o=>[1,-1].map(side=>({o,side,x:o.x+2.8*side,y:o.y-5.15})));
    const safe=paths.filter(({x,y})=>x>3 && x<(r.grid?.width??0)-3 && !r.places.some(o=>Math.abs(o.x-x)<2 && Math.abs(o.y-y)<2)
      && !r.props.some(o=>o.kind!=='verge' && Math.abs(o.x-x)<(o.kind==='lantern'?1.1:2.2)
        && y>=o.y-(['log','rock'].includes(o.kind)?1.4:3.6) && y<o.y+1.25));
    const chosen:typeof paths=[];
    for(const flight of safe.sort((a,b)=>b.y-a.y)){
      const {o:lamp,side}=flight;
      if(chosen.some(prev=>prev.o===lamp || Math.abs(prev.x-flight.x)<4))continue;
      chosen.push(flight);
      const blue=this.kites.length===1;
      const frames=Array.from({length:12},(_,i)=>{
        const key='wind/kite/'+Number(blue)+'/'+i;
        if(!scene.textures.exists(key))scene.textures.addCanvas(key,paperFlight(i,blue));
        return key;
      });
      const sprite=scene.add.image(lamp.x*TILE+8,(lamp.y+1)*TILE-40,frames[0]).setOrigin(side===1?0:1,1).setFlipX(side<0).setDepth(-9);
      this.kites.push({sprite,frames});
      if(this.kites.length>=2)break;
    }
  }
  beacon(x:number,y:number){this.light={x,y};}
  greenhouse(scene:Phaser.Scene,at:Image){
    this.garden={at,glints:scene.add.graphics().setDepth(at.depth+.1),snow:false};
  }
  // Keep weather inside the panes. Only replay the arrival and choices that
  // have been committed, so choosing a different route never gives away a clue.
  gardenWeather(note:string,steps:readonly {choice:Choice}[]){
    const g=this.garden;
    if(!g)return;
    g.snow=false;
    for(const text of [note,...steps.map(s=>s.choice.outcome)]){
      if(/(?:雪|雪花|雪片).{0,10}(?:飘|落|飞|下)|(?:下着|飘着|落着|添|冒)(?:小|大)?雪/.test(text))g.snow=true;
      if(/雪停|停雪|雪.{0,4}停了|不再添雪|雪.{0,4}没落|重新闭好管口|没有下雪|不下雪/.test(text))g.snow=false;
    }
  }
  draw(step:number,motion:boolean){
    for(const [i,{sprite,frames}]of this.kites.entries())sprite.setTexture(frames[motion?(Math.floor(step/2)+i*5)%frames.length:0]);
    if(this.birds) {
      const {g,w}=this.birds;
      g.clear();
      for(let i=0;i<5;i++){
        const t=motion?step:87;
        const x=t*2%(w+122)-18-i*9;
        const y=-43-Math.round(5*Math.cos(i*.34+t*.027))+Math.abs(i-2)*3;
        const v=(t+i)%4<2?1:-1;
        g.fillStyle(0x333548).fillRect(x,y,2,1).fillRect(x-2,y+v,2,1).fillRect(x+2,y+v,2,1);
        g.fillRect(x-3,y+2*v,1,1).fillRect(x+4,y+2*v,1,1);
      }
    }
    if(this.bees){
      const {path,g}=this.bees,away=path.length>1;
      g.clear();
      for(let i=0;i<(away?7:3);i++){
        const t=(motion?step:26)+i*13;
        const f=Math.abs(1-(t%94)/47),at=path.length===3?Math.min(1,Math.floor(f*1.27)):0;
        const n=path.length===3?at===0?f*1.27:(f*1.27-1)/.27:f;
        const a=path[at],b=path[at+1]??a;
        const x=Math.round(a.x+(b.x-a.x)*n+Math.sin(t*.35+i)*(away?5:11));
        const y=Math.round(a.y+(b.y-a.y)*n+Math.cos(t*.39+i)*5);
        g.fillStyle(0x302336).fillRect(x-2,y,5,2);g.fillStyle(0xffda76).fillRect(x-1,y,1,2).fillRect(x+1,y,1,1);
        g.fillStyle(0xfff5da).fillRect(x-2,y-(t%2+1),2,1).fillRect(x+1,y-1,1,1);
      }
    }
    if(this.garden){
      const {at,glints,snow}=this.garden,k=motion?step:8;
      glints.clear();
      if(at.visible&&at.alpha>.9){
        const ox=at.x-41,oy=at.y-66;
        for(const [i,x] of [6,16,56,66].entries()){
          const y=oy+34+(k+3*i)%11;
          if(snow){
            glints.fillStyle(0xfff5da).fillRect(ox+x+3,y,2,1).fillRect(ox+x+6,oy+35+(k+i*7)%9,1,1);
          }
          if((k+i*19)%71<5)glints.fillStyle(0xfff5da).fillRect(ox+x+3,oy+22,5,1).fillRect(ox+x+5,oy+20,1,5);
        }
      }
    }
    const g=this.fog;
    if(!g)return;
    const t=motion?step/11:2;
    g.clear();
    for(const [i,{x,y,span}]of this.banks.entries()){
      const u=x+Math.round(Math.sin(i+t*.57)*7);
      g.fillStyle(0x77b8b3).fillRect(u+7,y,span-11,1).fillRect(u+3,y+1,span-5,1);
      g.fillStyle(0xa0cdbe).fillRect(u+4,y+2,span-15,1).fillRect(u+19,y+4,7,1);
      g.fillStyle(0x59909b).fillRect(u,y+3,11,1).fillRect(u+9,y+5,span-18,1);
    }
    if(this.light){
      const {x,y}=this.light,d=Math.cos(t*.76),b=Math.sin(t*.76)*.28;
      const end=Math.floor(149*Math.abs(d));
      if(end<12)return;
      const sign=d<0?-1:1;
      // A broken pencil of light only in front of the distant bank. The
      // foreground, NPCs, danger and input hints all draw above this layer.
      for(let i=10;i<end;i+=2){
        const v=y+Math.round(b*i),u=x+sign*i,h=1+Math.floor(i*.068);
        g.fillStyle(i<41?0xffda76:0xffedbf,i<42?.35:.18).fillRect(u,v-h,2,h*2+1);
        if(i%16===0)g.fillStyle(0xffedbf).fillRect(u,v-h+3,2,1);
      }
    }
  }
}
