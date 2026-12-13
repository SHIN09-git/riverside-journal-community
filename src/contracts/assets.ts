import { z } from 'zod';
import { appearanceFor, appearanceId, whitebriarAppearances } from './people';
import { contentDigest } from './candidate';
import catalog from '../../content/presentation/adventure-v1.json';
import replacements from '../../content/presentation/legacy-art-replacements.json';
import {fixtureStates,fixtureSheet} from './site-fixtures';
import {propKinds,siteRecipes,type PropKind} from './scenery';

export const LEGACY_PRESENTATION = 'riverside-seed-1';
export const ADVENTURE_PRESENTATION = 'whitebriar-adventure-v1';
const ref = z.strictObject({id:z.string().min(1).max(80),version:z.number().int().positive(),contentHash:contentDigest});
export const presentationDependenciesSchema = z.strictObject({
  profileId:z.literal(ADVENTURE_PRESENTATION),
  assets:z.array(ref).min(1).max(40)
});
type AssetRef = z.infer<typeof ref>;
export type StyleProfile = typeof LEGACY_PRESENTATION | typeof ADVENTURE_PRESENTATION;
export type AssetRecord = AssetRef & {
  file:string; sizeBytes:number; width:number; height:number; licenseRef:string; core:boolean;
  compatibleProfiles:readonly StyleProfile[];
  clip?: {pivot:readonly number[]; size:readonly number[]; loop:string; frames:readonly {
    rect:readonly number[]; duration:readonly number[]; visible:unknown;
  }[]};
};
export const presentationKey = (asset:AssetRef) => 'shared/'+asset.id+'/'+asset.version+'/'+asset.contentHash;
export const assetVersions = new Map<string,AssetRecord>();
export const assetCatalog = new Map<string,AssetRecord>();
for(const record of catalog) {
  const asset:AssetRecord={...record,compatibleProfiles:[ADVENTURE_PRESENTATION]};
  assetVersions.set(presentationKey(asset),asset);
  if((assetCatalog.get(asset.id)?.version ?? 0)<asset.version) assetCatalog.set(asset.id,asset);
}
// Published maps can pin the original sheets or the previous public sheets.
// Each known reference resolves to the registered sheet verified when loaded.
for (const {id,previous,current} of replacements) {
  const replacement=assetVersions.get(presentationKey({id,...current}));
  if (!replacement) throw Error('公开版替代素材未登记 '+id);
  for (const source of previous) assetVersions.set(presentationKey({id,...source}),replacement);
}
export type FrameRect = readonly [x:number,y:number,width:number,height:number];
type PropSlice = readonly [id:string,rect:FrameRect];
export const propSlices:Partial<Record<string,readonly PropSlice[]>> = {
  cottage:[['house',[13,1,70,114]]],lodge:[['house',[13,1,70,114]]],
  oak:[['oak',[10,9,44,56]],['small-oak',[34,2,28,35]]],
  pine:[['small-oak',[34,2,28,35]],['oak',[10,9,44,56]]],
  rock:[['decor',[16,32,16,16]],['decor',[32,32,16,16]]],
  fence:[['fences',[20,0,28,16]]],dock:[['bridge',[0,0,32,16]]],
  log:[['decor',[0,112,32,16]]],crate:[['decor',[48,0,16,16]]],
  barrel:[['decor',[64,0,16,16]]],lantern:[['decor',[64,64,16,48]]],
  verge:[['decor',[0,0,16,16]],['decor',[16,0,16,16]],['decor',[32,0,16,16]]],
  waypost:[['opening-props',[0,0,24,36]],['opening-props',[24,0,24,36]]],
  bench:[['opening-props',[48,0,32,20]]],
  'broken-banner':[['opening-props',[0,40,24,40]]],
  'sparring-post':[['opening-props',[24,40,24,38]]],
  'wall-fragment':[['opening-props',[48,32,32,32]]]
};
// All offsets are native pixels from a group's main trunk at the tile foot.
export const groveCompositions = {
  'entry-grove': [
    {asset:'small-oak',rect:[34,2,28,35],x:-32,y:0},
    {asset:'oak',rect:[10,9,44,56],x:0,y:0},
    {asset:'decor',rect:[0,0,16,16],x:-17,y:0},
  ],
  'shelter-grove': [
    {asset:'oak',rect:[10,9,44,56],x:0,y:0},
    {asset:'decor',rect:[16,0,16,16],x:-17,y:0},
    {asset:'decor',rect:[32,0,16,16],x:15,y:0},
  ],
  'roadside-grove': [
    {asset:'small-oak',rect:[34,2,28,35],x:0,y:0},
    {asset:'decor',rect:[16,32,16,16],x:13,y:0},
  ],
} as const satisfies Record<string,readonly {asset:string;rect:FrameRect;x:number;y:number}[]>;
const groveIds = Object.keys(groveCompositions);
export const grovePieces = (kind:string) => groveCompositions[kind as keyof typeof groveCompositions] as
  (typeof groveCompositions)[keyof typeof groveCompositions] | undefined;
export function propVariants(kind:string) {return propSlices[kind]?.length ?? (kind==='stall'?4:kind==='ruin'?3:1);}
export function propAssetId(kind:string,variant:number) {
  return grovePieces(kind) ? 'composition/'+kind : propSlices[kind]?.[variant]?.[0] ?? 'builtin/'+kind;
}
export function propImageIds(kind:string,variant:number): readonly string[] {
  const pieces = grovePieces(kind);
  const slice = propSlices[kind]?.[variant];
  return pieces ? [...new Set(pieces.map(piece=>piece.asset))] : slice ? [slice[0]] : [];
}
export const encounterAssets = {pursue:'slime',mark:'skeleton',guard:'skeleton',charge:'builtin/briar-ram',moth:'builtin/glasswing',fox:'builtin/lantern-fox'} as const;

export const characterExpressions=['neutral','intent','resolve'] as const;
export type CharacterExpression=(typeof characterExpressions)[number];
type IdentityGesture='unfold-map'|'raise-shield'|'serve-bread';
type Character = {
  id:string; profileId:typeof ADVENTURE_PRESENTATION; appearance:string; mobility:'fixed';
  frameRect:FrameRect; portraitRect:FrameRect; footAnchor:readonly [number,number];
};
type FixedBundle=Character & {
  version:1; worldSpriteId:'npcs'|'white-villagers'; portraitSetId:'npcs'|'white-portraits';
  facingMode:'front-only'; supportedActions:readonly ['idle'];
};
type FeaturedBundle=Character & {
  version:2; worldSpriteId:'white-villagers-motion'; portraitSetId:'white-portraits-moods';
  facingMode:'front-and-glances'; supportedActions:readonly ['idle',IdentityGesture];
  frames:readonly [FrameRect,FrameRect,FrameRect,FrameRect,FrameRect,FrameRect,FrameRect];
  expressions:Readonly<Record<CharacterExpression,FrameRect>>;
};
export type CharacterBundle=FixedBundle|FeaturedBundle;
export const characterBundles = new Map<string, FixedBundle>(
  appearanceId.options.map((appearance,index)=>{
    const fixed=whitebriarAppearances.findIndex(id=>id===appearance);
    return [appearance,{id:'character/'+appearance+'/1',version:1,profileId:ADVENTURE_PRESENTATION,appearance,
      worldSpriteId:fixed<0?'npcs':'white-villagers',portraitSetId:fixed<0?'npcs':'white-portraits',
      facingMode:'front-only',mobility:'fixed',supportedActions:['idle'],
      frameRect:fixed<0?[(index+3)*16,0,16,24]:[fixed*24,0,24,24],
      portraitRect:fixed<0?[(index+3)*16,5,16,16]:[fixed*48,0,48,48],
      footAnchor:fixed<0?[8,24]:[12,24]}];
  })
);
const identityGestures=['unfold-map','raise-shield','serve-bread'] as const;
export const featuredBundles = new Map<string,FeaturedBundle>(
  whitebriarAppearances.map((appearance,index)=>{
    const world=(column:number):FrameRect=>[column*24,index*24,24,24];
    const face=(column:number):FrameRect=>[column*48,index*48,48,48];
    return [appearance,{
      id:'character/'+appearance+'/2',version:2,profileId:ADVENTURE_PRESENTATION,appearance,
      worldSpriteId:'white-villagers-motion',portraitSetId:'white-portraits-moods',
      facingMode:'front-and-glances',mobility:'fixed',supportedActions:['idle',identityGestures[index]],
      frameRect:world(0),portraitRect:face(0),footAnchor:[12,24],
      frames:[world(0),world(1),world(2),world(3),world(4),world(5),world(6)],
      expressions:{neutral:face(0),intent:face(1),resolve:face(2)}
    }];
  })
);
export function characterBundle(appearance:string, id?:string|null, entityId?:string):CharacterBundle|undefined {
  const fixed=characterBundles.get(appearance);
  const featured=entityId==='seed/white/'+appearance ? featuredBundles.get(appearance) : undefined;
  if(id==null) return featured ?? fixed;
  if(id===featured?.id) return featured;
  if(id===fixed?.id) return fixed;
}
export function presentationChoices() {
  return {
    profile:ADVENTURE_PRESENTATION,
    fixtures:fixtureStates,
    props:propKinds.flatMap(kind=>Array.from({length:propVariants(kind)},(_,i)=>[kind,propAssetId(kind,i),i])),
    compositions:[['entry-grove','入口双橡树'],['shelter-grove','大橡树与低草'],['roadside-grove','小橡树与草边石']],
    recipes:Object.entries(siteRecipes).map(([id,r])=>[id,r.use,r.palette,r.local,r.atmosphere,
      [...new Set(r.props.map(([kind])=>kind))]]),
    recipePlacement:'每张图最多选一个。按 16px 网格摆放，以脚底中央为锚点；树和高物件让开入口、交谈圈和危险格。',
    people:[...characterBundles.values()].filter(b=>!featuredBundles.has(b.appearance))
      .map(b=>[b.appearance,b.id,b.mobility,b.supportedActions]),
    featuredPeople:[...featuredBundles.values()].map(b=>['seed/white/'+b.appearance,b.id,b.supportedActions]),
    encounters:Object.entries(encounterAssets)
  };
}
type VisualPersona = {appearanceId:string; bundleId?: string | null};
type VisualProp = {kind:string;variant:number;assetId?:string|null};
type VisualEncounter = {behavior:keyof typeof encounterAssets;assetId?:string|null};
type VisualMap = {
  props:readonly VisualProp[];
  places:readonly {id:string;kind:string;appearance?:string;persona?:VisualPersona}[];
  encounters?:readonly VisualEncounter[];
  episode?:{
    site?:{props:readonly VisualProp[];encounters?:readonly VisualEncounter[];people?:readonly {id:string;persona?:VisualPersona|null;fixture?:unknown;propView?:string}[]}|null;
    moments:readonly {choices:readonly {visitor?:{id:string;persona?:VisualPersona|null}|null}[]}[];
  };
};
export function assetGap(location:string, explanation:string): never {
  throw Error('asset_gap '+location+'：'+explanation);
}
export function checkProp(prop:VisualProp, location:string) {
  const {kind,variant,assetId}=prop;
  if(!propKinds.includes(kind as PropKind)) assetGap(location+'.kind','未批准的地物 '+kind);
  if(variant<0 || variant>=propVariants(kind)) assetGap(location+'.variant','该地物没有变体 '+variant);
  if(assetId!=null && assetId!==propAssetId(kind,variant)) assetGap(location+'.assetId','未批准该地物资源 '+assetId);
  return propImageIds(kind,variant);
}
export function collectPresentation(map:VisualMap) {
  const ids = new Set(['ground','player','player-actions']);
  function add(id:string|undefined) {if(id) ids.add(id);}
  function props(items:readonly VisualProp[], prefix:string) {
    items.forEach((prop,i)=>checkProp(prop,prefix+'['+i+']').forEach(add));
  }
  function person(id:string, appearance:string, bundle:string|null|undefined, location:string) {
    const record=characterBundle(appearance,bundle,id);
    if(!record) assetGap(location+'.bundleId','人物 '+id+' 的外观与套装不匹配');
    add(record.worldSpriteId);add(record.portraitSetId);
  }
  props(map.props,'props');
  if(map.episode?.site) {
    props(map.episode.site.props,'episode.site.props');
    map.episode.site.people?.forEach((p,i)=>{
      if(p.fixture) add(fixtureSheet);
      if(p.propView==='bench') propImageIds('bench',0).forEach(add);
      if(p.persona) person(p.id,p.persona.appearanceId,p.persona.bundleId,'episode.site.people['+i+'].persona');
    });
  }
  map.places.forEach((p,i)=>{
    if(p.kind==='merchant' || p.kind==='speaker')
      person(p.id,p.persona?.appearanceId ?? p.appearance ?? appearanceFor(p.id),p.persona?.bundleId,'places['+i+'].persona');
    if(p.kind==='grain' || p.kind==='herb') add('decor');
  });
  for(const [i,moment] of (map.episode?.moments ?? []).entries()) {
    for(const [j,choice] of moment.choices.entries()) {
      const v=choice.visitor;
      if(v) person(v.id,v.persona?.appearanceId ?? appearanceFor(v.id),v.persona?.bundleId,
        'episode.moments['+i+'].choices['+j+'].visitor.persona');
    }
  }
  (map.episode?.site?.encounters ?? map.encounters ?? []).forEach((e,i)=>{
    const asset=encounterAssets[e.behavior];
    if(e.assetId!=null && e.assetId!==asset) assetGap('encounters['+i+'].assetId','资源不能执行 '+e.behavior);
    if(!asset.startsWith('builtin/')) add(asset);
  });
  return [...ids].sort();
}
export function bindPresentation(map:VisualMap) {
  return {profileId:ADVENTURE_PRESENTATION,assets:collectPresentation(map).map(id=>{
    const asset=assetCatalog.get(id);
    if(!asset) assetGap(id,'未登记的共享资源');
    return {id,version:asset.version,contentHash:asset.contentHash};
  })};
}
export function resolvePresentation(map:VisualMap, dependencies:z.infer<typeof presentationDependenciesSchema>) {
  const expected=collectPresentation(map), declared=new Map(dependencies.assets.map(ref=>[ref.id,ref]));
  if(declared.size!==expected.length || dependencies.assets.length!==expected.length)
    assetGap('manifest.presentationDependencies','共享资源清单重复或与实际使用不符');
  return expected.map(id=>{
    const pinned=declared.get(id), asset=pinned&&assetVersions.get(presentationKey(pinned));
    if(!asset ||
       !asset.compatibleProfiles.includes(dependencies.profileId)) assetGap('manifest.presentationDependencies.'+id,'未批准的资源版本或风格');
    return asset;
  });
}
export function verifyFrame(asset:AssetRecord, rect:FrameRect) {
  const [x,y,w,h]=rect;
  if(!rect.every(Number.isInteger) || x<0 || y<0 || w<1 || h<1 || x+w>asset.width || y+h>asset.height)
    assetGap(asset.id+'.frameRect',JSON.stringify(rect)+' 超出图集范围');
}
export function verifyPngHeader(asset:AssetRecord, bytes:Uint8Array) {
  const png = [137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82];
  if(bytes.length!==asset.sizeBytes || bytes.length<33 || !png.every((b,i)=>bytes[i]===b))
    assetGap(asset.id,'PNG 长度或表头不符');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(view.getUint32(16)!==asset.width || view.getUint32(20)!==asset.height ||
     asset.width>1024 || asset.height>1024 || asset.sizeBytes>1024*1024)
    assetGap(asset.id,'PNG 尺寸或解码预算不符');
  for(const slices of Object.values(propSlices)) for(const [id,rect] of slices ?? [])
    if(id===asset.id) verifyFrame(asset,rect);
  for(const kind of groveIds) for(const piece of grovePieces(kind)!)
    if(piece.asset===asset.id) verifyFrame(asset,piece.rect);
  for(const bundle of characterBundles.values()) {
    if(bundle.worldSpriteId===asset.id) verifyFrame(asset,bundle.frameRect);
    if(bundle.portraitSetId===asset.id) verifyFrame(asset,bundle.portraitRect);
  }
  for(const bundle of featuredBundles.values()) {
    if(bundle.worldSpriteId===asset.id) for(const frame of bundle.frames) verifyFrame(asset,frame);
    if(bundle.portraitSetId===asset.id) for(const frame of Object.values(bundle.expressions)) verifyFrame(asset,frame);
  }
  for(const frame of asset.clip?.frames ?? []) verifyFrame(asset,frame.rect as FrameRect);
  for(const [id,rect] of requiredFrames) if(id===asset.id) verifyFrame(asset,rect);
}
const requiredFrames:readonly PropSlice[] = [
  [fixtureSheet,[0,0,64,128]],
  ['ground',[0,0,128,64]],['player',[160,160,32,32]],['player',[96,256,32,32]],['player-actions',[48,288,48,48]],
  ['npcs',[144,0,16,24]],['slime',[448,128,64,64]],['skeleton',[160,160,32,32]],['skeleton',[96,288,32,32]],
  ['soldier-idle',[500,0,100,100]],['soldier-walk',[700,0,100,100]],
  ['soldier-attack',[500,0,100,100]],['soldier-hurt',[300,0,100,100]],['soldier-death',[300,0,100,100]]
];
