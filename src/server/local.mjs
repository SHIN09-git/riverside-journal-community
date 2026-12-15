import { createHash } from 'node:crypto';
import { link, mkdir, readdir, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import { setImmediate as nextTurn, setTimeout as delay } from 'node:timers/promises';
import { root } from '../../scripts/build.mjs';

export const runtimeDir = path.resolve(process.env.RIVERSIDE_RUNTIME_DIR || path.join(root, 'runtime'));
const location = process.platform === 'win32' ? runtimeDir.toLowerCase() : runtimeDir;
export const instanceId = createHash('sha256').update(location).digest('hex').slice(0, 24);
export const defaultPort = 4318;

// A Windows reader can block renaming a populated directory. All producers for this
// hash have the same bytes. Publish complete files first and the readiness marker last.
export async function installImmutable(staging,destination,marker) {
  try {await rename(staging,destination);return true;}
  catch(error) {
    if(!['EEXIST','ENOTEMPTY','EPERM','EBUSY'].includes(error.code)) throw error;
  }
  try {await stat(path.join(destination,marker));return false;}
  catch(error) {if(error.code!=='ENOENT') throw error;}
  async function publish(relative) {
    const dest=path.join(destination,relative);
    await mkdir(path.dirname(dest),{recursive:true});
    try {await link(path.join(staging,relative),dest);}
    catch(error) {if(error.code!=='EEXIST') throw error;}
  }
  for(const entry of await readdir(staging,{recursive:true,withFileTypes:true})) {
    if(!entry.isFile()) continue;
    const relative=path.relative(staging,path.join(entry.parentPath,entry.name));
    if(relative!==marker) await publish(relative);
  }
  await publish(marker);
  return false;
}

export async function replaceSnapshot(staged, destination) {
  // A Windows reader can block the rename. Timer-only retries can repeatedly
  // wake on the same tick as a polling reader. Give pending file I/O (including
  // close) a chance to complete between retries, keeping the old backoff budget.
  let waitMs = 16;
  for (let attempt = 1; ; attempt++) {
    try { return await rename(staged, destination); }
    catch (error) {
      if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      if (attempt % 4 !== 0) {
        await nextTurn();
        continue;
      }
      if (waitMs > 256) throw error;
      await delay(waitMs);
      waitMs *= 2;
    }
  }
}
