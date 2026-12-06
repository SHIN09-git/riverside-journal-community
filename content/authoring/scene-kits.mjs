const land=(x,y,w,h,tile)=>({x,y,w,h,tile});
const sideBridge=land(20,9,2,1,'b');
const person=(x,y,alternate)=>({role:'person',x,y,...(alternate && {alternate})});
const sign=(x,y,propView)=>({role:'sign',x,y,...(propView && {propView})});
const fixture=(x,y,kind)=>({role:'fixture',x,y,kind});
const foe=(x,y,behaviors)=>({role:'encounter',x,y,behaviors});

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
    name:'路边驿站',recipe:'recipe/village-arrival-v1',use:'接待、查问、路标附近的具体活动',
    limits:'南边走土路进出，停留在主路旁的人可互动。没有可升降的障碍或舞台。',
    variants:{'oak-crossroads':crossroads,'sheltered-bend':shelteredBend}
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
