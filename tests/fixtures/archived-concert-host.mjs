// Replace only author transport. Normal server publication and browser gameplay still run.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {register} from 'node:module';
import path from 'node:path';
import {transport} from './historic-replan-transport.mjs';

async function draft(n,hash) {
  const text=await readFile(new URL('./concert-replay/draft-'+n+'.json',import.meta.url),'utf8');
  assert.equal(createHash('sha256').update(text).digest('hex'),hash);
  return JSON.parse(text);
}
const first=await draft(1,'dc0d35a2db629af9d0f8c386e70cac173099def6858126c9ad4f554581b74358');
const revision=await draft(2,'4abf697b86b946de6ca67891ec069d9a5a4a15de0ff247f32f6a4fb3519e463f');
const approved=revision.proposal.content.episode.playContract.chapterEnds.find(e=>e.nodeId==='after-song' && e.choiceIndex===0);
assert.equal(approved.state,'completed');
let rebound;
transport.onDraft=async({phase,dir,patch})=>{
  if(phase==='author') {
    assert.ok(!rebound,'回放只运行一张首站');
    const {request}=JSON.parse(await readFile(path.join(dir,'request.json'),'utf8'));
    assert.equal(request.journey.goal,'找个有乐队演出的地方，坐下来听一场演出。');
    const old=first.proposal.causes[0],current=request.journey.intentEventId;
    rebound=JSON.parse(JSON.stringify(first).replaceAll(JSON.stringify(old),JSON.stringify(current)));
    await writeFile(path.join(process.env.RIVERSIDE_TEST_ART,'回放事实.json'),JSON.stringify({
      provider:'两份本轮归档稿，模型调用 0；语义审读为本地空回执',originalEvent:old,currentEvent:current,
      correctedBinding:{nodeId:approved.nodeId,choiceIndex:approved.choiceIndex},
      method:'沿用首稿。只绑定新存档等价的确认事件，只从返工稿取一处原稿中实际存在的结尾。'
    },null,2));
    return JSON.stringify(rebound);
  }
  assert.equal(phase,'field_patch');
  const field='/proposal/content/episode/playContract/chapterEnds/0';
  assert.deepEqual(patch.allowedPatchPaths,[field]);
  return JSON.stringify({baseDraftHash:patch.baseDraftHash,operations:[{op:'replace',path:field,
    oldValue:rebound.proposal.content.episode.playContract.chapterEnds[0],
    value:[{nodeId:approved.nodeId,choiceIndex:approved.choiceIndex}]}]});
};
register('./recovery-loader.mjs',import.meta.url,{data:{transport:'./historic-replan-transport.mjs'}});
await import('../../src/server/start.mjs');
