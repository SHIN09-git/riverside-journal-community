import {ValleyMap} from '../src/client/valley-map';
import {newWorld,baseCatalog} from '../src/world/store';
import {RegionCatalog,passagePort} from '../content/seed/regions';
import type {Connection} from '../src/contracts/connections';

// Synthetic growth is isolated from saves, the server and authored content.
const s=newWorld('atlas-fixture'),base=baseCatalog(s);
s.worldId='atlas-test-world';s.branchId='atlas-test-branch';
const atlas=new ValleyMap(()=>undefined),body=document.querySelector<HTMLElement>('#dialog-body')!;
const all={...base.all},edges={...base.connections};
let count=0;
function append(n:number) {
  while(count<n){
    const i=++count,id='test/'+i,from=i===1?'town':'test/'+Math.floor(i/2);
    const source=all[from],sample=base.get('town');
    all[id]={...sample,id,name:'远岸第'+i+'站·银杏古道信使行会及河湾税关',note:'用于验证地图增长的本地测试地区。',contentHash:'test-'+i,exits:[],places:[],props:[]};
    const link='test-link/'+i,side={x:i===1?2:4+i%2*4,y:2},back={x:8,y:8},one=i===4,open=i!==5;
    const edge:Connection={id:link,sourceHash:'test-'+i,open,bidirectional:!one,mode:'walk',condition:open?'驿路':'石桥尚未修好',
      ends:[passagePort(link+'/a',from,side,{x:side.x,y:3},'up'),passagePort(link+'/b',id,back,{x:8,y:9},'down')]};
    edges[link]=edge;
    if(open){
      all[from]={...source,exits:[...source.exits,{...side,to:id,arrival:{x:8,y:9},direction:'up',connectionId:link}]};
      if(!one)all[id].exits=[{...back,to:from,arrival:{x:side.x,y:3},direction:'down',connectionId:link}];
    }
    // These synthetic regions were disclosed by the player; staged content below never was.
    s.facts.visited.push(id);
  }
  all.staged={...base.get('road'),id:'staged',name:'未揭晓的幕后地区',contentHash:'unpublished'};
  atlas.update(body,s,new RegionCatalog(all,edges));
}
append(10);
document.addEventListener('click',e=>{const cmd=(e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
  if(cmd?.startsWith('map-node:'))atlas.select(cmd.slice(9));});
Object.assign(window,{append});
