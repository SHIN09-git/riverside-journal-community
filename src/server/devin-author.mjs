import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { identityHash } from './author-settings.mjs';
import { authAwareError } from './author-writer.mjs';

export async function devinConnection(env = process.env) {
  const organization = env.RIVERSIDE_DEVIN_ORG_ID;
  const maxAcu = Number(env.RIVERSIDE_DEVIN_MAX_ACU ?? '');
  if (!organization || !/^[\w-]+$/.test(organization)) throw Error('请设置 Devin 组织 ID（RIVERSIDE_DEVIN_ORG_ID）。');
  if (!Number.isSafeInteger(maxAcu) || maxAcu <= 0) throw Error('请设置 Devin 单会话 ACU 上限（RIVERSIDE_DEVIN_MAX_ACU）。');
  let key = env.DEVIN_API_KEY;
  const api = new URL('https://api.devin.ai');
  const serviceId = env.RIVERSIDE_DEVIN_SERVICE_ID;
  if (serviceId) {
    const file = env.RIVERSIDE_AI_REGISTRY || path.join(homedir(),'.config','ai','api-registry.json');
    const entry = JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,'')).apis?.[serviceId];
    if (!entry?.baseUrl || !entry.keyEnv || new URL(entry.baseUrl).origin !== api.origin)
      throw Error('本机 AI 清单需要提供 Devin 的官方地址与密钥变量名。');
    key = env[entry.keyEnv] || env[entry.backupKeyEnv];
    if (!key) throw authAwareError('API key is missing。请设置 '+[entry.keyEnv,entry.backupKeyEnv].filter(Boolean).join(' 或 ')+'。');
  }
  if (!key) throw authAwareError('API key is missing。请设置 DEVIN_API_KEY。');
  const endpoint = new URL('/v3/organizations/'+encodeURIComponent(organization)+'/sessions',api);
  const attachmentOrigins = (env.RIVERSIDE_DEVIN_ATTACHMENT_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean)
    .map(value => {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.href !== url.origin+'/') throw Error('Devin 附件来源要填写 HTTPS 站点地址。');
      return url.origin;
    });
  return {key,endpoint,maxAcu,attachmentOrigins,endpointIdentity:'devin-v3-'+identityHash(organization)};
}

const done = new Set(['finished','completed']);
const ended = new Set(['exit','error','failed','expired','cancelled','terminated','stopped','suspended']);
const active = new Set(['new','claimed','running','resuming','blocked','waiting_for_input']);
const statusOf = value => value?.status_enum ?? value?.status;
const artifactName = 'riverside-candidate.json';
const devinReply = message => ['devin','devin_message','assistant'].includes(message.source ?? message.type ?? message.role);

async function readArtifact(response) {
  const maximum = 1024*1024;
  if (Number(response.headers.get('content-length')) > maximum || !response.body) {
    await response.body?.cancel();
    throw Error('Devin 附件为空或太大。');
  }
  const reader = response.body.getReader(),decoder = new TextDecoder();
  let text = '',received = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) return text+decoder.decode();
      received += next.value.length;
      if (received > maximum) throw Error('Devin 附件超出候选文件的大小上限。');
      text += decoder.decode(next.value,{stream:true});
    }
  } finally { await reader.cancel().catch(() => {}); }
}

export function devinTransport(connection,{send = fetch,pollMs = 2500} = {}) {
  let sessionId;
  const sessionPath = id => '/'+encodeURIComponent(id);
  async function call(suffix,method,body,signal,{allowMissing = false} = {}) {
    const response = await send(connection.endpoint.href+suffix,{method,redirect:'error',signal,
      headers:{Authorization:'Bearer '+connection.key,Accept:'application/json',...(body && {'Content-Type':'application/json'})},
      ...(body && {body:JSON.stringify(body)})});
    if (allowMissing && [404,410].includes(response.status)) { await response.body?.cancel(); return null; }
    if (!response.ok) {
      await response.body?.cancel();
      const error = Error('Devin API 返回 HTTP '+response.status+'。');
      error.httpStatus = response.status;
      if ([401,403].includes(response.status)) error.authorEvent = 'waiting_auth';
      throw error;
    }
    if (method === 'DELETE') { await response.body?.cancel(); return true; }
    return response.json();
  }
  async function completedArtifact(messages,signal) {
    const file = messages.flatMap(message => Array.isArray(message.attachments) ? message.attachments : [])
      .findLast(attachment => (attachment.name ?? attachment.filename) === artifactName);
    if (file) {
      const url = new URL(file.download_url ?? file.url,connection.endpoint.origin);
      if (url.protocol !== 'https:' || url.username || url.password || url.href.length > 8192 ||
          url.origin !== connection.endpoint.origin && !connection.attachmentOrigins?.includes(url.origin))
        throw Error('Devin 回报的附件地址无效。');
      const response = await send(url,{redirect:'error',signal,headers:{
        ...(url.origin === connection.endpoint.origin && !url.search && {Authorization:'Bearer '+connection.key})}});
      if (!response.ok) { await response.body?.cancel(); throw Error('Devin 的候选附件未能取回。'); }
      return readArtifact(response);
    }
    const message = messages.findLast(item => devinReply(item) && typeof (item.message ?? item.text) === 'string');
    const final = message?.message ?? message?.text;
    return typeof final === 'string' ? final : '';
  }

  async function inspect(id,signal) {
    const current = await call(sessionPath(id),'GET',undefined,signal,{allowMissing:true});
    if (current?.session_id!==id) return {state:'unknown'};
    const status = statusOf(current), providerStatus = current.status_detail ?? status;
    const common = {providerStatus,providerSessionResumable:false};
    if (done.has(status) || providerStatus==='finished' || status==='exit') {
      let text;
      if (current.structured_output && Object.keys(current.structured_output).length) text = JSON.stringify(current.structured_output);
      else if (Array.isArray(current.messages)) text = await completedArtifact(current.messages,signal);
      else {
        const messages = await call(sessionPath(id)+'/messages?first=200','GET',undefined,signal);
        if (!messages.has_next_page) text = await completedArtifact(messages.items ?? [],signal);
      }
      if (text || done.has(status) || providerStatus==='finished') return {...common,state:'completed',text};
    }
    if (ended.has(status)) return {...common,state:'stopped'};
    if (active.has(status)) return {...common,state:'running',waitingApproval:
      ['waiting_for_approval','waiting_for_user','blocked','waiting_for_input'].includes(providerStatus)};
    return {...common,state:'unknown'};
  }

  async function reconcileRun(run,{signal,stop=false}) {
    const id = run.providerSessionId;
    // The game submits one request per session. Old reused sessions have no turn ID.
    if (!id || run.providerTurnId!==id) return {state:'unknown'};
    const before = await inspect(id,signal);
    if (!stop || before.state!=='running') return before;
    const terminated = await call(sessionPath(id),'DELETE',undefined,signal,{allowMissing:true});
    const after = await inspect(id,signal);
    return terminated && after.state==='unknown' ? {state:'stopped',providerStatus:'terminated',providerSessionResumable:false} : after;
  }
  return {
    get sessionId() { return sessionId; },
    details:{authMode:'organization_api',endpointIdentity:connection.endpointIdentity},
    reconcileRun,
    async run({prompt,signal,report}) {
      const delivered = prompt+'\n请把最终 JSON 放在名称为 '+artifactName+' 的会话附件中。也可将同一份 JSON 作为最后一条回复。';
      signal.throwIfAborted();
      let id;
      const prior = sessionId;
      try {
        await report({authorEvent:'submitting',submissionState:'possibly_submitted'});
        if (signal.aborted) {
          await report({submissionState:'not_submitted'});
          signal.throwIfAborted();
        }
        const launched = await call('','POST',{prompt:delivered,title:'无名旅人拒绝终章地图制作',max_acu_limit:connection.maxAcu,
          resumable:false},AbortSignal.timeout(10000));
        id = sessionId = launched?.session_id;
        if (typeof id !== 'string' || !id) throw Error('Devin 未回报会话编号。');
        await report({authorEvent:'accepted',submissionState:'confirmed',providerRunStatus:'running',sessionId:id,providerTurnId:id,
          turnStarted:Date.now(),...(prior && {providerResume:'new_session'})});
        for (;;) {
          const result = await inspect(id,signal);
          if (result.waitingApproval) report({authorEvent:'waiting_approval'});
          if (result.state==='completed' && result.text) return {text:result.text};
          if (result.state==='stopped') {
            await report({providerRunStatus:'stopped'});
            throw Error('Devin 会话结束，尚无已完成的候选。');
          }
          if (result.state==='unknown') throw Error('Devin 尚未回报该轮的确切状态。');
          if (result.state==='completed') throw Error('Devin 已完成此轮，暂未取回本轮草稿。');
          await delay(pollMs,undefined,{signal});
        }
      } catch(error) {
        if (!id && [400,401,403,404,422,429].includes(error.httpStatus)) await report({submissionState:'not_submitted'});
        if (signal.aborted && id) {
          try {
            const result = await reconcileRun({providerSessionId:id,providerTurnId:id},{signal:AbortSignal.timeout(1800),stop:true});
            if (result.state==='stopped') await report({authorEvent:'cancel_ack',providerRunStatus:'stopped',
              cancelReceipt:{state:'confirmed_stopped',providerSessionResumable:false}});
          } catch { /* An unavailable REST response gives no confirmation of permanent termination. */ }
        }
        signal.throwIfAborted();
        throw error;
      }
    }
  };
}
