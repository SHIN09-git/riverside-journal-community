import {createHash,randomUUID} from 'node:crypto';
import {cp,link,mkdir,mkdtemp,readFile,readdir,rename,rm,unlink,writeFile} from 'node:fs/promises';
import {runtimeDir,installImmutable} from './local.mjs';
import path from 'node:path';
// A move carries this file. Another install at the same address gets a new identity.
export async function installationId(dir=runtimeDir){
  await mkdir(dir,{recursive:true});
  const file=path.join(dir,'installation-id');
  const read=async()=>{
    const id=(await readFile(file,'utf8')).trim();
    if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))throw Error('安装编号已损坏，请恢复原运行目录。');
    return id;
  };
  try{return await read();}catch(e){if(e.code!=='ENOENT')throw e;}
  const candidate=file+'-'+randomUUID();
  await writeFile(candidate,randomUUID(),{flag:'wx',flush:true});
  try{await link(candidate,file);}catch(e){if(e.code!=='EEXIST')throw e;}finally{await unlink(candidate);}
  return read();
}
// Same byte ordering and digest as scripts/build.mjs. Detect missing resources,
// not just an empty directory containing a copied build.json.
export async function intact(dir,id){
  try{
    const {saveVersion,buildId}=JSON.parse(await readFile(path.join(dir,'build.json'),'utf8'));
    if(buildId!==id)return false;
    const entries=await readdir(dir,{recursive:true,withFileTypes:true});
    const files=entries.filter(d=>d.isFile()).map(d=>path.relative(dir,path.join(d.parentPath,d.name)).split(path.sep).join('/')).sort();
    if(!files.includes('index.html')||entries.some(e=>e.isSymbolicLink()))return false;
    const digest=createHash('sha256').update(JSON.stringify({saveVersion}));
    for(const f of files)if(f!=='build.json')digest.update(JSON.stringify([f,createHash('sha256').update(await readFile(path.join(dir,f))).digest('hex')]));
    return id==='riverside-m3-'+digest.digest('hex').slice(0,16);
  }catch(e){if(e.code==='ENOENT'||e instanceof SyntaxError)return false;throw e;}
}
export async function ensureClient(origin,active,id){
  if(await intact(active,id))return;
  if(!await intact(origin,id))throw Error('安装中的客户端文件不全。请恢复完整安装包或重新构建。');
  const staging=await mkdtemp(path.join(path.dirname(active),'.staging-'));
  try{
    await cp(origin,staging,{recursive:true});
    if(!await intact(staging,id))throw Error('暂存客户端缺少文件。');
    if(await intact(active,id))return;
    try{await rename(active,active+'.incomplete-'+randomUUID());}catch(e){if(e.code!=='ENOENT')throw e;}
    await installImmutable(staging,active,'build.json');
    if(!await intact(active,id))throw Error('客户端缓存无法恢复。');
  }finally{await rm(staging,{recursive:true,force:true});}
}
