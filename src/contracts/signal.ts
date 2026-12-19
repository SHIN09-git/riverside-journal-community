import {z} from 'zod';

// Authors choose participants and physical rules. The engine assigns the answer.
export const signalStages=['harbour','neon','aerie','orbit'] as const;
export const signalStage=z.enum(signalStages);
export type SignalStage=z.infer<typeof signalStage>;
const noun=z.string().trim().min(2).max(10).regex(/^[\p{L}\p{N}·-]+$/u)
  .refine(s=>!/左|右|正确|答案|冒牌|真货|假货|短短|短长|长短|长长/.test(s));
export const signalSpec=z.strictObject({
  stage:signalStage,copy:z.enum(['first','latest']),test:z.enum(['load','thermal','resonance']),
  contact:noun,unit:noun,watcher:noun,helper:noun,
  // Optional limits, not author-supplied knowledge or outcomes.
  helperLine:z.enum(['public','near','far','isolated']).optional(),
  recovery:z.enum(['desk','transmitter']).optional()
}).refine(x=>new Set([x.contact,x.watcher,x.helper,x.unit]).size===4);
export type SignalSpec=z.infer<typeof signalSpec>;
export const signalPresets={
  harbour:{stage:'harbour',copy:'latest',test:'load',contact:'等船的乘客',unit:'渡船',watcher:'远岸的灯',helper:'守闸人'},
  neon:{stage:'neon',copy:'first',test:'thermal',contact:'夜班信使',unit:'巡航车',watcher:'窃听天线',helper:'调度员',helperLine:'near',recovery:'transmitter'},
  aerie:{stage:'aerie',copy:'latest',test:'resonance',contact:'守塔学徒',unit:'云舟',watcher:'山谷回声',helper:'司钟人',helperLine:'far'},
  orbit:{stage:'orbit',copy:'latest',test:'thermal',contact:'引航员',unit:'穿梭舱',watcher:'漂移中继器',helper:'值班机师',helperLine:'isolated',recovery:'transmitter'}
} satisfies Record<SignalStage,SignalSpec>;
export const receiverRoles=['target','helper','watcher'] as const;
export type Audience=typeof receiverRoles[number];
export type Channel='open'|'focus'|'lure';
export function receivers(r:SignalSpec,m:Channel):readonly Audience[]{
  const link=r.helperLine??'public';
  if(m==='open')return link==='isolated'?['target','watcher']:receiverRoles;
  if(m==='focus')return link==='near'?['target','helper']:['target'];
  return link==='far'?['watcher','helper']:['watcher'];
}
export const signalProposal=z.union([signalStage,signalSpec]);
export const signalPlaces={
  harbour:{desk:'旧栈桥',ticket:'旧船票',mask:'票孔遮片',public:'港灯',reset:'扳绞盘收回浮标',back:'空船退开了'},
  neon:{desk:'磁轨闸门',ticket:'滤频芯片',mask:'窄频芯片',public:'全城广播',reset:'切断旁路供电',back:'仿冒车退出了磁轨'},
  aerie:{desk:'风铃门',ticket:'定音簧片',mask:'定音簧片',public:'山谷钟声',reset:'收回风帆',back:'冒名的云舟随风离开了'},
  orbit:{desk:'对接环',ticket:'偏振镜片',mask:'偏振镜片',public:'广域脉冲',reset:'解锁牵引环',back:'伪装舱离开了对接口'}
} as const;
