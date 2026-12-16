import assert from 'node:assert/strict';
import {fresh,command,other,canBerth,aware,canCall,distinct,last,heard,vessel,sentTrue} from '../../src/bell/core/model.ts';
import {route,near,zone} from '../../src/bell/content/isle.ts';
import {legalActions,reduce} from '../../src/bell/core/machine.ts';
import {visibility} from '../../src/bell/core/sight.ts';
import {propose} from '../../src/bell/author/validate.ts';
export const init=(seed=9,buildHash='unit')=>({worldId:'testIsle',branchId:'one',seed,buildHash});
export const summary=s=>({at:zone(s.position),seq:s.seq,code:s.code,crew:s.crew,knows:aware(s,'lookout'),
  onboard:s.entered,reply:s.replies,ropes:s.ropes,berth:s.berth,cargo:s.cargo,home:s.home,method:s.decision});
export class Story{
  constructor(seed=9,buildHash='unit'){this.start=init(seed,buildHash);this.s=fresh(this.start);this.actions=[];this.views=[]}
  copy(){return Object.assign(new Story(),{s:this.s,start:this.start,actions:this.actions.slice(),views:this.views.slice()})}
  do(verb,f=null,args={}){
    const a=command(this.s,verb,f,args,'op'+(this.actions.length+1));
    const {state}=reduce(this.s,a);
    this.s=state;this.actions.push(a);
    return this;
  }
  go(f){
    const path=route(this.s.position,f,this.s);assert.ok(path,'No actual path to '+f);
    if(path.length)this.do('walk',null,path.at(-1));
    assert.ok(near(this.s.position).includes(f));
    return this;
  }
  use(f,verb,args={}){return this.go(f).do(verb,f,args)}
  agree(code='sls'){return this.use('bridge.rope','trial',{code}).do('agree','bridge.rope')}
  send(f,code=this.s.code){
    const k=f==='bell.wheel';
    if(!k)this.use('cove.mirror','turn',{lamp:f});
    this.use(f,'trial',{code});
    const pre=visibility(this.s,f);
    assert.deepEqual(last(this.s,'Tried').payload.audience,pre);
    const n=this.s.observations.length;
    this.do('signal',f);
    const got=this.s.observations.slice(n).map(o=>o.receiver);
    assert.deepEqual(got,pre);this.views.push({station:f,sent:code,preview:pre,received:got});return this;
  }
  lamp(code=this.s.code){return this.send('cove.lamp',code)}
  direct(){return this.use('bell.shutter','shield').do('aim','bell.shutter')}
  help(){assert.ok(canCall(this.s));return this.use('gate.entrance','help')}
  gate(){assert.ok(sentTrue(this.s));return this.use('gate.entrance','enter')}
  curtain(){return this.use('gate.reply','reveal')}
  rope(side=vessel(this.s)){return this.use(side==='left'?'gate.baffleLeft':'gate.baffleRight','pull',{side})}
  choose(side){return this.use('dock.berth','open',{side})}
  home(decision='pending',newCode='lll'){
    if(!this.s.cargo)this.use('dock.cargo','cargo');
    if(decision==='shared')this.use('dock.cargo','share');
    if(decision==='private')this.use('dock.cargo','trial',{code:newCode}).do('rotate','dock.cargo');
    this.use('bridge.home','home');return this;
  }
  recover(decision='pending'){
    if(!this.s.entered)this.gate();
    if(!this.s.replies)this.curtain();
    if(!canBerth(this.s))this.rope();
    if(this.s.berth==='wrong')this.use('dock.winch','winch');
    if(this.s.berth==='empty')this.choose(vessel(this.s));
    return this.home(decision);
  }
  invite(text='想把雾留住。'){return this.use('gate.entrance','invite',{text})}
  adopt(method='witness'){
    const patch=propose(this.s.request,method);
    this.do('accept',null,{patch});return this;
  }
  execute(){
    while(this.s.node&&this.s.node!=='end'){
      const node=this.s.proposal.nodes.find(n=>n.id===this.s.node);
      this.use(node.at,'proof',{index:0});
    }return this;
  }
  actionsHere(f){return legalActions(this.s,f,true)}
  record(){return {start:this.start,actions:this.actions,views:this.views,events:this.s.events,final:summary(this.s)}}
}
export function distinctPhotos(seed,leaked,crew,buildHash='unit'){
  const q=new Story(seed,buildHash).agree();
  if(crew){
    if(!leaked)q.direct();
    q.send('bell.wheel').help();
  }else q.send(leaked?'cove.reflect':'cove.lamp');
  return q.gate().curtain();
}
export function assertReply(s){
  assert.equal(s.replies[vessel(s)],s.code);
  const answer=s.replies[other(vessel(s))],knows=heard(s,'lookout');
  assert.equal(answer,aware(s,'lookout')?s.code:knows.at(-1)?.code??null);
  assert.equal(distinct(s),!aware(s,'lookout'));
}
