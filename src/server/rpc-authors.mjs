import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { openAuthorPeer, safeAuthorError } from './author-process.mjs';
import { rememberAuthorCapabilities } from './author-settings.mjs';
import { authAwareError, tokenUsage } from './author-writer.mjs';

const choices = option => (option?.options ?? []).flatMap(value => typeof value?.value === 'string' ?
  [value.value] : (value?.options ?? []).map(choice => choice.value).filter(id => typeof id === 'string'));
const findOption = (options,category) => options.find(option => option.category === category && option.type === 'select') ??
  options.find(option => !option.category && option.id === category && option.type === 'select');
const runtimeEnded = (peer, message) => peer.ended.then(() => { throw Error(message); });

function acpError(error,isHarness) {
  const failure = authAwareError(safeAuthorError(error.message));
  failure.code = error.code;
  if (error.code === -32000) failure.authorEvent = 'waiting_auth';
  if (failure.authorEvent === 'waiting_auth' && !isHarness)
    failure.message = 'Antigravity CLI 需要登录。可运行 agy acp --login。'+failure.message;
  return failure;
}

export async function openAcpAuthor(cli,dir,settings,signal,{providerSessionId} = {}) {
  const isHarness = settings.route === 'deepseek-harness';
  const args = isHarness ? ['--profile','acp'] : ['acp'];
  let active,sessionId,closed = false;
  let options = [],legacyModel,baseEffort,sessionSupport,version,details,resumed = false;
  const option = category => findOption(options,category);
  const currentModel = () => option('model')?.currentValue ?? legacyModel;
  const peer = openAuthorPeer(cli,args,dir,'acp',(packet,send) => {
    if (packet.method && packet.id !== undefined) {
      if (packet.method === 'session/request_permission') {
        active?.report({authorEvent:'waiting_approval'});
        send({jsonrpc:'2.0',id:packet.id,result:{outcome:{outcome:'cancelled'}}});
      } else send({jsonrpc:'2.0',id:packet.id,error:{code:-32601,message:'Game writer does not expose client file or terminal tools.'}});
      return;
    }
    if (packet.method !== 'session/update' || !sessionId || packet.params?.sessionId !== sessionId) return;
    const update = packet.params.update;
    if (update?.sessionUpdate === 'config_option_update' && Array.isArray(update.configOptions)) options = update.configOptions;
    if (active && update?.sessionUpdate === 'agent_message_chunk' && update.content?.type === 'text' && typeof update.content.text === 'string') {
      active.text += update.content.text;
      active.report({authorEvent:'activity',text:active.text});
    }
  });
  const stop = () => { closed = true; peer.stop(); };
  void peer.ended.then(() => { closed = true; });
  signal.addEventListener('abort',stop,{once:true});
  async function set(configId,value,turnSignal) {
    const response = await peer.request('session/set_config_option',{sessionId,configId,value},turnSignal);
    if (!Array.isArray(response?.configOptions)) throw Error('作者未返回当前 ACP 会话选项。');
    options = response.configOptions;
  }
  function recordOptions() {
    const model = currentModel(), effort = option('thought_level');
    const ids = new Set(choices(option('model')));
    if (model) ids.add(model);
    const models = [...ids].map(id => ({id,providerId:settings.providerId,
      supportedEfforts:id === model && effort ? choices(effort) : null,
      defaultEffort:id === model ? effort?.currentValue ?? null : null}));
    rememberAuthorCapabilities(settings.route,{runtimeVersion:version,installed:true,authState:'unknown',state:'connected',detail:null,
      capabilitySource:'acp_session_options',resumeSession:sessionSupport.resume || sessionSupport.load ? 'supported' : 'unknown',models});
    return {model,models,runtimeVersion:version ?? null,authMode:isHarness ? 'acp_profile' : 'official_harness'};
  }
  async function restore(method,params) {
    try { return await peer.request(method,{...params,sessionId},signal); }
    catch(error) {
      signal.throwIfAborted();
      if (acpError(error,isHarness).authorEvent === 'waiting_auth') throw error;
      return null;
    }
  }
  try {
    signal.throwIfAborted();
    const handshake = await peer.request('initialize',{protocolVersion:1,clientCapabilities:{},
      clientInfo:{name:'riverside-author',version:'1'}},signal);
    if (handshake?.protocolVersion !== 1) throw Error('当前作者未协商到 ACP 协议版本 1。');
    version = handshake.agentInfo?.version;
    const capabilities = handshake.agentCapabilities ?? {};
    sessionSupport = {...capabilities.sessionCapabilities,load:capabilities.loadSession || capabilities.sessionCapabilities?.load};
    const params = {cwd:dir,mcpServers:[]};
    let prior;
    if (providerSessionId) {
      sessionId = providerSessionId;
      if (sessionSupport.resume) prior = await restore('session/resume',params);
      if (!prior && sessionSupport.load) prior = await restore('session/load',params);
    }
    if (!prior) { sessionId = undefined; options = []; }
    const session = prior || await peer.request('session/new',params,signal);
    resumed = Boolean(prior);
    sessionId = prior ? providerSessionId : session?.sessionId;
    if (typeof sessionId !== 'string' || !sessionId) throw Error('作者未回报 ACP 会话编号。');
    options = session?.configOptions ?? options;
    legacyModel = session?.models?.currentModelId;
    const mode = option('mode'), modes = choices(mode);
    const writerMode = modes.includes('read-only') ? 'read-only' : !isHarness && modes.includes('default') ? 'default' : null;
    if (writerMode && mode.currentValue !== writerMode) await set(mode.id,writerMode,signal);
    if (settings.model && currentModel() !== settings.model) {
      const modelOption = option('model');
      if (!choices(modelOption).includes(settings.model)) {
        recordOptions();
        throw Error('当前 ACP 会话未列出所选模型 '+safeAuthorError(settings.model)+'。');
      }
      await set(modelOption.id,settings.model,signal);
      if (currentModel() !== settings.model) throw Error('ACP 会话未确认选定模型。');
    }
    details = recordOptions();
    baseEffort = option('thought_level')?.currentValue;
  } catch(error) {
    stop();
    await peer.ended;
    signal.throwIfAborted();
    throw acpError(error,isHarness);
  } finally { signal.removeEventListener('abort',stop); }

  return {
    get sessionId() { return sessionId; },
    get closed() { return closed; },
    details,
    async close() {
      if (!closed) {
        closed = true;
        if (sessionSupport.close) await peer.request('session/close',{sessionId},AbortSignal.timeout(700)).catch(() => {});
        stop();
      }
      await peer.ended;
    },
    async run({prompt,signal,effort,report}) {
      signal.throwIfAborted();
      let grace;
      const interrupt = () => {
        if (grace) return;
        peer.send({jsonrpc:'2.0',method:'session/cancel',params:{sessionId}});
        grace = setTimeout(stop,1500).unref();
      };
      const cancelConfirmed = () => report({authorEvent:'cancel_ack',cancelReceipt:{state:'confirmed_stopped',
        providerSessionResumable:sessionSupport.resume || sessionSupport.load ? true : null}});
      try {
        const model = currentModel();
        if (settings.model && model !== settings.model) throw Error('ACP 会话已切换模型。请重新连接作者。');
        const effortOption = option('thought_level');
        const nextEffort = effort ?? (model === details.model ? baseEffort : undefined);
        if (nextEffort && effortOption?.currentValue !== nextEffort) {
          if (!choices(effortOption).includes(nextEffort)) throw Error('当前 ACP 会话未公布档位 '+safeAuthorError(nextEffort)+'。');
          await set(effortOption.id,nextEffort,signal);
        }
        const confirmed = option('thought_level')?.currentValue;
        if (effort && confirmed !== effort) throw Error('ACP 会话未确认选定档位。');
        signal.throwIfAborted();
        active = {report,text:''};
        signal.addEventListener('abort',interrupt,{once:true});
        const pending = peer.request('session/prompt',{sessionId,prompt:[{type:'text',text:prompt}]});
        report({authorEvent:'accepted',sessionId,modelReported:currentModel(),effortApplied:nextEffort,effortConfirmed:confirmed,
          turnStarted:Date.now(),...(providerSessionId && {providerResume:resumed ? 'resumed' : 'new_session'})});
        if (signal.aborted) interrupt();
        const result = await pending;
        if (signal.aborted && result?.stopReason === 'cancelled') cancelConfirmed();
        signal.throwIfAborted();
        if (result?.stopReason !== 'end_turn') throw Error('ACP 作者未正常完成本轮（'+safeAuthorError(result?.stopReason ?? '未返回结束原因')+'）。');
        const completedModel = currentModel(), completedEffort = option('thought_level')?.currentValue;
        if (completedModel !== model || completedEffort !== confirmed)
          report({modelReported:completedModel,effortConfirmed:completedEffort});
        if (settings.model && completedModel !== settings.model) throw Error('ACP 作者在本轮切换了模型。');
        if (effort && completedEffort !== effort) throw Error('ACP 作者在本轮切换了推理档位。');
        if (!active.text.trim()) throw Error('ACP 作者本轮未返回正文。');
        return {text:active.text,usage:tokenUsage(result.usage,{input_tokens:'inputTokens',output_tokens:'outputTokens',cached_input_tokens:'cachedReadTokens'})};
      } catch(error) {
        if (signal.aborted && error.code === -32800) cancelConfirmed();
        signal.throwIfAborted();
        throw acpError(error,isHarness);
      }
      finally { clearTimeout(grace); signal.removeEventListener('abort',interrupt); active = undefined; }
    }
  };
}

function piModelId(model) {
  return model && typeof model.provider === 'string' && typeof model.id === 'string' ? model.provider+'/'+model.id : null;
}

function piThinking(model) {
  if (Array.isArray(model.supportedThinkingLevels)) return model.supportedThinkingLevels.filter(level => typeof level === 'string');
  if (model.reasoning !== true) return model.reasoning === false ? [] : null;
  return ['off','minimal','low','medium','high','xhigh','max'].filter(level => model.thinkingLevelMap?.[level] !== null &&
    (!['xhigh','max'].includes(level) || model.thinkingLevelMap?.[level] !== undefined));
}

export async function openPiAuthor(cli,dir,settings,signal,{providerSessionId} = {}) {
  const file = providerSessionId && /^[\w-]+$/.test(providerSessionId) &&
    (await readdir(dir)).find(name => name.endsWith('_'+providerSessionId+'.jsonl'));
  const args = ['--mode','rpc','--session-dir',dir,'--no-tools','--no-extensions','--no-skills','--no-prompt-templates',
    ...(file ? ['--session',path.join(dir,file)] : [])];
  let active,sessionId,closed = false;
  const peer = openAuthorPeer(cli,args,dir,'pi',(packet,send) => {
    if (packet.type === 'extension_ui_request') {
      active?.report({authorEvent:'waiting_approval'});
      send({type:'extension_ui_response',id:packet.id,cancelled:true});
    }
    if (!active) return;
    if (packet.type === 'agent_start') active.report({authorEvent:'activity',turnStarted:Date.now()});
    if (packet.type === 'auto_retry_start') active.report({authorEvent:'retry_scheduled'});
    if (packet.type === 'message_update' && packet.assistantMessageEvent?.type === 'text_delta') {
      active.text += packet.assistantMessageEvent.delta ?? '';
      active.report({authorEvent:'activity',text:active.text});
    }
    if (packet.type === 'message_end' && packet.message?.role === 'assistant') {
      active.message = packet.message;
      const text = packet.message.content?.filter(block => block.type === 'text').map(block => block.text).join('');
      if (text) { active.text = text; active.report({authorEvent:'activity',text}); }
    }
    if (packet.type === 'agent_settled') active.done.resolve(packet);
  });
  const stop = () => { closed = true; peer.stop(); };
  void peer.ended.then(() => { closed = true; });
  signal.addEventListener('abort',stop,{once:true});
  let initial,models = [],model;
  try {
    initial = await peer.request('get_state',{},signal);
    const catalog = await peer.request('get_available_models',{},signal);
    model = initial?.model;
    if (settings.model && piModelId(model) !== settings.model) {
      const desired = catalog?.models?.find(item => piModelId(item) === settings.model);
      if (!desired) throw Error('Pi 未列出所选渠道和模型。请选 provider/model 格式的模型。');
      await peer.request('set_model',{provider:desired.provider,modelId:desired.id},signal);
      initial = await peer.request('get_state',{},signal);
      model = initial?.model;
      if (piModelId(model) !== settings.model) throw Error('Pi 未确认选定模型。');
    }
    sessionId = initial?.sessionId;
    models = (catalog?.models ?? []).filter(piModelId).map(item => ({id:piModelId(item),providerId:item.provider,
      supportedEfforts:piThinking(item),defaultEffort:piModelId(item) === piModelId(model) ? initial.thinkingLevel ?? null : null}));
    rememberAuthorCapabilities(settings.route,{installed:true,state:'connected',authState:'unknown',capabilitySource:'pi_rpc',
      providerId:model?.provider,models,resumeSession:'supported'});
  } catch(error) { stop(); signal.throwIfAborted(); throw authAwareError(safeAuthorError(error.message)); }
  finally { signal.removeEventListener('abort',stop); }
  let currentThinking = initial.thinkingLevel;

  return {
    get sessionId() { return sessionId; },
    get closed() { return closed; },
    details:{model:piModelId(model),providerId:model?.provider ?? settings.providerId,models,authMode:'pi_provider_settings'},
    close:stop,
    async run({prompt,signal,effort,defaultEffort,report}) {
      signal.throwIfAborted();
      const thinking = effort ?? defaultEffort;
      if (thinking && thinking !== currentThinking) {
        await peer.request('set_thinking_level',{level:thinking},signal);
        const status = await peer.request('get_state',{},signal);
        currentThinking = status?.thinkingLevel;
        if (currentThinking !== thinking) throw Error('Pi 未确认选定档位。');
      }
      let grace;
      let stopRequest;
      const interrupt = () => {
        if (stopRequest) return;
        grace = setTimeout(stop,1600).unref();
        stopRequest = (async () => {
          await peer.request('clear_queue',{},AbortSignal.timeout(500)).catch(() => {});
          await peer.request('abort',{},AbortSignal.timeout(800)).catch(() => {});
        })();
      };
      active = {report,done:Promise.withResolvers(),text:''};
      signal.addEventListener('abort',interrupt,{once:true});
      const finished = Promise.race([active.done.promise,runtimeEnded(peer,'Pi 在稳定结束前退出。')]);
      // Attach a rejection handler before the prompt response, which may arrive after the process exits.
      void finished.catch(() => {});
      try {
        await peer.request('prompt',{message:prompt});
        report({authorEvent:'accepted',sessionId,modelReported:model?.id,providerId:model?.provider,
          effortApplied:thinking,effortConfirmed:currentThinking,
          ...(providerSessionId && {providerResume:file ? 'resumed' : 'new_session'})});
        if (signal.aborted) interrupt();
        const settled = await finished;
        if (signal.aborted) {
          await stopRequest;
          report({authorEvent:'cancel_ack',cancelReceipt:{state:'confirmed_stopped',providerSessionResumable:Boolean(sessionId)}});
          signal.throwIfAborted();
        }
        const message = active.message;
        if (settled.aborted || !message || ['error','aborted','length'].includes(message.stopReason))
          throw authAwareError('Pi 未交回完整候选。'+safeAuthorError(message?.errorMessage));
        const {text} = await peer.request('get_last_assistant_text',{},signal) ?? {};
        return {text:text ?? active.text,usage:tokenUsage(message.usage,{input_tokens:'input',output_tokens:'output',cached_input_tokens:'cacheRead'})};
      } finally { clearTimeout(grace); signal.removeEventListener('abort',interrupt); active = undefined; }
    }
  };
}
