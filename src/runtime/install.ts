let id='';
export function identify(value:unknown){
  if(typeof value!=='string'||!/^([a-f0-9-]{36}|development)$/.test(value))
    throw Error('缺少本机安装标识。请从同一运行目录重新启动，不要清除浏览器数据。');
  id=value;
  document.documentElement.dataset.installation=id;
}
export const scoped=(key:string)=>id?key+'@'+id:key;
