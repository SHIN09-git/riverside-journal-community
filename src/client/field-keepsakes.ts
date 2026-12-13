import type { TrialKind } from '../contracts/field-trial';
import { Pixels } from './pixels';
import { trialArt } from './trial-art';
import { inkCanvas } from './world-ink';
import {watchBench} from './clockwork-art';

const ink='#302336',umber='#633634',wood='#af6145',sienna='#c78054',honey='#ffda76',white='#fff5da',
  sand='#f0d8a4',coral='#cf5142',mint='#9dd6ce',moss='#205343',leaf='#70c34e';

// Same footprint as an idle tool. Each saved solution has a still frame of
// its own, so turning motion off or reopening a save keeps the change intact.
export const fieldFrames=12;
export function workedTool(kind:TrialKind,frame:number) {
  if(kind==='clockwork')return inkCanvas(watchBench(frame,true));
  const p=new Pixels(32,28),t=frame%fieldFrames;
  p.ctx.drawImage(trialArt(kind,0,[],undefined,true),0,0);
  switch(kind) {
    case 'millrace': {
      // A wallflower takes root in the sluice, fed by the newly moving water.
      p.rect(2,22,28,3,'#284758');p.rect(3,22,26,2,'#4dabb8');
      for(let i=0;i<2;i++)p.rect(3+i*12+t,22+i,3,1,i?white:mint);
      const x=10+(t>7?1:t>2?-1:0);
      for(let d=0;d<3;d++) p.line(9+d,23,x+d,11,moss);
      p.line(10,22,x,13,leaf);
      for(const [i,k] of [[-1,14],[1,16]]){
        p.poly([[10,k+6],[10+i*8,k+4],[10+i*9,k-1],[10+i*4,k],[10,k+4]],moss);
        p.line(10+i*2,k+4,10+i*7,k+1,leaf);p.rect(10+i*5,k+1,2,1,'#9bd65d');
      }
      for(const [i,j] of [[-4,-1],[0,-4],[4,-1],[3,3],[-3,3]]) {
        const u=x+i,v=10+j;
        p.oval(u,v,4,4,'#4d3054');p.oval(u,v,3,3,'#98536a');
        p.oval(u,v-1,3,2,'#d7adac');p.rect(u-1,v-3,3,1,white);
      }
      p.oval(x,10,3,3,umber);p.oval(x,10,2,2,honey);p.rect(x-1,9,2,1,white);
      p.rect(21+(t>>2),12-t,1,2,white);p.rect(23,11-t,2,1,honey);
      break;
    }
    case 'patrol': {
      // A few lit windows appear across the quiet gatehouse.
      for(let i=0;i<4;i++) {
        const x=5+i*6,y=22-((t+i*3)%12);
        p.rect(x-1,y,3,1,i&1?honey:mint);
        p.rect(x,y-1,1,3,i&1?honey:white);
      }
      break;
    }
    case 'tracks': {
      // A fawn among the leaves. Its ears move before it blinks.
      const y=t===6||t===7?1:0;
      p.ctx.clearRect(0,0,32,28);
      p.oval(16,24,15,3,'#314b49');
      for(const x of [11,22]){p.rect(x,17,3,8,ink);p.rect(x+1,17,1,6,sienna);}
      p.line(23,17,29,11,ink);p.line(23,18,29,12,sand);
      p.oval(18,17,10,6,ink);p.oval(18,17,9,5,wood);p.oval(19,15,7,3,sienna);
      for(const [x,j] of [[17,14],[21,13],[24,15],[19,16]])p.rect(x,j,2,1,white);
      p.oval(12,16,3,5,sand);
      for(const dir of [-1,1]){
        const x=10+9*dir,k=t>8&&dir===1?3:1;
        p.poly([[10,10],[x,k],[x,7],[10,13]],ink);
        p.line(10+4*dir,8,x-dir,k+2,'#e9a881');
      }
      p.oval(10,10+y,7,6,ink);p.oval(10,10+y,6,5,sienna);
      p.rect(5,9+y,3,t===3?1:3,ink);p.rect(12,9+y,2,t===3?1:3,ink);
      p.oval(8,13+y,4,2,sand);p.rect(6,11+y,3,2,ink);
      for(const x of [2,6,16,26,28]){
        p.line(x,25,x+1,20+x%3,moss);p.line(x,24,x+3,21,leaf);
      }
      break;
    }
    case 'boatman': {
      // The last passenger settles next to the mooring rope.
      p.oval(12,21,10,4,ink);p.oval(12,20,9,4,sand);
      p.oval(11,20,6,2,white);p.line(10,22,15,22,'#c6a27a');
      const x=t<6?7:6;
      p.rect(x-3,11,6,9,ink);p.rect(x-2,11,4,9,white);
      p.oval(x,11,5,4,ink);p.oval(x,11,4,3,white);
      p.rect(x-2,10,1,t===9?1:2,ink);p.rect(x-6,12,4,2,'#f39030');
      p.rect(x-6,12,3,1,honey);p.rect(3,25,19,1,'#215371');p.rect(4+t,25,5,1,mint);
      break;
    }
    case 'balance': {
      for(const dx of [-1,1]){
        const x=16+dx*5;
        p.line(16,8,x,17,ink);p.line(16,9,x,18,coral);
      }
      p.oval(16,16,5,5,ink);p.oval(16,16,4,4,'#a33740');p.oval(16,16,3,3,coral);
      p.rect(15,14,2,5,honey);p.rect(14,15,4,1,honey);
      if(t<4)p.rect(14+t,13,2,1,white);
      break;
    }
    case 'beacon': {
      const k=t%4;
      for(const x of [3,28]){
        p.rect(x-1,14,3,10,ink);p.rect(x,16,1,6,wood);p.rect(x-2,13,5,3,umber);
        p.poly([[x-3,13],[x-1,6+k],[x+1,3+k],[x+3,12],[x,15]],coral);
        p.oval(x,11,2,3,honey);p.rect(x,10-k%2,1,4,white);
        p.rect(x+k%3-1,k+1,1,1,honey);
      }
      break;
    }
    case 'quarry': {
      for(const [i,x] of [8,16,23].entries()){
        const k=(t+i*4)%12;
        p.rect(x-3,10,6,2,'#407787');p.rect(x-2,10,4,1,mint);
        if(k>5)continue;
        const y=7-k;
        p.rect(x-1,y,3,1,mint);p.rect(x,y-1,1,3,white);
      }
      break;
    }
    case 'echo': {
      for(const [i,x] of [3,18,26].entries()){
        const k=(t+4*i)%12,y=17-k;
        if(k===11)continue;
        p.oval(x,y,3,2,ink);p.rect(x+1,y-6,2,7,ink);
        const a=i===1?mint:honey;
        p.rect(x+1,y-6,1,7,a);p.rect(x+2,y-6,2,2,a);p.rect(x-2,y-1,4,2,a);
        p.rect(x-1,y-1,2,1,white);
      }
      break;
    }
  }
  return inkCanvas(p.canvas);
}
