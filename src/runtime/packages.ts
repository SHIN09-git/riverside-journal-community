import {scoped} from './install';
import { z } from 'zod';
import {
  checkDescriptor,
  checkPayload,
  offerSchema,
  hashSchema,
  type PackFiles,
  type PackTarget,
  type Offer,
  type OfferDecision,
  type PreparedMap
} from '../contracts/content';
import { baseCatalog, decodeSave, restoreSaveFooting, type WorldStore, type World } from '../world/store';
import {checkModules,dependencies,restoreMechanicExperiences,upgradeV1} from '../world/versions';
import { episodeState } from '../contracts/episode';
import { applyWorldChange } from '../world/episodes';
import {restoreEdits} from '../world/patches';
import {retainVisitedPassages} from '../world/navigation';
import {restoreMechanic} from '../world/mechanisms';
import {checkEncounters} from '../world/encounters';
import {validateLetter} from '../world/night-letter';
import {caravanRoutes} from '../world/caravan';
import {validateFields} from '../world/field';
import {validateVale} from '../world/moon-vale';
import {restorePromises} from '../world/promises';
import type { SaveCoordinator } from '../world/save';

async function fetchOk(url: string, options: RequestInit = {}) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000), ...options });
  if (!response.ok) throw Error('读取 ' + url.split('/').pop() + ' 失败（' + response.status + '）。');
  return response;
}
export async function loadPackage(hash: string): Promise<PreparedMap> {
  hashSchema.parse(hash);
  const base = '/packages/' + hash + '/';
  const cache = await globalThis.caches?.open(scoped('riverside-packages-v1')).catch(() => undefined);
  const descriptorUrl = base + 'descriptor.json';
  async function read(get: (url: string) => Promise<Response>) {
    const d = await checkDescriptor(await (await get(descriptorUrl)).json(), hash);
    const entries = await Promise.all(d.payloadFiles.map(async f =>
      [f.path, new Uint8Array(await (await get(base + f.path)).arrayBuffer())] as const));
    const files: PackFiles = new Map(entries);
    return { pack: await checkPayload(d, files), files, d };
  }
  if (cache && await cache.match(descriptorUrl)) {
    try {
      const local = await read(async url => {
        const body = await cache.match(url);
        if (!body) throw Error('本地内容包缺少文件。');
        return body;
      });
      return local.pack;
    } catch { /* Recover a missing or corrupt cache entry from the exact same immutable hash. */ }
  }
  const { pack, files, d } = await read(url => fetchOk(url, { cache: 'no-cache', signal: AbortSignal.timeout(45000) }));
  if (cache) {
    // Only a complete, verified package gets a discoverable descriptor.
    await Promise.all([...files].map(([name, bytes]) =>
      cache.put(base + name, new Response(Uint8Array.from(bytes).buffer))))
      .then(() => cache.put(descriptorUrl, Response.json(d))).catch(() => {});
  }
  return pack;
}
export async function restoreWorld(raw: unknown, buildId: string, load = loadPackage) {
  const source = decodeSave(raw, buildId), packs: PreparedMap[] = [], available=new Set<string>();
  for (const ref of source.activePackages) {
    try {
      const pack = await load(ref.contentHash),
        m = pack.descriptor.manifest;
      if (
        pack.descriptor.contentHash !== ref.contentHash ||
        m.packageId !== ref.packageId ||
        m.version !== ref.version ||
        ref.regionId !== pack.region.id ||
        ref.anchorId !== m.attachment.anchorId ||
        ref.target.worldId !== source.worldId ||
        m.target.worldId !== ref.target.worldId ||
        m.target.branchId !== ref.target.branchId
      )
        throw Error('包身份与存档不符。');
      if(source.schemaVersion===2 && ref.target.branchId!==source.branchId && source.inheritedPackages[ref.contentHash]!==ref.target.branchId) {
        const parent=source.ancestry.find(p=>p.branchId===ref.target.branchId);
        if(!parent || parent.packages && !parent.packages.includes(ref.contentHash)) throw Error('这份地图来自另一条旅程。');
      }
      if(available.has(ref.contentHash) || dependencies(pack).some(hash=>!available.has(hash)))
        throw Error('内容重复或缺少先前已经接入的地图。');
      available.add(ref.contentHash);
      packs.push(pack);
    } catch (error) {
      throw Error(
        '恢复 ' +
          ref.packageId +
          '（' +
          ref.contentHash +
          '）失败。请恢复该版本的包文件后重开。' +
          message(error)
      );
    }
  }
  const state=source.schemaVersion===1?upgradeV1(source,packs):source;
  // Early V2 forks recorded the parent but no inventory. Freeze the verified references from this save once.
  const legacyParents=state.ancestry.filter(parent=>!parent.packages);
  if(legacyParents.length) {
    for(const parent of legacyParents) parent.packages=state.activePackages.filter(ref=>ref.target.branchId===parent.branchId).map(ref=>ref.contentHash);
    state.stateRevision++;
  }
  checkModules(state,packs);
  let catalog = baseCatalog(state);
  for(const [index,pack] of packs.entries()) {
    const m=pack.descriptor.manifest, ref=state.activePackages[index];
    catalog=catalog.attach(pack.region,pack.spawn,ref.passagePort);
    if(pack.region.episode) {
      const {steps}=episodeState(pack.region.episode,state.decisions?.[pack.region.id]);
      for(const {node,choice} of steps)
        catalog=applyWorldChange(catalog,pack.region,node,node.choices.indexOf(choice),state.visitors,choice.visitor?state:undefined);
    }
    if(m.rule && (!state.entities.merchants?.[m.rule.merchantId] || !state.moduleStates[m.rule.moduleId]))
      throw Error('已接入粮栈的商人或成交记录缺失。');
  }
  if (Object.keys(state.errands ?? {}).some((id) => !packs.some((p) => p.region.id === id && p.region.story)))
    throw Error('存档中的委托缺少对应地图。');
  if (Object.keys(state.decisions ?? {}).some(id => !catalog.all[id]?.episode)) throw Error('存档中的事件缺少对应内容。');
  // Older builds could position a visitor on an isolated walkable cell.
  // Record the corrected position once, before applying later migrations.
  for(const [id,recorded] of Object.entries(state.visitors ?? {})) {
    const visitor=catalog.locate(id);
    if(visitor?.place.visitor && (visitor.place.x!==recorded.x || visitor.place.y!==recorded.y)) {
      Object.assign(recorded,{x:visitor.place.x,y:visitor.place.y});
      state.stateRevision++;
    }
  }
  catalog=restoreEdits(state,catalog);
  for(const pack of packs) if(pack.region.mechanic) catalog=restoreMechanic(state,catalog,pack);
  catalog=retainVisitedPassages(state,caravanRoutes(state,catalog));
  checkEncounters(state,catalog);
  validateVale(state,catalog);
  validateFields(state,catalog);
  validateLetter(state,catalog);
  restoreSaveFooting(state, catalog);
  restoreMechanicExperiences(state,packs);
  restorePromises(state,packs);
  return { state, catalog, packs };
}
function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
type Stage = 'preparing' | 'staged' | 'active' | 'failed' | 'stale';
export type DeliveryTiming = { kind:'received'|'ready'|'safeToActivate'; hash:string; at:number; clientTimingId:string; duration:number };
type Entry = { offer: Offer; stage: Stage; detail: string; diagnostic?: string; pack?: PreparedMap;
  timing?:{id:string;started:number;safe:boolean} };
type Hooks = {
  prepare: (p: PreparedMap) => Promise<void>;
  release?: (hash: string) => void;
  activated?: (p:PreparedMap) => void;
  staged?: (pack: PreparedMap) => void;
  timing?: (receipt:DeliveryTiming) => void;
  loadFailed?: (hash:string)=>void;
  canActivate?: (pack: PreparedMap) => boolean;
  safe: () => boolean;
  safeForEpisode?: () => boolean;
  updated: () => void;
  notice: (s: string) => void;
};
function targetOf(world: World): PackTarget {
  return { worldId: world.worldId, branchId: world.branchId };
}
export class PackageManager {
  readonly entries = new Map<string, Entry>();
  lastError = '';
  private checking?: Promise<void>;
  private committing?: Promise<void>;
  private reported = new Set<string>();
  private safeAt = -Infinity;
  private interval?: number;
  constructor(
    private world: WorldStore,
    private saves: SaveCoordinator,
    private hooks: Hooks
  ) {
    for (const ref of world.state.activePackages)
      this.entries.set(ref.contentHash, { offer: ref, stage: 'active', detail: '已随存档恢复' });
  }
  start() {
    const unsubscribe = this.world.subscribe((_state, change) => {
      if (change !== 'activation') queueMicrotask(() => this.safePoint());
    });
    const reconnect = () => { if (!document.hidden) void this.check(); };
    window.addEventListener('online', reconnect);
    document.addEventListener('visibilitychange', reconnect);
    void this.check();
    this.interval = window.setInterval(() => {
      if (!document.hidden) void this.check();
    }, 2000);
    window.addEventListener('pagehide', () => {
      window.clearInterval(this.interval);
      unsubscribe();
      window.removeEventListener('online', reconnect);
      document.removeEventListener('visibilitychange', reconnect);
    }, { once: true });
  }
  get canReload() {
    return [...this.entries.values()].some(e=>e.stage==='failed' && !e.offer.withdrawalRequested);
  }
  check(retry: boolean|'failed' = false): Promise<void> {
    if (this.checking) return retry ? this.checking.then(() => this.check(retry)) : this.checking;
    if (retry==='failed' && !this.canReload) return Promise.resolve();
    this.checking = this.poll(retry)
      .catch((error) => {
        console.warn('地图投递检查失败',message(error));
        this.lastError = '暂时收不到新的地图。你可以继续在这里游玩。';
        this.hooks.updated();
      })
      .finally(() => {
        this.checking = undefined;
      });
    return this.checking;
  }
  async deliverMarket(destination: 'north-fair' | 'tide-granary' = 'north-fair') {
    const response = await fetchOk('/api/deliveries/' + destination, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(targetOf(this.world.state))
    });
    offerSchema.parse(await response.json());
    await this.check(true);
  }
  private async poll(retry: boolean|'failed') {
    const target = targetOf(this.world.state);
    const offers = z
      .array(offerSchema)
      .parse(
        await (await fetchOk('/api/packages?' + new URLSearchParams({...target,protocol:'2'}), { cache: 'no-store' })).json()
      );
    this.lastError = '';
    for (const offer of offers) {
      if (offer.target.worldId !== target.worldId || offer.target.branchId !== target.branchId) continue;
      const entry = this.entries.get(offer.contentHash);
      if (offer.offerId && offer.offerId !== offer.contentHash) throw Error('投递编号与地图文件不符。');
      const prior = this.world.state.offerDecisions?.[offer.contentHash];
      if (offer.withdrawalRequested || prior?.decision === 'declined') {
        const receipt = prior ?? await this.world.perform(draft => draft.decideWithdrawal(offer, '这条线索已经撤回。'));
        if (receipt.decision === 'declined') {
          if (entry?.pack) this.hooks.release?.(offer.contentHash);
          this.entries.set(offer.contentHash, { offer, stage:'stale', detail:receipt.reason });
        }
        continue;
      }
      if (retry==='failed' && entry?.stage!=='failed') continue;
      if (entry && !(retry && (entry.stage === 'failed' || entry.stage === 'stale'))) continue;
      const next: Entry = { offer, stage: 'preparing', detail: '正在准备地图和素材', timing:entry?.timing ??
        (/^river\/(?:event|voyage|letter)-/u.test(offer.packageId)?{id:crypto.randomUUID(),started:performance.now(),safe:false}:undefined) };
      this.entries.set(offer.contentHash, next);
      if (!entry?.timing) this.markTiming(next,'received');
      this.hooks.updated();
      try {
        const pack = await loadPackage(offer.contentHash),
          m = pack.descriptor.manifest;
        if (
          m.packageId !== offer.packageId ||
          m.version !== offer.version ||
          m.target.worldId !== target.worldId ||
          m.target.branchId !== target.branchId
        )
          throw Error('投递记录与地图身份不符。');
        await this.hooks.prepare(pack);
        next.pack = pack;
        next.stage = 'staged';
        this.markTiming(next,'ready');
        this.hooks.staged?.(pack);
        next.detail = '已准备好，结束交互或移动一步后接入';
        if (pack.region.episode || performance.now() - this.safeAt < 250) void this.activateAtSafePoint();
      } catch (error) {
        next.stage = 'failed';
        next.diagnostic = message(error);
        this.hooks.loadFailed?.(offer.contentHash);
        console.warn('地图准备失败',next.diagnostic);
        next.detail = '地图还在，素材未载入。连接恢复后，在暂停菜单选「重新载入地图」。';
        this.hooks.release?.(offer.contentHash);
      }
      this.hooks.updated();
    }
    await this.reportActivations();
    this.hooks.updated();
  }
  private markTiming(entry:Entry,kind:DeliveryTiming['kind']) {
    if (!entry.timing) return;
    this.hooks.timing?.({kind,hash:entry.offer.contentHash,at:Date.now(),clientTimingId:entry.timing.id,
      duration:kind==='received'?0:Math.round(performance.now()-entry.timing.started)});
  }
  private async reportActivations() {
    const s = this.world.state;
    const decisions = new Map(Object.entries(s.offerDecisions ?? {}));
    for (const ref of s.activePackages) {
      if (!decisions.has(ref.contentHash))
        decisions.set(ref.contentHash, { target:ref.target, offerId:ref.contentHash, offerRevision:1,
          decision:'activated', activationId:ref.activationId });
    }
    for (const receipt of decisions.values()) {
      if (receipt.target.worldId !== s.worldId || receipt.target.branchId !== s.branchId || this.reported.has(receipt.offerId)) continue;
      try {
        await this.sendDecision(receipt);
        this.reported.add(receipt.offerId);
      } catch {
        /* The local commit is authoritative. Repeat the receipt on the next poll. */
      }
    }
  }
  private async sendDecision(receipt: OfferDecision) {
    await fetchOk('/api/offers/decision', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(receipt)});
  }
  safePoint(hash?: string): Promise<void> | undefined {
    if (!this.hooks.safe()) return this.committing;
    this.safeAt = performance.now();
    if (hash && this.committing) return this.committing.then(() => this.safePoint(hash));
    return this.activateAtSafePoint(hash);
  }
  private activateAtSafePoint(hash?: string) {
    if (this.committing) return this.committing;
    const entry = [...this.entries.values()].find(
      (e) =>
        e.stage === 'staged' &&
        (!hash || e.offer.contentHash === hash) &&
        e.pack &&
        (this.hooks.safe() || (!!e.pack.region.episode && this.hooks.safeForEpisode?.())) &&
        (this.hooks.canActivate?.(e.pack) ?? true)
    );
    if (!entry?.pack) return;
    if (entry.timing && !entry.timing.safe) {
      entry.timing.safe = true;
      this.markTiming(entry,'safeToActivate');
    }
    this.committing = this.commit(entry, entry.pack).finally(() => {
      this.committing = undefined;
    });
    return this.committing;
  }
  private async commit(entry: Entry, pack: PreparedMap) {
    try {
      const result = await this.world.activate(pack, (before, after) => this.saves.commitActivation(before, after), entry.offer);
      entry.stage = result.phase;
      if (result.phase === 'stale') this.hooks.release?.(entry.offer.contentHash);
      else if(result.phase==='active') this.hooks.activated?.(pack);
      entry.pack=undefined;
      entry.detail =
        result.phase === 'stale'
          ? result.message
          : pack.region.episode ? '已接入当前世界' : pack.region.ferrySpawn
            ? '已在渡口通船'
            : '已接入北路旧驿门';
      if (result.phase === 'active')
        this.hooks.notice(
          pack.region.episode ? pack.region.note : pack.region.ferrySpawn
            ? '船工捎来消息，渡口有船去' + pack.region.name + '了。'
            : '北路的驿铃响了。旧驿门现在通往' + pack.region.name + '。'
        );
    } catch (error) {
      entry.diagnostic = message(error);
      console.warn('地图接入失败',entry.diagnostic);
      if (this.world.state.activePackages.some((ref) => ref.contentHash === entry.offer.contentHash)) {
        entry.stage = 'active';
        entry.detail = '地图已保存，暂时显示不出来。';
      } else {
        entry.stage = 'failed';
        entry.detail = '这张地图暂时没能接入。你可以先在这里游玩。';
        this.hooks.release?.(entry.offer.contentHash);entry.pack=undefined;
      }
    } finally {
      this.hooks.updated();
    }
  }
}
