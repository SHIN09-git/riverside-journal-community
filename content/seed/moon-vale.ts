import {passagePort,RegionCatalog,type Region,type Place} from './regions';
import {vale} from '../../src/contracts/moon-vale';

export const trailMarker:Place={id:vale.trail,x:14,y:15,name:'南墙下的小羊铃',kind:'sign',walkThrough:true};
export const valeArrival={x:3,y:12};
const start={x:0,y:12},width=37,height=25;
function ground() {
  const terrain:string[]=[],blocked:string[]=[];
  for(let y=0;y<height;y++) {
    let row='',walls='';
    for(let x=0;x<width;x++) {
      const creek=x-(19+Math.round(Math.sin(.54*y)*2));
      const tarn=((x-18)/8)**2 + ((y-12)/(4.4+.5*Math.sin(x*1.4)))**2 < 1;
      const river=tarn || (y>=5&&y<=6 ? x>=18 && x<=21 : y>=18&&y<=19 ? x>=17 && x<=20 : creek===0 || creek===1);
      const low=y===18 || y===19,high=y===5 || y===6;
      const bank=x<11 && y>=5 && y<=19 && x>=8 || x>=27 && x<=29 && y>=5 && y<=19;
      const path=(low||high) && x>=8 && x<=29 || bank || (y===12||y===13) && (x<=9||x>=27&&x<34);
      const isle=(x-18)**2+(y-12)**2<=4;
      row+=isle?'g':river?(path?'b':'w'):path?'p':'g';
      walls+=(x===0 && y!==12 || y===0 || x===width-1 || y===height-1 || x>=3 && x<=5 && y===9)?'1':'0';
    }
    terrain.push(row);blocked.push(walls);
  }
  return {width,height,terrain,blocked};
}
const props:Region['props']=[];
const plant=(kind:Region['props'][number]['kind'],locations:number[][])=>{
  for(const [x,y,v=0] of locations) props.push({x,y,kind,variant:v});
};
plant('oak',[[2,4],[6,5],[11,3],[15,3],[24,4],[32,5],[35,8],[2,10],[5,18],[2,22],[8,23],[13,23],[23,23],[31,23],[35,19]]);
plant('pine',[[4,7],[8,3],[27,3],[30,6],[34,5],[2,16],[6,22],[10,21],[16,23],[24,21],[34,22]]);
plant('verge',[[4,14],[7,8,1],[2,18,2],[9,10,1],[12,7],[24,17,1],[13,18,2],[30,14,1],[32,14],[14,21,2],[18,12,2],[14,4,1],[35,11,2]]);
plant('lantern',[[2,11],[7,11],[15,7],[22,7],[14,17],[25,17],[30,10],[34,10]]);
plant('rock',[[5,8],[6,16,1],[10,14],[13,8,1],[25,8,1],[33,16],[28,21,1],[16,21],[23,2,1]]);
plant('log',[[2,8],[4,20],[26,9],[12,16],[32,20]]);
plant('fence',[[3,15],[5,15],[7,20],[27,20]]);
plant('bench',[[6,10]]);
export const valley:Region={
  id:vale.id,name:'月铃谷',english:'MOONBELL VALE',seed:529,
  note:'北坡有风铃，南岸有水铃。两条路都通向东边的老梨树。',paths:[],grid:ground(),props,
  places:[
    {id:vale.camp,kind:'speaker',appearance:'red-satchel',occupation:'守着羊圈的牧童',name:'牧童小栗',x:5,y:11},
    {id:vale.north,kind:'sign',name:'北坡的风铃',x:23,y:5,walkThrough:true},
    {id:vale.south,kind:'sign',name:'南岸的水铃',x:24,y:19,walkThrough:true},
    {id:vale.tree,kind:'sign',name:'老梨树下的空铃',x:32,y:11}
  ],
  encounters:[
    {id:vale.ram,x:14,y:6,behavior:'charge',loot:'grain',name:'卷角兽'},
    {id:vale.moth,x:16,y:18,behavior:'moth',loot:'herb',name:'晶翅蛾'},
  ],
  exits:[{...start,to:'banner-pass',arrival:{x:14,y:14},connectionId:vale.road,direction:'left'}]
};
export function revealVale(catalog:RegionCatalog,called=false) {
  const prior=catalog.all[vale.id];
  if(prior && (!called || prior.surfaceKey==='moon-crossing')) return catalog;
  let region=prior ?? valley;
  if(called) {
    const grid=region.grid!,terrain=grid.terrain.slice();
    terrain[12]=terrain[12].replaceAll('w','b');
    region={...region,surfaceKey:'moon-crossing',grid:{...grid,terrain},places:[...region.places,
      {id:vale.island,kind:'sign',name:'湖心的留灯亭',x:18,y:11,walkThrough:true}]};
  }
  return new RegionCatalog({...catalog.all,[vale.id]:region},{...catalog.connections,[vale.road]:{
    id:vale.road,name:'南墙小径',condition:'循铃下谷',sourceHash:'seed',mode:'passage',open:true,bidirectional:true,
    ends:[passagePort(vale.trail,'banner-pass',trailMarker,valley.exits[0].arrival,'down'),
      passagePort(vale.id+'/west',vale.id,start,valeArrival,'left')]
  }});
}
