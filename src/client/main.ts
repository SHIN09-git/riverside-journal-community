import Phaser from 'phaser';
import { readTripSwitch, tripSwitchForSave } from './trip-switch';
import { WIDTH, HEIGHT, TILE } from '../../content/seed/regions';
import { WorldStore, newAdventure } from '../world/store';
import { PackageManager, restoreWorld } from '../runtime/packages';
import { MarketRules } from '../runtime/market';
import { MechanismDesk } from '../runtime/mechanisms';
import { AssetLoadingScene } from './asset-loading';
import { SaveCoordinator, exportSave, verifyTransfer, type SaveStatus } from '../world/save';
import { identify, scoped } from '../runtime/install';
import { WorldScene } from './scene';
import { GameUI } from './ui';
import { iconUrl } from './icons';
import {whitePlaceNames} from '../world/white-place-names';
import {playPanorama} from './opening-panorama';

const worldPreview=new URLSearchParams(location.search).get('worlds')==='demo';
if(!worldPreview)playPanorama(document.getElementById('opening')!);
document.getElementById('opening-places')!.textContent=whitePlaceNames.village+' · '+whitePlaceNames.pass;

function blocked(title: string, detail: string, raw?: unknown) {
  const app = document.getElementById('app')!;
  document.getElementById('opening')!.hidden = true;
  app.inert = false;
  app.innerHTML = '<main class="boot"><h1></h1><p></p><div></div></main>';
  app.querySelector('h1')!.textContent = title;
  app.querySelector('p')!.textContent = detail;
  if (raw !== undefined) {
    const b = document.createElement('button');
    b.textContent = '导出原存档';
    b.onclick = () => exportSave(raw);
    app.querySelector('div')!.append(b);
  }
  const b = document.createElement('button');
  b.textContent = '重新打开';
  b.onclick = () => location.reload();
  app.querySelector('div')!.append(b);
}
async function startGame(buildId: string) {
  let coordinator: SaveCoordinator | undefined;
  let raw: unknown;
  let game: Phaser.Game | undefined;
  try {
    let ui: GameUI | undefined;
    const switches = readTripSwitch();
    const saves = await SaveCoordinator.open((s: SaveStatus) => ui?.saveStatus(s));
    coordinator = saves;
    raw = await saves.load();
    if (raw === undefined && await saves.legacy() &&
        confirm('此地址曾使用共用存档。只有在确认它属于这份安装，且旧游戏页已关闭后才复制。取消则全新开始，旧库保留。')) {
      await saves.copyLegacy();
      raw = await saves.load();
    }
    const loaded = await restoreWorld(raw === undefined ? newAdventure(buildId) : raw, buildId);
    const store = new WorldStore(loaded.state, loaded.catalog,
      (before, after, events) => saves.commitWorld(before, after, events));
    store.allowTrips = tripSwitchForSave(await switches, loaded.state.shortTrip?.state === 'active');
    ui = new GameUI(store, saves);
    const view = ui;
    view.director.prepare();
    const assets = new AssetLoadingScene();
    const rules = new MarketRules(store, (previous, next) => saves.commitActivation(previous, next));
    view.desk = rules.desk;
    const mechanisms = new MechanismDesk(store, view.toast);
    view.mechanisms = mechanisms;
    const packages = new PackageManager(store, saves, {
      prepare: async (pack) => {
        await assets.prepare(pack);
        await rules.prepare(pack);
        await mechanisms.prepare(pack);
      },
      release: (hash) => { assets.release(hash);rules.release(hash);mechanisms.release(hash); },
      activated: pack=>{if(store.state.player.region!==pack.region.id) assets.releaseTerrain(pack.descriptor.contentHash);},
      staged: pack=>view.journey.staged(pack),
      timing: receipt=>view.director.markPackageTiming(receipt),
      loadFailed: hash=>view.director.trace.mark({kind:'loadFailed',hash,reason:'asset_or_package'}),
      canActivate: view.canActivate,
      safe: view.isSafe,
      safeForEpisode: view.isSafeForEpisode,
      updated: view.updateDelivery,
      notice: view.toast
    });
    view.packages = packages;
    view.prepareBackup = packs => assets.verifyBackup(packs);
    const scene = new WorldScene(store, {
      paused: view.isPaused,
      fieldTone: (pitch, root) => view.audio.note(pitch, root),
      played: (delta, playing) => {
        if (playing && !document.hidden) view.director.trace.controllable();
        mechanisms.frame(delta, playing);
        view.audio.frame(playing, view.audioMode(), delta);
      },
      failed:()=>view.audio.play('fail'),
      interact: view.interact,
      observeWater: view.observeWater,
      touchStar: view.touchStar,
      toast: view.toast,
      entered: () => {
        view.entered();
        view.journey.start();
        view.director.start();
        packages.start();
        const url = new URL(location.href);
        const letter = url.searchParams.get('letter');
        if (letter === 'north' || letter === 'grain') {
          url.searchParams.delete('letter');
          history.replaceState(history.state, '', url);
          if (!store.state.activePackages.some((p) => p.anchorId === 'seed/north-road/exit'))
            void view.deliverMarket(letter === 'grain' ? 'tide-granary' : 'north-fair');
        }
      }
    });
    view.scene = scene;
    game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: 'phaser',
      width: WIDTH * TILE,
      height: HEIGHT * TILE,
      transparent: true, // The scene already supplies an opaque terrain or its border at every pixel.
      scene: [assets],
      pixelArt: true,
      antialias: false,
      roundPixels: true,
      banner: false,
      audio: { noAudio: true }, // GameAudio owns the single Web Audio context and local volume preference.
      input: { keyboard: false },
      fps: { target: 60 },
      scale: { mode: Phaser.Scale.RESIZE }
    });
    await assets.prepareCore();
    const suspended:((draft:WorldStore)=>void)[]=[];
    for (const pack of loaded.packs) {
      await assets.prepare(pack);
      if(store.state.player.region!==pack.region.id) assets.releaseTerrain(pack.descriptor.contentHash);
      const mechanic = pack.region.mechanic;
      if (mechanic && !store.state.mechanisms?.[mechanic.moduleId]?.suspended) {
        try { await mechanisms.prepare(pack); }
        catch (error) {
          suspended.push(draft => draft.suspendMechanic(mechanic.moduleId,
            error instanceof Error ? error.message : '未能打开本地保存的机关。'));
        }
      }
      const rule = pack.descriptor.manifest.rule;
      if (rule && !store.state.moduleStates[rule.moduleId].suspended) {
        try {
          await rules.prepare(pack, true);
        } catch {
          suspended.push(draft => draft.suspendMarket(rule.moduleId, '粮秤暂歇，规则未能启动。可以从南门返回。'));
        }
      }
    }
    await saves.installLoaded(raw,store.state);
    for(const suspend of suspended) await store.perform(suspend);
    game.scene.add('world', scene, true);
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!;
    favicon.href = iconUrl('brand');
  } catch (error) {
    game?.destroy(true);
    console.error(error);
    blocked(
      '暂时无法打开无名旅人拒绝终章',
      error instanceof Error ? error.message : '读取本地存档时遇到了问题。',
      raw
    );
    // Only offer recoverable checkpoints. Never edit the original or a backup in place.
    if (coordinator && raw !== undefined) {
      const db = coordinator;
      for (const [slot, backup] of Object.entries(await db.checkpoints().catch(() => ({})))) {
        if (!backup) continue;
        try {
          const loaded = await restoreWorld(backup.world, buildId);
          await verifyTransfer(loaded.state);
          const button = document.createElement('button');
          button.dataset.restore = slot;
          button.textContent = '恢复' + (slot === 'manual' ? '手动存档' : '上一次进度') + '（新分支）';
          button.onclick = async () => {
            if (!confirm('保留损坏原文和原槽，另开分支继续？')) return;
            try {
              await db.rescue(loaded.state, raw);
              location.reload();
            } catch {
              button.textContent = '恢复未完成，请重新打开重试。';
            }
          };
          document.querySelector('.boot div')?.append(button);
        } catch { /* Invalid or incomplete checkpoints cannot be restored. */ }
      }
    }
  }
}
// Scope both the normal game and the optional waybook before opening any browser store.
async function boot() {
  const info = import.meta.env.DEV
    ? { buildId: 'riverside-m3-dev', installation: 'development' }
    : await fetch('./build.json', { cache: 'no-store' }).then(response => response.json());
  identify(info.installation);
  if(worldPreview) {
    document.getElementById('opening')!.hidden=true;
    void import('./world-lab').then(m=>m.openDemo()).catch(error=>blocked('暂时无法打开跨界路书',String(error)));
  } else if (navigator.locks) {
    void navigator.locks.request(scoped('riverside-journal-writer'), { ifAvailable: true }, async (lock) => {
      if (!lock) {
        blocked('游戏已在另一个标签页打开', '回到原标签页继续游玩，或关闭它后在这里重新打开。');
        return;
      }
      const left = new Promise<void>((resolve) =>
        window.addEventListener('pagehide', () => resolve(), { once: true })
      );
      await startGame(info.buildId);
      await left;
    });
  } else blocked('当前浏览器无法锁定本地存档', '请用支持 Web Locks 的浏览器打开本地游戏。');
}
void boot().catch(error => blocked('暂时无法读取本机安装', String(error)));
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
