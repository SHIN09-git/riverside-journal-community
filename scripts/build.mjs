import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
// The source-review launcher opts in. Never have Vite empty the archived player's build/.
export const buildDir = path.join(root, process.env.RIVERSIDE_REBUILT_PREVIEW === '1' ? 'build-source' : 'build');

export async function authorRuntimeRevision() {
  const hash=createHash('sha256');
  for(const relative of ['src/server','src/contracts','src/world','content/authoring','content/seed','content/presentation']) {
    const dir=path.join(root,relative), names=await readdir(dir,{recursive:true,withFileTypes:true});
    const files=names.filter(f=>f.isFile()).map(f=>path.join(f.parentPath,f.name)).sort();
    for(const file of files) {
      hash.update(path.relative(root,file).split(path.sep).join('/')+'\0');
      hash.update(createHash('sha256').update(await readFile(file)).digest());
    }
  }
  return hash.digest('hex');
}

async function verifySampledAudio() {
  const manifest=JSON.parse(await readFile(path.join(root,'content/presentation/sound-v1.json'),'utf8'));
  const dir=path.join(root,'src/client/assets/sfx');
  const files=(await readdir(dir)).filter(name=>name.endsWith('.wav')).sort();
  const declared=manifest.map(asset=>asset.file).sort();
  if(JSON.stringify(files)!==JSON.stringify(declared) || new Set(manifest.map(asset=>asset.id)).size!==manifest.length)
    throw Error('采样音效文件与共享清单不匹配。');
  await Promise.all(manifest.map(async asset=>{
    const bytes=await readFile(path.join(dir,asset.file));
    if(!Number.isInteger(asset.version) || asset.version<1 || bytes.length!==asset.sizeBytes ||
      bytes.toString('ascii',0,4)!=='RIFF' || bytes.toString('ascii',8,12)!=='WAVE' ||
      createHash('sha256').update(bytes).digest('hex')!==asset.contentHash)
      throw Error('采样音效校验失败：'+asset.id+' v'+asset.version);
  }));
}

export async function buildClient() {
  await verifySampledAudio();
  const { build } = await import('vite');
  await build({ root, build: { outDir: buildDir } });
  const names = await readdir(buildDir, { recursive: true, withFileTypes: true });
  const files = names
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(buildDir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')
    )
    .sort();
  const saveVersion = 2;
  const hash = createHash('sha256').update(JSON.stringify({ saveVersion }));
  for (const name of files) {
    const digest = createHash('sha256')
      .update(await readFile(path.join(buildDir, name)))
      .digest('hex');
    hash.update(JSON.stringify([name, digest]));
  }
  const buildId = 'riverside-m3-' + hash.digest('hex').slice(0, 16);
  await writeFile(path.join(buildDir, 'build.json'), JSON.stringify({ buildId, saveVersion }));
  console.log('基础构建 ' + buildId);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildClient();
