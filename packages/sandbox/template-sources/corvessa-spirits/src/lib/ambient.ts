// A quiet, generated late-night drone (no audio files to license).
// Two detuned low oscillators through a slow filter sweep, plus vinyl-like crackle.
export interface Ambient {
  stop: () => void;
}

export function startAmbient(): Ambient | null {
  const Ctx = window.AudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.value = 0;
  master.gain.linearRampToValueAtTime(0.16, ctx.currentTime + 2);
  master.connect(ctx.destination);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 420;
  filter.Q.value = 6;
  filter.connect(master);

  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  lfo.frequency.value = 0.07;
  lfoGain.gain.value = 260;
  lfo.connect(lfoGain).connect(filter.frequency);
  lfo.start();

  const voices = [55, 82.4, 110.6].map((freq, i) => {
    const osc = ctx.createOscillator();
    osc.type = i === 1 ? "triangle" : "sawtooth";
    osc.frequency.value = freq;
    osc.detune.value = (i - 1) * 7;
    const gain = ctx.createGain();
    gain.gain.value = i === 1 ? 0.5 : 0.22;
    osc.connect(gain).connect(filter);
    osc.start();
    return osc;
  });

  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++)
    data[i] = Math.random() < 0.0009 ? Math.random() * 2 - 1 : 0;
  const crackle = ctx.createBufferSource();
  crackle.buffer = noiseBuffer;
  crackle.loop = true;
  const crackleGain = ctx.createGain();
  crackleGain.gain.value = 0.35;
  crackle.connect(crackleGain).connect(master);
  crackle.start();

  return {
    stop: () => {
      master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
      window.setTimeout(() => {
        for (const v of voices) v.stop();
        lfo.stop();
        crackle.stop();
        void ctx.close();
      }, 700);
    },
  };
}
