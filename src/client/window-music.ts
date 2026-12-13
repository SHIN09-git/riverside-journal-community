import {warmPanel} from './ui-ink';
import {PracticeCounter} from './practice';
import {followsBeat,intervals,type Rhythm} from '../contracts/window-rhythm';
import {dialogue} from './dialogue';
import {btn} from './panels';
import {windowDrawing} from './window-art';
import {Pixels} from './pixels';
import './window-music.css';

// Ephemeral performance only. No world state is committed until the player
// chooses to continue, including when the action involves a witness.
export class WindowMusic {
  readonly practice=new PracticeCounter();
  private steps:number[]=[];
  private phase:'ready'|'demo'|'miss'|'answer'|'done'='ready';
  private beat=0;
  private flash=0;
  private frame=0;
  private clock?:number;
  private timers:number[]=[];
  private body?:HTMLElement;
  private board=new Pixels(160,64);
  private reduced=matchMedia('(prefers-reduced-motion: reduce)');
  constructor(readonly command:string,readonly rhythm:Rhythm,private sound:(pitch:number,echo:boolean)=>void){}
  private get code(){return this.rhythm.pauseFirst?'笃，笃笃':'笃笃，笃';}
  private get verb(){return this.rhythm.well?'敲井沿':this.rhythm.rail?'敲木轨':'敲窗';}
  private get hint(){return this.rhythm.well?'空格或点井沿敲击':this.rhythm.rail?'空格或点木轨敲击':'空格或点窗敲击';}
  get done(){return this.phase==='done';}
  view(){
    const talk=dialogue();
    talk.context=this.rhythm.well?'深井回声':this.rhythm.rail?'木轨上的暗号':this.rhythm.theatre?'台上的暗号':'窗边的暗号';
    talk.lines=[this.rhythm.pauseFirst?'敲一下，停一停，再连敲两下。快慢由你。':'连敲两下，停一停，再敲最后一下。快慢由你。'];
    talk.composer='<section class="window-music"><canvas width="160" height="64" aria-hidden="true"></canvas>'+
      '<div><b>'+this.code+'</b><p role="status"></p><small>'+this.hint+'</small></div></section>';
    talk.replies=[btn('beats:tap',this.verb,true),btn('beats:listen','听示范'),btn('beats:auto','照着暗号敲'),btn('beats:back','回到现场')];
    return talk;
  }
  mount(body:HTMLElement){
    const canvas=body.querySelector<HTMLCanvasElement>('.window-music canvas');
    if(!canvas)return;
    canvas.dataset.act='beats:tap';
    this.body=body;
    if(this.clock===undefined){
      this.clock=window.setInterval(()=>{
        if(!this.reduced.matches && !document.hidden){this.frame++;this.draw();}
      },100);
      this.play(false);
    }else this.render();
  }
  stop(){
    this.cancel();
    clearInterval(this.clock);this.clock=undefined;this.body=undefined;
  }
  private cancel(){for(const timer of this.timers)clearTimeout(timer);this.timers=[];}
  private draw(){
    const canvas=this.body?.querySelector<HTMLCanvasElement>('.window-music canvas');
    if(!canvas)return;
    const tap=!this.reduced.matches && performance.now()<this.flash;
    canvas.getContext('2d')!.drawImage(windowDrawing(this.rhythm,{
      beat:this.beat,tap,frame:this.reduced.matches?0:this.frame,done:this.done||this.phase==='answer'
    },this.board),0,0);
    warmPanel(canvas);
  }
  private render(){
    const area=this.body?.querySelector('.window-music');
    if(!area)return;
    const status=this.phase==='demo'?'看三盏灯怎么亮。':this.phase==='answer'?'嘘，听那边。':
      this.phase==='miss'?(this.rhythm.pauseFirst?'第一拍再等久一点。':'最后一拍再等久一点。')+this.verb+'重试。':this.done?'三声刚好。灯全亮了。':
      !this.beat?'轮到你了。':(this.beat===1)===this.rhythm.pauseFirst?'等一会儿……':'紧接着敲！';
    const line=area.querySelector('p')!;
    if(line.textContent!==status)line.textContent=status;
    const button=(key:string)=>this.body!.querySelector<HTMLButtonElement>('button[data-act="beats:'+key+'"]')!;
    const action=button('tap');
    action.textContent=this.done?(this.rhythm.theatre?'接着演':'听听回应'):this.verb;
    action.setAttribute('aria-keyshortcuts','Space');
    button('auto').hidden=this.done;
    button('listen').textContent=this.done?'再敲一回':'听示范';
    area.querySelector('small')!.textContent=this.done?'按空格继续':this.hint;
    this.draw();
  }
  private hit(i:number,echo=false){
    this.beat=i+1;this.flash=performance.now()+165;
    this.sound((this.rhythm.pauseFirst?i===0:i===2)?0:1,echo);
    this.render();
  }
  private play(echo:boolean){
    this.cancel();this.steps=[];this.beat=0;this.phase=echo?'answer':'demo';
    this.render();
    const delay=echo?520:150;
    intervals(this.rhythm.pauseFirst).forEach((ms,i)=>{
      this.timers.push(window.setTimeout(()=>this.hit(i,echo),ms+delay));
    });
    this.timers.push(window.setTimeout(()=>{
      this.phase=echo?'done':'ready';this.beat=echo?3:0;this.render();
    },delay+1320));
  }
  input(key:string){
    if(key==='listen'){
      this.play(false);
      this.body?.querySelector<HTMLButtonElement>('button[data-act="beats:tap"]')?.focus({preventScroll:true});
      return;
    }
    if(key==='auto'||key==='tap' && this.done)return this.command;
    if(key!=='tap'||this.phase==='answer')return;
    if(this.phase!=='ready'){
      this.cancel();this.steps=[];this.phase='ready';
    }
    this.practice.steps++;
    this.steps.push(performance.now());this.hit(this.steps.length-1);
    if(this.steps.length!==3)return;
    if(!followsBeat(this.steps,this.rhythm.pauseFirst))this.phase='miss';
    else if(this.rhythm.bird&&!this.rhythm.theatre)this.play(true);
    else this.phase='done';
    this.render();
  }
}
