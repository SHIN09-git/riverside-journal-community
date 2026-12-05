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
const next = z.strictObject({action:z.literal('next'),worker:identifier,host:identifier,
  model:identifier.optional(),effort:identifier.optional()});
const reply = z.strictObject({action:z.literal('reply'),worker:identifier,id:z.uuid(),text:z.string().min(1).max(1024*1024)});
const jobs = new Map();

export function hostAuthorMessage(body) {
  if (body.action === 'reply') {
    const {id,worker,text} = reply.parse(body);
    const job = jobs.get(id);
    if (!job || job.worker !== worker) throw Error('这份工作已结束或由其他会话领取。');
    JSON.parse(text);
    jobs.delete(id);
    job.done.resolve({text});
    return {accepted:true};
  }
  const request = next.parse(body);
  for (const [id,job] of jobs) {
    const {providerId,model,explicitEffort} = job.config;
    if (request.worker !== job.config.hostWorker || request.host !== providerId || (model && request.model !== model) ||
        (explicitEffort && request.effort !== explicitEffort) || (job.worker && job.worker !== request.worker)) continue;
    if (!job.worker) {
      job.worker = request.worker;
      job.report({authorEvent:'accepted',modelReported:request.model,effortConfirmed:request.effort});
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
        jobs.delete(id);
        report({cancelReceipt:{state:'confirmed_stopped',providerSessionResumable:false}});
        done.reject(signal.reason);
      };
      jobs.set(id,{config,phase,prompt,done,report});
      signal.addEventListener('abort',stop,{once:true});
      try { return await done.promise; }
      finally { signal.removeEventListener('abort',stop); jobs.delete(id); }
    }
  };
}
