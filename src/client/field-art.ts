// Reconstructed from the preview's drawing commands. Keep the geometry in logical
// pixels: 30×28 for an interactable sign and 26 tiles across for the field layer.
import type Phaser from 'phaser';
import type { FieldSpec } from '../contracts/field-activity';
import type { FieldState } from '../world/field';
import {paintSignals,signalDevice} from './signal-art';
import {signals} from '../world/signal';
import { Pixels } from './pixels';

export function fieldDevice(spec: FieldSpec, at: string) {
  const art = new Pixels(30, 28);
  if(spec.signal&&spec.signal.stage!=='harbour')return signalDevice(art,spec.signal,at);
  const rect = (x: number, y: number, w: number, h: number, color: string) => art.rect(x, y, w, h, color);
  const ink = '#271d36', shadow = '#49415c', rose = '#92616b', gold = '#dfa453',
    wood = '#a15c41', red = '#bf474b', cream = '#ffe3b1', blue = '#7999d8';
  const panel = (x: number, y: number, w: number, h: number, fill: string) => {
    rect(x, y, w, h, ink);
    rect(x + 1, y + 1, w - 2, h - 2, fill);
    rect(x + 2, y + 1, w - 4, 1, cream);
    rect(x + 2, y + h - 2, w - 4, 1, rose);
  };
  const bag = (x: number, y: number, color: string) => {
    panel(x,y,8,7,color);
    rect(x+2,y-2,4,2,ink); rect(x+3,y-1,2,1,cream); rect(x+2,y+2,1,4,cream);
  };
  const left = at === 'left', side = left || at === 'right', kind = spec.kind;
  rect(3,25,24,2,shadow); rect(7,27,16,1,ink);
  if (at === 'dock') {
    rect(14,5,3,21,wood); rect(12,3,7,3,ink); rect(14,2,3,3,gold);
    for (const y of [7,15]) {
      panel(y===7?4:7,y,18,7,wood);
      rect(y===7?8:12,y+3,8,1,cream); rect(y===7?14:12,y+2,2,3,cream);
    }
  } else if (at === 'ticket') {
    panel(6,11,18,15,wood); panel(9,5,12,15,cream);
    for (let i=0;i<3;i++) rect(12,10+i*2,i===2?4:7,1,rose);
    rect(15,16,3,3,red); rect(4,21,22,2,ink);
  } else if (kind === 'relay' && side && spec.story === 'last-train') {
    if (left) {
      panel(6,8,18,18,cream); panel(10,4,10,5,rose);
      rect(13,11,4,11,red); rect(10,15,10,3,red); rect(6,23,18,2,wood);
    } else {
      panel(7,5,16,20,blue); panel(9,9,12,7,shadow);
      rect(14,9,2,6,gold); rect(10,18,3,2,cream); rect(17,18,3,2,cream);
      rect(5,21,20,3,ink); rect(10,24,2,3,ink); rect(18,24,2,3,ink);
    }
  } else if (kind === 'audit') {
    if (at === 'desk') {
      panel(2,6,26,19,shadow);
      for (let i=0;i<3;i++) {panel(3+i*8,9,8,14,wood); rect(5+i*8,14,4,2,gold);}
    } else if (left) {
      panel(5,15,20,10,wood); bag(7,10,gold); bag(14,8,red);
    } else {
      panel(6,18,18,8,shadow); panel(9,5,12,12,gold); panel(11,7,8,8,cream);
      rect(14,14,2,6,ink); rect(11,12,8,2,blue);
    }
  } else if (kind === 'shunt' && at === 'desk') {
    panel(3,16,24,7,rose); bag(7,10,red); bag(14,7,gold);
    for (const x of [7,20]) {rect(x,22,4,4,ink); rect(x+1,23,2,2,gold);}
  } else if (kind === 'harbour' || kind === 'echo') {
    panel(5,17,20,9,shadow);
    if (side) {
      panel(11,4,8,16,left?gold:blue); panel(8,6,14,7,cream);
      rect(11,8,8,3,left?red:shadow); rect(14,1,2,5,ink);
    } else if (kind === 'echo') {
      panel(2,12,26,9,rose); rect(5,13,20,4,shadow); rect(7,14,15,2,blue);
      rect(6,19,4,2,gold); rect(17,19,4,2,gold);
    } else {
      panel(5,6,20,15,wood);
      for (let i=0;i<3;i++) rect(7+i*6,10,4,5,ink);
      rect(14,2,2,8,gold);
    }
  } else if (kind === 'recital') {
    if (side) {
      panel(8,9,14,16,wood); rect(13,2,4,15,ink); rect(14,4,1,18,gold);
      rect(8,12,14,3,left?blue:red); rect(10,2,10,4,shadow);
    } else {
      panel(4,10,22,9,wood); panel(2,17,26,5,red);
      rect(5,22,3,4,ink); rect(22,22,3,4,ink);
    }
  } else {
    panel(4,11,22,15,shadow); panel(6,14,7,7,left?gold:blue); rect(16,14,7,9,ink);
    for (let i=0;i<9;i++) rect(18+Math.floor(i/3),16-i,2,2,cream);
    panel(17,5,8,6,red); rect(7,23,15,1,gold);
  }
  return art.canvas;
}

const ink=0x201932, shade=0x614161, wood=0xb86952, cream=0xffe2a4, sky=0x393254,
  blue=0x82a6ed, gold=0xefab55, red=0xd25051, white=0xdce6ff;

export function paintField(g: Phaser.GameObjects.Graphics, spec: FieldSpec, quest: FieldState, frame: number) {
  const rect=(x:number,y:number,w:number,h:number,c:number,alpha=1)=>
    g.fillStyle(c,alpha).fillRect(Math.round(x),Math.round(y),w,h);
  g.clear();
  const stage=signals(spec);
  if(stage&&quest.signal&&!quest.signal.retired&&!quest.sent)paintSignals(rect,stage,quest,frame);
  else paintStandardField(rect,spec,quest,frame);

  // Storm rescues are available after either harbour route.
  if(quest.started){
    const hold=quest.pattern[quest.beat]==='high'&&!quest.held,x=(quest.origin?.x??13)*16;
    if(quest.beat<4){
      rect(x,129,16,90,hold?blue:red,.25);
      rect(x,130,1,88,hold?blue:red); rect(x+15,130,1,88,hold?blue:red);
    }
    for(let i=0;i<4;i++)rect(186+i*16,123,12,4,i<quest.beat?gold:shade);
    if(quest.beat===4){rect(187,164,58,3,white); rect(214,145,3,43,white);}
  }
}

function paintStandardField(rect:Parameters<typeof paintSignals>[0],spec:FieldSpec,quest:FieldState,frame:number){
  const string=(x:number,y:number,length:number,c:number)=>{
    for(let j=0;j<length;j++)rect(x+j,y-j,2,2,c);
  };
  const glow=(x:number,y:number,c:number)=>{
    rect(x-4,y-4,10,10,c,.16); rect(x-2,y-2,6,6,c,.42); rect(x,y,2,2,cream);
  };
  const lamp=(x:number,y:number,c:number,on=true)=>{
    rect(x-1,y-7,2,8,ink); rect(x-4,y-12,8,6,ink); rect(x-3,y-11,6,4,on?c:shade);
    rect(x-5,y-13,10,1,wood);
    if(on)glow(x-1,y-10,c);
  };
  const person=(x:number,y:number,c:number)=>{
    rect(x-4,y-13,9,6,ink); rect(x-3,y-12,6,4,cream); rect(x-5,y-8,10,6,c);
    rect(x-4,y-2,3,3,ink); rect(x+1,y-2,3,3,ink);
  };

  // Far bank and moon. The same city remains visible after the power choice.
  rect(0,0,416,64,sky); rect(0,0,416,18,ink);
  for(let i=0;i<42;i++)rect(i*79%414,i*23%39,1,1,i%5===frame?cream:blue);
  for(let i=0;i<14;i++){
    const radius=Math.round(Math.sqrt(49-(7-i)**2));
    rect(53-radius,8+i,2*radius,1,cream); rect(58-radius,6+i,2*radius,1,ink);
  }
  for(let i=0;i<26;i++){
    const x=16*i,h=10+i*7%19;
    rect(x,61-h,15,h,shade); rect(x-1,60-h,17,2,wood);
    for(let j=0;j<2;j++)rect(x+3+j*6,65-h,3,3,(i+j)%3?sky:gold);
    rect(x,61,16,4,ink);
    if(i%3===0)rect(x,67+frame,12,1,blue,.5);
  }
  const relay=spec.kind==='relay',train=relay&&spec.story==='last-train',
    left=quest.lamp==='left'||quest.result==='care',right=quest.lamp==='right'||quest.result==='rail';
  if(train||spec.kind==='shunt'||spec.kind==='audit'){
    // Station clock, clinic, then the train on the right.
    rect(186,25,60,39,ink); rect(191,28,50,34,sky); rect(182,23,68,4,gold);
    for(let i=0;i<14;i++)rect(184+i*2,22-i,64-i*4,2,shade);
    rect(205,31,22,22,gold); rect(207,33,18,18,ink); rect(215,34,2,9,cream); rect(215,41,7,2,cream);
    for(let i=0;i<5;i++)rect(194+i*10,56,5,7,i%2?gold:shade);
    rect(57,49,101,15,ink); rect(64,36,87,28,sky); rect(62,34,92,3,red);
    rect(93,22,27,29,ink); rect(104,25,5,20,left?cream:red); rect(97,33,19,5,left?cream:red);
    for(let i=0;i<8;i++)rect(67+i*10,51,6,8,left?gold:shade);
    if(quest.result==='care'){person(102,66,red); person(115,66,blue); lamp(131,63,cream);}
    const gone=quest.result==='care'||spec.kind==='audit';
    rect(260,61,131,3,ink);
    for(let i=0;i<17;i++)rect(260+8*i,62,3,3,wood);
    if(!gone){
      const x=quest.result==='rail'?287:268;
      rect(x,41,100,17,ink); rect(x+1,43,96,12,right?blue:shade); rect(x+98,49,7,8,wood);
      for(let i=0;i<8;i++){rect(x+5+i*12,45,7,6,right?white:ink); rect(x+6+i*12,57,5,4,ink);}
      if(right){glow(x+101,50,cream); rect(x+106,51,17,2,white);}
      if(quest.result==='rail'||spec.kind==='shunt'){person(x+87,59,red); rect(x+81,32,17,2,gold);}
    }
  } else if(spec.kind==='harbour'){
    rect(0,42,416,24,sky);
    for(let x=0;x<410;x+=17)rect(x,47+(x+frame)%18,10,1,blue);
    const boat=quest.received?208:quest.sent?268:327;
    for(let i=0;i<7;i++)rect(boat+i,49+i,50-2*i,1,wood);
    rect(boat+24,24,2,26,ink);
    for(let i=0;i<19;i++)rect(boat+26,27+i,1+i,1,cream);
    if(quest.received)person(boat+11,49,red);
    if(quest.result==='kin')person(boat+37,49,blue);
    for(let i=0;i<6;i++)lamp(72+i*15,61,gold,quest.sent&&i<3||quest.received);
  } else if(spec.kind==='recital'){
    rect(139,32,152,31,ink); rect(135,27,160,5,red);
    for(let i=0;i<8;i++){
      const x=144+i*19;
      lamp(x,44,i%2?gold:blue,i<Math.ceil(quest.music/4));
      if(i===Math.floor(quest.music/4))rect(x-3,45+frame,8,2,white);
    }
    for(let i=0;i<4;i++){person(157+i*38,60,i%2?gold:red); string(160+i*38,58-frame,8,cream);}
  } else {
    rect(152,28,124,35,ink);
    for(let i=0;i<5;i++)rect(160+6*i,32+i*5,110-i*12,2,i===frame?white:blue);
    person(216,56,quest.rescued?gold:red);
  }

  // Near bank: animate the actual circuit or ticket evidence, not a hint to the solution.
  if(relay||spec.kind==='shunt'||spec.kind==='harbour'){
    for(const west of [true,false]){
      const x=west?120:312,color=west?gold:blue,on=west?left||quest.sent:right||quest.received;
      rect(x-1,120,3,33,ink); rect(west?x:216,150,96,3,ink);
      if(on){
        rect(x,120,1,32,color); rect(west?x:216,151,96,1,color);
        for(let i=0;i<6;i++)rect((west?x:216)+i*16+frame*3,150,4,3,color);
      }
      lamp(x,105,color,on);
      if(quest.result&&on){rect(x-5,84,11,8,gold); rect(x-3,80,7,4,wood); rect(x,86,2,4,ink);}
    }
    if(spec.kind==='shunt'){
      rect(145,134,132,3,ink); rect(145,141,132,2,ink);
      for(let i=0;i<18;i++)rect(146+i*7,135,2,7,wood);
      rect(202,131,28,14,white); rect(204,133,24,10,sky);
      const x=quest.received?271:quest.buffer?215:quest.jam?172:150;
      rect(x-7,126,15,9,quest.jam?red:gold); rect(x-5,135,3,4,ink); rect(x+3,135,3,4,ink);
    }
  } else if(spec.kind==='audit'){
    for(let i=0;i<3;i++){
      const x=169+i*40;
      rect(x,77,25,25,ink); rect(x+2,79,21,21,quest.result&&i===1?sky:wood);
      if(quest.tested===i)rect(x,102,25,2,white);
      for(let j=0;j<(i===2?9:7);j++)rect(x+4+j*2,82,1,3,cream);
      for(let j=0;j<6;j++){
        const radius=i?j:Math.round(Math.sqrt(9-(j-3)**2));
        rect(x+12-radius,88+j,radius*2+1,1,ink);
      }
    }
  }
}
