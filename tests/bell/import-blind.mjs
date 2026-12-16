// Transcribe an existing independent, root-verified receipt, never manufacture
// a grade from an automatic run. This utility is not part of the player.
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {inputArgs,reference,reviewFile,checkRecord} from './score.mjs';
const options=inputArgs(),base=path.resolve(options.evidence||'output/bell-evidence');
const json=file=>JSON.parse(fs.readFileSync(path.join(base,file),'utf8'));
const run=json('run.json'),receipt=reference(base,'independent/receipt.json');
assert.equal(receipt.sha256,options.sha256,'Pin the receipt just inspected by the root reviewer.');
const r=json(receipt.path);
for(const check of reviewFile(options.contract).checks.filter(c=>c.type==='BLIND')){
  const section=r.checks[check.id];assert.ok(section,'Missing receipt section: '+check.id);
  const row={id:check.id,kind:r.kind,contract:r.contract,candidateCommit:r.candidateCommit,packageSha256:r.packageSha256,
    status:section.status,beganAt:r.beganAt,finishedAt:r.finishedAt,environment:r.environment,
    authorProvider:r.authorProvider,checkerRole:'independent-agent',reviewerId:r.reviewerId,
    reviewerReceipt:receipt,method:section.method,assertions:section.assertions,artifactRefs:section.artifactRefs};
  if(row.status==='pass')checkRecord(row,check,run,base);
  fs.writeFileSync(path.join(base,check.file),JSON.stringify(row,null,2)+'\n');
  console.log(row.id,section.status);
}
