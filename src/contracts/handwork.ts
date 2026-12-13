import {shorePart,type ShorePart} from './shore-work';
import type {Episode,Moment} from './episode';
import {clueFor} from './landscape';
import {routineFor,type Routine} from './routine';

export type Blast='short'|'long';
export type Horn={
  side:'east'|'west'; voices:Blast[]; soft?:number; distant?:boolean;
};
export type Gesture=
  |{kind:'rub';material:'bronze'|'rock'|'kelp';tide?:boolean;inscription?:string}
  |{kind:'routine';task:Routine}
  |{kind:'shore';task:ShorePart}
  |{kind:'join';slot:number;boot:boolean}
  |{kind:'frame';fish:boolean}
  |{kind:'launch';fish:boolean}
  |{kind:'pane'}
  |{kind:'valve';cloth:boolean}
  |{kind:'listen';tracks:Horn[];action:'chart'|'turn'|'count';beats:number};

function phrases(text:string) {
  const lines:Blast[][]=[];
  for(const m of text.matchAll(/[呜嘟鸣笃哔][—ー─]*(?:[、，,。… ]*[呜嘟鸣笃哔][—ー─]*){1,4}/gu)){
    const notes:Blast[]=Array.from(m[0].matchAll(/[呜嘟鸣笃哔]([—ー─]*)/gu),s=>s[1]?'long':'short');
    if(notes.includes('long')&&notes.includes('short'))lines.push(notes);
  }
  if(!lines.length){
    for(const m of text.matchAll(/([一两二三])短(?:声)?[，、 ]?一长/g)){
      lines.push([...Array<Blast>('一两三'.indexOf(m[1].replace('二','两'))+1).fill('short'),'long']);
    }
  }
  return lines;
}

const digit=(s:string)=>Number(s)||'〇一二三四五六七八九'.indexOf(s.replace('两','二'));
function markedSlot(text:string) {
  const numbers=[...text.matchAll(/第([一二三四五六七八九十\d]+)(?:只|张|幅|枚|个|处|块)/gu)].map(m=>digit(m[1]));
  if(numbers.some(n=>n<1||n>7)||new Set(numbers).size!==1)return;
  return numbers[0]-1;
}

// Offer a close-up of a local action the player has already chosen. Never
// infer the outcome of a fork or substitute an input for a verified trial.
export function handwork(e:Episode|undefined,n:Moment|undefined,index:number):Gesture|undefined {
  if(!e?.site || e.choiceContract!=='choice-actions/v1' || n?.on!=='choice' || n.trial)return;
  const target=e.site.people.find(o=>o.id===n.at && !o.fixture);
  const c=n.choices[index];
  if(!target||!c)return;
  const task=shorePart(target.name,c);
  if(task)return {kind:'shore',task};
  if(target.role!=='sign'||!c.action||!['observe','decision'].includes(c.action.kind)||c.pay||c.gain||c.open||c.land||c.via||c.visitor)return;
  const at=clueFor(target.name),act=c.label,cue=n.text+' '+act,scene=target.name+' '+cue;
  const action=at==='valve'?act.replace(/^保持(?:蓝盆|黑布|盆子|黑绒布)不动[，、]/u,''):act;
  if(/拒绝|放弃|别|没|不|罢手|阻止|等到|等着|请|劝|帮我|教我|告诉|询问|说起|回忆|答应|假装|让他|让她|看着|留给|退出|取消|丢弃|交给|撤回|等人|只看|搁下/.test(action))return;
  // Both the chosen action and its own evidence must support the demonstration.
  // Never infer the culprit, or look ahead to a later choice to set the result.
  if(!c.witness && /擦净|擦拭|擦亮|擦去|擦掉|拭去|抹去|抹掉|抹净|拨开|扫开|拂开|拂去|刷去|清理/.test(act) &&
    /刻字|铭文|题字|字迹|印记|刻痕|刻线|落款|字样|认出|读出|读到|刻着|露出|显出/.test(cue+c.outcome) &&
    !/仍被|没能|没擦|没看|无法|字迹消失|擦掉了字|仍看不|依然看不|还是看不|毫无|白费|摧毁|磨掉字|字被抹/.test(c.outcome)){
    const evidence=scene+' '+c.outcome;
    if(/铜/.test(evidence)&&/烟灰|煤灰|积灰|黑灰|灰尘|灰垢|污泥|污垢|尘土|浮灰|尘埃/.test(evidence)){
      // A quoted inscription from the selected, free observation. Never
      // evaluate markup, borrow a branch or treat incidental dialogue as a label.
      const inscription=c.action.kind==='observe'?c.outcome.match(/(?:逐字读出|上面刻着|铭文是|刻着的字是|落款是)[：: ]?[“「]([\p{Script=Han}·〇]{2,10})[”」]/u)?.[1]:undefined;
      return {kind:'rub',material:'bronze',...(inscription?{inscription}:{})};
    }
    if(/石碑|石板|石壁|碑石|岩壁|石像|界石|碑文/.test(evidence)){
      const visible=[scene,...(n.reading?.paragraphs??[])].join(' ');
      const tide=/蟹|巨螯/.test(visible)&&/沉铃|铜铃/.test(visible)&&/浮桥/.test(visible);
      if(/海草|水草|海藻|苔藓|青苔/.test(evidence))return {kind:'rub',material:'kelp',...(tide?{tide:true}:{})};
      if(/飞沙|灰尘|尘土|沙粒|浮灰|细沙|积沙|沙子|灰沙|泥沙|碎沙/.test(evidence))return {kind:'rub',material:'rock'};
    }
  }
  if(c.action.kind==='decision' && !c.witness){
    const supplies=at==='apples'&&clueFor(target.name.split('和').at(-1)??'')==='scallions'&&act.includes('葱')?'scallions':at;
    const task=routineFor(supplies,act,n.text,c.outcome,e.site.people.map(o=>o.name+' '+o.text).join(' '));
    if(task)return {kind:'routine',task};
  }
  if((at==='casement'||at==='window') && /玻璃|窗/.test(cue) && /指尖|手|摸|触|贴/.test(act) &&
    /两面|内外|里外|外.{0,10}(?:里|内|伸进)/.test(cue) && /霜|结冰|冰花/.test(cue) &&
    /外.{0,10}(?:暖|热|烫)/.test(c.outcome) && /(?:里|内).{0,16}(?:冷|霜|冰)/.test(c.outcome))return {kind:'pane'};
  if(at==='valve' && c.action.kind==='decision' && /(?:闭|关).{0,9}开.{0,9}(?:闭|关|拉到底)/.test(act) &&
    /(?:雪片|雪花|簇雪).{0,7}(?:管|落|飘)|管.{0,12}(?:雪片|雪花)/.test(c.outcome) &&
    /不再添雪|闭好|雪停|停雪|止住.{0,3}雪|雪.{0,4}停了/.test(c.outcome) &&
    !/仍在落|关不住|没停|无法关闭|越下越大|继续飘/.test(c.outcome) &&
    /黑布|黑绒|蓝盆/.test(cue))return {kind:'valve',cloth:/黑布|黑绒/.test(cue)};
  if((at==='clips'||at==='note'||at==='ledger') && /半幅|半张|半边|半枚|两半|残画|拼图/.test(cue) &&
       /对上|对一对|比对|对齐|拼回|拼上|拼在|拼合|接起来|合在|拼出/.test(act)){
    const slot=markedSlot(n.text);
    if(slot===undefined || markedSlot(cue+' '+c.outcome)!==slot)return;
    return {kind:'join',slot,boot:/靴|鞋/.test(act)&&/钉/.test(n.text)};
  }
  if(c.action.kind==='decision' && /船|舟/.test(cue)){
    if((at==='kiteBench'||at==='bench'||at==='worktable')&& /帆|纸鸢|风筝/.test(scene) &&
      /扎|糊|搭好|架起|装帆|绑好/.test(act))return {kind:'frame',fish:/画.{0,4}鱼|添.{0,4}鱼/.test(act)};
    if((at==='kiteRail'||/纸鸢|风筝/.test(scene)) && /放线|放飞|松开筝线|送上天/.test(act) &&
       /风|飞/.test(cue))return {kind:'launch',fish:/鱼/.test(cue+c.outcome)};
  }
  if(!/声|听|号筒|贴住|数拍|摆锤/.test(act) || !/铜号|锡号|雾号|船号|号谱|听号|号角|航道/.test(scene))return;
  const start=phrases(n.text),result=phrases(c.outcome);
  const quiet=(line:string)=>/第二声.{0,7}(?:轻|弱)|回音|回声/.test(line)?1:undefined;
  if(at==='ledger' && /两边|两岸|东西|两路/.test(act)&&start.length===2){
    // Keep each remark with its own signal even if the east side is read first.
    const west=n.text.indexOf('西'),east=n.text.indexOf('东');
    if(west===-1||east===-1)return;
    const signal=(side:Horn['side'],at:number,other:number):Horn|undefined=>{
      const part=n.text.slice(at,at<other?other:undefined),bars=phrases(part);
      if(bars.length!==1)return;
      return {side,voices:bars[0],soft:quiet(part),distant:/盖住|挡住|听不清/.test(part)};
    };
    const w=signal('west',west,east),e=signal('east',east,west);
    if(w&&e)return {kind:'listen',action:'chart',beats:0,tracks:[w,e]};
  }
  if(at!=='hornEast'&&at!=='hornWest')return;
  const side=at==='hornWest'?'west':'east';
  if(/转离|移开|转开|避开|转向/.test(act) && /石壁|墙|山崖|回声/.test(cue) &&
    start.length===1 && result.length===1 && start[0].length===result[0].length+1){
    const original=start[0],clean=result[0];
    // Only drop a repeated note. A different tune is not an echo.
    const echo=original.findIndex((v,i)=>i>0 && v===original[i-1] &&
      clean.every((note,j)=>note===original[j+(j>=i?1:0)]));
    if(echo>0)return {kind:'listen',action:'turn',beats:0,tracks:[{side,voices:original,soft:echo},{side,voices:clean}]};
  }
  if(/两轮|两遍|两次/.test(act) && /摆锤|节拍|数拍|拍子/.test(cue) && result.length){
    const beats=c.outcome.match(/嗒(?:[。 、，,]*嗒){1,5}/u)?.[0].match(/嗒/g)?.length ??
      digit(c.outcome.match(/(?<![零〇一二三四五六七八九十百两\d])([一二三四五两1-5])拍/u)?.[1]??'');
    if(beats>0 && beats<=5 && (result.length===2||result.length===1 && /相同|一样|重复/.test(c.outcome)))
      return {kind:'listen',action:'count',beats,tracks:[{side,voices:result[0]},{side,voices:result[1]??result[0]}]};
  }
}

// Each opening has a legal approach even in a crosswind. Up is positive.
// Choosing a different pull deflects the kite, then returns it to that step.
export function windCourse(seed:number) {
  const id=Math.abs(Math.trunc(seed));
  const paths=[[3,4,2,1,3,2],[1,2,4,3,1,2],[2,4,3,1,2,2],[3,1,2,4,2,3],[1,3,4,2,3,2],[2,1,3,2,4,2]];
  const route=paths[id%paths.length],drift=Math.floor(id/paths.length);
  let height=2;
  return route.map((end,i)=>{
    const start=height,delta=end-start;
    const push=Math.abs(delta)===2?Math.sign(delta):!delta?(drift+i)%3-1:(drift+i)%2?delta:0;
    height=end;
    return {start,push,move:delta-push,end};
  });
}

export type SoundMark={at:number;ms:number;side:Horn['side'];kind:Blast|'tick'|'haze';soft:boolean;row:number};
export function hornSong(g:Extract<Gesture,{kind:'listen'}>,index:number) {
  const notes:SoundMark[]=[];
  let at=0;
  const selected=g.action==='count'?g.tracks:[g.tracks[index]];
  for(const [row,track] of selected.entries()){
    if(!track)break;
    if(row)for(let j=0;j<g.beats;j++){
      notes.push({at,ms:99,kind:'tick',row,side:track.side,soft:false});at+=395;
    }
    for(const [i,voice]of track.voices.entries()){
      const ms=voice==='short'?285:720;
      const last=i===track.voices.length-1;
      const soft=i===track.soft || !!track.distant&&last;
      notes.push({at,ms,kind:voice,row,side:track.side,soft});
      if(track.distant&&last)notes.push({at:at+36,ms:ms+75,kind:'haze',row,side:track.side,soft:false});
      at+=ms+155;
    }
  }
  return notes;
}
