import {register} from 'tsx/esm/api';
register();
const {restoreWorld}=await import('../src/runtime/packages.ts');
const {checkPayload,checkDescriptor}=await import('../src/contracts/content.ts');
const {WorldStore}=await import('../src/world/store.ts');
const {revisitablePassage}=await import('../src/world/navigation.ts');

// Read exactly the immutable maps this test browser has received. Never write through this mirror.
export function readPlayWorld(origin) {
  const cache=new Map();
  async function read(url) {
    const response=await fetch(url);
    if(!response.ok) throw Error('读取现场地图失败 '+response.status+' '+url);
    return response;
  }
  async function load(hash) {
    if(cache.has(hash)) return cache.get(hash);
    const base=origin+'/packages/'+hash+'/', desc=await checkDescriptor(await (await read(base+'descriptor.json')).json(),hash);
    const files=new Map(await Promise.all(desc.payloadFiles.map(async f=>[f.path,new Uint8Array(await (await read(base+f.path)).arrayBuffer())])));
    const checked=await checkPayload(desc,files);
    cache.set(hash,checked);
    return checked;
  }
  async function world(state) {
    const restored=await restoreWorld(state,state.buildId,load);
    return new WorldStore(restored.state,restored.catalog);
  }
  return {load,world};
}

// Follow real exits or an open local passage. A second road can lead to the same destination.
export function routeBetween(catalog,from,to) {
  const queue=[{id:from,steps:[]}],seen=new Set([from]);
  for(let index=0;index<queue.length;index++) {
    const {id,steps}=queue[index];
    if(id===to) return steps;
    const links=catalog.get(id).exits.map(e=>({to:e.to,tile:e}));
    for(const r of Object.values(catalog.all)) {
      const e=r.episode, entrance=e?.site && catalog.locate(e.anchor);
      if(entrance?.region?.id===id && !e.route && catalog.connections[r.id+'/passage']?.open && !revisitablePassage(catalog,r.id))
        links.push({to:r.id,place:entrance.place,label:e.site.passage});
    }
    for(const link of links) if(!seen.has(link.to)) {seen.add(link.to);queue.push({id:link.to,steps:[...steps,link]});}
  }
}
