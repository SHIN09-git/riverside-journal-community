import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import { sceneCli } from './author-cli.mjs';
import { runtimeDir } from './local.mjs';
import { terminateOwnedTree } from './owned-process.mjs';
import { authorPrompt,parseAuthorOutput,saveAuthorPrompt,trackAuthorPartial } from './author-artifact.mjs';
import { authorPhase, authorTurnIdentity, capabilitiesFor, rememberAuthorCapabilities, snapshotAuthorSettings } from './author-settings.mjs';
import { safeAuthorError } from './author-process.mjs';
import { codexUsageReceipt } from './codex-token-usage.mjs';

export async function checkAuthorAccount(config = snapshotAuthorSettings(undefined,'codex')) {
  const cli = await sceneCli();
  return openSceneStream(runtimeDir,cli,AbortSignal.timeout(30000),{checkAccount:true,config});
}

function codexModels(data) {
  return data.flatMap(entry => {
    const id = entry.model ?? entry.id;
    if (typeof id !== 'string') return [];
    return [{id,aliases:entry.id && entry.id !== id ? [entry.id] : [],providerId:'openai',
      supportedEfforts:Array.isArray(entry.supportedReasoningEfforts) ?
        entry.supportedReasoningEfforts.map(value => value.reasoningEffort).filter(value => typeof value === 'string') : null,
      defaultEffort:entry.defaultReasoningEffort ?? null,isDefault:entry.isDefault === true}];
  });
}

async function discoverCodexModels(rpc, signal, model, effort) {
  const explicit = Boolean(model || effort);
  const params = {includeHidden:explicit,limit:100};
  let latest = [], matching;
  // A newly opened subscription session can list the default catalog before its account catalog is ready.
  for (let attempt=0; attempt<(explicit?3:1); attempt++) {
    signal.throwIfAborted();
    const catalog = await rpc('model/list',params).catch(() => null);
    signal.throwIfAborted();
    const listed = codexModels(catalog?.data ?? []);
    if (!listed.length) continue;
    latest = listed;
    if (!explicit) break;
    const exact = listed.find(entry=>model ? entry.id===model || entry.aliases.includes(model) : entry.isDefault);
    if (!exact) continue;
    if (!effort || exact.supportedEfforts?.includes(effort)) return listed;
    if (exact.supportedEfforts || !matching) matching = listed;
  }
  return matching ?? latest;
}

// Each writer owns a read-only game thread and the process that runs it.
export async function openSceneStream(dir, cli, signal, { checkAccount = false, meter, config, providerSessionId } = {}) {
  const child = spawn(
    cli.exe,
    [...cli.prefix, '-a', 'never', '--disable', 'apps', '-c', 'notify=[]', ...cli.tools, 'app-server'],
    {
      cwd: dir,
      env: cli.env,
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'ignore']
    }
  );
  let seq = 0,
    active,
    closed,
    lastInterrupt;
  const pending = new Map();
  const settledTurns = new Set();
  const send = (obj) => child.stdin.write(JSON.stringify(obj) + '\n');
  function rpc(method, params) {
    if (closed) return Promise.reject(closed);
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      send({ id, method, params });
    });
  }
  const stop = () => {
    if (closed) return;
    child.stdin.end();
    terminateOwnedTree(child);
    onClose(Error('本地作者会话已关闭。'));
  };
  const onClose = (error) => {
    if (closed) return;
    closed = error;
    for (const call of pending.values()) call.reject(error);
    pending.clear();
    active?.reject(error);
  };
  child.once('error', onClose);
  child.once('exit', () => onClose(Error('本地作者进程已退出。')));
  child.stdin.on('error', onClose);
  function receive(m) {
    if (m.id !== undefined) {
      const call = pending.get(m.id);
      if (call) {
        pending.delete(m.id);
        if (m.error) call.reject(Error(safeAuthorError(m.error.message)));
        else call.resolve(m.result);
      } else if (m.method) {
        if (/requestApproval|requestUserInput|elicitation/i.test(m.method))
          active?.progress({authorEvent:'waiting_approval'});
        send({ id: m.id, error: { code: -32601, message: 'The game writer uses read-only JSON output.' } });
      }
      return;
    }
    if (!active || m.params?.threadId !== active.threadId) return;
    const { params: p } = m;
    const now = Date.now();
    const turnId = p.turnId ?? p.turn?.id;
    if (turnId && settledTurns.has(turnId)) return;
    if (active.turnId && turnId && active.turnId !== turnId) return;
    if (turnId && !active.turnId && m.method !== 'turn/started') {
      if (active.buffered.length < 64) active.buffered.push(m);
      return;
    }
    if (m.method === 'turn/started') {
      active.stats.turnStarted = now;
      active.turnId = p.turn.id;
      active.progress({authorEvent:'activity',providerTurnId:active.turnId,turnStarted:now});
      active.interruptIfRequested();
      for (const waiting of active.buffered.splice(0)) receive(waiting);
    }
    if (m.method === 'error' && p.willRetry) {
      active.stats.retryAt.push(now);
      const info = p.error?.codexErrorInfo;
      if (info) active.stats.retryKind = typeof info === 'string' ? info : Object.keys(info)[0];
      active.progress({authorEvent:'retry_scheduled',retryKind:active.stats.retryKind});
    }
    const probe = active.proposal;
    if (probe && m.method === 'item/started' && p.item?.type === 'agentMessage' && p.item.phase === 'commentary')
      probe.prefixes.set(p.item.id, null);
    if (m.method === 'item/started' && p.item?.type === 'agentMessage') {
      active.phases.set(p.item.id,p.item.phase);
      const partial = active.items.get(p.item.id)?.partial;
      if (p.item.phase === 'final_answer' && partial) {
        active.partial = partial;
        active.capture.record(partial);
      }
    }
    if (m.method === 'item/agentMessage/delta' && p.delta) {
      const item = active.items.get(p.itemId) || { firstDelta: now, firstChunk: p.delta, chunks: 0, partial:'' };
      item.lastDelta = now;
      item.chunks++;
      active.items.set(p.itemId, item);
      const phase = active.phases.get(p.itemId);
      if (phase !== 'commentary' && item.partial.length < 1024*1024) item.partial = (item.partial+p.delta).slice(0,1024*1024);
      if (phase === 'final_answer') {
        active.partial = item.partial;
        active.capture.record(item.partial);
      }
      if (item.chunks === 1) active.progress({authorEvent:'activity',firstDelta:now});
      if (probe) {
        // The first field of a structured proposal can select the code deadline before the program finishes.
        const prefix = probe.prefixes.has(p.itemId) ? probe.prefixes.get(p.itemId) : '';
        if (prefix !== null && prefix.length < 256) {
          const next = prefix + p.delta.slice(0, 256 - prefix.length);
          probe.prefixes.set(p.itemId, next);
          const match = /^\s*\{\s*"proposal"\s*:\s*\{\s*"kind"\s*:\s*"(episode|mechanic)"\s*[,}]/.exec(next);
          if (match) { active.proposal = undefined; probe.report(match[1]); }
        }
      }
    }
    if (m.method === 'item/completed' && p.item?.type === 'agentMessage' && p.item.phase !== 'commentary') {
      active.text = p.item.text;
      active.delta = active.items.get(p.item.id);
    }
    if (m.method === 'thread/tokenUsage/updated') active.usage = p.tokenUsage?.total;
    if (m.method === 'turn/completed') {
      active.stats.turnCompleted = now;
      if (turnId) {
        settledTurns.add(turnId);
        if (settledTurns.size > 64) settledTurns.delete(settledTurns.values().next().value);
      }
      if (active.signal.aborted) {
        lastInterrupt = {state:'confirmed_stopped',providerSessionResumable:Boolean(config)};
        active.progress({authorEvent:'cancel_ack',cancelReceipt:lastInterrupt});
      }
      if (p.turn.status === 'completed') active.resolve();
      else active.reject(Error(safeAuthorError(p.turn.error?.message || p.turn.status)));
    }
  }
  createInterface({input:child.stdout}).on('line',line => {
    let message;
    try { message=JSON.parse(line); } catch { return; }
    if (message && typeof message === 'object') receive(message);
  });
  signal.addEventListener('abort', stop, { once: true });
  try {
    signal.throwIfAborted();
    const initialization = await rpc('initialize', { clientInfo: { name: 'riverside_author', version: '1' } });
    send({ method: 'initialized' });
    const runtimeVersion = /(?:codex_cli_rs|codex-cli|[^\s]*app-server)\/([\w.+-]+)/i.exec(initialization?.userAgent ?? '')?.[1] ??
      capabilitiesFor(config?.route ?? 'codex')?.runtimeVersion ?? null;
    let authMode = null;
    if (config || checkAccount) {
      const account = await rpc('account/read', { refreshToken: false });
      authMode = account?.account?.type ?? null;
      const authState = authMode === 'chatgpt' ? 'ready' : authMode ? 'unsupported_route' : 'login_required';
      const connection = {installed:true,runtimeVersion,authMode,authState,state:authState === 'ready' ? 'connected' : authState};
      if (config) rememberAuthorCapabilities(config.route,connection);
      if (authState !== 'ready') {
        const error = Error(authMode ? 'Codex 当前登录使用其他计费方式。请切换至 ChatGPT 账号登录。' :
          '后台作者需要登录。请按 PLAY.md 完成 Codex 登录，再启动游戏。');
        error.authorEvent = 'waiting_auth';
        throw error;
      }
      if (checkAccount) { stop(); return connection; }
    }
    const requestedModel = config ? config.model ?? undefined : cli.model;
    let models = capabilitiesFor(config?.route ?? 'codex')?.models ?? [];
    if (config) {
      const listed = await discoverCodexModels(rpc,signal,requestedModel,config.explicitEffort);
      if (listed.length) models = listed;
      rememberAuthorCapabilities(config.route,{runtimeVersion,providerId:'openai',models,
        ...(listed.length && {capabilitySource:'model/list'}),schemaOutput:'supported',cancelTurn:'supported',resumeSession:'supported'});
    }
    const threadInput = {
      model: requestedModel,
      cwd: dir,
      approvalPolicy: 'never',
      sandbox: 'read-only',
      ...(config && {modelProvider:'riverside_subscription',
        baseInstructions:'你是《无名旅人拒绝终章》的现场作者。根据本局给出的事实、场景和可用操作写游戏内容。只返回请求的 JSON。',
        developerInstructions:'这一轮所需的游戏状态、合法引用和输出格式都在请求里。'})
    };
    let resumed = null;
    if (config && providerSessionId) {
      resumed = await rpc('thread/resume',{...threadInput,threadId:providerSessionId,excludeTurns:true}).catch(() => {
        signal.throwIfAborted();
        return null;
      });
    }
    const { thread, model, reasoningEffort } = resumed ?? await rpc('thread/start',{...threadInput,ephemeral:!config});
    let currentEffort = reasoningEffort;
    // A resumed thread already includes earlier turns in its cumulative total.
    // Without the preceding reading the first delta is unknown.
    let previousUsage=resumed?undefined:{inputTokens:0,cachedInputTokens:0,outputTokens:0,reasoningOutputTokens:0},
      turnNumber = 0;
    async function turn(shape, prompt, turnSignal, progress, purpose, jobId, options = {}) {
      turnSignal.throwIfAborted();
      if (closed) throw closed;
      if (active) throw Error('作者正在写上一段内容。');
      const outputSchema = z.toJSONSchema(shape, { reused:'ref' });
      delete outputSchema.$schema;
      // World contracts contain optional fields and discriminated unions outside the provider's strict subset.
      // Keep that contract intact for the writer and validate the answer locally before publication.
      const structured=purpose==='prepare';
      const input=structured ? prompt : authorPrompt(shape,prompt);
      const stats = { retryAt: [] };
      const done = Promise.withResolvers();
      const number=++turnNumber;
      let selected;
      try {
        selected = config ? authorTurnIdentity(config,purpose,{model,models,providerId:'openai',runtimeVersion,authMode}) : null;
      } catch (error) {
        if (error.runIdentity) progress({runIdentity:error.runIdentity});
        throw error;
      }
      let identity = selected?.identity && {...selected.identity,modelReported:model ?? null};
      const effort = selected?.effort ?? selected?.defaultEffort ?? currentEffort;
      const record=await meter?.start({sessionId:thread.id,turn:number,model,purpose,jobId,runIdentity:identity,
        promptBytes:Buffer.byteLength(input),schemaBytes:structured ? Buffer.byteLength(JSON.stringify(outputSchema)) : 0});
      let grace, interrupted = false;
      function interruptIfRequested() {
        if (!turnSignal.aborted || !active?.turnId || interrupted) return;
        interrupted = true;
        void rpc('turn/interrupt', {threadId:thread.id, turnId:active.turnId}).catch(() => {});
      }
      const interrupt = () => {
        lastInterrupt = {state:'unknown',providerSessionResumable:null};
        interruptIfRequested();
        grace = setTimeout(stop, 1500).unref();
      };
      const capture = trackAuthorPartial(options);
      active = { ...done, threadId: thread.id, stats, items: new Map(), phases:new Map(), partial:'', capture,buffered:[], progress, signal:turnSignal,
        interruptIfRequested, proposal: options.onProposalKind && {report:options.onProposalKind, prefixes:new Map()} };
      const owner = active;
      turnSignal.addEventListener('abort', interrupt, {once:true});
      let completed=false,submitted=false;
      try {
        turnSignal.throwIfAborted();
        submitted=true;
        lastInterrupt = undefined;
        progress({sessionId:thread.id,sessionTurn:number,model,runIdentity:identity,turnSubmitted:Date.now(),authorEvent:'connected',
          ...(providerSessionId && {providerResume:resumed ? 'resumed' : 'new_session'})});
        await Promise.all([
          done.promise,
          rpc('turn/start', {
            threadId: thread.id,
            ...(model && {model}),
            ...(effort && {effort}),
            input: [{ type: 'text', text: input }],
            ...(structured && {outputSchema})
          }).then(response => {
            if (active !== owner) return;
            if (response?.turn?.id && !active.turnId) active.turnId = response.turn.id;
            active.interruptIfRequested();
            const confirmed = response?.turn?.reasoningEffort;
            if (identity) identity = {...identity,effortApplied:effort ?? null,effortConfirmed:typeof confirmed === 'string' ? confirmed : null};
            currentEffort = effort;
            if (!turnSignal.aborted) progress({authorEvent:'accepted',providerTurnId:active.turnId,runIdentity:identity});
            if (active.turnId) for (const waiting of active.buffered.splice(0)) receive(waiting);
          })
        ]);
        turnSignal.throwIfAborted();
        if (active.delta) Object.assign(stats, active.delta);
        lastInterrupt = {state:'confirmed_stopped',providerSessionResumable:Boolean(config)};
        completed=true;
        progress({authorEvent:'provider_completed',runIdentity:identity});
        return active.text;
      } finally {
        const usage = {};
        for (const [name, key] of Object.entries({
          input_tokens: 'inputTokens',
          cached_input_tokens: 'cachedInputTokens',
          output_tokens: 'outputTokens',
          reasoning_output_tokens: 'reasoningOutputTokens'
        })) {
          if (Number.isFinite(active.usage?.[key]) && Number.isFinite(previousUsage?.[key]) && active.usage[key]>=previousUsage[key])
            usage[name] = active.usage[key] - previousUsage[key];
        }
        if(submitted)previousUsage = completed?active.usage:undefined;
        const stage=!submitted?'not_submitted':completed?'completed':turnSignal.aborted?'interrupted':'failed';
        const receipt=codexUsageReceipt(stage,usage);
        const partial = !completed && (active.text || active.partial);
        active = undefined;
        clearTimeout(grace);
        turnSignal.removeEventListener('abort', interrupt);
        try { if (partial) capture.record(partial,true); await capture.drain(); }
        finally { if (record) await meter.finish({...record,...receipt,runIdentity:identity},receipt.usage,stage); }
        progress({ ...stats, reconnects: stats.retryAt.length, usage:receipt.usage });
      }
    }
    return {
      id: thread.id,
      get closed() {
        return Boolean(closed);
      },
      get interruption() { return lastInterrupt; },
      close: stop,
      warm: (signal) =>
        turn(
          z.strictObject({ ready: z.literal(true) }),
          '你是《无名旅人拒绝终章》这份存档的中文游戏作者。现在只确认就绪。下一轮将提供本世界的地点、可用能力和玩家实际行动。只输出指定的 JSON，不调用工具。',
          signal,
          () => {}, 'prepare'
        ),
      async draft(dir,shape,prompt,turnSignal,progress,options = {}) {
        lastInterrupt = {state:'confirmed_stopped',providerSessionResumable:Boolean(config),notSubmitted:true};
        await mkdir(dir, { recursive: true });
        await saveAuthorPrompt(dir,prompt,options);
        const text = await turn(shape,prompt,turnSignal,progress,authorPhase(options),path.basename(dir),options);
        return parseAuthorOutput(dir,shape,text,options);
      }
    };
  } catch (e) {
    stop();
    throw e;
  } finally {
    signal.removeEventListener('abort', stop);
  }
}
