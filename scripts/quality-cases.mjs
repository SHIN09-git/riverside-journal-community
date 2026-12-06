import {readFile} from 'node:fs/promises';

export const baselineCasesFile=new URL('../content/quality/baseline-v1.json',import.meta.url);

export async function readQualityCases(file=baselineCasesFile) {
  const manifest=JSON.parse(await readFile(file,'utf8'));
  if(manifest.schemaVersion!=='quality-cases/v1' || !Array.isArray(manifest.cases))
    throw Error('质量案例清单版本无效。');
  const ids=new Set();
  for(const item of manifest.cases) {
    const intents=[item.playerIntent,...Object.values(item.variants ?? {})];
    if(!/^[OSMR]-\d{2}$/.test(item.id) || ids.has(item.id) || !item.title ||
        item.status!=='not_run' || item.playerIntent===undefined ||
        intents.some(intent=>intent!==null && (typeof intent!=='string' || intent.length<2 || intent.length>100)) ||
        item.runner && (!Number.isInteger(item.runner.chapters) || item.runner.chapters<1))
      throw Error('质量案例定义无效：'+item.id);
    ids.add(item.id);
  }
  return manifest;
}

export async function selectQualityCase(args, env=process.env) {
  const option=name=>args.find(arg=>arg.startsWith(`--${name}=`))?.slice(name.length+3);
  const id=option('case'), variant=option('case-variant');
  if(args.includes('--player-grounded-followup') && id!=='M-01')
    throw Error('--player-grounded-followup 仅用于 M-01。');
  if(id===undefined && variant===undefined && !args.includes('--case') && !args.includes('--case-variant')) return null;
  if(!id || !args.includes('--author-play')) throw Error('案例输入使用 --author-play --case=S-01。');
  const manifest=await readQualityCases();
  const item=manifest.cases.find(item=>item.id===id);
  if(!item?.runner) throw Error('此案例未接入自动游玩：'+id);
  if(args.includes('--opening-audio-check') || args.includes('--site-audio-check') || option('recovery')!==undefined ||
      option('chapters')!==undefined && Number(option('chapters'))!==item.runner.chapters)
    throw Error('案例使用清单里的章节数，需要走作者游玩入口。');
  if(variant!==undefined && !Object.hasOwn(item.variants ?? {},variant)) throw Error('案例没有此愿望变体：'+variant);
  const intent=variant===undefined ? item.playerIntent : item.variants[variant];
  if(intent && (option('opening-route')!==undefined || env.RIVERSIDE_TEST_INTENT && env.RIVERSIDE_TEST_INTENT!==intent))
    throw Error('案例的玩家愿望与另一个开场输入冲突。');
  if(item.runner.naturalOpportunities && (args.includes('--continue-after-gap') || option('min-play-minutes')!==undefined))
    throw Error('连续旅程案例按实际机会续玩，恢复与耐久检查请单独运行。');
  return {id,variant:variant ?? null,intent,baselineCommit:item.baselineCommit ?? manifest.baselineCommit,chapters:item.runner.chapters,
    naturalOpportunities:item.runner.naturalOpportunities ?? false};
}
