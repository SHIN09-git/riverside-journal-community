// Local App Server protocol peer. No model is called.
import {createInterface} from 'node:readline';
import {spawn} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
const send = value => process.stdout.write(JSON.stringify(value) + '\n');
let turn = 0;
const scheduled=new Map();
for await (const line of createInterface({input:process.stdin})) {
  const m = JSON.parse(line);
  if (m.id === undefined) continue;
  if (m.method === 'thread/start') { send({id:m.id,result:{thread:{id:'local-peer'},model:'protocol-fixture'}}); continue; }
  send({id:m.id,result:{}});
  if (m.method === 'turn/start') {
    const id = String(++turn), params = {threadId:'local-peer',turn:{id}};
    send({method:'turn/started',params});
    if (process.env.PEER_MODE === 'proposal') {
      writeFileSync('peer-prompt-'+id+'.txt',m.params.input[0].text);
      const {reply,beforeMs,afterMs,invalidFirst}=JSON.parse(readFileSync('proposal.json','utf8'));
      const item=(method,detail)=>send({method,params:{threadId:'local-peer',turnId:id,...detail}});
      item('item/started',{item:{id:'aside',type:'agentMessage',phase:'commentary'}});
      item('item/agentMessage/delta',{itemId:'aside',delta:'{"proposal":{"kind":"episode",'});
      const header=setTimeout(()=>{
        item('item/started',{item:{id:'answer',type:'agentMessage',phase:'final_answer'}});
        for(const delta of ['{"pro','posal":{"ki','nd":"',reply.proposal.kind,'",'])
          item('item/agentMessage/delta',{itemId:'answer',delta});
      },beforeMs);
      const finish=setTimeout(()=>{
        const text=JSON.stringify(invalidFirst && turn===1?{proposal:{kind:reply.proposal.kind}}:reply);
        item('item/completed',{item:{id:'answer',type:'agentMessage',phase:'final_answer',text}});
        send({method:'turn/completed',params:{...params,turn:{id,status:'completed'}}});
        scheduled.delete(id);
      },beforeMs+(Array.isArray(afterMs)?afterMs[turn-1]:afterMs));
      scheduled.set(id,[header,finish]);
    } else if (id === '1') {
      const pids = [process.pid];
      if (process.env.PEER_MODE === 'stubborn')
        pids.push(spawn(process.execPath,['-e','setInterval(() => {}, 1000)'], {stdio:'ignore',windowsHide:true}).pid);
      writeFileSync('peer-ready.json',JSON.stringify(pids));
    } else {
      send({method:'item/completed',params:{threadId:'local-peer',turnId:id,item:{type:'agentMessage',id:'answer',text:'{"ready":true}'}}});
      setTimeout(() => send({method:'turn/completed',params:{...params,turn:{id,status:'completed'}}}),60);
    }
  } else if (m.method === 'turn/interrupt') {
    writeFileSync('interrupt.json',JSON.stringify(m.params));
    for(const timer of scheduled.get(m.params.turnId) ?? []) clearTimeout(timer);
    scheduled.delete(m.params.turnId);
    if (process.env.PEER_MODE === 'stubborn') continue;
    const params = {threadId:'local-peer',turn:{id:m.params.turnId,status:'interrupted'}};
    send({method:'turn/completed',params});
    setTimeout(() => send({method:'item/completed',params:{threadId:'local-peer',turnId:m.params.turnId,
      item:{type:'agentMessage',id:'late',text:'{"ready":false}'}}}),40);
  }
}
