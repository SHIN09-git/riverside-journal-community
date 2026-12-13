import type {Region} from '../../content/seed/regions';
import {landscapeFor,tradeAt} from './landscape';
import {clockShop} from './field-trial';

// Use the same public landmark on the field, the map, the chart and the
// inn music card. Never let a visiting ship's captain replace a workshop.
export function localTrade(r:Region) {
  const site=r.episode?.site;
  return site && !site.people?.some(o=>o.fixture?.kind==='music-stage') && !clockShop(r.name,r.episode)
    ? tradeAt(r.name,site.people):undefined;
}

// Detect a continuous raised platform from the saved floor, not a scene name
// or a generated id. Ordinary bridges and outdoor recitals keep their own art.
export function playhouse(r:Region) {
  const seat=r.places?.find(o=>o.fixture?.kind==='music-stage') ??
    (/剧团|戏台/.test(r.name) && r.places?.find(o=>o.kind==='sign'&&/浮台上的小戏台|谢幕的纸灯/.test(o.name)));
  if(!seat||!r.grid)return;
  const {x,y}=seat,t=r.grid.terrain;
  if(t[y]?.[x]!=='b')return;
  let a=x,b=x,top=y,bottom=y;
  while(t[y][a-1]==='b')a--;
  while(t[y][b+1]==='b')b++;
  const row='b'.repeat(b-a+1);
  while(t[top-1]?.slice(a,b+1)===row)top--;
  while(t[bottom+1]?.slice(a,b+1)===row)bottom++;
  if(b-a<6||bottom-top<2||top<2)return;
  const quay=landscapeFor(r.name,r.episode?.site?.soundscape).kind==='quay';
  return {a,b,top,bottom,quay,playing:seat.fixture?.state==='playing',x,y};
}
export type Venue=NonNullable<ReturnType<typeof playhouse>>;
