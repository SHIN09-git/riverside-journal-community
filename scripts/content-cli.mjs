import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildDir } from './build.mjs';
import { packCandidate, publishBuilt, marketSource } from '../src/server/packages.mjs';

const [operation, ...args] = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
async function testedBuildId() {
  try {
    const port = Number(process.env.RIVERSIDE_PORT || 4318);
    const response = await fetch('http://127.0.0.1:' + port + '/api/health', {
      signal: AbortSignal.timeout(1000)
    });
    if (response.ok) {
      const health = await response.json();
      if (['M2', 'M3'].includes(health.stage) && /^riverside-m[23]-[a-f0-9]{16}$/.test(health.buildId))
        return health.buildId;
    }
  } catch {
    /* Offline packing uses the local candidate build. */
  }
  return JSON.parse(await readFile(path.join(buildDir, 'build.json'), 'utf8')).buildId;
}
try {
  if (operation === 'publish') {
    if (!args[0]) throw Error('用法：npm run publish-pack -- <已构建包目录>');
    console.log(JSON.stringify(await publishBuilt(args[0])));
  } else {
    const worldId = option('--world'),
      branchId = option('--branch');
    if (Boolean(worldId) !== Boolean(branchId)) throw Error('请同时指定 --world 和 --branch。');
    const target = worldId ? { worldId, branchId } : undefined;
    if (operation === 'market' && !target)
      throw Error(
        '用法：npm run deliver-market -- --world <worldId> --branch <branchId>。游戏暂停菜单也能向当前存档投递。'
      );
    const source = operation === 'market' ? marketSource : args[0];
    if (!source) throw Error('用法：npm run pack -- <候选包目录> [--world <worldId> --branch <branchId>]');
    const built = await packCandidate(source, target, await testedBuildId());
    console.log(operation === 'market' ? JSON.stringify(await publishBuilt(built)) : built);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
