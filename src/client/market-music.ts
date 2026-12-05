const melody = [67, 69, 71, 74, 76, 74, 71, 69, 67, 71, 74, 79, 78, 74, 71, 69,
  72, 69, 67, 64, 66, 69, 74, 76, 74, 71, 69, 66, 67, 69, 67, null];
const bass = [43, 50, 43, 50, 48, 45, 50, 43];

export function marketReel(context: AudioContext) {
  const beat = 0.235;
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.round(melody.length * beat * rate), rate);
  const samples = buffer.getChannelData(0);
  function pluck(pitch: number, step: number, seconds: number, volume: number) {
    const start = Math.round(step * beat * rate);
    const phase = 2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12);
    const length = Math.min(samples.length - start, Math.round(seconds * rate));
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const envelope = Math.min(1, t * 90, (length - i) / rate * 28) * Math.exp(-t * 9);
      samples[start + i] += volume * envelope * (Math.sin(phase * t) + 0.25 * Math.sin(phase * 2 * t));
    }
  }
  melody.forEach((note, i) => { if (note !== null) pluck(note, i, 0.42, 0.17); });
  bass.forEach((note, i) => pluck(note, i * 4, 0.65, 0.1));
  return buffer;
}
