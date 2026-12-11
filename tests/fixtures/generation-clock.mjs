import {generationClock} from '../../src/server/generation-budget.mjs';

export function virtualClock(t) {
  const began=Date.now();
  let now=0,id=0;
  const timers=new Map();
  t.mock.method(generationClock,'now',()=>began+now);
  t.mock.method(generationClock,'monotonic',()=>now);
  t.mock.method(generationClock,'schedule',(callback,ms)=>{timers.set(++id,{at:now+ms,callback});return id;});
  t.mock.method(generationClock,'clear',timer=>timers.delete(timer));
  t.mock.method(Date,'now',()=>generationClock.now());
  return ms=>{
    now+=ms;
    for(const [timer,{callback}] of [...timers].filter(([,value])=>value.at<=now).sort((a,b)=>a[1].at-b[1].at))
      if(timers.delete(timer)) callback();
  };
}
