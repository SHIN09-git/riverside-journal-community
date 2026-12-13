import {shoreParts,type ShorePart} from '../contracts/shore-work';
import type {Readout} from './routine-play';

export class ShorePlay {
  readonly card;
  readonly chart:readonly number[];
  readonly melody:boolean;
  notes:number[]=[];
  message='';
  step=0;
  constructor(readonly part:ShorePart){
    this.card=shoreParts[part];
    this.melody=part!=='ship'&&part!=='gauge';
    this.chart={
      ship:[-1,-1,2,3],gauge:[0,2,1],
      inner:[1,2,1,1,2,1],outer:[0,2,0,0,2,0],
      net:[0,1,0,1,2,0,1,2],shoal:[0,0,2,1,0,2,1,2],
      surf:[-1,-1,-1,2]
    }[part];
  }
  get done(){return this.step===this.chart.length;}
  get tip():Readout {
    const i=this.step;
    if(this.part==='ship')return [
      ['两头还平着','另一头','船底摊开了','翘起两个角','纸船浮起来了'][i],
      this.message||['先挑一头，把海图的虚线折到红点上。','顺着另一道虚线折，两个红点就能挨上。','两头都折好了。扶起两侧，别让面包滚出来。','捏一捏两端，热气还能从船舱里出来。','纸上印的航线，刚好绕着面包走了一圈。'][i],
      '船头船尾，哪边先折都行'];
    if(this.part==='gauge')return [
      ['头一道水痕','第二道水痕','量一量','中间空了一拍'][i],
      this.message||['看浮子先碰到哪颗铜钉。先记下最左边亮起的一格。','越过积灰的铜钉，在哪一格又亮了起来？','在两道水痕之间，哪一格的贝灰还没被擦掉？','落笔的两道刻线，中间刚好能放下一根手指。'][i],
      i<2?'找发亮的钉子':'看两道亮痕的间隔'];
    if(this.done)return ['合上了',{inner:'孩子翻了个身，小船悄悄贴上岸。',outer:'雾里亮起了两盏灯。远船听见了！',
      net:'收网号子落下，台下回了一声长长的哎。',shoal:'小满领着大家接上了最后的空拍。',surf:'末尾那一拍，海浪替你补齐了。'}[this.part],
      '再听一遍，或回到戏台和岸边'];
    const keys=this.card.keys,a=this.chart[i];
    const line=this.chart.slice(Math.floor(i/4)*4,Math.floor(i/4)*4+4).map((k,j)=>
      (j===i%4?'▸':'')+(k===-1?'鼓':keys[k])).join('　');
    return ['第 '+(i+1)+' / '+this.chart.length+' 拍',this.message||line,a===-1?'轻重任选，末拍留给海浪':'按自己的速度来，箭头指着下一拍'];
  }
  tap(key:number) {
    if(this.done||!Number.isInteger(key)||key<0||key>=this.card.keys.length)return;
    const desired=this.chart[this.step];
    this.message='';
    if(desired>=0?desired!==key:key===2||key===3||this.part==='ship'&&this.notes.includes(key)){
      this.message=this.part==='ship'?'对齐纸上的虚线，两头各折一次，再围住面包。':
        this.part==='gauge'?['水从左边来，第一格先亮。','中间全是干灰，水从第三格走了。','第二格没有水痕，选它量出间隔。'][this.step]:
        desired<0?'现在轮到你，挑一个鼓声。':'再试这拍，用「'+this.card.keys[desired]+'」。';
      return false;
    }
    this.notes.push(key);
    this.step++;
    return true;
  }
}
