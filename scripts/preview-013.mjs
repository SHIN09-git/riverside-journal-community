// Source-only entry point. Do not reuse a player's author, profile or runtime.
import path from 'node:path';

const [mode, ...extra] = process.argv.slice(2);
if (!['build', 'sample'].includes(mode) || extra.length)
  throw Error('请选择 build 或 sample；本机预览不接收外部作者参数。');
// start.mjs parses process.argv again: keep only node and this script path.
process.argv.splice(2);
for (const key of Object.keys(process.env))
  if (/^RIVERSIDE_/i.test(key) || /_API_KEY$/i.test(key)) delete process.env[key];

process.env.RIVERSIDE_REBUILT_PREVIEW = '1';
const { buildClient, root } = await import('./build.mjs');
if (mode === 'build') {
  await buildClient();
} else {
  Object.assign(process.env, {
    RIVERSIDE_PORT: '45103',
    RIVERSIDE_RUNTIME_DIR: path.join(root, 'runtime-source-013'),
    RIVERSIDE_AGENT: 'mock',
    RIVERSIDE_AUTONOMY: 'on',
    RIVERSIDE_MOCK_MS: '500'
  });
  await import('../src/server/start.mjs');
}
