import type {PackSaddleAction,PackSaddleCargo,PackSaddlePosition} from '../contracts/pack-saddle';
import {packSaddleCargo,packSaddleLoads} from '../world/pack-saddle';
import type {World} from '../world/store';
import type {Dialogue} from './dialogue';
import {btn} from './panels';
import {escapeHtml} from './text';

function moveButton(action:PackSaddleAction,label:string,description:string) {
  return '<button type="button" class="action" data-act="white:'+action+'" aria-label="'+escapeHtml(description)+'">'+label+'</button>';
}

function cargoList(cargo:PackSaddleCargo[],position:PackSaddlePosition,complete:boolean) {
  if(!cargo.length) return '<p class="saddle-empty">'+(position==='ground'?'货都装上了。':'空着')+'</p>';
  return '<ul class="saddle-cargo" role="list">'+cargo.map(id=>{
    const {name,weight}=packSaddleCargo[id];
    const moves=complete?'':position==='ground'?
      moveButton(`saddle-left-${id}`,'挂左','把'+name+'挂左')+moveButton(`saddle-right-${id}`,'挂右','把'+name+'挂右'):
      moveButton(`saddle-ground-${id}`,'卸下','卸下'+name);
    return '<li class="saddle-piece"><span class="saddle-piece-name">'+name+'</span>'+
      '<span class="saddle-piece-weight">'+weight+' 斤</span>'+(moves?'<div class="saddle-moves">'+moves+'</div>':'')+'</li>';
  }).join('')+'</ul>';
}

export function packSaddleDialogue(talk:Dialogue,s:World):Dialogue {
  const packing=s.whitebriar?.packSaddle;
  const complete=!!packing?.completedEvent;
  const loads=packSaddleLoads(packing?.positions);
  const {left,right,ground}=loads;
  const difference=left.weight-right.weight;
  const tilt=difference>0?'left':difference<0?'right':'level';
  let balance:string;
  if(complete) balance='试走时，两头都稳。';
  else if(difference) balance=(tilt==='left'?'左':'右')+'头低，比另一边重 '+Math.abs(difference)+' 斤。';
  else if(!left.weight) balance='空驮架横着。';
  else balance=ground.cargo.length?'驮架平着，货还没装完。':'两头一样沉，可以牵驴试走。';
  talk.lines.push(complete?
    '粮仓门上挂着送往桥头的货签。管粮的把你试成的装法抄在背面，下回好照着装。':
    '桥头修路的人等着这批货。把地上的货都挂到驴背两侧，两头一样沉，再牵它走两步。');
  const sides=(['left','right'] as const).map(position=>{
    const side=loads[position];
    return '<section class="saddle-side" data-side="'+position+'"><h3>'+(position==='left'?'左侧':'右侧')+
      ' <span>'+side.weight+' 斤</span></h3>'+cargoList(side.cargo,position,complete)+'</section>';
  }).join('');
  const onGround=complete?'':'<section class="saddle-ground"><h3>地上的货 <span>'+ground.cargo.length+' 件</span></h3>'+
    cargoList(ground.cargo,'ground',false)+'</section>';
  talk.composer='<section class="saddle-board" aria-label="驮架摆放"'+(complete?' data-complete':'')+'>'+
    '<p class="saddle-balance" role="status" data-tilt="'+tilt+'">'+balance+'</p>'+
    '<div class="saddle-loads" data-tilt="'+tilt+'"><div class="saddle-beam" aria-hidden="true"></div>'+sides+'</div>'+onGround+'</section>';
  if(!complete) talk.replies.push(btn('white:saddle-test','牵驴试走',true),btn('white:saddle-reset','全部卸下',false,!left.weight && !right.weight));
  talk.replies.push(btn('close',complete?'离开':'先离开'));
  return talk;
}
