// Lantern Vault sound bank: every effect is synthesised with WebAudio
// oscillators and filtered noise. No audio files, nothing to download.

export function createSoundBank() {
  let ctx = null;
  let master = null;
  let enabled = true;

  function ensureContext() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    // A gentle compressor keeps stacked effects (key + door + sting) civil.
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -18;
    glue.ratio.value = 6;
    master.connect(glue).connect(ctx.destination);
    return ctx;
  }

  // One enveloped oscillator note.
  function tone(freq, dur, { type = 'sine', gain = 0.18, delay = 0, slideTo = null } = {}) {
    if (!enabled || !ensureContext()) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  // Short burst of filtered noise, for bumps and the shade sting.
  function noiseBurst(dur, { freq = 800, gain = 0.12, delay = 0 } = {}) {
    if (!enabled || !ensureContext()) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.value = gain;
    src.connect(filter).connect(env).connect(master);
    src.start(t0);
  }

  const bank = {
    get enabled() { return enabled; },
    unlock() { // call from a user gesture so the context may start
      if (ensureContext() && ctx.state === 'suspended') ctx.resume();
    },
    toggle() {
      enabled = !enabled;
      if (enabled) bank.unlock();
      return enabled;
    },
    setEnabled(value) { enabled = !!value; },
    step() { tone(190 + Math.random() * 40, 0.07, { type: 'triangle', gain: 0.05 }); },
    bump() { noiseBurst(0.09, { freq: 220, gain: 0.16 }); tone(82, 0.1, { gain: 0.1 }); },
    gem() { tone(1180, 0.16, { gain: 0.12 }); tone(1770, 0.22, { gain: 0.08, delay: 0.05 }); },
    key() {
      tone(660, 0.14, { type: 'triangle', gain: 0.16 });
      tone(880, 0.14, { type: 'triangle', gain: 0.16, delay: 0.09 });
      tone(1320, 0.3, { type: 'triangle', gain: 0.14, delay: 0.18 });
    },
    unlockDoor() {
      noiseBurst(0.35, { freq: 140, gain: 0.2 });
      tone(98, 0.5, { type: 'sawtooth', gain: 0.06, slideTo: 65 });
      tone(523, 0.4, { gain: 0.1, delay: 0.3 });
      tone(784, 0.55, { gain: 0.1, delay: 0.42 });
    },
    shadeSting() {
      tone(740, 0.45, { type: 'sawtooth', gain: 0.1, slideTo: 180 });
      noiseBurst(0.3, { freq: 2400, gain: 0.08 });
    },
    click() { tone(520, 0.06, { type: 'square', gain: 0.05 }); },
    denied() { tone(160, 0.16, { type: 'square', gain: 0.08 }); tone(140, 0.2, { type: 'square', gain: 0.08, delay: 0.1 }); },
    levelClear() {
      [523, 659, 784, 1046].forEach((f, i) =>
        tone(f, 0.32, { type: 'triangle', gain: 0.14, delay: i * 0.11 }));
    },
    win() {
      [392, 523, 659, 784, 1046, 1318].forEach((f, i) =>
        tone(f, 0.55, { type: 'triangle', gain: 0.15, delay: i * 0.14 }));
      tone(262, 1.1, { gain: 0.08, delay: 0.1 });
    },
  };
  return bank;
}
