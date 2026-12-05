import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { openAuthorPeer, safeAuthorError } from './author-process.mjs';
import { rememberAuthorCapabilities } from './author-settings.mjs';
import { authAwareError, tokenUsage } from './author-writer.mjs';

const choices = option => (option?.options ?? []).flatMap(value => typeof value?.value === 'string' ?
  [value.value] : (value?.options ?? []).map(choice => choice.value).filter(id => typeof id === 'string'));
const findOption = (options,category) => options.find(option => option.category === category && option.type === 'select');
const runtimeEnded = (peer, message) => peer.ended.then(() => { throw Error(message); });

export async function openAcpAuthor(cli,dir,settings,signal,{providerSessionId} = {}) {
  const isHarness = settings.route === 'deepseek-harness';
  const args = isHarness ? ['--profile','acp'] : ['acp'];
  let active,sessionId,closed = false;
  const peer = openAuthorPeer(cli,args,dir,'acp',(packet,send) => {
    if (packet.method && packet.id !== undefined) {
      if (packet.method === 'session/request_permission') {
        active?.report({authorEvent:'waiting_approval'});
        send({jsonrpc:'2.0',id:packet.id,result:{outcome:{outcome:'cancelled'}}});
      } else send({jsonrpc:'2.0',id:packet.id,error:{code:-32601,message:'Game writer does not expose client file or terminal tools.'}});
      return;
    }
    if (!active || packet.method !== 'session/update' || packet.params?.sessionId !== sessionId) return;
    const update = packet.params.update;
    if (update?.sessionUpdate === 'agent_message_chunk' && update.content?.type === 'text' && typeof update.content.text === 'string') {
      active.text += update.content.text;
      active.report({authorEvent:'activity',text:active.text});
    }
  });
  const stop = () => { closed = true; peer.stop(); };
  void peer.ended.then(() => { closed = true; });
  signal.addEventListener('abort',stop,{once:true});
  let options,model,baseEffort,sessionSupport,version,resumed = false;
  async function set(configId,value,turnSignal) {
    const response = await peer.request('session/set_config_option',{sessionId,configId,value},turnSignal);
    if (!Array.isArray(response?.configOptions)) throw Error('作者未返回当前 ACP 会话选项。');
    options = response.configOptions;
  }
  try {
    const handshake = await peer.request('initialize',{protocolVersion:1,clientCapabilities:{},
      clientInfo:{name:'riverside-author',version:'1'}},signal);
    if (handshake?.protocolVersion !== 1) throw Error('当前作者未协商到 ACP 协议版本 1。');
    version = handshake.agentInfo?.version;
    sessionSupport = handshake.agentCapabilities?.sessionCapabilities ?? {};
    const params = {cwd:dir,mcpServers:[]};
    const prior = providerSessionId && sessionSupport.resume && await peer.request('session/resume',{...params,sessionId:providerSessionId},signal)
      .catch(() => { signal.throwIfAborted(); return null; });
    const session = prior || await peer.request('session/new',params,signal);
    resumed = Boolean(prior);
    sessionId = prior ? providerSessionId : session?.sessionId;
    if (typeof sessionId !== 'string' || !sessionId) throw Error('作者未回报 ACP 会话编号。');
    options = session?.configOptions ?? [];
    let modelOption = findOption(options,'model');
    if (settings.model && modelOption?.currentValue !== settings.model) {
      if (!choices(modelOption).includes(settings.model)) throw Error('当前 ACP 会话未列出所选模型。');
      await set(modelOption.id,settings.model,signal);
      modelOption = findOption(options,'model');
      if (modelOption?.currentValue !== settings.model) throw Error('ACP 会话未确认选定模型。');
    }
    const mode = findOption(options,'mode');
    if (mode && choices(mode).includes('read-only') && mode.currentValue !== 'read-only') await set(mode.id,'read-only',signal);
    model = modelOption?.currentValue ?? session?.models?.currentModelId;
    const effortOption = findOption(options,'thought_level');
    baseEffort = effortOption?.currentValue;
    const allModels = choices(modelOption);
    if (model && !allModels.includes(model)) allModels.push(model);
    rememberAuthorCapabilities(settings.route,{runtimeVersion:version,installed:true,authState:'unknown',state:'connected',
      capabilitySource:'acp_session_options',resumeSession:sessionSupport.resume ? 'supported' : 'unknown',
      models:allModels.map(id => ({id,providerId:settings.providerId,
        supportedEfforts:id === model && effortOption ? choices(effortOption) : null,defaultEffort:id === model ? baseEffort ?? null : null}))});
  } catch(error) {
    stop();
    signal.throwIfAborted();
    throw authAwareError(safeAuthorError(error.message));
  } finally { signal.removeEventListener('abort',stop); }

  return {
    get sessionId() { return sessionId; },
    get closed() { return closed; },
    details:{model,runtimeVersion:version ?? null,authMode:isHarness ? 'acp_profile' : 'official_harness'},
    close() {
      if (sessionSupport.close && !closed) void peer.request('session/close',{sessionId},AbortSignal.timeout(700)).catch(() => {}).finally(stop);
      else stop();
    },
    async run({prompt,signal,effort,report}) {
      signal.throwIfAborted();
      const effortOption = findOption(options,'thought_level');
      const nextEffort = effort ?? baseEffort;
      if (effort && !choices(effortOption).includes(effort)) throw Error('当前 ACP 会话未公布这个档位。');
      if (nextEffort && effortOption?.currentValue !== nextEffort) await set(effortOption.id,nextEffort,signal);
      const confirmed = findOption(options,'thought_level')?.currentValue;
      if (effort && confirmed !== effort) throw Error('ACP 会话未确认选定档位。');
      signal.throwIfAborted();
      let grace;
      const interrupt = () => {
        peer.send({jsonrpc:'2.0',method:'session/cancel',params:{sessionId}});
        grace = setTimeout(stop,1500).unref();
      };
      active = {report,text:''};
      signal.addEventListener('abort',interrupt,{once:true});
      try {
        const pending = peer.request('session/prompt',{sessionId,prompt:[{type:'text',text:prompt}]});
        report({authorEvent:'accepted',sessionId,modelReported:model,effortApplied:nextEffort,effortConfirmed:confirmed,
          turnStarted:Date.now(),...(providerSessionId && {providerResume:resumed ? 'resumed' : 'new_session'})});
        if (signal.aborted) interrupt();
        const result = await pending;
        if (signal.aborted) {
          report({authorEvent:'cancel_ack',cancelReceipt:{state:'confirmed_stopped',providerSessionResumable:sessionSupport.resume ? true : null}});
          signal.throwIfAborted();
        }
        if (result?.stopReason !== 'end_turn') throw Error('ACP 作者未正常完成本轮。'+safeAuthorError(result?.stopReason));
        return {text:active.text,usage:tokenUsage(result.usage,{input_tokens:'inputTokens',output_tokens:'outputTokens',cached_input_tokens:'cachedReadTokens'})};
      } catch(error) { signal.throwIfAborted(); throw authAwareError(safeAuthorError(error.message)); }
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
