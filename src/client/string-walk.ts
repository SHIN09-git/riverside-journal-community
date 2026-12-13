import {warmPanel} from './ui-ink';
import {PracticeCounter} from './practice';
import {dialogue} from './dialogue';
import {btn} from './panels';
import {noteNames} from '../contracts/field-trial';
import {Pixels} from './pixels';
import {stringBridge} from './string-walk-art';

// A voluntary musical coda. It has no authority to resolve an actual trial.
export class StringWalk {
  readonly practice=new PracticeCounter();
  private notes:number[]=[];
  private from=0;
  private key=-1;
  private stamp=0;
  private clock?:number;
  private playback?:number;
  private body?:HTMLElement;
  private plate=new Pixels(160,64);
  private reduced=matchMedia('(prefers-reduced-motion: reduce)');
  constructor(readonly command:string,private sound:(pitch:number,root?:number)=>void){}
  private get complete(){return this.notes.length===5;}
  private get concert(){return this.command!=='strings-free';}
  view(){
    const talk=dialogue();
    talk.context='木鸟走弦';
    talk.lines=['让木鸟踩亮五根弦，先踩哪根由你来定。'];
    talk.composer='<section class="window-music string-walk"><div class="string-board"><canvas width="160" height="64" aria-hidden="true"></canvas><div>'+
      noteNames.map((name,i)=>'<button type="button" data-act="beats:'+i+'" aria-keyshortcuts="'+(i+1)+'">'+(i+1)+' '+name+'</button>').join('')+
      '</div></div><div><b></b><p role="status"></p><small>点琴弦或按 1 至 5</small></div></section>';
    talk.replies=[...(this.concert?[btn('beats:finish','接着演',true),btn('beats:auto','让木鸟自己走')]:[]),
      btn('beats:play','听一遍'),btn('beats:reset','再走一次'),btn('beats:back','回到现场')];
    return talk;
  }
  mount(body:HTMLElement){
    this.body=body;
    this.render();
    if(this.clock===undefined&&!this.reduced.matches)this.clock=window.setInterval(()=>{
      if(!document.hidden&&performance.now()-this.stamp<710)this.draw();
    },40);
  }
  stop(){
    clearInterval(this.clock);this.clock=undefined;
    this.cancel();this.body=undefined;
  }
  private cancel(){clearTimeout(this.playback);this.playback=undefined;}
  private draw(){
    const c=this.body?.querySelector<HTMLCanvasElement>('.string-walk canvas');
    if(!c)return;
    const t=this.reduced.matches?1000:performance.now()-this.stamp;
    const art=stringBridge(this.notes,this.key,this.from,Math.min(t/210,1),Math.min(12,Math.floor(t/44)),this.plate);
    c.getContext('2d')!.drawImage(art,0,0);
    warmPanel(c);
  }
  private render(){
    const section=this.body?.querySelector<HTMLElement>('.string-walk');
    if(!section)return;
    this.draw();
    const playing=this.playback!==undefined;
    section.querySelector('b')!.textContent=this.notes.map(i=>noteNames[i]).join(' ')+' ·'.repeat(5-this.notes.length);
    section.querySelector('p')!.textContent=playing?'听，木鸟走的是你的调子。':this.complete?'五根弦都亮了。':this.notes.length?
      '还有 '+(5-this.notes.length)+' 根弦，可以回头走。':'踩响第一根弦。';
    section.querySelectorAll('button').forEach((b,i)=>{
      b.dataset.on=String(this.notes.includes(i));
      b.setAttribute('aria-label',noteNames[i]+(this.notes.includes(i)?'，已点亮':'，未点亮'));
      b.dataset.active=String(i===this.key);
    });
    const button=(k:string)=>this.body!.querySelector<HTMLButtonElement>('button[data-act="beats:'+k+'"]')!;
    button('play').textContent=playing?'停下来':'听一遍';
    button('play').disabled=button('reset').disabled=!this.notes.length;
    if(this.concert){button('finish').hidden=!this.complete;button('auto').hidden=this.complete;}
  }
  private step(n:number){
    this.from=Math.max(this.key,0);this.key=n;this.stamp=performance.now();
    this.sound(n);
  }
  input(value:string){
    if(!this.body)return;
    if(this.concert && (value==='auto'||value==='finish'&&this.complete))return this.command;
    const playing=this.playback!==undefined;
    this.cancel();
    if(value==='reset'){
      this.notes=[];this.key=-1;this.from=0;
    }else if(value==='play'&&!playing&&this.notes.length){
      const play=(i:number)=>{
        if(!this.body)return;
        if(document.hidden||this.notes.length===i){this.cancel();this.render();return;}
        this.playback=window.setTimeout(()=>play(i+1),i===2?580:355);
        this.step(this.notes[i]);if(i===0||i===3)this.sound(i===0?0:3,43);
        this.render();
      };
      play(0);return;
    }else if(/^[0-4]$/.test(value)){
      this.practice.steps++;
      const i=Number(value);this.step(i);
      if(!this.notes.includes(i))this.notes.push(i);
    }
    this.render();
  }
}
