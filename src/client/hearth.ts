import type {GameAudio} from './audio';
import {hearthPicture} from './hearth-art';
import {escapeHtml} from './text';
import {crestNames,type InnTale} from '../world/hearth';
import './hearth.css';

const button=(code:string,text:string)=>'<button type="button" data-act="inn:'+code+'">'+text+'</button>';

export class Fireside {
  private body?:HTMLElement;
  private frames:HTMLCanvasElement[]=[];
  private time=0;
  private timer?:ReturnType<typeof setInterval>;
  private current=-1;
  get choice(){return this.tales[this.current];}

  constructor(private tales:InnTale[],readonly nights:number,private lamb:boolean,private audio:GameAudio) {}

  mount(body:HTMLElement){
    if(body===this.body && body.querySelector('.fireside'))return;
    this.body=body;
    body.innerHTML='<section class="fireside"><div class="hearth-art" role="img" aria-label="玛菈和旅人围炉喝茶。'+
      (this.lamb?'栗米在窗台下睡着了。':'窗外升起一轮圆月。')+'"></div>'+
      '<div class="hearth-talk" aria-live="polite"></div><div class="hearth-choices"></div><div class="hearth-foot"></div></section>';
    this.audio.listenAgain('hearth');
    this.paint();
    clearInterval(this.timer);
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches) this.timer=setInterval(()=>{
      if(!document.hidden)this.picture(++this.time%12);
    },170);
  }
  private picture(index:number){
    const holder=this.body?.querySelector('.hearth-art');
    if(!holder)return;
    const frame=this.frames[index]??=hearthPicture(this.choice?.crest,index,this.lamb);
    holder.replaceChildren(frame);
  }
  private paint(previous=0){
    if(!this.body)return;
    const tale=this.choice;
    this.frames=[];
    this.picture(this.time%12);
    const copy=this.body.querySelector('.hearth-talk')!;
    const choices=this.body.querySelector('.hearth-choices')!;
    const foot=this.body.querySelector('.hearth-foot')!;
    const line=(who:string,text:string)=>'<p><b>'+who+'</b><span>'+escapeHtml(text)+'</span></p>';
    copy.innerHTML=tale?line(tale.region?'手记':'旅人',tale.story)+line('玛菈',tale.reply):
      line('玛菈','炉子还热着，住一晚吧。房钱嘛，讲件路上的事就成。我替你绣面小旗，明早挂在门边。');
    choices.innerHTML=tale?'':this.tales.map((a,i)=>button('tale-'+i,'<kbd>'+(i+1)+'</kbd>'+escapeHtml(a.label))).join('');
    foot.innerHTML=tale?'<span>明早挂起「'+crestNames[tale.crest]+'」</span>'+
      button('choose','换个故事')+button('rest','留宿 · 恢复体力'):
      '<span>点选故事，或按对应的数字键</span>'+button('back','离开炉边');
    const focus=tale?'choose':'tale-'+previous;
    this.body.querySelector<HTMLButtonElement>('[data-act="inn:'+focus+'"]')?.focus({preventScroll:true});
  }
  input(cmd:string){
    const previous=this.current;
    if(cmd==='choose' && this.choice)this.current=-1;
    else if(/^tale-\d$/.test(cmd) && !this.choice && this.tales[Number(cmd.slice(5))])
      this.current=Number(cmd.slice(5));
    else return;
    this.audio.play('book-open');this.paint(Math.max(0,previous));
  }
  close(){
    clearInterval(this.timer);
    this.frames=[];
    this.audio.listenAgain();
    this.body=undefined;
  }
}
