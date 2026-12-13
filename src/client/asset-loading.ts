import Phaser from 'phaser';
import { textureKey, type PreparedMap } from '../contracts/content';
import { terrainArt } from './terrain-art';
import {villageGround, legacyVillageGround, legacyVillageGroundKey, legacyVillageGroundUrl} from './village-ground';
import {assetCatalog,assetGap,LEGACY_PRESENTATION,presentationKey,type AssetRecord} from '../contracts/assets';
import {decodeSharedImage,sharedKey} from './presentation';
import {inkCanvas} from './world-ink';

export class AssetLoadingScene extends Phaser.Scene {
  private awake!: () => void;
  readonly ready = new Promise<void>((resolve) => {
    this.awake = resolve;
  });
  private tail: Promise<void> = Promise.resolve();
  private readonly sharedOwners = new Map<string, Set<string>>();
  private readonly ownerKeys = new Map<string, Set<string>>();
  constructor() {
    super({ key: 'package-assets', visible: false });
  }
  preload() {
    this.load.image(legacyVillageGroundKey, legacyVillageGroundUrl);
  }
  create() {
    this.awake();
  }
  prepare(pack: PreparedMap) {
    return this.enqueue(() => this.loadMap(pack));
  }
  verifyBackup(packs:readonly PreparedMap[]) {
    return this.enqueue(async () => {
      for(const pack of packs) {
        const hash=pack.descriptor.contentHash;
        const prepared=this.ownerKeys.has(hash);
        try { await this.loadMap(pack); }
        finally { if(!prepared) this.release(hash); }
      }
    });
  }
  private enqueue(job:()=>Promise<void>) {
    const work = this.tail.then(job);
    this.tail = work.catch(() => {});
    return work;
  }
  async prepareCore() {
    await this.ready;
    const records=[...assetCatalog.values()];
    await this.acquireShared('seed',records.filter(asset=>asset.core));
    for(const asset of records.filter(asset=>asset.clip))
      await this.acquireShared(asset.id,[asset]).catch(error=>console.warn(String(error)));
  }
  private async acquireShared(owner:string, records:readonly AssetRecord[]) {
    if(this.ownerKeys.has(owner)) return;
    const keys = new Set<string>();
    this.ownerKeys.set(owner,keys);
    try {
      for(const record of records) {
        const key=presentationKey(record);
        if(!this.textures.exists(key)) {
          const texture=this.textures.addImage(key,await decodeSharedImage(record));
          if(!texture) assetGap(record.id,'无法创建共享纹理');
          texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
        }
        const owners=this.sharedOwners.get(key) ?? new Set<string>();
        owners.add(owner);
        this.sharedOwners.set(key,owners);
        keys.add(key);
      }
    } catch(error) {
      this.releaseShared(owner);
      throw error;
    }
  }
  private releaseShared(owner:string) {
    for(const key of this.ownerKeys.get(owner) ?? []) {
      const owners=this.sharedOwners.get(key);
      owners?.delete(owner);
      if(!owners?.size) {
        this.sharedOwners.delete(key);
        for(const derived of this.textures.getTextureKeys())
          if(derived.startsWith(key+'/')) this.textures.remove(derived);
        this.textures.remove(key);
      }
    }
    this.ownerKeys.delete(owner);
  }
  release(hash:string) {
    this.releaseShared(hash);
    const prefix='pack/'+hash+'/';
    for(const key of this.textures.getTextureKeys()) if(key.startsWith(prefix)) this.textures.remove(key);
  }
  releaseTerrain(hash:string) {
    const land=textureKey(hash,'terrain');if(this.textures.exists(land)) this.textures.remove(land);
  }
  private async loadMap(pack: PreparedMap) {
    await this.ready;
    const hash = pack.descriptor.contentHash,
      urls: string[] = [],
      keys: string[] = [];
    const alreadyOwned = this.ownerKeys.has(hash);
    try {
      await this.acquireShared(hash,pack.presentationAssets);
      for (const [file, bytes] of pack.assets) {
        const key = textureKey(hash, file);
        if (this.textures.exists(key)) continue;
        const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes).buffer], { type: 'image/png' }));
        urls.push(url);
        keys.push(key);
        this.load.image(key, url);
      }
      if (keys.length)
        await new Promise<void>((resolve, reject) => {
          const failed: string[] = [];
          const onError = (f: Phaser.Loader.File) => failed.push(f.key);
          this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onError);
          this.load.once(Phaser.Loader.Events.COMPLETE, () => {
            this.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onError);
            if (failed.length || keys.some((k) => !this.textures.exists(k)))
              reject(Error('地图图片未能全部解码。'));
            else resolve();
          });
          this.load.start();
        });
      const land = textureKey(hash, 'terrain');
      if(pack.region.presentationProfile!==LEGACY_PRESENTATION) for(const key of keys) {
        const img=this.textures.get(key).getSourceImage() as HTMLImageElement;
        const canvas=document.createElement('canvas');
        canvas.width=img.width;canvas.height=img.height;
        canvas.getContext('2d')!.drawImage(img,0,0);
        this.textures.remove(key);
        this.textures.addCanvas(key,inkCanvas(canvas))!.setFilter(Phaser.Textures.FilterMode.NEAREST);
      }
      if (!this.textures.exists(land)) {
        const legacy=pack.region.presentationProfile===LEGACY_PRESENTATION;
        const key=legacy?legacyVillageGroundKey:sharedKey('ground',pack.region);
        if(!this.textures.exists(key)) assetGap(key,'缺少地形纹理');
        const sheet = this.textures.get(key).getSourceImage() as HTMLImageElement;
        const surface = pack.region.grid
          ? (legacy?legacyVillageGround:villageGround)(pack.region, sheet) : terrainArt(pack.region);
        this.textures.addCanvas(land, surface)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
      }
    } catch (error) {
      for (const key of keys) if (this.textures.exists(key)) this.textures.remove(key);
      if(!alreadyOwned) this.releaseShared(hash);
      throw error;
    } finally {
      urls.forEach((url) => URL.revokeObjectURL(url));
    }
  }
}
