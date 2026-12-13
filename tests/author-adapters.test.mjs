import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';

const runtime = await mkdtemp(path.join(tmpdir(),'riverside-adapters-'));
process.env.RIVERSIDE_RUNTIME_DIR = runtime;
after(() => rm(runtime,{recursive:true,force:true,maxRetries:8,retryDelay:100}));
const { authorTurnIdentity,rememberAuthorCapabilities,saveAuthorSettings,snapshotAuthorSettings } = await import('../src/server/author-settings.mjs');
const { authorTransportWriter } = await import('../src/server/author-writer.mjs');
const { authorPrompt,parseAuthorOutput,trackAuthorPartial } = await import('../src/server/author-artifact.mjs');
const { openSceneStream } = await import('../src/server/author-session.mjs');
const { claudeTransport } = await import('../src/server/claude-author.mjs');
const { openAcpAuthor,openPiAuthor } = await import('../src/server/rpc-authors.mjs');
const { t3ModelCapabilities,t3Transport } = await import('../src/server/t3-author.mjs');
const { devinTransport } = await import('../src/server/devin-author.mjs');
const { Authors } = await import('../src/server/authors.mjs');

test('大型作者合同的字段表保留可选项、引用、枚举和界限，回稿仍按原类型验收',async()=>{
  const fruit=z.enum(['苹果','梨']), known=z.strictObject({goods:fruit,note:z.string().min(2).optional()});
  const shape=z.strictObject({food:known,another:known,amount:z.number().int().min(1).max(3),
    references:z.array(z.string().regex(/^event:/)).min(1).max(3),desc:z.string().describe('边界说明'.repeat(2100))});
  const text=authorPrompt(shape,'写一份记录');
  assert.match(text,/根对象 = /);assert.match(text,/food:(T\d+), another:\1/);
  assert.match(text,/note\?:string/);assert.match(text,/"苹果"\|"梨"/);
  for(const rule of ['"minimum":1','"maximum":3','"pattern":"^event:"','"minItems":1','"maxItems":3']) assert.ok(text.includes(rule),rule);
  const raw={food:{goods:'梨'},another:{goods:'苹果',note:'留好'},amount:1,references:['event:1'],desc:'x'};
  assert.deepEqual(await parseAuthorOutput(runtime,shape,JSON.stringify(raw)),raw);
  await assert.rejects(parseAuthorOutput(runtime,shape,JSON.stringify({...raw,amount:4})));
});
const peer = fileURLToPath(new URL('./fixtures/author-adapter-peer.mjs',import.meta.url));
const shape = z.strictObject({ready:z.literal(true)}), candidate = {ready:true};
const cli = (mode,env) => ({exe:process.execPath,prefix:[peer],env:{...process.env,RIVERSIDE_PEER:mode,...env},tools:[]});
const selected = (route,overrides) => ({...snapshotAuthorSettings('balanced',route),...overrides});
const workspace = () => mkdtemp(path.join(runtime,'peer-'));
const signal = () => AbortSignal.timeout(5000);
const meter = {async start(record) { return record; },async finish() {}};
const json=async file=>JSON.parse(await readFile(file,'utf8'));
async function recordEvidence(name,record) {
  const dir=process.env.RIVERSIDE_PRODUCTION_EVIDENCE_DIR;
  if(!dir) return;
  await mkdir(dir,{recursive:true});
  await writeFile(path.join(dir,name),JSON.stringify(record,null,2)+'\n');
}

test('Codex 订阅和桌面桥接重放账户、模型档位、分阶段参数；拒绝 API 账号',async () => {
  for (const route of ['codex','codex-desktop']) {
    const dir = await workspace();
    const config = selected(route,{model:'fixture-model',profiles:[{route,providerId:'openai',model:'fixture-model',phase:'author',effort:'high'}]});
    const stream = await openSceneStream(dir,cli('codex'),signal(),{config,providerSessionId:'fixture-codex'});
    const progress = [], captures = [];
    try {
      assert.deepEqual(await stream.draft(dir,shape,'首段',signal(),e=>progress.push(e),{capture:e=>captures.push(e)}),candidate);
      assert.deepEqual(await stream.draft(dir,shape,'修稿',signal(),e=>progress.push(e),{repair:true,artifactKind:'patch'}),candidate);
      assert.deepEqual((await readFile(path.join(dir,'wire-effort.txt'),'utf8')).trim().split('\n'),['high','low']);
      const run = progress.find(e=>e.authorEvent==='accepted').runIdentity;
      assert.equal(run.authMode,'chatgpt');
      assert.equal(run.effortRequested,'high');
      assert.equal(run.effortApplied,'high');
      assert.equal(run.effortConfirmed,null);
      assert.equal(progress.find(e=>e.authorEvent==='connected').providerResume,'resumed');
      assert.deepEqual(captures,[{kind:'partial',text:'{"ready":',complete:false},{kind:'draft',text:'{"ready":true}',complete:true}]);
    } finally { stream.close(); }
    await assert.rejects(openSceneStream(dir,cli('codex',{PEER_ACCOUNT:'apiKey'}),signal(),{checkAccount:true,config}),/其他计费方式/);
  }
});

test('Codex 订阅目录暂缺时同会话有限重查，按精确档位开工或拒绝',async () => {
  const entry = (model,efforts) => ({id:model,model,defaultReasoningEffort:'low',
    supportedReasoningEfforts:efforts.map(reasoningEffort=>({reasoningEffort}))});
  const missing = [entry('other-model',['low','max'])];
  const unsupported = [entry('fixture-model',['low','high'])];
  const ready = [entry('fixture-model',['low','high','max'])];
  const cases = [
    {name:'首次即匹配',catalogs:[ready,missing,missing],reads:1},
    {name:'第二次目录补齐档位',catalogs:[unsupported,ready,missing],reads:2},
    {name:'第三次目录补齐模型',catalogs:[missing,missing,ready],reads:3},
    {name:'目录明确不支持档位',catalogs:[missing,unsupported,missing],reads:3,rejection:'unsupported_effort'},
    {name:'三次目录均缺模型',catalogs:[missing,missing,missing],reads:3,rejection:'effort_capability_unknown'}
  ];
  const verified=[];
  for (const {name,catalogs,reads,rejection} of cases) {
    const dir=await workspace(), config=selected('codex',{model:'fixture-model',explicitEffort:'max',profiles:[],allowDefaultFallback:false});
    const stream=await openSceneStream(dir,cli('codex',{PEER_CODEX_CATALOG:JSON.stringify(catalogs)}),signal(),{config});
    const progress=[];
    try {
      const draft=stream.draft(dir,shape,'首稿',signal(),event=>progress.push(event));
      const effortLog=path.join(dir,'wire-effort.txt');
      if (rejection) {
        await assert.rejects(draft,{code:rejection},name);
        await assert.rejects(readFile(effortLog,'utf8'),{code:'ENOENT'},name);
      } else {
        assert.deepEqual(await draft,candidate,name);
        assert.equal((await readFile(effortLog,'utf8')).trim(),'max',name);
      }
      const requests=(await readFile(path.join(dir,'wire-model-list.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
      assert.equal(requests.length,reads,name);
      assert.equal(new Set(requests.map(request=>request.processId)).size,1,name);
      assert.ok(requests.every(({params})=>params.includeHidden===true && params.limit===100),name);
      const identity=progress.find(event=>event.authorEvent==='accepted')?.runIdentity ?? progress.at(-1)?.runIdentity;
      assert.equal(identity.effortRequested,'max',name);
      assert.equal(identity.effortApplied,rejection?null:'max',name);
      assert.equal(identity.fallbackReason,null,name);
      verified.push({name,catalogs,requests,identity,rejection:rejection ?? null,providerTurns:rejection?0:1});
    } finally {stream.close();}
  }
  await recordEvidence('Codex-目录重查.json',{mode:'local_protocol_replay',realModelCalls:0,verified});
});

test('模型配置变化开启新的缓存条目，未知和回退档位分别记录',async () => {
  const config = selected('codex',{model:'fixture-model',explicitEffort:'max',allowDefaultFallback:true});
  const models=[{id:'fixture-model',providerId:'openai',supportedEfforts:['low','high'],defaultEffort:'low'}];
  const fallback = authorTurnIdentity(config,'author',{models}).identity;
  assert.equal(fallback.effortRequested,'max');
  assert.equal(fallback.effortApplied,null);
  assert.equal(fallback.fallbackReason,'unsupported_effort');
  assert.throws(()=>authorTurnIdentity({...config,allowDefaultFallback:false},'author',{}),{code:'effort_capability_unknown'});
  rememberAuthorCapabilities('codex',{models,runtimeVersion:'0.163.0'});
  const before = snapshotAuthorSettings(undefined,'codex');
  await assert.rejects(saveAuthorSettings({profiles:[{route:'codex',providerId:'openai',model:'fixture-model',phase:'repair',effort:'max'}]}),/未显示/);
  await saveAuthorSettings({preference:'careful',models:{codex:'fixture-model'}});
  const after = snapshotAuthorSettings(undefined,'codex');
  assert.notEqual(before.fingerprint,after.fingerprint);
  const openings = [];
  const authors = new Authors(async (_target,_signal,settings) => {
    openings.push(settings.fingerprint);
    return {async draft() {return candidate;},close() {}};
  });
  const target = {worldId:'one',branchId:'one'},dir=await workspace();
  try {
    for (const settings of [before,before,after]) await authors.draft(target,dir,shape,'内容',signal(),()=>{},{authorConfig:settings});
    assert.deepEqual(openings,[before.fingerprint,after.fingerprint]);
  } finally { authors.closeAll(); }
});

test('Claude CLI、桌面桥接和兼容实验各自重放 stream-json 和准确会话',async () => {
  for (const route of ['claude','claude-desktop','deepseek-via-claude']) {
    const dir = await workspace(), config = selected(route,{model:null,profiles:[]});
    const transport = claudeTransport(cli('claude'),dir,config,{authMode:'fixture',endpointIdentity:'fixture'},{providerSessionId:'resumed-claude'});
    const writer = authorTransportWriter(config,transport,meter), events = [];
    try {
      assert.deepEqual(await writer.draft(dir,shape,'第一段',signal(),event=>events.push(event)),candidate);
      assert.equal(writer.id,'resumed-claude');
      assert.equal(events.find(e=>e.authorEvent==='accepted').runIdentity.modelReported,'fixture-claude-model');
      assert.deepEqual(events.at(-1).usage,{input_tokens:7,output_tokens:3});
    } finally { writer.close(); }
  }
});

test('Antigravity 与 DSH 重放 ACP 模型、档位、会话及取消；思考内容不保存为稿',async () => {
  for (const route of ['antigravity','deepseek-harness']) {
    const dir = await workspace(),config=selected(route,{model:'fixture-model',explicitEffort:'high',profiles:[]});
    const fixture = cli('acp',{PEER_ACP_SCENARIO:route === 'antigravity' ? 'load' : ''});
    const transport = await openAcpAuthor(fixture,dir,config,signal(),{providerSessionId:'fixture-acp'});
    const writer = authorTransportWriter(config,transport,meter), events = [], artifacts = [];
    try {
      assert.deepEqual(await writer.draft(dir,shape,'第一段',signal(),event=>events.push(event)),candidate);
      assert.equal(events.find(event=>event.authorEvent==='accepted').runIdentity.effortConfirmed,'high');
      assert.equal(events.find(event=>event.authorEvent==='accepted').providerResume,'resumed');
      const abort = new AbortController();
      await assert.rejects(writer.draft(dir,shape,'WAIT',abort.signal,event=>{
        if (event.authorEvent==='activity') abort.abort();
      },{capture:artifact=>artifacts.push(artifact)}),{name:'AbortError'});
      assert.deepEqual(writer.interruption,{state:'confirmed_stopped',providerSessionResumable:true});
      assert.deepEqual(artifacts,[{kind:'partial',text:'{"ready":',complete:false}]);
    } finally { writer.close(); }
  }
});

test('Antigravity 启动检查读取所选模型，写作使用自己会话确认的档位',async () => {
  const {checkConfiguredAuthor,openConfiguredAuthor} = await import('../src/server/author-adapters.mjs');
  const dir = await workspace(), transcript = path.join(dir,'acp.jsonl');
  const env = {RIVERSIDE_ANTIGRAVITY_BIN:peer,RIVERSIDE_PEER:'acp',PEER_ACP_TRANSCRIPT:transcript};
  const before = Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
  const readTranscript = async () => (await readFile(transcript,'utf8')).trim().split('\n').map(JSON.parse);
  Object.assign(process.env,env);
  let writer, other;
  try {
    const config = selected('antigravity',{model:'fixture-alternate',explicitEffort:'xhigh',profiles:[]});
    const probe = await checkConfiguredAuthor(config);
    assert.equal(probe.state,'connected');
    assert.equal(probe.authState,'unknown');
    assert.deepEqual(probe.models.find(model=>model.id===config.model).supportedEfforts,['medium','xhigh']);
    assert.deepEqual((await readTranscript()).map(call=>call.method),
      ['initialize','session/new','session/set_config_option','session/set_config_option','session/close']);

    writer = await openConfiguredAuthor(dir,config,signal(),{meter});
    other = await openAcpAuthor(cli('acp',{PEER_ACP_TRANSCRIPT:''}),dir,
      selected('antigravity',{model:'fixture-model',explicitEffort:null,profiles:[]}),signal());
    const events = [];
    assert.deepEqual(await writer.draft(dir,shape,'第一稿',signal(),event=>events.push(event)),candidate);
    const sent = (await readTranscript()).find(call=>call.method==='session/prompt');
    assert.deepEqual(sent,{method:'session/prompt',model:'fixture-alternate',effort:'xhigh',mode:'default'});
    const identity = events.find(event=>event.authorEvent==='accepted').runIdentity;
    assert.equal(identity.modelReported,'fixture-alternate');
    assert.equal(identity.effortConfirmed,'xhigh');
  } finally {
    writer?.close();
    await other?.close();
    for (const [key,value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('Antigravity 保留 ACP 配额和登录原因，并拒绝没有正文的回复',async () => {
  const dir = await workspace(), config = selected('antigravity',{model:null,explicitEffort:null,profiles:[]});
  await assert.rejects(openAcpAuthor(cli('acp',{PEER_ACP_SCENARIO:'auth'}),dir,config,signal()),error=>
    error.code === -32000 && error.authorEvent === 'waiting_auth' && error.message.includes('agy acp --login'));
  for (const scenario of ['quota','empty']) {
    const transport = await openAcpAuthor(cli('acp',{PEER_ACP_SCENARIO:scenario}),dir,config,signal());
    try {
      await assert.rejects(transport.run({prompt:'第一稿',signal:signal(),report:()=>{}}),error=>{
        if (scenario === 'empty') return error.message.includes('未返回正文');
        assert.match(error.message,/RESOURCE_EXHAUSTED/);
        assert.doesNotMatch(error.message,/example\.invalid|test-token/);
        return error.code === -32603;
      });
    } finally { await transport.close(); }
  }
});

test('Pi 在 agent_end 后等候 agent_settled，清队列后才 abort',async () => {
  const dir=await workspace(),config=selected('pi',{model:'fixture-provider/fixture-model',explicitEffort:'high',profiles:[]});
  const transport=await openPiAuthor(cli('pi'),dir,config,signal());
  const writer=authorTransportWriter(config,transport,meter),events=[];
  try {
    assert.deepEqual(await writer.draft(dir,shape,'第一段',signal(),event=>events.push(event)),candidate);
    assert.equal(events.find(event=>event.authorEvent==='accepted').runIdentity.effortConfirmed,'high');
    assert.ok(events.some(event=>event.authorEvent==='retry_scheduled'));
    const abort = new AbortController();
    await assert.rejects(writer.draft(dir,shape,'WAIT',abort.signal,event=>{
      if(event.authorEvent==='accepted') abort.abort();
    }),{name:'AbortError'});
    assert.deepEqual((await readFile(path.join(dir,'pi-stop.txt'),'utf8')).trim().split('\n'),['clear_queue','abort']);
    assert.deepEqual(writer.interruption,{state:'confirmed_stopped',providerSessionResumable:true});
  } finally { writer.close(); }
});

test('T3 CLI 创建、查询及续发同一线程，未配置 MCP 时取消为未知',async () => {
  const dir=await workspace(),config=selected('t3',{model:'fixture-model',providerId:'fixture-provider',profiles:[]});
  const transport=t3Transport(cli('t3'),dir,config,{project:'fixture-project'},{pollMs:5});
  const writer=authorTransportWriter(config,transport,meter),events=[];
  try {
    for (const prompt of ['初稿','续稿']) assert.deepEqual(await writer.draft(dir,shape,prompt,signal(),event=>events.push(event)),candidate);
    assert.equal(JSON.parse(await readFile(path.join(dir,'fixture-t3.json'),'utf8')).lastCommand,'send');
    assert.equal(events.find(event=>event.runIdentity?.modelReported).runIdentity.providerId,'fixture-provider');
  } finally { writer.close(); }
  const stopping=t3Transport(cli('t3',{T3_WAIT:'yes'}),dir,config,{project:'fixture-project'},{pollMs:5});
  const pending=authorTransportWriter(config,stopping,meter),abort=new AbortController();
  try {
    await assert.rejects(pending.draft(dir,shape,'取消',abort.signal,event=>{
      if (event.authorEvent==='accepted') abort.abort();
    }),{name:'AbortError'});
    assert.deepEqual(pending.interruption,{state:'unknown',providerSessionResumable:null});
  } finally { pending.close(); }
});

test('T3 MCP 仅在确认精确轮次停止后回执',async () => {
  const dir=await workspace(),config=selected('t3',{model:'fixture-model',providerId:'fixture-provider',profiles:[]});
  const commands=[];
  const send=async (_url,options)=>{
    if(options.method==='DELETE') return new Response(null,{status:204});
    const packet=JSON.parse(options.body),tool=packet.params?.name;
    if(packet.method==='notifications/initialized') return new Response(null,{status:202});
    let result;
    if(packet.method==='initialize') result={protocolVersion:'2025-06-18'};
    else if(packet.method==='tools/list') result={tools:['t3_thread_interrupt','t3_thread_wait'].map(name=>({name}))};
    else {
      commands.push([tool,packet.params.arguments]);
      result={structuredContent:{timedOut:false,status:'interrupted',threadId:'fixture-t3',runId:'t3-1'}};
    }
    return new Response('event: message\ndata: '+JSON.stringify({jsonrpc:'2.0',id:packet.id,result})+'\n\n',{
      headers:{'content-type':'text/event-stream','mcp-session-id':'fixture-mcp'}});
  };
  const transport=t3Transport(cli('t3',{T3_WAIT:'yes'}),dir,config,{project:'fixture-project',endpoint:new URL('http://127.0.0.1:9/mcp'),token:'fixture'},{send});
  const writer=authorTransportWriter(config,transport,meter),abort=new AbortController();
  try {
    await assert.rejects(writer.draft(dir,shape,'取消',abort.signal,event=>{if(event.authorEvent==='accepted') abort.abort();}),{name:'AbortError'});
    assert.deepEqual(commands.map(([tool,args])=>[tool,args.threadId,args.runId]),[
      ['t3_thread_interrupt','fixture-t3','t3-1'],['t3_thread_wait','fixture-t3','t3-1']]);
    assert.deepEqual(writer.interruption,{state:'confirmed_stopped',providerSessionResumable:true});
  } finally { writer.close(); }
});

test('Devin 每轮使用独立会话，重放准确取回与不可恢复的终止',async () => {
  const dir=await workspace(),config=selected('devin',{model:null,profiles:[]});
  const endpoint=new URL('https://fixture.invalid/v3/organizations/demo/sessions'),calls=[];
  let created = 0, deleted = false;
  const original={type:'devin_message',message:'初稿',attachments:[{name:'riverside-candidate.json',url:'/artifacts/draft'}]};
  const send=async (url,init)=>{
    const address=new URL(url);
    calls.push([init.method ?? 'GET',address.pathname]);
    if(address.pathname==='/artifacts/draft') return Response.json(candidate);
    if(init.method==='DELETE') { deleted=true; return new Response(null,{status:204}); }
    if(deleted) return new Response(null,{status:404});
    if(init.method==='POST') {
      const work=JSON.parse(init.body);
      assert.equal(work.max_acu_limit,2);
      assert.equal(work.resumable,false);
      return Response.json({session_id:'devin-'+(++created)});
    }
    return Response.json({session_id:address.pathname.split('/').at(-1),
      ...(created===3?{status:'running',status_detail:'working'}:{status:'running',status_detail:'finished',messages:[original]})});
  };
  const transport=devinTransport({endpoint,key:'fixture',maxAcu:2,endpointIdentity:'fixture'},{send,pollMs:5});
  const writer=authorTransportWriter(config,transport,meter);
  try {
    for(const prompt of ['初稿','续稿']) assert.deepEqual(await writer.draft(dir,shape,prompt,signal(),()=>{}),candidate);
    assert.ok(calls.some(([method,address])=>method==='GET' && address==='/artifacts/draft'));
    assert.equal(calls.filter(([method])=>method==='POST').length,2);
    const recovered=await transport.reconcileRun({providerSessionId:'devin-2',providerTurnId:'devin-2'},{signal:signal()});
    assert.equal(recovered.state,'completed');
    assert.deepEqual(JSON.parse(recovered.text),candidate);
    assert.equal((await transport.reconcileRun({providerSessionId:'devin-2',providerTurnId:'unknown'},{signal:signal()})).state,'unknown');
    const abort=new AbortController();
    await assert.rejects(writer.draft(dir,shape,'取消',abort.signal,event=>{if(event.authorEvent==='accepted') abort.abort();}),{name:'AbortError'});
    assert.deepEqual(writer.interruption,{state:'confirmed_stopped',providerSessionResumable:false});
  } finally { writer.close(); }
});

test('E07 T3 从所选渠道的目录取档位参数，发送的值与请求和确认分开记录',async () => {
  const checked=[];
  const connection={project:'fixture-project',endpoint:new URL('http://127.0.0.1:9/mcp'),token:'fixture'};
  for(const [driverKind,providerId,optionId] of [['codex','local-a','reasoningEffort'],['claudeAgent','local-b','effort']]) {
    const dir=await workspace();
    const config=selected('t3',{model:'same-model-slug',providerId,explicitEffort:'high',profiles:[]});
    const requests=[];
    const send=async (_url,options)=>{
      if(options.method==='DELETE') return new Response(null,{status:204});
      const packet=JSON.parse(options.body);
      if(packet.method==='notifications/initialized') return new Response(null,{status:202});
      let result={protocolVersion:'2025-06-18'};
      if(packet.method==='tools/list') result={tools:[{name:'orchestrator_capabilities'}]};
      if(packet.method==='tools/call') {
        requests.push(packet.params);
        assert.equal(packet.params.name,'orchestrator_capabilities');
        assert.equal(packet.params.arguments.search,config.model);
        result={structuredContent:{providers:[{providerInstanceId:providerId,driverKind,models:[{id:config.model,
          options:[{id:optionId,values:['low','high'],default:'low'}]}]}]}};
      }
      return Response.json({jsonrpc:'2.0',id:packet.id,result});
    };
    const models=await t3ModelCapabilities(connection,config,signal(),send);
    const options={send,pollMs:5,models,runtimeVersion:'0.1.11'};
    const peer=cli('t3',{T3_FIXTURE_PROVIDER:providerId,T3_FIXTURE_MODEL:config.model});
    const events=[];
    const writer=authorTransportWriter(config,t3Transport(peer,dir,config,connection,options),meter);
    try {
      await writer.draft(dir,shape,'初稿',signal(),event=>events.push(event));
      const wire=await json(path.join(dir,'fixture-t3.json'));
      assert.equal(wire.args[wire.args.indexOf('--option')+1],optionId+'=high');
      const run=events.find(event=>event.authorEvent==='accepted').runIdentity;
      assert.equal(run.effortRequested,'high');
      assert.equal(run.effortApplied,'high');
      assert.equal(run.effortConfirmed,null);
      checked.push({driverKind,requests,wire:wire.args,run});
    } finally {writer.close();}
    const unsupported={...config,explicitEffort:'max'};
    let rejected=authorTransportWriter(unsupported,t3Transport(peer,dir,unsupported,connection,options),meter);
    await assert.rejects(rejected.draft(dir,shape,'不支持档位',signal(),()=>{}),{code:'unsupported_effort'});
    rejected.close();
    assert.equal((await json(path.join(dir,'fixture-t3.json'))).turn,1);
    const fallback={...unsupported,allowDefaultFallback:true};
    const defaultWriter=authorTransportWriter(fallback,t3Transport(peer,dir,fallback,connection,options),meter);
    const defaultEvents=[];
    try {
      await defaultWriter.draft(dir,shape,'用默认档',signal(),event=>defaultEvents.push(event));
      const wire=(await json(path.join(dir,'fixture-t3.json'))).args;
      assert.equal(wire.includes('--option'),false);
      const identity=defaultEvents.find(event=>event.runIdentity).runIdentity;
      assert.equal(identity.effortRequested,'max');
      assert.equal(identity.effortApplied,null);
      assert.equal(identity.effortConfirmed,null);
      checked.at(-1).fallback={wire,identity};
    } finally {defaultWriter.close();}
  }
  assert.notEqual(checked[0].run.capabilitySnapshotId,checked[1].run.capabilitySnapshotId);
  await recordEvidence('E07-T3-档位回放.json',{mode:'local_protocol_replay',realModelCalls:0,cases:checked});
});

test('E06 游戏重启重新查询同一轮制作，并延用请求余额与暂停决定',async t => {
  const plain=await json(new URL('../content/authoring/ferry-sample.json',import.meta.url));
  const savedEnv={};
  const env={RIVERSIDE_AGENT:'t3',RIVERSIDE_AUTONOMY:'off',RIVERSIDE_PEER:'t3',RIVERSIDE_T3_BIN:peer,
    RIVERSIDE_T3_PROJECT:'fixture-project',RIVERSIDE_T3_PROVIDER:'fixture-provider',RIVERSIDE_T3_MODEL:'fixture-model',
    RIVERSIDE_T3_MCP_URL:'',RIVERSIDE_T3_MCP_TOKEN:'fixture',RIVERSIDE_T3_EFFORT:'',
    RIVERSIDE_CONTENT_DEADLINE_MS:'600000',RIVERSIDE_CODE_DEADLINE_MS:'600000',
    T3_FIXTURE_OUTPUT:JSON.stringify(plain)};
  for(const [name,value] of Object.entries(env)) {savedEnv[name]=process.env[name];process.env[name]=value;}
  t.after(()=>{for(const [name,value] of Object.entries(savedEnv)) value===undefined?delete process.env[name]:process.env[name]=value;});
  const stateFile=id=>path.join(runtime,'journeys',id,'state.json');
  const checkpointFile=id=>path.join(runtime,'journeys',id,'checkpoint.json');
  const wireFile=id=>path.join(runtime,'journeys',id,'fixture-t3.json');
  const events=async id=>(await readFile(path.join(runtime,'journeys',id,'events.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
  const waitFor=async (read,ready)=>{
    let value;
    for(let i=0;i<160;i++) {
      value=await read().catch(error=>{if(error.code==='ENOENT') return;throw error;});
      if(ready(value)) return value;
      await delay(20);
    }
    assert.fail('等待本地回放状态超时 '+JSON.stringify(value));
  };
  const target=()=>({worldId:crypto.randomUUID(),branchId:crypto.randomUUID()});
  const normal=target();
  // The first process submits a real fixture command and is terminated after accepting that exact run.
  const child=spawn(process.execPath,['--import','tsx','--input-type=module','-e',
    'const api=await import("./src/server/journeys.mjs"); await api.restoreJobs(); console.log(JSON.stringify(await api.startJourney(JSON.parse(process.argv[1]),"test")));',
    JSON.stringify({target:normal,intent:'去桥边看看',donated:0,quest:'available'})],{cwd:path.resolve('.'),windowsHide:true,
    env:{...process.env,T3_WAIT:'yes',T3_FIXTURE_OUTPUT:JSON.stringify(plain)},stdio:['ignore','pipe','pipe']});
  const exited=once(child,'exit');
  let stdout='',stderr='';
  child.stdout.on('data',chunk=>{stdout+=chunk.toString();});
  child.stderr.on('data',chunk=>{stderr+=chunk.toString();});
  const {authorWorkspace}=await import('../src/server/author-adapters.mjs');
  const {languageProfileIdentity}=await import('../src/server/author-language.mjs');
  let id,before,submittedWire;
  try {
    const begun=await waitFor(async()=>{
      try {return JSON.parse(stdout);} catch {return null;}
    },message=>!!message?.id || !!stderr);
    assert.ok(begun?.id,stderr);
    id=begun.id;
    before=await waitFor(()=>json(checkpointFile(id)),record=>record?.remoteRun?.submissionState==='confirmed');
    assert.equal(before.remoteRun.providerSessionId,'fixture-t3');
    assert.equal(before.remoteRun.providerTurnId,'t3-1');
    assert.equal(before.remoteRun.requestId,begun.requestId);
    assert.equal(before.remoteRun.unitId,begun.unitId);
    const requestConfig=(await json(stateFile(id))).request.authorConfig;
    assert.equal(requestConfig.fingerprint,before.remoteRun.authorFingerprint);
    submittedWire=await waitFor(()=>json(path.join(authorWorkspace(runtime,normal,languageProfileIdentity,requestConfig),'fixture-t3.json')),
      wire=>wire?.lastCommand==='start');
  } finally {child.kill();await exited;}
  assert.equal(stderr,'');
  // A new server selects its launch author even if the test runner started
  // with a different route. Updating process.env cannot change that selection.
  const {selectLaunchAuthor}=await import('../src/server/author-settings.mjs');
  const restart=()=>selectLaunchAuthor({route:'t3',model:env.RIVERSIDE_T3_MODEL});
  await restart();
  const config=snapshotAuthorSettings();
  assert.equal(config.connectionFingerprint,(await json(stateFile(id))).request.authorConfig.connectionFingerprint);
  await writeFile(wireFile(id),JSON.stringify({...submittedWire,status:'running'}));
  const {newProductionBudget}=await import('../src/server/generation-budget.mjs');
  async function prepare(status,options={}) {
    const id=crypto.randomUUID(),at=Date.now(),game=target(),token=crypto.randomUUID();
    const budget=newProductionBudget('standard','code');
    Object.assign(budget,{chargedSince:at-2000,savedAt:at,productionBudgetUsedMs:2000});
    const state={id,buildId:'test',stage:'running',source:'t3',attempt:1,attemptToken:token,attempts:[{token,kind:'author'}],
      request:{target:game,authorConfig:options.config ?? config,intent:'去桥边看看',donated:0,quest:'available',number:0,previous:[],snapshotStateRevision:1},
      times:{submitted:at-2000},events:[],production:{requestId:id,unitId:id,intentRevision:1,sequence:0,status:'authoring',
        scope:{goal:'去桥边看看',profile:'standard',plannedUnits:1},budget,checks:[],draftRevision:0,activeTurn:'authoring',
        ...(options.stop && {stop:{reason:options.stop,state:'requested',at}}),
        checkpoint:{remoteRun:{route:'t3',adapterId:'t3-code',attemptId:token,phase:'authoring',requestId:id,unitId:id,
          providerSessionId:'fixture-t3',providerTurnId:options.ambiguous?undefined:'t3-1',
          submissionState:options.ambiguous?'possibly_submitted':'confirmed',status:'running'}}}};
    await mkdir(path.dirname(stateFile(id)),{recursive:true});
    await writeFile(stateFile(id),JSON.stringify(state));
    await writeFile(wireFile(id),JSON.stringify({turn:1,status,text:JSON.stringify(plain),latestRunId:options.latestRunId}));
    if (options.control) {
      const dir=path.join(runtime,'generation-controls');
      await mkdir(dir,{recursive:true});
      await writeFile(path.join(dir,game.worldId+'.'+game.branchId+'.json'),JSON.stringify({target:game,jobId:id,revision:2,eventSeq:0}));
    }
    return {id,target:game,token};
  }
  const stopped=await prepare('interrupted'), missing=await prepare('offline');
  const paused=await prepare('completed',{stop:'pause'}), cancelled=await prepare('completed',{stop:'cancel'});
  const superseded=await prepare('completed',{control:true}), ambiguous=await prepare('completed',{ambiguous:true});
  const differentTurn=await prepare('completed',{latestRunId:'t3-other'});
  const api=await import('../src/server/journeys.mjs');
  const {offersFor}=await import('../src/server/packages.mjs');
  await api.restoreJobs();
  const get=game=>async()=>api.journeyFor(game);
  const byId=record=>get(record.target);
  const publish=game=>waitFor(get(game),job=>job?.stage==='published');
  const control=record=>({...record.target,jobId:record.id});
  const running=await waitFor(get(normal),job=>job?.remoteRun?.state==='running' && job.remoteRun.checkedAt);
  assert.equal(running.canResume,false);
  assert.equal(running.canReconcile,true);
  assert.equal(running.budget.initialLimitMs,600000);
  assert.equal(running.remoteRun.providerTurnId,'t3-1');
  assert.equal((await api.resumeJourney({...normal,jobId:id})).stage,'interrupted');
  await delay(30);
  assert.ok(api.journeyFor(normal).budget.productionBudgetUsedMs>running.budget.productionBudgetUsedMs);
  await writeFile(wireFile(id),JSON.stringify({...await json(wireFile(id)),status:'completed'}));
  await api.reconcileJourney({...normal,jobId:id});
  const complete=await publish(normal);
  assert.equal(complete.requestId,before.requestId);
  assert.equal(complete.unitId,before.unitId);
  assert.equal(complete.attempt,2);
  assert.notEqual(complete.attempts[1].token,before.remoteRun.attemptId);
  assert.equal((await json(wireFile(id))).turn,1);

  const confirmed=await waitFor(byId(stopped),job=>job?.cancelState==='confirmed_stopped');
  assert.equal(confirmed.canResume,true);
  assert.equal(confirmed.remoteRun.state,'stopped');
  await api.resumeJourney(control(stopped));
  const continued=await publish(stopped.target);
  assert.equal(continued.requestId,stopped.id);
  const freshWire=await json(path.join(authorWorkspace(runtime,stopped.target,languageProfileIdentity,config),'fixture-t3.json'));
  assert.equal(freshWire.lastCommand,'start');
  assert.ok(continued.budget.productionBudgetUsedMs>=confirmed.budget.productionBudgetUsedMs);

  const unreachable=await waitFor(byId(missing),job=>job?.remoteRun?.checkedAt);
  assert.equal(unreachable.remoteRun.state,'unknown');
  assert.equal(unreachable.canResume,false);
  await writeFile(wireFile(missing.id),JSON.stringify({...await json(wireFile(missing.id)),status:'interrupted'}));
  assert.equal((await api.reconcileJourney(control(missing))).canResume,true);
  assert.equal((await api.reconcileJourney(control(ambiguous))).remoteRun.submissionState,'possibly_submitted');
  assert.equal((await api.resumeJourney(control(ambiguous))).canResume,false);
  assert.equal((await waitFor(byId(differentTurn),job=>job?.remoteRun?.checkedAt)).canResume,false);

  const held=await waitFor(byId(paused),job=>job?.stage==='suspended');
  assert.equal(held.remoteRun.state,'completed');
  assert.equal((await offersFor(paused.target,true)).length,0);
  await delay(30);
  assert.equal(api.journeyFor(paused.target).budget.productionBudgetUsedMs,held.budget.productionBudgetUsedMs);
  await selectLaunchAuthor({route:'mock'});
  const protectedDraft=await api.resumeJourney(control(paused));
  assert.equal(protectedDraft.authorChanged,true);
  assert.equal(protectedDraft.stage,'suspended');
  assert.equal(protectedDraft.budget.productionBudgetUsedMs,held.budget.productionBudgetUsedMs);
  assert.equal((await offersFor(paused.target,true)).length,0);
  await restart();
  assert.ok(!api.journeyFor(paused.target).authorChanged);
  await api.resumeJourney(control(paused));
  await publish(paused.target);
  assert.equal((await json(wireFile(paused.id))).lastCommand,undefined);

  for(const record of [cancelled,superseded]) {
    const blocked=await waitFor(byId(record),job=>job?.remoteRun?.state==='completed');
    assert.equal(blocked.stage,'cancelled');
    assert.equal(blocked.canResume,false);
    assert.equal((await offersFor(record.target,true)).length,0);
    const state=await waitFor(()=>json(stateFile(record.id)),saved=>saved?.production.checkpoint.remoteRun?.artifact);
    assert.ok(state.production.checkpoint.remoteRun.artifact.sha256);
    assert.equal(state.production.checkpoint.recoveredOutput,undefined);
    assert.equal((await json(wireFile(record.id))).lastCommand,undefined);
  }
  process.env.RIVERSIDE_T3_MCP_URL='http://127.0.0.1:9/mcp';
  const requests=[];
  let interrupted=false;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(new URL(url).href,process.env.RIVERSIDE_T3_MCP_URL);
    if (options.method==='DELETE') return new Response(null,{status:204});
    const packet=JSON.parse(options.body);
    if (packet.method==='notifications/initialized') return new Response(null,{status:202});
    let result={protocolVersion:'2025-06-18'};
    if (packet.method==='tools/list') result={tools:['t3_thread_interrupt','t3_thread_wait'].map(name=>({name}))};
    if (packet.method==='tools/call') {
      requests.push(packet.params);
      if (packet.params.name==='t3_thread_interrupt') interrupted=true;
      result={structuredContent:{threadId:'fixture-t3',runId:'t3-1',timedOut:!interrupted,status:interrupted?'interrupted':'running'}};
    }
    return Response.json({jsonrpc:'2.0',id:packet.id,result});
  });
  const stopAgain=await prepare('running',{config:snapshotAuthorSettings(undefined,'t3')});
  await api.restoreJobs();
  const checking=await waitFor(byId(stopAgain),job=>job?.remoteRun?.checkedAt);
  assert.equal(checking.canRetryStop,true);
  const retried=await api.reconcileJourney({...control(stopAgain),stop:true});
  assert.equal(retried.stage,'suspended');
  assert.equal(retried.cancelState,'confirmed_stopped');
  assert.equal(retried.remoteRun.providerTurnId,'t3-1');
  assert.ok(requests.some(request=>request.name==='t3_thread_interrupt'));
  for(const {arguments:args} of requests) assert.deepEqual([args.threadId,args.runId],['fixture-t3','t3-1']);
  const trace={mode:'local_protocol_replay',realModelCalls:0,exactRunAtCrash:before,runningAfterRestart:running,
    completed:complete,confirmedStopped:confirmed,continued,freshWire,unreachable,paused:held,stopRequestedAgain:{requests,retried},
    cases:await Promise.all([{id,target:normal},stopped,missing,paused,cancelled,superseded,ambiguous,differentTurn,stopAgain].map(async record=>({
      checkpoint:await json(checkpointFile(record.id)),job:api.journeyFor(record.target),wire:await json(wireFile(record.id)),events:await events(record.id)})))};
  await recordEvidence('E06-T3-重启对账.json',trace);
});

test('无效补丁在解析之前保存到校验回调',async () => {
  const dir=await workspace(),captures=[];
  await assert.rejects(parseAuthorOutput(dir,shape,'{"ready":',{
    repair:true,artifactKind:'patch',capture:info=>captures.push(info)
  }),{candidate:true});
  assert.deepEqual(captures,[{kind:'patch',text:'{"ready":',complete:true}]);
  assert.equal(await readFile(path.join(dir,'patch.json'),'utf8'),'{"ready":');
});

test('公开草稿的首片先保留，后续同时达到时间和大小时再写，停止后补尾片',async t => {
  t.mock.timers.enable({apis:['Date'],now:100});
  const seen=[], capture=trackAuthorPartial({capture:info=>seen.push(info.text)});
  const first='{"name":', work=first+'河'.repeat(8500);
  capture.record(first);
  capture.record(work);
  await capture.drain();
  assert.deepEqual(seen,[first]);
  t.mock.timers.tick(5000);
  capture.record(work);
  capture.record(work+'尾',true);
  await capture.drain();
  assert.deepEqual(seen,[first,work,work+'尾']);
});
import {codexUsageReceipt} from '../src/server/codex-token-usage.mjs';

test('中断时线程计数器不变，已收到的半稿仍不能按零消耗结算',()=>{
  const unchanged={input_tokens:0,output_tokens:0};
  assert.deepEqual(codexUsageReceipt('interrupted',unchanged),{usage:null,unsettledCounterDelta:unchanged});
  assert.deepEqual(codexUsageReceipt('completed',unchanged),{usage:unchanged});
  assert.deepEqual(codexUsageReceipt('failed',undefined),{usage:null});
});
