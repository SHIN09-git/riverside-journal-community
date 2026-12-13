import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { runtimeDir } from './local.mjs';
import { localAuthorCommand } from './author-process.mjs';
import {codexHome,preferCurrentCodex} from './codex-install.mjs';

async function cliSettings(env) {
  const config = await readFile(
    path.join(env.CODEX_HOME || path.join(homedir(), '.codex'), 'config.toml'),
    'utf8'
  ).catch(() => '');
  const tools = [...config.matchAll(/^\[mcp_servers\.([\w-]+)\]\s*$/gm)].flatMap((m) => [
    '-c',
    'mcp_servers.' + m[1] + '.enabled=false'
  ]);
  for (const [, name] of config.matchAll(/^\[plugins\."([\w@.-]+)"\]\s*$/gm)) {
    tools.push('-c', 'plugins."' + name + '".enabled=false');
  }
  return { model:process.env.RIVERSIDE_CODEX_MODEL,tools };
}
export async function authorCli() {
  const env = { ...process.env };
  const profile=codexHome();
  if (profile) env.CODEX_HOME=profile;
  const pkg = path.join(runtimeDir, 'author-cli', 'node_modules', '@openai', 'codex', 'package.json');
  let bin = process.env.RIVERSIDE_CODEX_BIN;
  if (!bin && existsSync(pkg)) {
    const { bin: entry } = JSON.parse(await readFile(pkg, 'utf8'));
    bin = path.resolve(path.dirname(pkg), typeof entry === 'string' ? entry : entry.codex);
  }
  bin ||= process.platform === 'win32' ? 'codex.exe' : 'codex';
  const cli=await localAuthorCommand(bin,env);
  if (process.platform==='win32' && bin==='codex.exe') cli.exe=await preferCurrentCodex(cli.exe,env);
  return { ...cli, ...(await cliSettings(env)) };
}
export async function sceneCli() {
  const cli = await authorCli();
  // Preserve the user's official login and isolate this game's subscription route.
  const http = process.env.RIVERSIDE_CODEX_TRANSPORT !== 'websocket';
  const unusedFeatures=['plugins','shell_tool','skill_search','multi_agent','memories'];
  cli.tools = [...cli.tools,...unusedFeatures.flatMap(feature=>['-c','features.'+feature+'=false']),
    '-c','project_doc_max_bytes=0','-c','web_search="disabled"','-c', 'model_provider="riverside_subscription"',
    '-c', 'model_providers.riverside_subscription.name="OpenAI"',
    '-c', 'model_providers.riverside_subscription.requires_openai_auth=true',
    '-c', 'model_providers.riverside_subscription.supports_websockets='+!http];
  for (const key of ['OPENAI_API_KEY','CODEX_API_KEY','OPENAI_BASE_URL']) delete cli.env[key];
  return cli;
}
