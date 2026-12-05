import { distance, NORTH_GATE } from '../../content/seed/regions';
import type { WorldStore } from '../world/store';
import type { PreparedMap } from '../contracts/content';

export type JourneyRecord = {
  id: string;
  intent: string;
  source: 'mock' | 'codex' | 'deepseek';
  stage: string;
  attempt: number;
  name?: string;
  arrival?: string;
  hash?: string;
  error?: string;
  times: Record<string, number>;
  readyMs: number | null;
  bufferMs: number | null;
  gapMs: number | null;
  waitMs: number;
};
export class Journey {
  job?: JourneyRecord;
  error = '';
  private target;
  private sent = new Set<string>();
  private waitedAt = 0;
  private prepared?: { hash: string; at: number };
  private listening = false;
  private recent = 0;
  private pollTimer?: number;
  constructor(
    private world: WorldStore,
    private update: () => void
  ) {
    this.target = { worldId: world.state.worldId, branchId: world.state.branchId };
  }
  private async call(route: string, payload?: object) {
    const resp = await fetch('/api/journey' + route, {
      method: payload ? 'POST' : 'GET',
      cache: 'no-store',
      keepalive: route === '/event',
      signal: AbortSignal.timeout(8000),
      ...(payload ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {})
    });
    if (!resp.ok) throw Error('未能联系渡口信使。');
    return (await resp.json()) as JourneyRecord | null;
  }
  start() {
    const poll = async () => {
      const ticket = this.recent;
      try {
        const job = await this.call('?' + new URLSearchParams(this.target));
        if (ticket !== this.recent) return;
        this.job = job ?? undefined;
        if (this.prepared && job?.hash === this.prepared.hash)
          this.mark('ready', this.prepared.hash, '', undefined, this.prepared.at);
        if (job && (job.times.ready || ['failed','cancelled','interrupted','superseded','timed_out','capability_gap','asset_gap','budget_exhausted'].includes(job.stage)))
          this.stopClock();
        this.update();
      } catch {
        /* Existing routes remain usable while the local service is unavailable. */
      }
    };
    void poll();
    this.pollTimer = window.setInterval(() => {
      if (!document.hidden) void poll();
    }, 1200);
    this.world.subscribe((s, change) => {
      if (!this.job) return;
      const r = this.world.catalog.get(s.player.region);
      if (r.contentHash && r.contentHash === this.job.hash) this.mark('entered', r.contentHash);
      const gate = s.player.region === 'road' && r.places.find((p) => p.id === NORTH_GATE);
      if (gate && distance(s.player, gate) <= 2) this.demand('北路旧驿门');
      if (change === 'action' && !this.job.times.ready && !this.job.error) {
        const last = s.history.at(-1);
        if (last) this.mark('played', last.text, String(last.seq));
      }
      if (change === 'activation') this.update();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stopClock();
      else this.clock();
    });
    window.addEventListener(
      'pagehide',
      () => {
        this.stopClock();
        clearInterval(this.pollTimer);
      },
      { once: true }
    );
  }
  async send(intent: string, retry = false) {
    this.recent++;
    this.error = '';
    const retryOf = retry ? this.job?.id : undefined;
    const result = await this.world.perform(draft => draft.writeLetter(intent, retryOf));
    if (!result.ok) throw Error(result.text);
    this.recent++;
    this.sent.clear();
    this.prepared = undefined;
    this.update();
  }
  async cancel() {
    if (this.job) this.job = (await this.call('/cancel', { ...this.target, jobId: this.job.id })) ?? undefined;
    this.update();
  }
  get active() {
    return this.world.state.activePackages.some((p) => p.contentHash === this.job?.hash);
  }
  staged(pack: PreparedMap) {
    if (!pack.descriptor.manifest.packageId.startsWith('river/letter-')) return;
    this.prepared = { hash: pack.descriptor.contentHash, at: Date.now() };
    this.mark('ready', this.prepared.hash, '', undefined, this.prepared.at);
    this.stopClock();
  }
  demand(place: string) {
    this.mark('demand', place);
  }
  hear(place: string) {
    if (!this.job) return;
    this.demand(place);
    this.listening = true;
    this.clock();
  }
  leave() {
    this.listening = false;
    this.stopClock();
  }
  meet() {
    if (this.active && this.job?.hash) this.mark('met', this.job.hash);
  }
  private clock() {
    if (
      this.listening &&
      !document.hidden &&
      !this.waitedAt &&
      !this.prepared &&
      this.job &&
      !this.job.times.ready &&
      ['queued', 'running', 'validating', 'publishing', 'published'].includes(this.job.stage)
    )
      this.waitedAt = Date.now();
  }
  private stopClock() {
    if (this.waitedAt) {
      const start = this.waitedAt;
      this.waitedAt = 0;
      this.mark('wait', '停留在问船对话', String(start), Date.now() - start);
    }
  }
  private mark(kind: string, detail: string, key = '', duration?: number, at = Date.now()) {
    if (!this.job) return;
    const token = kind + ':' + key;
    if (this.sent.has(token) || (!key && this.job.times[kind])) return;
    this.sent.add(token);
    const eventId = crypto.randomUUID();
    void this.call('/event', { target: this.target, kind, detail, at, eventId, duration }).catch(() =>
      this.sent.delete(token)
    );
  }
}
