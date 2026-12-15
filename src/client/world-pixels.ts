import type {Node,Pos,Site,Stop,WorldSpec} from '../world/next/contract';
import {raster} from '../world/next/engine';

export const pixel=(p:Pos):Pos=>[p[0]*20+10,p[1]*15+119];
export const tile=(x:number,y:number):Pos=>[Math.max(0,Math.min(23,Math.floor(x/20))),Math.max(0,Math.min(9,Math.round((y-119)/15)))];
const noise=(i:number)=>Math.abs(Math.sin((i+972.27)*417.716)*7919.3)%1;

// Single renderer for every authored stop. At this scale the silhouettes, not
// labels or a colour overlay, have to carry the scene. Hit tests use pixel().
export function paintWorld(canvas:HTMLCanvasElement,w:WorldSpec,s:Stop,n:Node,player:Pos,ms:number,
  options:{anonymous?:boolean;focus?:string;trail?:Pos[];flash?:number}={}) {
  const c=canvas.getContext('2d')!;
  c.imageSmoothingEnabled=false;
  const [dark,mid,green,light,hot]=w.palette,city=w.scene==='metro',coast=w.scene==='coast',water=w.scene==='delta';
  const ink=city?'#0b0e24':'#2b2735',sun=city?'#ffc66f':'#ffdf91',white=city?'#e2fbff':'#fff2cd';
  const tick=(x:number)=>Math.floor(ms/x);
  const rect=(x:number,y:number,a:number,b:number,color:string)=>{
    c.fillStyle=color;c.fillRect(Math.floor(x),Math.floor(y),Math.floor(a),Math.floor(b));
  };
  const edge=(x:number,y:number,a:number,b:number,col:string)=>{rect(x-1,y-1,a+2,b+2,ink);rect(x,y,a,b,col);};
  const line=(x:number,y:number,X:number,Y:number,col:string,width=1)=>{
    const length=Math.max(1,Math.ceil(Math.max(Math.abs(x-X),Math.abs(y-Y))));
    for(let j=0;j<=length;j++)rect(x+(X-x)*j/length,y+(Y-y)*j/length,width,width,col);
  };
  const disk=(x:number,y:number,r:number,col:string)=>{
    for(let i=-r;i<=r;i++){const h=Math.round(Math.sqrt(r*r-i*i));rect(x-h,y+i,2*h+1,1,col);}
  };
  const aura=(x:number,y:number,r:number,col:string)=>{
    c.save();c.globalAlpha=.12;disk(x,y,r,col);disk(x,y,Math.floor(r*.6),col);c.restore();
  };
  const diamond=(x:number,y:number,col:string)=>{
    for(let i=-4;i<=4;i++)rect(x-4+Math.abs(i),y+i,9-2*Math.abs(i),1,col);
  };
  const shadow=(x:number,y:number,r:number)=>{rect(x-r,y-2,r*2,3,'#11142c65');rect(x-r+2,y+1,2*r-4,1,'#11142c50');};
  function human(x:number,y:number,j:number,main=false,walk=false){
    const k=walk?tick(145)%2:0,hat=main?'#ffb746':[hot,'#eb9662','#bbacd5','#55748b',white,'#df626a'][j%6];
    shadow(x,y,6);
    rect(x-4,y-5,3,5-k,ink);rect(x+1,y-5,3,4+k,ink);
    edge(x-4,y-12,8,7,main?'#973847':mid);rect(x-3,y-6,5,1,hat);
    rect(x-5,y-11,2,4,k?white:hat);rect(x+3,y-11,2,4,hat);
    edge(x-4,y-19,8,7,'#e5a078');rect(x-1,y-18,5,5,'#ffd7ae');rect(x+1,y-17,1,2,ink);rect(x+4,y-17,1,2,ink);
    rect(x-4,y-20,9,3,ink);rect(x-4,y-18,2,5,ink);
    if(main){
      rect(x-6,y-20,13,2,ink);rect(x-5,y-21,11,2,hat);rect(x-3,y-24,7,3,'#ffe2a0');
      rect(x-4,y-22,9,1,'#ed864a');rect(x-4,y-12,8,2,'#ffd366');rect(x-7,y-11,4,2,'#e75347');
      edge(x-6,y-9,3,3,'#a56e49');
    } else if(city){rect(x-5,y-20,10,2,hat);rect(x+1,y-16,4,1,green);}
    else{rect(x-4,y-21,8,2,hat);rect(x-6,y-19,11,1,hat);}
  }
  function boat(x:number,y:number,moving:boolean){
    const yy=y+Math.round(Math.sin(ms/600)),xx=x+(moving?Math.round(Math.sin(ms/1500)*13):0);
    rect(xx-27,yy-1,56,2,'#d3ffff99');
    for(let i=0;i<6;i++){rect(xx-20+i,yy-6+i,40-2*i,1,i===0?'#fff3b9':i<3?'#b3673d':ink);}
    rect(xx-1,yy-33,2,26,ink);
    for(let i=0;i<19;i++)rect(xx+1,yy-31+i,1+Math.floor(i*.76),1,i%6===4?light:white);
    for(let i=0;i<14;i++)rect(xx-i,yy-27+i,i,1,i%5===0?hot:'#bd5051');
    rect(xx,yy-35,10,3,hot);
  }
  function wheel(x:number,y:number,spin:boolean){
    const angle=spin?ms/770:0;
    disk(x,y,18,ink);disk(x,y,16,'#b97043');disk(x,y,13,mid);
    for(let i=0;i<10;i++){const a=angle+i*Math.PI/5,dx=Math.cos(a),dy=Math.sin(a);
      line(x,y,x+dx*15,y+dy*15,'#e2ac63',2);rect(x+dx*17-2,y+dy*17-2,4,4,'#6b3d39');}
    disk(x,y,5,ink);disk(x,y,3,sun);
  }
  function roof(x:number,y:number,wide:number,pin:number){
    for(let i=0;i<15;i++){
      const half=wide/2-12+i;
      rect(x-half,y+i,half*2,1,i===0?ink:i%4===3?'#7e3740':i%4===0?'#f29066':'#bd5054');
      rect(x-half,y+i,2,1,ink);rect(x+half-1,y+i,2,1,ink);
      for(let j=0;j<half*2;j+=7)if(i===2 || i%4===2)rect(x-half+j,y+i,1,1,'#e77457');
    }
    rect(x-wide/2-2,y+14,wide+4,3,ink);rect(x-wide/2,y+15,wide,1,'#f6c875');
    rect(x+pin,y-7,7,7,'#744046');rect(x+pin-1,y-8,9,2,ink);
    for(let i=0;i<4;i++){const t=(i*10+tick(150))%38;disk(x+pin+3+Math.floor(t/6),y-10-t,1+Math.floor(t/11),'#fff5df7a');}
  }
  function cottage(x:number,y:number,lit:boolean,bakery:boolean){
    const wd=bakery?62:49;
    edge(x-wd/2,y-30,wd,29,'#edc786');rect(x-wd/2,y-9,wd,8,'#a36249');
    for(let i=0;i<wd;i+=6)rect(x-wd/2+i,y-29,1,25,'#b26f47');
    for(const dx of [-17,15]){
      edge(x+dx-4,y-22,9,11,lit?sun:'#407380');rect(x+dx,y-22,1,11,ink);rect(x+dx-4,y-18,9,1,ink);
      if(lit)aura(x+dx,y-16,13,sun);
    }
    edge(x-5,y-17,10,16,'#6a3d36');rect(x+2,y-11,1,2,sun);rect(x-7,y-1,14,2,'#c68f63');
    roof(x,y-45,wd+4,9);
    if(bakery){
      edge(x-18,y-31,36,9,'#663747');
      for(const dx of [-10,0,10]){disk(x+dx,y-26,3,sun);rect(x+dx-2,y-26,5,2,'#df9047');rect(x+dx,y-28,1,3,white);}
      for(let i=-22;i<23;i+=5)rect(x+i,y-20,5,5,i%2?white:hot);
    }
  }
  function train(x:number,y:number,on:boolean,moving:boolean){
    const start=x-(moving?tick(25)%700:0);
    for(const location of [start,start+700])for(let i=0;i<4;i++){
      const tx=location-i*58;
      edge(tx-56,y-20,54,17,on?'#83aebf':'#374c6a');
      rect(tx-54,y-18,51,4,'#243352');rect(tx-54,y-10,51,2,on?light:'#6681a1');
      for(let r=0;r<5;r++)rect(tx-52+r*10,y-17,7,5,on?white:'#17233b');
      rect(tx-49,y-6,10,3,ink);rect(tx-16,y-6,10,3,ink);
      if(i===0){rect(tx-3,y-14,5,10,'#9ebaca');rect(tx+1,y-7,2,2,hot);if(on)aura(tx+2,y-7,7,hot);}
    }
  }
  function lamp(x:number,y:number,on:boolean){
    rect(x-1,y-20,3,20,ink);rect(x-5,y-21,12,2,ink);
    edge(x-3,y-27,7,8,on?light:mid);rect(x,y-27,1,7,ink);rect(x-4,y-29,9,2,ink);
    if(on)aura(x,y-23,15,light);
  }
  function ground(){
    const v=n.view,drift=tick(180);
    if(city){
      rect(0,0,480,104,'#101632');
      for(let i=0;i<25;i++)rect(0,i*4,480,4,'rgb('+(17+i*2)+','+(22+i*2)+','+(55+i*3)+')');
      disk(353,34,24,'#e692a0');rect(321,47,75,2,'#724f81');rect(319,41,77,1,'#754779');
      for(let j=0;j<3;j++)for(let i=0;i<23;i++){
        const x=Math.floor(i*22+noise(i*j+90)*8)-9,y=Math.floor(12+noise(i*31+j)*48)+j*14;
        const col=['#3e4679','#252d54','#131c38'][j];
        rect(x,y,23,110-y,col);rect(x+5,y-5,12,6,col);rect(x+8,y-14,2,15,col);rect(x+8,y-15,1,1,hot);
        for(let k=0;k<5;k++)for(let z=0;z<17;z++)if(noise(11*i+j*46+z*15+k*7)>.54)
          rect(x+2+k*4,y+z*5+2,2,2,noise(i+k+z)>.6?'#6fa9bb':'#ac6b89');
        if(j===2 && i%4===1){
          edge(x+2,y-9,14,27,'#222143');
          for(let led=0;led<4;led++)rect(x+4,y-7+led*6,10,4,(drift+i)%9>led && v.on.length>1?led%2?hot:light:'#42436c');
        }
      }
      for(let i=0;i<6;i++)rect(i*86+12,87,10,23,ink);
      rect(0,85,480,8,ink);rect(0,85,480,1,green);rect(0,91,480,1,'#895d9d');
      train(455,86,v.traffic==='moving',v.traffic==='moving');
      for(let i=0;i<4;i++)line(0,32+i*3,479,63-i*2,'#11162aa0');
      rect(0,104,480,166,'#192541');
      for(let i=0;i<14;i++)for(let j=-1;j<25;j++){
        const x=j*21+(i%2)*10,y=105+i*12;
        rect(x,y,20,11,noise(j*15+i)>.5?'#233454':'#293657');
        rect(x+1,y,18,1,'#354765');
      }
      for(const x of [17,146,315,450]){
        rect(x,104,3,164,'#0d1b34');rect(x-1,104,1,164,green);
        for(let i=0;i<8;i++)rect(x,111+i*20,3,6,'#a788b8');
      }
      for(let i=0;i<12;i++)rect(211+i*5,209,3,24,'#748797');
      for(let i=0;i<3;i++)rect(0,204+i*29,480,2,'#536687');
      for(let j=0;j<130;j++)rect(Math.floor(noise(22+j)*476),110+Math.floor(noise(j+221)*157),1+Math.floor(noise(j)*9),1,j%2?'#91ffe035':'#ff697e40');
    } else {
      rect(0,0,480,117,water?'#80bac0':'#efa078');
      for(let i=0;i<20;i++)rect(0,i*4,480,4,water?'rgb('+(112+i*5)+','+(179+i*3)+','+(185+i*2)+')':'rgb('+(229+i)+','+(121+i*5)+','+(115+i*2)+')');
      disk(340,39,24,'#ffe7a6');disk(340,39,20,'#fff3c9');
      for(let i=0;i<13;i++){
        const x=(i*75+drift/3)%585-58,y=11+(i*31)%48;
        rect(x,y,32,2,'#fff7d887');rect(x+11,y-2,13,2,'#fff6e880');
      }
      for(let z=0;z<3;z++)for(let x=0;x<480;x+=2){
        const y=54+z*8+Math.floor(Math.sin(x/35+z)*8+Math.sin(x/25+2*z)*6+noise(x)*2);
        rect(x,y,2,100-y,['#947d85','#486473','#335661'][z]);
      }
      rect(0,73,480,55,mid);
      for(let k=0;k<390;k++){const x=Math.floor(noise(k+32)*480),y=74+Math.floor(noise(k*26)*51);
        const moon=Math.abs(x-340)<(y-59)*.73;rect(x+Math.sin((drift+k)/5)*3,y,1+Math.floor(noise(k)*11),1,moon?sun:k%3?'#a0ddd075':'#25586c');}
      if(coast){
        const x=76;
        for(let i=0;i<36;i++){const h=5+Math.floor(i/8);rect(x-h,43+i,h*2,1,i>12&&i<23?'#c45e49':white);}
        edge(x-5,35,10,9,sun);rect(x-8,44,16,2,ink);rect(x-8,33,16,2,hot);rect(x-3,30,6,3,ink);
        for(let j=0;j<3;j++)line(x+5,39+j,x+70,36+j*2,'#fff2be80');
        for(let i=0;i<4;i++){const q=147+i*21+drift%18;line(q,26+i%2*6,q+3,29+i%2*6,ink);line(q+3,29+i%2*6,q+7,26+i%2*6,ink);}
        boat(235,94,true);
      }
      rect(0,114,480,156,water?'#678751':'#eda86d');
      for(let h=0;h<14;h++)for(let k=-1;k<20;k++){
        const x=k*26+h%2*12,y=114+h*12;
        rect(x,y,25,11,water?(k+h)%3?'#739853':'#89a759':(k+h)%3?'#d98f5e':'#e6a068');
        rect(x+2,y+1,20,1,water?'#9db66b':'#f4bd7c');
        rect(x+6,y+5,7,1,water?'#658947':'#c57650');
      }
      for(let x=0;x<480;x+=29){rect(x,106,4,18,'#563c3b');rect(x,107,3,3,'#f2bb74');}
      for(let x=0;x<480;x+=29)line(x+2,110,x+30,114,'#765239',2);
      if(water) {
        const waterline=157+v.level*3;
        rect(0,waterline-9,480,24,'#185e70');rect(0,waterline-8,480,19,mid);
        for(let j=0;j<90;j++)rect((j*31+drift*(v.level+1))%480,waterline-8+j%18,9,1,'#8ed6bf');
        for(let x=204;x<259;x+=6){edge(x,waterline-12,5,31,'#d9a264');}
      }
      for(let i=0;i<120;i++){
        const x=Math.floor(noise(i)*480),y=Math.floor(noise(97+i)*144)+120;
        if(x>30 && x<449 && y<247)continue;
        rect(x,y-4,2,4,dark);rect(x-2,y-2,2,2,'#76a361');rect(x+1,y-6,2,4,'#3b7951');
        if(i%6===0)rect(x,y-6,2,2,white);
      }
    }
  }
  function site(q:Site){
    const [x,y]=pixel(q.at),v=n.view,on=v.on.includes(q.id),open=v.open.includes(q.id);
    shadow(x,y,12);
    switch(q.role){
      case 'house':case 'oven':cottage(x,y,on,q.role==='oven');break;
      case 'lamp':lamp(x,y,on);break;
      case 'tower':case 'clinic':{
        edge(x-35,y-58,70,56,mid);rect(x-37,y-60,74,5,ink);rect(x-34,y-59,67,2,on?light:'#446080');
        for(let j=0;j<5;j++)for(let k=0;k<2;k++){
          rect(x-31+j*13,y-50+k*13,11,10,ink);rect(x-30+j*13,y-49+k*13,9,7,on?light:'#324465');}
        rect(x-31,y-21,62,17,ink);rect(x+9,y-18,15,14,on?green:'#374769');
        if(q.role==='clinic'){
          edge(x-10,y-69,20,19,'#202e50');rect(x-7,y-62,14,5,on?white:hot);rect(x-2,y-67,5,15,on?white:hot);
          if(on)aura(x,y-60,28,light);
          rect(x-25,y-9,29,3,on?light:'#465570');if(on){line(x-14,y-8,x-11,y-17,light,2);line(x-10,y-17,x-7,y-7,light,2);}
        }break;
      }
      case 'rail':{
        edge(x-40,y-26,80,24,mid);rect(x-41,y-27,82,3,on?light:hot);rect(x-36,y-21,72,13,ink);
        for(let k=0;k<10;k++)rect(x-33+k*7,y-18,5,7,on?k%2?light:white:'#485279');
        for(const dx of [-36,31])rect(x+dx,y-3,5,4,ink);
        if(on){aura(x,y-16,24,green);rect(x-34+(tick(100)%9)*7,y-7,8,2,white);}break;
      }
      case 'relay':{
        edge(x-18,y-27,36,24,'#374e72');rect(x-16,y-24,32,12,ink);
        for(let i=0;i<7;i++)rect(x-13+i*4,y-17-i%3,2,4+i%3,on?light:hot);
        rect(x-13,y-9,26,5,ink);rect(x-10,y-8,5,3,hot);rect(x+5,y-8,5,3,light);
        line(x,y-7,x+(v.traffic==='moving'?7:-7),y-17,sun,2);disk(x+(v.traffic==='moving'?7:-7),y-17,2,white);
        break;
      }
      case 'archive':case 'kiosk':{
        edge(x-13,y-37,26,36,'#384b78');edge(x-16,y-40,32,5,on?light:hot);
        rect(x-11,y-32,22,19,ink);for(let i=0;i<4;i++)rect(x-8,y-30+i*4,3+noise(i+1)*12,2,on?light:'#537091');
        rect(x-7,y-8,14,3,on?sun:mid);if(on){aura(x,y-24,19,green);diamond(x+6,y-22+tick(300)%3,light);}break;
      }
      case 'boat':boat(x,y,v.traffic==='moving');break;
      case 'field':for(let i=0;i<7;i++)for(let k=0;k<3;k++){
        const u=x-25+i*8,j=y-k*9;line(u,j,u-3,j-(on?10:5),on?'#d9eb72':'#b27a44',2);line(u,j,u+2,j-6,dark,2);if(on)rect(u-1,j-9,2,3,sun);}break;
      case 'mill':cottage(x-18,y-5,on,false);wheel(x+8,y-16,on);break;
      case 'gate':case 'sluice':for(const dx of [-11,9])edge(x+dx,y-20,4,21,'#8c5d41');
        for(let k=0;k<3;k++)edge(x-11,y-15+k*5-(open?11:0),23,4,'#cf9856');break;
      case 'stage':rect(x-32,y-12,64,12,'#86523a');rect(x-32,y-15,64,4,'#f1b15d');
        for(let j=0;j<6;j++){const h=25+j*2;edge(x-14+j*5,y-h,3,h-14,on?sun:white);}
        if(on)for(let i=0;i<5;i++)diamond(x-22+i*11,y-43+(tick(220)+i)%5,white);break;
      case 'sentry':if(v.cue==='danger'){
        for(let i=0;i<56;i++){rect(x-i*.6,y+i,i*1.2,1,'#ff803269');}
        for(let i=0;i<3;i++)rect(x-2,y-36+4*i,4,3,hot);
      }lamp(x-8,y,on);break;
      case 'custom':{
        const p=s.map.parts.find(part=>part.id===q.part)!;
        const grid=raster(p,p.method==='gate'?Number(open):tick(p.cadence));
        grid.forEach((row,j)=>row.forEach((col,i)=>{if(col)rect(x-row.length+2*i,y-grid.length*2+2*j,2,2,col);}));
        break;
      }
    }
    if(q.speaker)human(x+10,y+4,q.at[0]);
  }
  ground();
  if(city){
    const hub=s.map.fixtures.find(q=>q.role==='relay');
    if(hub)for(const f of s.map.fixtures.filter(q=>q.role==='rail'||q.role==='clinic')){
      const [x,y]=pixel(hub.at),[to,h]=pixel(f.at),lit=n.view.on.includes(f.id);
      line(x,y-4,to,y-4,ink,4);line(to,y-4,to,h,ink,4);
      line(x,y-3,to,y-3,lit?light:'#617395',2);line(to+1,y-3,to+1,h,lit?light:'#617395',2);
      if(lit)rect(Math.min(x,to)+tick(45)%Math.abs(x-to),y-3,4,2,white);
    }
  }
  for(const m of s.map.walls){const [x,y]=pixel(m);edge(x-8,y-7,17,7,city?'#473858':'#78503b');rect(x-5,y-5,10,2,city?hot:sun);}
  for(const p of [s.map.returnAt,s.map.exit]){
    const [x,y]=pixel(p);for(let i=0;i<3;i++){const side=p===s.map.exit?1:-1;
      line(x-3*side+i*3*side,y-8,x+1*side+i*3*side,y-4,white);line(x+1*side+i*3*side,y-4,x-3*side+i*3*side,y,white);}
  }
  for(const t of options.trail??[]){const [x,y]=pixel(t);rect(x-2,y-1,5,2,sun);}
  const layers=s.map.fixtures.map(q=>({y:pixel(q.at)[1],draw:()=>site(q)}));
  for(let i=0;i<n.view.people;i++){
    const x=(city?308:157)+i*13+Math.round(Math.sin(ms/780+i)*2),y=205+(i%3)*10;
    layers.push({y,draw:()=>human(x,y,i,false,n.view.traffic==='moving')});
  }
  const [px,py]=pixel(player);
  layers.push({y:py,draw:()=>human(px,py,0,true,!!options.trail?.length)});
  for(const row of layers.sort((a,b)=>a.y-b.y))row.draw();
  if(city)for(let i=0;i<73;i++){
    const x=(noise(i)*480+tick(25)*1.4)%480,y=(noise(i+5)*270+tick(25)*5)%270;
    line(x,y,x-1,y+4,'#c7fbff43');
  }
  if(!options.anonymous){
    const marker=s.map.fixtures.find(f=>f.id===(options.focus??n.actions[0]?.at));
    if(marker){
      const [x,y]=pixel(marker.at),h=y-44+tick(300)%3;
      diamond(x,h,ink);diamond(x,h-2,sun);rect(x-1,h-4,2,4,ink);
      rect(x-10,y+4,20,2,sun);
    }
    if((options.flash??0)>ms){aura(px,py-15,19,sun);}
  }
}
