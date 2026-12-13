type Model={id:string;providerId?:string;supportedEfforts?:string[];defaultEffort?:string};
type Profile={route:string;providerId:string;model:string;phase:string;effort:string;preference?:string};
type Settings={route:string;preference:string;profiles:Profile[];models?:Record<string,string|null>;
  routes:{id:string;label:string;providerId:string}[];
  capabilities:Record<string,{state:string;models?:Model[];runtimeVersion?:string;authState?:string}>};

async function settingsRequest(path:string,data?:unknown) {
  const response=await fetch('/api/author/'+path,data===undefined?{cache:'no-store'}:
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!response.ok) throw Error((await response.text()).slice(0,240));
  return response.json();
}
function select(label:string,parent:HTMLElement) {
  const field=document.createElement('label'),input=document.createElement('select');
  field.append(label,input);parent.append(field);return input;
}
function options(input:HTMLSelectElement,entries:string[][],selected?:string) {
  input.replaceChildren(...entries.map(([id,name])=>new Option(name,id,false,id===selected)));
}
export function mountAuthorSettings(details:HTMLDetailsElement) {
  if(details.dataset.bound) return;
  details.dataset.bound='true';
  details.addEventListener('toggle',async()=>{
    if(!details.open) return;
    const box=details.querySelector('div')!;
    if(box.dataset.loaded) return;
    box.dataset.loaded='true';
    try {
      let config:Settings=await settingsRequest('settings');
      const route=select('作者',box),preference=select('制作偏好',box),phase=select('阶段',box),model=select('模型',box),effort=select('思考程度',box);
      const status=document.createElement('p'),probe=document.createElement('button'),save=document.createElement('button');
      probe.textContent='检查本机接入';save.textContent='保存以后任务的设置';
      probe.className='action';save.className='action primary';
      const controls=document.createElement('div');
      controls.className='generation-controls';controls.append(probe,save);
      status.setAttribute('role','status');box.append(status,controls);
      options(route,config.routes.map(r=>[r.id,r.label]),config.route);
      options(preference,[['fast','尽快可玩'],['balanced','平衡'],['careful','精心设计']],config.preference);
      options(phase,[['author','写首稿'],['prepare','准备'],['repair','修稿'],['review','复核']],'author');
      function efforts() {
        const m=config.capabilities[route.value]?.models?.find(m=>m.id===model.value);
        const p=config.profiles.find(p=>p.route===route.value && p.model===model.value && p.phase===phase.value && (!p.preference || p.preference===preference.value));
        options(effort,[['','渠道默认'],...(m?.supportedEfforts ?? []).map(id=>[id,id])],p?.effort);
      }
      function models() {
        const caps=config.capabilities[route.value],models=caps?.models ?? [];
        const saved=config.profiles.find(p=>p.route===route.value && p.phase===phase.value && (!p.preference || p.preference===preference.value));
        options(model,[['','渠道默认'],...models.map(m=>[m.id,m.id])],config.models?.[route.value] ?? saved?.model);
        status.textContent=models.length?'已登记 '+models.length+' 个模型。'+(caps.runtimeVersion ?? ''):'还没有取得该渠道的模型和档位。';
        efforts();
      }
      models();route.onchange=phase.onchange=preference.onchange=models;model.onchange=efforts;
      probe.onclick=async()=>{
        probe.disabled=true;
        try {await settingsRequest('probe',{route:route.value});config=await settingsRequest('settings');models();}
        catch(e){status.textContent=String(e);}finally{probe.disabled=false;}
      };
      save.onclick=async()=>{
        save.disabled=true;
        try {
          const entry=config.routes.find(r=>r.id===route.value)!;
          const profiles=config.profiles.filter(p=>!(p.route===route.value && p.model===model.value && p.phase===phase.value && p.preference===preference.value));
          const provider=config.capabilities[route.value]?.models?.find(m=>m.id===model.value)?.providerId ?? entry.providerId;
          if(model.value && effort.value) profiles.push({route:route.value,providerId:provider,model:model.value,phase:phase.value,
            effort:effort.value,preference:preference.value});
          config=await settingsRequest('settings',{route:route.value,preference:preference.value,profiles,models:{[route.value]:model.value || null}});
          status.textContent='已保存。下一份新任务采用这组设置。';
        } catch(e){status.textContent=String(e);} finally{save.disabled=false;}
      };
    } catch(e){box.textContent='未能读取作者设置。'+String(e);delete box.dataset.loaded;}
  });
}
