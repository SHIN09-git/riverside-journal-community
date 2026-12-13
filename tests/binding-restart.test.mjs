import test from 'node:test';
import assert from 'node:assert/strict';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';

for(const stage of ['before','after'])test('续备第三站，在登记'+(stage==='before'?'前':'后')+'断电，重启、入场前再重启和回档各只计一次',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'river-checkpoint-'));
 t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100}));
 const env={...process.env,RIVERSIDE_RUNTIME_DIR:dir,RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',
   RIVERSIDE_MOCK_MS:'10',RIVERSIDE_LOCAL_BINDING:'independent'};
 for(const checkpoint of [stage,'recover','arrive']){
   try{
     await promisify(execFile)(process.execPath,['--import','tsx','tests/fixtures/binding-restart.mjs',checkpoint],
       {env,windowsHide:true,timeout:30000});
     assert.notEqual(checkpoint,stage);
   }catch(e){
     if(checkpoint!==stage||e.code!==72)throw e;
   }
 }
});
