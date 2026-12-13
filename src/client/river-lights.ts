import {warmPanel} from './ui-ink';
import type {GameAudio} from './audio';
import {lightNames,lightOrder,type LightStory,type LightTone} from '../world/river-lights';
import {beltLight,lightNight} from './river-light-art';
import {escapeHtml} from './text';
import './river-lights.css';

const button=(id:string,label:string,disabled=false)=>'<button type="button" data-act="lights:'+id+'"'+
  (disabled?' disabled':'')+'>'+label+'</button>';
const wish=[
  '橘子灯照着来路。往后你要是又饿着肚子回来，我从窗户这儿就能认出你。',
  '青莲灯照着水底。过桥时记得低头看看，鱼说不定还记得你呢。',
  '海棠灯照着远处。河水会把另两盏送过拐弯。那边的人看见了，也许会沿着光找来。'
];

// Native pixel art is scaled once. All text stays at the export resolution.
function postcard(rows:LightStory[],keep:LightTone,seed:number) {
  const c=document.createElement('canvas');c.width=1440;c.height=900;
  const ctx=c.getContext('2d')!;
  ctx.imageSmoothingEnabled=false;
  ctx.fillStyle='#1e2239';ctx.fillRect(0,0,c.width,c.height);
  ctx.drawImage(lightNight(seed,[0,1,2],2,keep),0,0,1440,540);
  const line=(title:string,x:number,y:number,size:number,max:number,gold=false,weight=400)=>{
    ctx.fillStyle=gold?'#ffda76':'#fff5da';
    ctx.font=weight+' '+size+'px '+getComputedStyle(document.body).fontFamily;
    const chars=Array.from(title);
    while(chars.length&&ctx.measureText(chars.join('')).width>max)chars.pop();
    if(chars.length!==Array.from(title).length)chars.splice(-1,1,'…');
    ctx.fillText(chars.join(''),x,y);
  };
  ctx.fillStyle='#c78054';ctx.fillRect(0,538,1440,4);
  line('河岸行记　·　三盏归灯',62,607,37,840,true,700);
  line('无名旅人拒绝终章',1118,604,29,290);
  for(const [i,row] of rows.entries()){
    const x=66+i*455;
    ctx.drawImage(beltLight(i as LightTone),x,635,32,40);
    line('第 '+row.rank+' 站　'+row.name,x+46,668,27,368,i===keep,700);
  }
  const words=rows[keep].line;
  line('「'+rows[keep].name+'」',62,733,26,890,true);
  line('留下了'+lightNames[keep],1120,733,26,278,true);
  const chars=Array.from(words);
  const size=chars.length>84?26:30;
  const wide=chars.length>84;
  ctx.font='400 '+size+'px '+getComputedStyle(document.body).fontFamily;
  const take=()=>{
    let n=1;
    while(n<chars.length && ctx.measureText(chars.slice(0,n+1).join('')).width<1300)n++;
    if(n<chars.length){
      const stop=/[。，；、！？」』）…,.?!”’》：]/;
      let last=n;
      while(last>n*.59&&(!stop.test(chars[last-1])||stop.test(chars[last])))last--;
      if(last>n*.59)n=last;
      while(n>1&&(stop.test(chars[n])||/[（「『“‘《]/.test(chars[n-1])))n--;
    }
    return chars.splice(0,n).join('');
  };
  for(let i=0;i<(wide?3:2)&&chars.length;i++){
    const last=i===(wide?2:1);
    line(last?chars.join(''):take(),64,wide?777+i*37:788+i*48,size,1310);
  }
  ctx.lineWidth=4;ctx.strokeStyle='#c78054';ctx.strokeRect(14,14,1412,872);
  ctx.lineWidth=2;ctx.strokeStyle='#ffedbf';ctx.strokeRect(23,23,1394,854);
  return c;
}

export class RiverLights {
  private body?:HTMLElement;
  private clock?:number;
  private frame=0;
  private drift=0;
  private cache:HTMLCanvasElement[]=[];
  private start:number;
  private matched:number[]=[];
  private mistake=false;
  private kept?:LightTone;
  private busy=false;
  private saved='';
  constructor(private stories:LightStory[],private audio:GameAudio,private commit:(sources:string[],moves:number[],keep:number)=>Promise<{ok:boolean;text:string}>){
    this.start=stories.length-3;
  }
  private get rows(){return this.stories.slice(this.start,this.start+3);}
  private get seed(){return this.rows.reduce((seed,r)=>Math.imul(seed,31)+r.seed,56);}
  mount(body:HTMLElement) {
    if(this.body===body&&body.querySelector('.river-lights'))return;
    this.body=body;
    body.innerHTML='<section class="river-lights"><div class="river-picture" role="img" aria-label="木桥下的三盏纸灯，玛菈和旅人在桥边等着。"></div>'+
      '<div class="river-lines" aria-live="polite"></div><div class="river-actions"></div><div class="river-foot"></div></section>';
    this.audio.listenAgain('lights');
    this.draw();
    clearInterval(this.clock);
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)this.clock=window.setInterval(()=>{
      if(document.hidden)return;
      if(this.kept!==undefined&&this.drift<18)this.drift++;
      this.picture(++this.frame%24);
    },155);
  }
  private picture(i:number){
    const holder=this.body?.querySelector('.river-picture');
    if(!holder)return;
    const end=this.kept!==undefined;
    const phase=end&&this.clock===undefined?18:this.drift;
    // Frames in transit are used only once.
    const paint=()=>warmPanel(lightNight(this.seed,this.matched,i,this.kept,phase));
    holder.replaceChildren(end&&phase<18?paint():(this.cache[i]??=paint()));
  }
  private draw(){
    if(!this.body)return;
    this.cache=[];
    this.picture(this.frame%24);
    const lines=this.body.querySelector('.river-lines')!,actions=this.body.querySelector('.river-actions')!,foot=this.body.querySelector('.river-foot')!;
    const rows=this.rows,count=this.matched.length,answer=lightOrder(rows)[count],row=rows[answer];
    const ready=this.kept!==undefined,final=count===3;
    const clue=!final && (this.mistake || rows.filter(r=>r.line===row.line).length>1);
    const speech=ready?wish[this.kept!]:final?'好啦，三盏都亮了。选一盏带走，让另外两盏顺水去旅行吧。':
      clue?'我想起来了。你把这段记在了第 '+row.rank+' 站那一页。再试试？':
      count===0?'风把灯笺吹乱了。你还记得这是哪一趟旅程的收尾吗？':count===1?'第一盏亮了。这一张呢？':'还剩最后一张。';
    lines.innerHTML='<p><b>玛菈</b>　'+escapeHtml(speech)+'</p>'+
      (final?'':'<blockquote tabindex="0">'+escapeHtml(row.line)+'</blockquote>');
    actions.innerHTML=ready?'':rows.map((r,i)=>{
      const done=this.matched.includes(i)&&!final;
      return button('pick-'+i,'<span>'+(done?'已点亮':'<kbd>'+(i+1)+'</kbd>　'+(final?lightNames[i]:'第 '+r.rank+' 站'))+
        '</span><strong>'+escapeHtml(r.name)+'</strong>',done);
    }).join('');
    const more=this.stories.length>3&&!count?button('earlier','换三张灯笺'):'';
    const result=ready?'留下了'+lightNames[this.kept!]+'，可以在背包里收起。':final?'这盏灯会挂在你的背包上。':'用数字 1–3 或点选地名。';
    foot.innerHTML='<span>'+escapeHtml(this.saved||result)+'</span>'+more+(ready?button('print','保存纪念画'):'')+
      (count?button('again',ready?'再放一次':'重新对一遍'):'')+button('back',ready?'回到旅店':'先回去');
    this.body.querySelector<HTMLButtonElement>(ready?'[data-act="lights:print"]':'.river-actions button:not([disabled])')?.focus({preventScroll:true});
  }
  async input(cmd:string){
    if(!this.body||this.busy)return;
    this.saved='';
    if(cmd==='print'&&this.kept!==undefined) {
      const a=document.createElement('a');
      a.download='河岸行记-三盏归灯-'+(this.start+1)+'-'+(this.start+3)+'.png';
      a.href=postcard(this.rows,this.kept,this.seed).toDataURL('image/png');
      a.click();return;
    }
    if((cmd==='earlier'&&!this.matched.length)||cmd==='again'){
      if(cmd==='earlier')this.start=this.start?Math.max(0,this.start-3):this.stories.length-3;
      this.kept=undefined;this.drift=0;this.mistake=false;this.matched=[];
    }else if(/^pick-[0-2]$/.test(cmd)&&this.kept===undefined){
      const k=Number(cmd.at(-1)) as LightTone;
      if(this.matched.length===3){
        this.busy=true;
        try {
          const result=await this.commit(this.rows.map(r=>r.event),this.matched.slice(),k);
          if(!this.body)return;
          if(result.ok){this.kept=k;this.audio.play('bell');}
          else this.saved=result.text;
        } finally { this.busy=false; }
      }else{
        if(this.matched.includes(k))return;
        this.mistake=lightOrder(this.rows)[this.matched.length]!==k;
        if(!this.mistake){
          this.audio.note([0,2,4][this.matched.length],62);
          this.matched.push(k);
        } else this.audio.play('book-open');
      }
    }else return;
    this.draw();
  }
  close(){
    clearInterval(this.clock);this.cache=[];this.body=undefined;this.audio.listenAgain();
  }
}
