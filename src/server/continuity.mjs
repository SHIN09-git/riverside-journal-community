import path from 'node:path';
import {appendFile,mkdir} from 'node:fs/promises';
import {readingMark} from '../contracts/continuity.ts';
import {runtimeDir} from './local.mjs';
import {processRunId} from './generation-timing.mjs';

// Client readings cannot trigger writing, settlement or promotion.
export async function receiveMark(raw) {
  const mark=readingMark.parse(raw);
  const dir=path.join(runtimeDir,'continuity',mark.worldId);
  const row={...mark,receivedAt:Date.now(),receivedTick:performance.now(),server:processRunId,serverOrigin:performance.timeOrigin};
  await mkdir(dir,{recursive:true});
  await appendFile(path.join(dir,mark.branchId+'.jsonl'),JSON.stringify(row)+'\n');
}
