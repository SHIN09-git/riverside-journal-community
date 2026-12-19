import { createHash } from 'node:crypto';
import { RegionCatalog, dirs } from '../../content/seed/regions.ts';
import { authoredDestination, choiceChanges, conversationChoices, EpisodeCheckError, paintLand } from '../contracts/episode.ts';
import {workFamily,workPlace} from '../contracts/field-work.ts';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const distinct = a => [...new Set(a)].sort();

// Count walkable connections using the same collision rules as the player, including props and NPCs.
function topology(site) {
  const {width,height} = site;
  const terrain = Array(height).fill(site.ground.repeat(width));
  for (const p of site.patches) paintLand(terrain,p);
  const map = {id:'site',grid:{width,height,terrain,blocked:Array(height).fill('0'.repeat(width))},
    places:site.people,props:site.props,exits:[],paths:[]};
  const start = {x:Math.floor(width/2),y:height-3};
  function measure(catalog) {
    const cells = new Set(), queue = [start];
    let edges = 0, ends = 0;
    for (let i=0;i<queue.length;i++) {
      const p = queue[i], key = p.y*width+p.x;
      if (cells.has(key) || !catalog.walkable('site',p)) continue;
      cells.add(key);
      let degree = 0;
      for (const d of Object.values(dirs)) {
        const q = {x:p.x+d.x,y:p.y+d.y};
        if (!catalog.walkable('site',q)) continue;
        degree++;
        if (!cells.has(q.y*width+q.x)) queue.push(q);
      }
      edges += degree;
      if (degree === 1) ends++;
    }
    return {cells, cycles:edges/2-cells.size+1, ends};
  }
  const initial = new RegionCatalog({site:map}), base = measure(initial);
  const shape = [base.cycles > 1 ? 'mesh' : base.cycles === 1 ? 'loop' : 'path',base.ends > 2 ? 'branches' : 'direct'].join('-');
  return {shape,land(patch) {
    if (!patch) return null;
    const after = measure(initial.changeLand('site',patch));
    const offPatch = i => {
      const x = i%width, y = Math.floor(i/width);
      return x < patch.x || x >= patch.x+patch.w || y < patch.y || y >= patch.y+patch.h;
    };
    if ([...after.cells].some(i=>offPatch(i) && !base.cells.has(i))) return 'joins-banks';
    if ([...base.cells].some(i=>offPatch(i) && !after.cells.has(i))) return 'separates-banks';
    if (after.cells.size !== base.cells.size) return 'changes-path';
    return 'surface';
  }};
}

export function describeEpisode(draft, world) {
  const {anchor,site,moments} = draft.episode;
  const graph = site && topology(site);
  const roles = new Map(world.places.map(p=>[p.id,p.kind]));
  for (const p of site?.people ?? []) roles.set(p.id,p.role);
  const changes = new Set(), areas = new Set(), operations = new Set(), endings = new Set(), decisions = new Set();
  const constraints=new Set(), results=new Set(), coreNodes=new Map();
  const landKinds = new Map();
  for (const n of moments) for (const c of n.choices) {
    if (c.visitor) roles.set(c.visitor.id,c.visitor.role);
    if (c.land) landKinds.set(c.land,graph?.land(c.land));
  }
  const kind = id => roles.get(id) ?? (id === 'site' ? 'new-area' : 'known-area');
  const at = id => world.places.find(p=>p.id===id)?.region ?? (world.areas?.some(a=>a.id===id) ? id : 'site');
  const seen = new Map();
  const actual = new Map();
  const edits=(id,i)=>choiceChanges(draft.episode,id,i);
  function localEffects(c,n,i) {
    const arrival=n.on==='traverse'?authoredDestination(draft.episode,world,n.at,c.via):null;
    return [arrival,c.pay,c.gain,c.open,c.land,c.visitor && [c.visitor.near,c.visitor.id],c.witness?.at,
      c.next ? actual.get(c.next) : null,edits(n.id,i)];
  }
  function shape(id) {
    if (seen.has(id)) return seen.get(id);
    const n = moments.find(n=>n.id===id);
    const operation=n.trial ?? (n.on==='work'?workFamily(n.at):n.on);
    if(n.trial) constraints.add('trial-'+n.trial);
    const siteId=n.on==='work'?workPlace(n.at):n.at;
    const routeEnds=n.on==='traverse'?new Set(n.choices.map(c=>authoredDestination(draft.episode,world,n.at,c.via))):undefined;
    const routeKind=routeEnds && (routeEnds.size>1?'diverging-roads':n.choices.length>1?'parallel-roads':'specific-road');
    areas.add(at(siteId));
    const outcomes = n.choices.map((c,i)=>{
      const effects = [c.pay && 'spend-'+c.pay.item,c.gain && 'gain-'+c.gain.item,c.open && 'open-route',
        c.land && landKinds.get(c.land),c.visitor && 'move-resident',c.witness && 'testimony',...edits(n.id,i).map(p=>p.kind)].filter(Boolean);
      for (const effect of effects) changes.add(effect);
      if (c.visitor) areas.add(at(c.visitor.near));
      if (c.witness) areas.add(at(c.witness.at));
      if (!c.next) endings.add(operation);
      return [c.next && shape(c.next),effects,c.witness && kind(c.witness.at),c.visitor && kind(c.visitor.near)];
    });
    const coreOutcomes=n.choices.map((c,i)=>{
      const effects=[c.open && 'open-route',c.land && landKinds.get(c.land),c.witness && 'testimony',
        ...edits(n.id,i).map(p=>p.kind)].filter(Boolean);
      if(c.pay) constraints.add('spend-'+c.pay.item+'-'+c.pay.amount);
      const promised=draft.episode.playContract?.promises.some(p=>p.payoffRefs.some(r=>r.nodeId===id &&
        r.choiceIndex===i && r.expectedEffect.kind==='gain'));
      if(promised && c.gain) effects.push('promised-'+c.gain.item);
      for(const effect of effects) results.add(effect);
      return [c.next && coreNodes.get(c.next),c.pay,effects];
    });
    coreNodes.set(id,digest([operation,n.item,kind(siteId),n.tile==='changed-land',routeKind,
      distinct(coreOutcomes.map(outcome=>JSON.stringify(outcome)))]));
    if (n.choices.length>1) {
      const conversation=conversationChoices(draft.episode,n);
      const actionable = n.choices.map((c,i)=>JSON.stringify(localEffects(c,n,i)));
      if (!conversation && new Set(actionable).size===1) throw new EpisodeCheckError('节点 '+n.id+' 的「'+n.choices.map(c=>c.label).join('」和「')+
        '」有相同的代价、落点、受影响对象及后续操作。若是进场动作可合为一项；若是分岔，给其中一项可以实际执行的不同后果。',
      'equivalent_choices',['episode','moments',moments.indexOf(n),'choices'],undefined,
      {nodeIds:[n.id],choiceIndexes:n.choices.map((_,index)=>index)});
      if(conversation) decisions.add(n.choices.some(c=>c.action?.kind==='express')?'expression':'conversation');
      else if(n.on==='traverse') decisions.add('route-choice');
      else if (n.choices.some(c=>c.pay)) {
        const available = n.choices.filter(c=>!c.pay || (world.resources?.[c.pay.item] ?? 0)>=c.pay.amount).length;
        decisions.add(available===n.choices.length ? 'resource-tradeoff' : available===0 ? 'needs-supplies' : 'limited-alternatives');
      } else decisions.add(n.choices.some(c=>c.land || c.open) ? 'route-choice' : 'outcome-choice');
    }
    operations.add(operation);
    const signature=[operation,n.item ?? null,kind(siteId),n.tile==='changed-land' ? 'changed-crossing' : !!n.tile,
      outcomes.map(x=>JSON.stringify(x)).sort()];
    if(routeEnds) {
      for(const end of routeEnds) if(end) areas.add(end);
      signature.push(routeKind);
    }
    const key=digest(signature);
    actual.set(id,digest([n.on,n.at,n.item,n.tile,n.choices.map((c,i)=>JSON.stringify(n.on==='traverse'?[c.via,localEffects(c,n,i)]:localEffects(c,n,i))).sort()]));
    seen.set(id,key); return key;
  }
  const tree = shape(moments[0].id);
  const space = graph ? graph.shape : areas.size>1 ? 'linked-old-areas' : 'one-old-area';
  const connection=draft.episode.route ? site?'through-site':'old-shortcut' : undefined;
  if(connection) changes.add(connection);
  const shapeParts=connection?[tree,space,connection]:[tree,space];
  const hazards=distinct((site?.encounters ?? []).map(e=>e.behavior));
  if(hazards.length) shapeParts.push(hazards);
  const executable=draft.episode.field,mechanic=executable&&['field',executable.version,executable.kind,executable.challenge];
  // Field nodes are only the envelope. Identity comes from executable behaviour,
  // never a stage name, picture, line of dialogue or the side of a vehicle.
  const signal=executable?.signal;
  const signalCore=signal&&[...mechanic,signal.copy,signal.test,signal.helperLine==='isolated'?'solo':'assisted'];
  const pattern = digest(signalCore?[...signalCore,signal.helperLine??'public',signal.recovery??'desk']:mechanic??shapeParts);
  const novelty = {operation:[...operations].sort().join('+'),decision:[...decisions].sort().join('+') || 'action-sequence',
    completion:[...endings].sort().join('+'),space,effects:distinct([...changes]),rhythm:operations.has('victory') || operations.has('evade') ? 'challenge' :
      moments.some(n=>n.on==='reach') ? 'discovery' : !site ? 'old-consequence' : 'encounter',
    relation:site ? areas.size>1 ? 'new-and-old' : 'new-place' : 'old-place',structure:pattern};
  const goal=draft.episode.playContract?.purpose ?? novelty.rhythm;
  const encounterShape=(site?.encounters ?? []).map(({behavior,x,y})=>{
    const nearSpawn=y>=Math.floor(site.height/2),edge=x<3 || x>=site.width-3;
    return behavior+'-'+(nearSpawn?'near':'far')+'-'+(edge?'edge':'inside');
  }).sort();
  const actions=signal?['pact','transmit','compare-replies',signal.test,'admit','grant-access']:moments.map(n=>n.trial ?? (n.on==='work'?workFamily(n.at):n.on));
  const decision=novelty.decision;
  const limits=distinct([...constraints,
    ...(signal?['copy-'+signal.copy,'help-'+(signal.helperLine??'public'),'undo-'+(signal.recovery??'desk')]:[]),...encounterShape,...(connection?[connection]:[])]);
  novelty.experience={goal,actions,constraints:limits.slice(0,20),decision,space,results:distinct([...results]).slice(0,20),
    core:digest(signalCore??mechanic??[coreNodes.get(moments[0].id),limits,space])};
  return {name:draft.name,anchor,newSite:!!site,novelty,pattern,...(draft.editorial && {editorial:draft.editorial}),
    events:moments.map(n=>({on:n.on,...(n.on==='work' && {work:n.at}),...(n.on==='traverse' && {from:n.at,roads:n.choices.map(c=>c.via)}),choices:n.choices.map(c=>c.label),effects:n.choices.map(c=>
      [c.pay && '交付物资',c.gain && '获得物资',c.land && '改变地形',c.open && '开放通道',c.visitor && '迎来居民',c.witness && '留下证词'].filter(Boolean).join('、') || '留下线索')}))};
}
