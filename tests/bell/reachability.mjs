// Finite quotient: movement and mechanisms are independent except through
// {entered, crew}. The same cardinal graph certifies every adjacent stand.
// Transient trials can be cancelled; a pending author is never an entry guard.
// Codes are quotiented by equality with the agreement (exhaustively checked
// on all 8 x 8 pairs separately). No counter or string opens a default exit.
import assert from 'node:assert/strict';
import {fresh,command,aware,canCall,sentTrue,last,heard,other,vessel} from '../../src/bell/core/model.ts';
import {reduce,legalActions} from '../../src/bell/core/machine.ts';
import {evidence,propose} from '../../src/bell/author/validate.ts';
import {spawn,explore,trace,anchors,fixtures,dirs,point,open,W,H,tile} from '../../src/bell/content/isle.ts';
import {init} from './scenarios.mjs';
const key=a=>Number(a.entered)*2+Number(a.crew);
function topology(){
  const out=[];
  for(const entered of [false,true])for(const crew of [false,true]){
    const a={entered,crew},g=explore(spawn,a);
    const stands={},visited=[];let longest=0;
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      const p=point(x,y),j=tile(p);
      if(g.predecessor[j]<0){assert.ok(!open(p,a)||!entered&&x>=47,'stranded walkable tile '+j);continue}
      assert.ok(open(p,a));visited.push(j);
      const reverse=[...trace(g,p).reverse(),spawn];longest=Math.max(longest,reverse.length-1);
      for(let j=1;j<reverse.length;j++){
        const v=reverse[j],u=reverse[j-1];
        assert.ok(open(v,a)&&Math.abs(u.x-v.x)+Math.abs(u.y-v.y)===1,'no return from '+JSON.stringify(p));
      }
    }
    for(const f of anchors){
      const {x,y}=fixtures[f];
      const stand=dirs.map(d=>point(x+d.x,y+d.y)).find(p=>g.predecessor[tile(p)]>=0);
      const across=f.startsWith('dock.')||(f.startsWith('gate.')&&f!=='gate.entrance');
      assert.equal(!!stand,!across||entered,'fixture connectivity '+f);
      if(stand)stands[f]=stand;
    }
    assert.equal(open(point(55,17),a),crew);
    assert.equal(open(point(47,24),a),entered);
    assert.ok(!entered||open(point(55,31),a));
    out[key(a)]={entered,crew,visited,stands,longest};
  }
  return out;
}
const secret=s=>!!evidence(s).secret;
const look=s=>aware(s,'lookout')?'true':heard(s,'lookout').length?'other':'none';
function id(s){
  if(s.cargo)return ['ashore',s.home,s.decision].join('/');
  const both=[s.crew,look(s)];
  if(!s.entered)return ['prepare',!!s.code,!!last(s,'SignalSent'),sentTrue(s),...both,
    canCall(s),s.screen,s.lamp,secret(s),s.orderSpent].join('/');
  return ['gate',...both,!!s.replies,s.ropes.left,s.ropes.right,s.berth,s.optional,
    s.proposal?.reason,s.node].join('/');
}
const sideFor=f=>f==='gate.baffleLeft'?'left':'right';
const sides=['left','right'];
function graph(tiles,seed){
  const origin=fresh(init(seed)),states=[origin],indices=new Map([[id(origin),0]]),edges=[],parent=[null],backs=[[]];
  let actions=0,ignored=0,worst=0;const matrix=new Set();
  function routeTo(i){
    const log=[];while(i){const [previous,label]=parent[i];log.unshift(label);i=previous}return log;
  }
  for(let i=0;i<states.length;i++){
    const s=states[i];
    const stands=tiles[key(s)].stands;
    const go=(f,verb,args={},s0=s)=>{
      // Quotient out the freely reversible movement established above. Keep
      // source/branch/sequence/fixture checks and *all* mechanical transitions.
      const at={...s0,position:stands[f],trial:s0.trial?.station===f?s0.trial:null};
      const a=command(at,verb,f,args,'g'+(++actions));
      return reduce(at,a).state;
    };
    const link=(n,label)=>{
      const key=id(n);let j=indices.get(key);
      if(j===undefined){j=states.length;indices.set(key,j);states.push(n);parent[j]=[i,label];backs.push([])}
      edges.push([i,j,label]);backs[j].push(i);
    };
    if(s.entered&&!s.cargo)matrix.add([s.crew,look(s),s.berth].join('/'));
    if(s.home)continue;
    try{
      for(const f of Object.keys(stands)){
        const legal=legalActions(s,f,true);
        for(const v of legal){
          const use=(args={},from=s)=>link(go(f,v,args,from),[f,v,args]);
          switch(v){
            case 'trial':{
              for(const code of [s.code??'sls',s.code==='sss'?'sls':'sss']){
                const t=go(f,'trial',{code}),end=go(f,'cancel',{},t);
                assert.equal(id(end),id(s),'cannot undo preview');
                const finish=s.cargo?'rotate':f==='bridge.rope'?'agree':'signal';
                if(legalActions(t,f).includes(finish))link(go(f,finish,{},t),[f,'trial',code,finish]);
              }
              break;
            }
            case 'turn':
              for(const lamp of ['cove.lamp','cove.far','cove.reflect'])use({lamp});break;
            case 'open':for(const side of sides)use({side});break;
            case 'pull':case 'reset':
              for(const side of f==='gate.observer'?sides:[sideFor(f)])use({side});break;
            case 'invite':{
              const k=go(f,'invite',{text:'见证'});
              const perform=(verb,args)=>reduce(k,command(k,verb,null,args,'g'+(++actions))).state;
              link(perform('cancelDraft',{reason:'withdrawn'}),[f,'invite/withdraw']);
              link(go(f,'enter',{},k),[f,'invite/enter']);
              if(k.request.allowedFacts.length===2)for(const reason of ['reflection','witness']){
                const bound=perform('accept',{patch:propose(k.request,reason)});
                link(go(f,'enter',{},bound),[f,'invite/accept/enter',reason]);
              }
              break;
            }
            case 'proof':use({index:0});break;
            case 'home':case 'share':case 'shield':case 'aim':case 'help':
            case 'enter':case 'reveal':case 'winch':case 'cargo': use();break;
            default:ignored++;throw Error('uncovered verb: '+v);
          }
        }
      }
    }catch(e){e.message+=' seed='+seed+' trace='+JSON.stringify(routeTo(i));throw e}
  }
  const distance=states.map(s=>s.home?0:-1),queue=distance.flatMap((d,i)=>d===0?[i]:[]);
  for(let k=0;k<queue.length;k++){
    const j=queue[k];
    for(const i of backs[j])if(distance[i]<0){distance[i]=distance[j]+1;queue.push(i)}
  }
  const failed=distance.findIndex(d=>d<0);
  if(failed>=0)throw Error('No legal completion from '+id(states[failed])+' via '+JSON.stringify(routeTo(failed)));
  worst=Math.max(...distance);
  assert.equal(matrix.size,18);assert.equal(ignored,0);
  assert.ok(states.some(s=>s.optional));assert.equal(states.filter(s=>s.home).length,3);
  const sample=states.findIndex(s=>s.berth==='wrong'&&s.entered&&!s.crew&&!s.cargo&&look(s)==='true');
  const recovery=[];
  for(let at=sample;distance[at]>0;){
    const edge=edges.find(e=>e[0]===at&&distance[e[1]]===distance[at]-1);
    if(!edge)throw Error('lost shortest return');recovery.push(edge[2]);at=edge[1];
  }
  return {seed,side:vessel(origin),other:other(vessel(origin)),states:states.length,checkedTransitions:actions,
    edgeCount:edges.length,positionsTimesStates:states.reduce((t,s)=>t+tiles[key(s)].visited.length,0),
    mechanics:states.map((s,i)=>[id(s),distance[i]]),matrix:[...matrix],maxShortestCompletion:worst,
    sample:{toWrong:routeTo(sample),recovery},unreachable:distance.filter(d=>d<0).length};
}
export function verifyReachability(){
  const tiles=topology();
  return {quotient:'mechanical equality × connected undirected tiles; see reachability.mjs',
    tiles,graphs:[graph(tiles,9),graph(tiles,10)]};
}
