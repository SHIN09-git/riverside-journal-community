import type Phaser from 'phaser';
import {TILE,type Place,type Region} from '../../content/seed/regions';
import {clueFor,type Trade} from '../contracts/landscape';
import type {Choice,Moment} from '../contracts/episode';
import {nightCrab,bridgeDrum,sunkBell,shellDoor} from './reef-art';
import {brickOven,ingredientBasket,mooredCutter} from './bakery-art';
import {skatingSeal,wardrobe} from './rink-art';

type Point={x:number;y:number};
type Step={node:Moment;choice:Choice};
type Image=Phaser.GameObjects.Image;
const by=(p:Place,at:string)=>p.id.endsWith('/'+at)||p.id===at;
const kind=(p:Place)=>p.kind==='sign'&&!p.fixture?clueFor(p.name):undefined;
const tide=/大螯|巨螯|螃蟹|巨蟹|巡夜蟹|海蟹|大蟹|岩蟹|蟹钳/u;
const ringing=/抱住|东沟合拢|游向|扑向|移到|抱紧|直奔|奔向|夹住/u;
export const sealShow=(r:Region)=>/海豹|\bseals?\b/iu.test(r.name+' '+r.note);
const seaText=(r:Region)=>[r.name,r.note,...r.places.filter(o=>kind(o)).map(o=>o.name)].join(' ');
const failed=/放弃|不要|拒绝|没有|未能|没能|没响|纹丝不动|仍然关|关上|关紧|空手|不开|没拉|没拽|没敲|没摇|没抱|不拉|不拽|不敲|不摇|未响|未拉|未抱/;
const pulled=(s:Step)=>!failed.test(s.choice.label+s.choice.outcome)&&/拉|拽|敲|摇/.test(s.choice.label)&&/闷钟|铃声|钟声|合拢|响了|气泡/.test(s.choice.outcome);
export function touchedClue(shape:ReturnType<typeof clueFor>,step:Step){
  const {label,outcome}=step.choice;
  if(failed.test(label+outcome))return;
  if(shape==='diveBell'&&pulled(step))return {key:'sunken',draw:()=>sunkBell(true)};
  if(shape==='bridgeDrum'&&step.choice.land?.tile==='b')return {key:'drum',draw:()=>bridgeDrum(true)};
  if(shape==='shellDoor'&&/敲|推|开/.test(label)&&/门开了|打开了?门|门.{0,4}(开了|敞开|打开|推开)/.test(outcome))return {key:'shell',draw:()=>shellDoor(true)};
  if(shape==='costumes'&&/抱起|取出|拿起|背起/.test(label)&&/围巾|戏服|衣裳/.test(label))return {key:'wardrobe',draw:()=>wardrobe(true)};
  if(shape==='oven' && /烤|出炉|烘熟/.test(label) && /面包|烤饼|面饼/.test(outcome+step.node.text))return {key:'bake',draw:()=>brickOven(true)};
  if((shape==='apples'||shape==='scallions')&&/摘|铺|拿|捣|取|拌/.test(label))return {key:shape,draw:()=>ingredientBasket(shape==='scallions',true)};
}

// Stay in one unbroken stretch of real water. A new crossing splits the
// channel. On reload the bell-side pool owns the crab, with no replay.
export function patrolPool(r:Region) {
  const grid=r.grid,ring=r.places.find(o=>kind(o)==='diveBell');
  if(!grid||!ring||!tide.test(seaText(r)))return;
  const bridge=r.places.find(o=>kind(o)==='bridgeDrum');
  const from=bridge?.x??Math.floor(grid.width*.2);
  const runs=grid.terrain.flatMap((row,y)=>Math.abs(y-ring.y)>4?[]:
    Array.from(row.matchAll(/w{3,}/g),m=>{
      const a=m.index!+1,b=a+m[0].length-3,clamp=(x:number)=>Math.max(a,Math.min(b,x));
      const right=clamp(ring.x),left=clamp(from);
      const price=Math.abs(ring.x-right)*4+Math.abs(Math.abs(y-ring.y)-2)+Math.abs(from-left)*.3;
      return {price,left:left*TILE+8,right:right*TILE+8,y:y*TILE+8};
    }));
  const channel=runs.sort((a,b)=>a.price-b.price)[0];
  if(!channel||Math.abs(channel.right-ring.x*TILE-8)>32)return;
  return {ring,...channel};
}

function bank(scene:Phaser.Scene,name:string,draw:(frame:number)=>HTMLCanvasElement) {
  return Array.from({length:4},(_,i)=>{
    const key='tide-life/'+name+'/'+i;
    if(!scene.textures.exists(key))scene.textures.addCanvas(key,draw(i));
    return key;
  });
}
export function shipSide(r:Region,person:Place) {
  const row=r.grid?.terrain[person.y];
  if(!row||row[person.x]!=='b'||person.kind!=='speaker'||
    !/船|舟/.test(person.text??'')||!/船家|水手|船主|艄公|船长|船夫|船娘/.test(person.name+' '+person.persona?.occupation))return;
  for(const side of [-1,1]){
    const outward=person.x+side*3;
    if(row[outward]!=='w'||row[person.x+side*2]!=='w'||r.grid?.terrain[person.y-1]?.[outward]!=='w')continue;
    if(r.places.some(q=>q!==person&&q.y===person.y&&(q.x-person.x)*side>=0&&(q.x-person.x)*side<4))continue;
    if(r.props.some(o=>Math.abs(o.y-person.y)<2 && Math.abs(o.x-outward)<3))continue;
    return side;
  }
}
type Crossing={sprite:Image;a:Point;b:Point;at:number;frames:string[][];kind:'crab'|'seal';settled:boolean};
const loc=(p:Place)=>({x:p.x*TILE+8,y:p.y*TILE+16});
export class TidePlayers {
  private crab?:Crossing;
  private seal?:Crossing;
  private sparks?:Phaser.GameObjects.Graphics;
  private at?:Point;
  private oven?:Point;
  private chimney?:Point;
  private time=0;
  private first=true;
  private scene?:Region;
  begin(scene:Phaser.Scene,r:Region,trade:Trade|undefined) {
    this.crab=this.seal=undefined;this.sparks=undefined;
    this.at=this.chimney=this.oven=undefined;this.scene=r;this.first=true;this.time=0;
    if(!r.episode?.site || !trade)return;
    if(trade==='reef'){
      const pool=patrolPool(r);
      if(pool){
        const a={x:pool.left,y:pool.y+14};
        const frames=[bank(scene,'crab',i=>nightCrab(i,false)),bank(scene,'ring',i=>nightCrab(i,true))];
        this.crab={sprite:scene.add.image(a.x,a.y,frames[0][0]).setOrigin(.5,1).setDepth(-61),a,b:a,
          at:0,frames,kind:'crab',settled:false};
        this.at={x:pool.right,y:a.y};
      }
    }else if(trade==='rink' && sealShow(r)){
      const line=r.places.find(o=>kind(o)==='startLine')??r.places.find(o=>kind(o)==='iceStar');
      if(line){
        const a=kind(line)==='iceStar'?{x:line.x*TILE+46,y:line.y*TILE+9}:{x:line.x*TILE+8,y:line.y*TILE-1};
        const frames=[bank(scene,'seal',i=>skatingSeal(i,1)),bank(scene,'seal-left',i=>skatingSeal(i,-1)),
          bank(scene,'seal-bow',i=>skatingSeal(i,1,true))];
        this.seal={sprite:scene.add.image(a.x,a.y,frames[0][0]).setOrigin(.5,1).setDepth(-15),a,b:a,
          at:0,frames,kind:'seal',settled:false};
      }
    }else if(trade==='bakery'){
      const stone=r.places.find(o=>kind(o)==='oven');
      if(stone)this.oven=loc(stone);
    }
    if(trade==='bakery'||trade==='pilot'||trade==='post'){
      for(const o of r.places){
        const side=shipSide(r,o);
        if(!side)continue;
        const key='tide-life/cutter';
        if(!scene.textures.exists(key))scene.textures.addCanvas(key,mooredCutter());
        const feet=loc(o);
        scene.add.image(feet.x+side*21,feet.y+12,key).setFlipX(side>0).setOrigin(.5,1).setDepth(-59);
      }
    }
    if(this.seal || this.crab || trade==='bakery')this.sparks=scene.add.graphics().setDepth(-12);
  }
  smoke(image:Image){this.chimney={x:image.x+16,y:image.y-61};}
  follow(steps:Step[],active?:string) {
    const r=this.scene;
    if(!r)return;
    const move=(g:Crossing,to:Point,settled:boolean)=>{
      g.settled=settled;
      if(g.b.x!==to.x||g.b.y!==to.y){
        g.a=this.first?to:{x:g.sprite.x,y:g.sprite.y};g.b=to;g.at=this.time;
      }
    };
    if(this.crab&&this.at && steps.some(step=>r.places.some(o=>by(o,step.node.at)&&kind(o)==='diveBell') &&
      pulled(step) && ringing.test(step.choice.outcome)))move(this.crab,this.at,true);
    if(this.seal){
      const bow=steps.some(s=>/鞠躬|谢幕/.test(s.choice.label) && /鞠躬|低头|谢幕/.test(s.choice.outcome));
      const target=r.places.find(o=>active&&by(o,active)),shape=target&&kind(target);
      const point=bow?r.places.find(o=>kind(o)==='iceStar'):shape&&['blueFlag','redFlag','iceStar'].includes(shape)?target:undefined;
      if(point){
        const x=point.x*TILE+8,center=(r.grid?.width??0)*8;
        // Keep the adjacent tile open for the traveler, including after reload.
        const side=x<=center+TILE?1:-1;
        move(this.seal,{x:x+side*38,y:point.y*TILE+9},bow);
      }
    }
    this.first=false;
    this.draw(this.time,!matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  draw(t:number,motion:boolean) {
    this.time=t;
    const g=this.sparks;if(!g)return;
    g.clear();
    const k=motion?t:13;
    for(const v of [this.crab,this.seal]){
      if(!v)continue;
      const crab=v.kind==='crab',s=v.sprite;
      const dt=motion?Math.min(1,Math.max(0,(t-v.at)/(crab?13:9))):1;
      const f=dt*dt*(3-2*dt),stride=crab?4:6;
      const u=motion && dt===1 && !v.settled?Math.sin(k*.29)*stride:0;
      const x=Math.round(v.a.x+(v.b.x-v.a.x)*f+u);
      const y=Math.round(v.a.y+(v.b.y-v.a.y)*f+(crab?Math.cos(k*.74):Math.sin(f*Math.PI)*-13));
      const view=crab?v.settled&&dt===1?1:0:v.settled && k%21<7?2:dt<1?v.a.x>v.b.x?1:0:
        x>(this.scene?.grid?.width??0)*8+TILE?1:0;
      s.setTexture(v.frames[view][k%4]).setPosition(x,y);
      if(crab) {
        for(let i=0;i<7;i++){
          const a=x+Math.floor(Math.sin(i*7+k/7)*21),b=y-8-(k+5*i)%18;
          g.fillStyle(i%3?0x9dd6ce:0xffedbf).fillRect(a,b,1,1).fillRect(a+1,b+1,1,1);
        }
        if(dt<1)g.fillStyle(0xc2e4d1).fillRect(x-24,y-6,38,1);
      }else if(dt<1){
        for(const shift of [0,2])g.fillStyle(0xfff5da).fillRect(x+(v.a.x>x?6:-14),y-1+shift,11,1);
      }
    }
    if(this.chimney)for(let i=0;i<3;i++){
      const h=(k+i*6)%19;
      const a=this.chimney.x+Math.floor(h*.48+3*Math.sin(h*.45)),b=this.chimney.y-h;
      g.fillStyle(h<11?0xffedbf:0xc2e4d1,.72-h*.03).fillRect(a-1,b,4+Math.floor(h/4),2).fillRect(a-2,b+1,4,2);
    }
    if(this.oven)for(let i=0;i<3;i++){
      const spark=(k+i*9)%22;
      g.fillStyle(i%2?0xf6b44f:0xffedbf).fillRect(this.oven.x+10+spark%3,this.oven.y-31-spark,1,2);
    }
  }
}
