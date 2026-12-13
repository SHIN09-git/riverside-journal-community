import {z} from 'zod';

// Authored as a single stroke. The drawing code only receives the undirected
// edges. Any trail that uses each of them once is a valid solution.
const figures=[
  ['风筝','塔上传来一声脆响。小时候丢在屋顶的风筝，原来一直飞着。',[[5,0],[1,4],[9,4],[5,7],[8,10]],[0,1,3,2,0,3,4]],
  ['拱门','你站在断了的城墙下。半空中的门先亮了起来。',[[2,3],[5,0],[8,3],[8,9],[2,9],[5,6]],[0,1,2,0,4,5,3,2]],
  ['小舟','橹声近了，河上却没有船。抬头看，它驶进了云里。',[[5,6],[5,0],[1,6],[3,9],[8,9],[10,6],[8,3]],[0,1,6,0,2,3,4,5,0]],
  ['飞鸟','最后一点星光抖了抖翅膀，向故乡那边飞去。',[[5,5],[2,2],[0,0],[1,7],[6,9],[9,7],[10,0]],[0,1,2,3,0,4,5,6,0,5]],
  ['纸灯','风从掌心穿过去。远处亮起一盏新灯，像有人回了信。',[[5,0],[1,3],[9,3],[3,8],[7,8],[5,10]],[0,1,2,4,3,1,4,5,3,2,0]],
  ['月桂','一枝新叶从缺口垂下，叶尖恰好挂住了月亮。',[[0,9],[3,6],[2,1],[6,3],[10,0],[8,7],[5,9]],[0,1,2,3,4,5,6,1,3,5]],
  ['骆驼','那口干井里忽然传来一声驼铃。仔细听，还有队伍走远的声音。',[[1,4],[0,0],[3,6],[6,2],[10,6],[9,10],[3,10]],[0,1,2,3,4,5,6,2,4]],
] as const;
export const stars=figures.map(([name,line,points,stroke])=>({
  name,line,points:points.map(([x,y])=>({x,y})),
  edges:stroke.slice(1).map((end,i)=>[stroke[i],end] as const)
}));
export type Figure=typeof stars[number];
export const edgeAt=(f:Figure,a:number,b:number)=>f.edges.findIndex(([u,v])=>a===u&&b===v || a===v&&b===u);
export function litEdges(f:Figure,steps:readonly number[]) {
  let lit=0;
  if(steps.length && steps[0]!==0)return -1;
  for(let i=1;i<steps.length;i++){
    const k=edgeAt(f,steps[i-1],steps[i]);
    if(k<0 || lit&(1<<k))return -1;
    lit|=1<<k;
  }
  return lit;
}
export function pathsFrom(f:Figure,lit:number,from:number){
  return f.edges.flatMap(([a,b],k)=>lit&(1<<k)?[]:from===a?[b]:from===b?[a]:[]);
}

// A stuck route may need several steps back. Hints never advance the game.
export function starHint(f:Figure,steps:readonly number[]) {
  if(!steps.length)return {next:0,undo:0};
  const full=(1<<f.edges.length)-1,seen=new Set<number>();
  function search(from:number,lit:number):number|undefined {
    const id=lit*16+from;
    if(seen.has(id))return;
    seen.add(id);
    for(const k of pathsFrom(f,lit,from)){
      const more=lit|(1<<edgeAt(f,from,k));
      if(more===full || search(k,more)!==undefined)return k;
    }
  }
  for(let i=steps.length;i>0;i--){
    const mask=litEdges(f,steps.slice(0,i));
    if(mask===full)break;
    const next=search(steps[i-1],mask);
    if(next!==undefined)return {next,undo:steps.length-i};
  }
}

const index=z.number().int().min(0).max(stars.length-1);
const page=z.strictObject({stamp:z.string().min(1).max(160),figure:index,
  steps:z.array(z.number().int().min(0).max(9)).max(15)
}).refine(v=>stars[v.figure] && litEdges(stars[v.figure],v.steps)!==-1,'星光必须沿着没走过的线相连。');
export type StarPage=z.infer<typeof page>;
const id=z.string().min(1).max(160);
export const starArchive=z.strictObject({open:id.optional(),pages:z.record(id,page),hidden:z.boolean().optional()});
export const completeSky=(page:StarPage)=>page.steps.length===stars[page.figure].edges.length+1;
export const ordinal=['一','二','三','四','五','六','七','八','九','十'];
