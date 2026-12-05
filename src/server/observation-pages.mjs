import { observationPayload, pagedObservation, snapshotPage, snapshotPageSize } from '../contracts/observation.ts';

export class ObservationProtocolError extends Error {
  constructor(message,status=400) {
    super(message);
    this.status=status;
  }
}

// Incomplete uploads are disposable. Only the committed observation is written to disk.
const transfers=new Map();
const lifetime=10*60*1000;
const stagedLimit=16*1024*1024;
const maxTransfers=32;
let staged=0;
function remove(key,transfer) {
  transfers.delete(key);
  staged-=transfer.length;
}
function touch(key,transfer) {
  transfers.delete(key);
  transfers.set(key,transfer);
  transfer.at=Date.now();
}
function prune() {
  const cutoff=Date.now()-lifetime;
  for (const [key,transfer] of transfers) {
    if(transfer.at>=cutoff) break;
    remove(key,transfer);
  }
}
const address=(target,id)=>target.worldId+'/'+target.branchId+'/'+id;
const sameVersion=(a,b)=>a.snapshotStateRevision===b.snapshotStateRevision && a.snapshotEventSeq===b.snapshotEventSeq;

export function receiveSnapshotPage(raw) {
  const {target,id,index,data,pages,snapshotStateRevision,snapshotEventSeq}=snapshotPage.parse(raw);
  prune();
  const key=address(target,id);
  let transfer=transfers.get(key);
  if (!transfer) {
    if(index!==0) return {next:0};
    transfer={snapshotStateRevision,snapshotEventSeq,pages,parts:[],length:0};
  } else if (transfer.pages!==pages || !sameVersion(transfer,raw) ||
      index<transfer.parts.length && transfer.parts[index]!==data) {
    throw new ObservationProtocolError('同一观察编号收到不同版本或页面。');
  }
  touch(key,transfer);
  if(index===transfer.parts.length) {
    while (staged+data.length>stagedLimit || transfers.size>maxTransfers) {
      const [oldest,upload]=transfers.entries().next().value;
      remove(oldest,upload);
    }
    transfer.parts.push(data);
    transfer.length+=data.length;
    staged+=data.length;
  }
  return {next:transfer.parts.length};
}

export function restorePagedObservation(raw) {
  const {snapshotId,schemaVersion,...header}=pagedObservation.parse(raw);
  prune();
  const key=address(header.target,snapshotId),transfer=transfers.get(key);
  if(!transfer || transfer.parts.length!==transfer.pages)
    throw new ObservationProtocolError('snapshot-missing',409);
  if(!sameVersion(transfer,header))
    throw new ObservationProtocolError('观察页与行动批次的版本不符。');
  touch(key,transfer);
  transfer.payload ??= observationPayload.parse(JSON.parse(transfer.parts.join('')));
  return {...header,...transfer.payload,schemaVersion:2};
}
