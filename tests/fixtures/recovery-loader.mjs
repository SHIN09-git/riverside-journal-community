const journeys=new URL('../../src/server/journeys.mjs',import.meta.url).pathname;
const journeyAgent=new URL('../../src/server/journey-agent.mjs',import.meta.url).pathname;
let writer, transport, isolateRestarts;

export function initialize(fixture='./recovery-writer.mjs') {
  if (typeof fixture==='string') writer=new URL(fixture,import.meta.url).href;
  else if (fixture.writer) {
    writer=new URL(fixture.writer,import.meta.url).href;
    isolateRestarts=fixture.isolateRestarts;
  } else transport=new URL(fixture.transport,import.meta.url).href;
}

export async function resolve(specifier,context,next) {
  const parent=context.parentURL && new URL(context.parentURL).pathname;
  // A simulated process restart keeps the files, but cannot observe another process's live players.
  if(isolateRestarts && parent===journeys && specifier==='./observations.mjs') {
    const restart=new URL(context.parentURL).search;
    if(restart) return next(specifier+restart,context);
  }
  if(writer && specifier==='./journey-agent.mjs' && parent===journeys)
    return {url:writer,shortCircuit:true};
  if(transport && specifier==='./authors.mjs' && parent===journeyAgent)
    return {url:transport,shortCircuit:true};
  return next(specifier,context);
}
