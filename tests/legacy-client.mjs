import {readFile} from 'node:fs/promises';
import path from 'node:path';

export async function legacyClient() {
  const dir=process.env.RIVERSIDE_LEGACY_CLIENT;
  if (!dir) throw Error('此项历史浏览器测试需要原 v0.1 测试构建。请用 RIVERSIDE_LEGACY_CLIENT 指定目录。');
  const manifest=JSON.parse(await readFile(path.join(dir,'build.json'),'utf8'));
  if (manifest.buildId!=='riverside-m3-6bb25698a89dd3fc') throw Error('旧客户端版本与回归样本不符。');
  return dir;
}
export function serveLegacyClient(page, directory) {
  const types = {'.html':'text/html; charset=utf-8','.json':'application/json','.js':'text/javascript',
    '.css':'text/css','.webp':'image/webp','.png':'image/png'};
  return page.route('**/*',async route => {
    const name = new URL(route.request().url()).pathname.slice(1) || 'index.html';
    if (!/^(?:index\.html|build\.json|assets\/[\w.-]+)$/.test(name)) return route.fallback();
    await route.fulfill({body:await readFile(path.join(directory,name)),contentType:types[path.extname(name)]});
  });
}
