import {TILE,type Region} from '../../content/seed/regions';
import {passLedges} from '../../content/seed/white-maps';
import {playhouse} from '../contracts/venue';
import type {Light} from '../contracts/landscape';
import {settingFor,withHorizon} from './landscape-art';
import {mistyHorizon} from './trade-winds';
import {duneEdge} from './oasis-art';
import {cloudRidge,onRidge} from './cloud-ridge';
import {seasonHere} from './seasons';
import {Pixels,noise,random} from './pixels';

// Scenery outside the playable cells, baked once per visit on the native grid.
// Textures, pointers and walk targets inside the grid keep their original origin.
export const margin={x:192,y:112};
const ramps={
  glade:['#142533','#1b3534','#314b49','#405e50','#507153','#729460'],
  forest:['#142533','#1e3542','#284758','#314b49','#405e50','#507153'],
  twilight:['#1e2131','#1e3542','#284758','#365769','#407787','#59909b'],
  snow:['#1e3542','#284758','#365769','#536172','#8995a0','#aeb7b6'],
  copper:['#302336','#423043','#633634','#775140','#914b39','#b67257'],
  blossom:['#302336','#423043','#4d3054','#784663','#98536a','#b97a88'],
  mine:['#170f21','#1e2131','#333548','#284758','#365769','#407787'],
  crag:['#142533','#1e3542','#284758','#33434d','#4b5e62','#626e68']
};

// Crown silhouettes overlap in three layers. Reserve the highest contrast
// for objects inside the map, so distant wood and ore never suggest loot.
function crown(t:string[],form:'pine'|'ash'|'rock',n:number){
  const p=new Pixels(46,51),rng=random(491+n*19),size=13+Math.floor(7*rng());
  const x=23,y=44,bank=1+Number(n%3===1);
  p.oval(x,y+1,size,4,t[0]);
  if(form==='rock'){
    const h=14+Math.floor(23*rng()),a=x-size,b=x+size,c=x+Math.floor(rng()*16)-8;
    p.poly([[a,y],[a,y-h+10],[c-4,y-h],[c+3,y-h],[b,y-9],[b-1,y+1]],t[0]);
    p.poly([[a+2,y-1],[a+1,y-h+11],[c-3,y-h+1],[c+3,y-h+1],[c+4,y-7]],t[bank+1]);
    p.poly([[c+3,y-h+2],[b-1,y-10],[b-2,y-1],[c+4,y-7]],t[1]);
    p.poly([[a+1,y-h+11],[c-3,y-h+1],[c+3,y-h+1],[c-1,y-h+6]],t[bank+2]);
    p.line(c-3,y-h+1,a+1,y-h+11,t[bank+3]);
    p.line(c-8,y-h+8,c-6,y-h+13,t[1]);
    p.line(c-6,y-h+13,c-9,y-h+18,t[1]);
    p.rect(c-1,y-9,3,1,t[bank+2]);
  }else if(form==='pine'){
    const top=4+Math.floor(8*rng());
    p.rect(x-2,top,5,y-top,t[0]);
    for(let i=3;i>=0;i--){
      const a=top+i*7,w=5+Math.floor(i*size*.17);
      p.poly([[x,a-2],[x-w-2,a+13],[x-w+3,a+12],[x-w+1,a+16],[x+2,a+14],[x+w+1,a+16],[x+w,a+12],[x+w+2,a+13]],t[0]);
      p.poly([[x,a],[x-w,a+12],[x-w+6,a+11],[x-w+4,a+14],[x+1,a+10],[x+w,a+13]],t[bank+1]);
      p.poly([[x,a],[x-w,a+11],[x-3,a+8],[x,a+11],[x+1,a+7],[x+w-2,a+9]],t[bank+2]);
      p.line(x-1,a+2,x-w+1,a+10,t[bank+3]);
      p.rect(x-3,a+7,3,2,t[bank+3]);
    }
  }else{
    p.rect(x-2,15,6,29,t[0]);
    for(const [u,v,r]of [[0,26,size-3],[-size+9,30,10],[size-9,29,11],[3,24,12],[-4,19,10]]){
      const a=x+u,b=v+Math.floor(4*rng());
      p.oval(a,b,r+1,r,t[0]);p.oval(a,b-1,r,r-1,t[bank]);p.oval(a-1,b-3,r-1,r-3,t[bank+1]);
      p.oval(a-2,b-5,r-3,r-6,t[bank+2]);
      for(let j=0;j<14;j++){
        const dx=Math.floor((rng()-.5)*(r-1)*2),dy=Math.round(Math.sqrt(r*r-dx*dx)),upper=j%3!==0;
        p.rect(a+dx-1,b+(upper?-dy:dy)-Math.floor(4*rng()),2+rng()*2,2,upper?t[dx<0?bank+3:bank+1]:t[bank]);
      }
    }
  }
  return p.canvas;
}

function harbor(p:Pixels,w:number,h:number,seed:number,dark:boolean){
  const {x,y}=margin,rng=random(seed);
  p.rect(-x,-y,w+x*2,h+y*2,dark?'#1e3542':'#215371');
  for(let i=0;i<3700;i++){
    const u=Math.floor(rng()*(w+2*x))-x,v=Math.floor(rng()*(h+2*y))-y;
    if(u>=0&&v>=0&&u+23<w&&v<h)continue;
    const n=rng();
    p.rect(u,v,4+n*18,2,dark?'#284758':'#23698b');
    if(n>.51)p.rect(u+3,v,2+rng()*7,1,dark?'#365769':n>.96?'#4dabb8':'#2683a4');
  }
  for(let j=0;j<10;j++){
    const u=Math.floor((j+.5)*w/10),v=-30-Math.floor(26*rng());
    p.rect(u-2,v,4,7,'#142533');p.rect(u-1,v+1,2,3,dark?'#f6b44f':'#8995a0');
    for(let i=0;i<7;i++)p.rect(u-4+rng()*5,v+7+2*i,1+rng()*5,1,i===0&&dark?'#e67547':dark?'#407787':'#309ab3');
  }
}

export function landscapeEdge(source:HTMLCanvasElement,r:Region,light:Light){
  const {width:w,height:h}=source,{x:px,y:py}=margin;
  const p=new Pixels(w+px*2,h+py*2),rng=random(r.seed+619),{terrain}=r.grid!;
  p.ctx.translate(px,py);
  const {kind}=settingFor(r),winter=seasonHere(r),pass=r.id==='banner-pass';
  const night=light==='moon',sea=playhouse(r)?.quay;
  const desert=kind==='oasis',mine=kind==='quarry',cliff=pass||kind==='fort';
  const ramp=desert&&!night?ramps.copper:mine?ramps.mine:cliff?ramps.crag:night?ramps.twilight:winter==='snow'?ramps.snow:
    winter==='blossom'?ramps.blossom:winter==='autumn'||light==='amber'?ramps.copper:
    kind==='wood'?ramps.forest:ramps.glade;
  const ridge=onRidge(r)&&!sea&&!mine&&!desert;
  if(ridge){
    cloudRidge(p,r,light,w,h,px,py);
  }else if(sea){
    harbor(p,w,h,r.seed,night);
  }else if(desert){
    duneEdge(p,w,h,px,py,r.seed,night);
  }else{
    p.rect(-px,-py,p.canvas.width,p.canvas.height,ramp[1]);
    const stamps=Array.from({length:9},(_,i)=>crown(ramp,mine||cliff && i%3?'rock':
      kind==='wood'||winter==='snow'||cliff||i%6===0?'pine':'ash',i));
    for(let v=-py;v<h+py+46;v+=17){
      for(let u=-px+Math.floor(rng()*32);u<w+px+22;u+=24+Math.floor(rng()*10)){
        if(u>23&&u<w-23&&v>47&&v<h-12)continue;
        p.ctx.drawImage(stamps[Math.floor(rng()*stamps.length)],u-23,v-44+Math.floor(12*rng()));
      }
    }
    if(pass) {
      // Follow the sunset and the gorge, keeping the viaduct clear.
      const ridge=passLedges.north*TILE-12;
      p.rect(-px,-py,w+2*px,py,'#584b71');
      p.rect(-px,-11,w+2*px,11,'#796a8c');
      for(const side of [-1,1]){
        const x=side===1?w:-px;
        p.rect(x,0,px,16,'#b97a88');p.rect(x,0,px,8,'#796a8c');
        p.rect(x,16,px,ridge-16,'#d59074');
        for(let i=-14;i<px+20;i+=19){
          const a=x+i,y=8+Math.floor(rng()*30);
          p.poly([[a-38,ridge],[a-4,y+6],[a,y],[a+13,y+9],[a+30,ridge]],i%2?'#584b71':'#365769');
        }
      }
    }
  }
  // Continue the runs of water and roads, rather than repeating the edge tile.
  // Coordinates along/across the bank are the same for all four orientations.
  function side(axis:'x'|'y',sign:number,cells:string[]){
    const alongX=axis==='x',bound=alongX?h:w,depth=alongX?py:px;
    const rect=(u:number,d:number,n:number,z:number,c:string)=>{
      const v=sign===1?bound+d:-d-z;
      if(alongX)p.rect(u,v,n,z,c);else p.rect(v,u,z,n,c);
    };
    for(let start=0;start<cells.length;){
      const cell=cells[start];
      let end=start+1;
      while(cells[end]===cell)end++;
      const wet=cell==='w';
      if(wet||cell==='p'||pass&&cell==='c'){
        const apron=wet && start===0?alongX?px:py:0,tail=wet && end===cells.length?alongX?px:py:0;
        const span=(end-start)*TILE+apron+tail;
        const home=wet?night||mine?'#284758':'#23698b':pass?'#626e68':night||mine?'#414758':winter==='snow'?'#8995a0':'#97785e';
        const bend=(rng()-.5)*.25;
        for(let d=0;d<depth;d+=2){
          const u=start*TILE-apron+Math.round(Math.sin(d*.065)*d*.06+bend*d);
          const n=span-(apron||tail?0:Math.min(Math.floor(span*.41),Math.floor(d*.26)));
          const edge=u+Math.floor((span-n)/2)+Math.floor(rng()*2);
          rect(edge-1,d,n+2,2,wet?'#1e3542':ramp[1]);
          rect(edge+1,d,n-2,2,home);
          if(wet){
            // The fast, horizontal glints reach across side exits too.
            const still=night||mine;
            for(let v=2;v<n-5;v+=3+Math.floor(rng()*7)){
              const x=alongX?edge+v:sign===1?bound+d:-d-2,y=alongX?sign===1?bound+d:-d-2:edge+v;
              const wave=Math.sin(.064*x+.57*y)+Math.sin(.016*x-.28*y)+rng();
              const sheen=still?'#215371':wave>1.6?'#309ab3':'#2683a4';
              if(wave>-.6 && (d<12||rng()>.18))p.rect(x,y,Math.min(n-v,4+rng()*13),1+rng()*2,sheen);
              if(rng()>.73)p.rect(x,y,Math.min(n-v,2+rng()*6),1,still?'#365769':d>16?'#309ab3':'#4dabb8');
            }
          }
          const bright=wet?night||mine?'#365769':d<10?'#309ab3':'#2683a4':night||mine?'#536172':pass?'#808881':winter==='snow'?'#aeb7b6':'#ad8c67';
          if(rng()>.24)rect(edge+2+rng()*(n-8),d,1+rng()*5,1,bright);
          if(rng()>.33)rect(edge+rng()*2,d,2,1,wet&&!night?'#407787':ramp[2]);
        }
      }
      start=end;
    }
  }
  if(!sea && !ridge) {
    for(const sign of [-1,1]){
      side('x',sign,[...terrain[sign===1?terrain.length-1:0]]);
      side('y',sign,terrain.map(row=>row[sign===1?row.length-1:0]));
    }
  }
  if(kind==='quay' && light==='mist' && withHorizon(r))mistyHorizon(p,-px,w+px,-py,r.seed);
  p.ctx.drawImage(source,0,0);
  if(!sea&&!desert){
    // Irregular grass and rock lips stop at the outer half of a cell.
    const tuft=(x:number,y:number,dx:number,dy:number)=>{
      const n=noise(x,y,r.seed),a=x+dx*Math.floor(n*5),b=y+dy*Math.floor(n*5);
      if(n<.27) {
        p.oval(a,b,dx?5:10,dy?5:9,ramp[1]);
        p.oval(a-1,b-2,dx?4:9,dy?4:8,ramp[3]);
        p.oval(a-1,b-3,dx?3:6,dy?3:5,ramp[4]);
        p.rect(a-2,b-5,4,1,ramp[5]);
        return;
      }
      p.oval(a,b,dx?4:6,dy?3:5,ramp[1]);
      p.oval(a-1,b-2,dx?3:5,dy?2:4,ramp[3]);
      if(n<.74 || mine || cliff){
        p.rect(a-3,b-3,4,1,ramp[4]);
        p.rect(a,b-4,2,1,ramp[5]);
      }else {
        p.line(a,b-1,a-2,b-6,ramp[5]);p.line(a+1,b-2,a+3,b-4,ramp[4]);
      }
    };
    for(const sign of [-1,1]){
      for(let x=6;!pass && x<w-5;x+=4+Math.floor(7*rng())){
        const y=sign===1?h-1:0;
        if(terrain[y>>4][x>>4]==='g')tuft(x,y,0,sign);
      }
      for(let y=pass?60:6;y<h-6;y+=5+Math.floor(9*rng())){
        const x=sign===1?w-1:0;
        if(terrain[y>>4][x>>4]==='g' && !(pass && sign===1))tuft(x,y,sign,0);
      }
    }
  }
  p.ctx.resetTransform();
  return p.canvas;
}
