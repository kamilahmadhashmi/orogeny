/**
 * Procedural Web Audio soundscape for OROGENY.
 * Synthesizes wind ambience, rainfall texture, and tactile sculpting rumbles
 * with zero external audio assets. Stays silent until user toggles audio on.
 */
export class SoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private sculptGain: GainNode | null = null;
  private sculptFilter: BiquadFilterNode | null = null;
  private enabled = false;

  get isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // Build reusable 2-second pink-ish noise buffer
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }

    // Wind bed
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.22;
    windSrc.connect(windFilter).connect(windGain).connect(master);
    windSrc.start();

    // Rain / cloudburst bed
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = buffer;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1650;
    rainFilter.Q.value = 0.65;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.02;
    rainSrc.connect(rainFilter).connect(rainGain).connect(master);
    rainSrc.start();

    // Tectonic sculpt rumble bed
    const sculptSrc = ctx.createBufferSource();
    sculptSrc.buffer = buffer;
    sculptSrc.loop = true;
    const sculptFilter = ctx.createBiquadFilter();
    sculptFilter.type = 'lowpass';
    sculptFilter.frequency.value = 180;
    sculptFilter.Q.value = 3.2;
    const sculptGain = ctx.createGain();
    sculptGain.gain.value = 0;
    sculptSrc.connect(sculptFilter).connect(sculptGain).connect(master);
    sculptSrc.start();

    this.ctx = ctx;
    this.masterGain = master;
    this.windGain = windGain;
    this.rainGain = rainGain;
    this.rainFilter = rainFilter;
    this.sculptGain = sculptGain;
    this.sculptFilter = sculptFilter;
  }

  async toggle(): Promise<boolean> {
    this.ensureContext();
    if (!this.ctx || !this.masterGain) return false;

    this.enabled = !this.enabled;
    const now = this.ctx.currentTime;
    if (this.enabled) {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.55, now, 0.25);
    } else {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0, now, 0.15);
    }
    return this.enabled;
  }

  updateAmbience(rainNormalized: number, isBrushing: boolean, tool: string): void {
    if (!this.enabled || !this.ctx || !this.rainGain || !this.rainFilter || !this.sculptGain || !this.sculptFilter || !this.windGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const rainBoost = isBrushing && tool === 'rain' ? 0.36 : 0;
    const targetRain = Math.min(0.6, 0.03 + rainNormalized * 0.22 + rainBoost);
    this.rainGain.gain.setTargetAtTime(targetRain, now, 0.12);
    this.rainFilter.frequency.setTargetAtTime(1250 + rainNormalized * 1100 + (rainBoost > 0 ? 500 : 0), now, 0.15);

    const targetSculpt = isBrushing && tool !== 'rain' && tool !== 'orbit' ? 0.42 : 0;
    const sculptFreq = tool === 'uplift' ? 145 : tool === 'carve' ? 230 : 280;
    this.sculptGain.gain.setTargetAtTime(targetSculpt, now, 0.08);
    this.sculptFilter.frequency.setTargetAtTime(sculptFreq, now, 0.08);
    this.windGain.gain.setTargetAtTime(isBrushing ? 0.16 : 0.24, now, 0.2);
  }

  /** Plays a short harmonic chime when a river network finishes carving. */
  playRiverChime(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = [293.66, 440.0, 587.33]; // D4 A4 D5
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.055);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.055 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.055 + 0.65);
      osc.connect(gain).connect(this.masterGain);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.7);
    });
  }

  dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
