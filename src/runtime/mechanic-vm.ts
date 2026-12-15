import variant from '@jitl/quickjs-singlefile-cjs-release-sync';
import {newQuickJSWASMModuleFromVariant} from 'quickjs-emscripten-core';
import type {MechanicInput} from '../contracts/interaction';

// Loaded only by the fixed browser or Node worker. No host bindings or module loader are installed.
const engine = newQuickJSWASMModuleFromVariant(variant);
export async function evaluateInVm(code:string,input:MechanicInput) {
  const data=JSON.stringify(input);
  if(code.length>65536 || data.length>16384) throw Error('机关源码或输入超出大小限制。');
  const runtime=(await engine).newRuntime();
  runtime.setMemoryLimit(4*1024*1024);
  runtime.setMaxStackSize(128*1024);
  const ctx=runtime.newContext({intrinsics:{BaseObjects:true,Eval:true,JSON:true,MapSet:true,RegExp:true}});
  try {
    const script=[
      'Object.defineProperty(Math,"random",{value:undefined,configurable:false,writable:false});',
      'const encodeResult=JSON.stringify, decodeInput=JSON.parse;',
      code,
      'const encoded=encodeResult(RiverProgram.evaluate(decodeInput('+JSON.stringify(data)+')));',
      'typeof encoded === "string" && encoded.length <= 16384 ? encoded : null;'
    ].join('\n');
    const deadline=performance.now()+100;
    runtime.setInterruptHandler(()=>performance.now()>deadline);
    const answer=ctx.evalCode(script,'mechanic.js',{type:'global'});
    if(answer.error) {
      answer.error.dispose();
      throw Error(performance.now()>=deadline?'机关运算超时。':'机关运算异常或超出内存限额。');
    }
    try {
      if(ctx.typeof(answer.value)!=='string') throw Error('机关返回内容过大或缺失。');
      return JSON.parse(ctx.getString(answer.value));
    } finally {answer.value.dispose();}
  } finally {ctx.dispose();runtime.dispose();}
}
