import {parentPort,workerData} from 'node:worker_threads';
import {register} from 'tsx/esm/api';
register();
const {evaluateInVm}=await import('../runtime/mechanic-vm.ts');
parentPort.on('message',async input=>{
  try {parentPort.postMessage({result:await evaluateInVm(workerData,input)});}
  catch(e) {parentPort.postMessage({error:String(e.message).slice(0,220)});}
});
