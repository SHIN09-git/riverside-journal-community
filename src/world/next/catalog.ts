import index from '../../../content/presentation/world-index-v1.json';
import {z} from 'zod';
import {pixelPart,type PixelPart} from './contract';
import {raster} from './engine';

const request=z.strictObject({
  words:z.string().max(140).default(''),limit:z.int().min(1).max(8).default(4),
  kind:z.string().max(32).optional(),license:z.array(z.string().max(48)).max(10).optional(),width:z.int().min(1).optional(),
  height:z.int().min(1).optional(),traits:z.array(z.string().max(32)).max(12).default([]),style:z.string().max(18).optional(),
  recent:z.array(z.string().max(120)).max(24).default([])
});
const rows=new Map(index.rows.map(r=>[r.id,r]));
export const indexVersion=index.version;
export function details(id:string,pinned?:string) {
  const row=rows.get(id);
  if(!row || pinned && row.hash!==pinned)throw Error('素材缺失或版本不符：'+id);
  return {...row,origin:index.groups[row.group],credit:index.credits};
}
function grams(s:string){
  return [...new Set(s.toLowerCase().match(/[a-z0-9]+|[\u4e00-\u9fff]/g)??[])];
}
function search(value:unknown,play:boolean) {
  const q=request.parse(typeof value==='string'?{words:value}:value),words=grams(q.words);
  const candidates=index.rows.flatMap(row=>{
    const origin=index.groups[row.group];
    const v=row.info as {px?:number[];traits?:string[];style?:string;preview?:string[]};
    if(play!==['rule','activity','verb'].includes(row.kind) || q.kind && row.kind!==q.kind ||
       q.license && !q.license.includes(origin.license) || q.traits.some(t=>!v.traits?.includes(t)) ||
       q.width && (!v.px || v.px[0]>q.width) || q.height && (!v.px || v.px[1]>q.height))return [];
    const tokens=new Set(grams([row.id,row.terms,origin.description,...v.traits??[]].join(' ')));
    const overlap=words.filter(k=>tokens.has(k)).length;
    if(words.length && !overlap)return [];
    const score=overlap*4+(q.style && q.style===v.style?5:0)-(q.recent.includes(row.id)?8:0);
    return [{id:row.id,version:row.version,hash:row.hash,summary:row.terms.slice(0,72),
      license:origin.license,preview:v.preview,score}];
  });
  candidates.sort((a,b)=>b.score-a.score || (a.id<b.id?-1:1));
  const seen=new Set<string>();
  const matches=candidates.filter(item=>!seen.has(item.hash) && !!seen.add(item.hash)).slice(0,q.limit);
  return {version:indexVersion,matches,gap:matches.length?null:'无合规候选。缩小到一处设施，或补交原创像素部件；不自动换题材。'};
}
export const searchAssets=(value:unknown)=>search(value,false);
export const searchPlay=(value:unknown)=>search(value,true);
export function partPreview(value:unknown){
  const part=pixelPart.parse(value);
  return {id:part.id,version:part.version,frames:Array.from({length:Math.max(...part.layers.map(l=>l.frames.length))},(_,i)=>raster(part,i)),
    collision:part.solid?[[0,0]]:[],open:part.method==='gate'?[]:undefined};
}
export function reusePart(known:PixelPart[],id:string,version:number) {
  const part=known.find(p=>p.id===id && p.version===version);
  if(!part)throw Error('找不到指定版本的像素部件');
  return structuredClone(part);
}
