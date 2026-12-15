import type {Screen,WorldSpec} from '../world/next/contract';

export class WorldSound {
  private context?:AudioContext;
  private sequence:number[]=[];
  constructor(public muted:boolean,private volume:number){}
  arm(){
    if(this.muted || this.volume===0 || !window.AudioContext)return;
    this.context??=new AudioContext();
    if(this.context.state==='suspended')void this.context.resume();
  }
  private stop(){
    for(const id of this.sequence)clearInterval(id);
    this.sequence=[];
  }
  update(w:WorldSpec,screen:Screen){
    this.stop();
    const ctx=this.context;
    if(!ctx || this.muted)return;
    const tone=(f:number,t:number,len:number,shape:OscillatorType,vol:number)=>{
      const osc=ctx.createOscillator(),gain=ctx.createGain();
      osc.frequency.value=f;osc.type=shape;osc.connect(gain);gain.connect(ctx.destination);
      const at=ctx.currentTime+t;
      gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(this.volume*vol/100,at+.025);
      gain.gain.exponentialRampToValueAtTime(.0001,at+len);osc.start(at);osc.stop(at+len+.01);
    };
    const cues={quiet:[330],low:[220,247],high:[330,495,660],chime:[523,659,784],danger:[175,155,142],rhythm:[294,370,440,587]};
    cues[screen.cue].forEach((note,i)=>tone(note,i*.115,.65,'sine',.09));
    const pattern={surf:[196,247,294,392],pulse:[146,174,220,261],reeds:[220,330,392,440],bells:[261,330,392,523]}[w.sound];
    let k=0;
    this.sequence.push(window.setInterval(()=>{
      if(document.hidden || this.muted)return;
      tone(pattern[(k++)%4]/2,0,.72,w.sound==='pulse'?'triangle':'sine',.055);
      if(screen.traffic==='moving')tone(120,.12,.12,'triangle',.07);
      if(screen.on.length)tone(pattern[(k+1)%4],.15,.58,'sine',.029);
    },screen.traffic==='moving'?350:780));
  }
  close(){this.stop();void this.context?.close();this.context=undefined;}
}

export const worldStyle=`
[data-act="world-trip"]{position:absolute;bottom:6px;right:6px;z-index:3}
#expedition{--accent:var(--rouge,#983541);--leaf:var(--paper,#f7efdb);--night:var(--ink,#432438);
  --edge-color:var(--brass,#d7b778);--em:var(--reading-button,16px);
  --panel-h:clamp(158px,23dvh,210px);
  padding:0;color:var(--night);background:var(--leaf);border:1px solid #d5ac73;box-sizing:border-box;
  border-radius:10px;width:min(1160px,96vw,calc((97dvh - var(--panel-h) - 66px)*1.7778));max-width:97vw;
  max-height:98dvh;overflow:auto;isolation:isolate;box-shadow:0 24px 110px #0a102a99;font-family:var(--body-font,"Microsoft YaHei UI",system-ui,sans-serif);
  font-size:var(--em);line-height:1.45;scrollbar-color:#ac714b #ead5b2}
#expedition::backdrop{background:radial-gradient(90% 95% at 50% 55%,#564052e8,#191626fa)}
#expedition *{box-sizing:border-box;touch-action:manipulation}
#expedition :where(button,input,select){cursor:pointer;font:inherit;line-height:1.25;min-height:36px;display:inline-flex;align-items:center;
 justify-content:center;padding:.38em .74em;border:1px solid #c9a475;border-radius:6px;color:var(--night);background:#fff6de;white-space:normal}
#expedition :where(button,select):hover{border-color:var(--accent);background:#f3dfb1}
#expedition button:focus-visible,#expedition canvas:focus-visible{outline:3px solid #db8a36;outline-offset:-3px}
#expedition [data-primary]{border:1px solid #742331;background:var(--accent);color:#fff7e1;font-weight:650;box-shadow:inset 0 -3px #49263442}
#expedition [data-primary]:hover{filter:brightness(1.15)}
#expedition [hidden]{display:none!important}
#expedition .wj-paper{display:grid;grid-template-rows:auto auto auto}
#expedition .wj-header{display:flex;align-items:center;gap:.5em;padding:.45em .67em;background:var(--night);color:#ffefcc;flex-wrap:wrap}
#expedition .wj-title{display:flex;align-items:center;gap:.45em;margin-right:auto;min-width:0}
#expedition .wj-title b{font-size:1.03em;font-weight:700;letter-spacing:.09em}
#expedition .wj-title i{font-style:normal;color:#f6b964;font-size:.88em;font-variant-numeric:tabular-nums}
#expedition .wj-header button{background:transparent;border-color:#b68769;color:#fff4cc;font-size:.84em;min-height:30px}
#expedition .wj-header button:hover{background:#654055}
#expedition .wj-map{position:relative;background:#20152b;line-height:0;overflow:hidden}
#expedition .wj-map canvas{width:100%;height:auto;display:block;image-rendering:pixelated;cursor:crosshair;aspect-ratio:16/9}
#expedition .wj-tip{position:absolute;left:10px;top:10px;padding:6px 11px;border:1px solid #f6d7a4a8;line-height:1.4;
 background:#20182eea;color:#fff0d1;border-radius:4px;pointer-events:none;font-size:.86em;max-width:88%}
#expedition .wj-tip:before{content:"◆";margin-right:.5em;color:#ffbe5a}
#expedition .wj-panel{display:grid;grid-template-rows:auto minmax(3em,auto) 1fr;min-height:var(--panel-h);padding:.65em 1em .86em;gap:.32em;
 border-top:3px double var(--edge-color);background:linear-gradient(93deg,#f5e4c9,transparent 34%),var(--leaf)}
#expedition .wj-name{display:flex;gap:.5em;align-items:center;color:var(--accent);font-weight:bold}
#expedition .wj-name span{flex:1;min-width:0}
#expedition .wj-name em{font-size:.76em;color:#855b51;font-style:normal;font-weight:400}
#expedition .wj-line{margin:0;font-size:var(--reading-size,1.1em);line-height:1.48;overflow-wrap:anywhere}
#expedition .wj-actions{display:flex;flex-wrap:wrap;align-items:flex-end;gap:.5em}
#expedition .wj-actions button:last-child{margin-left:auto}
#expedition .wj-book{padding:1em 1.2em 1.3em;display:grid;gap:.65em;border-top:3px double var(--edge-color)}
#expedition .wj-book p{font-size:.9em;line-height:1.6;margin:0}
#expedition .wj-book h3{font-size:1.08em;color:var(--accent);margin:.1em 0}
#expedition .wj-book nav{display:flex;flex-wrap:wrap;gap:.48em}
#expedition .wj-book fieldset{border:1px solid #c4a274;border-radius:5px;display:flex;flex-wrap:wrap;gap:.5em;margin:0;padding:.6em;min-width:0}
#expedition .wj-book legend{font-weight:bold;color:var(--accent);font-size:.9em;padding-inline:.4em}
#expedition .wj-book details{border-top:1px solid #c39c76;padding-top:.35em}
#expedition .wj-book summary{cursor:pointer;font-size:.94em}
#expedition .wj-book input{flex:1;min-width:min(220px,100%);max-width:100%;text-align:left}
#expedition .wj-book small{display:block;color:#74473a}
#expedition .wj-book .wj-logs{max-height:9.5em;overflow:auto}
#expedition .wj-book .wj-logs p{padding:.26em .35em;border-bottom:1px dotted #cea468}
#expedition .wj-error{background:#8c2f3a;color:#fff5d8;margin:0;padding:.5em .85em}
#expedition[data-book="true"] .wj-map{display:none}
#expedition[data-hide="true"] :is(.wj-header,.wj-panel,.wj-tip){display:none}
#expedition[data-hide="true"]{width:min(1200px,96vw);border:0;border-radius:0}
@media(max-width:860px),(max-height:580px){
 #expedition{width:96vw;font-size:clamp(15px,var(--em),20px)}
 #expedition .wj-header{gap:.28em;padding:.4em .5em}
 #expedition .wj-title{font-size:.93em}
 #expedition .wj-name em{display:none}
 #expedition .wj-line{font-size:min(19px,var(--reading-size,18px))}
 #expedition .wj-panel{padding:.6em .65em;min-height:172px}
 #expedition .wj-actions{gap:.4em}
 #expedition button{min-height:40px}
 #expedition .wj-book{padding:.65em}
 #expedition .wj-tip{font-size:13px;top:4px;left:4px;padding:.3em .5em}
}
@media(max-height:520px) and (orientation:landscape){
 #expedition .wj-paper{grid-template-columns:minmax(0,1.3fr) minmax(250px,1fr);grid-template-rows:auto 1fr}
 #expedition .wj-header,#expedition .wj-book{grid-column:1/-1}
 #expedition .wj-map{align-self:center}
 #expedition[data-hide="true"] .wj-paper{display:block}
}
`;
