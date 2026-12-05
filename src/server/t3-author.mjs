import { setTimeout as delay } from 'node:timers/promises';
import { openAuthorProcess } from './author-process.mjs';
import { authAwareError } from './author-writer.mjs';

export function t3Connection(env = process.env) {
  const project = env.RIVERSIDE_T3_PROJECT;
  if (!project) throw Error('请设置 RIVERSIDE_T3_PROJECT，指向已在 T3 登记的游戏草稿项目。');
  const address = env.RIVERSIDE_T3_MCP_URL;
  if (!address) return {project};
  const endpoint = new URL(address);
  if (!['http:','https:'].includes(endpoint.protocol) || !['127.0.0.1','[::1]','localhost'].includes(endpoint.hostname) ||
      endpoint.username || endpoint.password || endpoint.pathname !== '/mcp' || endpoint.search || endpoint.hash)
    throw Error('T3 的 MCP 地址需要指向同机服务的 /mcp。');
  if (!env.RIVERSIDE_T3_MCP_TOKEN) throw Error('请设置 RIVERSIDE_T3_MCP_TOKEN。');
  return {project,endpoint,token:env.RIVERSIDE_T3_MCP_TOKEN};
}

async function t3Command(cli,dir,args,prompt,signal) {
  signal.throwIfAborted();
  const proc = openAuthorProcess(cli,['thread',...args],dir);
  const lines = [];
  proc.subscribe(line => lines.push(line));
  const stop = () => proc.stop();
  signal.addEventListener('abort',stop,{once:true});
  try {
    if (signal.aborted) stop();
    else proc.input(prompt ?? '');
    const result = await proc.ended;
    signal.throwIfAborted();
    if (result.code !== 0) throw authAwareError('T3 线程命令失败。'+result.detail);
    try { return JSON.parse(lines.join('\n')); }
    catch { throw Error('T3 线程命令未回报 JSON。'); }
  } finally { signal.removeEventListener('abort',stop); }
}

async function t3Mcp(connection,signal,send) {
  if (!connection.endpoint) return;
  let seq = 0, session, version = '2025-06-18';
  async function request(method,params,check = signal,notify = false) {
    const id = ++seq;
    const response = await send(connection.endpoint,{method:'POST',redirect:'error',signal:check,
      headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',Authorization:'Bearer '+connection.token,
        'MCP-Protocol-Version':version,...(session && {'Mcp-Session-Id':session})},
      body:JSON.stringify({jsonrpc:'2.0',...(!notify && {id}),method,params})});
    if (!response.ok) throw authAwareError('T3 MCP 返回 HTTP '+response.status+'。');
    session = response.headers.get('Mcp-Session-Id') ?? session;
    if (notify) { await response.body?.cancel(); return; }
    let packet;
    if (response.headers.get('content-type')?.includes('text/event-stream')) {
      const stream = response.body.getReader(), decoder = new TextDecoder();
      try {
        let pending = '';
        while (!packet) {
          const {value,done} = await stream.read();
          if (done) break;
          pending += decoder.decode(value,{stream:true});
          const parts = pending.split(/\r?\n\r?\n/);
          pending = parts.pop();
          for (const event of parts) {
            const text = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
            try { const update = JSON.parse(text); if (update?.id === id) packet = update; }
            catch { /* SSE can also carry comments and server notifications. */ }
          }
        }
      } finally { await stream.cancel().catch(() => {}); }
    } else packet = await response.json();
    if (packet?.id !== id || packet.error || packet.result?.isError) throw Error('T3 MCP 命令未成功。');
    return packet.result;
  }
  const ready = await request('initialize',{protocolVersion:version,capabilities:{},clientInfo:{name:'riverside-author',version:'1'}});
  version = ready?.protocolVersion ?? version;
  await request('notifications/initialized',{},signal,true);
  const manifest = await request('tools/list',{});
  const tools = new Set((manifest?.tools ?? []).map(tool => tool.name));
  return {
    supports:tool => tools.has(tool),
    async call(tool,args,check) {
      if (!tools.has(tool)) throw Error('T3 MCP 没有公开 '+tool+'。');
      return (await request('tools/call',{name:tool,arguments:args},check))?.structuredContent;
    },
    close() {
      if (!session) return;
      void send(connection.endpoint,{method:'DELETE',redirect:'error',signal:AbortSignal.timeout(1200),
        headers:{Authorization:'Bearer '+connection.token,'MCP-Protocol-Version':version,'Mcp-Session-Id':session}})
        .then(response => response.body?.cancel()).catch(() => {});
    }
  };
}

const stopped = new Set(['failed','interrupted','cancelled','rolled_back','aborted','error']);
const running = new Set(['preparing','queued','starting','running','waiting','interrupting']);
const effortOptions = {codex:'reasoningEffort',claudeAgent:'effort'};

export async function t3ModelCapabilities(connection, settings, signal, send = fetch) {
  if (!connection.endpoint || settings.providerId==='provider_selected') return;
  const mcp = await t3Mcp(connection,signal,send);
  try {
    if (!mcp.supports('orchestrator_capabilities')) return;
    const result = await mcp.call('orchestrator_capabilities',settings.model?{search:settings.model}:{});
    const provider = result?.providers?.find(provider=>provider.providerInstanceId===settings.providerId);
    return (provider?.models ?? []).map(model=>{
      const option = model.options?.find(option=>option.id===effortOptions[provider.driverKind]);
      return {id:model.id,providerId:provider.providerInstanceId,effortOptionId:option?.id ?? null,
        supportedEfforts:option?.values?.filter(value=>typeof value==='string') ?? [],
        defaultEffort:typeof option?.default==='string' ? option.default : null};
    });
  } finally { mcp.close(); }
}

export function t3EffortOption(settings, model, runtimeVersion) {
  if (model && Object.hasOwn(model,'effortOptionId')) return model.effortOptionId;
  // The installed v0.1.11 CLI uses these built-in instances. Other instances need the catalog.
  if (runtimeVersion==='0.1.11') return {codex:'reasoningEffort',claudeAgent:'effort',claude:'effort'}[settings.providerId] ?? null;
  return null;
}

export function t3Transport(cli,dir,settings,connection,{providerSessionId,send = fetch,pollMs = 900,models,runtimeVersion} = {}) {
  let threadId = providerSessionId,threadEffort,threadModel;
  const show = (id,signal,messages='8') => t3Command(cli,dir,['show','--json','--messages',messages,id],undefined,signal);

  async function inspect(mcp,sessionId,runId,signal) {
    const result = await show(sessionId,signal);
    const thread = result.thread;
    if (thread?.threadId!==sessionId) throw Error('T3 返回了不同线程的状态。');
    const text = result.messages?.findLast(entry=>entry.role==='assistant' && entry.runId===runId && typeof entry.text==='string')?.text;
    const state = mcp?.supports('t3_thread_wait') && await mcp.call('t3_thread_wait',{threadId:sessionId,runId,timeoutMs:500},signal);
    const exact = state?.threadId===sessionId && state.runId===runId;
    const status = exact ? state.status : thread.activeRunId===runId || thread.latestRunId===runId && !thread.activeRunId ? thread.status : null;
    const common = {providerStatus:status,thread,text,providerSessionResumable:true};
    if (status==='completed') return {...common,state:'completed'};
    if (stopped.has(status)) return {...common,state:'stopped'};
    if (running.has(status)) return {...common,state:'running',waitingApproval:thread.activeRunId===runId && thread.pendingRequestCount>0};
    return {...common,state:'unknown'};
  }

  async function reconcileRun(run,{signal,stop=false}) {
    const {providerSessionId:sessionId,providerTurnId:runId} = run;
    if (!sessionId || !runId) return {state:'unknown'};
    const mcp = await t3Mcp(connection,signal,send);
    try {
      if (stop && mcp?.supports('t3_thread_interrupt')) await mcp.call('t3_thread_interrupt',{threadId:sessionId,runId},signal);
      let result = await inspect(mcp,sessionId,runId,signal);
      if (result.state==='completed' && !result.text) {
        // A wait response can arrive after the first read. Read that run's messages again.
        const final = await show(sessionId,signal,'32');
        if (final.thread?.threadId===sessionId)
          result.text = final.messages?.findLast(entry=>entry.role==='assistant' && entry.runId===runId && typeof entry.text==='string')?.text;
      }
      return result;
    } finally { mcp?.close(); }
  }

  return {
    get sessionId() { return threadId; },
    details:{authMode:connection.endpoint ? 't3_local_mcp' : 't3_local_cli',runtimeVersion,models},
    reconcileRun,
    async run({prompt,effort,signal,report}) {
      if (settings.model && settings.providerId === 'provider_selected') throw Error('T3 明确指定模型时需要提供 RIVERSIDE_T3_PROVIDER。');
      if (effort && !settings.model) throw Error('T3 设置档位时需要同时指定底层模型和渠道。');
      const model = models?.find(model=>model.id===settings.model && (!model.providerId || model.providerId===settings.providerId));
      const option = t3EffortOption(settings,model,runtimeVersion);
      if (effort && !option) throw Error('当前 T3 渠道未公布该模型的档位参数。');
      const mcp = await t3Mcp(connection,signal,send);
      let runId, partial = '';
      const old = threadId;
      try {
        const previous = old && await show(old,signal).catch(() => { signal.throwIfAborted(); return null; });
        const prior = previous?.thread;
        const reusable = prior && prior.threadId===old && (prior.status==='completed' || stopped.has(prior.status)) &&
          !prior.activeRunId && !prior.pendingRequestCount && threadEffort===effort && threadModel===prior.model &&
          (!settings.model || settings.model===prior.model && settings.providerId===prior.providerInstanceId);
        signal.throwIfAborted();
        await report({authorEvent:'submitting',submissionState:'possibly_submitted',...(reusable && {sessionId:old})});
        if (signal.aborted) {
          await report({submissionState:'not_submitted'});
          signal.throwIfAborted();
        }
        // Keep the exact IDs even if cancellation arrives during delivery.
        const submitting = AbortSignal.timeout(8000);
        const accepted = reusable ? await t3Command(cli,dir,['send','--json',old,'-'],prompt,submitting) :
          await t3Command(cli,dir,['start','--json','--title','无名旅人拒绝终章地图制作',
            ...(settings.model ? ['--provider',settings.providerId,'--model',settings.model] : []),
            ...(effort ? ['--option',option+'='+effort] : []),connection.project,'-'],prompt,submitting);
        threadId = reusable ? old : accepted.threadId;
        runId = accepted.runId;
        threadEffort = effort;
        if (typeof threadId !== 'string' || typeof runId !== 'string') throw Error('T3 未回报已启动的线程及轮次编号。');
        await report({authorEvent:'accepted',submissionState:'confirmed',providerRunStatus:'running',sessionId:threadId,
          providerTurnId:runId,turnStarted:Date.now(),effortApplied:effort,
          ...(old && {providerResume:reusable ? 'resumed' : 'new_session'})});
        for (;;) {
          signal.throwIfAborted();
          const result = await inspect(mcp,threadId,runId,signal);
          const {thread,text,state} = result;
          threadModel = thread.model;
          if (text && text !== partial) { partial = text; report({authorEvent:'activity',text}); }
          if (thread.latestRunId===runId || thread.activeRunId===runId) report({modelReported:thread.model,providerId:thread.providerInstanceId});
          if (result.waitingApproval) report({authorEvent:'waiting_approval'});
          if (state==='stopped') {
            await report({providerRunStatus:'stopped'});
            throw Error('T3 未交回本轮的完整候选。');
          }
          if (state==='completed' && text) return {text};
          if (state==='unknown') throw Error('T3 尚未回报该轮的确切状态。');
          if (state==='completed' && !text) {
            const final = await show(threadId,signal);
            const reply = final.thread?.threadId===threadId && final.messages?.findLast(entry=>entry.role==='assistant' && entry.runId===runId);
            if (reply?.text) return {text:reply.text};
            throw Error('T3 已完成此轮，暂未取回本轮草稿。');
          }
          await delay(pollMs,undefined,{signal});
        }
      } catch(error) {
        if (signal.aborted && threadId && runId && mcp?.supports('t3_thread_interrupt')) {
          const ending = AbortSignal.timeout(1700);
          try {
            await mcp.call('t3_thread_interrupt',{threadId,runId},ending);
            const outcome = await inspect(mcp,threadId,runId,ending);
            if (outcome.state==='stopped')
              await report({authorEvent:'cancel_ack',providerRunStatus:'stopped',cancelReceipt:{state:'confirmed_stopped',providerSessionResumable:true}});
          } catch { /* Closing a local CLI cannot confirm that the T3 server stopped its turn. */ }
        }
        signal.throwIfAborted();
        throw error;
      } finally { mcp?.close(); }
    }
  };
}
