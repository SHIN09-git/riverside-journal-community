import {warmPanel,paperPicture} from './ui-ink';
import {Sketch,fish,fishNames,habitats,waters,type Fish,type Water} from '../contracts/fish';
import type {RegionCatalog} from '../../content/seed/regions';
import type {World,WorldStore} from '../world/store';
import {nextFish,shoal} from '../world/waterside';
import {fishAvatar,FishView} from './fish-art';
import type {GameAudio} from './audio';
import {escapeHtml as esc} from './text';
import './sketch.css';

const prints=new Map<Fish,string>();
function drawing(id:Fish,hidden=false) {
  if(!prints.has(id))prints.set(id,paperPicture(fishAvatar(id)));
  return '<img src="'+prints.get(id)+'" class="field-fish'+(hidden?' unknown':'')+'" width="88" height="56" alt="">';
}
const button=(id:string,label:string,attr='')=>'<button data-act="sketch:'+id+'" type="button" '+attr+'>'+label+'</button>';
const score=(s:World)=>Object.keys(s.fishBook??{}).length+' / '+fishNames.length;
export function fishAlbum(s:World,c:RegionCatalog) {
  const here=shoal(c,c.get(s.player.region));
  const at=here?habitats[here.water]:undefined;
  const blocks=waters.map(water=>{
    const {pair,place,hint}=habitats[water];
    const visible=pair.some(id=>s.fishBook?.[id]);
    return '<section><h4>'+place+'<small>'+(visible?'已画 '+pair.filter(id=>s.fishBook?.[id]).length+' / 2':hint)+'</small></h4>'+
      '<div class="fish-pair">'+pair.map(id=>{
        const entry=s.fishBook?.[id],name=entry && c.all[entry.region]?.name;
        return '<article>'+drawing(id,!entry)+'<div>'+(entry?'<strong>'+fish[id][0]+'</strong>'+
          '<small>初见于'+esc(name??place)+' · '+entry.seen+' 幅</small><p>'+fish[id][1]+'</p>':
          '<span>尚未画下</span>')+'</div></article>';
      }).join('')+'</div></section>';
  }).join('');
  return '<article class="book-help fish-book"><header><h3 tabindex="-1">鱼影簿　'+score(s)+'</h3>'+
    (at?button('find','去'+at.place+'边写生'):'')+'</header>'+
    '<p>'+(at?'看水面上跃起的小金鱼，点它就能沿岸走近。':'木桥上游有小金鱼跃出水面。点它，沿岸走近。')+'每处水域能画两种鱼。</p>'+blocks+'</article>';
}

export class RiverSketch {
  private body?:HTMLElement;
  private slow=matchMedia('(prefers-reduced-motion: reduce)').matches;
  private held=new Map<string,number>();
  private frame=0;
  private last=0;
  private sketch?:Sketch;
  private region:string;
  private keyUp=()=>{this.held.clear();this.last=0;};
  constructor(private world:WorldStore,private water:Water,private audio:GameAudio) {
    this.region=world.state.player.region;
  }
  mount(body:HTMLElement) {
    if(this.body)return;
    this.body=body;
    window.addEventListener('blur',this.keyUp);
    this.start();
  }
  private start() {
    const {body,water}=this;
    if(!body)return;
    const id=nextFish(this.world.state,water),s=this.sketch=new Sketch(id),view=new FishView(water,s);
    this.keyUp();
    body.innerHTML='<div class="sketch"><header><h3>'+habitats[water].place+'写生</h3>'+
      '<div class="stroke-gauge" role="progressbar" aria-valuemin="0" aria-valuemax="3" aria-valuenow="0" aria-label="画完三笔">'+
      '<i></i><i></i><i></i></div><strong class="sketch-step" aria-live="polite">第一笔</strong></header>'+
      '<div class="sketch-field"></div><footer><p>移动鼠标或按 ← →，让金圈跟着鱼。<br>金圈亮成白色就会落笔，画满三笔收进鱼影簿。</p>'+
      button('slow',this.slow?'恢复原速':'慢一点','aria-pressed="'+this.slow+'"')+button('leave','收起画板')+'</footer></div>';
    const surface=view.canvas,quiet=matchMedia('(prefers-reduced-motion: reduce)').matches;
    surface.setAttribute('role','img');surface.setAttribute('aria-label','水中的游鱼和取景圈');
    body.querySelector('.sketch-field')!.append(surface);
    const track=(e:PointerEvent)=>{
      const r=surface.getBoundingClientRect();
      if(r.width && (e.type==='pointerdown' || e.movementX || e.movementY))s.move(256*(e.clientX-r.left)/r.width);
    };
    surface.onpointermove=track;
    surface.onpointerdown=track;
    const label=body.querySelector<HTMLElement>('.sketch-step')!,gauge=body.querySelector<HTMLElement>('.stroke-gauge')!;
    const bars=Array.from(gauge.querySelectorAll('i'));
    const paint=()=>{
      view.paint(quiet);
      warmPanel(surface);
      surface.dataset.fishX=String(s.x);
      surface.dataset.cursorX=String(Math.round(s.cursor));
      const word=s.done?'画好了':s.waiting?'跟上它':['第一笔','第二笔','第三笔'][s.stroke];
      if(label.textContent!==word)label.textContent=word;
      if(gauge.getAttribute('aria-valuenow')!==String(s.stroke))gauge.setAttribute('aria-valuenow',String(s.stroke));
      bars.forEach((bar,i)=>{
        const val=i<s.stroke?'100%':i===s.stroke?Math.round(s.ink*100)+'%':'0%';
        if(bar.style.getPropertyValue('--ink')!==val)bar.style.setProperty('--ink',val);
      });
    };
    paint();
    const loop=(now:number)=>{
      if(this.sketch!==s || !this.body)return;
      if(!document.hidden && document.hasFocus()) {
        const before=s.stroke,steer=Math.sign([...this.held.values()].reduce((a,b)=>a+b,0));
        s.tick(this.last?(now-this.last)/1000:0,steer,this.slow);
        this.last=now;
        paint();
        if(s.stroke!==before)this.audio.note([0,2,4][s.stroke-1]);
        if(s.done){void this.finish(s);return;}
      }else this.keyUp();
      this.frame=requestAnimationFrame(loop);
    };
    this.frame=requestAnimationFrame(loop);
  }
  private async finish(s:Sketch) {
    const id=s.species,first=!this.world.state.fishBook?.[id];
    const saved=await this.world.perform(d=>d.finishSketch(id,this.region))
      .catch(()=>({ok:false,text:'这页没能保存，请检查本机存档空间。'}));
    if(!this.body || this.sketch!==s)return;
    const footer=this.body.querySelector('footer')!,page=this.body.querySelector('.sketch')!;
    page.classList.add('finished');
    footer.innerHTML=(saved.ok?'<article>'+drawing(id)+'<div><h4>'+fish[id][0]+'<small>'+(first?'新发现':'重逢')+' · '+score(this.world.state)+'</small></h4>'+
      '<p>'+fish[id][1]+'</p></div></article>':'<p>'+esc(saved.text)+'</p>')+
      '<div class="sketch-buttons">'+button('again','再画一条')+button('album','翻开鱼影簿')+button('leave','收笔离开')+'</div>';
    footer.querySelector('button')?.focus({preventScroll:true});
  }
  steer(code:string,dir:number) {
    if(this.sketch && !this.sketch.done)this.held.set(code,dir);
  }
  up(code:string){this.held.delete(code);}
  input(action:string) {
    if(!this.body)return;
    if(action==='again' && this.sketch?.done)this.start();
    if(action==='slow'){
      this.slow=!this.slow;
      const b=this.body.querySelector<HTMLButtonElement>('[data-act="sketch:slow"]');
      if(b){b.textContent=this.slow?'恢复原速':'慢一点';b.setAttribute('aria-pressed',String(this.slow));}
    }
  }
  close() {
    cancelAnimationFrame(this.frame);this.keyUp();
    window.removeEventListener('blur',this.keyUp);
    this.body=undefined;this.sketch=undefined;
  }
}
