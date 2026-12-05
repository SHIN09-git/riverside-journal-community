export const transport = {calls:[],onDraft:null,onReview:null};

export class Authors {
  prepare() {}
  release() {}
  status() {}
  closeAll() {}
  finishInterrupt() { return {state:'confirmed_stopped',providerSessionResumable:false}; }

  async draft(target,dir,shape,prompt,signal,progress,options) {
    const block = prompt.split('\n').at(-1);
    const grant = block.startsWith('{"mode":"design_replan"') ? JSON.parse(block) : null;
    const patch = options.artifactKind==='patch' && block.startsWith('{"schemaVersion":') ? JSON.parse(block) : null;
    const phase = options.reviewAttempt ? 'review' : grant ? 'design_replan' : patch ? 'field_patch' : 'author';
    const call = {phase,attemptId:options.reviewAttempt ?? options.attemptId,
      ...(grant && {grant:Object.fromEntries(Object.entries(grant).filter(([key])=>key!=='draft'))})};
    transport.calls.push(call);
    progress({authorEvent:'accepted',sessionId:'local-archive-replay',sessionTurn:transport.calls.length});
    if (phase==='review') return shape.parse(await transport.onReview?.({target,dir,signal,options}) ?? {issues:[]});
    const capture = text=>options.capture({kind:patch?'patch':'draft',text,complete:true});
    const text = await transport.onDraft({phase,signal,capture,patch,dir});
    await capture(text);
    const parsed = shape.safeParse(JSON.parse(text));
    if (!parsed.success) throw Object.assign(parsed.error,{candidate:true});
    return parsed.data;
  }
}
