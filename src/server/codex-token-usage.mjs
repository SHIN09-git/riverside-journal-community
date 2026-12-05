// The CLI reports thread totals during a turn. Only a completed turn has a
// closing reading; an unchanged interim reading cannot establish zero cost.
export function codexUsageReceipt(stage,delta) {
  if(stage==='completed') return {usage:delta ?? null};
  return delta?{usage:null,unsettledCounterDelta:delta}:{usage:null};
}
