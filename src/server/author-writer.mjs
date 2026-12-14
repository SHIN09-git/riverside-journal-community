import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { authorPrompt,parseAuthorOutput,saveAuthorPrompt,trackAuthorPartial } from './author-artifact.mjs';
import { authorPhase, authorTurnIdentity, capabilitiesFor } from './author-settings.mjs';

export function authorTransportWriter(config, transport, meter) {
  const id = 'author-'+randomUUID(), controller = new AbortController();
  let sequence = 0, active = false, interruption;
  return {
    get id() { return transport.sessionId ?? id; },
    get closed() { return controller.signal.aborted || Boolean(transport.closed); },
    get interruption() { return interruption; },
    close() { controller.abort(); transport.close?.(); },
    async warm(signal) { signal.throwIfAborted(); },
    async draft(dir,shape,prompt,signal,progress,options = {}) {
      const deadline = AbortSignal.any([signal,controller.signal]);
      deadline.throwIfAborted();
      if (active) throw Error('作者正在写上一段内容。');
      active = true;
      interruption = undefined;
      let result, record, identity, stage = 'failed', partial = '';
      const capture = trackAuthorPartial(options);
      const phase = authorPhase(options);
      const turn = ++sequence;
      const report = event => {
        const {text,sessionId,effortApplied,effortConfirmed,modelReported,providerId,cancelReceipt,...info} = event;
        if (typeof text === 'string') {
          partial = text.slice(0,1024*1024);
          if (partial.trimStart().startsWith('{')) capture.record(partial);
        }
        if (cancelReceipt) interruption = cancelReceipt;
        const updated = identity && {...identity,
          ...(typeof effortApplied === 'string' && {effortApplied}),
          ...(typeof effortConfirmed === 'string' && {effortConfirmed}),
          ...(typeof modelReported === 'string' && {modelReported}),
          ...(typeof providerId === 'string' && {providerId})};
        const changed = updated && Object.keys(updated).some(key => updated[key] !== identity[key]);
        if (changed) identity = updated;
        return progress({...info,...(cancelReceipt && {cancelReceipt}),...(changed && {runIdentity:identity}),
          ...(sessionId && {sessionId}),...(identity?.modelReported && {model:identity.modelReported})});
      };
      try {
        await mkdir(dir,{recursive:true});
        await saveAuthorPrompt(dir,prompt,options);
        const known = capabilitiesFor(config.route);
        let selected;
        try {
          selected = authorTurnIdentity(config,phase,{runtimeVersion:known?.runtimeVersion,models:known?.models,...transport.details});
        } catch(error) { if (error.runIdentity) progress({runIdentity:error.runIdentity}); throw error; }
        identity = selected.identity;
        progress({authorEvent:'connected',runIdentity:identity,sessionId:transport.sessionId ?? id,sessionTurn:turn});
        const input = authorPrompt(shape,prompt,'json-schema');
        record = await meter.start({sessionId:transport.sessionId ?? id,jobId:path.basename(dir),turn,model:config.model,purpose:phase,runIdentity:identity,
          promptBytes:Buffer.byteLength(input)});
        deadline.throwIfAborted();
        progress({authorEvent:'waiting_provider',turnSubmitted:Date.now()});
        result = await transport.run({dir,signal:deadline,prompt:input,shape,phase,
          effort:selected.effort,defaultEffort:selected.defaultEffort,options,report});
        await capture.drain();
        deadline.throwIfAborted();
        await progress({authorEvent:'provider_completed',draftWritten:Date.now(),runIdentity:identity});
        const draft = await parseAuthorOutput(dir,shape,result.text,options);
        deadline.throwIfAborted();
        stage = 'completed';
        return draft;
      } catch(error) {
        if (error.authorEvent) progress({authorEvent:error.authorEvent});
        if (!result || deadline.aborted) capture.record(result?.text ?? partial,true);
        await capture.drain();
        if (deadline.aborted && !interruption) {
          interruption = {state:'unknown',providerSessionResumable:null};
          progress({cancelReceipt:interruption});
        }
        throw error;
      } finally {
        active = false;
        if (record) await meter.finish({...record,sessionId:transport.sessionId ?? record.sessionId,model:identity.modelReported ?? record.model,
          runIdentity:identity,usage:result?.usage ?? {}},result?.usage ?? {},deadline.aborted ? 'interrupted' : stage);
        if (record) progress({usage:result?.usage ?? {},turnCompleted:Date.now(),runIdentity:identity});
      }
    }
  };
}

export function authAwareError(message) {
  const error = Error(message);
  if (/unauthenticated|unauthori[sz]ed|login required|not logged in|authentication required|api key (?:is )?(?:missing|invalid)|需要登录|未登录/i.test(message))
    error.authorEvent = 'waiting_auth';
  return error;
}

export function tokenUsage(source, fields) {
  const found = {};
  for (const [key,field] of Object.entries(fields)) {
    const value = source?.[field];
    if (Number.isSafeInteger(value) && value >= 0) found[key] = value;
  }
  return found;
}
