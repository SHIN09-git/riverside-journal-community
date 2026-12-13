import type {Routine} from '../contracts/routine';

type Card={title:string;line:string;keys:string[];finish:string};
const cards:Record<Routine,Card>={
  apple:{title:'三列苹果片',line:'案板上撒了三撮面粉。照着白印排苹果，给两头留一点干面。',keys:['左边','正中','右边'],finish:'送上木铲'},
  scallion:{title:'一臼葱香',line:'葱白得压出汁，薯泥才裹得住它。面团滚过一圈，接缝藏在哪儿？',keys:['捣葱','拌薯','卷面皮','压缝'],finish:'托起面团'},
  honey:{title:'冒泡的月牙',line:'炉膛深处火旺，炉口温和。让蜜泡慢慢落下去，烤出一身栗子色。',keys:['移到炉口','再烘一会','出炉'],finish:'接住热面包'},
  crust:{title:'听一听底壳',line:'炉火在右边。两头都烤成金黄时，敲敲面包底，听它怎么回答。',keys:['转半圈','续烤','敲底壳','出炉'],finish:'用干布托住'},
  bell:{title:'水底的拉力',line:'链子过了滑轮，铜舌就往上走。让它碰上铃顶的金环，再一把松开。',keys:['拉一节','拉两节','松手'],finish:'看向水面'},
  circle:{title:'蓝旗边的圆',line:'你走外圈，它走内圈。看冰上的金色足印，这一段要蹬多远，才能并肩？',keys:['短蹬','并两步','长滑'],finish:'滑回起点'},
  weave:{title:'红旗穿花',line:'它先动。看清它的尾巴滑去了哪边，等它让开，再从另一边穿过去。',keys:['走左边','等尾巴','走右边'],finish:'回头看搭档'},
  curtain:{title:'最后两拍',line:'并脚停稳，用鞋跟给它两个拍子。这一次，换它来跟你。',keys:['刹住','敲鞋跟','鞠躬'],finish:'抬头看观众'},
};
export type Cue='miss'|'tap'|'chop'|'hollow'|'turn'|'bell'|'skate'|'heel'|'bow';
export type Readout=[heading:string,detail:string,tip:string];
const side=['左','中','右'];

// A rehearsal is intentionally disposable. The only transition out is the
// caller's original, validated command or cancellation. No game data lives here.
export class RoutinePlay {
  step=0;
  mask=0;
  miss='';
  done=false;
  /** Bell links, or distance per quarter of the outer lap. */
  readonly strides:number[];
  readonly depth:number;
  readonly rightFirst:boolean;
  readonly card:Card;
  constructor(readonly task:Routine,seed:number){
    const i=Math.abs(Math.trunc(seed))||0;
    this.depth=3+i%3;
    this.strides=[[2,3,1,2],[3,1,2,2],[2,1,3,2],[1,2,2,3]][i%4];
    this.rightFirst=(i%2)===1;
    this.card=cards[task];
  }
  get side(){return ((Math.floor(this.step/2)+(this.rightFirst?1:0))%2)?1:-1;}
  get tip():Readout{
    const [title,hint,keys]=this.read();
    return [title,this.miss||hint,keys];
  }
  private read():Readout {
    const i=this.step;
    switch(this.task){
      case 'apple':{
        if(i<3)return ['铺苹果 · '+i+' / 3',i?'还有'+(3-i)+'处白印。让果片挨在一起。':'三处都要铺满。先从哪儿开始？','选左、中、右，顺序随你'];
        if(i===3)return ['抹薄蜜','蜜往低处淌。往哪儿刷，才不会沾湿两边？','两头还得留给手指捏'];
        if(i<6)return ['捏合两头',i===4?'左右各捏一下，把馅留在面皮里。':this.mask&1?'另一头也要封好。右边还开着。':'左边还留了一道缝。','别捏住当中的透气口'];
        return ['月牙面包','两端捏细了，中间透出一道蜜光。','等炉火来烤'];
      }
      case 'scallion':return [
        ['出汁','薯泥','卷起','接缝在上','接缝在下','合拢了'][i],
        ['葱白还挺着，先拿杵压一压。','石臼里渗出葱汁。用薯泥把它收住。','葱香进了薯泥，可以卷进面皮了。','面团还差半圈。接缝得藏在底下。','就是现在，按实接缝。','接缝藏在底下，手心沾了一点葱香。'][i],
        '捣、拌、卷、压，点一下做一步'];
      case 'honey':return [
        ['第一颗蜜泡','火小了','一半栗色','烘透了','出炉'][i],
        ['泡越鼓越大，先离火远些。','蜜泡瘪下去了，两端还白。','再给浅色那头一点时间。','从头到尾都是栗子色，木铲托稳了。','月牙里一线蜜，还在颤。'][i],
        '看蜜泡和面皮的颜色'];
      case 'crust':return [
        ['一头先黄','换了个面','两头金黄','咚、咚','出炉'][i],
        ['右边快烤过头了，左边还是白的。','白的那头朝火了。等它也上色。','敲敲底，再决定要不要出炉。','底壳脆了，敲起来有回声。','又圆又鼓，底壳也烤得脆响。'][i],
        '火在右边，留心是哪头黄了'];
      case 'bell':{
        const left=this.depth-i;
        return this.done?['咚——','一串气泡横穿潮沟，水底的两只红钳合上了。','听，磨钳声换了方向']:
          ['拉动铜链 · '+i+' / '+this.depth,left?'再拉 '+left+' 节，金环就能扣住。':'两处金环对上了。这一下要放得干脆。','一次可以拉一节或两节'];
      }
      case 'circle':{
        const n=this.strides[i];
        return this.done?['并肩','外圈和内圈的两道弧，一起收在了起点。','整整一圈']:
          ['第 '+(i+1)+' 道弧','冰上有 '+n+' 枚金印。蹬得远近正好，才能一齐拐弯。','短一步，并两步，长三步'];
      }
      case 'weave':{
        if(this.done)return ['第三次回头','差一点就碰上鼻尖了。','三次换边都接上了'];
        const to=this.side===1?'右':'左',from=this.side===1?'左':'右';
        return ['交错 · '+Math.floor(i/2)+' / 3',i%2?'尾巴已经滑到'+to+'边，'+from+'边空出来了。':'它正要横穿过来。先让尾巴过去。','它先滑，你再换边'];
      }
      case 'curtain':return [
        ['收步','一起停住','笃','笃，笃','一齐低头'][i],
        ['两道停车线就在前面。','等你的头一拍。','左脚落下。再给它一下。','两下轻轻的鳍声。可以谢幕了。','冰上多了个小圆点，正好一只鼻尖那么大。'][i],
        i===1||i===2?'用你自己的节拍':'看它的前鳍'];
    }
  }
  tap(key:number):Cue|undefined{
    if(this.done||!Number.isInteger(key)||key<0||key>=this.card.keys.length)return;
    const miss=(note:string):Cue=>{this.miss=note;return 'miss';};
    this.miss='';
    const advance=(until:number,cue:Cue):Cue=>{this.done=++this.step===until;return cue;};
    const i=this.step;
    switch(this.task){
      case 'apple':
        if(i===3){
          if(key!==1)return miss('边上沾了蜜会滑。把刷子移到当中。');
          this.mask=0;
        }else{
          if(i>3&&key===1)return miss('当中留着透气。捏两头就好。');
          if(this.mask&(1<<key))return miss(side[key]+(key===1?'间':'边')+(i<3?'已经铺满了。换个地方。':'已经捏紧了。试试另一头。'));
          this.mask|=1<<key;
        }
        return advance(6,i===3?'turn':'tap');
      case 'scallion':
        if(key!==[0,1,2,2,3][i])return miss(['压出葱汁，才好拌薯泥。','汁还没收住，先拌进薯泥。','把馅卷进面里，才有接缝。','缝还朝上，再滚半圈。','缝已经朝下了。压紧，别再翻。'][i]);
        return advance(5,i<2?'chop':i===4?'tap':'turn');
      case 'honey':
        if(key!==[0,1,1,2][i])return miss(['再靠着火就要流蜜了。先挪到炉口。','已经到炉口了。还要再烘。','还有一头浅。再烘一会。','栗子色已经烤出来了。趁热出炉。'][i]);
        return advance(4,i===3?'hollow':'turn');
      case 'crust':
        if(key!==[0,1,2,3][i])return miss(key===2&&i<2?'噗。声音闷，先把浅色那头也烤黄。':['把白的那头转到右边去。','现在轮到右边烤了。','颜色齐了，再听听底壳。','听到响了，赶紧出炉。'][i]);
        return advance(4,i===2?'hollow':'turn');
      case 'bell':
        if(key===2){
          if(i!==this.depth)return miss('链还松着。先拉完剩下的 '+(this.depth-i)+' 节。');
          this.done=true;return 'bell';
        }
        if(i+key+1>this.depth)return miss(i===this.depth?'已经拉到底了。松手！':'只剩一节，拉短一点。');
        this.step+=key+1;return 'chop';
      case 'circle':
        if(key+1!==this.strides[i])return miss((key+1>this.strides[i]?'蹬远了':'还差一点')+'。这一段试试「'+this.card.keys[this.strides[i]-1]+'」。');
        return advance(4,'skate');
      case 'weave':
        if(i%2===0&&key!==1)return miss('尾巴还挡在前面，先等它过去。');
        if(i%2&&key!==1-this.side)return miss('换到'+(this.side===1?'左':'右')+'边，空出来的那一侧。');
        return advance(6,i%2?'skate':'turn');
      case 'curtain':
        if(key!==[0,1,1,2][i])return miss(['还在往前滑。先并脚刹住。','它在等你的鞋跟声。','还差一拍。','拍子给足了。一起低头吧。'][i]);
        return advance(4,i===0?'skate':i===3?'bow':'heel');
    }
  }
}
