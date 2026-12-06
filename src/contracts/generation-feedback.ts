export function generationFailure(stage: string, errors: readonly {code:string}[] = []): string | undefined {
  switch (stage) {
    case 'capability_gap': return '这次还做不出你想去的地方。你可以换个去处。';
    case 'asset_gap': return '现有素材还做不出这个地方。你可以查看手头能做的事，或改写路引。';
    case 'budget_exhausted': return '这趟旅程能新增的故事已经用完。已经去过的地方仍可回访。';
    case 'failed':
      if (errors.some(e=>e.code==='unbound_promise'))
        return '草稿里的任务承诺还没有对应的游戏结果。可以重试当前路引。';
      if (errors.some(e=>e.code==='voluntary_exit_failure_conflict'))
        return '草稿把主动离开算成了任务失败。这一站已停工，可以重试当前路引。';
      if (errors.some(e=>['consequence','meaning','intent','language','knowledge','repetition','fixture_conflict'].includes(e.code)))
        return '草稿未通过审读，这一站已停工。可以重试当前路引。';
      if (errors.some(e=>e.code==='gameplay'))
        return '草稿未通过玩法检查，这一站已停工。可以重试当前路引。';
      return '这次写作没有成功。可以重试，或继续已接下的事。';
    case 'timed_out': return '这次等了太久，暂时没准备好。你可以稍后再试。';
    case 'interrupted': return '上一段没写完。已经走过的地方仍可回访。';
    case 'cancelled': return '这次写作已停止。你可以继续游玩。';
    case 'superseded': return '这条消息已经过时。你可以继续眼前的事。';
  }
}
