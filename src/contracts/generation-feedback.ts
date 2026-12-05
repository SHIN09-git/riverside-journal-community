export function generationFailure(stage: string): string | undefined {
  switch (stage) {
    case 'capability_gap': return '这次还做不出你想去的地方。你可以换个去处。';
    case 'asset_gap': return '现有素材还做不出这个地方。你可以查看手头能做的事，或改写路引。';
    case 'budget_exhausted': return '这趟旅程能新增的故事已经用完。已经去过的地方仍可回访。';
    case 'failed': return '这次写作没有成功。可以重试，或继续已接下的事。';
    case 'timed_out': return '这次等了太久，暂时没准备好。你可以稍后再试。';
    case 'interrupted': return '上一段没写完。已经走过的地方仍可回访。';
    case 'cancelled': return '这次写作已停止。你可以继续游玩。';
    case 'superseded': return '这条消息已经过时。你可以继续眼前的事。';
  }
}
