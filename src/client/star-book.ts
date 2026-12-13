import {warmPanel,paperPicture} from './ui-ink';
import {activeSky,nightSky,skyCollection,type StarWalk} from '../world/stargazing';
import {litEdges,pathsFrom,starHint,type Figure} from '../contracts/stars';
import type {World} from '../world/store';
import type {RegionCatalog} from '../../content/seed/regions';
import {escapeHtml} from './text';
import {starCard,miniSky} from './star-art';
import './star-book.css';

const card=(f:Figure,steps:number[])=>'<img width="144" height="81" alt="" src="'+paperPicture(starCard(f,steps))+'">';
const button=(act:string,txt:string)=>'<button class="action" data-act="sky:'+act+'">'+txt+'</button>';
const count=(sky:StarWalk)=>Math.max(0,sky.steps.length-1)+' / '+sky.f.edges.length;
const help=(sky:StarWalk)=>{
  const {f,steps,complete}=sky;
  if(complete)return '「'+f.name+'」已收入手记。';
  if(!steps.length)return '先点亮 1 号星。每条虚线只走一次。';
  const from=steps.at(-1)!;
  const options=pathsFrom(f,litEdges(f,steps),from);
  if(!options.length)return '这里没有虚线了，退一笔再走。';
  return '从 '+(from+1)+' 号星到 '+options.map(n=>n+1).join('、')+' 号。';
};
export function skyHint(s:StarWalk) {
  const hint=starHint(s.f,s.steps);
  return !hint?s.f.line:hint.undo?'从这里走不完。往回退 '+hint.undo+' 笔。':'下一步去点亮 '+(hint.next+1)+' 号星。';
}
export function skyPage(s:World,c:RegionCatalog,interact:string) {
  const sky=nightSky(s,c),all=skyCollection(s,c);
  let local='';
  if(sky){
    const text=sky.complete?sky.f.line:'风把星星吹散了。'+(sky.steps.length?help(sky):'先点亮 1 号星，再沿虚线把整张图一笔连完。');
    const action=sky.open?'回到星图':sky.complete?'重看星光':sky.steps.length?'接着连星':'把星图投到地上';
    local='<div class="sky-feature">'+card(sky.f,sky.steps)+'<div><strong>'+escapeHtml(c.get(sky.id).name)+' · '+sky.f.name+'　'+count(sky)+'</strong><p>'+
      text+'</p><div class="sky-actions">'+button('open',action)+(sky.open?button('close','收起星图'):'')+
      (sky.open&&!sky.complete?button('hint','给个提示')+(sky.steps.length?button('back','退一笔'):''):'')+'</div></div></div>';
  }else {
    local='<p>等村口安静下来，回木桥村翻开这一页。断旗关打开后，城墙上也能观星。到了新地方，先办完当地的事，等周围没有危险，再来翻这一页。</p>';
  }
  return '<section class="sky-page">'+local+
    '<p>点地上的星或按对应的数字键，也可以走到旁边按 <kbd>'+escapeHtml(interact)+'</kbd>。走过的线会变成金色。星星可以再点，人可以绕路，线不能重复。离开地图会收起星图，脚步会留在这一页。</p>'+
    (all.length?'<div class="sky-actions"><h3>点亮过的夜空 · '+all.length+'</h3>'+button(s.starBook?.hidden?'show':'hide',s.starBook?.hidden?'带上随行星光':'收起随行星光')+'</div>'+
      '<div class="sky-shelf">'+all.slice().reverse().map(({place,f,page},i)=>'<div>'+card(f,page.steps)+'<b>'+escapeHtml(place)+' · '+f.name+'</b><p>'+f.line+'</p>'+
        button('play:'+(all.length-1-i),'回听脚步')+'</div>').join('')+'</div>':'')+'</section>';
}
export function starHud(root:HTMLElement,s:World,c:RegionCatalog) {
  const panel=root.querySelector<HTMLElement>('#star-route')!;
  const sky=activeSky(s,c);
  if(!sky){
    if(!panel.hidden){panel.hidden=true;panel.replaceChildren();panel.removeAttribute('data-record');root.removeAttribute('data-stargazing');}
    return;
  }
  const record=sky.id+':'+sky.stamp+':'+sky.steps.join('.');
  if(panel.dataset.record===record)return;
  root.setAttribute('data-stargazing','');
  panel.dataset.record=record;panel.hidden=false;
  const {width,height}=c.get(sky.id).grid!;
  root.querySelector('#mini-stars')!.replaceChildren(warmPanel(miniSky(width,height,sky)));
  const act=(id:string,text:string)=>'<button data-sky="'+id+'"'+(id.startsWith('to:')?
    ' aria-label="走到 '+text+' 号星" aria-keyshortcuts="'+text+'"':'')+'>'+text+'</button>';
  const next=sky.complete?[]:!sky.steps.length?[0]:pathsFrom(sky.f,litEdges(sky.f,sky.steps),sky.steps.at(-1)!);
  const message=!sky.steps.length?'每条虚线只走一次':next.length?(sky.steps.at(-1)!+1)+' 号星出发':help(sky);
  panel.innerHTML='<header>'+sky.f.name+' <span>'+count(sky)+'</span></header>'+
    (next.length?'<div class="sky-way"><span>'+message+'</span>走到 '+next.map(n=>act('to:'+n,String(n+1))).join('')+'</div>':'<p>'+message+'</p>')+
    '<div class="sky-actions">'+(!sky.complete?(sky.steps.length?act('back','退一笔'):'')+act('hint','提示'):'')+act('close','收起')+'</div>';
}
