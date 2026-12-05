import {evaluateInVm} from './mechanic-vm';

let code='';
self.onmessage=async({data})=>{
  try {
    if(data.kind==='prepare') {
      if(typeof data.code!=='string' || data.code.length>65536) throw Error('机关文件大小有误。');
      code=data.code;
      self.postMessage({id:data.id,ready:true});
    } else {
      if(!code) throw Error('机关尚未准备。');
      self.postMessage({id:data.id,result:await evaluateInVm(code,data.input)});
    }
  } catch(error) {self.postMessage({id:data.id,error:error instanceof Error?error.message:'机关启动失败。'});}
};
