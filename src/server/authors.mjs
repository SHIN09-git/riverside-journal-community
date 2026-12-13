import {languageProfileIdentity,recordLanguageProfile} from './author-language.mjs';
import {parseAuthorOutput} from './author-artifact.mjs';

const targetKey = target => target.worldId+'/'+target.branchId+'/'+languageProfileIdentity;
const authorKey = (target,config) => targetKey(target)+'/'+(config?.fingerprint ?? 'default');

// One author per saved world and branch. A page can reload while its map is being written.
export class Authors {
  entries = new Map();
  // One controller is owned by exactly one run. An abort while waiting for a
  // connection cannot submit a turn after signal.throwIfAborted below.
  waitingForWriter = new WeakSet();
  reserve(signal) { this.waitingForWriter.add(signal); }
  constructor(open, getConfig = () => undefined) {
    this.open = open;
    this.getConfig = getConfig;
  }
  entry(target,config = this.getConfig()) {
    const key = authorKey(target,config);
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { key,target,config,clients:new Set(),users:0,status:{stage:'idle'} };
      this.entries.set(key, entry);
    }
    clearTimeout(entry.releaseTimer);
    return entry;
  }
  connect(entry,{providerSessionId} = {}) {
    if (entry.connection && !entry.writer?.closed) return entry.connection;
    const controller = new AbortController();
    entry.writer = undefined;
    entry.controller = controller;
    entry.status = { stage: 'warming', started: Date.now() };
    entry.connection = (async () => {
      try {
        const setupSignal = AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]);
        const writer = await this.open(entry.target,setupSignal,entry.config,{providerSessionId});
        entry.writer = writer;
        entry.status.sessionId = writer.id;
        entry.status.opened = Date.now();
        // A choice made while the thread was opening is itself the first useful model turn.
        entry.status.firstTurn = entry.users ? 'scene' : 'prepare';
        if (entry.status.firstTurn === 'prepare') await writer.warm(setupSignal);
        controller.signal.throwIfAborted();
        Object.assign(entry.status, { stage: 'ready', ready: Date.now() });
        return writer;
      } catch (error) {
        entry.writer?.close();
        entry.connection = undefined;
        entry.status.stage = 'failed';
        if (error.authorEvent) entry.status.authorEvent = error.authorEvent;
        throw error;
      }
    })();
    return entry.connection;
  }
  prepare(target, clientId,{defer=false}={}) {
    const entry = this.entry(target);
    for (const other of this.forTarget(target)) {
      if (other !== entry && other.clients.delete(clientId)) this.releaseWhenUnused(other);
    }
    entry.clients.add(clientId);
    if(!defer) void this.connect(entry).catch(() => {});
    return entry.status;
  }
  status(target,config = this.getConfig()) {
    return this.entries.get(authorKey(target,config))?.status;
  }
  release(target, clientId) {
    for (const entry of this.forTarget(target)) {
      entry.clients.delete(clientId);
      this.releaseWhenUnused(entry);
    }
  }
  forTarget(target) { return [...this.entries.values()].filter(entry => targetKey(entry.target) === targetKey(target)); }
  releaseWhenUnused(entry) {
    if (entry.clients.size || entry.users || this.entries.get(entry.key) !== entry) return;
    clearTimeout(entry.releaseTimer);
    // Allow a reload to reclaim the idle author. Active drafts always retain their writer.
    entry.releaseTimer = setTimeout(() => this.close(entry), 30000).unref();
  }
  close(entry) {
    clearTimeout(entry.releaseTimer);
    entry.controller?.abort();
    entry.writer?.close();
    this.entries.delete(entry.key);
  }
  closeAll() {
    for (const entry of this.entries.values()) this.close(entry);
  }
  async finishInterrupt(target,config = this.getConfig(),signal) {
    if(signal?.aborted && this.waitingForWriter.has(signal))
      return {state:'confirmed_stopped',providerSessionResumable:null,notSubmitted:true};
    const entry = this.entries.get(authorKey(target,config));
    const receipt = () => entry?.writer?.interruption ?? {state:'unknown',providerSessionResumable:null};
    if (!entry?.activeDraft) return receipt();
    let timer;
    try {
      await Promise.race([entry.activeDraft.catch(() => {}), new Promise(resolve => {
        timer = setTimeout(() => { entry.writer?.close(); resolve(); }, 2200);
      })]);
    } finally { clearTimeout(timer); }
    return receipt();
  }
  async draft(target, dir, shape, prompt, signal, progress, options = {}) {
    signal.throwIfAborted();
    if (options.recoveredText !== undefined) return parseAuthorOutput(dir,shape,options.recoveredText,options);
    this.reserve(signal);
    const entry = this.entry(target,options.authorConfig);
    entry.users++;
    const cancelled = Promise.withResolvers();
    let draft;
    const onAbort = () => cancelled.reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      const writer = await Promise.race([this.connect(entry,options), cancelled.promise]);
      signal.throwIfAborted();
      if (entry.activeDraft) throw Error('作者正在写上一段内容。');
      recordLanguageProfile(dir);
      signal.throwIfAborted();
      this.waitingForWriter.delete(signal);
      entry.activeDraft = draft = writer.draft(dir,shape,prompt,signal,progress,options);
      return await draft;
    } catch(error) {
      if (draft && ['unsupported_effort','effort_capability_unknown'].includes(error.code))
        entry.writer?.close();
      if (error.authorEvent) progress({authorEvent:error.authorEvent});
      throw error;
    } finally {
      if (entry.activeDraft === draft) entry.activeDraft = undefined;
      signal.removeEventListener('abort', onAbort);
      entry.users--;
      this.releaseWhenUnused(entry);
    }
  }
}
