import {type Postcard} from '../contracts/postcard';
import {type Studio,takeImprint} from '../world/postcards';
import {bells,board,crabMove,directions,glide,hint,moulds,pressCake,printCard,puppet,stops,studios} from '../world/postcard-game';
import type {GameAudio} from './audio';
import {dialogue,type Dialogue} from './dialogue';
import {btn} from './panels';
import {imprintArt} from './postcard-art';
import {PracticeCounter} from './practice';
import './postcards.css';

const crabKeys=['金走','金跳','红走','红跳'];
const crabHelp=['金钳向右走','金钳向右跳','红钳向左走','红钳向左跳'];

export function addStudio(talk:Dialogue,site:Studio,readingId?:string){
  if(readingId && (readingId!=='episode:outcome:'+site.trigger || site.previous))return;
  if(site.previous)talk.notes.push(site.previous.again);
  talk.replies.push(btn('card:open',site.previous?'再玩一次，保留原笺':studios[site.stop].action));
}

// The miniature score is its own tune. It never quotes story evidence or
// assumes consent to use anybody else's music.
class LanternSong {
  private player?:number;
  beat=-1;
  constructor(private audio:GameAudio){}
  stop(){
    window.clearTimeout(this.player);
    this.beat=-1;
  }
  play(moves:number[],voices:Studio['voices'],draw:()=>void){
    if(this.beat>=0){this.stop();draw();return;}
    const sound=(n:number)=>{
      if(n>=moves.length || document.hidden){this.stop();draw();return;}
      this.beat=n;
      const key=moves[n],v=voices?.[n%4];
      if(key<5)this.audio.note(key,65);
      if(v!=null){
        if(n%4===0)this.audio.knock(v%2,false,'wood');
        if(n%4===1)this.audio.knock(v%2,true,'rail');
        if(n%4===2)this.audio.note(v,53);
        if(n%4===3)this.audio.knock(v%2,true,'stone');
      }
      draw();
      this.player=window.setTimeout(()=>sound(n+1),n%4===3?360:276);
    };
    sound(0);
  }
}

export class CardAlbum {
  private song:LanternSong;
  private canvas?:HTMLCanvasElement;
  constructor(audio:GameAudio){this.song=new LanternSong(audio);}
  stop(){this.song.stop();this.canvas?.parentElement?.remove();this.canvas=undefined;}
  draw(root:HTMLElement,stamp?:Postcard){
    if(!stamp || !printCard(stamp)){
      root.querySelector('.keepsake')?.remove();
      return;
    }
    if(!this.canvas || !root.contains(this.canvas)){
      this.stop();
      const frame=document.createElement('div');
      frame.className='keepsake';
      this.canvas=document.createElement('canvas');
      this.canvas.width=192;this.canvas.height=80;
      this.canvas.setAttribute('aria-hidden','true');
      frame.append(this.canvas);
      root.querySelector('.talk-reading')!.after(frame);
    }
    const s=board(stamp.stop,stamp.moves);
    if(s?.done)this.canvas.getContext('2d')!.drawImage(imprintArt(stamp.stop,s,stamp.moves,0,this.song.beat),0,0);
    const listen=root.querySelector<HTMLButtonElement>('[data-act="card:again"]');
    const label=this.song.beat<0?'听听纸灯':'停下纸灯';
    if(listen && listen.textContent!==label){
      listen.textContent=label;
      listen.setAttribute('aria-label',label);
    }
  }
  listen(root:HTMLElement,stamp?:Postcard){
    if(stamp?.stop==='stage'&&printCard(stamp))this.song.play(stamp.moves,stamp.voices,()=>this.draw(root,stamp));
  }
}

export class PostcardPlay {
  readonly command='card:open';
  readonly practice=new PracticeCounter();
  readonly moves:number[]=[];
  private page?:HTMLElement;
  private tool=0;
  private cue='';
  private song:LanternSong;
  constructor(readonly site:Studio,private audio:GameAudio){this.song=new LanternSong(audio);}
  private get stage(){return this.site.stop==='stage';}
  private get state(){return board(this.site.stop,this.moves)!;}
  get finished(){return this.state.done;}
  get title(){return studios[this.site.stop].title;}
  view(){
    const t=dialogue(),{stop,previous}=this.site,f=studios[stop];
    t.context='海边小笺';
    t.lines=[f.intro];
    t.composer='<section class="window-music handwork postcard" data-scene="'+stop+'"><div class="paper-view">'+
      '<canvas width="192" height="80" aria-hidden="true"></canvas>'+
      '<div class="paper-keys">'+Array.from({length:this.stage?6:stop==='reef'||stop==='ice'?4:3},(_,i)=>
        '<button type="button" aria-keyshortcuts="'+(i+1)+'" data-act="card:pick-'+i+'"><span>'+(i+1)+'</span> <b></b></button>').join('')+
      '</div></div><div class="paper-message" role="status"><b></b><p></p><small></small></div></section>';
    t.replies=[btn('card:keep',previous?'收起，保留原笺':'夹进手记',true),
      ...(this.stage?[btn('card:listen','试听')]:stop==='sail'?[]:[btn('card:tip','点拨一步')]),
      btn('card:undo','退一步'),btn('card:reset','从头来'),btn('card:back','回到现场')];
    return t;
  }
  mount(root:HTMLElement){this.page=root;this.draw();}
  private parts(){
    const {stop,voices}=this.site,m=this.moves,s=this.state,n=m.length;
    const result=s.done&&printCard(takeImprint(this.site,m));
    if(stop==='oven'){
      const valid=!!pressCake(s.tray,this.tool);
      return {keys:['换模','旋转','落模'],ok:[true,this.tool%5!==0,valid],title:n+' / 5　'+(s.done?'出炉':moulds[this.tool%5]+'模'),
        line:valid?'浅色描边就是落模的位置。':s.done?'五块饼正好拼成一整张海图。':'红叉压住别的饼或探出了盘子。换个方向试试。',
        tail:s.done?'榛婶递来了一张干净的油纸。':'金星标出下一格。可以退回上一步。'};
    }
    if(stop==='reef'){
      const ok=crabKeys.map((_,i)=>!!crabMove(s.crabs,i));
      return {keys:crabKeys,ok,title:n+' 步　'+(s.done?'会合了！':'金向右，红向左'),
        line:s.done?'铃绳又可以晾渔网了。':ok.some(Boolean)?'先给一边腾个地方。跳的时候，要跨过另一家的小蟹。':'两边都卡住了。往回退一步，给另一家先跳。',
        tail:'从左到右　'+s.crabs.map(c=>c===1?'金':c===-1?'红':'空').join(' ')};
    }
    if(stop==='ice'){
      const {p,collected}=s.ice,count=fishCount(collected);
      return {keys:directions,ok:directions.map((_,i)=>!!glide(p,collected,i)),title:count+' / 3　'+n+' 趟',
        line:s.done?'豆皮在旗边仰面滑出一个圈！':count===3?'鱼齐了，送豆皮到右下角的红旗。':p===39?'到旗边了，还有鱼落在冰上呢。':'经过小鱼就能捡到。借雪堆刹车，看看能滑到哪儿。',
        tail:'第 '+(Math.floor(p/8)+1)+' 行，第 '+(p%8+1)+' 列。用方向键也能滑。'};
    }
    if(stop==='sail'){
      const show=puppet(m);
      return {keys:show.buttons,title:result?result.title:'影签　'+n+' / 4',line:show.text,
        tail:s.done?'哗啦，窗外响起一片掌声。':'演到一半，也可以退回去换个主角。'};
    }
    const heard=voices!.flatMap((v,i)=>v===null?[]:[studios[stops[i]].voice]);
    return {keys:bells,title:'散场曲　'+n+' / 12',
      line:n===12&&!s.done?'这一段太安静，至少留一个铃声吧。':n?[0,4,8].filter(i=>i<n).map(i=>m.slice(i,i+4).map(a=>a===5?'○':bells[a]).join(' ')).join('　'):'按琴键点亮纸灯，空拍用圆圈表示。',
      tail:heard.length?'伴奏　'+heard.join('、'):'独奏也好听。空拍会把浪声留出来。'};
  }
  private draw(){
    const el=this.page;
    const root=el?.querySelector<HTMLElement>('.postcard');
    if(!el || !root)return;
    const {keys,title,ok,line,tail}=this.parts(),s=this.state;
    root.querySelector('canvas')!.getContext('2d')!.drawImage(imprintArt(this.site.stop,s,this.moves,this.tool,this.song.beat),0,0);
    root.querySelectorAll<HTMLButtonElement>('.paper-keys button').forEach((b,i)=>{
      b.hidden=!keys[i]&&!s.done;
      b.disabled=s.done||this.moves.length>=(this.stage?12:128)||ok?.[i]===false;
      b.querySelector('b')!.textContent=keys[i]??'·';
    });
    const opts=(k:string)=>el.querySelector<HTMLButtonElement>('[data-act="card:'+k+'"]');
    const play=opts('listen');
    if(play){play.disabled=this.moves.length===0;play.textContent=this.song.beat<0?'试听':'停下';}
    const tip=opts('tip');
    if(tip)tip.disabled=s.done;
    opts('undo')!.disabled=this.moves.length===0;
    opts('reset')!.disabled=this.moves.length===0 && this.tool===0;
    opts('keep')!.disabled=!s.done;
    root.querySelector('.paper-message b')!.textContent=title;
    root.querySelector('.paper-message p')!.textContent=this.cue||line;
    root.querySelector('small')!.textContent=tail;
  }
  private nextMould(){
    if(this.finished)return;
    for(let i=0;i<5;i++){
      this.tool=(this.tool+1)%5;
      if(!this.state.tray.includes(this.tool))break;
    }
  }
  input(value:string):undefined{
    const stop=this.site.stop,state=this.state;
    if(value==='listen' && this.stage && this.moves.length){
      this.song.play(this.moves,this.site.voices,()=>this.draw());return;
    }
    this.song.stop();this.cue='';
    if(value==='undo'||value==='reset'){
      const previous=this.moves.pop();
      if(value==='reset'){this.moves.length=0;this.tool=0;}
      else if(stop==='oven')this.tool=previous??0;
    }else if(value==='tip'&&!state.done&&stop!=='sail'&&!this.stage){
      const next=hint(stop,state);
      this.practice.assisted=true;
      if(next===undefined)this.cue='这一步走不通了。往回退一手，再看看。';
      else if(stop==='oven'){this.tool=next;this.cue='已经摆好模子。看看它为什么能放在这里。';}
      else this.cue='不妨试试“'+(stop==='reef'?crabHelp:directions)[next]+'”。';
    }else if(/^pick-[0-5]$/.test(value)&&!state.done){
      const n=Number(value.slice(-1));
      if(stop==='oven'&&n<2){
        if(n===0)this.nextMould();
        else if(this.tool%5!==0)this.tool=(this.tool+5)%20;
        this.audio.play('wood');
      }else{
        const next=stop==='oven'?this.tool:n;
        if(this.moves.length>=128)this.cue='豆皮想换条路，先退一步或从头来。';
        else if(!board(stop,[...this.moves,next]))this.cue='这个位置走不通，看看别的方向。';
        else {
          this.moves.push(next);this.practice.steps++;
          if(stop==='oven')this.nextMould();
          if(this.stage&&next<5)this.audio.note(next,65);
          else if(!this.stage)this.audio.knock(n%2,false,stop==='ice'?'stone':'wood');
          if(!state.done && this.finished && !this.stage)this.audio.play('confirm');
        }
      }
    }
    this.draw();
  }
  stop(){this.song.stop();this.page=undefined;}
}
function fishCount(bits:number){return (bits&1)+(bits>>1&1)+(bits>>2&1);}
