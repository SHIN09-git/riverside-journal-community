import type {Place} from '../../content/seed/regions';
import type {Allocation} from '../contracts/water-day';
import {Pixels} from './pixels';

// Shared wood, water, stone and foliage colours for the objects the player handles.
export const valleyPalette={ink:'#3b483b',wood:'#8e6544',lightWood:'#c99c64',straw:'#ecd49a',
  stone:'#879388',silt:'#a56d52',water:'#538d88',foam:'#afd3bb',leaf:'#659362',shade:'#4d704e'};

export function riverArt(kind:NonNullable<Place['sprite']>,flow:Allocation,working=false) {
  const p=new Pixels(30,30), c=valleyPalette;
  p.oval(15,26,12,2,'#83906b');
  switch(kind) {
    case 'sluice': {
      p.rect(3,17,24,8,c.wood);p.rect(5,18,20,4,c.water);
      for(const x of [4,13,22]) {p.rect(x,9,4,16,c.ink);p.rect(x,9,2,14,c.lightWood);}
      p.rect(3,8,24,3,c.wood);p.rect(3,8,24,1,c.straw);
      const tip=flow==='mill'?6:flow==='nursery'?24:15;
      p.line(15,15,tip,4,c.ink);p.line(16,15,tip+1,4,c.lightWood);p.rect(tip-1,3,4,3,c.silt);
      p.rect(flow==='mill'?6:flow==='nursery'?19:12,22,5,2,c.foam);break;
    }
    case 'watermark':
      p.poly([[9,26],[11,5],[18,3],[20,25]],c.stone);p.line(12,6,12,23,c.straw);
      for(const y of [10,14,18,22]) p.rect(13,y,y===14?6:3,1,c.ink);
      p.rect(10,16,9,2,c.silt);break;
    case 'high-ruts':
      for(const x of [3,13]) {
        p.line(x,25,x+11,13,c.lightWood);p.line(x+1,25,x+12,13,c.wood);
        p.rect(x+4,21,2,2,c.stone);p.rect(x+9,15,3,1,c.straw);
      }
      p.rect(7,17,2,2,c.wood);p.rect(11,12,2,2,c.wood);break;
    case 'tow-marks':
      p.poly([[2,24],[5,26],[21,19],[22,16]],c.silt);p.line(3,24,21,17,c.wood);
      p.rect(19,10,5,12,c.wood);p.rect(19,9,5,3,c.lightWood);
      p.line(7,22,22,15,c.straw);p.line(22,16,12,24,c.straw);p.rect(19,15,5,2,c.ink);break;
    case 'timber':
      p.poly([[3,22],[22,11],[27,15],[8,27]],c.wood);p.line(5,22,23,12,c.lightWood);
      p.oval(7,24,5,3,c.lightWood);p.oval(7,24,2,1,c.wood);
      for (const x of [14,17]) p.line(x,17,x+3,21,c.straw);break;
    case 'crate':
      p.rect(4,15,22,11,c.wood);p.rect(5,16,20,2,c.lightWood);p.rect(7,20,16,1,c.ink);
      p.oval(11,13,6,4,c.straw);p.oval(21,14,4,3,c.lightWood);p.rect(10,7,3,4,c.wood);
      p.rect(20,17,3,5,'#e8ddbe');break;
    case 'millwheel': {
      p.rect(9,22,4,5,c.wood);p.rect(20,22,4,5,c.wood);p.oval(15,15,11,11,c.ink);
      p.oval(15,15,9,9,c.lightWood);p.oval(15,15,7,7,flow==='mill'?c.water:c.stone);
      for(let i=0;i<6;i++) {const a=i*Math.PI/3+(working ? .35 : 0);p.line(15,15,15+9*Math.cos(a),15+9*Math.sin(a),c.wood);}
      p.oval(15,15,2,2,c.straw);break;
    }
    case 'seedbed':
      p.poly([[2,20],[19,14],[28,19],[10,26]],c.wood);
      for(const [x,y] of [[8,20],[14,19],[20,17],[19,22]]) {
        const top=y-(flow==='nursery'?5:2);
        p.line(x,y,x+1,top,c.shade);p.rect(x-2,top,3,2,c.leaf);p.rect(x+1,top-1,3,2,flow==='nursery'?'#abc47d':c.lightWood);
      }
      break;
  }
  return p.canvas;
}
