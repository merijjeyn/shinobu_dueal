/**
 * SFX — tiny procedural WebAudio synth. No assets: noise bursts, filtered
 * sweeps and sine thumps shaped per event. Resumes on first user gesture.
 * 'M' toggles mute.
 */

export type SfxName =
  | 'jump'
  | 'doublejump'
  | 'dash'
  | 'land'
  | 'swing'
  | 'swingHeavy'
  | 'hit'
  | 'hitHeavy'
  | 'specialLight'
  | 'specialDark'
  | 'ko'
  | 'tick'
  | 'fight'
  | 'select';

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  muted = false;

  constructor() {
    const resume = () => {
      this.ensure();
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    };
    window.addEventListener('pointerdown', resume);
    window.addEventListener('keydown', (e) => {
      resume();
      if (e.code === 'KeyM') this.muted = !this.muted;
    });
  }

  private ensure() {
    if (this.ctx) return;
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 1.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  play(name: SfxName) {
    this.ensure();
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    switch (name) {
      case 'jump':
        this.chirp(t, 240, 520, 0.12, 0.16, 'sine');
        break;
      case 'doublejump':
        this.chirp(t, 420, 980, 0.14, 0.2, 'sine');
        this.noise(t, 1800, 0.08, 0.05);
        break;
      case 'dash':
        this.noise(t, 900, 0.22, 0.2, 240);
        break;
      case 'land':
        this.noise(t, 300, 0.1, 0.1);
        this.thump(t, 95, 0.12, 0.18);
        break;
      case 'swing':
        this.noise(t, 2600, 0.12, 0.12, 600);
        break;
      case 'swingHeavy':
        this.noise(t, 1400, 0.22, 0.16, 300);
        break;
      case 'hit':
        this.noise(t, 3200, 0.08, 0.22);
        this.thump(t, 160, 0.1, 0.22);
        break;
      case 'hitHeavy':
        this.noise(t, 2000, 0.14, 0.3);
        this.thump(t, 80, 0.22, 0.4);
        break;
      case 'specialLight':
        this.chirp(t, 300, 1400, 0.5, 0.22, 'sawtooth', 800);
        this.noise(t + 0.35, 4000, 0.3, 0.2);
        break;
      case 'specialDark':
        this.chirp(t, 500, 70, 0.5, 0.25, 'sawtooth', 500);
        this.noise(t + 0.3, 600, 0.4, 0.2, 150);
        break;
      case 'ko':
        this.thump(t, 55, 1.4, 0.5);
        this.chirp(t, 800, 60, 1.0, 0.18, 'triangle');
        this.noise(t, 5000, 0.5, 0.25);
        break;
      case 'tick':
        this.chirp(t, 880, 660, 0.09, 0.15, 'square', 1200);
        break;
      case 'fight':
        this.thump(t, 110, 0.5, 0.4);
        this.chirp(t, 220, 440, 0.3, 0.2, 'sawtooth', 900);
        break;
      case 'select':
        this.chirp(t, 520, 780, 0.1, 0.16, 'triangle');
        break;
    }
  }

  private noise(t: number, cutoff: number, dur: number, gain: number, cutoffEnd?: number) {
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.9;
    f.frequency.setValueAtTime(cutoff, t);
    if (cutoffEnd) f.frequency.exponentialRampToValueAtTime(Math.max(40, cutoffEnd), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  private chirp(
    t: number,
    f0: number,
    f1: number,
    dur: number,
    gain: number,
    type: OscillatorType = 'sine',
    lpf = 4000
  ) {
    if (!this.ctx || !this.master) return;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(30, f0), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lpf;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(f).connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private thump(t: number, freq: number, dur: number, gain: number) {
    if (!this.ctx || !this.master) return;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(25, freq * 0.4), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}
