// A little reel in G. The stage plays a complete round of eight 4-bar phrases.
// Instruments share a bank of short attacks, so arranging a long piece doesn't
// require a large, uncompressed file or an oscillator for every note in the room.
export const reelTickMs=235;
const phraseTicks=32;
const phrases=8;
export const reelDurationMs=phrases*phraseTicks*reelTickMs;
const head=[67,69,71,74,76,74,71,69, 67,71,74,79,78,74,71,69,
            72,69,67,64,66,69,74,76, 74,71,69,66,67,69,67,0];
const answer=[71,74,79,0,76,74,71,0, 69,66,62,66,69,0,69,71,
              72,76,79,76,74,71,67,69, 66,69,74,66,67,0,62,64];
const turn=[64,67,71,0,74,71,69,67, 66,62,59,62,66,0,69,71,
            72,69,64,67,69,72,76,0, 74,69,66,69,74,0,74,0];
const bow=[67,0,62,64,67,71,0,0, 69,0,66,62,69,74,0,0,
           76,74,72,71,69,67,64,0, 66,69,74,66,67,0,0,0];
const primary=[43,50,43,50,48,45,50,43];
const reply=[43,52,50,50,48,43,50,43];
const turnBass=[40,47,47,50,45,48,50,50];

type Part='gut'|'bass'|'reed'|'skin'|'clack';
export function marketReel(context:AudioContext) {
  const rate=Math.min(24000,context.sampleRate);
  const buffer=context.createBuffer(1,Math.round(reelDurationMs/1000*rate),rate);
  const samples=buffer.getChannelData(0),bank=new Map<string,Float32Array>();
  function attack(part:Part,key:number) {
    const id=part+key,prior=bank.get(id);
    if(prior)return prior;
    const w=2*Math.PI*440*2**((key-69)/12);
    const length={gut:.68,bass:.86,reed:.34,skin:.42,clack:.12}[part];
    const tone=new Float32Array(Math.round(rate*length)),sin=Math.sin,exp=Math.exp;
    for(let i=0;i<tone.length;i++) {
      const t=i/rate,p=w*t,f=Math.min(1,t/.004,(length-t)/.047);
      switch(part) {
        case 'gut': tone[i]=f*(sin(p)+.37*sin(p*2.003)+.22*sin(p*3.008)+.07*sin(p*4.03))*exp(-6.2*t);break;
        case 'bass':tone[i]=f*(sin(p)+.52*sin(p*2.001)+.21*sin(p*3))*exp(-4.7*t);break;
        case 'reed':tone[i]=f*(sin(p-.54*exp(-27*t))+.1*sin(p*2)+.27*sin(p*3.001))*Math.min(1,t/.044,(length-t)/.125);break;
        case 'skin':tone[i]=f*(sin(p+2*(1-exp(-91*t)))+.52*sin(p*1.48)+.21*sin(p*2.63))*exp(-14*t);break;
        case 'clack':tone[i]=f*(sin(p)+.68*sin(p*2.29)+.36*sin(p*3.82))*exp(-45*t);break;
      }
    }
    bank.set(id,tone);
    return tone;
  }
  function play(part:Part,key:number,at:number,level:number) {
    if(!key)return;
    const start=Math.round(at*reelTickMs*rate/1000);
    const wave=attack(part,key),len=Math.min(wave.length,samples.length-start);
    for(let i=0;i<len;i++)samples[start+i]+=wave[i]*level;
    for(let i=len;i<wave.length;i++)samples[i-len]+=wave[i]*level;
  }
  const sections=[head,answer,turn,head,bow,turn,answer,bow];
  if(sections.length!==phrases)throw Error('舞曲段落与拍数不同。');
  sections.forEach((line,no)=>{
    const quiet=no===4,full=no===3||no>=6;
    const bass=line===turn?turnBass:line===head?primary:reply;
    const t=phraseTicks*no;
    line.forEach((k,i)=>{
      const time=t+i+(i%2?.045:0);
      const reed=no===1||no===5||no===7;
      play(reed?'reed':'gut',k,time,(reed?.094:.165)*(i%2?.8:1));
      if(full && !reed && i%2===0)play('reed',k,time+.04,.048);
      if(reed && k && (i%4===0 || i%4===3))play('gut',k-12,t+i,.1);
      if(quiet && k && i%2===0)play('gut',k+12,time+.23,.031);
      if(!quiet && (i%4===0||i%8===7))play('skin',i%4?50:43,time,i%4?.064:.112);
      if(no && !quiet && i%4===2 && i!==30)play('clack',72+(i%8),time,.045);
      if(full && i===29)play('clack',74,time+.5,.041);
    });
    bass.forEach((key,i)=>{
      play('bass',key,t+4*i,quiet?.087:.132);
      if(no && !quiet && i!==7)play('gut',key+12,t+4*i+2,.093);
    });
  });
  // Early reflections under the eaves, including the pickup across the loop.
  // Walk backwards so previous taps are still dry.
  const near=Math.round(.071*rate), far=Math.round(.128*rate);
  const tail=samples.slice(-far);
  for(let i=samples.length-1;i>=far;i--)samples[i]+=.129*samples[i-near]+.08*samples[i-far];
  for(let i=far-1;i>=0;i--)samples[i]+=.129*(i>=near?samples[i-near]:tail[far+i-near])+.08*tail[i];
  return buffer;
}
