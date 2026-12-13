import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { replaceSnapshot, runtimeDir } from './local.mjs';
import {codexHome} from './codex-install.mjs';

const routes = [
  ['codex', 'Codex 订阅 / CLI', 'codex-app-server', 'app_server', 'openai', 'chatgpt_subscription', 'CODEX'],
  ['codex-desktop', 'Codex 桌面桥接', 'codex-desktop-bridge', 'app_server', 'openai', 'chatgpt_subscription', 'CODEX', true],
  ['deepseek', 'DeepSeek HTTP', 'deepseek-http', 'https', 'deepseek', 'api_key', 'DEEPSEEK'],
  ['claude', 'Claude Code', 'claude-official', 'print_stream_json', 'anthropic', 'claude_official', 'CLAUDE'],
  ['claude-desktop', 'Claude Code 桌面桥接', 'claude-desktop-bridge', 'print_stream_json', 'anthropic', 'claude_official', 'CLAUDE', true],
  ['antigravity', 'Google Antigravity', 'antigravity', 'acp', 'google', 'harness_auth', 'ANTIGRAVITY'],
  ['deepseek-harness', 'DeepSeek Harness', 'deepseek-harness', 'acp', 'deepseek', 'harness_acp_auth', 'DSH'],
  ['pi', 'Pi', 'pi', 'rpc', 'provider_selected', 'provider_selected', 'PI'],
  ['t3', 'T3 Code', 't3-code', 'thread_cli', 'provider_selected', 'provider_selected', 'T3'],
  ['devin', 'Devin', 'devin-cloud', 'rest_v3', 'cognition', 'organization_api', 'DEVIN'],
  ['deepseek-via-claude', 'DeepSeek 经 Claude Code（实验）', 'deepseek-via-claude', 'print_stream_json', 'deepseek', 'third_party_gateway', 'CLAUDE_DEEPSEEK', false, true],
  ['host', '当前启动会话', 'host-session', 'local', 'host', 'launching_session', 'HOST'],
  ['mock', '本地模拟作者', 'mock', 'local', 'fixture', 'none', 'MOCK']
].map(([id, label, adapterId, transport, providerId, billingRoute, envPrefix, bridge = false, experimental = false]) =>
  Object.freeze({ id, label, adapterId, transport, providerId, billingRoute, envPrefix, bridge, experimental }));

export const authorPhase = options => options?.reviewAttempt ? 'review' : options?.repair ? 'repair' : 'author';
export const authorPreference = z.enum(['fast','balanced','careful']);
const phase = z.enum(['prepare','author','repair','review']);
const settingId = z.string().regex(/^[\w./:-]{1,160}$/);
const routeId = z.enum(routes.map(route => route.id));
const launchShape = z.strictObject({ route:routeId, model:settingId.nullable().default(null),
  effort:settingId.nullable().default(null), host:settingId.optional(), worker:settingId.optional() });
const profile = z.strictObject({ route:routeId, providerId:settingId, model:settingId, phase, effort:settingId,
  preference:authorPreference.optional() });
const settingsShape = z.strictObject({ route:routeId.optional(), preference:authorPreference.optional(),
  models:z.partialRecord(routeId,settingId.nullable()).optional(), profiles:z.array(profile).max(80).optional(),
  allowDefaultFallback:z.boolean().optional() });
const nativeModel = z.object({ id:settingId, providerId:settingId.optional(), effortOptionId:settingId.nullable().optional(),
  supportedEfforts:z.array(settingId).nullable(), defaultEffort:settingId.nullable() });
const registeredCapabilities = z.partialRecord(routeId,z.object({ source:z.string().min(1).max(320),
  runtimeVersion:z.string().min(1).max(160), models:z.array(nativeModel).max(100) }));

export const agentKind = process.env.RIVERSIDE_AGENT || null;
const settingsPath = path.join(runtimeDir,'author-settings.json');
function readJson(file) {
  try { return JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
let choices = settingsShape.parse(readJson(settingsPath) ?? {});
let selectedRoute = agentKind;
let launchAuthor = null;
let updateTail = Promise.resolve();
const capabilities = new Map();

export function authorRoute(id = selectedRoute) {
  if (!id) throw Error('请让当前 Agent 用 --author 指明启动作者。');
  const route = routes.find(route => route.id === id);
  if (!route) throw Error('未知的后台作者：' + id);
  return route;
}

function validateLaunchAuthor(value) {
  const launch = launchShape.parse(value);
  if (launch.route === 'host' && !launch.host) throw Error('使用 host 作者时，请用 --host 指明当前 Agent 工具。');
  if (launch.route === 'host' && !launch.worker) throw Error('使用 host 作者时，请用 --worker 提供当前聊天的唯一编号。');
  if ((launch.host || launch.worker) && launch.route !== 'host') throw Error('--host 和 --worker 仅适用于 host 作者。');
  return launch;
}

export function parseLaunchAuthor(args = process.argv.slice(2), env = process.env) {
  const { values } = parseArgs({ args, options:{
    author:{type:'string'}, model:{type:'string'}, effort:{type:'string'}, host:{type:'string'}, worker:{type:'string'}
  } });
  const id = values.author ?? env.RIVERSIDE_AGENT;
  if (!id) throw Error('请让当前 Agent 用 --author 指明启动作者。');
  const route = authorRoute(id);
  const prefix = 'RIVERSIDE_' + route.envPrefix + '_';
  return validateLaunchAuthor({route:id, model:values.model ?? (env[prefix+'MODEL'] || null),
    effort:values.effort ?? (env[prefix+'EFFORT'] || null),
    host:values.host ?? (id === 'host' ? env.RIVERSIDE_HOST_PROVIDER || undefined : undefined),
    worker:values.worker ?? (id === 'host' ? env.RIVERSIDE_HOST_WORKER || undefined : undefined)});
}

function updateSettings(update) {
  const result = updateTail.then(update);
  updateTail = result.catch(() => {});
  return result;
}

export function selectLaunchAuthor(input, check) {
  const launch = validateLaunchAuthor(input);
  return updateSettings(async () => {
    if (check) await check(snapshotAuthorSettings(undefined,launch.route,launch));
    launchAuthor = launch;
    selectedRoute = launch.route;
  });
}

export function rememberAuthorCapabilities(id, info) {
  const before = capabilities.get(id);
  const connectionFingerprint = authorConnectionFingerprint(id);
  if (before?.connectionFingerprint !== connectionFingerprint ||
    before?.runtimeVersion && info.runtimeVersion && before.runtimeVersion !== info.runtimeVersion) capabilities.delete(id);
  const value = { ...capabilities.get(id), ...info, connectionFingerprint, checkedAt:new Date().toISOString() };
  capabilities.set(id,value);
  return value;
}

export function capabilitiesFor(id) {
  const cached = capabilities.get(id);
  const actual = cached?.connectionFingerprint===authorConnectionFingerprint(id) ? cached : undefined;
  const file = process.env.RIVERSIDE_AUTHOR_CAPABILITIES;
  const configured = file && registeredCapabilities.parse(readJson(file) ?? {})[id];
  if (!configured || actual?.runtimeVersion && actual.runtimeVersion !== configured.runtimeVersion || actual?.models?.length)
    return actual;
  return { ...actual, ...configured, capabilitySource:'versioned_registration' };
}

export function authorSettings() {
  const launch = launchAuthor && {route:launchAuthor.route,model:launchAuthor.model,effort:launchAuthor.effort,host:launchAuthor.host};
  return { route:selectedRoute, launchAuthor:launch, preference:choices.preference ?? 'balanced', models:choices.models ?? {},profiles:choices.profiles ?? [],
    allowDefaultFallback:choices.allowDefaultFallback ?? false,
    routes:routes.filter(route => route.id === 'mock' ? selectedRoute === 'mock' : route.id !== 'host' || selectedRoute === 'host')
      .map(({envPrefix,...route}) => route),
    capabilities:Object.fromEntries(routes.flatMap(({id}) => {
      const value = capabilitiesFor(id);
      return value ? [[id,value]] : [];
    })) };
}

export function saveAuthorSettings(input) {
  const change = settingsShape.parse(input);
  return updateSettings(async () => {
    const nextRoute = change.route ?? selectedRoute;
    if (change.route && (selectedRoute === 'mock') !== (nextRoute === 'mock'))
      throw Error('切换本地模拟和正式作者需要重新启动游戏。');
    if (nextRoute === 'host' && selectedRoute !== 'host')
      throw Error('请让当前 Agent 从启动入口接入作者。');
    for (const entry of change.profiles ?? []) {
      const existing = choices.profiles?.find(saved => JSON.stringify(saved) === JSON.stringify(entry));
      if (existing) continue;
      const caps = capabilitiesFor(entry.route);
      const model = caps?.models?.find(model => model.id === entry.model && (model.providerId ?? caps.providerId ?? authorRoute(entry.route).providerId) === entry.providerId);
      if (!model?.supportedEfforts?.includes(entry.effort))
        throw Error(`当前能力记录未显示 ${entry.model} 支持 ${entry.effort}。请选择已列出的档位或使用默认设置。`);
    }
    for (const [id,model] of Object.entries(change.models ?? {})) {
      if (model && model !== choices.models?.[id] && !capabilitiesFor(id)?.models?.some(item => item.id === model))
        throw Error('当前作者未列出模型 '+model+'。');
    }
    const next = { ...choices, ...change, models:{ ...choices.models,...change.models } };
    await mkdir(runtimeDir,{recursive:true});
    const temp = settingsPath + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temp,JSON.stringify(next,null,2)+'\n',{flush:true});
      await replaceSnapshot(temp,settingsPath);
    } finally { await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
    choices = next;
    if (nextRoute !== 'host' && (change.route || change.models || change.profiles || change.allowDefaultFallback !== undefined)) {
      launchAuthor = null;
      selectedRoute = nextRoute;
    }
    return authorSettings();
  });
}

export const identityHash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,24);

function registrySelection(id,env) {
  const service = id === 'deepseek' ? 'deepseek' : id === 'deepseek-via-claude' ? env.RIVERSIDE_CLAUDE_DEEPSEEK_SERVICE_ID :
    id === 'devin' ? env.RIVERSIDE_DEVIN_SERVICE_ID : ['claude','claude-desktop'].includes(id) && env.RIVERSIDE_CLAUDE_SERVICE_ID;
  if (!service) return {};
  const file = env.RIVERSIDE_AI_REGISTRY || path.join(homedir(),'.config','ai','api-registry.json');
  try {
    const entry = readJson(file)?.apis?.[service];
    return {service,file,model:entry?.model ?? null,endpoint:entry?.baseUrl ?? null,reasoning:entry?.reasoning ?? null,
      keyEnv:entry?.keyEnv ?? null,backupKeyEnv:entry?.backupKeyEnv ?? null};
  } catch { return {service,file,invalid:true}; }
}

export function authorConnectionFingerprint(route,env = process.env) {
  const {id,envPrefix} = typeof route === 'string' ? authorRoute(route) : route;
  const prefix = 'RIVERSIDE_'+envPrefix+'_';
  let connection;
  if (id.startsWith('codex')) connection = [codexHome(env),env.RIVERSIDE_CODEX_TRANSPORT];
  else if (id.startsWith('claude')) connection = [env.RIVERSIDE_CLAUDE_AUTH,env.CLAUDE_CONFIG_DIR];
  else if (id === 't3') connection = [env.RIVERSIDE_T3_PROJECT,env.RIVERSIDE_T3_MCP_URL,env.T3CODE_HOME];
  else if (id === 'devin') connection = [env.RIVERSIDE_DEVIN_ORG_ID,env.RIVERSIDE_DEVIN_MAX_ACU,env.RIVERSIDE_DEVIN_ATTACHMENT_ORIGINS];
  else if (id === 'deepseek-harness') connection = [env.RIVERSIDE_DSH_VERSION];
  return identityHash({id,connection,executable:env[prefix+'BIN'],registry:registrySelection(id,env),provider:env[prefix+'PROVIDER']});
}

export function snapshotAuthorSettings(preference, id = authorRoute().id, launch = launchAuthor) {
  const route = authorRoute(id);
  const prefix = 'RIVERSIDE_' + route.envPrefix + '_';
  const env = process.env;
  const registry = registrySelection(id,env);
  const activeLaunch = launch?.route === id ? launch : null;
  const model = activeLaunch ? activeLaunch.model ?? registry.model ?? null :
    Object.hasOwn(choices.models ?? {},id) ? choices.models[id] : env[prefix+'MODEL'] || registry.model || null;
  const providerId = activeLaunch?.host ?? (env[prefix+'PROVIDER'] || route.providerId);
  const hostWorker = activeLaunch?.worker;
  const explicitEffort = activeLaunch ? activeLaunch.effort : env[prefix+'EFFORT'] || null;
  const selectedPreference = authorPreference.parse(preference ?? choices.preference ?? 'balanced');
  const profiles = activeLaunch ? [] : (choices.profiles ?? []).filter(entry => entry.route === id);
  const allowDefaultFallback = !activeLaunch && (choices.allowDefaultFallback ?? false);
  const connectionFingerprint = authorConnectionFingerprint(route,env);
  const endpointIdentity = id.startsWith('codex') ? 'chatgpt-codex' : id === 'devin' && env.RIVERSIDE_DEVIN_ORG_ID ?
    'devin-v3-'+identityHash(env.RIVERSIDE_DEVIN_ORG_ID) : registry.endpoint ? route.transport+'-'+identityHash(registry.endpoint) : route.transport;
  const hostConfig = hostWorker ? {hostWorker} : {};
  return { route:id, providerId, endpointIdentity, model, explicitEffort, preference:selectedPreference, profiles,...hostConfig,
    allowDefaultFallback, connectionFingerprint,
    fingerprint:identityHash({id,providerId,endpointIdentity,model,explicitEffort,selectedPreference,profiles,connectionFingerprint,
      allowDefaultFallback,...hostConfig}) };
}

export function authorTurnIdentity(config, phase, details = {}) {
  const route = authorRoute(config.route);
  const { model = config.model, providerId = config.providerId, models, runtimeVersion = null, endpointIdentity = config.endpointIdentity,
    billingRoute = route.billingRoute, authMode = null, effortOverride = config.explicitEffort } = details;
  const exact = models?.find(item => (item.id === model || item.aliases?.includes(model)) && (!item.providerId || item.providerId === providerId));
  const profiles = config.profiles ?? [];
  const profile = profiles.find(item => item.providerId === providerId && item.model === (exact?.id ?? model) && item.phase === phase && !item.preference);
  const preference = profiles.find(item => item.providerId === providerId && item.model === (exact?.id ?? model) &&
    item.phase === phase && item.preference === config.preference);
  const effortRequested = effortOverride ?? profile?.effort ?? preference?.effort ?? null;
  const effortSource = effortOverride ? 'explicit_override' : profile ? 'model_route_phase' : preference ? 'creation_preference' : 'provider_default';
  const capabilitySnapshotId = models?.length ? identityHash({ adapterId:route.adapterId, providerId, endpointIdentity, runtimeVersion, models }) : null;
  const identity = { adapterId:route.adapterId, runtimeVersion, providerId, endpointIdentity, billingRoute, authMode, phase,
    preference:config.preference, modelRequested:config.model, modelReported:null, effortRequested, effortApplied:null, effortConfirmed:null,
    effortSource, capabilitySnapshotId, fallbackReason:null };
  if (route.id !== 'host' && effortRequested && !exact?.supportedEfforts?.includes(effortRequested)) {
    const reason = exact?.supportedEfforts ? 'unsupported_effort' : 'effort_capability_unknown';
    if (config.allowDefaultFallback) return { identity:{ ...identity,fallbackReason:reason }, effort:null, defaultEffort:exact?.defaultEffort ?? null };
    const error = Error(`当前作者无法为 ${model ?? '所选模型'} 使用档位 ${effortRequested}。请选择支持的档位或使用默认设置。`);
    error.code = reason;
    error.runIdentity = identity;
    throw error;
  }
  return { identity, effort:effortRequested, defaultEffort:exact?.defaultEffort ?? null };
}
