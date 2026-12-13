import type Phaser from 'phaser';
import type { Region } from '../../content/seed/regions';
import {TILE} from '../../content/seed/regions';
import {inkCanvas,isHeath} from './world-ink';
import {seasonHere} from './seasons';
import {playhouse} from '../contracts/venue';
import {Pixels} from './pixels';
import leaves from './assets/ambient/falling-leaves.png';
import dust from './assets/ambient/dust-motes.png';
import lights from './assets/ambient/fireflies.png';

// PVFX Foundry strict grid exports, sampled at the source frame rate.
export const sheets={
  drift:{src:leaves,width:128,height:128,count:96,ms:70},
  dust:{src:dust,width:96,height:96,count:32,ms:80},
  glints:{src:lights,width:96,height:64,count:40,ms:80}
};
type Id=keyof typeof sheets;
export function weatherAtlas(source:HTMLImageElement,id:Id) {
  const s=sheets[id],ratio=id==='drift'?2:1;
  const grid=new Pixels(source.width/ratio,source.height/ratio);
  grid.ctx.drawImage(source,0,0,grid.canvas.width,grid.canvas.height);
  const frame=grid.ctx.getImageData(0,0,grid.canvas.width,grid.canvas.height);
  const pixels=frame.data;
  for(let i=0;i<pixels.length;i+=4) {
    if(pixels[i+3]<70) pixels[i+3]=0;
    else {
      pixels[i+3]=255;
      if(id==='dust') pixels.set([218,186,141],i);
      if(id==='drift') pixels.set(pixels[i+1]>150?[202,202,131]:[161,154,96],i);
    }
  }
  grid.ctx.putImageData(frame,0,0);
  return {canvas:inkCanvas(grid.canvas),width:s.width/ratio,height:s.height/ratio};
}
export class NativeWeather {
  private effects:{sprite:Phaser.GameObjects.Image;id:Id;offset:number}[]=[];
  private elapsed=0;
  private motion=matchMedia('(prefers-reduced-motion: reduce)');
  load(scene:Phaser.Scene) {
    for(const [id,s] of Object.entries(sheets))
      scene.load.image('source/weather/'+id,s.src);
  }
  place(scene:Phaser.Scene,r:Region,modern:boolean,homecoming=false) {
    this.effects=[];
    if(!modern||!r.grid||r.episode?.site?.soundscape==='intentionally-quiet') return;
    const add=(id:Id,x:number,y:number)=>{
      const source='source/weather/'+id;
      if(!scene.textures.exists('weather/'+id)) {
        if(!scene.textures.exists(source)) return;
        const {canvas,width,height}=weatherAtlas(scene.textures.get(source).getSourceImage() as HTMLImageElement,id);
        const sheet=scene.textures.addCanvas('weather/'+id,canvas)!;
        const cols=canvas.width/width;
        for(let i=0;i<sheets[id].count;i++) sheet.add(i,0,i%cols*width,Math.floor(i/cols)*height,width,height);
        scene.textures.remove(source);
      }
      const sprite=scene.add.image(Math.round(x*TILE),Math.round(y*TILE),'weather/'+id,0)
        .setDepth(-5).setVisible(!this.motion.matches);
      this.effects.push({id,sprite,offset:Math.abs(Math.floor(r.seed+23*x+19*y))});
    };
    const branches=r.props.filter(p=>/grove|oak|pine/.test(p.kind));
    if(!isHeath(r)&&branches.length&&!playhouse(r)?.quay) {
      const p=branches[Math.abs(r.seed)%branches.length];
      if(!seasonHere(r))add('drift',p.x+1.5,p.y);
    }
    const lamp=r.props.find(p=>p.kind==='lantern');
    if(lamp) add('glints',lamp.x+.5,lamp.y);
    else add('dust',r.grid.width/2,r.grid.height/2);
    if(isHeath(r) && !r.episode) add('dust',r.grid.width*.78,r.grid.height*.33);
    if(homecoming) {
      add('glints',22,15);add('glints',12,8);
    }
  }
  tick(delta:number,paused:boolean) {
    if(!paused&&!this.motion.matches) this.elapsed+=delta;
    for(const {sprite,id,offset} of this.effects) {
      if(sprite.visible===this.motion.matches) sprite.setVisible(!this.motion.matches);
      if(!sprite.visible||paused) continue;
      const {count,ms}=sheets[id],frame=(Math.floor(this.elapsed/ms)+offset)%count;
      if(Number(sprite.frame.name)!==frame) sprite.setFrame(frame);
    }
  }
}
