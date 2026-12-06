import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {marketReel} from '../src/client/market-music.ts';
import {fixtureObservation} from '../src/contracts/site-fixtures.ts';

const tracks=new Map();
export const performanceEvidenceFile='quality-performance.json';

export function matchesMarketReel(buffer) {
  const rate=buffer?.sampleRate;
  if(!Number.isInteger(rate) || rate<8000 || rate>192000 || buffer.taps?.length!==16) return false;
  if(!tracks.has(rate)) {
    marketReel({sampleRate:rate,createBuffer(_channels,length) {
      const samples=new Float32Array(length);
      tracks.set(rate,samples);
      return {getChannelData:()=>samples};
    }});
  }
  const expected=tracks.get(rate);
  return buffer.length===expected.length && buffer.taps.every(([index,value],slot)=>
    index===Math.floor((slot+1)*expected.length/17) && Math.abs(value-expected[index])<1e-6);
}

export async function snapshotPerformance(page,reader,save,{contentHash,regionId}) {
  const target={worldId:save.worldId,branchId:save.branchId};
  const current=save.activePackages.find(ref=>ref.regionId===save.player.region);
  const stamp={at:Date.now(),target,regionId:save.player.region,contentHash:current?.contentHash ?? null,eventSeq:save.eventSeq};
  if(stamp.regionId!==regionId || stamp.contentHash!==contentHash) return {...stamp,status:'different_map'};
  const world=await reader.world(save),region=world.catalog.get(regionId);
  const browser=await page.evaluate(()=>{
    const probe=window.riversideSoundProbe,talk=document.querySelector('#talk-lines');
    const visible=talk && talk.getClientRects().length>0 && document.querySelector('#dialog')?.open;
    let audioSettings=null;
    try {audioSettings=JSON.parse(localStorage.getItem('riverside.sound.v1') ?? 'null');} catch { /* An invalid preference has no receipt. */ }
    return {at:Date.now(),timeOrigin:performance.timeOrigin,visible:!document.hidden,focused:document.hasFocus(),
      mapLabel:document.querySelector('#phaser canvas')?.getAttribute('aria-label') ?? null,
      speaker:visible ? document.querySelector('#talk-speaker')?.innerText.trim() : null,
      lines:visible ? talk.innerText.split('\n').map(line=>line.trim()).filter(Boolean) : [],
      audioSettings,
      output:probe?.level?.() ?? null,loops:probe?.activeLoops?.() ?? []};
  });
  const fixtures=region.places.filter(place=>place.fixture?.kind==='music-stage').map(({id,name,fixture})=>{
    const stateText=fixtureObservation(fixture).text;
    return {id,name,state:fixture.state,readout:browser.speaker===name && browser.lines.includes(stateText)?stateText:null};
  });
  const track=region.episode?.site?.music ?? null;
  const onScreen=!!browser.mapLabel?.startsWith(region.name+'游戏地图') && browser.visible;
  const band=track==='market-reel' && (!fixtures.length || fixtures.some(fixture=>fixture.state==='playing')) &&
    browser.loops.find(voice=>matchesMarketReel(voice.buffer));
  const output=onScreen && browser.focused && band && band.connected && band.state==='running' && band.rms>0 &&
    band.gains.length && band.gains.every(gain=>gain>0) && browser.output>0.0001;
  const readable=onScreen && fixtures.find(fixture=>fixture.state==='playing' && fixture.readout);
  const chapter=save.chapters?.find(chapter=>chapter.rootEventId===region.journey?.rootEventId);
  return {...stamp,at:browser.at,status:'sampled',onScreen,track,fixtures,chapterResult:chapter?.result ?? null,
    view:{mapLabel:browser.mapLabel,speaker:browser.speaker,lines:browser.lines},audioSettings:browser.audioSettings,
    audio:{outputRms:browser.output,trackSource:band || null,trackStartedAt:band ? browser.timeOrigin+band.at : null,observed:!!output},
    playingEvidence:output?'matched_audio_output':readable?'fixture_readout':null};
}

export function observePerformance({page,reader,art}) {
  const data={schemaVersion:'quality-performance/v1',entries:[],choices:[]};
  const persist=()=>writeFile(path.join(art,performanceEvidenceFile),JSON.stringify(data,null,2)+'\n');
  const sample=(ref,save)=>snapshotPerformance(page,reader,save,ref)
    .catch(error=>({status:'unavailable',reason:error.message,at:Date.now()}));
  return {
    async entry(ref,save) {data.entries.push(await sample(ref,save));await persist();},
    async before({ref,map,node,choice,save}) {
      const option=Number(choice.id.split(':')[3]);
      const record={regionId:map.id,contentHash:ref.contentHash,intentEventId:map.journey?.intentEventId ?? null,
        nodeId:node.id,option,actionId:choice.id,label:choice.text,before:await sample(ref,save),after:null};
      data.choices.push(record);
      await persist();
      return record;
    },
    async after(record,{ref,save}) {
      record.after=await sample(ref,save);
      await persist();
    }
  };
}
