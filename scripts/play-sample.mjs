// Run in the foreground. Do not inherit a configured author or an old player's runtime.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
for(const name of Object.keys(process.env))if(/^RIVERSIDE_/i.test(name)||/_API_KEY$/i.test(name))delete process.env[name];
Object.assign(process.env,{RIVERSIDE_PORT:'45103',RIVERSIDE_RUNTIME_DIR:path.join(root,'runtime-sample-013'),
  RIVERSIDE_AGENT:'mock',RIVERSIDE_AUTONOMY:'on',RIVERSIDE_MOCK_MS:'500'});
if(process.argv.length>2)throw Error('本机样例不接收外部作者参数。');
await import('../src/server/start.mjs');
