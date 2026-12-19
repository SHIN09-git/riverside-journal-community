import {assertFieldEnvelope} from './field-author.mjs';
import {whitePlaceNames} from '../world/white-place-names.ts';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { assertChoiceActionBindings, checkEpisode, compileAuthoredChoices, compileFixtureActions, EpisodeCheckError, sceneEpisodeDraft, paintLand, maxEpisodeMoments } from '../contracts/episode.ts';
import { choiceActionContract } from '../contracts/site-fixtures.ts';
import {workPlace} from '../contracts/field-work.ts';
import {appearanceFor,localAppearanceId,personRole,resolvePersona} from '../contracts/people.ts';
import {firstStops,white} from '../contracts/whitebriar.ts';
import {openingRoutes} from '../world/opening-interview.ts';
import {settlementProblem,settlementTargets} from '../contracts/play-contract.ts';

import { describeEpisode } from './gameplay.mjs';
import { authorKitChoices, compileKitSite, composeSite, matchKit } from './site-scenery.mjs';
import { checkExperiencePlan } from './experience-plan.mjs';
import {playbookPrompt} from './playbooks.mjs';
import { bindPresentation, characterBundles, encounterAssets, presentationChoices, propAssetId } from '../contracts/assets.ts';
export { describeEpisode };

export function openingConcert(request) {
  if(request.journey?.kind!=='opening' && (request.journey || request.story?.origin!==white.village)) return false;
  const goal=request.journey?.goal ?? request.story?.detail;
  return goal===firstStops[3] || openingRoutes.music.answers.some(answer=>answer.words===goal);
}

export const legacyOpeningPassageFailure = '伊芙的首站需要一个由已开启的断旗关出发、能步行返回的地点。请以 seed/white/gate 为入口，site.open=true，route=null。';

export function openingKitPassage(draft,request) {
  const {journey}=request, {episode:e}=draft;
  if (journey?.kind!=='opening' || journey.depth!==1 || journey.anchorId!==white.gate || journey.sourceRegion!==white.pass ||
      !request.activity?.world?.frontier || !draft.sceneKitPlan || e?.site?.open!==false || 'width' in e.site ||
      e.anchor!==white.gate || e.route!==null || e.choiceContract!==choiceActionContract) return;
  const [first,...later]=e.moments;
  if (first?.on!=='choice' || first.at!==white.gate || later.some(node=>node.choices.some(choice=>choice.open))) return;
  const selected=first.choices.flatMap((choice,index)=>choice.open?[{choice,index}]:[]);
  if (selected.length!==1) return;
  const [{choice,index}]=selected;
  const next=later.find(node=>node.id===choice.next);
  if (choice.action?.kind!=='decision' || choice.pay || choice.gain || choice.land || choice.visitor || choice.witness ||
      first.choices.some((other,i)=>i!==index && other.next) ||
      !next || !(next.on==='enter' && next.at==='site' || next.on==='choice' && next.at.startsWith('local/')) ||
      (draft.authorBasis?.reads ?? []).some(read=>read.kind!=='intent' || read.eventId!==journey.intentEventId) ||
      (e.changes ?? []).some(change=>change.node===first.id && change.option===index) ||
      e.playContract?.settlements?.some(settlement=>settlement.by.nodeId===first.id && settlement.by.choiceIndex===index) ||
      e.playContract?.promises?.some(p=>p.defer?.finalEffect.kind==='open' || p.payoffRefs.some(ref=>ref.expectedEffect.kind==='open')) ||
      draft.experiencePlan?.routes?.some(route=>route.payoff.effect==='open')) return;
  return {nodeId:first.id,choiceIndex:index};
}

export function normalizeOpeningKitPassage(episode,{choiceIndex}) {
  const [first,...rest]=episode.moments;
  const choices=first.choices.map((choice,index)=>index===choiceIndex ? {...choice,open:false} : choice);
  return {...episode,site:{...episode.site,open:true},moments:[{...first,choices},...rest]};
}

export function episodePrompt(request, feedback) {
  const a = request.activity;
  const preference=request.authorConfig?.preference;
  const scope=request.deliveryScope;
  const capabilities=request.planningFacts?.capabilities ?? [];
  const recent=(request.recentPlay ?? []).filter(p=>p.lastAction?.state==='resolved' || p.lastAction?.state==='engaged').slice(-2);
  const mostlyReading=recent.length===2 && recent.every(p=>{
    const actions=p.novelty?.experience?.actions;
    const history=p.participation;
    return history?.reply>0 && !history.unknown && !history.handsOn && !history.skipped &&
      actions?.length && actions.every(action=>['choice','enter'].includes(action));
  });
  return [
    playbookPrompt(request),
    capabilities.includes('choice-actions/v1') && '完整故事也能借用一种现场玩法，沿用你自己的人物、目的、分支与后果。要让玩家亲手做时，把 trial 写在本地 sign 的 choice 节点上，at=local/物件短名、tile=null，物件不带 fixture，只放一个 action.kind=decision、pay=null 的操作。完成后才触发 outcome。可选 millrace 接通九节水槽、quarry 开矿车收三颗灯石返回、tracks 辨认四对足迹找幼鹿、patrol 躲过两只铜鸮的巡灯取钥匙穿过右门、boatman 摆渡三名互相追咬的乘客、echo 五弦仿奏、balance 配秤、beacon 点九灯、clockwork 调四条传动带修木鸟。只在符合意愿时使用，别把小游戏套到人物身上。',
    request.upcoming && '玩家正在办理前一章，只是提前托人准备下一站。本稿写其预约的目标。救援、人物去留、持有物品和上一章结局只能沿用快照里已经发生的事实；仍有悬念时使用独立的现场动机，等有新事实再接入。',
    scope==='complete_scene' && '同场 decision 分岔要让玩家随后做不同的事，例如分别找两位不同的人搭档，或把两种回访证言 witness.at 留给不同的人。同一人换台词、同处改 evidence.key 都算同一路。收尾若是同一位见证人，给一项接上异地可动手的返场，将这一项的 chapterEnds 绑在返场后。写 outcome 时，玩家还没走到下一处。',
    '你为《无名旅人拒绝终章》正在游玩的存档写一件此刻会发生的事。按玩家真正做过的事和可查的因果续写，用 basisIndex 选取真实线索。玩家的倾向只表明想怎么做。已有地方的事可在当地兑现，明确要去的新地点要能抵达。',
    request.journey?.kind==='opening' &&
      '首站可以随商队抵达，不得假设玩家打赢过守卫。开局快照用来选题。写出发和抵达时的情形，以实际可入场的时刻为准。守卫位置必须按已核对的事实处理。如果后续要问他，可以用人物目标 '+white.rowan+'；仅在剧情确实要求人物在特定地点时声明 entity-at 依赖。快照中的开局位置不能当作抵达时的位置。',
    request.journey?.kind==='opening' &&
      '首图用 episode.anchor="'+white.gate+'"、episode.route=null、site.open=true。site.open 只登记能往返的物理通道，玩家可以经伊芙处的商队到达；若选择守村路线，则须真实解除断旗关的禁令后通过。把首图的实质动作放在站内。关门处的出发选项只确认出发，choice.open=false。玩家可以暂不出发。首图入口无需交钱、交物或先去别处开路。',
    openingConcert(request) && !scope &&
      '这张首站可以很小：在关外摆一个能直接到达的台口。使用 episode、site.open=true、site.scenery="recipe/inn-courtyard-v1"、site.music="market-reel"，音乐台初态 playing。一位本地乐手加一个可亲自做完的旁听选择就能成一场戏。听完曲终可用 rest-stage；不想留下也能回去。依照玩家原话决定是否邀请他参与。用能跨状态成立的简短物件名称和说明，舞台开演或歇息由真实物件显示。',
    openingConcert(request) && scope &&
      '首站用旅店庭院组合，site.open=true。台口安排本地乐手和初态为 playing 的 music-stage，宿主加入 market-reel。给来旁听的玩家一条按曲目与台上、台下真实动作展开的路线，可选择继续听或自由离开，参与演出须符合玩家原意。',
    !feedback && preference==='fast' && !scope &&
      '旅人选了尽快可玩。先交一处可抵达的现场和一件能结算的事，多用已有场景、角色和动作。按玩家所求做，较大的目标先给一个能兑现的步骤。',
    !feedback && preference==='fast' && scope &&
      '旅人选了尽快可玩。选现成构图和共享操作，把写作集中在玩家所求的事情和可兑现的活动。',
    !feedback && preference==='careful' &&
      '旅人选了精心设计。让玩家凭人物的处境和现场线索作决定，并能回访结果。后续按旧决定改变机会、代价或人物所做的事。',
    JSON.stringify({ story: request.story, trigger:a.trigger, clues: a.clues, recent: a.evidence, committedEvents: a.causalEvents,
      world: a.world, previous: request.previous,
      writingScope:request.writingScope,deliveryScope:scope,
      recentPlay: request.recentPlay?.map(({name,anchor,novelty,lastAction}) => ({name,anchor,novelty,lastAction})), playerExperiences:request.experiences,
      relatedHistory:request.relatedHistory, publicOpportunities:request.publicOpportunities,
      storylinePlay:request.storylinePlay, continuationBudget:request.continuationBudget,journey:request.journey,
      latestIntent:request.story?.detail, quest: request.quest, donated: request.donated,
      host:request.planningFacts && {capabilities:request.planningFacts.capabilities, intents:request.planningFacts.intents,
        settledChoices:request.planningFacts.choices,required:request.planPredicates,attempts:request.attemptAllowance} }),
    a.world.frontier && '故事在同一片奇幻大陆。' + whitePlaceNames.village + '有暖灯、商队和旅店，断旗关留着旧王国的魔法。伊芙引路，洛安守关，玛菈经营旅店。路引、伤药和其他经历以 frontier 已记录的事实为准。',
    '按玩家眼下要解决的问题划分一章。同一批货的收据、货签和处理决定可以在现场接着做。寻人要能救到人，借车、捆绳和交货能一起完成。观演使用实际舞台和乐曲；听完可以离开，愿意帮忙或合奏才接着做。',
    '对白、选项、旅程提示、文书和世界证据使用人物称呼、地名、曲名及玩家能做的动作。素材、对象和动作的技术编号只填结构化字段。人物说自己看到了哪里，或下一步能去哪儿。“想听就来，前排还有位子。”足以招呼听众。实际有收费或约定时，说明金额或约定内容。',
    (request.journey?.kind==='opening' || !request.journey && request.story?.origin===white.village) &&
      '首站的断旗关通道由游戏提供。填 anchor=seed/white/gate、site.open=true、route=null，从站内可亲手查验的线索或决定开始，无需另加过关节点。去公会的人可以接一件具体悬赏、做完并领到说好的结果。',
    request.journey?.kind==='chapter' &&
      '新章填 episode.anchor=journey.anchorId、episode.route=null。原地发生的事用 site=null，把首个 choice 放在该起点。'+
      '新地图由起点旁的通道进入，走南口回到原起点旁。如果通道一开始就能走，填 site.open=true。若需先做一件事，填 site.open=false。'+
      '从原地区可做的动作开始，用其中一个动作的选项 open=true 打开通道并留下 next。让玩家之后亲自从起点的通道进入新地图。沿用已有道路、物品和未完的约定。',
    request.journey &&
      '同章查线索、问人、走路要接着解决同一件事。到确有结果时再结章。留下未决问题或新机会时，让结尾给出可从已知人物或地标开始的不同做法，由玩家决定要不要继续。',
    request.writingScope?.compact && (scope?'本轮可用写作余量较短。优先复用场景组合和现有机制，先满足这次交付的范围。':
      '本轮游玩余量较短。多用已有场景和熟人，先完成一件有独立结果的事。已接下的承诺优先，玩家明确要去新地点就交付可进入的小场景。'),
    scope==='complete_scene' &&
      '本次交付 complete_scene。围绕玩家的目的写一场能亲手完成的活动。experiencePlan.routes 填 null，游戏从实际选项计算每一条路线，无需复述剧情或估时。成功结尾写进 chapterEnds。每条成功路线都要有实际操作或可回访的世界变化。保留自愿离开的选项。',
    scope==='complete_scene' &&
      '自愿谢绝或离开的选项用 next=null，只在 experiencePlan.optionalExits 填 declined 或 abandoned。确实以失败结束本章时，才在 optionalExits 与 episode.playContract.chapterEnds 为同一个选项登记 failed。',
    scope==='entry_fragment' &&
      '本次明确交付 entry_fragment。写出可亲自开始的现场步骤，在 experiencePlan 标明 firstAction 和 remainingWork。活动保持部分完成，chapterEnds 不登记成功。',
    scope && '下一站用 earlyLead 写一个自然且无剧透的建议。after 绑定前两项玩家操作中会让当前活动继续的现场选项（enter 自动抵达不计），anchorId 填已在场的出发点，label 写给玩家看的短题，words 写玩家确认后的目的。继续当前活动无需选下一站。后继方向保持独立，不假设这里的结果。',
    '用熟人的原身份。新角色从 people 选固定站位的外观。featuredPeople 只给同一位已有主角使用。新地图出生在 (floor(width/2), height-3)，回程在同列的南边界。',
    scope ? '同一次写作选 sceneKitPlan 并写人物、线索、动作和结果。选组合时 site 只写 open、passage、people、encounters。给每位人物、告示、物件或遭遇填槽位 slot 和自己的短 id，后续事件通过 local/短id 引用。fixture 槽填写对应物件 kind，land 只能用所选构图登记的矩形。宿主负责地形、装饰坐标、图集版本和声景。'+
      '需要移动某个可调整的站位时填 overrides=[{slot,position:"alternate"}]。简例：sceneKitPlan={kitId:"kit/roadside-station/v1",variant:"oak-crossroads",overrides:[]}，site.people 可用 {slot:"reception",id:"keeper",name:"守驿人唐茵",role:"resident",text:"想歇脚，就沿土路走到石屋。",persona:null,fixture:null}。'+
      '最近场景的构图、动作与结果可参考 recent。让本场的行动和结果有实际变化。新地点确实需要其他地形、现有道路或不同活动时，使用旧 site 完整格式，并填 customScene 的 reason 和具体 explanation。自定义可沿用 recipes，无需逐段写装饰围墙。能力或资源缺口可直接说明。'+JSON.stringify(authorKitChoices(request)) :
      '游戏按 site.scenery 布置场景。填 recipes 中的组合 ID 或 null。样式、位置和事件各用已有栏位，人物和互动道具由你在 site.people 里放好。素材目录中的 props 按种类、素材、变体排列，recipes 含用途、配色、交互、声景和布置使用的景物。' + JSON.stringify(presentationChoices()),
    '门闩打开后可通行。music-stage 控制舞台状态和全场同一首乐曲。market-reel 在正文中称《集市回旋曲》。不同听曲位置可以通向不同人物回应、景物或走法。当前乐手用静态站位，曲子随舞台开演与收场播放或停止；请按实际效果写，避免承诺弓鼓手势、坐下动作、曲子自然播完或座位间的音色与音量差异。',
    capabilities.includes(choiceActionContract) &&
      'episode.choiceContract 填 "choice-actions/v1"。每个现场 choice 选项必填 action.kind。decision 对应真实的取舍或处理，observe 查实际线索，express 表达偏好并得到人物回应，continue 继续交谈。观察、表达和继续可以不改物资或地图，也不能用来结算救人、奖励、交付或承诺。自动触发的选项不填 action。',
    scope && capabilities.includes(choiceActionContract) &&
      '普通选项优先简写为 {label,outcome,next}，现场选择加 action，traverse 加 via。需要收支、开路、人物反应记录、来访或地形变化时改用完整选项，保留全部效果字段。操作设施仍用 fixture 格式。',
    capabilities.includes(choiceActionContract) &&
      '共享操作填 action.kind="fixture"，operation 为 open-latch、load-grain、take-grain、deliver-grain、start-performance 或 rest-stage，目标是节点 at。只有装粮填 from，选紧挨空车的粮架 local/id，其余填 null。取粮进背包，交粮须当面，witness.at 与 at 相同。填 null 或下一步短语作为 followup。若为操作的附带服务付金币或草药，用 action.cost，否则填 null。宿主生成按钮、结果和物资变化。flavor 填人物反应或 null；fixture.changes 填 []。板车留在原地。',
    !capabilities.includes(choiceActionContract) && capabilities.includes('site-fixtures/v2') &&
      '用 episode.fixtureActions 写共享操作，每项填 kind、node 和 option，对应一个 choice 选项。open-latch 操作当地关门；load-grain 操作当地空车，from 填紧挨着的粮架短 id，把粮架上的粮装车；take-grain 从满车或粮架取一份粮放进行囊；deliver-grain 当面交一份行囊里的粮，witness.at 填同一位收货人；start-performance 和 rest-stage 切换当地舞台。fixture.changes 填 []。取粮的 gain 和交粮的 pay 由宿主填一份 grain。板车固定在原地，按实际装卸和路线写动作。',
    a.world.fixtures?.length &&
      'world.fixtures 给出眼下的物件状态、所在地点和来源。actions 到现场才可操作。续写如果依赖某件物品现在的状态，proposal.reads 写 {kind:"fixture-state",fixtureId:该物件id,state:当前值}。追溯已发生的改变可引用 lastChangedBy。已有物件按现状写，新增共享操作限本段新物件与当面交粮。',
    (a.world.frontier?.breadSack || a.world.frontier?.breadShelfSeenEvent) && '第一炉面包：foundEvent 是读过空袋纸条，breadShelfSeenEvent 是看到架上带红线记号的面包，testimonyEvent 是听过玛菈说明。decision 才是玩家决定了去向。ration-collected 是领到一份口粮。loaded-for-old-post 证实装车，送达仍需实际事件。',
    a.world.frontier?.bell && 'bell 记录当前这场交手是谁敲了军钟（rowan 为洛安，player 为玩家），eventId 对应真实敲钟事件。给药只说明洛安能上墙。',
    '让每个已接的承诺落到能操作的一步，改变物资、通路、服务、已知线索或人物安排，并留下可回访的结果。接受、拒绝和交付要由玩家当面选择。真到领赏的时刻才结算。如果能用接单前的胜利结算，接单时只讲悬赏目标。',
    '悬赏若先打赢再找人领赏，胜利节点只推进到领赏。completionNodeIds 只列领赏节点，payoffRefs 指向其实际收益，领赏选项留下回访记录，targetRefs 填领赏对象，allowPriorEvidence 填 false。若胜利即领赏，把实际收益、payoffRefs 和回访记录都放在胜利节点，targetRefs 只填本站唯一敌人。',
    '分期要让玩家在本段做成一件事，按剩余篇数续接 world.promises。旧约处理仍回原回访点，兑现原来答应的结果。continuationBudget.due 中已到期的约定要在本段给出现场出口。',
    request.planningFacts && '把 proposal 的依据系在真正导致这件事的行动上。reads 只记写作时已成立且内容依赖的事实。现有能力或素材实在无法满足目标时，只说明最小缺口。',
    'recentPlay 的 novelty 是当时提供的玩法，玩家实际做到哪一步或怎样谢绝要看 lastAction。用这次行动带来的新条件推进。relatedHistory 区分因果、钉住的旧目标、当事人见证和共同对象。人物只说亲历或有出处的转述。',
    mostlyReading && '玩家在「'+recent.map(p=>p.name).join('」「')+'」连续用交谈、翻看或入场推进。若还有事要做，让玩家利用身边的人、东西或路亲自走、操作或带回实际结果。玩家只想听故事或人物确实要告别时，可以保留这段谈话。',
    '推理先写出事情经过，给玩家可独立查阅的原始材料和第一手证词。让当事人说出自己认人、认物或认路的理由，以及亲眼所见到哪里为止。让玩家提出合理假说，并以不同的 next 指向不同地点、证物或核对顺序；单靠换一句按钮文字没有产生不同查验。',
    '在原始文书、开场旁白和任务提示中保留线索，让玩家自己拼出答案。误判路线先找到能质疑原判断的新证据，再进入新的 decision 让玩家明确改判或暂缓。最终总结只在玩家作出最后判断后出现，写清证据能支持的结论、来源和还待查明的事。用文书和证词留出回看入口。',
    'moments 通常用 5 到 8 个事件，含所有分支最多 '+maxEpisodeMoments+' 个。合并过场，把篇幅留给现场操作和行动后果。next 只能向前推进，允许分支汇合，不能回到已结算的事件或指回自身。分支结束填 next=null。',
    '给审读说明真正引出这件事的行为、玩家如何解决新问题、回访能核对的结果，以及这次与最近经历的实际区别。休息、谢绝和收尾也能提供重要信息。说明留在 editorial。',
    a.world.roads && 'firstPassage 记录玩家实际经过的步道，只在有原事件时才能追溯开路者。路线决定结果时用 traverse。两条路通往不同地区时，抵达本身可以是结果。通往同一地点时要有不同的取舍或结果。',
    request.journey?.kind!=='chapter' && a.world.ports?.length && '需要新通路时从 world.ports 选不同地区的空路口。可以穿过新地图连到两头。留在旧地图时，让玩家在现场决定是否开近道。',
    a.world.mechanisms?.length && '机关的 land 是当前地面，lastAdjustment 是实际扳闸，crossed 才是亲脚过渠。用对应的行动编号写经历。',
    a.world.valley && '井边问路和替婆婆收麦是两件事。分水方向说的是现在。北驿按实际 cargo 批次、数量和起运、抵达事件写历史，selectedLoad 表明玩家亲自点名过这担货。散货没有可追溯的货单。',
    a.world.work?.length && '分水、搭桥、做食物、兑货、对照证据或操作旧机关的结果跟随实际 work。既有操作的费用只结算一次。两份证据可以在不同地点找齐。',
    a.world.workAfterOpening?.length && '停办的操作要先让玩家当面恢复服务，再等他亲手操作。选择继续停办时也应有可走的后续或自然收尾。货单只用实际剩余批次。',
    '步行到旧地标可直接触发 reach。若任务要求踏上刚铺好的桥或路，用 changed-land 等待玩家踩上本分支实际改变的地面。抵达、采集和过路只记录实际行为和现场发生的事。',
    'world.abilities 的 learned 记录跨区保留的招式，available 是当前能用的招式。侧步可避开锁定位置的攻击，格挡要面向来袭方向。留出基础移动、普通攻击和可绕行的路。pursue 苔团靠近碰撞，mark 原地预告一格泥印，guard 甲卫预警直线、首次受伤后改用落点震击，收招时可反击。charge 卷角兽沿箭头直线冲锋，侧让后可趁其眩晕反击。moth 晶翅蛾先攻击旅人周围一圈，随后攻击原中心一格，先站定再移动。fox 灯尾狐前两声记住旅人落脚处，第三声两处同时起火，等第二声再走出爪印。单只动物只写 evade、不写 victory 时，躲开后能与它亲近。遭遇请用贴合外形的名字。',
    '后续目标若用得上已经学会的招式、亲手打开的近路或有凭据的熟人帮助，让它实际改变走法、取物或交付方法，同时保留普通走法。用现场行动引出允许迁移的熟人或新访客。抵达提示先告诉玩家去哪里、看什么。',
    feedback ? '上稿的问题：' + feedback : ''
  ].filter(Boolean).join('\n\n');
}

export function knownEpisodeFacts(request) {
  const {world,clues,causalEvents}=request.activity;
  return [...new Set([world.frontier?.guardEvent,...(clues ?? []).map(e=>e.eventId),...(causalEvents ?? []).map(e=>e.eventId),
    ...(request.relatedHistory ?? []).map(e=>e.id),...(world.people ?? []).flatMap(p=>p.witnessed ?? []),
    ...(world.localEvidence ?? []).map(e=>e.eventId),...(world.valley?.localEvidence ?? []).map(e=>e.eventId),
    ...(world.fixtures ?? []).map(e=>e.lastChangedBy),...(request.recentPlay ?? []).map(e=>e.lastAction?.eventId),
    ...(request.experiences ?? []).map(e=>e.eventId)].filter(id=>typeof id==='string' && id.length))];
}

function reviewEpisode(episode,request,editorial) {
  const contract=episode.playContract, promises=contract?.promises ?? [];
  // Only the standard wishes promise these particular experiences. Free text can ask for other things.
  if(request.journey?.kind==='opening' || !request.journey && request.story?.origin===white.village) {
    const wish=request.journey?.goal ?? request.story?.detail,site=episode.site;
    if(episode.field?.kind!=='recital' && openingConcert(request) && (!site?.people.some(p=>p.fixture?.kind==='music-stage' && p.fixture.initial==='playing') ||
      !site.people.some(p=>personRole(p.role))))
      throw Error('玩家选了听乐队演出。请让乐手和正在演出的舞台在首站出现。');
    if(wish===firstStops[2] && site && (!episode.moments.some(n=>n.choices.length>1) ||
      !episode.moments.some(n=>n.choices.some(c=>c.visitor || c.open || c.land)) &&
      !episode.changes?.some(p=>p.kind==='move-resident')))
      throw Error('玩家要找送粮人。请让玩家在第一站作出判断，并且能实际找到人、放行或打通救援通路。');
  }
  // These references are visible in the prompt. bindCandidate still checks each one against the branch.
  const facts=new Set(knownEpisodeFacts(request));
  for(const id of [...(contract?.intentEventRefs ?? []),...(contract?.factsUsed ?? []),...(editorial?.sourceEventIds ?? [])])
    if(!facts.has(id)) throw Error('剧情契约引用了未提供的事实 '+id+'。请改用本次行动或可查证的旧记录。');
  const task=/(?:悬赏|委托|任务|差事)/;
  const acceptance=/(?:接受|接下|领下|揭下|承诺).{0,24}(?:悬赏|委托|任务|差事)|^(?:接|领)(?:这个|这份|一份)?(?:悬赏|委托|任务|差事)/;
  const outcomeAcceptance=/(?:你|旅人)(?:便|当场|亲口|已经|已)?(?:接下|接受|领下|答应).{0,24}(?:悬赏|委托|任务|差事)|(?:悬赏|委托|任务|差事).{0,8}(?:已登记在你名下|记在你名下)/;
  const assent=/^(?:点头|答应|同意|接下|我来办|我来帮|就这么办)(?:吧|。|！|$)/;
  const knows=/知道你(?:私下|悄悄|暗中)|(?:隔着|远在).{0,12}(?:听到|看见)你/;
  const number={一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10};
  const asset={金币:'gold',赏金:'gold',粮:'grain',口粮:'grain',麦子:'grain',草药:'herb',药草:'herb'};
  const goods='([一二两三四五六七八九十]|[0-9]{1,2})[枚份袋捆株把棵块]?(金币|赏金|口粮|麦子|草药|药草|粮)';
  const gained=new RegExp('(?:结清|实付|付给你|奖励你|递给你|给了你|交给你|你收到|你获得|你领到|往你手里(?:塞|放)了)'+goods);
  const paid=new RegExp('(?:你花了?|你付了?|你交出|你付给.{1,10}|你交给.{1,10})'+goods);
  const problem=(node,line,note)=>{throw Error('节点 '+node.id+'「'+line+'」'+note);};
  for(const node of episode.moments) for(const [index,c] of node.choices.entries()) {
    const declared=acceptance.test(c.label)?c.label:outcomeAcceptance.test(c.outcome)?c.outcome:
      assent.test(c.label) && task.test(node.text)?node.text:null;
    if(node.on==='choice' && declared &&
      !promises.some(p=>p.acceptedBy.nodeId===node.id && p.acceptedBy.choiceIndex===index))
      throw new EpisodeCheckError('节点 '+node.id+'「'+declared+'」的承诺未实现。补上真实目标、完成动作、兑现效果和可回访记录。',
        'unbound_promise',['episode','moments',episode.moments.indexOf(node),'choices',index],undefined,{nodeIds:[node.id],choiceIndexes:[index]});
    const source=[node.text,...(node.reading?.paragraphs ?? []),c.outcome,c.witness?.text ?? ''].find(line=>knows.test(line));
    if(source && !contract?.factsUsed.length)
      problem(node,source,'缺少角色知情来源。写明亲历、转述或可核实的事实编号。');
    for(const [pattern,field] of [[gained,'gain'],[paid,'pay']]) {
      for(const clause of c.outcome.split(/[，。！？；]/u)) {
        if(/^(?:等|若|如果|本来|原先|曾经|说起)/.test(clause)) continue;
        const claim=clause.match(pattern);
        if(claim && (c[field]?.item!==asset[claim[2]] || c[field].amount!==(number[claim[1]] ?? Number(claim[1]))))
          problem(node,clause,'所述物资与实际背包变化不符。请核对 '+field+' 的物品和数量。');
      }
    }
  }
  for(const p of promises) {
    if(!p.defer) continue;
    const stage=episode.moments.find(n=>n.id===p.defer.nextStepNodeId);
    if(stage && /^(?:(?:请|先|只能|只好)?等待?|等候).{0,14}(?:消息|来信|通知|回音)/.test(stage.text))
      problem(stage,stage.text,'只要求等待。分期必须让玩家现在做一件能产生记录的事。');
    if(request.continuationBudget && p.defer.withinParts>Math.min(request.continuationBudget.remainingParts,
      request.continuationBudget.remainingAttempts ?? Infinity))
      throw Error('节点 '+p.acceptedBy.nodeId+' 的延期超出剩余续写范围。请在本段完成，或给出明确的失败出口。');
  }
  const settlements=contract?.settlements ?? [];
  for(const entry of settlements) {
    const source=request.activity.world.promises?.find(p=>p.acceptedEventId===entry.acceptedEventId && p.promiseId===entry.promiseId);
    const issue=settlementProblem(episode,entry,source);
    if(issue) throw Error('节点 '+entry.by.nodeId+' 无法处理原承诺。'+issue);
  }
  for(const due of request.continuationBudget?.due ?? [])
    if(!settlements.some(entry=>entry.acceptedEventId===due.acceptedEventId && entry.promiseId===due.promiseId))
      throw Error('分期承诺 '+due.promiseId+' 已到续写界限。请给出完成、失败或由玩家明确放弃的现场出口。');
}

function chapterOpensFromSource(episode,world,sourceRegion) {
  const places=new Set(world.places.filter(place=>place.region===sourceRegion).map(place=>place.id));
  const nodes=new Map(episode.moments.map(node=>[node.id,node]));
  const pending=[episode.moments[0].id], seen=new Set();
  for(const id of pending) {
    if (seen.has(id)) continue;
    seen.add(id);
    const node=nodes.get(id);
    if (!node || node.on==='enter' || node.on==='traverse') continue;
    const here=node.on==='choice' || node.on==='reach' ? places.has(node.at) :
      node.on==='work' ? places.has(workPlace(node.at)) : node.at===sourceRegion;
    if (!here) continue;
    for(const choice of node.choices) {
      if (!choice.next) continue;
      if (choice.open) return true;
      pending.push(choice.next);
    }
  }
  return false;
}

export async function writeEpisode(dir, raw, request, packageId, mechanism) {
  const {authorBasis: _basis,...content} = raw;
  assertChoiceActionBindings(content.episode ?? {});
  assertFieldEnvelope(request,raw);
  const d = sceneEpisodeDraft.parse(content), draftSite=d.episode.site;
  const scope=mechanism?undefined:request.deliveryScope;
  const manualLayout=draftSite && 'width' in draftSite;
  if(d.customScene && (!manualLayout || d.sceneKitPlan) || scope && manualLayout && !d.customScene)
    throw Error('手写新图时须用 customScene 说明为何需要自定义布置。');
  if(d.customScene && draftSite.props.filter(p=>p.kind==='wall-fragment').length>20)
    throw Error('自定义图有过多装饰墙段。请用场景组合或为玩法保留必要的墙。');
  if(d.sceneKitPlan) d.sceneKitPlan=matchKit(d);
  const layout=d.sceneKitPlan ? compileKitSite(draftSite,d.episode.moments,d.sceneKitPlan,d) : composeSite(draftSite,d.episode.moments);
  const openingPassage=!mechanism && openingKitPassage({...d,authorBasis:_basis},request);
  const authored={...d.episode,site:d.sceneKitPlan ? layout : draftSite};
  const compiled=compileAuthoredChoices(openingPassage ? normalizeOpeningKitPassage(authored,openingPassage) : authored);
  for (const resident of [
    ...(d.episode.site?.people ?? []),
    ...compiled.moments.flatMap(moment=>moment.choices.flatMap(choice=>choice.visitor ? [choice.visitor] : [])),
  ]) {
    if (resident.persona && !localAppearanceId.safeParse(resident.persona.appearanceId).success)
      throw Error('当地人物 '+resident.id+' 的外观请从 people 目录中选择。伊芙、洛安和玛菈沿用固定身份。');
  }
  const site=openingPassage ? compiled.site : layout;
  const e = {...compiled,site};
  if(request.journey?.kind==='opening' || !request.journey && request.story?.origin===white.village) {
    if(!site || e.anchor!==white.gate || e.route || !site.open) {
      if (d.sceneKitPlan) throw new EpisodeCheckError('首张组合图须从断旗关直接往返。请用 seed/white/gate、site.open=true、route=null，把代价和关卡选择留在站内。',
        'opening_kit_passage',['episode','site','open']);
      throw Error(legacyOpeningPassageFailure);
    }
  }
  if(request.journey?.kind==='chapter') {
    if(e.route) throw Error('普通新章的 episode.route 必须填写 null。新地点会用 journey.anchorId 旁的通道往返。');
    if(request.story?.origin!==request.journey.sourceRegion)
      throw Error('story.origin 必须与 journey.sourceRegion 一致，并指向章起点所在的地区。');
    const anchor=request.activity.world.places.find(p=>p.id===request.journey.anchorId && p.region===request.journey.sourceRegion);
    if(!anchor || e.anchor!==anchor.id)
      throw Error('这段旅程从玩家已知的地点开始。请用 '+request.journey.anchorId+' 作入口。');
    if(site && !site.open && !chapterOpensFromSource(e,request.activity.world,request.journey.sourceRegion))
      throw new EpisodeCheckError('新章通道关闭。请从原地区「'+request.journey.sourceRegion+'」可做的行动开始，给可到达的后续选项填写 open=true，并接上 next。'+
        '玩家完成前置行动后才能在「'+anchor.id+'」使用通道。','chapter_passage_unreachable',['episode','site','open']);
    if(!site && (e.moments[0].on!=='choice' || e.moments[0].at!==anchor.id))
      throw Error('没有新地图时，请把第一项现场选择放到 '+anchor.id+'。');
  }
  for(const n of e.moments) if(n.on==='enter' || n.on==='reach') {
    const claims=[n.text,...n.choices.flatMap(c=>[c.label,c.outcome])];
    if(claims.some(line=>/(?:你|旅人)(?:已(?:经)?|便|主动|亲自|当场|郑重)?(?:答应|承诺|委托|托付|接下(?:了|这|委托|任务)|交出|交付|递交|付钱|付给|(?:把|将).{1,12}(?:交给|托付给))/.test(line)))
      throw Error('节点 '+n.id+' 只是抵达。请把接受委托、交付或托人办事放到玩家明确操作的 choice，并给出真实后果。');
  }
  if (e.route) {
    const ports=request.activity.world.ports ?? [], a=ports.find(p=>p.id===e.route.from), b=ports.find(p=>p.id===e.route.to);
    if(!a || !b || a.region===b.region) throw Error('route 的两端须是 world.ports 中两个不同旧地区的空路口。');
  }
  for (const node of e.moments) {
    if(node.on==='enter' && request.activity.world.roads) {
      const names=new Set(request.activity.world.roads.filter(r=>r.from===node.at || r.to===node.at).map(r=>r.name));
      if(e.route && node.at==='site') names.add(e.route.label);
      for(const name of names) if(node.text.split(/[，。！？；]/u).some(line=>{
        const i=line.indexOf(name);
        return i>=0 && /^(?:你(?:要|得|可以|需要)?)?(?:从.*)?(?:沿着?|经由?|走|取道|通过|从)$/.test(line.slice(0,i).trim()) &&
          /^(?:进|到|往|去|回|返回|前往|抵达|下到|上到)/.test(line.slice(i+name.length));
      })) throw Error('节点 '+node.id+' 写明要走「'+name+'」，enter 却会在从任何入口抵达时结算。请用 traverse 绑定实际出发地和步道。');
    }
    if (node.on === 'choice') node.at = node.at.replace(/^local\//,'');
    for (const c of node.choices) {
      if(c.witness) c.witness.at=c.witness.at.replace(/^local\//,'');
      if(c.visitor) c.visitor.near=c.visitor.near.replace(/^local\//,'');
    }
  }
  for (const patch of e.changes ?? []) {
    if(patch.kind==='move-resident') {
      if(request.activity.world.people?.find(p=>p.entityId===patch.person)?.movable===false)
        throw Error('这位居民正在负责固定地点的事务，不能迁移。');
      patch.near=patch.near.replace(/^local\//,'');
    }
    if(patch.kind==='evidence') patch.at=patch.at.replace(/^local\//,'');
  }
  for(const promise of e.playContract?.promises ?? []) {
    const local=id=>id.replace(/^local\//,'');
    promise.targetRefs=promise.targetRefs.map(local);
    promise.targetRefs=settlementTargets(e,promise);
    promise.revisitRefs=promise.revisitRefs.map(local);
    for(const {expectedEffect} of promise.payoffRefs) if('at' in expectedEffect) expectedEffect.at=local(expectedEffect.at);
    if(promise.defer && 'at' in promise.defer.finalEffect) promise.defer.finalEffect.at=local(promise.defer.finalEffect.at);
  }
  for(const ending of e.playContract?.chapterEnds ?? []) for(const goal of ending.nextGoals ?? [])
    goal.anchorId=goal.anchorId.replace(/^local\//,'');
  compileFixtureActions(e);
  checkEpisode(e, request.activity.world.places, request.activity.world.areas,undefined,request.activity.world.work,request.activity.world);
  const delivery = checkExperiencePlan(e,d.experiencePlan,scope,request.activity.world);
  const opening = request.journey?.kind==='opening' || !request.journey && request.story?.origin===white.village;
  if (site && !mechanism && (opening || request.journey?.kind==='chapter') &&
    !e.moments.some(n=>n.on==='choice' && site.people.some(p=>p.id===n.at)))
    throw Error(opening?'首站需要在当地提供可以亲手决定的事，请把具体选择放在站内人物或告示前。':
      '请在新地点放一处玩家可以亲自作决定的互动。');
  reviewEpisode(e,request,d.editorial);
  if (['reeds','terraces'].includes(request.story?.choice) && !site) throw Error('玩家选了去芦湾或梯田，请提供可进入的地点。');
  const play = describeEpisode({...d,episode:compiled},request.activity.world);
  if(openingPassage) play.openingPassage={...openingPassage,path:'/episode/site/open',oldValue:false,value:true,
    redundantChoiceOpenPath:'/episode/moments/0/choices/'+openingPassage.choiceIndex+'/open'};
  if(delivery) play.delivery=delivery;
  if(d.sceneKitPlan) play.sceneKit={id:d.sceneKitPlan.kitId,variant:d.sceneKitPlan.variant,compiledProps:site.props.length,
    authoredProps:0,layoutBytes:Buffer.byteLength(JSON.stringify(d.sceneKitPlan))+Buffer.byteLength(JSON.stringify(draftSite))};
  if(mechanism) {play.novelty=mechanism;play.pattern=mechanism.structure;}
  const repeated = [...(request.recentPlay ?? []).slice(-5),...(request.storylinePlay ?? []),...(request.publicOpportunities ?? [])].find(other =>
    other.pattern===play.pattern || !mechanism && other.novelty?.experience?.core===play.novelty.experience.core);
  if(repeated&&draftSite&&e.field?.signal){
    const f=e.field.signal;
    throw Error('与「'+repeated.name+'」的传信玩法重复。保留玩家指定的地点，使用 signal 对象。更换模仿顺序（当前 '+
      f.copy+'）、查验依据（当前 '+f.test+'）或让帮手从可达变为失联，不能只改名或更换美术。');
  }
  if (repeated)
    throw Error('这一段与「' + repeated.name + '」的核心体验重复，操作顺序是 ' + play.events.map(n => n.on).join(' → ') +
      '。依据本次行动，修改玩家要解决的实际目标、路线或战斗约束、取舍，或可在现场核验的后果。更换人物和小额奖励不能改变玩法。');
  const width = site?.width ?? 14, height = site?.height ?? 10, center = Math.floor(width / 2);
  const terrain = Array(height).fill((site?.ground ?? 'g').repeat(width));
  for (const p of site?.patches ?? []) paintLand(terrain, p);
  const regionId = packageId + '/scene', exitId = packageId + '/return';
  const lead=d.experiencePlan?.earlyLead;
  const earlyLead=lead && {...lead,anchorId:site?.people.some(p=>p.id===lead.anchorId.replace(/^local\//,'')) ?
    packageId+'/'+lead.anchorId.replace(/^local\//,'') : lead.anchorId};
  for(const prop of site?.props ?? []) prop.assetId ??= propAssetId(prop.kind,prop.variant);
  for(const encounter of site?.encounters ?? []) encounter.assetId ??= encounterAssets[encounter.behavior];
  for(const person of site?.people ?? []) if(person.persona)
    person.persona.bundleId ??= characterBundles.get(person.persona.appearanceId)?.id;
  for(const node of e.moments) for(const c of node.choices) if(c.visitor) {
    c.visitor.persona ??= null;
    if(c.visitor.persona) c.visitor.persona.bundleId ??= characterBundles.get(c.visitor.persona.appearanceId)?.id;
  }
  const map = {
    id: regionId, name: d.name, english: d.english, note: d.arrival, seed: parseInt(packageId.slice(-6),16),
    width, height, terrain, blocked: Array(height).fill('0'.repeat(width)),
    spawn: { x: center, y: height - 3 }, exits: [{ id: exitId, x: center, y: height - 1, direction: 'down' }],
    props: site?.props ?? [], decorations: [], episode: e, episodeOrigin: request.story?.origin,
    ...(delivery && {deliveryScope:delivery.scope}),...(earlyLead && {earlyLead}),
    ...(request.journey?.rootEventId && {journey:{rootEventId:request.journey.rootEventId,
      intentEventId:request.journey.intentEventId,depth:request.journey.depth}}),
    places: (site?.people ?? []).map(p => {
      const id=packageId+'/'+p.id,human=personRole(p.role);
      return {x:p.x,y:p.y,id,name:p.name,text:p.text,kind:human?(p.role==='trader'?'merchant':'speaker'):p.role,
        ...(human && {appearance:p.persona?.appearanceId ?? appearanceFor(id),persona:resolvePersona(p.persona,packageId) ?? undefined})};
    })
  };
  const file = 'regions/scene.json';
  const presentationDependencies = bindPresentation(map);
  const manifest = { formatVersion: 2, packageId, version: '1.0.0', mode: 'append', hostApiVersion: 1,
    assetCatalogVersion: presentationDependencies.profileId, presentationDependencies, dependencies: ['seed'], target: request.target,
    attachment: { anchorId: e.anchor, entryRegionId: regionId, returnAnchorId: exitId },
    requires: [{ kind: 'entity-exists', entityId: e.anchor }], files: [file] };
  await mkdir(path.join(dir, 'regions'), { recursive: true });
  await writeFile(path.join(dir, file), JSON.stringify(map));
  await writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
  return play;
}
