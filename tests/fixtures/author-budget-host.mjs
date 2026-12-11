import {authorUsage} from '../../src/server/author-usage.mjs';

process.once('message',async target=>{
  const usage=authorUsage(target);
  const record=await usage.start({jobId:'previous-production'});
  await usage.finish(record,{input_tokens:1,output_tokens:1},'published');
});
await import('../../src/server/start.mjs');
