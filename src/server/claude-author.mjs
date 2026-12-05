import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { openAuthorProcess, safeAuthorError } from './author-process.mjs';
import { authAwareError, tokenUsage } from './author-writer.mjs';
import { identityHash } from './author-settings.mjs';

export async function claudeConnection(route,env = process.env) {
  const childEnv = {...env};
  const experimental = route === 'deepseek-via-claude';
  const authMode = experimental ? 'gateway_api_key' : env.RIVERSIDE_CLAUDE_AUTH || 'api_key';
  if (!['api_key','vertex','bedrock','local_cli','gateway_api_key'].includes(authMode) || !experimental && authMode === 'gateway_api_key')
    throw Error('Claude Code 的认证方式无效。');
  for (const key of ['ANTHROPIC_BASE_URL','CLAUDE_CODE_OAUTH_TOKEN','ANTHROPIC_AUTH_TOKEN','CLAUDE_CODE_EFFORT_LEVEL',
    'CLAUDE_CODE_USE_BEDROCK','CLAUDE_CODE_USE_VERTEX','CLAUDE_CODE_USE_FOUNDRY']) delete childEnv[key];

  let endpointIdentity = 'claude-official', registryModel;
  const serviceId = experimental ? env.RIVERSIDE_CLAUDE_DEEPSEEK_SERVICE_ID : authMode === 'api_key' && env.RIVERSIDE_CLAUDE_SERVICE_ID;
  if (experimental && !serviceId) throw authAwareError('DeepSeek 兼容实验需要设置 RIVERSIDE_CLAUDE_DEEPSEEK_SERVICE_ID。');
  if (serviceId) {
    const file = env.RIVERSIDE_AI_REGISTRY || path.join(homedir(),'.config','ai','api-registry.json');
    const entry = JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,'')).apis?.[serviceId];
    if (!entry?.baseUrl || !entry.model || !entry.keyEnv) throw Error('本机 AI 清单缺少该作者的地址、模型或密钥变量名。');
    const endpoint = new URL(entry.baseUrl);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.hash || endpoint.search)
      throw Error('作者服务地址需使用无凭据的 HTTPS 地址。');
    if (!experimental && endpoint.hostname !== 'api.anthropic.com') throw Error('Claude Code 官方线路需要 Anthropic 官方 API 地址。');
    const key = env[entry.keyEnv] || env[entry.backupKeyEnv];
    if (!key) throw authAwareError('API key is missing。请设置环境变量 '+[entry.keyEnv,entry.backupKeyEnv].filter(Boolean).join(' 或 ')+'。');
    endpointIdentity = 'claude-'+identityHash(endpoint.origin+endpoint.pathname);
    registryModel = entry.model;
    childEnv.ANTHROPIC_BASE_URL = endpoint.href;
    if (experimental) {
      delete childEnv.ANTHROPIC_API_KEY;
      childEnv.ANTHROPIC_AUTH_TOKEN = key;
    } else childEnv.ANTHROPIC_API_KEY = key;
  }
  if (authMode === 'api_key' && !childEnv.ANTHROPIC_API_KEY)
    throw authAwareError('API key is missing。请设置 ANTHROPIC_API_KEY 或指定本机 AI 清单中的服务 ID。');
  if (authMode !== 'api_key' && !experimental) delete childEnv.ANTHROPIC_API_KEY;
  if (authMode === 'vertex') childEnv.CLAUDE_CODE_USE_VERTEX = '1';
  if (authMode === 'bedrock') childEnv.CLAUDE_CODE_USE_BEDROCK = '1';
  if (authMode === 'local_cli' && env.CLAUDE_CODE_OAUTH_TOKEN) childEnv.CLAUDE_CODE_OAUTH_TOKEN = env.CLAUDE_CODE_OAUTH_TOKEN;
  return { env:childEnv, authMode, endpointIdentity, registryModel };
}

function nativeSchema(shape) {
  const definition = z.toJSONSchema(shape);
  delete definition.$schema;
  const allowed = new Set(['type','properties','required','additionalProperties','items','enum','const','title','description']);
  const simple = node => typeof node !== 'object' || node === null || Object.entries(node).every(([key,value]) =>
    allowed.has(key) && (key === 'properties' ? Object.values(value).every(simple) : key === 'items' ? simple(value) : true));
  const text = JSON.stringify(definition);
  return text.length <= 3000 && simple(definition) ? text : null;
}

export function claudeTransport(cli,dir,settings,connection,{providerSessionId} = {}) {
  if (settings.model && connection.registryModel && settings.model !== connection.registryModel)
    throw Error('当前 Claude Code 渠道使用本机 AI 清单登记的模型。');
  let sessionId = providerSessionId, process, closed = false;
  return {
    get sessionId() { return sessionId; },
    get closed() { return closed; },
    details:{model:settings.model ?? connection.registryModel,authMode:connection.authMode,endpointIdentity:connection.endpointIdentity,
      billingRoute:connection.authMode === 'local_cli' ? 'personal_cli' : connection.authMode},
    close() { closed = true; process?.stop(); },
    async run({prompt,shape,signal,effort,report}) {
      signal.throwIfAborted();
      const model = settings.model ?? connection.registryModel;
      const schema = nativeSchema(shape);
      const args = ['--print','--verbose','--output-format','stream-json','--include-partial-messages',
        '--tools','','--setting-sources','','--strict-mcp-config','--mcp-config','{"mcpServers":{}}',
        ...(sessionId ? ['--resume',sessionId] : []),...(model ? ['--model',model] : []),
        ...(effort ? ['--effort',effort] : []),...(schema ? ['--json-schema',schema] : [])];
      const env = {...cli.env,...(effort && {CLAUDE_CODE_EFFORT_LEVEL:effort})};
      let result, finalText = '', partial = '';
      const child = process = openAuthorProcess({...cli,env},args,dir);
      const abort = () => child.stop();
      child.subscribe(line => {
        let packet;
        try { packet = JSON.parse(line); } catch { return; }
        if (packet.type === 'system' && packet.subtype === 'init') {
          if (typeof packet.session_id === 'string') sessionId = packet.session_id;
          report({authorEvent:'accepted',sessionId,turnStarted:Date.now(),modelReported:packet.model,effortApplied:effort,
            effortConfirmed:packet.effort});
        }
        if (packet.type === 'stream_event' && packet.event?.type === 'content_block_delta' && packet.event.delta?.type === 'text_delta') {
          partial += packet.event.delta.text ?? '';
          report({authorEvent:'activity',text:partial});
        }
        if (packet.type === 'assistant' && Array.isArray(packet.message?.content)) {
          finalText = packet.message.content.filter(block => block.type === 'text').map(block => block.text).join('');
          report({authorEvent:'activity',text:finalText,modelReported:packet.message.model});
        }
        if (packet.type === 'result') result = packet;
      });
      signal.addEventListener('abort',abort,{once:true});
      try {
        if (signal.aborted) abort();
        else child.input(prompt);
        const ending = await child.ended;
        if (signal.aborted) {
          report({authorEvent:'cancel_ack',cancelReceipt:{state:'confirmed_stopped',providerSessionResumable:Boolean(sessionId)}});
          signal.throwIfAborted();
        }
        if (ending.code !== 0 || result?.subtype !== 'success' || result?.is_error) {
          // An invalid stored session must not poison later game-owned checkpoint recovery.
          if (sessionId && /resume|session.*(?:missing|not found)|no conversation/i.test(ending.detail+' '+(result?.result ?? ''))) sessionId = undefined;
          throw authAwareError('Claude Code 未交回完整候选。'+safeAuthorError(result?.errors?.[0] ?? result?.result ?? ending.detail));
        }
        if (typeof result.session_id === 'string') sessionId = result.session_id;
        report({sessionId});
        const text = result.structured_output !== undefined ? JSON.stringify(result.structured_output) :
          typeof result.result === 'string' ? result.result : finalText;
        return {text,usage:tokenUsage(result.usage,{input_tokens:'input_tokens',output_tokens:'output_tokens',cached_input_tokens:'cache_read_input_tokens'})};
      } finally {
        signal.removeEventListener('abort',abort);
        if (process === child) process = undefined;
      }
    }
  };
}
