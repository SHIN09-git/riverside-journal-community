const journeys=new URL('../../src/server/journeys.mjs',import.meta.url).pathname;
const journeyAgent=new URL('../../src/server/journey-agent.mjs',import.meta.url).pathname;
let writer, transport;

export function initialize(fixture='./recovery-writer.mjs') {
  if (typeof fixture==='string') writer=new URL(fixture,import.meta.url).href;
  else transport=new URL(fixture.transport,import.meta.url).href;
}

export async function resolve(specifier,context,next) {
  const parent=context.parentURL && new URL(context.parentURL).pathname;
  if(writer && specifier==='./journey-agent.mjs' && parent===journeys)
    return {url:writer,shortCircuit:true};
  if(transport && specifier==='./authors.mjs' && parent===journeyAgent)
    return {url:transport,shortCircuit:true};
  return next(specifier,context);
}
