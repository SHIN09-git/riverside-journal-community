import {fixtures,T,type Point} from '../content/isle.ts';
import {last,type Code,type Side,type State} from '../core/model.ts';

// Visual positions only. Each side owns one hull, one eye, one reply flag and
// one line. Never create a second hull at a fixture to illustrate its pull.
const shore:Record<Side,Point>={left:{x:1323,y:392},right:{x:1411,y:392}};
const along=(a:number,b:number,t:number)=>Math.round(a+(b-a)*t);
export const gateSides=['left','right'] as const;
export const portName:Record<Side,string>={left:'左',right:'右'};
const surface=(p:Point)=>({x:(p.x+.5)*T,y:(p.y+.5)*T});
export type Boat={side:Side,hull:Point,eye:Point,flag:Point,reply:Code|null,
  bent:Point[],tight:boolean|undefined,berthed:boolean,pilotAshore:boolean,returned:boolean,cargoVisible:boolean};
export function fleet(s:State,bob=0,progress=1):Boat[]{
  if(!s.entered)return [];
  const selected=last(s,'BerthChosen');
  const moved=selected?.payload.side;
  const reset=s.berth==='empty'&&last(s,'WinchReset')?.id;
  const t=Math.min(1,Math.max(0,progress));
  return gateSides.map(side=>{
    const changing=moved===side,berthed=changing&&s.berth!=='empty';
    const returned=!!(berthed&&s.home&&s.berth==='right');
    const b=surface(fixtures[side==='left'?'gate.baffleLeft':'gate.baffleRight']);
    const pier=surface(fixtures['dock.berth']);
    const start=shore[side];
    const movement=berthed?t:changing&&reset?1-t:0;
    // Northward around the point, then down along the water to the berth.
    const fraction=movement<.76?movement/.76:1;
    const arrival=Math.max(0,(movement-.76)/.24);
    // Lift north of the other canoe before passing it; the moving plate and
    // hull never require drawing a temporary third boat.
    const arc=Math.min(1,movement/.12)*(1-arrival);
    const hull={x:along(start.x,pier.x,fraction),
      y:along(start.y,pier.y-91,arrival)-Math.round(72*arc)+bob};
    const eye={x:hull.x+18,y:hull.y-9};
    const flag={x:hull.x,y:hull.y-54};
    const tight=s.ropes[side],bent:Point[]=[];
    if(!movement){
      const post={x:b.x,y:b.y-5};
      bent.push(post);
      // Distinguish the untouched diagonal, the sagging line, and the straight
      // taut line without using color. Both paths end at the one actual eye.
      if(tight===false)bent.push({x:along(post.x,eye.x,.50)+13,y:along(post.y,eye.y,.49)+18});
      else if(tight===undefined)bent.push({x:along(post.x,eye.x,.58)+3,y:along(post.y,eye.y,.58)+7});
      bent.push(eye);
    }
    return {side,hull,eye,flag,reply:s.replies?.[side]??null,bent,tight,berthed,returned,
      pilotAshore:!!(berthed&&s.berth==='right'&&movement>.94),
      cargoVisible:!!(berthed&&s.berth==='right'&&!s.cargo&&movement>.85)};
  });
}
