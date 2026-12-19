import { spawn } from 'node:child_process';
import { authorCli } from './author-cli.mjs';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { draftSchema, proactiveDraft } from './destination.mjs';
import { episodeShapeFor } from '../contracts/episode.ts';
import {deliveryScope} from '../contracts/scene-authoring.ts';
export {sceneAuthoringContract} from '../contracts/scene-authoring.ts';
import { authorFactPredicates } from '../contracts/candidate.ts';
import { episodePrompt,knownEpisodeFacts,openingConcert } from './episode-author.mjs';
import {availablePlaybooks,expandPlaybook,playbookShape,selectedPlaybook,selectedBrief,submittedPlaybook,revisePlaybookBrief} from './playbooks.mjs';
import {mechanicPrompt,mechanicShapeFor,requestsSluice,sluiceBrief} from './mechanic-author.mjs';
import { sampleEpisode } from '../../content/authoring/sample-episode.mjs';
import { setTimeout as sleep } from 'node:timers/promises';
import {languageProfileIdentity,recordLanguageProfile} from './author-language.mjs';
import { Authors } from './authors.mjs';
import {branchAction,branchPrompt,branchShape} from './branch-action.mjs';
import { authorUsage } from './author-usage.mjs';
import { runtimeDir } from './local.mjs';
import {collectPlayerText} from './player-text.mjs';
import { terminateOwnedTree } from './owned-process.mjs';
import { authorWorkspace,openConfiguredAuthor } from './author-adapters.mjs';
import { agentKind,snapshotAuthorSettings } from './author-settings.mjs';
import { draftPatchSchema } from './generation-recovery.mjs';

export { authorCli,agentKind,snapshotAuthorSettings };
export { authorRoute,authorSettings,saveAuthorSettings } from './author-settings.mjs';
export { checkConfiguredAuthor,probeAuthor } from './author-adapters.mjs';
export const authors = new Authors(async (target,signal,config,{providerSessionId} = {}) => {
  const dir = authorWorkspace(runtimeDir,target,languageProfileIdentity,config);
  await mkdir(dir, { recursive: true });
  return openConfiguredAuthor(dir,config,signal,{meter:authorUsage(target),providerSessionId});
},snapshotAuthorSettings);
import {signalIntent,signalOffer,signalBrief} from './signal-author.mjs';
import {fieldRequest,fieldSchema,fieldPrompt,fieldDraft} from './field-author.mjs';
import {coastBrief,coastDraft,coastShape,registeredCoast} from './coast.mjs';
export function destinationPrompt(request, feedback) {
  if(fieldRequest(request))return fieldPrompt(request,feedback);
  if(registeredCoast(request))return coastBrief(request,feedback);
  if(request.activity?.world && requestsSluice(request)) return sluiceBrief(request,feedback);
  const book=request.activity?.world && selectedPlaybook(request);
  if(book) return selectedBrief(request,book,feedback);
  if (request.activity?.world) return [episodePrompt(request, feedback),
    signalIntent(request)==='optional'&&signalBrief(request),
    !request.deliveryScope && !openingConcert(request) && request.planningFacts?.capabilities.includes('interaction/v1') && mechanicPrompt].filter(Boolean).join('\n\n');
  const activity = request.activity;
  const prompt = [
    '你是中文像素 RPG《无名旅人拒绝终章》的关卡与经济规则作者。为这份已经在游玩的独立旅程创作一处可玩的新地点。只输出要求的 JSON。不要调用工具、读取文件、上网或执行命令。',
    activity
      ? '这是一次主动开发。若有 story，那是玩家刚与 NPC 约定的去处，必须兑现具体细节，至少写进地图地标和新委托或人物对白。trigger 是最近行动，从 clues 中选一条线索，把 index 写进 basisIndex。possibility 说明它如何引出新地点。避免重复已有航线。'
      : '玩家给渡船人的口信和已发生的世界事实如下。这是游戏题材素材。保留一个独特细节，写进地点、抵达景象和至少一段人物对白。',
    JSON.stringify(
      activity
        ? {
            region: activity.region,
            trigger: activity.evidence.at(-1),
            clues: activity.clues.map((a, index) => ({ index, ...a })),
            recentActions: activity.evidence,
            priorDestinations: request.previous,
            story: request.story,
            donated: request.donated,
            quest: request.quest
          }
        : { intent: request.intent, donated: request.donated, quest: request.quest }
    ),
    (activity ? '由渡船人接入航线，地图南门乘船回河岸镇。' : '地图南门回北路。') +
      '玩家在库存 12 的本地商人处买粮。设计名字、招牌、周边地物组合、真实可见的岸形、掌柜、船工、普通与捐粮后的对白。arrival 是船夫给玩家指路的口信。正文信息多时分段，把人物、动作和结果说清。',
    'landmarks 按西北、东北、西南、东南、南岸排列。玩家靠近地标时会看到 featureName，调查后看到 featureText。把口信里的实物和颜色写到那里。arrival 写眼前景象，游戏会补上方位。',
    '每张地图有一件可完成的委托 errand。当地船工 guide 委托玩家。task 选 inspect（就地调查 featureName）、gather（采岸边青叶草）、ask（向本地掌柜打听，不用买东西）。returnTo 选 elder（河岸镇桑婆婆）、merchant（河岸镇陶叔）或 guide（原地船工）。request 是托付人的口语，finding 是执行目标时获得的消息，reply 是收信人的原话。onward 是托付人提到的河上另一处线索，写出一个有辨识度的实物和缘由，给下一个地点用。报酬由宿主发两枚金币，无须自己编价格、物品、NPC或额外步骤。',
    ...(request.story?.after
      ? [
          'story.after 是玩家实际接下的差事，progress 记录当前进度。只有 finding 出现时玩家才已找到它。沿 story.detail 的实物或地名写出本次抵达可见的地标，并让新委托直接用到这条线索。任务标题必须换，尽量变换动作或收信人。'
        ]
      : []),
    ...(request.story?.choice === 'reeds'
      ? [
          '井边选择了芦湾药船。landscape 必须 reedbank、feature 必须 boat，featureName 或 featureText 写到药。returnTo 选 elder 或 merchant，方便回镇带消息。'
        ]
      : []),
    ...(request.story?.choice === 'terraces'
      ? [
          '井边选择了梯田粮仓。landscape 必须 terraces，featureName 或 featureText 要写到“粮仓”。returnTo 选 elder 或 merchant，方便回镇带消息。'
        ]
      : []),
    ...(request.story?.choice === 'custom'
      ? ['井边的玩家亲口说了 story.detail。把其中的去处、实物和颜色写进地标和对白，第一趟回镇向桑婆婆或陶叔交差。']
      : []),
    '本轮的玩家行动、已发布地名和委托记录是准据。此前写过的候选稿不能当作玩家经历。新站不能与已有站重名。当地船工和掌柜各起一个新名字。桑婆婆、陶叔、阿芦住在河岸镇，新站不能复制这三人。委托的 request 只让船工说一两句缘由或疑问，例如“昨晚来的药箱封条叫雨洇了，我怕送错人。”游戏会据 task 和 returnTo 显示具体动作、地点和收信人，request 无须指派路线。地名、物件及人名要前后一致。',
    'priceExpression 是你新写的 TypeScript 数值表达式，变量 stock、donated，可用整数、算术、比较、三元式及 Math.min/max/floor/ceil/round/abs。结果始终是 1 到 12 的整数。库存从 12 降为 11 必须涨价，库存 12 时累计捐粮 3 份必须降价。首份粮尽量买得起（最多 5 金币）。',
    'cases 至少给出 (stock,donated)=(12,0)、(11,0)、(12,3) 及你算出的精确价格。实际交易与本地宿主复核这些数值。'
  ];
  if (feedback) prompt.push('上一次候选没有通过验证，请修正：' + feedback);
  return prompt.join('\n\n');
}
export async function generateDestination(dir,request,signal,feedback,progress = () => {},textRepair,recovery = {}) {
  const activity = request.activity;
  const authorConfig = recovery.authorConfig ?? request.authorConfig ?? snapshotAuthorSettings(request.authorPreference);
  const options = { authorConfig,capture:recovery.capture,providerSessionId:recovery.providerSessionId,attemptId:recovery.attemptId,
    recoveredText:recovery.recoveredText };
  if(recovery.designReplan?.format==='branch_action_v1'){
    const grant=recovery.designReplan,plan=branchAction(grant.draft,grant);
    if(!plan)throw Error('分支设计所依据的场景已改变。');
    return authors.draft(request.target,dir,branchShape(plan),branchPrompt(grant.draft,plan,request.journey?.goal),
      signal,progress,{...options,repair:true,artifactKind:'patch'});
  }
  if(textRepair && authorConfig.route!=='mock') {
    const {draft,paths}=textRepair;
    const fields=collectPlayerText(draft).filter(field=>paths.includes(field.path));
    const shape=z.strictObject(Object.fromEntries(fields.map(field=>[field.path,z.string().min(1)])));
    const prompt=['根据审读意见修改下列玩家可见的原文。按所给字段名各写一句完整替换文本。',
      feedback,JSON.stringify({fields,intent:request.story?.detail})].join('\n');
    const edits=await authors.draft(request.target,dir,shape,prompt,signal,progress,{...options,repair:true,artifactKind:'patch'});
    const revised=structuredClone(draft);
    for(const [path,value] of Object.entries(edits)) {
      const keys=path.split(/[.\[\]]+/).filter(Boolean);
      const parent=keys.slice(0,-1).reduce((part,key)=>part[key],revised);
      parent[keys.at(-1)]=value;
    }
    return revised;
  }
  if (recovery.repair && authorConfig.route !== 'mock') {
    const prompt = ['修复这份游戏草稿。只提交允许路径内的操作。保留其他字段、已知事实和原有任务结果。',
      '按给定合同返回 baseDraftHash 和 operations。replace 或 remove 时，将原字段值写入 oldValue。',
      feedback,JSON.stringify(recovery.repair)].filter(Boolean).join('\n\n');
    return authors.draft(request.target,dir,draftPatchSchema,prompt,signal,progress,{...options,repair:true,artifactKind:'patch'});
  }
  const previous=submittedPlaybook(recovery.fullRevision?.draft);
  const revising=previous && availablePlaybooks(request).includes(previous) && !recovery.designReplan ? previous : undefined;
  let prompt = revising ? revisePlaybookBrief(request,revising,recovery.fullRevision) : destinationPrompt(request,feedback);
  if (recovery.designReplan) prompt += '\n\n宿主批准在尚未发布的草稿中重拟指定分支。提交同一输出结构的完整候选。'+
    '仅重拟所列根节点、专属后继及其操作、结尾和回访；新节点必须接在这些分支上。可调整直接前驱介绍该分支的句子。'+
    '逐项保留范围外节点和选项、开场入口、地点身份、已有线路、已知事实引用、玩家确认意图、已接受约定和原存档状态。'+
    '只有修复分支实际引用的新人物才能加入场景。玩家实际做完才发生变化。不要输出宿主权限或控制字段。\n'+
    JSON.stringify(recovery.designReplan);
  else if (recovery.fullRevision && !revising) prompt += '\n\n上一稿的实际校验结果及原稿如下。保留仍有效的地点、角色、事实和玩家目标，只补齐缺失部分或改正列出的错误。\n'+
    (recovery.fullRevision.reviewedCopyPaths ? '只改 reviewedCopyPaths 列出的已有文字，按审读意见同步各处陈述。其他字段和数组顺序均保留原样。\n' : '')+
    JSON.stringify(recovery.fullRevision);
  else if (recovery.partial) prompt += '\n\n这是上次中断前的公开草稿。可以沿用其中已有的有效内容，按本轮事实补成完整候选。\n'+
    JSON.stringify(recovery.partial);
  if (authorConfig.route === 'mock') {
    recordLanguageProfile(dir);
    await writeFile(path.join(dir, 'prompt.txt'),prompt);
    await sleep(Number(process.env.RIVERSIDE_MOCK_MS || 3500), undefined, { signal });
    if (activity?.world) {
      if (requestsSluice(request)) {
        const {sampleMechanic} = await import('../../content/authoring/sample-mechanic.mjs');
        return sampleMechanic(request);
      }
      if(fieldRequest(request))return fieldDraft(request);
      if(registeredCoast(request))return coastDraft(request);
      return sampleEpisode(request,feedback);
    }
    const sampleDraft = JSON.parse(
      await readFile(new URL('../../content/authoring/ferry-sample.json', import.meta.url), 'utf8')
    );
    if (activity) {
      const index = activity.clues.length - 1;
      const detail = activity.clues[index].text;
      const theme = request.story?.choice;
      const scenery =
        theme === 'reeds'
          ? {
              landscape: 'reedbank',
              feature: 'boat',
              featureName: '晒药的木船',
              featureText: '船篷下晾着药，木斗底留有一圈水印。'
            }
          : theme === 'terraces'
            ? {
                landscape: 'terraces',
                feature: 'garden',
                featureName: '梯田粮仓的谷斗',
                featureText: '粮仓外摆着一只木斗，斗底的水印刚干。'
              }
            : request.story
              ? { featureName: '盖蓝布的木斗', featureText: '蓝布下压着上游粮船留下的货签。' }
              : {};
      return {
        ...sampleDraft,
        ...scenery,
        ...(request.story?.after && {
          errand:
            request.story.after.task === 'ask'
              ? {
                  title: '木排上的青叶',
                  task: 'gather',
                  returnTo: 'guide',
                  request: '青叶被木排挡住了水。替我采一株看看叶梗还嫩不嫩。',
                  finding: '叶梗碰一下就弯了，水还没有漫上来。',
                  reply: '这块地还能让船靠，我去把缆绳拴好。',
                  onward: '上游石阶有一块刻水位的木牌，想知道今天露出了哪一行。'
                }
              : {
                  title: '蓝布货签',
                  task: 'ask',
                  returnTo: 'merchant',
                  request: '帮我问问摊主，盖蓝布的那只木斗交给谁了。回镇时告诉陶叔。',
                  finding: '摊主翻出货签，木斗已经装上了上游的木排。',
                  reply: '原来走了水路，难怪我在驿道等不到。',
                  onward: '木排拐进了长青叶的水湾，有人看见它在那里卸货。'
                }
        }),
        name: (theme === 'terraces' ? '梯田' : '芦湾') + '第' + request.number + '埠',
        arrival: '船工在镇上的渡口等你，芦湾又开了新埠。',
        basisIndex: index,
        possibility: '循着「' + detail.slice(0, 45) + '」的线索，去河湾探一处补给点。'
      };
    }
    return {
      ...sampleDraft,
      arrival: '船工记下了你的口信「' + request.intent.slice(0, 40) + '」，请从旧驿门循绿棚而来。'
    };
  }
  const shape = destinationSchema(request,revising);
  const planned = Boolean(activity?.world && request.planningFacts);
  let reportedKind;
  const onProposalKind = kind => {
    if ((kind === 'mechanic' || kind === 'episode') && kind !== reportedKind) {
      reportedKind = kind;
      progress({proposalKind:kind});
    }
  };
  const result = await authors.draft(request.target,dir,shape,prompt,signal,progress,{
    ...options, repair:Boolean(feedback || recovery.designReplan || recovery.fullRevision || recovery.partial),
    onProposalKind:planned ? onProposalKind : undefined
  });
  return normalizeDestinationDraft(request,result);
}

export function destinationSchema(request,revisionBook) {
  if(fieldRequest(request))return fieldSchema(request);
  if(registeredCoast(request))return coastShape;
  const activity = request.activity;
  const sluice=requestsSluice(request);
  const scope=!sluice && request.deliveryScope ? deliveryScope.parse(request.deliveryScope) : undefined;
  const sharedOperations=request.planningFacts?.capabilities.includes('site-fixtures/v2');
  const choiceActions=request.planningFacts?.capabilities.includes('choice-actions/v1');
  const shape = activity?.world ? episodeShapeFor(activity.world,true,sharedOperations,knownEpisodeFacts(request),choiceActions,scope) : activity ? proactiveDraft : draftSchema;
  if (activity?.world && request.planningFacts) {
    const ids = [...new Set([...activity.causalEvents.map(e=>e.eventId),...(request.causeEventIds ?? []).slice(-12),
      ...(request.relatedHistory ?? []).map(e=>e.id),...(request.recentPlay ?? []).map(p=>p.lastAction?.eventId).filter(Boolean)])];
    const fixtures=activity.world.fixtures?.map(fixture=>fixture.id) ?? [];
    const predicates=authorFactPredicates.flatMap(p=>{
      if(p.shape.kind.value==='supplies-status' && !request.planningFacts.supplies) return [];
      if(p.shape.kind.value==='fixture-state') return fixtures.length ? [p.extend({fixtureId:z.enum(fixtures)})] : [];
      return [p];
    });
    const basis={causes:z.array(z.enum(ids)).min(1).max(6),reads:z.array(z.union(predicates)).max(8)};
    const compact=sluice?undefined:playbookShape(request);
    if(compact && revisionBook && availablePlaybooks(request).includes(revisionBook)) {
      const content=compact.safeExtend({playbook:z.literal(revisionBook)});
      return z.strictObject({proposal:z.strictObject({kind:z.literal('episode'),...basis,content})});
    }
    const selected=compact&&selectedPlaybook(request);
    const episode=selected?compact:compact?z.union([shape,compact]):shape;
    return z.strictObject({proposal:z.union([
      ...(!sluice&&!selected&&signalIntent(request)==='optional'?[signalOffer]:[]),
      ...(sluice?[]:[z.strictObject({kind:z.literal('episode'),...basis,content:episode})]),
      ...(!selected && !scope && request.planningFacts.capabilities.includes('interaction/v1')?[z.strictObject({kind:z.literal('mechanic'),
        ...basis,content:mechanicShapeFor(activity.world)})]:[]),
      z.strictObject({kind:z.enum(['capability_gap','asset_gap']),need:z.string().min(2).max(160)})
    ])});
  }
  return shape;
}

export function parseDestinationDraft(request,raw) {
  return normalizeDestinationDraft(request,destinationSchema(request).parse(raw));
}

function normalizeDestinationDraft(request,result) {
  if(fieldRequest(request)||result.proposal?.kind==='field-v1')return fieldDraft(request,result.proposal.content);
  if(registeredCoast(request))return coastDraft(request,result.proposal.content);
  if (!request.activity?.world || !request.planningFacts) return result;
  if (['capability_gap','asset_gap'].includes(result.proposal.kind)) {
    const resource=result.proposal.kind==='asset_gap';
    const error = Error((resource?'当前缺少已适配的素材：':'当前世界还无法实行：')+result.proposal.need);
    if(resource) error.assetGap=true;
    else error.capabilityGap=true;
    throw error;
  }
  const content=result.proposal.content;
  if(result.proposal.kind==='episode' && !content.playbook && request.deliveryScope) {
    // At the transport boundary only. Validation, restart, review and game code
    // consume exactly the same canonical draft that existing authors produce.
    for(const node of content.episode.moments) {
      if(node.on!=='choice' && node.reading===null) delete node.reading;
      for(const choice of node.choices) {
        if(!Object.hasOwn(choice,'open')) Object.assign(choice,{open:false,pay:null,gain:null,land:null,witness:null,visitor:null});
      }
    }
  }
  return {...(content.playbook?expandPlaybook(request,content):content),...(result.proposal.kind==='mechanic' && {_mechanic:true}),
    authorBasis:{causes:result.proposal.causes,reads:result.proposal.reads}};
}
export async function generateStructuredDraft(dir, shape, prompt, signal, progress, options = {}) {
  recordLanguageProfile(dir);
  await writeFile(path.join(dir, 'prompt.txt'), prompt);
  const schema = z.toJSONSchema(shape,{reused:'ref'});
  delete schema.$schema;
  const schemaFile = path.join(dir, 'draft.schema.json'),
    out = path.join(dir, options.repair ? 'repair.json' : 'draft.json');
  await writeFile(schemaFile, JSON.stringify(schema));
  const settings = await authorCli();
  const { exe, env } = settings;
  const model = options.model || settings.model;
  signal.throwIfAborted();
  const args = [
    '-a',
    'never',
    'exec',
    '--sandbox',
    'read-only',
    '--skip-git-repo-check',
    '--ephemeral',
    '--disable',
    'apps',
    '--json',
    '--cd',
    dir,
    ...(process.env.RIVERSIDE_CODEX_EFFORT ? ['-c','model_reasoning_effort='+JSON.stringify(process.env.RIVERSIDE_CODEX_EFFORT)] : []),
    '-c',
    'notify=[]',
    ...settings.tools,
    ...(model ? ['--model', model] : []),
    '--output-schema',
    schemaFile,
    '--output-last-message',
    out,
    '-'
  ];
  progress({ model, spawned: Date.now() });
  await new Promise((resolve, reject) => {
    const child = spawn(exe, [...settings.prefix, ...args], {
      cwd: dir,
      env,
      windowsHide: true,
      shell: false,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let last = '',
      events = '',
      finished = false;
    const stop = () => {
      if (!finished) terminateOwnedTree(child);
    };
    signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) stop();
    child.stderr.setEncoding('utf8').on('data', (d) => {
      last = (last + d).slice(-3000);
    });
    let firstEvent = true,
      partial = '',
      reconnects = 0;
    child.stdout.setEncoding('utf8').on('data', (d) => {
      events = (events + d).slice(-12000);
      const lines = (partial + d).split('\n');
      partial = (lines.pop() || '').slice(-16000);
      for (const line of lines) {
        try {
          const event = JSON.parse(line);
          if (event.type === 'turn.started') progress({ turnStarted: Date.now() });
          if (event.type === 'error' && /reconnect/i.test(event.message || '')) reconnects++;
          if (event.type === 'turn.completed') {
            const usage = {};
            for (const key of [
              'input_tokens',
              'cached_input_tokens',
              'output_tokens',
              'reasoning_output_tokens'
            ]) {
              const value = event.usage?.[key];
              if (Number.isSafeInteger(value) && value >= 0) usage[key] = value;
            }
            progress({ turnCompleted: Date.now(), usage, reconnects });
          }
        } catch {
          /* Ignore non-JSON lines. */
        }
      }
      if (firstEvent) {
        firstEvent = false;
        progress({ firstEvent: Date.now() });
      }
    });
    child.on('error', (error) => {
      finished = true;
      signal.removeEventListener('abort', stop);
      reject(error);
    });
    child.on('close', (code) => {
      finished = true;
      signal.removeEventListener('abort', stop);
      if (signal.aborted) return reject(Error('任务已取消。'));
      if (code === 0) return resolve();
      const detail = events
        .split('\n')
        .reverse()
        .map((l) => {
          try {
            return JSON.parse(l);
          } catch {
            return {};
          }
        })
        .find((e) => e.error?.message || e.type === 'error');
      const reason = String(
        detail?.error?.message ||
          detail?.message ||
          last.split('\n').filter(Boolean).at(-1) ||
          '请检查本机 Codex 登录。'
      );
      reject(
        Error(
          'Codex 运行失败（' +
            code +
            '）。' +
            reason.replace(/(?:sk-|Bearer\s+)[\w.-]+/gi, '[凭证]').slice(0, 280)
        )
      );
    });
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
  });
  try {
    progress({ draftWritten: Math.round((await stat(out)).mtimeMs) });
    return shape.parse(JSON.parse(await readFile(out, 'utf8')));
  } catch (e) {
    const error = Error('候选数据格式错误。' + String(e.message).slice(0, 300));
    error.candidate = true;
    throw error;
  }
}
