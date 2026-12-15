import {generationFailure} from '../contracts/generation-feedback';
import type {Project} from '../runtime/director';

type Timing = {samples:number; lowMs?:number; highMs?:number; mockWriteMs?:number};
function spentTime(ms:number) {
  const seconds=Math.floor(ms/1000);
  if(seconds<1) return '不足 1 秒';
  if(seconds<60) return seconds+' 秒';
  return Math.floor(seconds/60)+' 分钟'+(seconds%60?' '+seconds%60+' 秒':'');
}
const duration = (ms:number) => {
  const seconds = Math.max(1,Math.ceil(ms/1000));
  return seconds < 90 ? seconds+' 秒' : Math.ceil(seconds/60)+' 分钟';
};
const productionLabels:Record<string,string>={
  queued:'路引已受理',preparing:'正在核对地点和素材',authoring:'正在写作',waiting_auth:'作者需要登录',waiting_approval:'作者正在等候授权',
  waiting_provider:'正在等候作者服务',provider_retry:'作者服务正在重试',validating:'正在检查地图',repairing:'正在修订已保存的草稿',
  waiting_for_sync:'正在等待游戏同步，已保存进度',reviewing:'正在审读任务和对白',
  packaging:'正在整理地图',staged:'地图已备好',active:'地图已接入',suspend_requested:'正在等候停工确认',suspended:'已停工，草稿已保留',
  stop_unknown:'正在核对作者状态',cancelled:'本次生成已停止',failed:'这次制作遇到了问题',timed_out:'本次制作时间已用完'};
const authorWait = new Set(['waiting_auth','waiting_approval','waiting_provider','provider_retry']);
const waitingForChat='路引已送出，正在等启动游戏的聊天领取。如果那边已经结束工作，可以在原聊天请它继续领取路引。';
const endedTitles:Record<string,string>={capability_gap:'当前作者无法生成这个去处',asset_gap:'这个去处还缺少素材',cancelled:'本次生成已停止',
  superseded:'已改换目的地',interrupted:'上次生成意外中断',budget_exhausted:'作者额度已用完',failed:'生成失败',timed_out:'生成超时'};
export function hostProgress(job:Project) {
  if (job.authorConfig?.route!=='host') return '';
  const labels={configured:'已登记当前聊天。',awaiting_claim:'路引正在等待当前聊天领取。',
    claimed:'当前聊天已领取路引。',delivered:'当前聊天已交稿。',revoked:'旧请求已停止收件。',
    unknown:job.checkpoint?.draftHash?'游戏已保留一份草稿。':''};
  const last=job.hostLastReportAt?'最近一次聊天回报在 '+new Date(job.hostLastReportAt).toLocaleTimeString()+'。':'';
  return labels[job.hostActivity ?? 'unknown']+last+(job.hostHandedOff?'后续任务已移交给新作者。':'')+
    (job.cancelState==='local_delivery_revoked'?'外面的助手是否已经停下，目前还没收到确认。':'');
}
function stageTitle(job:Project) {
  if(job.budget?.reserveForReviewMs) return '余量不足，审读前已保留原稿';
  if(job.stopReason==='sync_offline') return '同步中断，已保存进度并挂起';
  if(job.authorChanged) return '请确认接手的作者';
  const status=job.productionStatus ?? '';
  if(status==='stop_unknown') {
    if(job.remoteRun?.state==='running') return '作者仍在制作';
    if(job.remoteRun?.state==='waiting_approval') return '作者正在等候授权';
    return '正在核对上次请求，不会重复委托';
  }
  if (endedTitles[job.stage] && status!=='stop_unknown') return endedTitles[job.stage];
  if (job.hostActivity==='awaiting_claim' && authorWait.has(status)) return '等待当前聊天领取路引';
  if(job.runIdentity?.phase==='review' && authorWait.has(status)) return '审读 · '+productionLabels[status];
  return productionLabels[status];
}
export function productionReadout(job:Project,gateLocked:boolean,active:boolean,timing?:Timing) {
  const pct=job.verifiedCompletionPercent;
  const budget=job.budget;
  const reached=active;
  const available=gateLocked && (reached || job.entryState==='ready') ? '地图已经备好。先打开断旗关。':
    reached?'路已接通，可以从路引标出的入口出发。':job.entryReason || (job.entryState==='resources_loading'?'正在载入地图素材。':'');
  const elapsed=budget?.productionBudgetUsedMs ?? 0;
  const expected=timing?.mockWriteMs && job.source==='mock' && job.productionStatus==='authoring' && elapsed<timing.mockWriteMs?
    '本地模拟预计还需 '+duration(timing.mockWriteMs-elapsed)+' 写稿，之后检查地图。':
    timing?.samples && timing.lowMs && timing.highMs && elapsed<timing.highMs && job.productionStatus==='authoring'?
      '依照 '+timing.samples+' 次同类交付，估计还需 '+duration(Math.max(0,timing.lowMs-elapsed))+' 至 '+duration(timing.highMs-elapsed)+'。':
      ['authoring','repairing'].includes(job.productionStatus ?? '')?'现有记录还不能估计剩余时间。':'';
  const time=budget?'已用制作时间 '+spentTime(elapsed)+'。'+(budget.pureSyncMs?'另有同步等待 '+spentTime(budget.pureSyncMs)+'。':'')+
    (budget.softExceeded?'已经过了通常的准备时间。':''):'正在取得制作时间。';
  const progress=job.hostActivity==='awaiting_claim' && authorWait.has(job.productionStatus ?? '') ? waitingForChat :
    pct===10 && job.productionStatus==='authoring'?'已核对这次去处。作者还在写第一份完整草稿。':'';
  const blocker=job.cancelState==='unknown' ? (job.error ?? '作者还没有确认这一轮已经停工。')+
    (job.remoteRun && job.remoteRun.providerUsage==null?'这轮在作者服务中的用量还未取到。':'') : '';
  const failure=generationFailure(job.stage,job.checkpoint?.errors,job);
  return {title:stageTitle(job) ?? '正在核对制作进展',
    detail:blocker ? time+blocker : failure ? failure+time : time+progress+expected,
    percent:typeof pct==='number' && pct>=0 && pct<=100?pct:undefined,entry:available,
    artifact:job.lastMilestone?.label || '还没有已检查的成果。'};
}
export function generationProgress(job:Project|undefined|null, timing:Timing|undefined,
  delivery:string|undefined, paused:boolean, connected:boolean, gateLocked:boolean, now=Date.now()) {
  const result=(title:string,detail:string,step?:number)=>({title,detail,step});
  if (!connected) return result('尚未取得作者状态','正在联系本机作者，暂时无法估时。');
  if (!job) return paused ? result('主动开发已暂停','写下目的地可以重新开始。') :
    result('当前没有生成任务','当你定下去处，或在旅途中做出新的行动，作者会收到线索。');
  if(job.productionStatus==='waiting_for_sync') return result('正在等待游戏同步','进度已保存，纯等待不占制作时间。');
  if(job.productionStatus==='stop_unknown') return result(stageTitle(job),'请打开「新地图进度」查看作者状态。');
  if(job.stopReason==='sync_offline') return result('游戏同步中断，已挂起','恢复连接后可继续原稿。');
  if(job.stage==='timed_out') return result(stageTitle(job),(job.lastMilestone?.label??'已保留路引。')+
    (job.canResume?'请确认追加制作时间，续稿会占用相应的作者调用额度。':''));
  if(job.authorChanged) return result('请确认接手的作者',generationFailure(job.stage,job.checkpoint?.errors,job)!);
  if(job.retryReading || job.draftExhausted) return result(job.retryReading?'审读中断，原稿已保留':'这份草稿已停工',
    generationFailure(job.stage,job.checkpoint?.errors,job)!);
  if (job.cancelState==='local_delivery_revoked') return result(job.stage==='suspended'?'本次制作已暂停':'本次交付已撤回',
    '这次交回的旧稿不会再接入游戏。');
  if (job.stage==='published') {
    if (delivery==='active') return result(gateLocked?'地图已接入，关门尚未打开':'已接入游戏',
      gateLocked?'打通断旗关后即可按路引出发。':(job.story?'可以到路引的入口出发。':'回到游戏，旅途见闻里可以查看去处。'),4);
    if (delivery==='stale' || ['declined','stale','withdrawn','cancel_pending_client_ack'].includes(job.deliveryState ?? ''))
      return result('这次内容未接入','这份路引已失效，可以重新选择去处。');
    if (delivery==='failed') return result('地图暂时没能载入','作者已交稿。可以重新载入地图，也可以先在这里游玩。');
    return result(delivery==='staged'?'地图已备好':'正在接入游戏',
      delivery==='staged'?'回到游戏继续行走或问路，地图会在安全时接入。':'作者已经交稿，游戏正在接收地图。',3);
  }

  const failure=generationFailure(job.stage,job.checkpoint?.errors,job);
  if (failure) return result(endedTitles[job.stage],failure);
  if (job.stage==='queued' || job.productionStatus==='queued') return result('已排队','作者接手这份路引后才会开始准备。',0);
  if (job.productionStatus==='preparing') return result('路引已受理','正在核对去哪儿和需要的素材。',0);
  if (job.hostActivity==='awaiting_claim' && authorWait.has(job.productionStatus ?? ''))
    return result('等待当前聊天领取路引',waitingForChat,1);
  if (job.productionStatus==='reviewing' || authorWait.has(job.productionStatus ?? ''))
    return result(stageTitle(job),'可以打开「新地图进度」查看详情。',job.stage==='validating'?2:1);
  if (job.stage==='validating') return result('正在检查地图','正在检查路线、人物和任务能否实际游玩。',2);
  if (job.stage==='publishing') return result('正在发布地图','检查已通过，正在把地图交给游戏。',3);
  if (job.stage==='running') {
    const elapsed = Math.max(0,now-(job.times?.started ?? job.times?.submitted ?? now));
    const spent = elapsed<1000?'刚刚开始。':'已用 '+spentTime(elapsed)+'。';
    let estimate = '同类任务的用时还不足以估算。';
    if (timing?.samples && timing.highMs && timing.lowMs) {
      if (elapsed < timing.highMs) {
        const lo=duration(timing.lowMs-elapsed), hi=duration(timing.highMs-elapsed);
        estimate='按 '+timing.samples+' 次同类记录，预计还需 '+(lo===hi?hi:lo+' 至 '+hi)+' 完成写作和检查。';
      } else estimate='已超过以往同类任务的常见用时，作者仍在工作。';
    } else if (timing?.mockWriteMs && elapsed < timing.mockWriteMs) {
      estimate='预计约 '+duration(timing.mockWriteMs-elapsed)+' 后完成模拟写稿，随后检查地图。';
    }
    return result(job.attempt && job.attempt>1?'正在修订内容':'正在写作',spent+estimate,1);
  }
  return result('等待作者状态','已接入的地点仍可游玩。');
}

export function firstStopProgress({job,delivery,place,connected,enabled,gateOpen,paused,waitingForAuthorSlot,budgetExhausted}: {
  job?:Project;delivery?:string;place?:string;connected:boolean;enabled?:boolean;gateOpen:boolean;paused:boolean;waitingForAuthorSlot?:boolean;
  budgetExhausted?:boolean;
}) {
  if(place) return gateOpen?{title:'第一站可以出发',detail:'从关门出发，前往「'+place+'」。'}:
    {title:'第一站已备好',detail:'先打开断旗关，再去「'+place+'」。'};
  if(paused) return {title:'这份路引已暂停',detail:'去处还在。可以继续村里的故事，也可以在进度里改写路引。'};
  if(!connected) return {title:'第一站已保存',detail:'暂时连不上作者。连接恢复后会再查询这份路引。'};
  if(enabled===false) return {title:'地图制作未开启',detail:'第一站已保存。你可以先玩村里的故事，在进度里查看作者设置。'};
  if(budgetExhausted && !job) return {title:'创作额度已用完',detail:'第一站的路引已保存。你可以继续村里的故事。'};
  if(budgetExhausted && job && ['failed','suspended','interrupted','timed_out'].includes(job.stage))
    return {title:stageTitle(job) ?? '生成失败',detail:'这次制作没能交付。当前创作额度已用完，路引仍在。'};
  if(!job && waitingForAuthorSlot) return {title:'第一站正在排队',detail:'作者正在处理这份安装里另一局的路引。轮到这局后会开始写作。'};
  if(!job) return {title:'第一站已保存',detail:'路引已记下，等作者接手。'};
  const view=generationProgress(job,undefined,delivery,false,true,!gateOpen);
  if(job.stage==='published' && (delivery==='staged' || job.entryState==='ready') && view.step===3) return gateOpen?
    {title:'第一站已备好',detail:'地图正在接入。路口就绪后就能从关门出发。'}:
    {title:'第一站已备好',detail:'先打开断旗关，地图还要接入游戏才可出发。'};
  const title=job.productionStatus==='authoring' && view.title==='正在写作'?'正在准备第一站':view.title;
  return {title,detail:view.detail};
}
