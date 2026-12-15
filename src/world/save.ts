import { newAdventure, type World } from './store';
import type { PlayerEventV2 } from '../contracts/observation';
import type { PackTarget } from '../contracts/content';
import {forkWorld} from './versions';

import {scoped} from '../runtime/install';
const DB_NAME = 'riverside-journal';
const STORE = 'worlds';
const OUTBOX = 'author_outbox';
export type SaveStatus = 'pending' | 'saved' | 'error';
export type Checkpoint = { world: World; place: string; at: number };
export type Slot = 'manual' | 'previous';
export class SaveCoordinator {
  private tail: Promise<void> = Promise.resolve();
  private ticket = 0;
  private constructor(
    private db: IDBDatabase,
    private report: (s: SaveStatus) => void
  ) {}
  static async open(report: (s: SaveStatus) => void): Promise<SaveCoordinator> {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(scoped(DB_NAME), 2);
      let blocked=false;
      req.onblocked=()=>{blocked=true;reject(Error('旧标签页正在使用这份存档，请关闭旧页后重新打开。'));};
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        if (!db.objectStoreNames.contains(OUTBOX)) {
          const outbox = db.createObjectStore(OUTBOX, {keyPath: ['worldId','branchId','eventId']});
          outbox.createIndex('by_sequence', ['worldId','branchId','eventSeq']);
        }
      };
      req.onsuccess=()=>{
        if(blocked){req.result.close();return;}
        req.result.onversionchange=()=>{req.result.close();report('error');};
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    });
    return new SaveCoordinator(db, report);
  }
  async legacy(){
    return scoped(DB_NAME)!==DB_NAME && !!indexedDB.databases &&
      (await indexedDB.databases()).some(row=>row.name===DB_NAME);
  }
  async copyLegacy(){
    const old=await new Promise<IDBDatabase>((resolve,reject)=>{
      const r=indexedDB.open(DB_NAME);
      r.onupgradeneeded=()=>r.transaction?.abort();
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });
    try{
      const names=[STORE,OUTBOX].filter(n=>old.objectStoreNames.contains(n));
      if(!names.includes(STORE))throw Error('这份旧库没有可用的存档。');
      const rows=await new Promise<{name:string;keys:IDBValidKey[];values:unknown[]}[]>((resolve,reject)=>{
        const tx=old.transaction(names,'readonly');
        const reads=names.map(name=>({name,keys:tx.objectStore(name).getAllKeys(),values:tx.objectStore(name).getAll()}));
        tx.oncomplete=()=>resolve(reads.map(r=>({name:r.name,keys:r.keys.result,values:r.values.result})));
        tx.onabort=()=>reject(tx.error);
      });
      if(!rows[0].keys.includes('current'))throw Error('旧库没有当前档。');
      await new Promise<void>((resolve,reject)=>{
        const tx=this.db.transaction(names,'readwrite');
        for(const row of rows)row.values.forEach((value,i)=>row.name===STORE?
          tx.objectStore(row.name).add(value,row.keys[i]):tx.objectStore(row.name).add(value));
        tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
      });
    }finally{old.close();}
  }
  async rescue(backup:World,raw:unknown){
    await this.enqueue(()=>new Promise<void>((resolve,reject)=>{
      const tx=this.db.transaction(STORE,'readwrite'),worlds=tx.objectStore(STORE);
      const current=worlds.get('current');
      current.onsuccess=()=>{
        try{
          if(JSON.stringify(current.result)!==JSON.stringify(raw)){tx.abort();return;}
          worlds.add(current.result,'damaged-'+Date.now());worlds.put(forkWorld(backup),'current');
        }catch{tx.abort();}
      };
      tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('原档已变动，未执行恢复。'));
    }));
  }
  load(): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const req = this.db.transaction(STORE).objectStore(STORE).get('current');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  schedule(world: World): Promise<void> {
    return this.enqueue(() => this.write(world));
  }
  installLoaded(raw:unknown,next:World):Promise<void> {
    if(raw===undefined) return this.schedule(next);
    const previous=raw as Pick<World,'worldId'|'branchId'|'stateRevision'> & {schemaVersion:number};
    if(previous.schemaVersion===next.schemaVersion && previous.stateRevision===next.stateRevision) return Promise.resolve();
    return this.enqueue(()=>this.write(next,false,previous,undefined,[],previous.schemaVersion===1));
  }
  private enqueue(operation: () => Promise<void>) {
    const ticket = ++this.ticket;
    this.report('pending');
    const job = this.tail.then(operation);
    this.tail = job.then(
      () => {
        if (ticket === this.ticket) this.report('saved');
      },
      () => {
        if (ticket === this.ticket) this.report('error');
      }
    );
    return job;
  }
  commitActivation(previous: World, next: World) {
    return this.enqueue(() => this.write(next, false, previous));
  }
  commitWorld(previous: World, next: World, events: PlayerEventV2[]) {
    return this.enqueue(() => this.write(next, false, previous, undefined, events));
  }
  pendingEvents(target: PackTarget, throughEventSeq=Number.MAX_SAFE_INTEGER): Promise<PlayerEventV2[]> {
    return new Promise((resolve, reject) => {
      const prefix = [target.worldId, target.branchId];
      const range = IDBKeyRange.bound([...prefix, 0], [...prefix, throughEventSeq]);
      const req = this.db.transaction(OUTBOX).objectStore(OUTBOX).index('by_sequence').getAll(range, 32);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  acknowledge(target: PackTarget, ids: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(OUTBOX, 'readwrite');
      for (const id of ids) tx.objectStore(OUTBOX).delete([target.worldId, target.branchId, id]);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? Error('无法保存作者回执。'));
    });
  }
  async loadBackup(backup: World): Promise<void> {
    const restored = forkWorld(backup);
    await this.enqueue(() => this.write(restored, true));
  }
  async checkpoints(): Promise<Partial<Record<Slot, Checkpoint>>> {
    await this.tail;
    const store = this.db.transaction(STORE).objectStore(STORE);
    const read = (key: Slot) => new Promise<Checkpoint | undefined>((resolve, reject) => {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const [manual, previous] = await Promise.all([read('manual'), read('previous')]);
    return { manual, previous };
  }
  saveGame(world: World, place: string) {
    return this.enqueue(() => this.write(world, false, undefined, { key: 'manual', world, place }));
  }
  startNew(world: World, place: string) {
    const fresh = newAdventure(world.buildId);
    return this.enqueue(() => this.write(fresh, true, world, { key: 'previous', world, place }));
  }
  private write(world: World, replace = false, previous?: Pick<World,'worldId'|'branchId'|'stateRevision'>,
    checkpoint?: { key: Slot; world: World; place: string }, events: PlayerEventV2[] = [], preserveOriginal=false): Promise<void> {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(events.length ? [STORE, OUTBOX] : STORE, 'readwrite'),
        bucket = transaction.objectStore(STORE);
      const prior = bucket.get('current');
      prior.onsuccess = () => {
        const old = prior.result as World | undefined;
        if (
          previous &&
          (!old ||
            old.worldId !== previous.worldId ||
            old.branchId !== previous.branchId ||
            old.stateRevision !== previous.stateRevision)
        ) {
          transaction.abort();
          return;
        }
        if (
          replace ||
          !old ||
          (old.worldId === world.worldId &&
            old.branchId === world.branchId &&
            old.stateRevision <= world.stateRevision)
        ) {
          try {
            if(preserveOriginal) bucket.put(old,'before-v2');
            bucket.put(world, 'current');
            const recordedAt=Date.now();
            for (const event of events) transaction.objectStore(OUTBOX).add({...event,recordedAt});
            if (checkpoint) bucket.put({ world: checkpoint.world, place: checkpoint.place, at: Date.now() }, checkpoint.key);
          } catch (error) {
            try { transaction.abort(); } catch { /* Already aborted by the storage engine. */ }
            reject(error);
          }
        } else if (checkpoint) transaction.abort();
        // An earlier autosave can arrive after activation or after a backup was restored.
        // Finishing its read-only transaction leaves the newer snapshot in place.
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? Error('较新的存档已存在。'));
      transaction.onerror = () => reject(transaction.error);
    });
  }
}
export function exportSave(world: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(world, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = '无名旅人拒绝终章-存档.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
export function transferEvidence(world:World){
  const order=world.upcomingPlan,trip=world.shortTrip;
  const fields=Object.entries(world.fields??{}).flatMap(([hash,row])=>row.eventId&&row.result?
    [{hash,region:row.region,kind:row.kind,result:row.result,eventId:row.eventId}]:[]);
  if(!['queued','binding'].includes(order?.status??'')&&trip?.state!=='active'&&!fields.length)return;
  return {worldId:world.worldId,branches:[...world.ancestry.map(({branchId,throughEventSeq})=>({branchId,throughEventSeq})),
    {branchId:world.branchId,throughEventSeq:world.eventSeq}],order,trip,fields};
}
export async function verifyTransfer(world:World){
  const proof=transferEvidence(world);if(!proof)return;
  const result=await fetch('/api/transfer/check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(proof),signal:AbortSignal.timeout(12000)});
  if(!result.ok||!(await result.json()).ok)
    throw Error('缺少原旅程的预约、同行或现场凭据。请在原机等同步完成后重新导出，关闭游戏并补回整个运行目录（含 observations 和 packages），再重新启动导入。仅有地图不能证明曾经答应同行。');
}
