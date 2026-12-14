// Standalone offline build of the same opt-in gameplay. No remote fonts or assets.
import {build} from 'esbuild';
import {writeFile,mkdir,readFile} from 'node:fs/promises';
import path from 'node:path';
const out=path.resolve(process.argv[2]??'output/worlds/跨海路书.html');
await mkdir(path.dirname(out),{recursive:true});
const compiled=await build({stdin:{contents:"import {openDemo} from './src/client/world-lab.ts'; openDemo().catch(e=>{document.querySelector('main').textContent='路书未打开：'+e.message})",
  resolveDir:process.cwd(),loader:'ts'},bundle:true,minify:true,write:false,format:'iife',platform:'browser',target:['es2022'],legalComments:'inline'});
const credits=await Promise.all(['LICENSE','node_modules/zod/LICENSE'].map(p=>readFile(p,'utf8')));
const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>无名旅人 · 跨海路书</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src blob:">
<style>html,body{margin:0;background:#24182c;color:#f6e7cf;font-family:"Microsoft YaHei UI","PingFang SC",system-ui,sans-serif}button,input{font:inherit}main{padding:16px}</style></head>
<body><main aria-live="polite"></main><script>${compiled.outputFiles[0].text.replace(/<\\\/script/gi,'<\\\\/script')}</script>
<!-- Legal notices
${credits.join('\n').replaceAll('--','–')}
--></body></html>`;
await writeFile(out,html);
console.log(out,Buffer.byteLength(html));

