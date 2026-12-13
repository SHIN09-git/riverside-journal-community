import {ShorePlay} from './shore-play';
import {shoreWorkArt} from './shore-play-art';
import {warmPanel} from './ui-ink';
import {PracticeCounter} from './practice';
import {hornSong,windCourse,type Gesture,type SoundMark} from '../contracts/handwork';
import {matchingArt,craftArt,flyingArt,listeningArt,paneArt,valveArt,workSurface,surface} from './handwork-art';
import {dialogue} from './dialogue';
import {btn} from './panels';
import {RoutinePlay,type Cue} from './routine-play';
import {routineArt} from './routine-art';
import {Rubbing} from './rubbing';
import {rubbingArt} from './rubbing-art';
import './handwork.css';

type Sound={signal(mark:SoundMark):void;silenceSignal():void;note(n:number,root?:number):void;knock(n:number,echo:boolean,material?:'wood'|'rail'|'stone'):void;play(cue:'bell'):void};
const pulls=['压低','稳住','提起'];
const seen=(mask:number,i:number)=>!!(mask>>i&1);
const markName=(mark:SoundMark)=>mark.kind==='tick'?'嗒':mark.kind==='haze'?'远处长号':
  (mark.soft?'轻':'')+(mark.kind==='long'?'长':'短');

// The original command, including choice index and content hash, always
// passes through the normal commit path. Leaving a close-up commits nothing.
export class Handwork {
  readonly practice=new PracticeCounter();
  private page?:HTMLElement;
  private surface=workSurface();
  private reduced=matchMedia('(prefers-reduced-motion: reduce)');
  private animation?:number;
  private frame=0;
  private routine?:RoutinePlay;
  private shore?:ShorePlay;
  private repeatAt=0;
  private playback=-1;
  private rubbing?:Rubbing;
  private unbind?:()=>void;
  private brushCanvas?:HTMLCanvasElement;
  private echoes:number[]=[];
  private beat=400;
  private pull=0;
  private heel=0;
  private changed=0;
  private picked=-1;
  private step=0;
  private wrong=0;
  private seen=0;
  private elapsed=0;
  private marks:SoundMark[]=[];
  private current=-1;
  private end=0;
  private get listening(){return this.marks.length>0;}
  private get complete(){
    const g=this.job;
    if(g.kind==='shore')return !!this.shore?.done;
    if(g.kind==='rub')return !!this.rubbing?.done;
    return g.kind==='join'?this.picked===g.slot:g.kind==='frame'||g.kind==='valve'?this.step===3:g.kind==='launch'?
      this.step===this.course.length:g.kind==='routine'?!!this.routine?.done:this.seen===3;
  }
  private get actions(){
    const g=this.job;
    if(g.kind==='shore')return this.shore!.card.keys;
    if(g.kind==='rub')return ['左边','当中','右边'];
    if(g.kind==='routine')return this.routine!.card.keys;
    if(g.kind==='join')return ['1','2','3','4','5','6','7'];
    if(g.kind==='frame')return ['弯竹篾','糊纸帆',g.fish?'画小鱼':'系风带'];
    if(g.kind==='launch')return pulls;
    if(g.kind==='pane')return ['摸窗外','摸窗内'];
    if(g.kind==='valve')return ['拉到底','推开一指'];
    return g.action==='chart'?['听西边','听东边']:g.action==='turn'?['朝石壁','转向海面']:['听两轮'];
  }
  private readonly course:ReturnType<typeof windCourse>;
  constructor(readonly command:string,readonly job:Gesture,seed:number,private sound:Sound){
    this.seed=seed;
    if(job.kind==='shore')this.shore=new ShorePlay(job.task);
    if(job.kind==='rub')this.rubbing=new Rubbing();
    if(job.kind==='routine')this.routine=new RoutinePlay(job.task,seed);
    this.course=windCourse(seed);
  }
  private readonly seed:number;
  view(){
    const talk=dialogue(),g=this.job;
    talk.context=g.kind==='shore'?this.shore!.card.title:g.kind==='rub'?g.material==='kelp'?'水下的刻痕':g.material==='rock'?'沙下旧字':'铜上的刻痕':g.kind==='routine'?this.routine!.card.title:g.kind==='join'?'拼回半幅画':g.kind==='frame'?'扎纸船':g.kind==='launch'?'借风过峡':
      g.kind==='pane'?'一扇窗的两面':g.kind==='valve'?'阀门下的雪':
      g.action==='count'?'听号数拍':g.action==='turn'?'山壁的回声':'雾中记号';
    talk.lines=[g.kind==='shore'?this.shore!.card.line:g.kind==='rub'?g.material==='kelp'?'从石面上轻轻拨开草叶，看看伸向深处的刻线。':
      g.material==='rock'?'薄薄一层沙里藏着凿痕。拂去浮沙，看看下面的纹路。':'铜上沾了灰。把布折两折，沿着凹下去的地方擦。':
      g.kind==='routine'?this.routine!.card.line:g.kind==='join'?g.boot?'挨个试一试。哪一幅能和靴尖拼出一只鞋？留意两颗鞋钉。':'找出能和手里这张纸拼在一起的半幅图。':
      g.kind==='frame'?'先把两根篾子弯成船肚。纸帆要有骨架才能站得住。':
      g.kind==='launch'?'让纸船穿过金色的圈。风会推船，松紧手里的线就能调高度。':
      g.kind==='pane'?'一只手留在窗外，另一只从窗缝伸进去。试试哪一面结了霜。':
      g.kind==='valve'?'把拉柄拉到底，推开一指，再拉到底。看清每一步，才知道有什么随它改变。':
      g.action==='chart'?(g.tracks.some(t=>t.soft!==undefined)?'两边各听一遍，留心哪一声格外轻。':'两边各听一遍，记下每一声的长短。'):g.action==='turn'?'试试两个朝向。转离石壁，哪一声消失了？':'听完第一轮，数一数中间的摆锤声，再听第二轮。'];
    talk.composer='<section class="window-music handwork '+g.kind+'"><div class="paper-view">'+
      (g.kind==='rub'?'<div class="surface-rub">':'')+
      '<canvas width="'+surface.w+'" height="'+surface.h+'" aria-hidden="true"></canvas>'+
      (g.kind==='rub'?'<strong hidden></strong></div>':'')+
      '<div class="paper-keys">'+this.actions.map((a,i)=>'<button type="button" data-act="beats:pick-'+i+
        '" aria-keyshortcuts="'+(i+1)+'" aria-label="'+(g.kind==='join'?'试第 '+(i+1)+' 幅画':a)+'">'+
        (g.kind==='join'?a:'<span>'+(i+1)+'</span> '+a)+'</button>').join('')+
      '</div></div><div class="paper-message" role="status"><b></b><p></p><small></small></div></section>';
    const finish=g.kind==='shore'?this.shore!.card.finish:g.kind==='rub'?'细看刻痕':g.kind==='routine'?this.routine!.card.finish:g.kind==='listen'?'记下听到的声音':g.kind==='pane'?'顺着霜纹摸上去':g.kind==='valve'?'记下试验结果':
      g.kind==='join'?'翻到背面':g.kind==='frame'?'带上纸船':'看向对岸';
    talk.replies=[btn('beats:finish',finish,true),...(this.shore?.melody?[btn('beats:listen','听听合奏')]:[]),btn('beats:auto',g.kind==='listen'?'直接读记录':'直接完成'),btn('beats:reset','再试一次'),btn('beats:back','回到现场')];
    return talk;
  }
  private markString(){
    if(this.listening){
      const group=this.marks.slice(0,this.current+1);
      return group.map((m,i)=>i>0&&m.row!==group[i-1].row?'　'+markName(m):markName(m)).join(' ');
    }
    const g=this.job;
    if(g.kind!=='listen')return '';
    const bars=g.tracks.map((h,i)=>seen(this.seen,i)?
      h.voices.map((v,j)=>h.distant&&j===h.voices.length-1?'…':(h.soft===j?'轻':'')+(v==='short'?'短':'长')).join(' '):'—');
    return bars.join(g.beats?'　'+g.beats+' 拍　':'　/　');
  }
  private status():string[]{
    const g=this.job;
    if(g.kind==='rub'){
      const b=this.rubbing!,which=['左边','当中','右边'].filter((_,i)=>!b.finished(i));
      return [b.done?'看清了':'露出 '+Math.round(b.progress*100/108)+'%',
        b.done?'凿痕连在一起了。':b.progress?which.join('、')+'还有遮挡。':'按住鼠标左键，在上面来回擦。',
        b.done?'点「细看刻痕」继续':'也可以按 1、2、3 分段清理'];
    }
    if(g.kind==='shore')return this.shore!.tip;
    if(g.kind==='routine')return this.routine!.tip;
    if(g.kind==='pane')return [this.complete?'一暖一凉':this.seen?'再摸另一面':'同一块玻璃',
      this.complete?'外面晒得发热。里面的霜一碰就化，指尖还留着凉意。':
        this.seen===1?'暖烘烘的，指纹在窗外一闪就没了。':this.seen===2?'里面冰得扎手。指尖擦出一条水痕。':'先摸哪一面？',
      '点左右两边，或按 1、2'];
    if(g.kind==='valve'){
      const below=g.cloth?'黑布':'蓝盆';
      return [['开着','拉到底','开一指','重新合上'][this.step],
        (this.wrong?'已经在这道刻线上了。':'')+['看着'+below+'上方的管口。','等了一小会儿。'+below+'上没添新雪。','一串雪片从管口飘下来。','管口静了下来。最后一片也落在'+below+'上了。'][this.step],
        this.complete?'可以记下结果了':'按 1 拉闭，按 2 推开'];
    }
    if(g.kind==='join'){
      return [this.complete?'对上了':this.picked<0?'两半画':'第 '+(this.picked+1)+' 幅',
        this.complete?'纸边的两笔蓝线连在了一起。':this.picked<0?'下方是你手里的半张。':g.boot?'靴底接不上。找找带两颗钉子的那幅。':'纸上的蓝线断了。换一张试试。',
        '点画或按 1 至 7'];
    }
    if(g.kind==='frame'){
      const next=['竹篾弯成弧，搭出船底。','把纸铺在桅杆之间。',g.fish?'蘸一笔蓝，点出鱼眼。':'给桅杆系上风带。','纸船能乘风了。'];
      return [['搭骨架','贴帆','收笔','扎好了'][this.step],(this.wrong?'先做前一步。':'')+next[this.step],'按 1 至 3 选材料'];
    }
    if(g.kind==='launch'){
      const a=this.course[this.step];
      if(!a)return ['越过山脊','纸船借着最后一阵风，稳稳越过了山谷。','六道风都接住了'];
      const n=a.end-a.start;
      const target=n===0?'跟船一样高':(n>0?'高':'低')+Math.abs(n)+' 格';
      const detail=this.wrong?(this.wrong>0?'高了':'低了')+'，试试「'+pulls[a.move+1]+'」。':
        '光圈'+target+'。'+(a.push>0?'风会托高一格。':a.push<0?'风会压低一格。':'这一段无风。');
      return [(a.push>0?'↑ 上升风':a.push<0?'↓ 下沉风':'→ 平风')+' · '+this.step+' / 6',detail,'1 压低　2 稳住　3 提起'];
    }
    const sides=this.actions;
    if(this.listening)return [sides[this.picked]+' · 在听',this.markString()||'听……','短线是短号，长线是长号'];
    return [this.complete?'听清了':!this.seen?g.beats?'摆锤静止':'选择朝向':'还有一处',
      this.seen?this.markString():g.beats?'听号时，摆锤会数出两轮之间的停顿。':'声音的长短和轻重，都会记在下方。',
      this.complete?'还能重听':sides.length===1?'按 1 听号':'按 1 或 2 换方向'];
  }
  mount(root:HTMLElement){
    this.page=root;
    this.paint();
    if(this.animation===undefined)this.animation=window.setInterval(()=>this.update(),50);
    const canvas=this.canvas();
    if(canvas&&this.job.kind==='rub'&&this.brushCanvas!==canvas)this.bindBrush(canvas);
    if(canvas&&this.job.kind==='pane')canvas.onclick=e=>this.input('pick-'+Number(e.offsetX>=canvas.clientWidth/2));
    if(canvas&&this.job.kind==='join')canvas.onclick=e=>{
      const x=e.offsetX/canvas.clientWidth,y=e.offsetY/canvas.clientHeight;
      if(y>.54 || x<.025 || x>.975)return;
      this.input('pick-'+Math.max(0,Math.min(6,Math.floor((x*surface.w-5)/26))));
    };
  }
  private bindBrush(canvas:HTMLCanvasElement){
    this.unbind?.();this.brushCanvas=canvas;
    let pointer:number|undefined;
    const lift=(e?:PointerEvent)=>{
      if(e&&pointer!==e.pointerId)return;
      if(pointer!==undefined && canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);
      pointer=undefined;this.rubbing?.lift();
    };
    const stroke=(e:PointerEvent)=>{
      if(!this.rubbing||this.complete||e.pointerId!==pointer)return;
      const box=canvas.getBoundingClientRect();
      if(box.width<=0||box.height<=0)return;
      const x=(e.clientX-box.left)*surface.w/box.width,y=(e.clientY-box.top)*surface.h/box.height;
      const n=this.rubbing.progress;
      const change=this.rubbing.stroke(x,y);
      if(change){
        this.practice.steps++;
        if(Math.floor(n/36)!==Math.floor(this.rubbing.progress/36))this.sound.note(this.rubbing.progress/36|0);
        this.picked=Math.max(0,Math.min(2,Math.floor((x-36)/40)));
        this.paint();
      }else this.draw();
      if(this.complete)lift(e);
    };
    canvas.onpointerdown=e=>{
      if(this.complete||pointer!==undefined||e.button!==0)return;
      e.preventDefault();
      pointer=e.pointerId;canvas.setPointerCapture(pointer);stroke(e);
    };
    canvas.onpointermove=stroke;
    canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=lift;
    this.unbind=()=>{
      lift();canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=null;
      this.unbind=undefined;this.brushCanvas=undefined;
    };
  }
  private canvas(){return this.page?.querySelector<HTMLCanvasElement>('.handwork canvas');}
  private draw(){
    const b=this.canvas(),g=this.job;
    if(!b||!b.isConnected)return;
    const age=this.reduced.matches?4000:performance.now()-this.changed,clock=this.reduced.matches?0:this.frame;
    const offset=this.wrong?0:Math.pow(Math.max(0,1-age/390),2);
    const drift=this.wrong?-Math.sign(this.wrong)*Math.sin(Math.min(1,age/580)*Math.PI)*5:0;
    const a=g.kind==='shore'?shoreWorkArt(this.shore!,this.surface,clock,this.playback):g.kind==='rub'?rubbingArt(g,this.rubbing!,clock,this.surface):
      g.kind==='routine'?routineArt(this.routine!,{picked:this.picked,age,clock,beat:this.beat,pull:this.pull},this.surface):
      g.kind==='join'?matchingArt(g,this.picked,clock,this.surface):g.kind==='frame'?craftArt(this.step,g.fish,this.surface):
      g.kind==='launch'?flyingArt(this.seed,g.fish,{step:this.step,offset,drift,clock},this.surface):
      g.kind==='pane'?paneArt(this.seen,clock,this.surface):g.kind==='valve'?valveArt(this.step,g.cloth,clock,this.surface):
        listeningArt(g,{index:Math.max(this.picked,0),elapsed:this.elapsed,marks:this.marks,seen:this.seen,clock},this.surface);
    b.getContext('2d')!.drawImage(a,0,0);
    warmPanel(b);
  }
  private paint(){
    const root=this.page,section=root?.querySelector<HTMLElement>('.handwork');
    if(!root||!section)return;
    const [title,hint,keys]=this.status();
    if(this.job.kind==='rub'){
      const mark=section.querySelector<HTMLElement>('.surface-rub strong')!;
      mark.textContent=this.complete?this.job.inscription??'':'';
      mark.hidden=!mark.textContent;
    }
    section.querySelector('b')!.textContent=title;
    section.querySelector('p')!.textContent=hint;
    section.querySelector('small')!.textContent=keys;
    section.querySelectorAll<HTMLButtonElement>('button').forEach((b,i)=>{
      b.dataset.solved=String(this.rubbing?this.rubbing.finished(i):this.routine?.task==='apple'?seen(this.routine.mask,i)&&this.routine.step!==3:this.job.kind==='frame'?i<this.step:(this.job.kind==='listen'||this.job.kind==='pane')&&seen(this.seen,i));
      b.dataset.current=String(i===this.picked);
    });
    const reply=(value:string)=>root.querySelector<HTMLButtonElement>('[data-act="beats:'+value+'"]')!;
    reply('finish').hidden=!this.complete;
    reply('auto').hidden=this.complete;
    if(this.shore?.melody)reply('listen').hidden=!this.complete;
    reply('reset').hidden=this.job.kind==='listen'||this.picked<0;
    this.draw();
  }
  private update(){
    if(!this.page)return;
    if(document.hidden||!document.hasFocus()){
      this.echoes=[];this.repeatAt=0;this.playback=-1;
      if(this.listening){this.hush();this.paint();}
      return;
    }
    const age=performance.now()-this.changed;
    this.frame++;
    if(this.repeatAt&&this.shore&&performance.now()>=this.repeatAt){
      if(++this.playback>=this.shore.notes.length){
        this.repeatAt=0;this.playback=-1;
      }else{
        this.shoreSound(this.shore.notes[this.playback],true);
        this.repeatAt=performance.now()+346;
      }
      this.draw();
    }
    if(this.echoes.length && performance.now()>=this.echoes[0]){
      this.sound.knock(0,true,'stone');
      this.echoes.shift();
    }
    if(this.listening){
      this.elapsed=age;
      let changed=false;
      while(this.current+1<this.marks.length && this.marks[this.current+1].at<=age){
        this.sound.signal(this.marks[++this.current]);changed=true;
      }
      if(age>=this.end){
        this.seen|=this.job.kind==='listen'&&this.job.action==='count'?3:1<<this.picked;
        this.hush();changed=true;
      }
      if(changed){this.paint();return;}
    }
    if(this.reduced.matches||this.job.kind==='frame'||this.rubbing&&!this.complete)return;
    if(this.listening||this.routine&&age<1850||this.job.kind==='valve'||this.job.kind==='launch'&&age<640||this.frame%4===0)this.draw();
  }
  private shoreSound(k:number,back=false){
    const part=this.shore?.part;
    if(!this.shore?.melody){this.sound.knock(k%2,false,part==='ship'?'wood':'rail');return;}
    if(k===2){
      if(part==='shoal'||part==='surf')this.sound.knock(1,true,'wood');
      return;
    }
    if(part==='inner'||part==='outer')this.sound.note(2,part==='inner'?72:60);
    else if(part==='net')this.sound.note(k?1:3,back?65:60);
    else {
      this.sound.knock(k,back,'wood');
      if(back)this.sound.note(k?1:4,part==='shoal'?72:55);
    }
  }
  private hush(){
    this.echoes=[];this.repeatAt=0;this.playback=-1;
    if(this.listening)this.sound.silenceSignal();
    this.marks=[];this.current=-1;
  }
  stop(){
    this.unbind?.();
    this.hush();clearInterval(this.animation);this.animation=undefined;
    const canvas=this.canvas();if(canvas)canvas.onclick=null;
    this.page=undefined;
  }
  private effect(cue:Cue){
    const a=this.routine!;
    switch(cue){
      case 'miss':this.sound.knock(0,false);break;
      case 'tap':this.sound.note(a.step%5,62);break;
      case 'chop':this.sound.knock(a.step%2,false,a.task==='bell'?'rail':'stone');break;
      case 'hollow':this.sound.knock(1,true);break;
      case 'turn':this.sound.note(1,57);break;
      case 'bell':this.sound.play('bell');break;
      case 'skate':this.sound.note((a.step+2)%5,65);break;
      case 'heel':
        this.sound.knock(1,false,'stone');
        if(a.step===2)this.heel=this.changed;
        else{
          this.beat=Math.max(240,Math.min(800,this.changed-this.heel));
          this.echoes=[this.changed+this.beat,this.changed+this.beat*2];
        }
        break;
      case 'bow':this.sound.note(0,77);this.sound.note(2,65);break;
    }
  }
  input(value:string){
    if(!this.page)return;
    if(value==='auto'||value==='finish'&&this.complete)return this.command;
    if(value==='listen'&&this.shore?.melody&&this.shore.done){
      this.playback=-1;this.repeatAt=performance.now();return;
    }
    if(value==='reset'){
      if(this.job.kind==='shore')this.shore=new ShorePlay(this.job.task);
      if(this.job.kind==='rub')this.rubbing=new Rubbing();
      if(this.job.kind==='routine'){this.routine=new RoutinePlay(this.job.task,this.seed);this.pull=this.heel=0;this.beat=400;}
      this.hush();this.picked=-1;this.step=0;this.wrong=0;this.seen=0;this.changed=0;
      this.paint();return;
    }
    if(!/^pick-[0-6]$/.test(value))return;
    const i=Number(value.slice(-1)),g=this.job;
    if(i>=this.actions.length || this.complete && g.kind!=='listen' && g.kind!=='join')return;
    this.practice.steps++;
    this.picked=i;
    this.changed=performance.now();
    if(g.kind==='shore'){
      if(this.shore!.tap(i)){
        this.shoreSound(i);
        if(this.shore!.done && this.shore!.melody)this.repeatAt=performance.now()+475;
      }else this.sound.knock(0,false,'stone');
    }else if(g.kind==='rub'){
      if(this.rubbing!.section(i))this.sound.note(this.complete?4:i);
    }else if(g.kind==='routine'){
      const before=this.routine!.step;
      const cue=this.routine!.tap(i);
      this.pull=this.routine!.step-before;
      if(cue)this.effect(cue);
    }else if(g.kind==='listen'){
      this.hush();this.marks=hornSong(g,i);
      this.end=Math.max(...this.marks.map(m=>m.at+m.ms))+90;this.elapsed=0;this.update();
    }else if(g.kind==='pane'){
      this.seen|=1<<i;
      this.sound.note(i?4:1,i?79:65);
    }else if(g.kind==='valve'){
      this.wrong=Number(i!==this.step%2);
      if(!this.wrong){
        this.step++;
        this.sound.knock(i,false);
        if(this.step===2)this.sound.note(4,79);
      }else this.sound.knock(0,false);
    }else if(g.kind==='join'){
      this.sound.knock(i%2,false);
      if(this.complete)this.sound.note(4);
    }else if(g.kind==='frame'){
      this.wrong=Number(i!==this.step);
      if(!this.wrong){this.sound.note(++this.step);if(this.complete)this.sound.note(0,55);}
      else this.sound.knock(0,false);
    }else{
      this.wrong=i-1-this.course[this.step].move;
      if(this.wrong)this.sound.note(this.wrong>0?2:0,51);
      else{this.step++;this.sound.note((this.step-1)%5,this.complete?79:65);}
    }
    this.paint();
  }
}
