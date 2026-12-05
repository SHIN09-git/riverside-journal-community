import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

// Large game schemas repeat object keys in both properties and required. Show the
// writer each field once; validation still uses the exact Zod schema in parseAuthorOutput.
function typeOutline(schema, names) {
  const {$ref,type,properties,required,additionalProperties,items,anyOf,oneOf,enum:values,const:literal,...limits}=schema;
  let text;
  if ($ref && names.has($ref)) text=names.get($ref);
  else if (Object.hasOwn(schema,'const')) text=JSON.stringify(literal);
  else if (values) text=values.map(value=>JSON.stringify(value)).join('|');
  else if (anyOf || oneOf) text=(oneOf?'oneOf':'anyOf')+'('+ (anyOf || oneOf).map(s=>typeOutline(s,names)).join(', ')+')';
  else if (type==='object' && properties && additionalProperties===false) {
    const fields=Object.entries(properties).map(([name,field])=>{
      const key=/^[A-Za-z_$][\w$]*$/.test(name)?name:JSON.stringify(name);
      return key+(required?.includes(name)?'':'?')+':'+typeOutline(field,names);
    });
    text='{'+fields.join(', ')+'}';
  } else if (type==='array' && items) text='Array<'+typeOutline(items,names)+'>';
  else if (typeof type==='string' && !['object','array'].includes(type)) text=type;
  // Leave unusual compound/dynamic schemas in standard form. The caller will
  // send the whole unmodified schema so any JSON pointers still resolve.
  else throw unsupportedOutline;
  return Object.keys(limits).length?text+' '+JSON.stringify(limits):text;
}

const unsupportedOutline=Symbol('unsupported schema outline');

export function authorPrompt(shape,prompt,format='outline') {
  const schema=z.toJSONSchema(shape,{reused:'ref'});
  const json=JSON.stringify(schema);
  const original=()=>prompt+'\n\n只返回一个符合下列 JSON Schema 的 JSON 对象，不用代码围栏，不调用工具。\n'+json;
  if(format==='json-schema' || json.length<8000) return original();
  const {$defs={},$schema,...body}=schema;
  const names=new Map(Object.keys($defs).map((key,i)=>['#/$defs/'+key,'T'+i]));
  try {
    const definitions=Object.entries($defs).map(([key,s])=>names.get('#/$defs/'+key)+' = '+typeOutline(s,names));
    return [prompt,'只返回根对象的 JSON。以下是同一份 JSON Schema 的字段表。对象仅含列出的字段，? 表示可省略。oneOf 恰选一个，anyOf 满足至少一个。类型后的花括号为校验条件，不写进结果。',
      '根对象 = '+typeOutline(body,names),...definitions].join('\n');
  } catch(error) {
    if(error!==unsupportedOutline) throw error;
    return original();
  }
}

export function saveAuthorPrompt(dir,prompt,{reviewAttempt} = {}) {
  return writeFile(path.join(dir,reviewAttempt?'review-'+reviewAttempt+'-prompt.txt':'prompt.txt'),prompt);
}

export function captureAuthorPartial(options,text) {
  if (typeof text !== 'string' || !text.trim()) return;
  return options?.capture?.({kind:'partial',text,complete:false});
}

export function trackAuthorPartial(options) {
  let last = '',at = 0,tail = Promise.resolve(),failure;
  return {
    record(text,force = false) {
      if (!options?.capture || typeof text !== 'string' || !text.trim()) return;
      const now = Date.now();
      if (text === last || !force && last && (text.length-last.length < 8192 || now-at < 5000)) return;
      last = text;
      at = now;
      tail = tail.then(async () => {
        try { await captureAuthorPartial(options,text); failure = undefined; }
        catch (error) { failure = error; }
      });
    },
    async drain() { await tail; if (failure) throw failure; }
  };
}

export async function parseAuthorOutput(dir,shape,text,options = {}) {
  const {reviewAttempt,repair,artifactKind,capture,onProposalKind} = options;
  const raw = typeof text === 'string' ? text : '';
  const file = reviewAttempt ? 'review-'+reviewAttempt+'.json' : artifactKind === 'patch' ? 'patch.json' : repair ? 'repair.json' : 'draft.json';
  await capture?.({kind:artifactKind ?? 'draft',text:raw,complete:true});
  await writeFile(path.join(dir,file),raw);
  let draft;
  try { draft = shape.parse(JSON.parse(raw)); }
  catch (error) { error.candidate = true; throw error; }
  if (draft.proposal?.kind) onProposalKind?.(draft.proposal.kind);
  return draft;
}
