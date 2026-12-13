import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { authorCli, sceneCli } from './author-cli.mjs';
import { checkAuthorAccount, openSceneStream } from './author-session.mjs';
import { authorConnectionFingerprint,authorRoute,authorTurnIdentity,capabilitiesFor,rememberAuthorCapabilities,snapshotAuthorSettings } from './author-settings.mjs';
import { localAuthorCommand, readLocalCommand, safeAuthorError } from './author-process.mjs';
import { authorTransportWriter } from './author-writer.mjs';
import { deepSeekConfig, deepSeekWriter } from './deepseek-author.mjs';
import { claudeConnection, claudeTransport } from './claude-author.mjs';
import { openAcpAuthor, openPiAuthor } from './rpc-authors.mjs';
import { t3Connection, t3EffortOption, t3ModelCapabilities, t3Transport } from './t3-author.mjs';
import { devinConnection, devinTransport } from './devin-author.mjs';
import { hostAuthorTransport } from './host-author.mjs';

const bins = {claude:'claude','claude-desktop':'claude','deepseek-via-claude':'claude',antigravity:'agy',
  'deepseek-harness':'dsh',pi:'pi',t3:'t3'};
const codex = id => id === 'codex' || id === 'codex-desktop';
const claude = id => ['claude','claude-desktop','deepseek-via-claude'].includes(id);
const lifecycle = [
  {route:'t3',adapterId:'t3-code',workMayOutliveHost:true,
    canRequestStop:()=>!!process.env.RIVERSIDE_T3_MCP_URL,
    open:async (dir,config)=>t3Transport(await commandFor(authorRoute(config.route)),dir,config,t3Connection())},
  {route:'devin',adapterId:'devin-cloud',workMayOutliveHost:true,
    canRequestStop:()=>true,
    open:async ()=>devinTransport(await devinConnection())}
];

export function authorLifecycle(route,adapterId) {
  return lifecycle.find(item=>item.route===route || item.adapterId===adapterId);
}

export async function reconcileAuthorRun(dir,config,run,options) {
  const adapter = authorLifecycle(run.route,run.adapterId);
  if (!adapter || !run.providerSessionId || !run.providerTurnId) return {state:'unknown'};
  const saved = config ?? snapshotAuthorSettings(undefined,adapter.route);
  if (saved.route!==adapter.route ||
    saved.connectionFingerprint && saved.connectionFingerprint!==authorConnectionFingerprint(adapter.route))
    throw Error('原作者的连接已更改。恢复原连接后再查询。');
  return (await adapter.open(dir,saved)).reconcileRun(run,options);
}

async function commandFor(route,env = process.env) {
  if (codex(route.id)) return authorCli();
  const override = env['RIVERSIDE_'+route.envPrefix+'_BIN'] || route.id === 'deepseek-via-claude' && env.RIVERSIDE_CLAUDE_BIN;
  const cli = await localAuthorCommand(override || bins[route.id],{...env},{desktopT3:route.id === 't3'});
  if (route.id === 'antigravity' && !override && process.platform === 'win32' && !path.isAbsolute(cli.exe) && env.LOCALAPPDATA) {
    const installed = path.join(env.LOCALAPPDATA,'agy','bin','agy.exe');
    if (existsSync(installed)) return {...cli,exe:installed};
  }
  return cli;
}

const modelEfforts = config => Object.keys(config.nativeEfforts ?? {});
const cliVersion = report => /\b\d+\.\d+\.\d+(?:[-+][\w.-]+)?\b/.exec(report.stdout+'\n'+report.stderr)?.[0] ?? null;

async function t3Capabilities(config,connection,runtimeVersion,signal) {
  const live = await t3ModelCapabilities(connection,config,signal);
  if (live) return {models:live,capabilitySource:'t3_runtime'};
  const registered = capabilitiesFor('t3');
  const models = registered?.runtimeVersion===runtimeVersion && registered.capabilitySource==='versioned_registration' ?
    (registered.models ?? []).filter(model=>model.providerId===config.providerId).map(model=>{
      const effortOptionId = t3EffortOption(config,model,runtimeVersion);
      return {...model,providerId:config.providerId,effortOptionId,supportedEfforts:effortOptionId?model.supportedEfforts:[]};
    }) : [];
  return {models,capabilitySource:models.length?'versioned_registration':null};
}

async function checkAntigravityAcp(cli,signal) {
  const {stdout,stderr} = await readLocalCommand(cli,['acp','--help'],{signal});
  if (!/Agent Client Protocol|ACP stdio/i.test(stdout+'\n'+stderr))
    throw Error('当前 Antigravity CLI 未列出 ACP 服务，请更新 agy。');
}

async function probeAntigravity(cli,config) {
  const signal = AbortSignal.timeout(15000);
  await checkAntigravityAcp(cli,signal);
  const dir = await mkdtemp(path.join(tmpdir(),'riverside-acp-'));
  try {
    const session = await openAcpAuthor(cli,dir,config,signal);
    try {
      authorTurnIdentity(config,'author',session.details);
      return capabilitiesFor(config.route);
    } finally { await session.close(); }
  } finally { await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100}); }
}

export async function probeAuthor(id = authorRoute().id,config = snapshotAuthorSettings(undefined,id)) {
  const route = authorRoute(id);
  const transport = route.transport;
  const before = capabilitiesFor(id);
  const local = {state:'installed',installed:true,authState:'unknown',runtimeVersion:null,transport,providerId:route.providerId,
    start:'unknown',semanticEvents:'unknown',partialArtifact:'unknown',schemaOutput:'unknown',cancelTurn:'unknown',
    resumeSession:'unknown',durableSession:'unknown',nativeCostLimit:'unknown'};
  const fail = (error,installed) => rememberAuthorCapabilities(id,{...local,installed,...(installed === false && {models:[]}),
    state:error.authorEvent === 'waiting_auth' ? 'login_required' : installed === false ? 'not_installed' : 'not_connected',
    authState:error.authorEvent === 'waiting_auth' ? 'login_required' : 'unknown',detail:safeAuthorError(error.message)});
  if (id === 'mock') return rememberAuthorCapabilities(id,{...local,state:'local_mock',authState:'ready',start:'supported'});
  if (id === 'host') return rememberAuthorCapabilities(id,{...local,state:'configured',start:'supported'});
  if (id === 'deepseek' || id === 'devin') {
    try {
      const connection = id === 'deepseek' ? await deepSeekConfig(process.env,config.model) : await devinConnection();
      return rememberAuthorCapabilities(id,{...local,state:'configured',endpointIdentity:connection.endpointIdentity,
        nativeCostLimit:id === 'devin' ? 'supported' : 'unknown',
        ...(id === 'deepseek' && {model:connection.model,models:[{id:connection.model,
          supportedEfforts:modelEfforts(connection),defaultEffort:null}],capabilitySource:'local_registry',resumeSession:'unsupported'})});
    } catch(error) { return fail(error,true); }
  }
  let cli;
  try {
    cli = await commandFor(route);
    const version = await readLocalCommand(cli,['--version']);
    local.runtimeVersion = cliVersion(version);
    local.runtimeVersion ??= before?.runtimeVersion ?? null;
    if (id === 't3') {
      const help = await readLocalCommand(cli,['thread','--help']);
      if (!['start','send','show'].every(subcommand => new RegExp('^\\s*'+subcommand+'\\s','m').test(help.stdout)))
        throw Error('当前 T3 未列出 thread start、send 和 show。');
      const connection = t3Connection();
      Object.assign(local,await t3Capabilities(config,connection,local.runtimeVersion,AbortSignal.timeout(5000)),{providerId:config.providerId});
      local.cancelTurn = connection.endpoint ? 'unknown' : 'unsupported';
      local.state = 'configured';
    } else if (claude(id)) {
      await claudeConnection(id);
      local.state = 'configured';
    } else if (id === 'antigravity') {
      Object.assign(local,await probeAntigravity(cli,config),{start:'supported'});
    } else if (id === 'deepseek-harness' && process.env.RIVERSIDE_DSH_VERSION && local.runtimeVersion !== process.env.RIVERSIDE_DSH_VERSION) {
      throw Error('DeepSeek Harness 版本与 RIVERSIDE_DSH_VERSION 不一致。');
    }
    return rememberAuthorCapabilities(id,{...local,detail:null,
      ...(local.runtimeVersion === before?.runtimeVersion && before?.state === 'connected' && {state:before.state,authState:before.authState})});
  } catch(error) {
    const installed = error.code === 'ENOENT' && error.syscall?.startsWith('spawn') ? false : cli ? true : null;
    if (id === 'antigravity' && installed === false)
      return fail(Error('找不到 Antigravity CLI（agy）。请安装 CLI，或用 RIVERSIDE_ANTIGRAVITY_BIN 指定 agy 的路径。'),false);
    return fail(error,installed);
  }
}

export async function checkConfiguredAuthor(config = snapshotAuthorSettings()) {
  if (codex(config.route)) return checkAuthorAccount(config);
  const probe = await probeAuthor(config.route,config);
  if (['not_installed','not_connected','login_required'].includes(probe.state))
    throw Error(probe.detail || '当前后台作者尚未配置。');
  return probe;
}

export async function openConfiguredAuthor(dir,config,signal,{meter,providerSessionId} = {}) {
  const route = authorRoute(config.route);
  if (config.connectionFingerprint && config.connectionFingerprint !== authorConnectionFingerprint(route))
    throw Object.assign(Error('原作者的连接配置已更改。请用当前作者设置继续保留的草稿。'),{code:'author_connection_changed'});
  if (config.route === 'mock') throw Error('本地模拟作者直接使用游戏测试稿。');
  if (config.route === 'host') return authorTransportWriter(config,hostAuthorTransport(config),meter);
  if (codex(config.route)) return openSceneStream(dir,await sceneCli(),signal,{meter,config,providerSessionId});
  if (config.route === 'deepseek') return deepSeekWriter(await deepSeekConfig(process.env,config.model),meter,fetch,config);
  const cli = bins[config.route] && await commandFor(route);
  let transport;
  if (claude(config.route)) {
    const connection = await claudeConnection(config.route);
    transport = claudeTransport({...cli,env:connection.env},dir,config,connection,{providerSessionId});
  } else if (config.route === 'deepseek-harness' || config.route === 'antigravity') {
    if (config.route === 'antigravity') await checkAntigravityAcp(cli,signal);
    if (config.route === 'deepseek-harness' && process.env.RIVERSIDE_DSH_VERSION &&
        (await probeAuthor(config.route,config)).runtimeVersion !== process.env.RIVERSIDE_DSH_VERSION)
      throw Error('DeepSeek Harness 版本与 RIVERSIDE_DSH_VERSION 不一致。');
    transport = await openAcpAuthor(cli,dir,config,signal,{providerSessionId});
  } else if (config.route === 'pi') transport = await openPiAuthor(cli,dir,config,signal,{providerSessionId});
  else if (config.route === 't3') {
    const connection = t3Connection();
    const runtimeVersion = cliVersion(await readLocalCommand(cli,['--version'],{signal}));
    const {models} = await t3Capabilities(config,connection,runtimeVersion,signal);
    transport = t3Transport(cli,dir,config,connection,{providerSessionId,models,runtimeVersion});
  }
  else if (config.route === 'devin') transport = devinTransport(await devinConnection(),{providerSessionId});
  else throw Error('该作者路径暂不可用。');
  return authorTransportWriter(config,transport,meter);
}

export const authorWorkspace = (runtime, target, language, config) =>
  path.join(runtime,'authors',target.worldId,target.branchId,language,config.fingerprint);
