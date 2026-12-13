import {paperPicture} from './ui-ink';
import {items,type Item} from '../../content/seed/regions';
import {abilities} from '../contracts/abilities';
import {lightNames} from '../world/river-lights';
import {beltLight} from './river-light-art';
import {bellLabel} from '../contracts/moon-vale';
import {travelPin,type TravelPin} from '../contracts/whitebriar';
import {hasPin,healingFrom,pins,travelStamps} from '../world/travel-pins';
import {MAX_HP,type World} from '../world/store';
import {icon,iconUrl} from './icons';
import {btn} from './panels';
import {Pixels} from './pixels';
import {escapeHtml} from './text';
import './travel-bag.css';

const urls=new Map<TravelPin,string>();
function pinArt(id:TravelPin) {
  if(urls.has(id))return urls.get(id)!;
  const p=new Pixels(24,26),outline='#492c2a',brass='#cc7940',gold='#ffd172',shine='#fff5bb';
  const face={wheat:'#7f3531',wind:'#45428b',lamp:'#49335e'}[id];
  for(const dx of [6,12]){
    p.rect(dx,16,6,9,outline);p.rect(dx+1,16,4,8,face);
    p.rect(dx+2,24,2,1,'#492c2a');p.rect(dx+1,23,4,1,gold);
  }
  for(const [r,c] of [[11,outline],[10,brass],[9,gold],[8,face]] as const)p.oval(11,11,r,r,c);
  p.line(4,5,7,3,shine);p.line(15,19,20,14,brass);
  p.rect(10,1,3,2,shine);p.rect(10,20,3,2,shine);
  if(id==='wheat'){
    p.rect(11,5,1,13,gold);
    for(const y of [7,10,13])for(const dir of [1,-1]){
      p.line(11,y+2,11+dir*4,y-1,gold);p.rect(dir===1?13:7,y,3,2,gold);
      p.rect(dir===1?14:7,y-1,2,1,shine);
    }
    p.rect(10,5,3,4,gold);p.rect(11,4,1,3,shine);
  }else if(id==='wind'){
    p.poly([[4,17],[11,6],[18,5],[15,13],[9,15]],'#8bc2ff');
    p.line(5,17,17,6,shine);p.line(7,13,10,8,shine);
    for(let i=0;i<3;i++)p.line(10+i*2,13-i*2,15+i,12-i*2,gold);
  }else{
    p.rect(6,8,11,7,brass);p.rect(7,9,9,5,gold);
    p.rect(10,5,3,2,gold);p.rect(8,7,7,1,shine);
    p.rect(10,10,3,3,shine);p.rect(11,9,1,5,shine);
    p.rect(8,15,7,1,shine);p.rect(11,16,1,2,gold);
  }
  const url=p.canvas.toDataURL();urls.set(id,url);return url;
}

function pinImage(id:TravelPin) {
  return '<img class="pin-art" alt="'+pins[id].name+'" src="'+pinArt(id)+'">';
}
export function showPin(target:HTMLElement,s:World){
  const worn=s.whitebriar?.wornPin;
  const count=s.whitebriar?.victory?travelStamps(s):0;
  const pin=worn??travelPin.options.find(k=>hasPin(s,k,count));
  target.hidden=!pin;
  if(!pin)return;
  const label=worn?pins[pin].name+' · 已佩戴。打开旅行背包':pins[pin].name+' · 可佩戴。打开旅行背包';
  target.dataset.empty=worn?'no':'yes';
  target.title=label;target.setAttribute('aria-label',label);
  target.innerHTML=pinImage(pin);
}

export function travelBag(s:World,portrait?:string) {
  const w=s.whitebriar!,p=s.player,v=w.vale,a=s.abilities?.learned;
  const worn=w.wornPin,count=travelStamps(s),light=w.riverLight;
  const equipment=[w.sword?'旅行短剑':'布包',a?abilities[a].name:'',w.victory?'旧王通行印':''].filter(Boolean);
  const stack=(item:Item)=>{
    const def=items[item],n=p.bag[item];
    return '<div class="travel-item"><div>'+icon(item)+'</div><div><strong>'+def.name+' ×'+n+
      '</strong><small>恢复 '+healingFrom(s,item)+' 点体力</small></div>'+
      btn('use-'+item,'使用'+def.name,n>0 && p.hp<MAX_HP,n===0||p.hp===MAX_HP)+'</div>';
  };
  const slots=travelPin.options.map(id=>{
    const pin=pins[id],got=hasPin(s,id,count),on=worn===id;
    const tip=!got?pin.road+'，或完成 '+pin.stops+' 站':
      id==='wind'&&!a?'先向洛安学一招':on?'已佩戴':'';
    return '<div class="travel-item travel-pin'+(got?'':' unclaimed')+(on?' equipped':'')+'">'+
      '<div>'+pinImage(id)+'</div><div><strong>'+pin.name+'</strong><small>'+pin.effect+'</small>'+
      (tip?'<small class="tip">'+tip+'</small>':'')+'</div>'+
      (got?btn('wear:'+id,on?'取下':'佩戴',!on).replace('<button ','<button aria-label="'+(on?'取下':'佩戴')+pin.name+'" '):'')+'</div>';
  }).join('');
  return '<div class="travel-bag">'+
    '<header><img alt="" src="'+escapeHtml(portrait||iconUrl('portrait'))+'">'+
    '<div><strong>旅人</strong><small>'+equipment.join(' · ')+'</small></div>'+
    '<div class="bag-totals"><span>'+icon('coin')+p.gold+' 金币</span><span>'+icon('heart')+p.hp+' / '+MAX_HP+' 体力</span></div></header>'+
    '<div class="bag-fold"><section aria-labelledby="travel-goods"><h3 id="travel-goods">随身补给</h3>'+
    stack('grain')+stack('herb')+
    (w.sword && w.medicine!=='given' && !w.used?
      '<div class="travel-item"><div>'+icon('herb')+'</div><div><strong>掌柜的伤药 ×1</strong><small>包扎恢复 4 点体力</small></div>'+
      btn('white:use','使用伤药',false,p.hp===MAX_HP)+'</div>':'')+
    (light?'<div class="travel-item"><div><img alt="" width="24" height="30" style="image-rendering:pixelated" src="'+
      paperPicture(beltLight(light.tone))+'"></div><div><strong>'+lightNames[light.tone]+'</strong><small>桥头放灯的纪念</small></div>'+
      btn('belt-light',light.lit?'收起河灯':'点亮河灯',!light.lit)+'</div>':
      w.victory && count?'<small class="bag-route">'+(count>=3?'木桥村的玛菈邀你去桥头放河灯。':'在关外办完三件事，回旅店找玛菈放河灯。已走过 '+count+' / 3 站')+'</small>':'')+
    (w.victory?'<small class="bag-route">补给买卖 · 木桥村东的商队马车</small>':'')+'</section>'+
    (w.victory?'<section aria-labelledby="travel-pins"><h3 id="travel-pins">旅扣 <small>一次佩戴一枚</small></h3>'+slots+'</section>':'')+'</div>'+
    (v?.bond?'<footer><strong>栗米 · '+bellLabel(v.bell!)+'</strong> '+(v.bell==='seek'?'在关外寻宝':'每处关外地点抵挡 1 点伤害')+
      '　·　找到 '+(v.finds?.length??0)+' 件纪念物</footer>':'')+'</div>';
}
