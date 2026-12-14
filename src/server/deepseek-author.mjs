import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {authorPrompt,captureAuthorPartial,parseAuthorOutput,saveAuthorPrompt} from './author-artifact.mjs';
import {authorPhase,authorTurnIdentity,identityHash} from './author-settings.mjs';

export async function deepSeekConfig(env=process.env,selectedModel) {
  const registry=env.RIVERSIDE_AI_REGISTRY || path.join(homedir(),'.config','ai','api-registry.json');
  const entry=JSON.parse((await readFile(registry,'utf8')).replace(/^\uFEFF/, '')).apis?.deepseek;
  if(!entry?.baseUrl || !entry.model || !entry.keyEnv) throw Error('本机 AI 清单缺少 deepseek 的地址、模型或密钥变量名。');
  const keys=[...new Set([env[entry.keyEnv],entry.backupKeyEnv && env[entry.backupKeyEnv]].filter(Boolean))];
  if(!keys.length) throw Error('请设置环境变量 '+[entry.keyEnv,entry.backupKeyEnv].filter(Boolean).join(' 或 ')+'。');
  const endpoint=new URL(entry.baseUrl.replace(/\/+$/,'')+'/chat/completions');
  if(endpoint.protocol!=='https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
    throw Error('DeepSeek 服务地址需要使用无凭据的 HTTPS 地址。');
  if(selectedModel && selectedModel !== entry.model) throw Error('DeepSeek HTTP 使用本机 AI 清单登记的模型。');
  const model=entry.model;
  const nativeEfforts=entry.reasoning?.[model];
  return {endpoint,model,keys,endpointIdentity:'deepseek-http-'+identityHash(endpoint.origin+endpoint.pathname),nativeEfforts};
}

function reportedUsage(value={}) {
  const result={};
  for(const [key,field] of Object.entries({input_tokens:'prompt_tokens',output_tokens:'completion_tokens',cached_input_tokens:'prompt_cache_hit_tokens'}))
    if(Number.isSafeInteger(value?.[field]) && value[field]>=0) result[key]=value[field];
  return result;
}

// Each turn carries the host's current world facts. A rejected draft never becomes world history.
export function deepSeekWriter(config,meter,send=fetch,settings) {
  const sessionId='deepseek-'+randomUUID(),closed=new AbortController();
  let sessionTurn=0,interruption;
  return {
    id:sessionId,
    get closed() {return closed.signal.aborted;},
    get interruption() {return interruption;},
    close() {closed.abort();},
    async warm(signal) {signal.throwIfAborted();}, // Local configuration was resolved when the writer opened.
    async draft(dir,shape,prompt,signal,progress,options={}) {
      // The journey scheduler owns the task-specific deadline and interrupt.
      const deadline=AbortSignal.any([signal,closed.signal]);
      interruption=undefined;
      const phase=authorPhase(options);
      const nativeEfforts=Object.fromEntries(Object.entries(config.nativeEfforts ?? {}).filter(([,value]) =>
        (value?.thinking === 'enabled' || value?.thinking === 'disabled') && typeof value?.effort === 'string'));
      let selected;
      try {
        if (settings) selected=authorTurnIdentity(settings,phase,{model:config.model,endpointIdentity:config.endpointIdentity,
          authMode:'api_key',models:[{id:config.model,supportedEfforts:Object.keys(nativeEfforts),defaultEffort:null}]});
      } catch (error) { if (error.runIdentity) progress({runIdentity:error.runIdentity}); throw error; }
      let identity=selected?.identity;
      const effort=selected?.effort && nativeEfforts[selected.effort];
      const messages=[
        {role:'system',content:'你是《无名旅人拒绝终章》的内容作者。只返回符合本轮 schema 的 JSON 对象。只使用本次世界事实。'},
        {role:'user',content:authorPrompt(shape,prompt,'json-schema')}
      ];
      await saveAuthorPrompt(dir,prompt,options);
      for(const [index,key] of config.keys.entries()) {
        deadline.throwIfAborted();
        const turn=++sessionTurn;
        const record=await meter.start({sessionId,turn,model:config.model,purpose:phase,jobId:path.basename(dir),runIdentity:identity,
          promptBytes:messages.reduce((n,m)=>n+Buffer.byteLength(m.content),0)});
        let usage={},stage='failed';
        try {
          const now=Date.now();
          if(identity) identity={...identity,effortApplied:effort?.effort ?? null};
          progress({model:config.model,sessionId,sessionTurn:turn,turnSubmitted:now,turnStarted:now,runIdentity:identity,authorEvent:'waiting_provider'});
          const response=await send(config.endpoint,{method:'POST',redirect:'error',signal:deadline,
            headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
            body:JSON.stringify({model:config.model,response_format:{type:'json_object'},max_tokens:8192,messages,
              ...(effort && {reasoning_effort:effort.effort,thinking:{type:effort.thinking}})})});
          if(!response.ok) {
            await response.body?.cancel();
            if(response.status===401 && index+1<config.keys.length) {progress({authorEvent:'retry_scheduled'});continue;}
            if(response.status===401 || response.status===403) progress({authorEvent:'waiting_auth'});
            throw Error('DeepSeek 作者服务返回 HTTP '+response.status+'。');
          }
          progress({authorEvent:'accepted'});
          const packet=await response.json(),text=packet.choices?.[0]?.message?.content;
          usage=reportedUsage(packet.usage);
          const finish=packet.choices?.[0]?.finish_reason;
          if (deadline.aborted || finish && finish !== 'stop') {
            await captureAuthorPartial(options,text);
            deadline.throwIfAborted();
            throw Error('DeepSeek 回报本轮未生成完整候选。');
          }
          if(identity && typeof packet.model === 'string') identity={...identity,modelReported:packet.model};
          progress({draftWritten:Date.now(),authorEvent:'provider_completed',runIdentity:identity});
          const draft=await parseAuthorOutput(dir,shape,text,options);
          deadline.throwIfAborted();
          stage='completed';
          return draft;
        } finally {
          if(deadline.aborted) {
            interruption={state:'unknown',providerSessionResumable:false};
            progress({cancelReceipt:interruption});
          }
          await meter.finish({...record,runIdentity:identity},usage,deadline.aborted?'interrupted':stage);
          progress({usage,turnCompleted:Date.now()});
        }
      }
    }
  };
}
