// Local command and JSON-lines peers. All candidates and responses are synthetic.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const args = process.argv.slice(2);
const mode = process.env.RIVERSIDE_PEER;
const text = '{"ready":true}';
const send = packet => process.stdout.write(JSON.stringify(packet)+'\n');
const input = async () => { let prompt = ''; for await (const piece of process.stdin) prompt += piece; return prompt; };
if (args.includes('--version')) { console.log('fixture 1.0.0'); process.exit(0); }
if (mode === 'acp' && args.includes('--help')) { console.log('Start the Agent Client Protocol (ACP) stdio server'); process.exit(0); }

if (mode === 'claude') {
  if (!args.includes('--print') || !args.includes('--strict-mcp-config') || args[args.indexOf('--tools')+1] !== '') process.exit(3);
  await input();
  const session_id = args.includes('--resume') ? args[args.indexOf('--resume')+1] : 'fixture-claude';
  send({type:'system',subtype:'init',session_id,model:'fixture-claude-model'});
  send({type:'stream_event',event:{type:'content_block_delta',delta:{type:'thinking_delta',thinking:'hidden'}}});
  send({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'{"ready":'}}});
  send({type:'result',subtype:'success',is_error:false,session_id,result:text,usage:{input_tokens:7,output_tokens:3}});
  process.exit(0);
}

if (mode === 't3') {
  if (args[0] !== 'thread' || !args.includes('--json')) process.exit(3);
  const file = 'fixture-t3.json';
  let saved = {turn:0};
  try { saved = JSON.parse(readFileSync(file,'utf8')); } catch { /* A new local peer has no thread. */ }
  const provider = process.env.T3_FIXTURE_PROVIDER ?? 'fixture-provider';
  const model = process.env.T3_FIXTURE_MODEL ?? 'fixture-model';
  const runId = saved.runId ?? 't3-'+saved.turn;
  if (args[1] === 'show') {
    if (saved.status==='offline') process.exit(6);
    const status = saved.status ?? (process.env.T3_WAIT?'running':'completed');
    const latestRunId = saved.latestRunId ?? runId;
    console.log(JSON.stringify({thread:{threadId:'fixture-t3',status,latestRunId,
      activeRunId:['running','waiting'].includes(status)?latestRunId:null,
      providerInstanceId:provider,model,pendingRequestCount:status==='waiting'?1:0}, messages:
        [{role:'assistant',runId:'old',text:'incorrect'},{role:'assistant',runId,text:saved.text ?? text}]},null,2));
  } else {
    if (!['start','send'].includes(args[1]) || args.at(-1) !== '-') process.exit(4);
    if (args[1] === 'start' && args[args.indexOf('--provider')+1] !== provider) process.exit(5);
    await input();
    const turn=saved.turn+1;
    writeFileSync(file,JSON.stringify({turn,lastCommand:args[1],args,text:process.env.T3_FIXTURE_OUTPUT ?? saved.text ?? text}));
    console.log(JSON.stringify({threadId:'fixture-t3',projectId:'fixture-project',runId:'t3-'+turn},null,2));
  }
  process.exit(0);
}

let turn = 0, timer, model = 'fixture-model', effort = 'low', acpMode = 'plan';
let codexCatalogReads = 0;
const codexCatalog = process.env.PEER_CODEX_CATALOG && JSON.parse(process.env.PEER_CODEX_CATALOG);
const acpTranscript = process.env.PEER_ACP_TRANSCRIPT;
const acpScenario = process.env.PEER_ACP_SCENARIO;
const acpId = 'fixture-acp', piId = 'fixture-pi', codexId = 'fixture-codex';
const modelOption = () => ({id:'chosen-model',type:'select',category:'model',currentValue:model,
  options:[{value:'fixture-model',name:'Fixture Model'},{value:'fixture-alternate',name:'Fixture Alternate'}]});
const effortOption = () => ({id:'reasoning',type:'select',category:'thought_level',currentValue:effort,
  options:(model === 'fixture-alternate' ? ['medium','xhigh'] : ['low','high']).map(value=>({value,name:value}))});
const options = () => [modelOption(),effortOption(),{id:'mode',type:'select',category:'mode',currentValue:acpMode,
  options:['plan','default'].map(value=>({value,name:value}))}];
const piModel = {id:'fixture-model',provider:'fixture-provider',reasoning:true};
const acpUpdate = (sessionUpdate,string) => send({jsonrpc:'2.0',method:'session/update',params:{sessionId:acpId,
  update:{sessionUpdate,content:{type:'text',text:string}}}});

for await (const line of createInterface({input:process.stdin})) {
  const m = JSON.parse(line);
  if (mode === 'codex') {
    if (m.id === undefined) continue;
    const result = value => send({id:m.id,result:value});
    const notify = (method,params) => send({method,params:{threadId:codexId,...params}});
    if (m.method === 'initialize') result({userAgent:'codex_cli_rs/0.163.0'});
    else if (m.method === 'account/read') result({requiresOpenaiAuth:true,account:{type:process.env.PEER_ACCOUNT ?? 'chatgpt'}});
    else if (m.method === 'model/list') {
      if (codexCatalog) {
        appendFileSync('wire-model-list.jsonl',JSON.stringify({processId:process.pid,params:m.params})+'\n');
        result({data:codexCatalog[codexCatalogReads++] ?? []});
      } else result({data:[{id:model,model,defaultReasoningEffort:'low',
        supportedReasoningEfforts:['low','high'].map(reasoningEffort=>({reasoningEffort}))}]});
    }
    else if (m.method === 'thread/start' || m.method === 'thread/resume') result({thread:{id:codexId},model,reasoningEffort:'low'});
    else if (m.method === 'turn/start') {
      const id = 'turn-'+(++turn);
      appendFileSync('wire-effort.txt',(m.params.effort ?? 'omitted')+'\n');
      notify('item/started',{turnId:id,item:{type:'agentMessage',phase:'final_answer',id:'answer'}});
      notify('item/agentMessage/delta',{turnId:id,itemId:'answer',delta:'{"ready":'});
      result({turn:{id}});
      notify('turn/started',{turn:{id}});
      notify('item/completed',{turnId:id,item:{type:'agentMessage',phase:'final_answer',id:'answer',text}});
      notify('turn/completed',{turn:{id,status:'completed'}});
    }
    continue;
  }
  if (mode === 'acp') {
    if (acpTranscript) appendFileSync(acpTranscript,JSON.stringify({method:m.method,model,effort,mode:acpMode,
      configId:m.params?.configId,value:m.params?.value})+'\n');
    const result = value => send({jsonrpc:'2.0',id:m.id,result:value});
    const error = (code,message,data) => send({jsonrpc:'2.0',id:m.id,error:{code,message,data}});
    if (m.method === 'initialize') result({protocolVersion:1,agentInfo:{version:'1.0.0'},
      agentCapabilities:{loadSession:true,sessionCapabilities:{resume:{},close:{}}}});
    else if (m.method === 'session/new') {
      if (acpScenario === 'auth') error(-32000,'Credentials unavailable');
      else result({sessionId:acpId,configOptions:options()});
    } else if (m.method === 'session/resume' || m.method === 'session/load') {
      if (m.params.sessionId !== acpId) process.exit(3);
      if (acpScenario === 'load' && m.method === 'session/resume') error(-32002,'Session not loaded');
      else result({configOptions:options()});
    }
    else if (m.method === 'session/set_config_option') {
      if (m.params.configId === 'reasoning') effort = m.params.value;
      else if (m.params.configId === 'mode') acpMode = m.params.value;
      else {
        model = m.params.value;
        effort = model === 'fixture-alternate' ? 'medium' : 'low';
      }
      result({configOptions:options()});
    } else if (m.method === 'session/prompt') {
      if (acpScenario === 'quota') {
        error(-32603,'Internal error',{message:'RESOURCE_EXHAUSTED: provider quota. See https://example.invalid/error. Bearer test-token'});
        continue;
      }
      acpUpdate('agent_thought_chunk','internal');
      if (acpScenario === 'empty') {
        result({stopReason:'end_turn'});
        continue;
      }
      acpUpdate('agent_message_chunk','{"ready":');
      if (m.params.prompt[0].text.includes('WAIT')) timer = m.id;
      else {
        acpUpdate('agent_message_chunk','true}');
        result({stopReason:'end_turn'});
      }
    } else if (m.method === 'session/cancel' && timer) {
      send({jsonrpc:'2.0',id:timer,result:{stopReason:'cancelled'}});
      timer = null;
    } else if (m.method === 'session/close') { result({}); break; }
    continue;
  }
  if (mode !== 'pi') process.exit(3);
  const result = data => send({type:'response',id:m.id,command:m.type,success:true,data});
  if (m.type === 'get_state') result({model:piModel,sessionId:piId,thinkingLevel:effort});
  else if (m.type === 'get_available_models') result({models:[piModel]});
  else if (m.type === 'set_thinking_level') { effort=m.level; result({}); }
  else if (m.type === 'get_last_assistant_text') result({text});
  else if (m.type === 'prompt') {
    result({});
    send({type:'agent_start'});
    send({type:'agent_end'});
    send({type:'auto_retry_start'});
    if (!m.message.includes('WAIT')) timer = setTimeout(() => {
      send({type:'message_end',message:{role:'assistant',stopReason:'stop',content:[{type:'text',text}],usage:{input:4,output:2}}});
      send({type:'agent_settled'});
    },55);
  } else if (m.type === 'clear_queue' || m.type === 'abort') {
    appendFileSync('pi-stop.txt',m.type+'\n');
    result({});
    if (m.type === 'abort') { clearTimeout(timer); send({type:'agent_settled',aborted:true}); }
  }
}
