import type {Place,Region} from '../../content/seed/regions';
import {episodeState,type Choice,type Moment} from '../contracts/episode';

type Step={node:Moment;choice:Choice};
const cookware=(o:Place)=>o.kind==='sign'&&!o.fixture&&/锅/.test(o.name)&&/灯架|灯罩|挂架/.test(o.name);
// A sale may take place at the shopkeeper, not the exhibit. Project the
// changed display from this save only, keeping the authored object ID intact.
export function bareHooks(r:Region,steps:Step[]){
  const racks=r.places.filter(cookware);
  if(racks.length!==1)return;
  const stand=racks[0];
  let inspected=false;
  for(const {node,choice}of steps){
    if(stand.id===node.at||stand.id.endsWith('/'+node.at))inspected=true;
    if(!inspected||!choice.pay||choice.pay.item!=='gold'||!(choice.pay.amount>0))continue;
    if(/不买|没买|没拿|没付|未付|放弃|拒绝|没成交|不成交|付不起|留在|仍挂|没取|没卸/.test(choice.label+choice.outcome))continue;
    if(/取走|买下|带走|买回|付/.test(choice.label)&&/铜锅|铁锅|汤锅/.test(choice.label)&&
      /(?:取下|卸下|拿下|拆下|递给你|交给你|取走).{0,7}锅|锅.{0,7}(?:取走|带走|递到|递给你|交给你)/.test(choice.outcome))return stand;
  }
}
export function displayedClue(r:Region|undefined,o:Place,decisions?:Record<string,number[]>) {
  if(!cookware(o)||!r?.episode||!decisions?.[r.id]?.length)return o;
  const rack=bareHooks(r,episodeState(r.episode,decisions[r.id]).steps);
  return rack?.id===o.id?{...o,name:'空灯架',text:'锅已经取下来了。两只空钩在风里轻轻碰了一下。'}:o;
}
