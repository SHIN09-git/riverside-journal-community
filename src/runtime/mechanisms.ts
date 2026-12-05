import { canonical, sha256, type PreparedMap } from '../contracts/content';
import { projectResult, type MechanicAction, type MechanicInput } from '../contracts/interaction';
import { calculateTurn, checkTurn, MechanicConflict, type CalculatedTurn } from '../world/mechanisms';
import type { WorldStore } from '../world/store';
import { RuleWorker } from './rule-worker';

function initialObservation(pack: PreparedMap): MechanicInput {
  const rule = pack.region.mechanic!;
  return {
    moduleId: rule.moduleId, actionId: 'prepare', moduleRevision: 0, mode: 'preview',
    action: { kind: 'advance', targetId: rule.objectId }, gameTick: 0, deltaTicks: 0,
    seed: pack.region.seed, state: rule.initialState,
    view: {
      land: Object.fromEntries(rule.land.map(g => [g.id, g.initial])),
      roads: Object.fromEntries(rule.roads.map(id => [id, true])),
      facts: Object.fromEntries(rule.facts.map(id => [id, false])),
      player: { grain: 0, herb: 0 }, chest: { grain: 0, herb: 0 }
    }
  };
}

async function openWorker(code: string) {
  const vm = new RuleWorker(new Worker(new URL('./mechanic-worker.ts', import.meta.url), {
    type: 'module', name: '河谷机关'
  }));
  try {
    if (!(await vm.request({ kind: 'prepare', code }, 5000)).ready) throw Error('机关未能启动。');
    return vm;
  } catch (error) { vm.close(); throw error; }
}

type IsolatedWorker = Pick<RuleWorker, 'evaluate' | 'close'>;

export class MechanismDesk {
  private sources = new Map<string, string>();
  private worker?: { hash: string; vm: IsolatedWorker };
  private tail: Promise<unknown> = Promise.resolve();
  private running = false;
  private advancing = false;
  private elapsed = 0;
  constructor(private world: WorldStore, private notice: (text: string) => void,
    private startWorker: (code: string) => Promise<IsolatedWorker> = openWorker) {
    const unsubscribe = world.subscribe(() => this.trim());
    globalThis.addEventListener?.('pagehide', () => {
      unsubscribe();
      this.worker?.vm.close();
    }, { once: true });
  }
  private trim() {
    if (this.running || !this.worker) return;
    const r = this.world.catalog.get(this.world.state.player.region);
    if (r.contentHash !== this.worker.hash) {
      this.worker.vm.close();
      this.worker = undefined;
    }
  }
  async prepare(pack: PreparedMap) {
    const rule = pack.region.mechanic;
    if (!rule || this.sources.has(pack.descriptor.contentHash)) return;
    const bytes = pack.ruleCode, entry = pack.descriptor.payloadFiles.find(f => f.path === pack.descriptor.compiledRuleEntry);
    if (!bytes || !entry || await sha256(new TextEncoder().encode(bytes)) !== entry.sha256)
      throw Error('机关程序与清单中的版本不符。');
    const vm = await this.startWorker(bytes);
    try {
      const input = initialObservation(pack);
      projectResult(rule, input, (await vm.evaluate(input, 4000)).result);
      this.sources.set(pack.descriptor.contentHash, bytes);
    } finally { vm.close(); }
  }
  release(hash: string) {
    this.sources.delete(hash);
    if (this.worker?.hash === hash) {
      this.worker.vm.close();
      this.worker = undefined;
    }
  }
  private calculate(region: string, action: MechanicAction, actionId: string, mode: MechanicInput['mode'], quote?: CalculatedTurn) {
    const work = this.tail.then(async () => {
      const s = this.world.state, catalog = this.world.catalog, r = catalog.get(region);
      const module = r.mechanic && s.mechanisms?.[r.mechanic.moduleId];
      if (!r.mechanic || !module || module.suspended || s.player.region !== region)
        throw new MechanicConflict(module?.suspended ?? '请回到机关前重新查看。');
      if (quote) checkTurn(s, catalog, quote);
      const hash = module.contentHash;
      this.running = true;
      try {
        if (this.worker?.hash !== hash) {
          this.worker?.vm.close();
          this.worker = undefined;
          const bytes = this.sources.get(hash);
          if (!bytes) throw Error('找不到这台机关原来的程序。');
          this.worker = { hash, vm: await this.startWorker(bytes) };
        }
        const vm = this.worker.vm;
        const turn = await calculateTurn(s, catalog, region, action, actionId, mode,
          async input => (await vm.evaluate(input, 1500)).result);
        if (quote && canonical(quote.steps.map(p => p.result)) !== canonical(turn.steps.map(p => p.result)))
          throw Error('机关执行结果与刚才的预览不一致。');
        return turn;
      } catch (error) {
        if (error instanceof MechanicConflict) throw error;
        this.worker?.vm.close();
        this.worker = undefined;
        const message = error instanceof Error ? error.message.slice(0, 100) : '机关计算中断。';
        await this.world.perform(draft => {
          if (draft.state.worldId === s.worldId && draft.state.branchId === s.branchId)
            draft.suspendMechanic(r.mechanic!.moduleId, message);
        });
        throw new Error('机关暂歇。' + message);
      } finally { this.running = false; this.trim(); }
    });
    this.tail = work.catch(() => {});
    return work;
  }
  preview(region: string, targetId: string, value: number) {
    return this.calculate(region, { kind: 'interact', targetId, value }, crypto.randomUUID(), 'preview');
  }
  observe(region: string) {
    const rule = this.world.catalog.get(region).mechanic!;
    return this.calculate(region, { kind: 'advance', targetId: rule.objectId }, crypto.randomUUID(), 'preview');
  }
  async confirm(quote: CalculatedTurn) {
    const rule = this.world.catalog.get(quote.region).mechanic;
    const done = rule && this.world.state.mechanisms?.[rule.moduleId]?.receipts[quote.actionId];
    if (done) return this.world.perform(draft => draft.commitMechanic(quote));
    const turn = await this.calculate(quote.region, quote.action, quote.actionId, 'commit', quote);
    return this.world.perform(draft => draft.commitMechanic(turn));
  }
  frame(delta: number, playing: boolean) {
    if (!playing) return;
    this.elapsed += Math.min(delta, 100);
    const ticks = Math.floor(this.elapsed / 1000);
    if (ticks < (this.world.state.mechanisms?1:5) || this.advancing) return;
    this.elapsed -= ticks * 1000;
    this.advancing = true;
    void this.advance(ticks).catch(error => this.notice(error instanceof Error ? error.message : '暂时无法保存水势。'))
      .finally(() => { this.advancing = false; });
  }
  private async advance(ticks: number) {
    await this.world.perform(draft => draft.advanceGameClock(ticks));
    const s = this.world.state, r = this.world.catalog.get(s.player.region), rule = r.mechanic;
    if (!rule || s.mechanisms?.[rule.moduleId]?.suspended) return;
    const turn = await this.calculate(r.id, { kind: 'advance', targetId: rule.objectId }, crypto.randomUUID(), 'commit');
    const result = await this.world.perform(draft => draft.commitMechanic(turn));
    if (!result.ok && this.world.state.player.region === r.id) this.notice(result.text);
  }
}
