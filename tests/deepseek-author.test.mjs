import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {z} from 'zod';
import {deepSeekWriter} from '../src/server/deepseek-author.mjs';
import {AuthorUsage} from '../src/server/author-usage.mjs';
import {episodeShapeFor} from '../src/contracts/episode.ts';
import {newAdventure,WorldStore} from '../src/world/store.ts';
import {authorWorld} from '../src/world/episodes.ts';
import {white} from '../src/contracts/whitebriar.ts';
import {episodePrompt,writeEpisode} from '../src/server/episode-author.mjs';
import {Authors} from '../src/server/authors.mjs';
import {collectPlayerText} from '../src/server/player-text.mjs';
import {describe} from '../src/contracts/content.ts';
import {assertTextRevision,languageRepairPaths,readStoryCandidate} from '../src/server/story-review.mjs';

const shape=z.strictObject({proposal:z.strictObject({kind:z.literal('episode'),name:z.string().min(1)})});
const draft={proposal:{kind:'episode',name:'灯下的驿票'}};
const packet=(content,usage)=>Response.json({choices:[{message:{content}}],usage});

test('白棘村的实际作者上下文可经替身传输、结构检查和地区装配',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-provider-episode-'));
  const store=new WorldStore(newAdventure('riverside-m3-adapter')),world=authorWorld(store.state,store.catalog);
  const target={worldId:store.state.worldId,branchId:store.state.branchId};
  const eventId=target.branchId+':1';
  const request={target,activity:{world,clues:[{eventId,kind:'quest',text:'在旅店问面包的来处'}],causalEvents:[],evidence:[]}};
  const witness={at:white.mara,text:'我在炉边压了这枚白棘叶印。'};
  const visitor={id:'baker-visitor',near:white.mara,name:'烤面包的阿筝',role:'worker',text:'我是来给玛菈送面粉的。',persona:null};
  const episode={name:'炉边的叶印',english:'Baker’s Mark',arrival:'炉边放着一枚小小的叶印。',basisIndex:0,
    possibility:'在旅店辨认篮子上烙着的叶印。',editorial:{sourceEventIds:[eventId],question:'篮边的印是什么？',
      decision:'翻看木印，找出有辨识度的叶脉。',consequence:'玛菈可以在炉边重述印记的来处。',distinction:'从木印核对篮子的来处。'},
    episode:{site:null,route:null,changes:[],playContract:null,anchor:white.mara,
      moments:[{id:'show-mark',on:'choice',at:white.mara,tile:null,text:'玛菈把一枚木印翻过来。'+'面粉沾在木印边上，只有凹进去的一小截还看得清。'.repeat(6),
        reading:{title:'篮边叶印',paragraphs:['木印边缘沾着新磨的面粉。','印面只有一根没有分叉的叶脉。']},
        choices:[{label:'看一看印面',outcome:'叶脉里还沾着面粉。',next:null,pay:null,gain:null,open:false,land:null,visitor,witness}]}]}};
  const shape=episodeShapeFor(world,true);
  const schema=z.toJSONSchema(shape,{reused:'ref'});
  function checkRequired(node) {
    if(!node || typeof node!=='object') return;
    if(node.type==='object' && node.properties) assert.deepEqual(new Set(node.required),new Set(Object.keys(node.properties)));
    for(const child of Object.values(node)) checkRequired(child);
  }
  checkRequired(schema);
  const invalidReading=structuredClone(episode);
  invalidReading.episode.moments[0].reading.paragraphs=Array(6).fill('木印上有一根叶脉。');
  assert.equal(shape.safeParse(invalidReading).success,false);
  const incomplete=structuredClone(episode);
  delete incomplete.episode.moments[0].choices[0].visitor;
  assert.equal(shape.safeParse(incomplete).success,false);
  const writer=deepSeekWriter({model:'fixture',keys:['local'],endpoint:'https://fixture.invalid'},new AuthorUsage(target,dir),async (_url,{body})=>{
    const context=JSON.parse(body).messages.at(-1).content;
    assert.ok(context.startsWith(episodePrompt(request)+'\n\n'));
    assert.deepEqual(JSON.parse(context.slice(context.lastIndexOf('\n{')+1)),schema);
    const visible=JSON.parse(context.split('\n\n').find(part=>part.startsWith('{')));
    assert.deepEqual(visible.world,JSON.parse(JSON.stringify(world)));
    assert.deepEqual(visible.clues,request.activity.clues);
    return packet(JSON.stringify(episode));
  });
  const liveAuthors=new Authors(async()=>writer);
  const draft=await liveAuthors.draft(target,dir,shape,episodePrompt(request),new AbortController().signal,()=>{});
  liveAuthors.closeAll();
  assert.ok(draft.episode.moments[0].text.length>100);
  await writeEpisode(dir,draft,request,'river/event-1f2e55');
  const manifest=JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8'));
  assert.equal(manifest.formatVersion,2);
  assert.ok(manifest.presentationDependencies.assets.length);
  const ledger=new AuthorUsage(target,dir),issues=[{kind:'meaning',nodeId:'show-mark',quote:'叶脉里还沾着面粉。',fix:'重复了原来可见的面粉。请写明叶脉和篮子上的印记是否吻合。'}];
  const reader=deepSeekWriter({model:'fixture',keys:['local'],endpoint:'https://fixture.invalid'},ledger,async (_url,{body})=>{
    const prompt=JSON.parse(body).messages.at(-1).content;
    const evidence=JSON.parse(prompt.split('\n\n')[1]);
    assert.deepEqual(evidence.candidate,draft);
    assert.match(prompt,/episode\.moments\[0\]\.text/);
    assert.ok(prompt.includes('episode.moments[0].choices[0].witness.text'));
    assert.ok(prompt.includes('episode.moments[0].choices[0].visitor.name'));
    assert.ok(prompt.includes('episode.moments[0].choices[0].visitor.text'));
    assert.match(prompt,/recentPlayerActions.*上一章的粮仓/);
    return packet(JSON.stringify({issues}));
  });
  request.storylinePlay=[];
  request.recentPlay=['上一章的粮仓','关外货铺'].map(name=>({name,lastAction:{state:'resolved'},
    novelty:{experience:{actions:['choice','enter'],results:['testimony']}}}));
  const recentSceneNames='「上一章的粮仓」「关外货铺」';
  assert.ok(!episodePrompt(request).includes(recentSceneNames),'旧档无操作证据时不能推定只在阅读');
  for(const entry of request.recentPlay)entry.participation={manual:0,assisted:0,skipped:0,reply:2,unknown:0,handsOn:0};
  assert.ok(episodePrompt(request).includes(recentSceneNames));
  for(const mode of [{manual:1,handsOn:1},{assisted:1,handsOn:1},{skipped:1},{unknown:1},{reply:0}]){
    const mixed=structuredClone(request);
    Object.assign(mixed.recentPlay[0].participation,mode);
    assert.ok(!episodePrompt(mixed).includes(recentSceneNames),JSON.stringify(mode));
  }
  const differentActivity=structuredClone(request);
  differentActivity.recentPlay[1].novelty.experience.actions=['work'];
  assert.ok(!episodePrompt(differentActivity).includes(recentSceneNames));
  const authors=new Authors(async()=>reader);
  assert.deepEqual(await readStoryCandidate(authors,dir,request,draft,new AbortController().signal,()=>{},1),issues);
  assert.equal([...ledger.records.values()].filter(r=>r.purpose==='review').length,1);
  assert.deepEqual(JSON.parse(await readFile(path.join(dir,'draft.json'),'utf8')),episode);
  issues[0].quote='不在原稿里的句子';
  await assert.rejects(readStoryCandidate(authors,dir,request,draft,new AbortController().signal,()=>{},2),/无法在节点/);
  issues[0]={kind:'language',path:'arrival',quote:'炉边放着一枚小小的叶印。',fix:'说明这是能在旅店里看到的木印。'};
  assert.deepEqual(await readStoryCandidate(authors,dir,request,draft,new AbortController().signal,()=>{},3),issues);
  const paths=languageRepairPaths(collectPlayerText(draft),issues);
  const revised={...draft,arrival:'你走进旅店，看见烤炉边放着一枚小木印。'};
  assert.deepEqual(paths,['arrival']);
  assert.doesNotThrow(()=>assertTextRevision(draft,revised,paths));
  const hashes=async()=>{
    const files=new Map(await Promise.all(manifest.files.map(async name=>[name,await readFile(path.join(dir,name))])));
    return (await describe(manifest,files,store.state.buildId)).contentHash;
  };
  const before=await hashes();
  await writeEpisode(dir,revised,request,'river/event-1f2e55');
  assert.notEqual(await hashes(),before);

  const baseline=structuredClone(draft), node=baseline.episode.moments[0];
  node.choices.push({...node.choices[0],label:'把木印还给玛菈',next:'next'});
  baseline.episode.changes.push({kind:'evidence',text:'木印放在炉边。'});
  baseline.sourceText='export function evaluate(i){return i}';
  const choices=e=>e.episode.moments[0].choices;
  for(const mutate of [
    e=>{choices(e)[0].gain={item:'gold',amount:3};},
    e=>{choices(e)[0].pay={item:'gold',amount:2};},
    e=>{choices(e)[0].next='different';},
    e=>{choices(e).reverse();},
    e=>{choices(e)[0].witness.at='other-person';},
    e=>{e.episode.changes[0].text='根本没有木印。';},
    e=>{e.sourceText='export function evaluate(){return null}';}
  ]) {
    const different={...structuredClone(baseline),arrival:revised.arrival};
    mutate(different);
    assert.throws(()=>assertTextRevision(baseline,different,paths),/只能改列出的文案/);
  }
  assert.equal(languageRepairPaths(collectPlayerText(baseline),[
    {kind:'language',path:'episode.changes[0].text',quote:'木印',fix:'缩短证据'}
  ]),undefined,'拟写的现场证据应走完整修稿及重新审读');
  assert.equal(languageRepairPaths(collectPlayerText(baseline),[...issues,
    {kind:'language',path:'episode.changes[0].text',quote:'木印',fix:'先写拿到木印时能看到的刻痕'}
  ]),undefined,'一份稿件同时涉及对白和证据时，整个候选重新验证');

  issues[0].path='name';
  await assert.rejects(readStoryCandidate(authors,dir,request,draft,new AbortController().signal,()=>{},4),/无法在字段 name/);
  authors.closeAll();
});

test('第二作者用同一份 schema 修稿、记录实际回报并保留未知用量',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-provider-'));
  const meter=new AuthorUsage({worldId:'review',branchId:'route'},dir),requests=[],progress=[];
  const responses=[new Response(null,{status:401}),packet('{"proposal":{}}',undefined),packet(JSON.stringify(draft),{prompt_tokens:23,completion_tokens:11})];
  const writer=deepSeekWriter({model:'fixture',keys:['first','second'],endpoint:'https://fixture.invalid'},meter,
    async (_url,init)=>{requests.push({...JSON.parse(init.body),auth:init.headers.Authorization});return responses.shift();});
  const signal=new AbortController().signal;
  await writer.warm(signal);
  assert.equal(meter.snapshot().calls,0);
  await assert.rejects(writer.draft(dir,shape,'核对印章',signal,p=>progress.push(p)),{candidate:true});
  assert.deepEqual(await writer.draft(dir,shape,'按缺失节点修稿',signal,p=>progress.push(p),{repair:true}),draft);
  assert.deepEqual(JSON.parse(await readFile(path.join(dir,'repair.json'),'utf8')),draft);
  assert.deepEqual(requests.map(x=>x.auth),['Bearer first','Bearer second','Bearer first']);
  assert.match(requests[2].messages[1].content,/按缺失节点修稿[\s\S]+JSON Schema[\s\S]+proposal/);
  assert.equal(requests[2].response_format.type,'json_object');
  assert.deepEqual(meter.snapshot(),{calls:3,input_tokens:23,output_tokens:11,unreported:2,exhausted:false});
  assert.deepEqual(progress.filter(p=>p.sessionId).map(p=>p.sessionTurn),[1,2,3]);
});

test('取消第二作者时中止同一条传输并登记中断',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'riverside-provider-stop-'));
  const meter=new AuthorUsage({worldId:'review',branchId:'stop'},dir),started=Promise.withResolvers(),controller=new AbortController();
  const writer=deepSeekWriter({model:'fixture',keys:['first'],endpoint:'https://fixture.invalid'},meter,async (_url,{signal})=>{
    started.resolve();
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
  });
  const run=writer.draft(dir,shape,'继续探索',controller.signal,()=>{});
  await started.promise;controller.abort();
  await assert.rejects(run,{name:'AbortError'});
  assert.equal([...meter.records.values()][0].stage,'interrupted');
});
