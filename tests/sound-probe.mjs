// Instrument the browser's real audio output graph. Playback and persistence still run normally.
export function installSoundProbe(recordMedia=false) {
  const probe=window.riversideSoundProbe={contexts:0,voices:[],themes:[]},Native=window.AudioContext,edges=new WeakMap(),records=new WeakMap();
  let capture,recorder,chunks,meter;
  const wire=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(to,...ports) {
    if(capture && to===this.context.destination && this.context===capture.context) wire.call(this,capture);
    if(recordMedia==='meters' && to===this.context.destination) {
      meter=this.context.createAnalyser();meter.fftSize=2048;wire.call(this,meter);
    }
    const result=wire.call(this,to,...ports);edges.set(this,to);return result;
  };
  if(recordMedia==='meters') probe.level=()=>{
    if(!meter) return null;
    const values=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(values);
    return Math.sqrt(values.reduce((sum,v)=>sum+v*v,0)/values.length);
  };
  window.AudioContext=class extends Native {
    constructor(...args){
      super(...args);probe.contexts++;
      if(recordMedia) capture=this.createMediaStreamDestination();
      if(recordMedia==='audio') {
        recorder=new MediaRecorder(capture.stream,{mimeType:'audio/webm;codecs=opus'});
        chunks=[];recorder.ondataavailable=e=>chunks.push(e.data);
        recorder.start();probe.audioStartedAt=Date.now();
      }
    }
    createMediaElementSource(element) {
      const source=super.createMediaElementSource(element);
      const url=element.src;
      for(const event of ['playing','pause','error']) element.addEventListener(event,()=>{
        probe.themes.push({event,url:new URL(url).pathname,at:Date.now(),position:element.currentTime,seconds:element.duration});
      });
      return source;
    }
  };
  const start=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...args) {
    const result=start.apply(this,args);
    if(this.buffer) {
      const b=this.buffer.getChannelData(0);
      let destination=this;
      for(let hop=0;hop<8 && edges.has(destination);hop++) destination=edges.get(destination);
      let energy=0;for(let i=0;i<b.length;i+=8) energy+=b[i]*b[i];
      const voice={ms:Math.round(this.buffer.duration*1000),at:performance.now(),loop:this.loop,rms:Math.sqrt(energy/Math.ceil(b.length/8)),
        connected:destination===this.context.destination,state:this.context.state,stopped:false};
      probe.voices.push(voice);records.set(this,voice);
    }
    return result;
  };
  const stop=AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.stop=function(...args) {
    const result=stop.apply(this,args),voice=records.get(this);
    if(voice) voice.stopped=true;
    return result;
  };
  if(recordMedia) {
    probe.record=()=>{
      const canvas=document.querySelector('#phaser canvas'),stream=canvas.captureStream(60);
      if(capture) for(const track of capture.stream.getAudioTracks()) stream.addTrack(track);
      recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus'});
      chunks=[];recorder.ondataavailable=e=>chunks.push(e.data);recorder.start();
    };
    probe.save=async()=>{
      if(!recorder || recorder.state==='inactive') return null;
      await new Promise(resolve=>{recorder.onstop=resolve;recorder.stop();});
      return new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onerror=()=>reject(reader.error);
        reader.onload=()=>resolve(reader.result.slice(reader.result.lastIndexOf(',')+1));
        reader.readAsDataURL(new Blob(chunks,{type:recorder.mimeType}));
      });
    };
  }
}
export const soundProbe=page=>page.evaluate(()=>window.riversideSoundProbe);
