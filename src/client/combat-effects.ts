import type Phaser from 'phaser';
import {assetCatalog} from '../contracts/assets';
import {sharedKey} from './presentation';

export type Effect = 'dagger-slash'|'hit-spark'|'metal-clang'|'ground-slam'|'shockwave-ring'|
  'attack-glint'|'quest-complete'|'click-ripple'|'arcane-cast';
type Running = {
  image:Phaser.GameObjects.Image;
  elapsed:number;
  durations:number[];
  visible:boolean[];
  frame:number;
};
const effectPreference='riverside.combat-fx';
export function combatEffectsEnabled() {
  try {return localStorage.getItem(effectPreference)!=='off';} catch {return true;}
}
export function setCombatEffects(enabled:boolean) {
  try {localStorage.setItem(effectPreference,enabled?'on':'off');} catch {/* The default remains available. */}
}
export class CombatEffects {
  private running: Running[]=[];
  constructor(private readonly scene:Phaser.Scene) {}
  play(effect:Effect,x:number,y:number,depth:number,options:{angle?:number;scale?:number;aspect?:number;from?:number;speed?:number}={}) {
    if(!combatEffectsEnabled() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id='fx-'+effect,key=sharedKey(id),clip=assetCatalog.get(id)?.clip;
    if(!clip || !this.scene.textures.exists(key)) return;
    const texture=this.scene.textures.get(key),from=options.from ?? 0;
    if(!texture.has('0')) clip.frames.forEach(({rect:[x,y,w,h]},index)=>texture.add(String(index),0,x,y,w,h));
    if(this.running.length>=24) this.running.shift()?.image.destroy();
    const image=this.scene.add.image(x,y,key,String(from)).setOrigin(clip.pivot[0]/clip.size[0],clip.pivot[1]/clip.size[1])
      .setDepth(depth).setRotation(options.angle ?? 0).setScale(options.scale ?? 1,(options.scale ?? 1)*(options.aspect ?? 1))
      .setVisible(Boolean(clip.frames[from]?.visible));
    const durations=clip.frames.map(({duration:[numerator,denominator]})=>numerator/denominator/(options.speed ?? 1));
    this.running.push({image,elapsed:0,durations,visible:clip.frames.map(frame=>Boolean(frame.visible)),frame:from});
  }
  update(delta:number) {
    this.running=this.running.filter(effect=>{
      effect.elapsed+=delta;
      while(effect.frame<effect.durations.length && effect.elapsed>=effect.durations[effect.frame])
        effect.elapsed-=effect.durations[effect.frame++];
      if(effect.frame===effect.durations.length) {effect.image.destroy();return false;}
      effect.image.setFrame(String(effect.frame)).setVisible(effect.visible[effect.frame]);
      return true;
    });
  }
  clear() {
    for(const effect of this.running) effect.image.destroy();
    this.running=[];
  }
}

export function clickFeedback(scene:Phaser.Scene,host:HTMLElement,x:number,y:number) {
  if(!combatEffectsEnabled() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const id='fx-click-ripple',key=sharedKey(id),clip=assetCatalog.get(id)?.clip;
  if(!clip || !scene.textures.exists(key)) return;
  const image=scene.textures.get(key).getSourceImage() as HTMLImageElement;
  const canvas=document.createElement('canvas');
  const [width,height]=clip.size;
  Object.assign(canvas,{width,height,className:'ui-click-feedback'});
  canvas.setAttribute('aria-hidden','true');
  const style=canvas.style;
  Object.assign(style,{position:'fixed',pointerEvents:'none',zIndex:'5',imageRendering:'pixelated',opacity:'.7',
    left:x-clip.pivot[0]+'px',top:y-clip.pivot[1]+'px'});
  const ctx=canvas.getContext('2d');
  if(!ctx) return;
  host.querySelector('.ui-click-feedback')?.remove();
  host.append(canvas);
  let index=0,start=performance.now();
  function draw(now:number) {
    if(!canvas.isConnected) return;
    while(index<clip!.frames.length) {
      const {rect:[x,y,w,h],duration:[numerator,denominator]}=clip!.frames[index];
      const duration=numerator/denominator;
      if(now-start<duration) {
        ctx!.clearRect(0,0,width,height);ctx!.drawImage(image,x,y,w,h,0,0,w,h);
        ctx!.globalCompositeOperation='source-in';
        ctx!.fillStyle=index<2?'#ffba3c':'#dd5539';
        ctx!.fillRect(0,0,width,height);
        ctx!.globalCompositeOperation='source-over';
        requestAnimationFrame(draw);
        return;
      }
      start+=duration;index++;
    }
    canvas.remove();
  }
  requestAnimationFrame(draw);
}
