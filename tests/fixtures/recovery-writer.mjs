import {setTimeout as delay} from 'node:timers/promises';
import {generateDestination as write} from '../../src/server/journey-agent.mjs';
export * from '../../src/server/journey-agent.mjs';

let firstJob,timedOut=false;
export async function generateDestination(dir,request,signal,...args) {
  const fault=process.env.RIVERSIDE_TEST_FAULT;
  if(fault==='chapter-network' && request.journey?.kind!=='chapter') return write(dir,request,signal,...args);
  firstJob??=dir;
  if(dir!==firstJob) return write(dir,request,signal,...args);
  if(fault==='timeout') {
    if(timedOut) return write(dir,request,signal,...args);
    timedOut=true;await delay(30000,null,{signal});
  }
  if(fault==='network' || fault==='chapter-network') throw Error('模拟作者连接中断');
  throw Object.assign(Error('模拟请求使用未登记的资源'),{[fault==='asset'?'assetGap':'capabilityGap']:true});
}
