export function generationFailure(stage: string, errors: readonly {code:string}[] = [],
  job?:{draftExhausted?:boolean;finalReview?:boolean;retryReading?:boolean;canRecheck?:boolean;authorChanged?:boolean}): string | undefined {
  if(job?.authorChanged) return '上次的作者连接已改变。路引和已有草稿都在。确认后会交给这次启动游戏的作者。';
  if(job?.draftExhausted)
    return '这份路引的尝试次数已用完。可以在「新地图进度」重新委托，沿用原来的心愿或改写去处。';
  if(job?.retryReading) return '上次审读没有回信，地图已保留。确认后只请作者再读一次原稿，会使用一次创作额度。';
  switch (stage) {
    case 'capability_gap': return '这次还做不出你想去的地方。你可以换个去处。';
    case 'asset_gap': return '现有素材还做不出这个地方。你可以查看手头能做的事，或改写路引。';
    case 'budget_exhausted': return '本机为作者设置的额度不足，路引已保留。已有地点仍可游玩。调整额度后重启，在这里继续。';
    case 'failed':
      if(errors.some(e=>e.code==='author_changed')) return '作者连接有变化。请核对当前作者设置，再继续这份路引。';
      if(job?.finalReview) return '作者给出了文字修正。确认后会按原意改句子，再请作者审读一次。';
      if(job?.canRecheck) return '草稿已保留。新版能重新检查这份草稿，通过后再请作者审读。';
      if (errors.some(e=>e.code==='author_login'))
        return '作者需要重新登录。登录后重试这份路引，已写好的内容会保留。';
      if (errors.some(e=>e.code==='author_settings'))
        return '作者没有确认所选模型和思考档位。请检查启动游戏的客户端版本或作者设置，再重试这份路引。';
      if (errors.some(e=>e.code==='author_busy'))
        return '作者服务暂时繁忙。路引已留好，过一会儿可以重试。';
      if (errors.some(e=>e.code==='author_connection'))
        return '与作者的连接中断了。路引已留好，恢复连接后可以重试。';
      if (errors.some(e=>e.code==='unbound_promise'))
        return '草稿里的任务承诺还没有对应的游戏结果。可以重试当前路引。';
      if (errors.some(e=>e.code==='voluntary_exit_failure_conflict'))
        return '草稿把主动离开算成了任务失败。这一站已停工，可以重试当前路引。';
      if (errors.some(e=>['consequence','meaning','intent','language','knowledge','repetition','fixture_conflict'].includes(e.code)))
        return '草稿未通过审读，这一站已停工。可以重试当前路引。';
      if (errors.some(e=>e.code==='gameplay'))
        return '草稿未通过玩法检查，这一站已停工。可以重试当前路引。';
      return '这次写作没有成功。可以重试，或继续已接下的事。';
    case 'timed_out': return '制作时间用完或不足复审，路引与现有进度已保留。未自动加时。';
    case 'interrupted': return '上一段没写完。已经走过的地方仍可回访。';
    case 'cancelled': return '这次写作已停止。你可以继续游玩。';
    case 'superseded': return '这条消息已经过时。你可以继续眼前的事。';
  }
}
