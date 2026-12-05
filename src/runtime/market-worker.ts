import type { MarketInput, MarketOutput } from '../contracts/market';

let evaluate: ((input: MarketInput) => MarketOutput) | undefined;
self.onmessage = async ({ data }) => {
  try {
    if (data.kind === 'init' && !evaluate) {
      const url = URL.createObjectURL(new Blob([data.source], { type: 'text/javascript' }));
      try {
        evaluate = (await import(/* @vite-ignore */ url)).evaluate;
      } finally {
        URL.revokeObjectURL(url);
      }
      if (typeof evaluate !== 'function') throw Error('缺少 evaluate。');
      self.postMessage({ id: data.id, ready: true });
    } else if (data.kind === 'evaluate' && evaluate) {
      const value = evaluate(data.input);
      if (new TextEncoder().encode(JSON.stringify(value)).length > 128 * 1024)
        throw Error('规则消息超过限制。');
      self.postMessage({ id: data.id, value });
    } else throw Error('无效的规则请求。');
  } catch (error) {
    self.postMessage({
      id: data.id,
      error: error instanceof Error ? error.message.slice(0, 220) : '规则计算失败'
    });
  }
};
