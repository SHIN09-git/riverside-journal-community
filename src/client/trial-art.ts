import {owl} from './patrol-art';
import {watchBench} from './clockwork-art';
import {Pixels} from './pixels';
import {wayfarerDevice} from './wayfarer-art';
import {previewTrial,type TrialKind} from '../contracts/field-trial';

const line='#231927',edge='#775140',dark='#423043',wood='#af6145',light='#e89963',
  copper='#c78054',gold='#ffda76',cream='#fff5da',cool='#407787',glass='#77b8b3';
export function trialArt(kind:TrialKind,seed:number,log:readonly number[]=[],note?:number,solved=false) {
  const p=new Pixels(32,28),v=previewTrial(kind,seed,log);
  if(v.kind==='clockwork')return watchBench(0,solved||v.done);
  p.oval(16,25,15,2,'#1e3542');
  const block=(x:number,y:number,w:number,h:number,c:string)=>{
    p.rect(x,y,w,h,line);p.rect(x+1,y+1,w-2,h-2,c);
  };
  const gem=(x:number,y:number,c:string)=>{
    p.rect(x-1,y-2,3,5,c);p.rect(x-2,y-1,5,3,c);p.rect(x-1,y-1,2,1,cream);
  };
  if(v.kind==='patrol') {
    block(2,20,28,6,wood);block(4,17,24,6,edge);
    p.rect(3,21,26,1,light);p.rect(6,23,20,1,edge);
    for(const [x,h] of [[9,0],[23,3]]){
      block(x-4,11+h,9,8-h,copper);
      p.rect(x-3,14+h,7,1,gold);
      owl(p,x,7+h,solved);
    }
    gem(16,20,solved?glass:gold);
  } else if(v.kind==='balance') {
    const tilt=solved?0:Math.max(-3,Math.min(3,Math.round((v.target-v.sum)*.4)));
    block(8,21,16,5,wood);p.rect(9,22,13,1,light);
    block(13,3,6,20,copper);p.rect(14,4,1,17,gold);
    for(let i=0;i<4;i++) p.line(6,6+tilt+i,25,6-tilt+i,[line,light,edge,line][i]);
    gem(16,7,gold);
    for(const [x,y] of [[6,17+tilt],[25,17-tilt]]) {
      p.line(x,y-9,x-5,y,copper);p.line(x,y-9,x+5,y,gold);
      p.rect(x-6,y,13,2,line);p.rect(x-5,y,11,1,gold);p.rect(x-3,y+1,7,2,edge);
    }
    p.oval(6,15+tilt,3,2,wood);p.rect(5,12+tilt,3,3,light);p.rect(4,12+tilt,4,1,gold);
    for(let i=0;i<(solved?4:log.length?Math.min(4,v.mask.toString(2).replace(/0/g,'').length):0);i++)
      block(22+i%2*3,14-tilt-Math.floor(i/2)*3,4,4,cool);
  } else if(v.kind==='echo') {
    block(4,20,24,6,wood);p.rect(5,21,22,2,light);
    for(const x of [6,24]) {block(x-1,4,4,18,edge);p.rect(x,6,1,13,light);}
    for(let i=0;i<5;i++) {
      const x=9+i*3,y=4+Math.abs(3-i);
      p.rect(x,y,3,4,wood);p.rect(x,y,3,1,gold);
      p.rect(x+1,y+3,1,17-y,note===i||solved?gold:glass);
      p.rect(x+1,21,1,3,line);
      if(note===i||solved&&i===2) gem(x+1,14,cream);
    }
    gem(6,5,gold);gem(25,5,gold);
  } else if(v.kind==='beacon') {
    block(3,22,26,4,edge);block(5,1,22,22,wood);block(7,3,18,18,dark);
    for(let i=0;i<9;i++) {
      const x=10+i%3*6,y=6+Math.floor(i/3)*6;
      if(solved||v.board>>i&1) gem(x,y,gold);
      else {p.oval(x,y,2,2,line);p.rect(x-1,y-1,3,2,cool);}
    }
    p.rect(4,23,24,1,light);
  } else return wayfarerDevice(v.kind,solved||v.done);
  return p.canvas;
}
