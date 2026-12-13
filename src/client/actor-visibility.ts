import type Phaser from 'phaser';
import {Pixels} from './pixels';

type Sprite=Phaser.GameObjects.Image;
const alpha=new WeakMap<HTMLCanvasElement,Uint8ClampedArray>();

// Actor sheets contain substantial empty padding. Only lift the traveller
// where ink actually crosses the area occupied by the head or coat.
export function blocksTraveller(body:Sprite,x:number,feet:number){
  if(!body.visible || body.alpha===0 || body.depth<=feet) return false;
  const left=Math.round(body.x-body.displayOriginX),top=Math.round(body.y-body.displayOriginY);
  const u=Math.round(x)-left,v=Math.round(feet)-top;
  if(u+6<0 || v<1 || u-6>=body.width || v-18>=body.height)return false;
  const source=body.texture.getSourceImage() as HTMLCanvasElement;
  let pixels=alpha.get(source);
  if(!pixels){
    const ctx=source.getContext?.('2d');
    if(!ctx)return false;
    pixels=ctx.getImageData(0,0,source.width,source.height).data;
    alpha.set(source,pixels);
  }
  for(let yy=Math.max(0,v-18);yy<Math.min(v,source.height);yy++){
    for(let xx=Math.max(0,u-6);xx<=Math.min(u+6,source.width-1);xx++){
      const index=yy*source.width+(body.flipX?source.width-1-xx:xx);
      if(pixels[4*index+3]>128)return true;
    }
  }
  return false;
}

// A hard one-pixel rim, derived from the active frame, also follows a
// swinging arm. It never changes hit boxes or enters the input list.
export function travellerRim(frame:CanvasImageSource,width:number,height:number) {
  const p=new Pixels(width,height),g=p.ctx;
  for(const [x,y] of [[0,1],[1,0],[-1,0],[0,-1]])g.drawImage(frame,x,y);
  g.globalCompositeOperation='source-in';
  g.fillStyle='#ffda76';g.fillRect(0,0,width,height);
  g.fillStyle='#fff5da';g.fillRect(0,0,width,Math.floor(height*.48));
  g.globalCompositeOperation='destination-out';g.drawImage(frame,0,0);
  g.globalCompositeOperation='source-over';
  return p.canvas;
}

export function lowStand(sheet:HTMLCanvasElement) {
  const height=Math.min(17,sheet.height),width=2*Math.max(1,Math.round(sheet.width*height/sheet.height/2));
  const p=new Pixels(width,height);
  p.ctx.imageSmoothingEnabled=false;
  p.ctx.drawImage(sheet,0,0,width,height);
  return p.canvas;
}
