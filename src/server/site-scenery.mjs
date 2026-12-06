import { blocks, distance, RegionCatalog, same } from '../../content/seed/regions.ts';
import { checkProp, propAssetId, propVariants } from '../contracts/assets.ts';
import { paintLand } from '../contracts/episode.ts';
import { siteRecipes } from '../contracts/scenery.ts';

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

export function composeSite(draft, moments) {
  if (!draft) return null;
  const {scenery, ...site}=draft;
  site.props.forEach((prop,index)=>checkProp(prop,'episode.site.props['+index+']'));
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
