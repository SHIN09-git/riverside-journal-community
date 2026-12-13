import {Rubbing} from '../../src/client/rubbing.ts';
import {rubbingArt} from '../../src/client/rubbing-art.ts';
import {clueArt} from '../../src/client/clue-art.ts';
import {mooredCutter} from '../../src/client/bakery-art.ts';
import {RoutinePlay} from '../../src/client/routine-play.ts';
import {routineArt} from '../../src/client/routine-art.ts';
import {nightCrab} from '../../src/client/reef-art.ts';
import {skatingSeal,grandstand} from '../../src/client/rink-art.ts';

const moves={
  apple:[2,0,1,1,0,2],scallion:[0,1,2,2,3],honey:[0,1,1,2],crust:[0,1,2,3],
  bell:[1,0,2],circle:[1,2,0,1],weave:[1,2,1,0,1,2],curtain:[0,1,1,2]
};

export function everyRoutineFrame(add) {
  for(const material of ['bronze','rock','kelp']){
    const clean=new Rubbing(),job={kind:'rub',material,tide:material==='kelp'};
    for(let k=0;k<4;k++){
      if(k)clean.section(k-1);
      add('etching/'+material+'/'+k,rubbingArt(job,clean));
    }
  }
  for(const [task,actions]of Object.entries(moves)){
    const play=new RoutinePlay(task,0);
    const still=(i,picked=-1,age=3000)=>add('stage/'+task+'/'+i,routineArt(play,{picked,age,clock:0,beat:400,pull:0}));
    still(0);
    actions.forEach((key,i)=>{
      const cue=play.tap(key);
      if(!cue||cue==='miss')throw Error('无法演示 '+task+' 第 '+(i+1)+' 步');
      if(['bell','circle','weave'].includes(task)&&i===2)still('half',key,310);
      still(i+1,key);
    });
    if(!play.done)throw Error('没有收尾 '+task);
  }
}
export function tideSprites(add){
  for(let i=0;i<4;i++){
    for(const h of [false,true])add('crab/'+Number(h)+'/'+i,nightCrab(i,h));
    add('seal/right/'+i,skatingSeal(i,1));add('seal/left/'+i,skatingSeal(i,-1));
    add('seal/bow/'+i,skatingSeal(i,1,true));
  }
  add('cutter/moored',mooredCutter());
  add('sale/full',clueArt('cauldron'));add('sale/empty',clueArt('cauldron',true));
  for(let i=0;i<3;i++)add('bench/'+i,grandstand(i));
}
