import {basis,propose} from './validate.ts';
import type {Brief,EvidenceMethod,Patch} from './protocol.ts';
import type {State} from '../core/model.ts';

type Reasons='expired'|'unknown'|'withdrawn'|'invalid'|'offline';
export type Reply={type:'stop',reason:Reasons}|{type:'ready',patch:Patch}|{type:'soft'|'wait'|'stale'};
export type Source=(b:Brief)=>Promise<Patch>;
// Clock is injected only by the harness. One attempt per committed order;
// operations that affect the world never wait for this scheduler.
export class Ticket{
  began:number;requestId:string;hash:string;dead=false;warned=false;calls=0;
  constructor(b:Brief,now:number){this.began=now;this.requestId=b.requestId;this.hash=b.basisHash}
  poll(s:State,now:number,mail?:Patch):Reply{
    if(this.dead||s.entered||!s.request||this.requestId!==s.request.requestId||this.hash!==basis(s)){
      this.dead=true;return {type:'stale'};
    }
    if(now-this.began>=30000){this.dead=true;return {type:'stop',reason:'expired'}}
    if(mail){
      if(mail.requestId!==this.requestId||mail.basisHash!==this.hash){this.dead=true;return {type:'stop',reason:'invalid'}}
      this.dead=true;return {type:'ready',patch:mail};
    }
    if(!this.warned&&now-this.began>=15000){this.warned=true;return {type:'soft'}}
    return {type:'wait'};
  }
  async run(source:Source,b:Brief,live:()=>State,display:(r:Reply)=>void,clock:()=>number=()=>performance.now()){
    if(this.dead||this.calls||this.poll(live(),clock()).type!=='wait')return;
    this.calls++;
    const timers=[15000,30000].map(ms=>setTimeout(()=>display(this.poll(live(),clock())),ms));
    try{
      const mail=await source(b);
      // Read both the live basis and the monotonic clock after the await.
      // Evaluating them as preceding arguments would freeze pre-flight state.
      display(this.poll(live(),clock(),mail));
    }
    catch{
      if(!this.dead&&live().request?.requestId===this.requestId){this.dead=true;display({type:'stop',reason:'unknown'})}
    }
    finally{timers.forEach(clearTimeout)}
  }
}
export function localAuthor(mode:EvidenceMethod):Source{
  return async b=>{
    // A brief opportunity to withdraw before publication. The route and all
    // ordinary input remain live; this is not a loading screen.
    await new Promise<void>(done=>setTimeout(done,650));
    return propose(b,mode);
  };
}
