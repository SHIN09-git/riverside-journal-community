// Offline, anonymized preregistration and scoring. Never reads a real game,
// screenshots, credentials, interviews or player files unless a manifest is
// explicitly supplied. The output has no wishes, names or individual answers.
import {createHash,randomInt} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
const protocol=1;
const key=z.string().regex(/^[A-Z][A-Z0-9_-]{2,19}$/);
const hash=z.string().regex(/^[a-f0-9]{64}$/);
const yes=z.boolean();
const vote=z.strictObject({reviewer:key,independent:yes,hiddenTitle:yes,firstActionDone:yes,recognized:yes,statedRule:yes,
  noHelp:yes,consequence:yes,alternative:yes,wantsNext:yes.nullable()});
const sample=z.strictObject({code:key,family:key,kind:z.enum(['candidate','old','manual']),unlabelled:yes,unseen:yes,
  contentHash:hash,imageHash:hash,answers:z.array(vote).max(5)});
const review=z.strictObject({protocol:z.literal(1),freeze:hash,samples:z.array(sample).max(72)});
const sha=data=>createHash('sha256').update(data).digest('hex');
export async function freeze(){
  const files=['src/world/next/contract.ts','src/world/next/tools.ts','src/world/next/engine.ts','src/world/next/book.ts',
    'src/world/next/catalog.ts','src/world/next/samples.ts','src/client/world-pixels.ts','src/client/world-lab.ts',
    'src/client/world-presentation.ts','content/presentation/world-index-v1.json','scripts/world-review.mjs'];
  const values=await Promise.all(files.map(async p=>[p,sha(await readFile(new URL('../'+p,import.meta.url)))]));
  return {protocol,freeze:sha(JSON.stringify(values)),samples:[]};
}
export function score(raw,expected) {
  const input=review.parse(raw);
  if(input.freeze!==expected)throw Error('接口或索引已变化，请重新冻结后另开一轮。');
  const candidates=input.samples.filter(s=>s.kind==='candidate');
  const distinct=xs=>new Set(xs).size===xs.length;
  if(!distinct(input.samples.map(x=>x.code)) || !distinct(input.samples.map(x=>x.contentHash)) ||
      !distinct(input.samples.map(x=>x.imageHash)))throw Error('样本、匿名编号或画面重复。');
  const rows=input.samples.map(s=>{
    if(!distinct(s.answers.map(v=>v.reviewer)))throw Error('同一人不能在同一世界重复计票。');
    const votes=s.answers.filter(v=>v.independent&&v.hiddenTitle&&v.firstActionDone);
    const recognized=votes.filter(v=>v.recognized&&v.statedRule).length;
    const completed=votes.filter(v=>v.noHelp&&v.consequence&&v.alternative).length;
    // Do not silently score non-responses as passes or pool across worlds.
    return {code:s.code,kind:s.kind,judgments:votes.length,recognized,completed,
      voluntarilyContinue:votes.filter(v=>v.wantsNext===true).length,unanswered:votes.filter(v=>v.wantsNext===null).length,
      result:votes.length!==5?'pending':recognized>=4&&completed>=4?'pass':'fail'};
  });
  const controls=['old','manual'].every(k=>rows.some(r=>r.kind===k&&r.judgments===5));
  const eligible=controls&&candidates.every(c=>c.unseen)&&candidates.some(c=>c.unlabelled)&&new Set(candidates.map(c=>c.family)).size>=3;
  return {protocol,freeze:input.freeze,controls,eligible,rows,blindPass:eligible&&rows.filter(r=>r.kind==='candidate').every(r=>r.result==='pass'),
    release:false,note:'只核对脱敏人评分组；未验证样本来源、真实作者交付、用量、操作系统，不会自动发布。'};
}
export function deck(raw,expected){
  score(raw,expected);
  const shuffled=raw.samples.map(s=>({code:s.code,imageHash:s.imageHash}));
  for(let i=shuffled.length-1;i>0;i--){const j=randomInt(i+1);[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
  return {freeze:expected,sequence:shuffled};
}
const pair=z.strictObject({wishHash:hash,provider:key,model:key,effort:key,cache:z.enum(['hit','miss']),
  relation:z.enum(['new','same','revisit']),before:z.array(z.strictObject({bytes:z.int().nonnegative(),entered:yes,failed:yes})).nonempty(),
  after:z.array(z.strictObject({bytes:z.int().nonnegative(),entered:yes,failed:yes})).nonempty()});
export function compare(raw) {
  const pairs=z.array(pair).parse(raw);
  const grouped=new Map();
  for(const p of pairs){
    const k=[p.relation,p.provider,p.model,p.effort,p.cache].join('/');
    const g=grouped.get(k)??[];
    if(g.some(r=>r.wishHash===p.wishHash))throw Error('同一条件的重试请合并在同一愿望的 attempts 中');
    g.push(p);grouped.set(k,g);
  }
  return [...grouped].map(([key,group])=>{
    const arm=name=>{
      const sorted=group.map(x=>x[name].reduce((n,a)=>n+a.bytes,0)).sort((a,b)=>a-b);
      const entered=group.filter(x=>x[name].some(a=>a.entered)).length;
      return {n:group.length,entered,failedAttempts:group.flatMap(x=>x[name]).filter(a=>a.failed).length,
        medianBytes:sorted[Math.ceil(sorted.length/2)-1],worstBytes:sorted.at(-1),
        bytesPerEntry:entered?sorted.reduce((a,b)=>a+b,0)/entered:null};
    };
    const before=arm('before'),after=arm('after');
    return {key,before,after,byteTargetOnly:group[0].relation==='same'&&before.medianBytes>0&&after.entered>0&&
      after.entered>=before.entered&&after.medianBytes*2<=before.medianBytes,tokenSavings:null};
  });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const locked=await freeze();
  const [mode='freeze',file]=process.argv.slice(2);
  const raw=file?JSON.parse(await readFile(file,'utf8')):locked;
  const run={freeze:()=>locked,score:()=>score(raw,locked.freeze),deck:()=>deck(raw,locked.freeze),compare:()=>compare(raw)};
  if(!Object.hasOwn(run,mode))throw Error('freeze | score | deck | compare');
  console.log(JSON.stringify(run[mode](),null,2));
}
