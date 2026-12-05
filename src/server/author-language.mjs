import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

// Saved authors and their usage ledgers were keyed by this value in v0.6.0.
export const languageProfileIdentity = 'zh-CN-simple-v1-8e97cd957219';
export const languageProfileVersion = 'zh-CN-host-v2';
const hash = createHash('sha256').update('').digest('hex');

export function recordLanguageProfile(dir) {
  writeFileSync(path.join(dir,'language-profile.json'),JSON.stringify({
    languageProfileVersion, hash, summary:'', additionalInstructionBytes:0, workspaceIdentity:languageProfileIdentity
  },null,2));
}
