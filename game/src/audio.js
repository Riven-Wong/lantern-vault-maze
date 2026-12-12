// Tiny WebAudio sound bank: every sound is synthesised, no audio files.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  // Browsers only allow audio after a user gesture, so arm lazily.
  arm() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (Ctor) this.ctx = new Ctor();
  }

  tone(freq, seconds, { type = 'sine', gain = 0.08, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(amp).connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  }

  step() {
    this.tone(190 + Math.random() * 40, 0.05, { type: 'triangle', gain: 0.025 });
  }

  bump() {
    this.tone(110, 0.09, { type: 'square', gain: 0.03, slideTo: 80 });
  }

  gem() {
    this.tone(1180, 0.12, { gain: 0.05 });
    this.tone(1560, 0.16, { gain: 0.04, delay: 0.06 });
  }

  key() {
    for (const [i, freq] of [660, 880, 1320].entries()) {
      this.tone(freq, 0.18, { type: 'triangle', gain: 0.06, delay: i * 0.07 });
    }
  }

  unlock() {
    this.tone(392, 0.35, { type: 'triangle', gain: 0.07 });
    this.tone(587, 0.45, { type: 'triangle', gain: 0.07, delay: 0.12 });
    this.tone(784, 0.6, { gain: 0.06, delay: 0.24 });
  }

  shade() {
    this.tone(320, 0.4, { type: 'sawtooth', gain: 0.05, slideTo: 90 });
  }

  snapshot() {
    this.tone(1560, 0.07, { type: 'square', gain: 0.03 });
    this.tone(2090, 0.1, { type: 'square', gain: 0.025, delay: 0.05 });
  }

  click() {
    this.tone(720, 0.06, { type: 'triangle', gain: 0.04 });
  }

  win() {
    for (const [i, freq] of [523, 659, 784, 1046, 1318].entries()) {
      this.tone(freq, 0.5, { type: 'triangle', gain: 0.07, delay: i * 0.11 });
    }
  }

  levelDone() {
    for (const [i, freq] of [440, 554, 659, 880].entries()) {
      this.tone(freq, 0.4, { type: 'triangle', gain: 0.06, delay: i * 0.09 });
    }
  }
}
