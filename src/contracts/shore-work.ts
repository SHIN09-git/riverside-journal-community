import type {Moment} from './episode';

export const shoreParts={
  gauge:{title:'看潮痕',line:'铜钉上撒了白灰。浮子每过一格算一拍。拿笔记下两处被水擦亮的地方，再数数中间留了几格。',keys:['第一格','第二格','第三格'],finish:'记在潮尺旁'},
  ship:{title:'海图纸船',line:'照着海图上的虚线，先折两头，再立舷。让航线从船头一直通到船尾，别把小气孔捏住。',keys:['折船头','折船尾','立船舷','捏角'],finish:'装进热面包'},
  outer:{title:'外堤的铃',line:'抬高铃口，向远船报两声，中间空一拍。再敲一遍，等外堤的灯来应。',keys:['响铃','轻铃','空一拍'],finish:'看外堤的灯'},
  inner:{title:'浅湾的铃',line:'船上有个睡着的孩子。轻轻敲两下，中间停一拍。再用同样的轻声领小船进湾。',keys:['响铃','轻铃','空一拍'],finish:'听船上的人'},
  net:{title:'拉网号子',line:'槐婶挥起她的小旗。一提一收，旗倒了就歇一歇。你领前半句，她领后半句。',keys:['提网','收网','歇一拍'],finish:'听看台应和'},
  shoal:{title:'小满的五条鱼',line:'她把鱼谱倒过来，从最小的鱼开始。小鱼敲薄板，大鱼敲厚板，碰到浪花就交给台下。',keys:['薄板','厚板','留给小满'],finish:'听最后一拍'},
  surf:{title:'把末拍留给海',line:'一行浪花够打四拍。前三声由你配，两种鼓声都能用。第四拍听海。',keys:['轻鼓','重鼓','留给海'],finish:'回头看戏台'}
} as const;
export type ShorePart=keyof typeof shoreParts;

// These are local rehearsals for the chosen action. Neither the preview nor
// the notes are a receipt for a promise, a permission, or a concert partner.
export function shorePart(name:string,c:Moment['choices'][number]):ShorePart|undefined {
  if(!c.action||c.pay||c.gain||c.open||c.land||c.via||c.visitor||!/^(observe|decision)$/.test(c.action.kind))return;
  if(/未能|没能|没响|没有响|作罢|失败|没敲|来不及|摔碎/.test(c.outcome))return;
  switch(name) {
    case '旧街的浮子潮尺':if(c.label==='用浮子走过的刻度量出间隔'&&c.outcome.includes('第一道铜钉'))return 'gauge';break;
    case '包面包的旧海图':if(c.label==='折一只小船，留个透气孔')return 'ship';break;
    case '雾岸的返船铃':
      if(c.label==='抬高铃口，朝外堤敲一空一')return 'outer';
      if(c.label==='压低铃口，贴着水面敲两下')return 'inner';
      break;
    case '后排的小满':if(c.label==='点点头，让最小的一条鱼领拍')return 'shoal';break;
    case '晒网人槐婶':if(c.label==='跟着拉网的手势，一起唱号子')return 'net';break;
    case '谢幕的纸灯':if(c.label==='让过第四拍，敲响前面三声')return 'surf';break;
  }
}
