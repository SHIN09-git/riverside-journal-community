import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

// Only the launcher in this installation can claim work. Browser tabs can read game
// progress, but do not receive the credential, prompt, or the right to submit a draft.
const key = randomUUID();
export const hostKeyFile = 'host-author.key';
export const hostBodyLimit = 2 * 1024 * 1024;
export const authorizeHost = token => token === key;
export function prepareHostAccess(dir) {
  return writeFile(path.join(dir,hostKeyFile),key,{mode:0o600});
}

const identifier = z.string().min(1).max(160);
const next = z.strictObject({action:z.literal('next'),worker:identifier,host:identifier,protocol:z.literal(2).optional(),
  model:identifier.optional(),effort:identifier.optional()});
const reply = z.strictObject({action:z.literal('reply'),worker:identifier,id:z.uuid(),text:z.string().min(1).max(1024*1024)});
const jobs = new Map();
// A worker can learn why its previous delivery vanished on its next poll.
const revoked = new Map();
export const localHostStop = () => ({state:'local_delivery_revoked',providerStopped:null,providerSessionResumable:false});

export function hostAuthorMessage(body) {
  if (body.action === 'reply') {
    const {id,worker,text} = reply.parse(body);
    const job = jobs.get(id);
    if (revoked.get(id)?.worker === worker) throw Error(revoked.get(id).message);
    if (!job || job.worker !== worker) throw Error('这份工作已结束或由其他会话领取。');
    JSON.parse(text);
    jobs.delete(id);
    job.report({hostActivity:'delivered'});
    job.done.resolve({text});
    return {accepted:true};
  }
  const request = next.parse(body);
  for (const [id,notice] of revoked) {
    if (!notice.sent && notice.worker === request.worker && notice.host === request.host) {
      notice.sent = true;
      return {id,cancelled:true,...(request.protocol===2 && {reason:notice.reason,resume:notice.resume,message:notice.message})};
    }
  }
  for (const [id,job] of jobs) {
    const {providerId,model,explicitEffort} = job.config;
    if (request.worker !== job.config.hostWorker || request.host !== providerId || (model && request.model !== model) ||
        (explicitEffort && request.effort !== explicitEffort) || (job.worker && job.worker !== request.worker)) continue;
    if (!job.worker) {
      job.worker = request.worker;
      job.report({authorEvent:'accepted',hostActivity:'claimed',modelReported:request.model,effortConfirmed:request.effort});
    }
    return {id,phase:job.phase,prompt:job.prompt};
  }
  return null;
}

export function hostAuthorTransport(config) {
  return {
    sessionId:'host-'+randomUUID(),
    details:{authMode:'launching_chat_self_report'},
    async run({prompt,phase,signal,report}) {
      signal.throwIfAborted();
      const id = randomUUID(), done = Promise.withResolvers();
      const stop = () => {
        // A cancelled request can no longer deliver content into the world.
        const worker = jobs.get(id)?.worker;
        jobs.delete(id);
        if (worker) {
          if (revoked.size >= 128) revoked.delete(revoked.keys().next().value);
          const {stopReason:reason='unknown',resume=null}=signal.reason ?? {};
          const message={
            timeout:'制作超时，路引仍在。请先确认续稿，旧请求不能交付。',
            sync_offline:'游戏同步中断，已挂起。回到游戏后继续。',
            pause:'制作已暂停；已撤回本次收件权，原路引和草稿保留。',
            redirect:'已改去新目的地，旧稿不再接入。',
            cancel:'玩家已撤回这份路引，旧稿不再接入。',
            fork:'已读入另一份存档，原分支的稿件不会转交新分支。'
          }[reason] ?? '旧请求收件权已撤回；原因待确认，不能认定玩家已取消。';
          revoked.set(id,{worker,host:config.providerId,sent:false,reason,resume,message});
        }
        report({cancelReceipt:localHostStop()});
        done.reject(signal.reason);
      };
      jobs.set(id,{config,phase,prompt,done,report});
      report({hostActivity:'awaiting_claim'});
      signal.addEventListener('abort',stop,{once:true});
      try { return await done.promise; }
      finally { signal.removeEventListener('abort',stop); jobs.delete(id); }
    }
  };
}
