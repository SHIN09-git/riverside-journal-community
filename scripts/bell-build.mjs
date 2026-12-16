// Build only this slice. Do not touch the 0.13 entry or its pinned player files.
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=join(root,'output','bell-player');
const sha=(d,format='hex')=>createHash('sha256').update(d).digest(format);
const files=['bell.html','scripts/bell-build.mjs',...(await readdir(join(root,'src/bell'),{recursive:true})).filter(x=>/\.(?:ts|css|json)$/.test(x)).map(x=>'src/bell/'+x.replaceAll('\\','/'))].sort();
const text=async name=>(await readFile(join(root,name),'utf8')).replaceAll('\r\n','\n');
const hashes=Object.fromEntries(await Promise.all(files.map(async f=>[f,sha(await text(f))])));
const id=sha(JSON.stringify(hashes));
const script=(await build({absWorkingDir:root,entryPoints:['src/bell/client/main.ts'],bundle:true,platform:'browser',write:false,target:'es2022',charset:'utf8',format:'iife',minify:true,legalComments:'none',define:{__BELL_BUILD__:JSON.stringify(id)}})).outputFiles[0].text;
const style=await text('src/bell/client/style.css');
if (/<\/script/i.test(script)||/<\/style/i.test(style)) throw Error('unsafe inline delimiter');
const html=(await text('bell.html')).replace(/<link rel="stylesheet"[^>]+>/,()=>'<style>'+style+'</style>')
  .replace(/<script type="module"[^>]+><\/script>/,()=>'<script>'+script+'</script>')
  .replace('<meta charset="UTF-8">','<meta charset="UTF-8">\n  <meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'; img-src data:; style-src \'unsafe-inline\'; script-src \'sha256-'+sha(script,'base64')+'\'; connect-src \'none\'">');
await mkdir(output,{recursive:true});
await writeFile(join(output,'bell.html'),html);
await writeFile(join(root,'output','bell-manifest.json'),JSON.stringify({buildHash:id,packageSha256:sha(html),hashes},null,2)+'\n');
console.log('Bell local •',Buffer.byteLength(html),'B • SHA256',sha(html));
