import { blocks, distance, RegionCatalog, same, TILE } from '../../content/seed/regions.ts';
import { sceneKits } from '../../content/authoring/scene-kits.mjs';
import { district } from '../../content/authoring/districts.mjs';
import { checkProp, presentationChoices, propAssetId, propImageIds, propVariants } from '../contracts/assets.ts';
import { personRole } from '../contracts/people.ts';
import { paintLand } from '../contracts/episode.ts';
import { siteRecipes } from '../contracts/scenery.ts';
import { landscapeFor } from '../contracts/landscape.ts';

// An approach framed by low props, a landmark farther back, an open work area,
// and greenery biased toward the outer edge leave a clear line through the site.
const arrangements = {
  courtyard:{
    entry:[['lantern',.36,.79],['lantern',.66,.79]],
    landmark:[['lodge',.27,.32]],
    workArea:[['stall',.72,.41],['crate',.77,.55],['barrel',.84,.57]],
    screen:[['roadside-grove',.17,.61],['fence',.80,.24],['fence',.84,.29]],
  },
  woodland:{
    entry:[['rock',.39,.78],['log',.68,.76]],
    landmark:[['ruin',.60,.29]],
    workArea:[['rock',.78,.55],['log',.82,.59]],
    screen:[['entry-grove',.25,.29],['shelter-grove',.81,.28],['roadside-grove',.84,.48]],
  },
  quay:{
    entry:[['barrel',.36,.79],['lantern',.67,.78]],
    landmark:[['cottage',.25,.32]],
    workArea:[['crate',.70,.42],['crate',.77,.43],['barrel',.79,.55]],
    screen:[['shelter-grove',.19,.25],['fence',.19,.63]],
  }
};
const tallProps = new Set(['oak','pine','entry-grove','shelter-grove','roadside-grove','cottage','lodge','stall','ruin',
  'waypost','broken-banner','sparring-post','wall-fragment']);
const ring = [[-1,-1],[0,-1],[1,-1],[-1,0],[0,0],[1,0],[-1,1],[0,1],[1,1]];
const offsets=[[0,0],[1,0],[-1,0],[0,1],[0,-1],[2,1],[-2,1],[2,-1],[-2,-1]];

function preservePaths(site,entry,exit,targets) {
  const {width,height}=site;
  const terrain=Array(height).fill(site.ground.repeat(width));
  for(const patch of site.patches) paintLand(terrain,patch);
  const catalog=new RegionCatalog({site:{
    id:'site',grid:{width,height,terrain,blocked:Array(height).fill('0'.repeat(width))},
    props:site.props,places:site.people,exits:[exit],
  }});
  const paths=catalog.route('site',entry,p=>same(p,exit)) ?? [];
  for(const target of targets) {
    const steps=catalog.route('site',entry,p=>distance(p,target)<=1);
    if(steps) paths.push(...steps);
  }
  return paths;
}

const siteLandFields=['x','y','w','h','tile'];

const habitatKits={
  mill:['kit/river-town/v1','mill-island'],quay:['kit/river-town/v1','tide-lanterns'],
  oasis:['kit/wild-trail/v1','star-oasis'],
  wood:['kit/wild-trail/v1','fern-gully'],quarry:['kit/wild-trail/v1','quarry-pool']
};
function preferredLandscape(words) {
  const {kind}=landscapeFor(words);
  if((kind==='road'||kind==='wood') && /(?:山脊|风口|风筝岭|纸鸢山|岭上|山顶|山岭|山崖|峡谷|风筝铺|纸鸢铺|kite hill)/iu.test(words) &&
    /风筝|纸鸢|扎筝|放鸢|风铃|风脊|kite/iu.test(words))return ['kit/wild-trail/v1','lantern-ridge'];
  if(kind==='road' && /灯塔|海上邮|离岛|海岬|暗礁|岬角|海崖|海雾|海峡|海螺湾|浮村|浮市|筏市|lighthouse/iu.test(words))return habitatKits.quay;
  return habitatKits[kind];
}
// Only relocate generic station drafts that refer to slots by identity.
// Once the author places a tile, bridge, direction or exit, its position matters.
export function matchKit(draft) {
  const plan=draft.sceneKitPlan;
  if(plan?.kitId!=='kit/roadside-station/v1') return plan;
  const wanted=preferredLandscape(draft.name);
  const {episode:e}=draft;
  if(!wanted || e.route || e.moments.some(m=>m.tile || m.choices.some(c=>c.land)) ||
      /[东西南北](?:岸|面|侧|边|方|头|角|端)|左边|右边|向[东西南北]/u.test(JSON.stringify([draft.arrival,e.site.people,e.moments]))) return plan;
  const [kitId,variant]=wanted;
  const source=sceneKits[plan.kitId]?.variants[plan.variant],target=sceneKits[kitId].variants[variant];
  if(!source || ![...e.site.people,...e.site.encounters].every(({slot})=>source.slots[slot]?.role===target.slots[slot]?.role)) return plan;
  return {kitId,variant,overrides:plan.overrides};
}

// Keep every authored compass direction intact. The old east/west station
// layout has a vacant north bank, so fit a canal there with no slot changes.
function watersideStation(layout,plan,story,moments) {
  if(plan.kitId==='kit/inn-courtyard/v1' && story && !story.episode.route &&
      landscapeFor(story.name).kind==='quay' && !moments.some(m=>m.tile)) {
    // Keep the stage, audience, landing, mutable apron and all named slots.
    // Only freshly compiled places get canals. Existing saves keep their floor.
    const west=plan.variant==='west-stage';
    const water=(x,y,w,h)=>({x,y,w,h,tile:'w'});
    const patches=[...layout.patches,water(0,0,24,2),water(0,2,3,14),water(21,2,3,14),
      water(3,12,7,4),water(14,12,7,4),water(west?3:18,2,3,1)];
    const props=layout.props.filter(([k])=>!['shelter-grove','roadside-grove','verge','barrel'].includes(k));
    props.push(['boat',1,8],['boat',22,11],['boat',west?6:18,14],['barrel',west?19:4,6],
      ['lantern',9,11],['lantern',14,11],['crate',west?4:19,4]);
    return {...layout,patches,props,soundscape:'tidal-quay'};
  }
  if(plan.kitId!=='kit/roadside-station/v1' || !story || story.episode.route ||
      moments.some(m=>m.tile || m.choices.some(c=>c.land))) return layout;
  const kind=preferredLandscape(story.name)===habitatKits.quay?'quay':landscapeFor(story.name).kind;
  if(kind!=='mill' && kind!=='quay') return layout;
  const east=plan.variant==='sheltered-bend';
  const patches=[...layout.patches,{x:0,y:0,w:layout.width,h:3,tile:'w'},
    {x:east?0:20,y:3,w:east?3:2,h:12,tile:'w'}];
  const props=[...layout.props,['lantern',east?9:13,8],['lantern',east?14:6,12],['barrel',east?4:17,8]];
  if(kind==='quay') props.push(['boat',east?6:13,2],['boat',east?1:20,9],['stall',east?16:12,5],['stall',east?6:16,east?9:8,1]);
  else props.push(['dock',east?8:12,3],['crate',east?11:5,6]);
  return {...layout,patches,props,soundscape:kind==='mill'?'working-mill':'tidal-quay'};
}
// A slot names a small work area. Two different unpinned signs may share that
// area, never a tile. Keep the second on the same bank and in the same row.
// Do not relocate actors, fixtures, enemies, explicit alternates or bridge tiles.
function besideSign(layout,at,extras) {
  const terrain=Array.from({length:layout.height},()=>layout.ground.repeat(layout.width));
  for(const patch of layout.patches) paintLand(terrain,patch);
  const reserved=[...extras,...Object.values(layout.slots).flatMap(p=>p.alternate?[p,p.alternate]:[p])];
  const props=layout.props.map(([kind,x,y,variant=0])=>({kind,x,y,variant}));
  const solid=(x,y)=>terrain[y]?.[x] && !['b','w'].includes(terrain[y][x]) &&
    !layout.mutableLand?.some(r=>x>=r.x && y>=r.y && x<r.x+r.w && y<r.y+r.h) &&
    !props.some(p=>same(p,{x,y})||blocks(p,{x,y}));
  const {x,y}=at;
  if(!solid(x,y)) return;
  for(const dx of [2,-2,1,-1]) {
    const q={x:x+dx,y};
    if(q.x<1 || q.x>=layout.width-1 || !solid(q.x,y) || !solid(x+Math.sign(dx),y) ||
        y>=layout.height-5 && Math.abs(q.x-Math.floor(layout.width/2))<=1 ||
        reserved.some(p=>same(p,q)) ||
        ![y-1,y+1].some(row=>solid(q.x,row) && !reserved.some(p=>p.x===q.x && p.y===row))) continue;
    return q;
  }
}

export function compileKitSite(draft,moments,plan,story) {
  if (!draft || 'width' in draft) throw Error('场景组合使用精简 site。只需写入口、人物与遭遇的槽位。');
  const kit=sceneKits[plan.kitId], layout=district(watersideStation(kit.variants[plan.variant],plan,story,moments),plan,story,moments);
  const used=new Set(), overrides=new Set(), extras=[];
  for(const {slot} of plan.overrides) {
    if (!Object.hasOwn(layout.slots,slot) || !layout.slots[slot].alternate || overrides.has(slot))
      throw Error('槽位 '+slot+' 无可用替代位置，或已指定过。');
    overrides.add(slot);
  }
  function place(slot,ordinarySign=false) {
    if(!Object.hasOwn(layout.slots,slot)) throw Error('槽位 '+slot+' 不在选中的构图。');
    if(used.has(slot)){
      const at=layout.slots[slot];
      const point=ordinarySign && at.role==='sign' && !overrides.has(slot) && besideSign(layout,at,extras);
      if(!point) throw Error('槽位 '+slot+' 已占用，附近没有兼容的空位。');
      extras.push(point);
      return {placement:{role:'sign'},...point};
    }
    used.add(slot);
    const placement=layout.slots[slot],{x,y}=overrides.has(slot)?placement.alternate:placement;
    return {placement,x,y};
  }
  const people=draft.people.map(({slot,...person})=>{
    const {placement,x,y}=place(slot,person.role==='sign' && !person.fixture);
    const valid=placement.role==='person' && personRole(person.role) && !person.fixture ||
      placement.role==='sign' && person.role==='sign' && !person.fixture ||
      placement.role==='fixture' && person.role==='sign' && person.fixture?.kind===placement.kind;
    if(!valid) throw Error('人或物 '+person.id+' 与槽位 '+slot+' 的用途不符。');
    return {...person,x,y,...(placement.propView && {propView:placement.propView})};
  });
  const encounters=draft.encounters.map(({slot,...foe})=>{
    const {placement,x,y}=place(slot);
    if(placement.role!=='encounter' || !placement.behaviors.includes(foe.behavior))
      throw Error('遭遇 '+foe.id+' 与槽位 '+slot+' 的行为不符。');
    return {...foe,x,y};
  });
  if([...overrides].some(slot=>!used.has(slot))) throw Error('只可改动本稿确实填入的槽位。');
  for(const node of moments) for(const choice of node.choices) {
    if(choice.land && !layout.mutableLand?.some(edit=>siteLandFields.every(key=>edit[key]===choice.land[key])))
      throw Error('节点 '+node.id+' 的地形变化超出组合登记的桥面或听众区。');
  }
  const props=layout.props.map(([kind,x,y,variant=0])=>({kind,x,y,variant,assetId:propAssetId(kind,variant)}));
  const {width,height,ground,patches}=layout;
  return {width,height,ground,patches,props,people,encounters,passage:draft.passage,open:draft.open,
    soundscape:layout.soundscape ?? siteRecipes[kit.recipe].soundscape,
    ...(people.some(p=>p.fixture?.kind==='music-stage') && {music:'market-reel'})};
}

export function authorKitChoices(request) {
  const words=request.journey?.goal ?? request.story?.detail ?? '';
  const preferred=preferredLandscape(words)?.[0] ?? (/乐队|演出|乐手|旅店|听曲/u.test(words)?'kit/inn-courtyard/v1':
    /驿站|马夫|换马|交接簿|回执/u.test(words)?'kit/roadside-station/v1':
    /哨所|援救|救人|公主|送信|战斗|盔甲/u.test(words)?'kit/ruined-post/v1':'kit/roadside-station/v1');
  const guide=Object.entries(sceneKits).map(([id,kit])=>({
    id,name:kit.name,use:kit.use,limits:kit.limits,recipe:kit.recipe,soundscape:siteRecipes[kit.recipe].soundscape,
    variants:Object.entries(kit.variants).map(([name,layout])=>({
      name,size:[layout.width,layout.height],...(layout.soundscape && {soundscape:layout.soundscape}),
      slots:Object.entries(layout.slots).map(([name,slot])=>[name,slot.kind ?? slot.role,[slot.x,slot.y],
        ...(slot.alternate?[['alternate',slot.alternate.x,slot.alternate.y]]:[]),
        ...(slot.behaviors?[slot.behaviors]:[])]),
      land:layout.mutableLand ?? [],
      sharedProps:[...new Set(layout.props.flatMap(([kind,,,variant=0])=>propImageIds(kind,variant)))]
    }))
  }));
  guide.sort((a,b)=>Number(b.id===preferred)-Number(a.id===preferred));
  const presentation=presentationChoices();
  return {tilePixels:TILE,kits:guide,people:presentation.people,featuredPeople:presentation.featuredPeople,
    encounters:presentation.encounters,recipes:presentation.recipes.map(([id,use])=>[id,use]),
    recent:(request.recentPlay ?? []).slice(-3).map(({name,sceneKit,novelty})=>({
      name,layout:sceneKit?.variant,actions:novelty?.experience?.actions,results:novelty?.experience?.results
    }))};
}

export function composeSite(draft, moments) {
  if (!draft) return null;
  const {scenery, ...site}=draft;
  if (!('width' in site)) throw Error('精简 site 需要已登记的 sceneKitPlan。');
  // Pick a legal skin only for unpinned, interchangeable decoration. Arrows
  // have direction, trees have different heights. Never change either here.
  site.props=site.props.map((prop,index)=>{
    const count=propVariants(prop.kind),v=prop.variant;
    const cosmetic=count===1 || prop.kind==='rock' || prop.kind==='verge';
    const resolved=cosmetic && prop.assetId==null && Number.isInteger(v) && v>=count && v<=3 ?
      {...prop,variant:v%count} : prop;
    checkProp(resolved,'episode.site.props['+index+']');
    return resolved;
  });
  if (!scenery) return site;

  const {width,height}=site, centre=Math.floor(width/2);
  const props=[...site.props];
  const entry={x:centre,y:height-3};
  const exit={x:centre,y:height-1};
  const targets=[...site.people,...(site.encounters ?? [])];
  const changes=[];
  for(const moment of moments) {
    if(moment.at==='site' && moment.tile && typeof moment.tile==='object') targets.push(moment.tile);
    for(const option of moment.choices) if(option.land) changes.push(option.land);
  }
  const recipe=siteRecipes[scenery];
  const reserved=[...targets,entry,exit];
  if(recipe) reserved.push(...preservePaths(site,entry,exit,targets));

  const nearest=[...site.people].sort((a,b)=>
    Math.abs(a.x-entry.x)+Math.abs(a.y-entry.y) - Math.abs(b.x-entry.x)-Math.abs(b.y-entry.y))[0];
  const sightline = [...reserved,...site.props.filter(p=>tallProps.has(p.kind))];
  if(nearest) {
    const span=Math.max(Math.abs(nearest.x-entry.x),Math.abs(nearest.y-entry.y),1);
    for(let step=0;step<=span;step++) sightline.push({
      x:Math.round(entry.x+(nearest.x-entry.x)*step/span),
      y:Math.round(entry.y+(nearest.y-entry.y)*step/span)
    });
  }

  const overlaps=(patch,x,y)=>x>=patch.x && x<patch.x+patch.w && y>=patch.y && y<patch.y+patch.h;
  const occupied=(p,x,y)=>p.x===x && p.y===y || blocks(p,{x,y});
  function clearSite(prop) {
    if (prop.y >= height-5 && Math.abs(prop.x-centre)<=1) return false;
    const cells=[];
    for(let y=prop.y-2;y<=prop.y;y++) for(let x=prop.x-2;x<=prop.x+2;x++)
      if(occupied(prop,x,y)) cells.push({x,y});
    if (tallProps.has(prop.kind) && cells.some(cell=>sightline.some(p=>Math.abs(p.x-cell.x)<=2 && p.y<=cell.y && p.y>=cell.y-4))) return false;

    // Keep a ring around each new piece and off authored routes, interactions and land patches.
    return cells.every(cell=>ring.every(([dx,dy])=>{
      const x=cell.x+dx, y=cell.y+dy;
      return x>=1 && x<width-1 && y>=1 && y<height-1 &&
        !reserved.some(p=>p.x===x && p.y===y) &&
        !changes.some(p=>overlaps(p,x,y)) &&
        !site.patches.some(p=>['p','w','b'].includes(p.tile) && overlaps(p,x,y)) &&
        !props.some(p=>occupied(p,x,y));
    })) && !site.patches.some(p=>p.tile==='w' && overlaps(p,prop.x,prop.y));
  }
  for(const [kind,rx,ry] of recipe?.props ?? Object.values(arrangements[scenery]).flat()) {
    if(props.length>=48) break;
    const anchorX=Math.round((width-1)*rx), anchorY=Math.round((height-1)*ry);
    const variant=kind==='waypost'?0:(anchorX+anchorY)%propVariants(kind);
    for(const [dx,dy] of offsets) {
      const prop={kind,x:anchorX+dx,y:anchorY+dy,variant,assetId:propAssetId(kind,variant)};
      if(clearSite(prop)) {props.push(prop);break;}
    }
  }
  return {...site,props,...(recipe && {soundscape:recipe.soundscape})};
}
