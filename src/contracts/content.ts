import { z } from 'zod';
import {choiceActionContract,fixturePassable} from './site-fixtures';
import {journeyMap,upcomingPlanBinding} from './chapter';
import { candidateEnvelope, contentDigest, worldTarget } from './candidate';
import { port } from './connections';
import {checkBinding,mechanicBinding} from './interaction';
import {encounterDesign,encounterRange} from './encounter';
import {appearanceId,persona} from './people';
import {isPerson,personSkin} from '../../content/seed/people';
import { errandSchema, storyOrigin, type SceneStory } from './story.ts';
import { checkEpisode, episodeSchema, fixtureTransitions, inArea, paintLand } from './episode.ts';
import { ADVENTURE_PRESENTATION, characterBundle, grovePieces, LEGACY_PRESENTATION, presentationDependenciesSchema, presentationKey, resolvePresentation } from './assets';
import {propKinds} from './scenery';
import {deliveryScope,earlyChoice,earlyLead,sceneAuthoringContract} from './scene-authoring';
import {
  NORTH_GATE,
  FERRY_DOCK,
  ferryReturn,
  roadReturn,
  seedCatalog,
  RegionCatalog,
  distance,
  same,
  type Region
} from '../../content/seed/regions.ts';

export const HOST_API = 1;
export const ASSET_CATALOG = 'riverside-seed-1';
export const hashSchema = contentDigest;
const slug = '[a-z][a-z0-9-]{0,47}';
const nameId = z
  .string()
  .max(160)
  .regex(new RegExp('^' + slug + '(?:/' + slug + ')+$'));
const packageId = z.string().regex(new RegExp('^(?!seed/)' + slug + '/' + slug + '$'));
export const payloadPathSchema = z
  .string()
  .regex(
    /^(?:(?:regions|cases)\/[a-z][a-z0-9-]*\.json|rules\/[a-z][a-z0-9-]*\.(?:js|ts)|assets\/[a-z][a-z0-9-]*\.png|design-note\.md)$/
  );
const sourceEntry = z.string().regex(/^rules\/[a-z][a-z0-9-]*\.ts$/);
const compiledEntry = z.string().regex(/^rules\/[a-z][a-z0-9-]*\.js$/);
const version = z.string().regex(/^\d{1,3}\.\d{1,3}\.\d{1,3}$/);
const anchorId = nameId;
export const targetSchema = worldTarget;
const manifestFields = z.strictObject({
  packageId,
  version,
  mode: z.literal('append'),
  hostApiVersion: z.literal(HOST_API),
  dependencies: z.array(z.union([z.literal('seed'),hashSchema])).min(1).max(33)
    .refine(values=>values[0]==='seed' && new Set(values).size===values.length),
  target: targetSchema,
  candidate: candidateEnvelope.optional(),
  upcomingBinding:upcomingPlanBinding.optional(),
  attachment: z.strictObject({
    anchorId,
    entryRegionId: nameId,
    returnAnchorId: nameId
  }),
  requires: z
    .array(
      z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('entity-exists'), entityId: nameId }),
        z.strictObject({
          kind: z.literal('fact-equals'),
          factId: z.enum(['quest.stage', 'quest.outcome', 'facts.lookout', 'facts.donated', 'facts.sold']),
          value: z.union([z.string(), z.boolean(), z.number().int().nonnegative()])
        })
      ])
    )
    .max(12),
  files: z.array(payloadPathSchema).min(1).max(24),
  mechanic:mechanicBinding.optional(),
  rule: z
    .strictObject({
      moduleId: nameId,
      merchantId: nameId,
      sourceEntry,
      handlerId: z.literal('market/v1'),
      stateSchemaVersion: z.literal(1),
      capabilities: z.tuple([z.literal('exchange')]),
      initialGrain: z.number().int().min(1).max(100)
    })
    .optional()
});
export const manifestSchema = z.discriminatedUnion('formatVersion', [
  manifestFields.extend({ formatVersion:z.literal(1), assetCatalogVersion:z.literal(ASSET_CATALOG) }),
  manifestFields.extend({ formatVersion:z.literal(2), assetCatalogVersion:z.literal(ADVENTURE_PRESENTATION),
    presentationDependencies:presentationDependenciesSchema })
]);
export type Manifest = z.infer<typeof manifestSchema>;
export type PackTarget = z.infer<typeof targetSchema>;
export const activeRefSchema = z.strictObject({
  packageId,
  version,
  contentHash: hashSchema,
  regionId: nameId,
  anchorId,
  activationId: z.uuid(),
  passagePort: port.optional(),
  provenance: z.enum(['seed','mock','generated-data','generated-code']).optional(),
  target: targetSchema
});
export type ActiveRef = z.infer<typeof activeRefSchema>;
export const offerSchema = z.strictObject({
  packageId,
  version,
  contentHash: hashSchema,
  target: targetSchema,
  offerId: hashSchema.optional(),
  offerRevision: z.union([z.literal(1),z.literal(2)]).optional(),
  withdrawalRequested: z.literal(true).optional()
});
export type Offer = z.infer<typeof offerSchema>;
export const offerDecision = z.discriminatedUnion('decision', [
  z.strictObject({ target:targetSchema, offerId:hashSchema, offerRevision:z.union([z.literal(1),z.literal(2)]),
    decision:z.literal('activated'), activationId:z.uuid() }),
  z.strictObject({ target:targetSchema, offerId:hashSchema, offerRevision:z.union([z.literal(1),z.literal(2)]),
    decision:z.literal('declined'), reason:z.string().min(1).max(300) })
]);
export type OfferDecision = z.infer<typeof offerDecision>;
const payloadFile = z.strictObject({
  path: payloadPathSchema,
  sizeBytes: z
    .number()
    .int()
    .min(1)
    .max(1024 * 1024),
  sha256: hashSchema
});
export const descriptorSchema = z.strictObject({
  manifest: manifestSchema,
  payloadFiles: z.array(payloadFile).min(1).max(24),
  compiledRuleEntry: compiledEntry.nullable(),
  contentHash: hashSchema,
  validation: z.strictObject({
    validatorVersion: z.enum(['map-v1', 'market-v1','interaction-v1']),
    testedBaseBuildId: z.string().min(1),
    passed: z.literal(true)
  })
});
export type Descriptor = z.infer<typeof descriptorSchema>;
const coordinate = z.number().int().min(0).max(63);
const point = z.strictObject({ x: coordinate, y: coordinate });
const prose = z.string().trim().min(1).max(450);
const mapSchema = z.strictObject({
  id: nameId,
  name: prose.max(32),
  english: prose.max(48),
  note: prose,
  seed: z.number().int().min(0).max(0xffffff),
  width: z.number().int().min(3).max(64),
  height: z.number().int().min(3).max(64),
  terrain: z.array(z.string().regex(/^[gpswcb]+$/)).max(64),
  blocked: z.array(z.string().regex(/^[01]+$/)).max(64),
  spawn: point,
  exits: z.tuple([point.extend({ id: nameId, direction: z.enum(['down', 'up', 'left', 'right']) })]),
  props: z
    .array(
      point.extend({
        kind: z.enum(propKinds),
        variant: z.number().int().min(0).max(3),
        assetId:z.string().max(80).nullable().optional()
      })
    )
    .max(500),
  places: z
    .array(
      point.extend({
        id: nameId,
        kind: z.enum(['merchant', 'speaker', 'sign', 'grain', 'herb']),
        name: prose.max(36),
        text: prose.optional(),
        appearance:appearanceId.optional(),persona:persona.optional(),
        byOutcome: z
          .strictObject({ donated: prose.optional(), sold: prose.optional(), kept: prose.optional() })
          .optional()
      })
    )
    .max(80),
  decorations: z.array(point.extend({ asset: payloadPathSchema })).max(80),
  encounters:z.array(encounterDesign.extend({id:nameId})).max(4).optional(),
  episode: episodeSchema.optional(),
  episodeOrigin: storyOrigin.optional(),
  journey:journeyMap.optional(),
  deliveryScope:deliveryScope.optional(),
  earlyLead:earlyLead.extend({anchorId:nameId}).optional(),
  story: z
    .strictObject({
      origin: storyOrigin.optional(),
      giverId: nameId,
      objectiveId: nameId,
      errand: errandSchema
    })
    .optional()
});
export type MapDefinition = z.infer<typeof mapSchema>;
export type PackFiles = Map<string, Uint8Array>;
export type PreparedMap = ReturnType<typeof prepareMap>;
const decoder = new TextDecoder('utf-8', { fatal: true });
export function readJSON(bytes: Uint8Array) {
  return JSON.parse(decoder.decode(bytes));
}
export function canonical(value: unknown): string {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
    return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (
    value &&
    typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  ) {
    const object = value as Record<string, unknown>;
    return (
      '{' +
      Object.keys(object)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canonical(object[k]))
        .join(',') +
      '}'
    );
  }
  throw Error('内容标识只接受 JSON 值。');
}
export async function sha256(bytes: Uint8Array) {
  const hash = await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes).buffer);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
function identity(d: Pick<Descriptor, 'manifest' | 'payloadFiles' | 'compiledRuleEntry'>) {
  return sha256(
    new TextEncoder().encode(
      canonical({
        manifest: d.manifest,
        payloadFiles: d.payloadFiles,
        compiledRuleEntry: d.compiledRuleEntry
      })
    )
  );
}
function equalPaths(manifest: Manifest, paths: string[]) {
  const wanted = [...manifest.files].sort();
  if (new Set(wanted).size !== wanted.length || canonical(wanted) !== canonical([...paths].sort()))
    throw Error('包文件与清单不一致。');
}
export async function describe(manifest: Manifest, files: PackFiles, buildId: string): Promise<Descriptor> {
  equalPaths(manifest, [...files.keys()]);
  const payloadFiles = await Promise.all(
    [...files.keys()].sort().map(async (path) => {
      const bytes = files.get(path)!;
      return payloadFile.parse({ path, sizeBytes: bytes.length, sha256: await sha256(bytes) });
    })
  );
  const bound = { manifest, payloadFiles, compiledRuleEntry: expectedEntry(manifest) };
  return {
    ...bound,
    contentHash: await identity(bound),
    validation: {
      validatorVersion: manifest.mechanic?'interaction-v1':manifest.rule ? 'market-v1' : 'map-v1',
      testedBaseBuildId: buildId,
      passed: true
    }
  };
}
export async function checkDescriptor(raw: unknown, expectedHash: string): Promise<Descriptor> {
  const d = descriptorSchema.parse(raw);
  const m = d.manifest, c = m.candidate, binding=m.mechanic ?? m.rule;
  if (c) {
    const entry = d.payloadFiles.find(f=>f.path===c.payload.entry);
    if (c.target.worldId!==m.target.worldId || c.target.branchId!==m.target.branchId || !entry ||
        (c.provenance.sourceHash && c.provenance.sourceHash!==entry.sha256) ||
        (c.payload.kind==='episode' ? !c.payload.entry.startsWith('regions/') || !!binding :
          c.payload.handler!==binding?.handlerId || c.payload.entry!==binding?.sourceEntry))
      throw Error('候选的分支、来源或执行入口与实际文件不符。');
  }
  if (
    d.compiledRuleEntry !== expectedEntry(d.manifest) ||
    d.validation.validatorVersion !== (m.mechanic?'interaction-v1':m.rule ? 'market-v1' : 'map-v1')
  )
    throw Error('规则入口或验证版本与清单不一致。');
  equalPaths(
    d.manifest,
    d.payloadFiles.map((f) => f.path)
  );
  if (
    d.contentHash !== expectedHash ||
    (await identity(d)) !== expectedHash ||
    d.payloadFiles.some((f, i, arr) => i > 0 && arr[i - 1].path >= f.path)
  )
    throw Error('内容描述符的 SHA-256 不匹配。');
  return d;
}
export function expectedEntry(m: Manifest) {
  if(m.rule && m.mechanic) throw Error('每包只能绑定一个运行模块。');
  const rule=m.mechanic ?? m.rule;
  const scripts = m.files.filter((f) => f.startsWith('rules/')),
    cases = m.files.filter((f) => f.startsWith('cases/'));
  if (!rule) {
    if (scripts.length || cases.length) throw Error('地图包声明了未绑定的规则。');
    return null;
  }
  const entry = rule.sourceEntry.replace(/\.ts$/, '.js');
  if (
    scripts.length !== 2 ||
    !scripts.includes(rule.sourceEntry) ||
    !scripts.includes(entry) ||
    !cases.length ||
    !rule.moduleId.startsWith(m.packageId + '/')
  )
    throw Error('规则的源码、编译入口或用例不完整。');
  return entry;
}
export function prepareMap(descriptor: Descriptor, files: PackFiles) {
  const m = descriptor.manifest;
  equalPaths(m, [...files.keys()]);
  const maps = m.files.filter((f) => f.startsWith('regions/'));
  if (maps.length !== 1) throw Error('每份地图包需声明一个区域。');
  const data = mapSchema.parse(readJSON(files.get(maps[0])!));
  const presentationAssets = m.formatVersion===2 ? resolvePresentation(data,m.presentationDependencies) : [];
  const presentationProfile=m.formatVersion===2?ADVENTURE_PRESENTATION:LEGACY_PRESENTATION;
  const presentationTextures=m.formatVersion===2 ? Object.fromEntries(
    presentationAssets.map(asset=>[asset.id,presentationKey(asset)])) : undefined;
  const { width, height, terrain, blocked, spawn, exits, places, props, decorations } = data;
  const entry = expectedEntry(m);
  if (
    m.rule &&
    (!places.some((p) => p.id === m.rule!.merchantId && p.kind === 'merchant') ||
      [data.id, exits[0].id, ...places.map((p) => p.id)].includes(m.rule.moduleId))
  )
    throw Error('规则必须绑定本包独有的商人和模块。');
  if ([terrain, blocked].some((rows) => rows.length !== height || rows.some((row) => row.length !== width)))
    throw Error('地图行列数与尺寸不一致。');
  if(data.episode && data.encounters) throw Error('事件地图请在 site.encounters 声明现场遭遇。');
  const encounters=data.episode?.site?.encounters?.map(e=>({...e,id:m.packageId+'/'+e.id})) ?? data.encounters ?? [];
  const ids = [data.id, exits[0].id, ...places.map((p) => p.id),...encounters.map(e=>e.id)];
  if(m.mechanic) {
    const r=m.mechanic,claimed=new Set<number>();
    checkBinding(r);
    if(!data.episode?.site || !r.moduleId.startsWith(m.packageId+'/') || !places.some(o=>o.id===r.objectId && o.kind==='sign') || ids.includes(r.moduleId) ||
      r.roads.length && !data.episode.route) throw Error('机关需要本地图内的实体、独立模块和可用路口。');
    for(const g of r.land) for(let y=g.y;y<g.y+g.h;y++) for(let x=g.x;x<g.x+g.w;x++) {
      const i=y*width+x;
      if(claimed.has(i) || x>=width || y>=height || terrain[y][x]!==g.initial ||
        [spawn,...places,...exits,...props,...encounters].some(p=>p.x===x && p.y===y)) throw Error('机关地块必须是本图内独有、未被占用的原始地块。');
      claimed.add(i);
    }
  }
  if (
    ids.some((id) => !id.startsWith(m.packageId + '/')) ||
    new Set(ids).size !== ids.length ||
    m.attachment.entryRegionId !== data.id ||
    m.attachment.returnAnchorId !== exits[0].id
  )
    throw Error('区域、实体或返回入口的 ID 无效。');
  if ([...places, ...props, ...exits, ...decorations, spawn].some((p) => p.x >= width || p.y >= height))
    throw Error('区域内存在越界坐标。');
  for (const prop of props) {
    const grove = grovePieces(prop.kind);
    if (!grove) continue;
    if (presentationProfile===LEGACY_PRESENTATION) throw Error('树群组合需要白棘村共享风格。');
    const roots=prop.kind==='entry-grove' ? [prop.x-2,prop.x] : [prop.x];
    if (roots.some(x=>x<1 || x>=width-1 || prop.y<1 || prop.y>=height-1 ||
      ['w','b','p'].includes(terrain[prop.y][x]) || blocked[prop.y][x]==='1' ||
      [spawn,...places,...exits,...encounters].some(pos=>pos.x===x && pos.y===prop.y)))
      throw Error('树根必须落在不占用道路或互动点的地面。');
  }
  if (new Set(places.map((p) => p.x + ',' + p.y)).size !== places.length || same(spawn, exits[0]))
    throw Error('出生点、出口或交互位置重叠。');
  const assets = new Map<string, Uint8Array>();
  for (const path of m.files.filter((f) => f.startsWith('assets/'))) {
    const bytes = files.get(path)!;
    if (
      bytes.length < 33 ||
      ![137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82].every((b, i) => bytes[i] === b)
    )
      throw Error('无法识别 PNG 素材 ' + path);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if ([view.getUint32(16), view.getUint32(20)].some((n) => n < 1 || n > 512))
      throw Error('像素素材尺寸超出范围。');
    assets.set(path, bytes);
  }
  if (decorations.some((d) => !assets.has(d.asset))) throw Error('地图引用了清单外的素材。');
  const ferry = m.attachment.anchorId === FERRY_DOCK;
  if(m.candidate && m.candidate.requiredCapabilities.includes(choiceActionContract)!==(data.episode?.choiceContract===choiceActionContract))
    throw Error('候选清单与现场选项契约版本不符。');
  if(m.candidate && m.candidate.requiredCapabilities.includes(sceneAuthoringContract)!==Boolean(data.deliveryScope))
    throw Error('候选清单与场景交付契约版本不符。');
  if (data.episode) {
    if (data.story || data.episode.anchor !== m.attachment.anchorId) throw Error('事件入口与清单不符。');
    checkEpisode(data.episode);
    for (const actor of data.episode.site?.people ?? [])
      if (!places.some(p => p.id === m.packageId + '/' + actor.id)) throw Error('现场缺少事件引用的人物或物件。');
    const completed=data.episode.playContract?.chapterEnds?.some(end=>(end.state ?? 'completed')==='completed');
    if(data.deliveryScope==='complete_scene' && (!completed || !data.earlyLead) ||
       data.deliveryScope==='entry_fragment' && completed)
      throw Error('地图的章节结果与交付范围不符。');
    if(data.earlyLead) {
      const {anchorId,after}=data.earlyLead;
      const local=anchorId.startsWith(m.packageId+'/');
      if(!data.deliveryScope || !earlyChoice(data.episode.moments,after) ||
         local && !places.some(p=>p.id===anchorId && !['grain','herb'].includes(p.kind)))
        throw Error('提前线索需要绑定早期的现场选择和已登记的出发点。');
    }
  } else if (data.deliveryScope || data.earlyLead || !ferry && m.attachment.anchorId !== NORTH_GATE)
    throw Error('普通地图的入口或交付范围无效。');
  let story: SceneStory | undefined = data.story;
  // Older generated maps already have a guide and a landmark. Keep their original content hash.
  if (!data.episode && !story && /^river\/(letter|voyage)-/.test(m.packageId)) {
    const guide = places.find((p) => p.id === m.packageId + '/guide');
    const landmark = places.find((p) => p.id === m.packageId + '/landmark');
    if (guide && landmark)
      story = {
        giverId: guide.id,
        objectiveId: landmark.id,
        errand: {
          title: '给井边带句口信',
          task: 'inspect',
          returnTo: 'elder',
          request: '桑婆婆一直惦记这边。替我看看' + landmark.name + '，回镇时捎句话。',
          finding: landmark.text?.slice(0, 95) || '你记住了岸边的模样。',
          reply: '有你亲眼看过，我就放心了。来，拿上这点船钱。',
          onward: '船工说上游还有一处能停船的小湾，想托人去认一认。'
        }
      };
  }
  if (story) {
    const objectiveKind = { inspect: 'sign', gather: 'herb', ask: 'merchant' }[story.errand.task];
    if (
      !places.some((p) => p.id === story.giverId && p.kind === 'speaker') ||
      !places.some((p) => p.id === story.objectiveId && p.kind === objectiveKind) ||
      story.origin === data.id
    )
      throw Error('委托的托付人或目标与地图不符。');
  }
  const region: Region = {
    id: data.id,
    name: data.name,
    english: data.english,
    note: data.note,
    seed: data.seed,
    paths: [],
    props,encounters,
    places:places.map(p=>{
      const actor=data.episode?.site?.people.find(actor=>p.id===m.packageId+'/'+actor.id);
      if(actor?.fixture) {
        if(m.formatVersion!==2 || p.kind!=='sign' || p.x!==actor.x || p.y!==actor.y)
          throw Error('状态物件的共享资源、位置或互动类型与场景不符。');
        const fixture={kind:actor.fixture.kind,state:actor.fixture.initial};
        return {...p,fixture,walkThrough:fixturePassable(fixture)};
      }
      if (actor?.propView && p.kind==='sign') return {...p,propView:actor.propView};
      if (!isPerson(p)) return p;
      const bundle=characterBundle(personSkin(p)!,p.persona?.bundleId,p.id);
      return {...p,homeRegion:data.id,presentationProfile,
        presentationTexture:bundle && presentationTextures?.[bundle.worldSpriteId],
        portraitTexture:bundle && presentationTextures?.[bundle.portraitSetId],
        ferryService:ferry && !data.episode && (p.id===story?.giverId || !story && p.kind==='speaker' && p.appearance==='ferryman')};
    }),
    grid: { width, height, terrain, blocked },
    decorations,
    contentHash: descriptor.contentHash,
    presentationProfile,
    presentationTextures,
    causeEventIds:m.candidate?.causeEventIds,
    novelty:m.candidate?.novelty,
    story,
    episode: data.episode,
    episodeOrigin: data.episodeOrigin,
    journey:data.journey,
    ...(data.deliveryScope && {deliveryScope:data.deliveryScope}),
    ...(data.earlyLead && {earlyLead:data.earlyLead}),
    ferrySpawn: ferry && !data.episode ? spawn : undefined,
    market: m.rule && { moduleId: m.rule.moduleId, merchantId: m.rule.merchantId },
    mechanic:m.mechanic,
    exits: [
      {
        x: exits[0].x,
        y: exits[0].y,
        to: ferry ? 'town' : 'road',
        arrival: ferry ? ferryReturn : roadReturn,
        direction: exits[0].direction
      }
    ]
  };
  const catalog = data.episode ? new RegionCatalog({ ...seedCatalog.all, [region.id]: region }) : seedCatalog.attach(region, spawn);
  const ep=data.episode;
  const doors=ep?.moments.flatMap(node=>node.choices.flatMap((_,index)=>fixtureTransitions(ep,node,index)
    .filter(change=>change.state==='open').map(change=>change.at))) ?? [];
  function withOpenDoors(map:RegionCatalog,ids:string[]) {
    if(!ids.length) return map;
    const open=new Set(ids.map(id=>m.packageId+'/'+id)),r=map.get(region.id);
    return new RegionCatalog({...map.all,[r.id]:{...r,places:r.places.map(p=>open.has(p.id)?{...p,walkThrough:true}:p)}},map.connections);
  }
  const checkSafety = (map: RegionCatalog) => {
    for(const e of encounters) {
      if(!map.walkable(region.id,e) || distance(spawn,e)<=encounterRange(e.behavior) ||
         exits.some(p=>distance(p,e)<=1) || encounters.some(q=>q!==e && same(q,e)) ||
         !map.route(region.id,spawn,p=>distance(p,e)===1,encounters)) throw Error('遭遇需要独立、可接近的落脚点，并避开出生点与返回口。');
    }
    const safe=map.route(region.id,spawn,p=>same(p,exits[0]),encounters);
    if (!map.walkable(region.id, spawn) || !safe)
      throw Error('出生点或南边的返回出口不可达，移开这两点附近的地物和水面。');
  };
  checkSafety(catalog);
  // A far bank can be inaccessible until the player builds a bridge. Each
  // interaction must be reachable on every path leading to it, and every
  // optional location has to be reachable in at least one attainable state.
  const beside=(map:RegionCatalog,o:typeof places[number])=>
    !!map.route(region.id,spawn,p=>distance(p,o)===1,encounters);
  const pending=new Set(places.filter(o=>!beside(catalog,o)));
  const landscape=ep?.moments.flatMap(n=>n.choices.flatMap(c=>c.land?[c.land]:[]))??[];
  if (ep && (doors.length || landscape.length || ep.moments.some(n=>n.on==='reach'))) {
    const stateAt=(changes:typeof landscape,openDoors:string[])=>changes.reduce(
      (map,patch)=>map.changeLand(region.id,patch),withOpenDoors(catalog,openDoors));
    checkEpisode(ep,undefined,undefined,{
      reveal(changes,openDoors) {
        if(!pending.size)return;
        const current=stateAt(changes,openDoors);
        for(const o of pending)if(beside(current,o))pending.delete(o);
      },
      beside(id,changes,openDoors) {
        const o=places.find(p=>p.id===m.packageId+'/'+id);
        return !!o && beside(stateAt(changes,openDoors),o);
      },
      reach(p,changes,openDoors) {
        const current=stateAt(changes,openDoors);
        if (current.route(region.id,spawn,q => inArea(q,p))) return true;
        const near = Array.from({ length: width * height }, (_, i) => ({ x:i % width, y:Math.floor(i / width) }))
          .sort((a,b) => distance(p,a) - distance(p,b))
          .filter(q => distance(p,q) <= 4 && current.walkable(region.id,q) && current.route(region.id,spawn,t => same(t,q))).slice(0,4);
        throw Error('reach 坐标 ' + JSON.stringify(p) + ' 无法从入口步行抵达。桥面和通路请留空，人物、路牌、树和建筑会挡路。附近实际可达的坐标为 ' + JSON.stringify(near) + '。');
      }
    });
  }
  const water=landscape.filter(p=>p.tile==='w');
  if (water.length) {
    const flooded = terrain.slice();
    for (const p of water) paintLand(flooded,p);
    const highTide=new RegionCatalog({[region.id]:{...region,grid:{width,height,blocked,terrain:flooded}}});
    checkSafety(highTide);
    const unlocked=withOpenDoors(highTide,doors);
    for(const o of places)if(!beside(unlocked,o))pending.add(o);
  }
  for(const stranded of pending)throw Error('从出生点走不到「' + stranded.name + '」旁边，请留下可走的路。');
  return {
    descriptor,
    region,
    spawn,
    assets,
    presentationAssets,
    ruleCode: entry ? decoder.decode(files.get(entry)!) : undefined
  };
}
export async function checkPayload(d: Descriptor, files: PackFiles) {
  equalPaths(d.manifest, [...files.keys()]);
  for (const f of d.payloadFiles) {
    const bytes = files.get(f.path)!;
    if (bytes.byteLength !== f.sizeBytes || (await sha256(bytes)) !== f.sha256)
      throw Error('文件 SHA-256 或长度不符：' + f.path);
  }
  return prepareMap(d, files);
}
export const textureKey = (hash: string, path: string) => 'pack/' + hash + '/' + path;
