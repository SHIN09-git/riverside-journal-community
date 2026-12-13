const land=(x,y,w,h,tile)=>({x,y,w,h,tile});
const sideBridge=land(20,9,2,1,'b');
const person=(x,y,alternate)=>({role:'person',x,y,...(alternate && {alternate})});
const sign=(x,y,propView)=>({role:'sign',x,y,...(propView && {propView})});
const fixture=(x,y,kind)=>({role:'fixture',x,y,kind});
const foe=(x,y,behaviors)=>({role:'encounter',x,y,behaviors:[...behaviors,'charge','moth','fox']});

const crossroads={
  width:22,height:15,ground:'g',
  patches:[land(10,7,3,8,'p'),land(2,6,17,3,'p'),land(5,4,7,2,'c'),land(14,9,5,3,'s')],
  props:[['cottage',7,5],['entry-grove',5,10],['shelter-grove',17,4],['waypost',9,9],
    ['bench',7,7],['fence',2,5],['fence',3,5],['crate',10,4],['lantern',11,6],
    ['roadside-grove',18,10],['verge',8,12],['verge',14,13],['verge',4,7],['verge',5,5,1],['verge',18,12,2]],
  slots:{reception:person(8,6,{x:10,y:6}),inquiry:person(16,9),trail:sign(14,7),
    notice:sign(9,11,'reading-desk'),rest:sign(16,11,'bench')}
};
const shelteredBend={
  width:22,height:15,ground:'g',
  patches:[land(10,9,3,6,'p'),land(10,8,8,2,'p'),land(16,3,2,5,'p'),land(10,4,6,4,'c'),land(4,9,5,3,'s')],
  props:[['cottage',12,5],['entry-grove',7,6],['shelter-grove',5,4],['waypost',13,10],
    ['bench',13,7],['fence',19,5],['fence',19,6],['crate',10,6],['lantern',16,7],
    ['roadside-grove',6,12],['verge',8,10],['verge',15,12],['verge',18,8],['verge',10,5,1],['verge',4,11,2]],
  slots:{reception:person(15,6,{x:14,y:6}),inquiry:person(6,10),trail:sign(17,8),
    notice:sign(12,11,'reading-desk'),rest:sign(7,11,'bench')}
};

// The station slots always keep their roles. A short brief can use any of
// these locations without the writer having to calculate a single tile.
const tideLanterns={
  width:26,height:17,ground:'g',soundscape:'tidal-quay',
  patches:[land(0,0,26,6,'w'),land(0,6,5,11,'w'),land(5,6,21,3,'c'),
    land(7,3,3,6,'b'),land(17,4,4,3,'b'),land(3,10,5,3,'b'),land(8,9,12,3,'p'),
    land(12,12,3,5,'p'),land(17,12,5,2,'s'),land(5,13,3,4,'s'),land(0,15,7,2,'w')],
  props:[['boat',3,4],['boat',14,3,0],['boat',2,14],['stall',16,7],['stall',21,10,1],
    ['lantern',6,8],['lantern',11,6],['lantern',18,6],['lantern',9,12],['lantern',16,13],
    ['barrel',5,9],['crate',6,9],['crate',19,5],['barrel',20,5],['bench',10,10],
    ['fence',23,7],['shelter-grove',24,8],['entry-grove',23,14],['waypost',11,13],
    ['verge',18,14,2],['verge',10,15],['verge',8,13,1]],
  slots:{reception:person(16,8,{x:15,y:8}),inquiry:person(7,10),trail:sign(18,9),
    notice:sign(10,7,'reading-desk'),rest:sign(19,12,'bench'),pier:sign(8,3),vendor:person(21,11),
    boatman:person(4,11),cargo:sign(19,6),watch:foe(21,8,['mark','pursue','guard'])}
};
const millIsland={
  width:26,height:18,ground:'g',soundscape:'working-mill',
  patches:[land(0,8,26,3,'w'),land(0,6,11,2,'s'),land(0,11,22,2,'s'),land(12,10,3,8,'p'),
    land(10,6,11,2,'p'),land(9,3,9,3,'c'),land(12,8,3,3,'b'),land(5,8,2,3,'b'),
    land(19,5,4,3,'c'),land(4,12,6,3,'p'),land(8,12,12,1,'p'),land(22,9,4,4,'w')],
  props:[['lodge',8,5],['fence',3,7],['shelter-grove',17,4],['roadside-grove',22,4],
    ['entry-grove',4,5],['garden',20,6],['barrel',11,5],['crate',12,5],['crate',20,12],
    ['log',15,14],['lantern',11,11],['lantern',15,7],['roadside-grove',6,16],['bench',8,13],
    ['verge',10,16],['verge',16,15],['verge',23,14,1],['oak',22,15],['fence',16,12]],
  slots:{reception:person(9,6,{x:10,y:6}),inquiry:person(17,11),trail:sign(4,11),
    notice:sign(14,5,'reading-desk'),rest:sign(18,6,'bench'),pier:sign(21,7),vendor:person(7,12),
    boatman:person(19,13),cargo:sign(9,11),watch:foe(18,7,['mark','pursue','guard'])}
};
const fernGully={
  width:26,height:18,ground:'g',soundscape:'deep-wood',
  patches:[land(12,12,3,6,'p'),land(6,11,12,2,'p'),land(6,6,2,5,'p'),land(7,5,8,2,'p'),
    land(15,4,5,5,'c'),land(10,7,3,4,'w'),land(12,8,6,2,'w'),land(17,9,2,9,'w'),
    land(16,12,6,2,'b'),land(20,8,2,5,'s'),land(7,14,4,2,'s')],
  props:[['entry-grove',6,4],['shelter-grove',10,4],['ruin',17,4,2],['roadside-grove',14,3],
    ['shelter-grove',22,5],['entry-grove',4,9],['roadside-grove',9,9],['shelter-grove',4,14],
    ['entry-grove',23,16],['roadside-grove',16,16],['oak',21,8,1],['lantern',14,7],
    ['oak',10,15],['log',15,10],['rock',9,13,1],['rock',16,5],['rock',22,11],['waypost',11,12],
    ['verge',8,7,1],['verge',7,13,2],['verge',15,15],['verge',22,8],['verge',5,11,1]],
  slots:{reception:person(8,11,{x:7,y:11}),inquiry:person(20,11),trail:sign(8,6),
    notice:sign(16,7),rest:sign(8,14,'bench'),lookout:sign(20,5),ranger:person(15,6),
    cache:sign(21,14),stalker:foe(13,5,['guard','mark','pursue']),scout:foe(20,10,['mark','pursue'])}
};
const lanternRidge={
  width:28,height:19,ground:'g',soundscape:'deep-wood',
  patches:[land(12,13,4,6,'p'),land(4,12,13,3,'p'),land(4,6,3,7,'p'),
    land(6,5,15,2,'p'),land(12,3,10,5,'s'),land(16,4,5,4,'p'),land(20,6,3,8,'p'),
    land(18,12,7,2,'s'),land(1,8,14,2,'w'),land(9,9,7,2,'w'),land(14,10,5,2,'w'),
    land(17,11,2,8,'w'),land(4,8,3,2,'b'),land(16,13,4,2,'b'),land(21,9,2,2,'s')],
  props:[['shelter-grove',4,4],['entry-grove',9,4],['roadside-grove',14,3],['shelter-grove',22,3],
    ['entry-grove',25,7],['entry-grove',24,12],['roadside-grove',22,17],['shelter-grove',10,17],
    ['roadside-grove',4,17],['shelter-grove',2,12],['oak',11,12],['oak',2,7],['log',20,16],
    ['lantern',4,7],['lantern',6,10],['lantern',16,12],['lantern',19,15],['lantern',13,7],
    ['ruin',18,3,2],['waypost',12,14],['rock',19,10],['rock',8,11],['rock',25,15],
    ['verge',3,15],['verge',8,7,1],['verge',21,4,2],['verge',11,6],['verge',23,8,1]],
  slots:{reception:person(9,13,{x:10,y:14}),inquiry:person(20,13),trail:sign(6,5),
    notice:sign(22,8),rest:sign(15,15,'bench'),lookout:sign(14,4),ranger:person(8,6),
    cache:sign(22,14),stalker:foe(17,6,['guard','mark','pursue']),scout:foe(4,13,['mark','pursue'])}
};
// The lake divides the camel road from the old arch. You can reach both
// banks by the north ford or take the narrow bridge from the market.
const starOasis={
  width:28,height:19,ground:'g',soundscape:'desert-wind',
  patches:[land(13,12,3,7,'p'),land(5,10,18,3,'p'),land(5,5,5,6,'s'),land(7,4,15,2,'p'),
    land(20,5,3,7,'p'),land(16,12,8,3,'s'),land(10,7,8,4,'w'),land(12,6,5,6,'w'),
    land(17,8,2,2,'w'),land(12,11,2,4,'w'),land(11,12,2,2,'w'),land(14,11,2,1,'w'),
    land(11,11,5,1,'b'),land(18,3,5,2,'c')],
  props:[['ruin',20,4,2],['roadside-grove',5,5],['shelter-grove',11,3],['oak',23,6],
    ['entry-grove',4,13],['oak',9,13],['rock',8,4],['oak',18,7],['rock',23,10],
    ['lantern',9,9],['lantern',19,9],['stall',21,14,1],['crate',23,14],['well',7,8],
    ['rock',5,15],['log',24,15],['waypost',16,15],['barrel',19,14],
    ['entry-grove',10,16],['roadside-grove',25,13],['rock',24,3,1],['verge',6,6],['verge',9,15,1],
    ['verge',16,12,2],['verge',20,16],['verge',8,10],['verge',5,11,1]],
  slots:{reception:person(17,13,{x:16,y:14}),inquiry:person(7,10),trail:sign(6,9),
    notice:sign(20,11,'reading-desk'),rest:sign(15,14,'bench'),lookout:sign(19,5),ranger:person(12,5),
    cache:sign(7,14),stalker:foe(6,7,['guard','mark','pursue']),scout:foe(21,7,['mark','pursue'])}
};
const quarryPool={
  width:25,height:18,ground:'g',soundscape:'hollow-quarry',
  patches:[land(0,0,25,8,'c'),land(2,6,19,6,'c'),land(11,11,3,7,'p'),land(4,12,15,2,'s'),
    land(0,0,5,9,'w'),land(4,0,7,5,'w'),land(3,4,5,3,'w'),land(15,8,10,2,'w'),
    land(19,8,2,2,'b'),land(16,10,8,4,'c'),land(8,7,4,2,'s')],
  props:[['ruin',14,4,1],['wall-fragment',11,4],['wall-fragment',16,4],['wall-fragment',17,4],
    ['wall-fragment',17,5],['rock',8,6],['rock',5,8,1],['rock',6,7],['rock',17,11],
    ['log',11,10],['rock',20,5,1],['crate',21,6],['crate',22,6],['barrel',7,12],
    ['broken-banner',15,7],['shelter-grove',22,15],['roadside-grove',6,15],
    ['lantern',10,11],['lantern',20,11],['verge',15,15,1],['verge',16,14],['verge',8,14]],
  slots:{reception:person(9,12,{x:9,y:11}),inquiry:person(19,6),trail:sign(7,8),
    notice:sign(15,5),rest:sign(14,13,'bench'),lookout:sign(21,12),ranger:person(8,10),
    cache:sign(14,3),stalker:foe(13,7,['guard','mark','pursue']),scout:foe(18,12,['mark','pursue'])}
};

const lanternCourt={
  width:24,height:16,ground:'g',
  patches:[land(10,11,4,5,'p'),land(5,7,14,5,'c'),land(8,3,10,4,'b'),land(18,7,3,4,'s')],
  props:[['lodge',5,5],['fence',8,3],['fence',17,3],['lantern',8,7],
    ['lantern',17,7],['lantern',10,4],['lantern',15,4],['bench',7,9],['bench',16,10],
    ['barrel',20,6],['shelter-grove',21,4],['roadside-grove',4,11],['verge',9,13],['verge',15,13],['verge',6,6,1],['verge',20,10,2]],
  slots:{stage:fixture(12,5,'music-stage'),musician:person(10,5),accompanist:person(14,5),
    listener:person(8,9,{x:9,y:9}),host:person(6,7),score:sign(15,6,'reading-desk'),audience:sign(19,8,'bench')},
  mutableLand:[land(18,7,3,4,'c')]
};
const westStage={
  width:24,height:16,ground:'g',
  patches:[land(10,10,4,6,'p'),land(5,7,15,5,'c'),land(5,3,9,4,'b'),land(17,8,3,3,'s')],
  props:[['lodge',18,5],['fence',5,3],['fence',13,3],['lantern',5,7],['lantern',13,7],
    ['lantern',7,4],['lantern',11,4],['bench',7,9],['bench',15,9],['barrel',21,7],
    ['shelter-grove',3,4],['roadside-grove',21,12],['verge',9,13],['verge',16,12],['verge',19,6,1],['verge',4,9,2]],
  slots:{stage:fixture(9,5,'music-stage'),musician:person(7,5),accompanist:person(11,5),
    listener:person(9,8,{x:8,y:8}),host:person(17,7),score:sign(12,6,'reading-desk'),audience:sign(18,9,'bench')},
  mutableLand:[land(17,8,3,3,'c')]
};

function walls(x,y,length,exclude) {
  return Array.from({length},(_,index)=>x+index).filter(column=>column!==exclude)
    .map(column=>['wall-fragment',column,y]);
}
const courtyardSidepath={
  width:25,height:17,ground:'g',
  patches:[land(11,10,3,7,'p'),land(7,11,4,1,'p'),land(14,11,8,1,'s'),
    land(0,9,25,1,'w'),land(11,9,2,1,'b'),land(8,3,12,6,'c'),land(14,6,7,2,'p'),
    land(14,2,5,3,'c'),land(20,7,2,2,'s')],
  props:[...walls(13,2,7),...walls(13,5,7,16),['wall-fragment',13,3],['wall-fragment',13,4],
    ['wall-fragment',19,3],['wall-fragment',19,4],['broken-banner',10,5],['ruin',8,4,2],
    ['lantern',17,6],['crate',18,3],['fence',20,7],['rock',18,10],['log',19,12],
    ['shelter-grove',5,5],['entry-grove',6,13],['roadside-grove',22,4],['rock',7,10,1],
    ['verge',14,13],['verge',22,13],['verge',6,10],['verge',20,13,1]],
  slots:{distress:sign(12,11),clue:sign(8,11),witness:person(14,12,{x:15,y:12}),guard:foe(11,6,['guard','mark']),
    'side-sign':sign(22,12),'side-lever':sign(21,10,'crank'),'sealed-gate':fixture(16,5,'barred-door'),
    'safe-post':sign(15,4,'bench'),letter:sign(18,4,'letter'),notice:sign(13,13)},
  mutableLand:[sideBridge]
};
const flip=(width,x)=>width-1-x;
function mirroredPost(site) {
  const {width}=site;
  const mirrorPoint=p=>({...p,x:flip(width,p.x)});
  const mirrorPatch=p=>({...p,x:width-p.x-p.w});
  return {...site,patches:site.patches.map(mirrorPatch),props:site.props.map(([kind,x,y,v])=>[kind,flip(width,x),y,v ?? 0]),
    slots:Object.fromEntries(Object.entries(site.slots).map(([key,p])=>[key,{
      ...mirrorPoint(p),...(p.alternate && {alternate:mirrorPoint(p.alternate)})
    }])),mutableLand:site.mutableLand.map(mirrorPatch)};
}

export const sceneKits={
  'kit/roadside-station/v1':{
    name:'路边驿站',recipe:'recipe/village-arrival-v1',use:'接待、查问、路标附近的具体活动。花房或温室会沿花床和水道布置，可在窗、花盆或管阀前查验。',
    limits:'南边走土路进出，停留在主路旁的人可互动。没有可升降的障碍或舞台。',
    variants:{'oak-crossroads':crossroads,'sheltered-bend':shelteredBend}
  },
  'kit/river-town/v1':{
    name:'水畔集镇',recipe:'recipe/village-arrival-v1',use:'tide-lanterns 适合码头集市、海上邮局和灯塔，mill-island 是双桥水磨坊。',
    limits:'南路入场。船和水轮是布景，需要亲手查问或操作的东西放进槽位。',variants:{'tide-lanterns':tideLanterns,'mill-island':millIsland}
  },
  'kit/wild-trail/v1':{
    name:'人迹罕至的小径',recipe:'recipe/roadside-clue-v1',use:'fern-gully 林间追踪、采集、遇兽，quarry-pool 矿坑、寻宝与守卫，lantern-ridge 山脊、风筝与索桥，star-oasis 沙漠绿洲与驼队古道。',
    limits:'有水和石迹，能安置两处遭遇。桥和石门是布景。',variants:{'fern-gully':fernGully,'quarry-pool':quarryPool,'lantern-ridge':lanternRidge,'star-oasis':starOasis}
  },
  'kit/inn-courtyard/v1':{
    name:'旅店庭院',recipe:'recipe/inn-courtyard-v1',use:'台上演出、台下听众、谱架或庭院服务',
    limits:'有木台和听众区。用 music-stage 动作开始或结束 market-reel，不能填其他曲目或自定义演奏动作。',
    variants:{'lantern-court':lanternCourt,'west-stage':westStage}
  },
  'kit/ruined-post/v1':{
    name:'废哨所',recipe:'recipe/banner-pass-v1',use:'救援、查旧命令、取被扣的物品',
    limits:'正桥通往守卫场地，侧桥槽初始是水。可以合入北岸门闩。关门内的歇脚位只在门闩抬起后可用。',
    variants:{'courtyard-sidepath':courtyardSidepath,'western-ford':mirroredPost(courtyardSidepath)}
  }
};
