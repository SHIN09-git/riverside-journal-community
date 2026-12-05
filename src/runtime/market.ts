import {
  checkOutput,
  marketInput,
  quantity as quantitySchema,
  type MarketInput,
  type MarketOutput,
  type TradeReceipt
} from '../contracts/market';
import type { PreparedMap } from '../contracts/content';
import type { PersistWorld, WorldStore } from '../world/store';

import { RuleWorker } from './rule-worker';

export type Quote = {
  actionId: string;
  merchant: string;
  quantity: number;
  unitPrice: number;
  total: number;
  revision: string;
  hash: string;
};
type Evaluator = (hash: string, input: MarketInput) => Promise<unknown>;
export class MarketDesk {
  private current?: Quote;
  private interaction = 0;
  private pending = new Map<string, Promise<TradeReceipt>>();
  constructor(
    private world: WorldStore,
    private persist: PersistWorld,
    private run: Evaluator,
    private stop: (hash: string) => void
  ) {}
  leave() {
    this.current = undefined;
    this.interaction++;
  }
  private async evaluate(merchant: string, quantity: number, price?: number) {
    const { hash, module, moduleId, bag, revision } = this.world.marketAt(merchant);
    const input = marketInput.parse({
      kind: price === undefined ? 'quote' : 'buy',
      ...(price === undefined ? {} : { expectedUnitPrice: price }),
      quantity,
      view: {
        merchant: { id: merchant, grain: bag.grain },
        facts: { grainDonated: this.world.state.facts.donated }
      },
      state: module.state
    });
    try {
      return { hash, revision, output: checkOutput(input, await this.run(hash, input)) };
    } catch (error) {
      this.stop(hash);
      const text = '粮秤暂歇，交易已暂停。' + (error instanceof Error ? error.message : '规则出错。');
      await this.world.perform(draft => draft.suspendMarket(moduleId, text));
      throw Error(text);
    }
  }
  async quote(merchant: string, quantity = 1): Promise<Quote> {
    quantitySchema.parse(quantity);
    this.current = undefined;
    const session = ++this.interaction;
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await this.evaluate(merchant, quantity);
      if (this.interaction !== session) throw Error('已收起报价单。');
      if (this.world.marketAt(merchant).revision !== result.revision) continue;
      const unitPrice = result.output.ui.unitPrice;
      return (this.current = {
        actionId: crypto.randomUUID(),
        merchant,
        quantity,
        unitPrice,
        total: unitPrice * quantity,
        revision: result.revision,
        hash: result.hash
      });
    }
    throw Error('货单发生变化，请重新询价。');
  }
  buy(actionId: string): Promise<TradeReceipt> {
    const saved = this.world.state.tradeReceipts?.[actionId];
    if (saved) return Promise.resolve(saved);
    const pending = this.pending.get(actionId);
    if (pending) return pending;
    const quote = this.current;
    if (!quote || quote.actionId !== actionId)
      return Promise.resolve({ kind: 'rejected', text: '请先确认本次报价。' });
    const work = this.confirm(quote, this.interaction).finally(() => this.pending.delete(actionId));
    this.pending.set(actionId, work);
    return work;
  }
  private async confirm(q: Quote, session: number) {
    const save = (receipt: TradeReceipt, output?: MarketOutput) =>
      this.world.settleMarket(q.actionId, q.merchant, receipt, this.persist, output, q.revision);
    const stale = () => save({ kind: 'requote', text: '货单已变，请确认新的报价。' });
    if (this.world.marketAt(q.merchant).revision !== q.revision) return stale();
    const result = await this.evaluate(q.merchant, q.quantity, q.unitPrice);
    if (session !== this.interaction) return save({ kind: 'rejected', text: '已离开这笔交易。' });
    if (this.world.marketAt(q.merchant).revision !== q.revision || result.output.kind === 'requote')
      return stale();
    return save(
      {
        kind: 'purchase',
        quantity: q.quantity,
        unitPrice: q.unitPrice,
        text: '花 ' + q.total + ' 金币买入 ' + q.quantity + ' 份粮食。'
      },
      result.output
    );
  }
}
export class MarketRules {
  private workers = new Map<string, RuleWorker>();
  private ferrySources = new Map<string, string>();
  readonly desk: MarketDesk;
  constructor(world: WorldStore, persist: PersistWorld) {
    this.desk = new MarketDesk(
      world,
      persist,
      async (hash, input) => {
        const w = this.workers.get(hash);
        if (w) return (await w.evaluate(input)).value;
        const source = this.ferrySources.get(hash);
        if (!source) throw Error('掌柜的粮秤尚未就绪。');
        const visiting = await this.open(source);
        try {
          return (await visiting.evaluate(input)).value;
        } finally {
          visiting.close();
        }
      },
      (hash) => this.release(hash)
    );
    window.addEventListener(
      'pagehide',
      () => {
        for (const w of this.workers.values()) w.close();
      },
      { once: true }
    );
  }
  release(hash: string) {
    this.workers.get(hash)?.close();
    this.workers.delete(hash);
    this.ferrySources.delete(hash);
  }
  private async open(source: string) {
    const worker = new RuleWorker(new Worker(new URL('./market-worker.ts', import.meta.url), { type: 'module', name: '河岸集市规则' }));
    try {
      const ready = await worker.request({ kind: 'init', source }, 2000);
      if (!ready.ready) throw Error('规则握手失败。');
      return worker;
    } catch (error) {
      worker.close();
      throw error;
    }
  }
  async prepare(pack: PreparedMap, restoring = false) {
    const {
      contentHash: hash,
      manifest: { rule }
    } = pack.descriptor;
    if (!rule || this.workers.has(hash) || this.ferrySources.has(hash)) return;
    if (!pack.ruleCode) throw Error('缺少粮价规则。');
    if (pack.region.ferrySpawn && restoring) {
      this.ferrySources.set(hash, pack.ruleCode);
      return;
    }
    const worker = await this.open(pack.ruleCode);
    try {
      const input: MarketInput = {
        kind: 'quote',
        quantity: 1,
        view: { merchant: { id: rule.merchantId, grain: rule.initialGrain }, facts: { grainDonated: 0 } },
        state: { schemaVersion: 1, totalBought: 0 }
      };
      checkOutput(input, (await worker.request({ kind: 'evaluate', input }, 250)).value);
      if (pack.region.ferrySpawn) {
        this.ferrySources.set(hash, pack.ruleCode);
        worker.close();
      } else this.workers.set(hash, worker);
    } catch (error) {
      worker.close();
      throw error;
    }
  }
}
