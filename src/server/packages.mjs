import path from 'node:path';
import { linkSync } from 'node:fs';
import {
  lstat,
  readdir,
  readFile,
  mkdir,
  mkdtemp,
  writeFile,
  rm,
  link,
  unlink
} from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { root } from '../../scripts/build.mjs';
import { installImmutable,runtimeDir } from './local.mjs';
import { compileAndCheck } from './rule-compiler.mjs';
import { verifyMechanicMap } from './verify-mechanic.mjs';
import {
  manifestSchema,
  targetSchema,
  offerSchema,
  hashSchema, offerDecision,
  payloadPathSchema,
  checkDescriptor,
  checkPayload,
  describe,
  prepareMap,
  readJSON,
  sha256
} from '../contracts/content.ts';
import {assetGap,verifyPngHeader} from '../contracts/assets.ts';

export { runtimeDir };
export const marketSource = path.join(root, 'content', 'packs', 'north-fair');
async function verifyPresentation(assets) {
  await Promise.all(assets.map(async asset=>{
    const file = path.join(root,'src','client','assets','adventure',asset.file);
    const bytes = await readFile(file).catch(()=>assetGap(asset.id,'缺少共享文件 '+asset.file));
    verifyPngHeader(asset,bytes);
    if(await sha256(bytes)!==asset.contentHash) assetGap(asset.id,'共享文件 SHA-256 不符');
  }));
}

async function readDirectory(dir) {
  if (!(await lstat(dir)).isDirectory()) throw Error('包路径必须是普通目录。');
  const files = new Map();
  async function visit(prefix = '') {
    for (const entry of await readdir(path.join(dir, prefix), { withFileTypes: true })) {
      const name = prefix + entry.name;
      if (entry.isDirectory() && !prefix && ['assets', 'regions', 'rules', 'cases'].includes(name)) {
        await visit(name + '/');
        continue;
      }
      if (
        !entry.isFile() ||
        (name !== 'descriptor.json' && name !== 'manifest.json' && !payloadPathSchema.safeParse(name).success)
      )
        throw Error('包内存在未支持的文件或链接：' + name);
      const file = path.join(dir, name),
        stat = await lstat(file);
      if (!stat.isFile() || stat.size > 1024 * 1024 || files.size >= 25)
        throw Error('包文件大小或数量超出范围。');
      files.set(name, new Uint8Array(await readFile(file)));
    }
  }
  await visit();
  return files;
}
async function writePackage(parent, descriptor, files) {
  await mkdir(parent, { recursive: true });
  const final = path.join(parent, descriptor.contentHash),
    temp = await mkdtemp(path.join(parent, '.pack-'));
  try {
    for (const [name, bytes] of files) {
      const dest = path.join(temp, name);
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, bytes);
    }
    await writeFile(path.join(temp, 'descriptor.json'), JSON.stringify(descriptor, null, 2));
    if(!await installImmutable(temp,final,'descriptor.json')) {
      const existing = await readBuilt(final);
      if (existing.descriptor.contentHash !== descriptor.contentHash) throw Error('已存在的内容目录不一致。');
    }
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
  return final;
}
async function readBuilt(dir) {
  const files = await readDirectory(dir);
  if (!files.has('descriptor.json')) throw Error('缺少发布描述符。');
  const raw = readJSON(files.get('descriptor.json'));
  files.delete('descriptor.json');
  const descriptor = await checkDescriptor(raw, raw.contentHash);
  const prepared=await checkPayload(descriptor, files);
  await verifyPresentation(prepared.presentationAssets);
  const conclusion=await compileAndCheck(descriptor.manifest, files, true);
  if(conclusion) verifyMechanicMap(prepared,conclusion);
  return { descriptor, files };
}
export async function packCandidate(source, target, buildId, onVerified) {
  const files = await readDirectory(path.resolve(source));
  if (!files.has('manifest.json')) throw Error('缺少候选包 manifest.json。');
  const raw = readJSON(files.get('manifest.json'));
  files.delete('manifest.json');
  const manifest = manifestSchema.parse(target ? { ...raw, target: targetSchema.parse(target) } : raw);
  const conclusion=await compileAndCheck(manifest, files);
  const descriptor = await describe(manifest, files, buildId);
  const prepared=prepareMap(descriptor, files);
  await verifyPresentation(prepared.presentationAssets);
  if(conclusion) {
    const map=verifyMechanicMap(prepared,conclusion);
    const {walkSequence,...report}=conclusion;
    if(onVerified) await onVerified({contentHash:descriptor.contentHash,
      codeHash:descriptor.payloadFiles.find(f=>f.path===descriptor.compiledRuleEntry).sha256,...report,map});
  }
  return writePackage(path.join(runtimeDir, 'packed'), descriptor, files);
}
// A complete record becomes visible at once. Competing publishers cannot overwrite the winner.
async function recordOnce(file, value, commit) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = path.join(path.dirname(file), '.' + randomUUID() + '.tmp');
  try {
    await writeFile(temp, JSON.stringify(value));
    try {
      if (commit) {
        commit.check();
        linkSync(temp, file);
        commit.done();
      } else await link(temp, file);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (JSON.stringify(JSON.parse(await readFile(file, 'utf8'))) !== JSON.stringify(value))
        throw Error('同一身份已经绑定到另一份内容。');
      if(commit) {
        commit.check();
        commit.done();
      }
    }
  } finally {
    await unlink(temp).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}
const offerDir = (t) => path.join(runtimeDir, 'offers', t.worldId, t.branchId);
const offerPath = (target, packageId, version) => path.join(offerDir(target),packageId.replace('/', '_')+'@'+version+'.json');
export async function publishBuilt(dir, beforeOffer = () => {}, commit) {
  const { descriptor: d, files } = await readBuilt(path.resolve(dir));
  const { packageId, version, target } = d.manifest;
  await writePackage(path.join(runtimeDir, 'packages'), d, files);
  const offer = { packageId, version, contentHash: d.contentHash, target };
  await beforeOffer();
  // Verification and immutable writes are intentionally outside the branch
  // queue. Only the compare-and-register step competes with new observations.
  const register=()=>recordOnce(offerPath(target,packageId,version),offer,commit && {
    check:()=>commit.check(offer),done:commit.done
  });
  if(commit?.serialize)await commit.serialize(register);
  else await register();
  return offer;
}
export async function offersFor(target, revisions = false) {
  target = targetSchema.parse(target);
  let names;
  try {
    names = await readdir(offerDir(target));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return Promise.all(
    names
      .filter((n) => n.endsWith('.json'))
      .sort()
      .map(async n => {
        const offer = offerSchema.parse(JSON.parse(await readFile(path.join(offerDir(target), n),'utf8')));
        if (!revisions) return offer;
        const withdrawn = await readOptional(offerRecord(target,offer.contentHash,'withdrawals'));
        return {...offer,offerId:offer.contentHash,offerRevision:withdrawn ? 2 : 1, ...(withdrawn && {withdrawalRequested:true})};
      })
  );
}
const offerRecord = (target, hash, ledger) => path.join(runtimeDir,ledger,target.worldId,target.branchId,hash+'.json');
async function readOptional(file) {
  try { return JSON.parse(await readFile(file,'utf8')); }
  catch(e) { if(e.code !== 'ENOENT') throw e; }
}
export async function offerResolution(target, hash) {
  targetSchema.parse(target); hashSchema.parse(hash);
  return readOptional(offerRecord(target,hash,'offer-decisions'));
}
export async function requestWithdrawal(target, hash) {
  targetSchema.parse(target); hashSchema.parse(hash);
  if (!(await offersFor(target)).some(o=>o.contentHash===hash)) throw Error('找不到这次投递。');
  await recordOnce(offerRecord(target,hash,'withdrawals'),{target,offerId:hash,offerRevision:2});
  const receipt = await offerResolution(target,hash);
  return receipt?.decision === 'activated' ? 'already_activated' : receipt ? 'declined' : 'cancel_pending_client_ack';
}
export async function saveOfferDecision(raw) {
  const receipt = offerDecision.parse(raw), {target,offerId} = receipt;
  const offer = (await offersFor(target,true)).find(o => o.contentHash===offerId);
  if (!offer || receipt.offerRevision > offer.offerRevision) throw Error('回执与这次投递不符。');
  let saved = await offerResolution(target,offerId);
  if (!saved) {
    try { await recordOnce(offerRecord(target,offerId,'offer-decisions'),receipt); saved = receipt; }
    catch (error) { saved = await offerResolution(target,offerId); if (!saved) throw error; }
  }
  if (saved.decision !== receipt.decision || (saved.decision === 'activated' && saved.activationId !== receipt.activationId))
    throw Error('这次投递已有不同的世界回执。');
  if (saved.decision === 'activated') await recordOnce(
    path.join(runtimeDir,'activations',target.worldId,target.branchId,saved.activationId + '.json'),
    {target,activationId:saved.activationId,contentHash:offerId});
  return saved;
}
export async function activationReceipt(raw) {
  const target = targetSchema.parse(raw.target);
  if (
    typeof raw.activationId !== 'string' ||
    !/^[0-9a-f-]{36}$/.test(raw.activationId) ||
    !(await offersFor(target)).some((o) => o.contentHash === raw.contentHash)
  )
    throw Error('没有匹配的地图投递记录。');
  return saveOfferDecision({target,offerId:raw.contentHash,offerRevision:1,decision:'activated',activationId:raw.activationId});
}
export async function packageFile(hash, name) {
  if (
    !/^[a-f0-9]{64}$/.test(hash) ||
    (name !== 'descriptor.json' && !payloadPathSchema.safeParse(name).success)
  )
    return;
  const dir = path.join(runtimeDir, 'packages', hash);
  const descriptor = await readFile(path.join(dir, 'descriptor.json'));
  const {manifest,payloadFiles}=JSON.parse(descriptor);
  if(manifest.upcomingBinding) {
    // Promotion may have copied the immutable files before it lost the world transaction.
    const posted=await readOptional(offerPath(manifest.target,manifest.packageId,manifest.version));
    if(posted?.contentHash!==hash) return;
  }
  if (name === 'descriptor.json') return descriptor;
  if (!payloadFiles.some((f) => f.path === name)) return;
  return readFile(path.join(dir, name));
}
