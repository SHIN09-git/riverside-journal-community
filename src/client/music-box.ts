import {songs,type SongLetter} from './box-letters';
import type {GameAudio} from './audio';
import {warmPanel} from './ui-ink';
import {eveningCard} from './song-card';
import {escapeHtml} from './text';
import './music-box.css';

const keyNames=['宫','商','角','徵','羽'];
const button=(act:string,label:string,attr='')=>'<button type="button" data-act="box:'+act+'" '+attr+'>'+label+'</button>';

export class MusicBox {
  private index=0;
  private melody:number[]=[];
  private paused=false;
  private player?:ReturnType<typeof setTimeout>;
  private body?:HTMLElement;

  constructor(private pages:SongLetter[],private audio:GameAudio) {}

  private get page(){return this.pages[this.index];}
  private hear(){this.audio.listenAgain(this.paused?'quiet':this.page.theme);}

  mount(body:HTMLElement) {
    if(body===this.body && body.querySelector('.music-box'))return;
    this.body=body;
    const heard=this.audio.settings;
    body.innerHTML='<div class="music-box">'+
      '<div class="box-card"><div class="box-view" aria-hidden="true"></div>'+
      '<div class="box-copy" aria-live="polite"></div></div>'+
      '<div class="box-pager">'+button('prev','‹ 上一页')+
      button('listen','停下伴奏')+button('next','下一页 ›')+'</div>'+
      '<div class="box-band"><div class="box-keys">'+keyNames.map((key,i)=>
        button(String(i),'<kbd>'+(i+1)+'</kbd><span>'+key+'</span>','aria-label="'+key+'，按 '+(i+1)+' 键"')).join('')+
      '</div><div class="box-compose"><div class="box-strip" aria-label="最近八音"></div>'+
      '<div>'+button('play','回放')+button('clear','清空')+'</div></div></div>'+
      '<div class="box-tail"><span>'+(!heard.volume||heard.muted?'已静音。可在设置里打开声音。':
        !heard.groups.music||!heard.groups.effects?'伴奏用音乐音量，簧片用音效音量。':'点簧片或按 1–5，匣子会记住最近八个音。')+'</span>'+
      button('back','合上匣子')+'</div></div>';
    this.turn(0);
    this.mark();
    this.body.querySelector<HTMLButtonElement>('[data-act="box:listen"]')?.focus({preventScroll:true});
  }

  private turn(delta:number) {
    this.stop();
    this.index=(this.index+this.pages.length+delta)%this.pages.length;
    const {region,theme,line}=this.page;
    this.body!.querySelector('.box-view')!.replaceChildren(warmPanel(eveningCard(this.page)));
    this.body!.querySelector('.box-copy')!.innerHTML=
      '<div><strong>'+escapeHtml(region.name)+'</strong><small>'+(this.index+1)+' / '+this.pages.length+'</small></div>'+
      '<h3>'+(theme==='village'&&this.audio.customVillage?'村里的曲子':songs[theme].title)+'</h3><p tabindex="0">'+escapeHtml(line)+'</p>';
    this.hear();
  }

  private mark(current=-1) {
    if(!this.body)return;
    const root=this.body;
    const strip=root.querySelector<HTMLElement>('.box-strip');
    if(!strip)return;
    strip.innerHTML=Array.from({length:8},(_,i)=>'<span'+(i===current?' class="lit"':'')+'>'+
      (this.melody[i]===undefined?'·':this.melody[i]+1)+'</span>').join('');
    root.querySelectorAll('.box-keys button').forEach((b,i)=>b.classList.toggle('lit',i===this.melody[current]));
    for(const name of ['clear','play']) {
      const b=root.querySelector<HTMLButtonElement>('[data-act="box:'+name+'"]')!;
      b.disabled=this.melody.length===0;
      if(name==='play')b.textContent=current<0?'回放':'停止';
    }
  }
  private stop(){
    clearTimeout(this.player);this.player=undefined;this.mark();
  }

  input(cmd:string){
    if(!this.body)return;
    if(cmd==='next'||cmd==='prev'){this.turn(cmd==='next'?1:-1);return;}
    if(cmd==='listen') {
      this.paused=!this.paused;
      this.body.querySelector<HTMLButtonElement>('[data-act="box:listen"]')!.textContent=this.paused?'接着听':'停下伴奏';
      this.hear();return;
    }
    const {root,tempo}=songs[this.page.theme];
    if(cmd==='play'){
      if(this.player!==undefined){this.stop();return;}
      const tick=60000/tempo;
      const at=this.audio.albumTime(this.page.theme);
      // Let the player strike immediately. Only the automatic answer joins on
      // an eighth note. A local village recording has no known beat grid.
      const wait=at===undefined?0:(tick-at*1000%tick)%tick;
      const start=performance.now()+(wait>tick-25?0:wait);
      const strike=(i:number)=>{
        if(i>=this.melody.length || document.hidden || !document.hasFocus()){this.stop();return;}
        this.audio.note(this.melody[i],root);this.mark(i);
        this.player=setTimeout(()=>strike(i+1),Math.max(0,start+(i+1)*tick-performance.now()));
      };
      this.body.querySelector<HTMLButtonElement>('[data-act="box:play"]')!.textContent='停止';
      this.player=setTimeout(()=>strike(0),Math.max(0,start-performance.now()));
      return;
    }
    if(cmd==='clear'){this.melody=[];this.stop();return;}
    if(/^[0-4]$/.test(cmd)) {
      this.stop();
      const n=Number(cmd);
      this.melody=[...this.melody.slice(-7),n];this.audio.note(n,root);this.mark();
      this.body.querySelector('[data-act="box:'+n+'"]')?.animate(
        [{filter:'brightness(1.6)',transform:'translateY(3px)'},{filter:'none',transform:'none'}],180);
    }
  }
  close(){
    this.body=undefined;
    this.stop();this.audio.listenAgain();
  }
}
