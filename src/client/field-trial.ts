import {warmPanel} from './ui-ink';
import {PracticeCounter} from './practice';
import {compactTrial,maxTrialMoves,noteNames,previewTrial,trialInputs,trialNames,weights,type TrialKind} from '../contracts/field-trial';
import {patrolBoard,tileMove} from './patrol-art';
import {railDirs,trailSigns} from '../contracts/wayfarer-puzzles';
import {boatDiagram,channelTile,rails} from './wayfarer-art';
import {dialogue} from './dialogue';
import {btn} from './panels';
import './field-trial.css';
import {trialArt} from './trial-art';
import {movementDrawing} from './clockwork-art';
import {bellRack} from './hill-art';
import {Pixels} from './pixels';

function pictureBox(revealed:boolean){
  const p=new Pixels(32,28);
  for(let i=0;i<3;i++){
    p.rect(2+i*2,7-i*2,24,20,'#492334');
    p.rect(3+i*2,8-i*2,22,18,'#f5b64d');
    p.rect(4+i*2,9-i*2,20,16,i===2?'#fff0b6':'#d66b44');
  }
  if(revealed) {
    p.oval(16,12,6,4,'#d84d41');
    p.rect(12,10,2,2,'#432238');
    for(let i=0;i<4;i++)p.rect(21+i,12-i,1,i*2+1,'#ec7344');
    for(const i of [14,18]){p.rect(i,16,1,3,'#432238');p.rect(i-2,18,2,1,'#432238');}
  }else{
    p.oval(18,14,4,3,'#9b3841');
    for(const x of [13,17,21])p.oval(x,9,1,2,'#9b3841');
  }
  return p.canvas;
}
function rhythmBlocks(note?:number){
  const p=new Pixels(32,28);
  p.rect(1,9,30,12,'#60303a');
  for(let i=0;i<5;i++){
    const x=2+i*6,y=5+i-(i===note?3:0);
    p.rect(x,y,5,21-i*2,'#381b2a');
    p.rect(x+1,y+1,3,19-i*2,i===note?'#ffd969':'#d56c44');
    p.rect(x+1,y+3,3,2,'#ffe9ae');
  }
  return p.canvas;
}

export class FieldTrial {
  readonly practice=new PracticeCounter();
  private undo:number[][]=[];
  private count:number;
  private hint=false;
  private beat=-1;
  private timer?:number;
  private crank?:number;
  private auditioner?:number;
  constructor(readonly command:string,readonly kind:TrialKind,readonly seed:number,
    private refresh:()=>void,private sound:(pitch:number)=>void,private moves:number[]=[],
    private checkpoint?:(moves:number[])=>void,readonly optional=false,readonly bells=false,readonly ocean?:'winch'|'mime'|'clap') {
    this.count=moves.length;
    this.undo=moves.map((_,i)=>moves.slice(0,i));
  }
  get turns(){return this.count;}
  stop() {
    window.clearTimeout(this.timer);
    window.clearInterval(this.crank);
    this.beat=-1;
    this.auditioner=undefined;
  }
  private play() {
    this.stop();
    const p=previewTrial(this.kind,this.seed,[]);
    if(p.kind!=='echo') return;
    const next=()=>{
      this.beat++;
      if(this.beat>=p.tune.length) this.stop();
      else {
        this.auditioner=p.tune[this.beat];
        this.sound(this.auditioner);
        this.timer=window.setTimeout(next,640);
      }
      this.refresh();
    };
    next();
  }
  input(value:string) {
    const p=previewTrial(this.kind,this.seed,this.moves);
    if(value==='play') {this.play();return;}
    if(value==='hint') {this.hint=!this.hint;this.practice.assisted=true;}
    else if(value==='undo' && this.undo.length) {
      this.moves=this.undo.pop()!;this.count--;
      this.checkpoint?.(this.moves.slice());
    }
    else if(value==='reset') {
      this.stop();this.moves=[];this.count=0;this.undo=[];this.checkpoint?.([]);
    }
    else if(value==='finish' && p.done) return this.moves.slice();
    else if(/^\d$/.test(value)&&+value<trialInputs[this.kind]&&!p.done&&this.beat===-1) {
      if(p.kind==='tracks' && (p.paired.includes(+value) || p.face.length===1 && p.face[0]===+value))return;
      if(p.kind==='boatman' && (p.mask>>+value&1)!==(p.mask&1))return;
      if(this.undo.length>=maxTrialMoves)this.undo.shift();
      this.practice.steps++;
      this.undo.push(this.moves.slice());this.count++;
      if(p.kind==='echo') {
        if(p.error!==-1) this.moves.splice(p.error);
        this.sound(+value);
      }
      this.moves.push(+value);
      this.moves=compactTrial(this.kind,this.seed,this.moves);
      this.checkpoint?.(this.moves.slice());
      if(p.kind!=='echo') {
        const next=previewTrial(this.kind,this.seed,this.moves);
        if(next.done) this.sound(4);
        else if(next.kind==='clockwork')this.sound(+value);
        else if(next.kind==='patrol' && p.kind==='patrol') {
          if(!p.held && next.held)this.sound(3);
          else if(next.error==='light')this.sound(0);
        }
        else if(next.kind==='tracks' && next.face.length===0) this.sound(2);
      }
    }
    this.refresh();
  }
  view() {
    const p=previewTrial(this.kind,this.seed,this.moves);
    const talk=dialogue();
    const encore=this.command==='practice';
    const skin=this.ocean&&{winch:'校准铃锤',mime:'咸鱼翻画箱',clap:'后排的响板'}[this.ocean];
    talk.context=(skin??(this.bells?'五弦鸣钟':trialNames[this.kind]))+(encore?' · 练习':'');
    let status='',controls='',guide='';
    const key=(i:number,label:string,on:boolean)=>{
      const assist=this.hint&&i===p.hint&&!p.done;
      return '<span class="key'+(on?' on':'')+(assist?' suggested':'')+'">'+
        btn('trial:'+i,(assist&&p.kind!=='patrol'?'✧ ':'')+label,on,p.done||this.beat!==-1)+'</span>';
    };
    if(p.kind==='clockwork') {
      talk.lines=['点皮带切换平行和交叉。交叉会让右边所有轮子反转。让每个轮子的顶端都顺着上方的箭头转。'];
      status=(this.ocean?'校准铃轴　':'试车架　')+p.wheels.filter(w=>w.correct).length+' / 4';
      guide=p.done?(this.ocean?'咔哒，两只铃锤轮流响了。':'咔哒！木鸟扑着翅膀，朝前迈了一步。'):this.hint?'先调第 '+(p.hint+1)+' 根皮带，左边的轮子不会变。':'从左边第一个打叉的轮子开始调。';
      controls=p.wheels.map((w,i)=>key(i,(i+1)+' '+(p.crossed>>i&1?'交叉':'平行')+' '+(w.reverse?'↶':'↷'),w.correct)).join('');
    } else if(p.kind==='balance') {
      talk.lines=['把砝码放到右盘，凑出货袋的重量。再按一下就能取回。'];
      status='货袋 '+p.target+' 斤　·　右盘 '+p.sum+' 斤';
      guide=p.done?'横梁平了，验重印正落在刻线上。':p.sum<p.target?'还差 '+(p.target-p.sum)+' 斤':'重了 '+(p.sum-p.target)+' 斤';
      controls=weights.map((w,i)=>key(i,(p.mask>>i&1?'取回 ':'放上 ')+w+' 斤',!!(p.mask>>i&1))).join('');
    } else if(p.kind==='echo') {
      talk.lines=[this.ocean?'听五下响板，按亮起的顺序敲一遍。每块响板的音高不同。':this.bells?'听示范，照铜钟亮起的顺序敲五声。可以多听几遍，也可以看谱。':'听领奏弹五个音，照琴键亮起的顺序弹一遍。可以反复听，也可以看谱。'];
      const bar=(label:string,notes:number[])=>'<span class="melody">'+label+
        Array.from({length:5},(_,i)=>'<span>'+(noteNames[notes[i]]??'·')+'</span>').join('')+'</span>';
      status=this.beat!==-1?(this.bells?'示范　第 ':'领奏　第 ')+(this.beat+1)+' 声　'+noteNames[p.tune[this.beat]]:
        bar(this.bells?'敲钟':'试弹',this.moves);
      guide=p.done?(this.bells?'五声齐了。最后一缕钟声越过屋脊，慢慢散开。':this.ocean?'合上了！后排的掌声又响了一遍。':'合上了！最后一个音还在轻轻回荡。'):(this.hint?bar('乐谱',p.tune):'')+
        (p.error!==-1?'第 '+(p.error+1)+' 声不同，直接重'+(this.bells?'敲':'弹')+'这一声。':'');
      controls=noteNames.map((label,i)=>key(i,label,this.auditioner===i)).join('');
      talk.replies.push(btn('trial:play',this.beat!==-1?(this.bells?'重听示范':'重新领奏'):'听一遍'));
    } else if(p.kind==='millrace') {
      talk.lines=['点一节木槽，顺时针转四分之一圈。让水从左侧箭头流进来，经过九节木槽，从右侧箭头流出。'];
      status='已通水 '+p.flow.length+' / 9';
      guide=p.done?'磨轮转起来了，整个磨坊都在轻轻摇晃。':'从水停住的地方找。每节水槽只有两个开口。';
      controls=p.pipes.map((mask,i)=>key(i,(i+1)+' 号 '+['上','右','下','左'].filter((_,n)=>mask>>n&1).join('')+
        (p.flow.includes(i)?' 已通水':'')+(i===p.inlet?' 进水':i===p.outlet?' 出水':''),p.flow.includes(i))).join('');
    } else if(p.kind==='boatman') {
      const [a,b,c]=p.chain;
      const bank=(east:number)=>p.cargo.filter((_,i)=>(p.mask>>(i+1)&1)===east).join('、')||'空';
      talk.lines=['船上最多带一位。没人在岸上时，'+a+'会追'+b+'，'+b+'会吃'+c+'。把三位送到东岸，可以空船折返。'];
      status='船在'+(p.mask&1?'东':'西')+'岸';
      guide=p.done?'人和货都安全上岸了。':p.error||'西岸　'+bank(0)+'<br>东岸　'+bank(1);
      controls=['空船',...p.cargo].map((label,i)=>key(i,i?'带'+label:label,false)).join('');
    } else if(p.kind==='patrol') {
      talk.lines=['走一步或等一拍，铜鸮就转头。别落在金格上。拿到钥匙，从右门出去。'];
      status=p.done?'顺利过关':p.held?'钥匙到手':'穿过巡灯';
      guide=p.done?'门外有人在等你。':p.error==='light'?'会被照到，试试别的一步。':
        p.error==='locked'?'门锁着。先取钥匙。':p.error==='wall'?'前面走不通。':
        p.light.includes(p.at)?'这里要亮了，快离开。':'等一拍，灯也会转。';
      controls=['左','上','下','右','等'].map((dir,i)=>key(i,dir,false)).join('');
    } else if(p.kind==='quarry') {
      talk.lines=['用方向键推矿车，撞到石壁才停。收齐三颗发光的照明石，再回到左下角金框的装车台。'];
      status='已收集 '+p.load.toString(2).replace(/0/g,'').length+' / 3';
      guide=p.done?'矿车停稳了。':p.blocked?'前面是石壁，换个方向。':p.load===7?'回到金框里的装车台。':'经过照明石就能把它收上车。';
      controls=railDirs.map((dir,i)=>key(i,'向'+dir,false)).join('');
    } else if(p.kind==='tracks') {
      const signs=this.ocean?['猫爪','胡子','帽子','船锚','咸鱼']:trailSigns;
      talk.lines=[this.ocean?'翻开两张相同的画片。配齐四对，看看最后剩下哪一张。':'翻开两片落叶，配对相同的足迹。四对小动物都找到后，剩下那一枚就是幼鹿的蹄印。'];
      status='已辨认 '+p.paired.length/2+' / 4 对';
      guide=p.done?(this.ocean?'一条鱼！它自己长出了两只脚。':'那片落叶下只有一枚幼鹿的蹄印。'):p.face.length===2?'记住它们的位置，再翻一片。':'每次翻两片，不相同就会盖回去。';
      controls=p.pairs.map((n,i)=>key(i,p.done||p.paired.includes(i)||p.face.includes(i)?signs[n]:(this.ocean?'牌 ':'叶 ')+(i+1),p.paired.includes(i))).join('');
    } else {
      talk.lines=['按一个灯座，它和上下左右的灯会一起明暗互换。点亮九盏灯，让对岸看见信号。'];
      status='已亮 '+p.board.toString(2).replace(/0/g,'').length+' / 9';
      guide=p.done?'九灯齐明。对岸也亮起了一星火光。':'亮灯用「明」标记，熄灭用「暗」标记。';
      controls=Array.from({length:9},(_,i)=>key(i,(i+1)+(p.board>>i&1?' 明':' 暗'),!!(p.board>>i&1))).join('');
    }
    if(p.done) talk.replies.push(btn('trial:finish',encore?'收好这一盘':'确认结果',true));
    else talk.replies.push(btn('trial:hint',this.hint?'收起提示':this.kind==='echo'?'看谱':'提示一步'));
    if(this.undo.length) talk.replies.push(btn('trial:undo','撤一步'));
    if(this.moves.length) talk.replies.push(btn('trial:reset','重来'));
    if(!p.done && this.optional) talk.replies.push(btn('trial:diagram','直接按图装好'));
    talk.replies.push(btn('trial:back','回到现场'));
    if(encore)guide=p.done?'练习完成 · '+this.count+' 步':'练习 · '+guide;
    talk.composer='<div class="field-trial '+this.kind+'"><canvas width="32" height="28" aria-hidden="true"></canvas><div aria-live="polite"><b>'+status+
      '</b><div>'+guide+'</div><small class="trial-keys">'+
      (p.kind==='patrol'?'方向键走 · 5 等待':'按 1–'+trialInputs[this.kind]+' 操作')+
      (encore?'':' · 可稍后继续')+'</small></div><div class="keys">'+controls+'</div></div>';
    return talk;
  }
  paint(root:HTMLElement) {
    window.clearInterval(this.crank);
    const p=previewTrial(this.kind,this.seed,this.moves);
    const canvas=root.querySelector<HTMLCanvasElement>('.field-trial > canvas');
    if(!canvas) return;
    const drawing=this.ocean==='mime'?pictureBox(p.done):this.ocean==='clap'?rhythmBlocks(this.auditioner??this.moves.at(-1)):this.bells?bellRack(this.auditioner??this.moves.at(-1),p.done):p.kind==='clockwork'?movementDrawing(p,0,undefined,!!this.ocean):p.kind==='patrol'?patrolBoard(p):p.kind==='quarry'?rails(p):p.kind==='boatman'?boatDiagram(p):
      trialArt(this.kind,this.seed,this.moves,this.auditioner??this.moves.at(-1),p.done);
    canvas.width=drawing.width;canvas.height=drawing.height;
    canvas.getContext('2d')?.drawImage(drawing,0,0);
    warmPanel(canvas);
    root.querySelectorAll<HTMLButtonElement>('.field-trial .key button').forEach((button,i)=>{
      const key=String(i+1);
      button.setAttribute('aria-keyshortcuts',key);
      button.title=key+' · '+(button.getAttribute('aria-label')??button.textContent);
      if(p.kind==='tracks' && (p.paired.includes(i) || p.face.length===1&&p.face[0]===i))button.disabled=true;
    });
    if(p.kind==='clockwork') {
      const buttons=root.querySelectorAll<HTMLButtonElement>('.field-trial .key button');
      buttons.forEach((button,i)=>{
        const w=p.wheels[i];
        button.setAttribute('aria-label','第'+(i+1)+'根皮带，'+(p.crossed>>i&1?'交叉':'平行')+'，轮顶向'+(w.reverse?'左':'右')+'，目标向'+(w.goal?'左':'右'));
      });
      canvas.onclick=e=>{
        const u=e.offsetX*160/canvas.clientWidth;
        if(u>=16 && u<144) buttons[Math.floor((u-16)/32)]?.click();
      };
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const wheel=new Pixels(160,72),ctx=canvas.getContext('2d')!;
        let frame=0;
        this.crank=window.setInterval(()=>{
          if(!canvas.isConnected) {window.clearInterval(this.crank);return;}
          if(!document.hidden){ctx.drawImage(movementDrawing(p,++frame,wheel,!!this.ocean),0,0);warmPanel(canvas);}
        },80);
      }
    }
    if(p.kind==='patrol') {
      const buttons=root.querySelectorAll<HTMLButtonElement>('.field-trial .key button');
      const names=['向左','向上','向下','向右','等一拍'];
      buttons.forEach((button,i)=>{
        button.setAttribute('aria-label',names[i]+(this.hint&&i===p.hint?'（提示）':''));
        button.setAttribute('aria-keyshortcuts',String(i+1)+([' ArrowLeft',' ArrowUp',' ArrowDown',' ArrowRight',''][i]));
      });
      canvas.onclick=(event)=>buttons[tileMove(canvas,event.clientX,event.clientY,p.at)]?.click();
    }
    if(p.kind==='millrace') root.querySelectorAll<HTMLButtonElement>('.field-trial .key button').forEach((button,i)=>{
      if(button.textContent) button.setAttribute('aria-label',button.textContent);
      const shape=channelTile(p,i);
      shape.setAttribute('aria-hidden','true');
      button.replaceChildren(shape);
      if(shape instanceof HTMLCanvasElement)warmPanel(shape);
    });
    if(p.kind==='boatman'||p.kind==='quarry') {
      root.querySelectorAll<HTMLButtonElement>('.field-trial .key button').forEach((button,i)=>{
        if(p.kind==='boatman' && i && (p.mask>>i&1)!==(p.mask&1)) button.disabled=true;
      });
    }
  }
}
