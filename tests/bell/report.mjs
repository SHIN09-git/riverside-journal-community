import path from 'node:path';
import fs from 'node:fs';
import {inputArgs,review} from './score.mjs';
const options=inputArgs(),dir=path.resolve(options.evidence||'output/bell-evidence');
const report=review(dir,options.contract);
const output=JSON.stringify(report,null,2)+'\n';
fs.writeFileSync(path.join(dir,'score.json'),output);
for(const k of report.checks)console.log(k.id,k.got+'/'+k.max,k.status,k.channel,k.source,k.reason||'');
console.log('Score:',report.score+'/'+report.max,'ready:',report.ready,'hardFailures:',report.hardFailures.join(',')||'none',
  'untested or blocked:',report.missing.join(',')||'none');
if(!report.ready)process.exitCode=2;
