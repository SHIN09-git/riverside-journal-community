import {createHash} from 'node:crypto';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import path from 'node:path';

// Keep every revision of the game text, including partial results that were
// superseded. Account profiles and process logs live outside this directory.
export async function archiveAuthorArtifacts(jobDir,destination) {
  const files=await readdir(jobDir,{withFileTypes:true,recursive:true});
  const archived=[];
  for(const entry of files) {
    if(!entry.isFile()) continue;
    const source=path.join(entry.parentPath,entry.name);
    const relative=path.relative(jobDir,source).split(path.sep).join('/');
    const jobFile=/^(?:(?:request|draft|patch|repair|language-profile|review-[\da-f-]+)\.json|(?:prompt|review-[\da-f-]+-prompt)\.txt)$/.test(relative);
    const attemptFile=/^attempt-[\da-f-]+\/(?:(?:draft|merged-draft)-\d+\.json|(?:patch|validation)-[\da-f-]+\.json|(?:partial|recovered)-[\da-f-]+\.txt)$/.test(relative);
    if(!jobFile && !attemptFile) continue;
    const target=path.join(destination,relative);
    await mkdir(path.dirname(target),{recursive:true});
    const bytes=await readFile(source);
    await writeFile(target,bytes);
    archived.push({path:relative,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
  }
  return archived.sort((a,b)=>a.path.localeCompare(b.path));
}
