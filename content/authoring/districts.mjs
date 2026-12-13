// Sub-layouts reuse a kit's named slots. They can be selected by the compiler
// without asking a writer to remember more IDs or draw a second path graph.
import {tradeAt} from '../../src/contracts/landscape.ts';
const land=(x,y,w,h,tile)=>({x,y,w,h,tile});

function splitPier(layout) {
  // Two neighbourhoods at low tide. The wooden crosswalk between them
  // is a shortcut, and the channel stays open north of the two landings.
  const patches=[land(0,0,26,17,'w'),land(5,6,7,7,'c'),land(14,6,10,7,'c'),
    land(7,3,3,6,'b'),land(17,4,4,3,'b'),land(3,10,5,3,'b'),
    land(10,7,6,2,'b'),land(10,7,2,2,'c'),land(11,11,5,2,'b'),
    land(6,9,6,2,'p'),land(15,9,8,2,'p'),land(14,12,8,3,'s'),
    land(8,12,6,3,'s'),land(11,13,5,4,'b'),land(22,7,4,5,'g')];
  const props=[['boat',3,4],['boat',12,3],['boat',4,15],['stall',16,7],['stall',21,10,1],
    ['lantern',6,8],['lantern',11,6],['lantern',18,6],['lantern',9,12],['lantern',16,13],
    ['barrel',5,9],['crate',6,9],['crate',19,5],['barrel',20,5],['bench',10,10],
    ['fence',23,7],['shelter-grove',24,8],['waypost',11,13],['verge',18,14,2],
    ['crate',15,11],['barrel',17,14],['verge',8,13,1],['lantern',22,11]];
  return {...layout,patches,props};
}
function harborCut(layout) {
  // Safe western approach, lighthouse on the middle headland, eastern
  // signal across a narrow arm of the sea. The lower beach loops inland.
  const patches=[land(0,0,26,6,'w'),land(0,6,2,11,'w'),land(4,6,14,5,'c'),
    land(7,3,3,6,'b'),land(17,5,9,9,'w'),land(18,4,4,4,'b'),land(17,6,1,2,'c'),
    land(18,7,5,6,'c'),land(16,8,4,2,'b'),land(19,12,3,4,'s'),
    land(12,12,8,3,'p'),land(12,13,3,4,'p'),land(4,9,10,3,'p'),
    land(4,10,3,5,'b'),land(7,13,3,4,'w'),land(2,13,5,4,'s'),
    land(22,14,4,3,'w'),land(3,10,3,3,'b')];
  const props=[['boat',4,4],['boat',12,3],['boat',24,14],['stall',16,7],['stall',21,10,1],
    ['lantern',6,8],['lantern',11,6],['lantern',18,6],['lantern',16,12],['lantern',20,13],
    ['barrel',5,9],['crate',6,9],['crate',19,5],['barrel',20,5],['bench',10,10],
    ['rock',2,9],['oak',4,15],['pine',10,15],['waypost',11,13],['verge',6,15,2],
    ['verge',11,11],['verge',3,14,1],['rock',21,15],['lantern',15,10]];
  return {...layout,patches,props};
}
function windRidge(layout) {
  const patches=[land(12,13,4,6,'p'),land(4,12,13,3,'p'),land(4,6,3,7,'p'),
    land(6,5,15,2,'p'),land(12,3,10,5,'s'),land(16,4,5,4,'p'),land(20,6,3,8,'p'),
    land(18,12,7,2,'s'),land(0,8,15,2,'w'),land(8,8,10,3,'w'),land(14,10,5,2,'w'),
    land(17,11,2,8,'w'),land(4,8,3,2,'b'),land(15,13,5,2,'b'),
    land(12,7,2,5,'b'),land(11,11,4,2,'p'),land(9,5,6,3,'p')];
  const props=layout.props.filter(([kind,x])=>!(x===14 && kind==='roadside-grove')&&!(x===13 && kind==='lantern'));
  props.push(['lantern',11,7],['fence',15,7],['lantern',14,11],['verge',15,3],['rock',3,6,1]);
  return {...layout,patches,props};
}
function gardenCourt(layout,bend) {
  // A stream feeds two raised beds. Both paths under the arbour reconnect
  // before the exit. All regular and alternate actor slots remain walkable.
  const patches=[land(0,0,3,15,'w'),land(2,6,2,4,'w'),land(3,7,17,2,'p'),
    land(10,7,3,8,'p'),land(3,7,2,2,'b'),land(6,9,12,3,'c'),
    land(8,8,3,5,'p'),land(12,10,6,2,'p'),land(20,0,2,15,'w'),land(19,9,1,4,'w'),
    land(18,7,4,2,'b'),land(4,2,2,4,'s'),land(17,2,2,4,'p'),
    bend?land(9,4,8,4,'c'):land(5,4,6,4,'c')];
  const props=layout.props.filter(([k])=>!['crate','bench','fence','waypost','verge'].includes(k));
  props.push(['fence',5,5],['fence',6,5],['fence',18,5],['lantern',9,12],['lantern',14,12],
    ['verge',4,10,1],['verge',16,12,2],['verge',5,13,2],
    ['verge',18,6],['verge',8,13,1],['verge',15,4,1],['verge',17,2],['verge',19,2,1],
    ['verge',17,4,1],['verge',19,4,2],['verge',4,3],['verge',14,6,1]);
  return {...layout,props,patches};
}
export function district(layout,plan,story,moments) {
  if(!story?.episode?.site || story.episode.route || moments.some(m=>m.tile||m.choices.some(c=>c.land)))return layout;
  const title=story.name,trade=tradeAt(title,story.episode.site.people);
  if(plan.kitId==='kit/roadside-station/v1' && trade==='glass')return gardenCourt(layout,plan.variant==='sheltered-bend');
  if(plan.kitId==='kit/river-town/v1' && plan.variant==='tide-lanterns'){
    if(trade==='post'||/水屋|木排|浮村|浮市|水上集|筏市|栈桥群/u.test(title))return splitPier(layout);
    if(trade==='pilot'||/岬|渔村|海崖|渔湾|峭壁港|海螺湾|避风|暗礁/u.test(title))return harborCut(layout);
  }
  if(plan.kitId==='kit/wild-trail/v1' && plan.variant==='lantern-ridge' &&
    (trade==='kite'||/山风|山隘|风口|风车岭|三桥|风铃|风谷|风脊/u.test(title)))return windRidge(layout);
  return layout;
}
