/**
 * Procedural Web Audio API sound engine for Glacier Break.
 * Synthesizes ski carving noise, howling alpine wind, ice-cracking snaps,
 * deep sub-bass glacial rumble, jump/land foley, and obstacle impacts.
 */
export class GlacierAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous loop nodes
  private carveGain: GainNode | null = null;
  private carveFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windLowpass: BiquadFilterNode | null = null;
  private rumbleGain: GainNode | null = null;
  private rumbleFilter: BiquadFilterNode | null = null;
  private rumbleOsc: OscillatorNode | null = null;
  private rumbleOscGain: GainNode | null = null;
  private breathGain: GainNode | null = null;
  private breathFilter: BiquadFilterNode | null = null;
  private boulderGain: GainNode | null = null;
  private boulderFilter: BiquadFilterNode | null = null;
  private boulderPan: StereoPannerNode | null = null;

  private heartbeatAccum = 0;
  private lastContinuousTime = 0;

  private muted = false;
  private masterVolume = 0.85; // 0..1 user slider (default matches ~0.72 gain)
  private paused = false;
  private started = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  private applyMasterGain(timeConstant = 0.04): void {
    if (this.masterGain && this.ctx) {
      const target = this.muted || this.paused ? 0 : this.masterVolume * 0.85;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, timeConstant);
    }
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.85));
    if (this.masterVolume > 0 && this.muted) {
      this.muted = false;
    }
    this.applyMasterGain(0.03);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain(0.04);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    if (paused) {
      this.applyMasterGain(0.02);
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
      this.applyMasterGain(0.05);
    } else {
      this.applyMasterGain(0.04);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    if (this.started) {
      if (!this.paused && this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted || this.paused ? 0 : this.masterVolume * 0.85;
      master.connect(ctx.destination);
      this.masterGain = master;

      // 2-second reusable white/brown hybrid noise buffer
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;

      // 1. Ski carving continuous loop
      const carveSrc = ctx.createBufferSource();
      carveSrc.buffer = buffer;
      carveSrc.loop = true;
      const carveFilter = ctx.createBiquadFilter();
      carveFilter.type = 'bandpass';
      carveFilter.frequency.value = 900;
      carveFilter.Q.value = 1.6;
      const carveGain = ctx.createGain();
      carveGain.gain.value = 0;
      carveSrc.connect(carveFilter).connect(carveGain).connect(master);
      carveSrc.start();
      this.carveFilter = carveFilter;
      this.carveGain = carveGain;

      // 2. Alpine wind continuous loop (+ low-pass muffling filter for close avalanche tension)
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = buffer;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 340;
      windFilter.Q.value = 3.2;
      const windLowpass = ctx.createBiquadFilter();
      windLowpass.type = 'lowpass';
      windLowpass.frequency.value = 16000;
      windLowpass.Q.value = 0.7;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.04;
      windSrc.connect(windFilter).connect(windLowpass).connect(windGain).connect(master);
      windSrc.start();
      this.windFilter = windFilter;
      this.windLowpass = windLowpass;
      this.windGain = windGain;

      // 3. Glacial collapse rumble (lowpass noise + sub-bass oscillator)
      const rumbleSrc = ctx.createBufferSource();
      rumbleSrc.buffer = buffer;
      rumbleSrc.loop = true;
      const rumbleFilter = ctx.createBiquadFilter();
      rumbleFilter.type = 'lowpass';
      rumbleFilter.frequency.value = 120;
      rumbleFilter.Q.value = 1.1;
      const rumbleGain = ctx.createGain();
      rumbleGain.gain.value = 0.02;
      rumbleSrc.connect(rumbleFilter).connect(rumbleGain).connect(master);
      rumbleSrc.start();
      this.rumbleFilter = rumbleFilter;
      this.rumbleGain = rumbleGain;

      const rumbleOsc = ctx.createOscillator();
      rumbleOsc.type = 'triangle';
      rumbleOsc.frequency.value = 42;
      const rumbleOscGain = ctx.createGain();
      rumbleOscGain.gain.value = 0.01;
      rumbleOsc.connect(rumbleOscGain).connect(master);
      rumbleOsc.start();
      this.rumbleOsc = rumbleOsc;
      this.rumbleOscGain = rumbleOscGain;

      // 4. Subtle frantic alpine breathing loop (active when avalanche < 18m)
      const breathSrc = ctx.createBufferSource();
      breathSrc.buffer = buffer;
      breathSrc.loop = true;
      const breathFilter = ctx.createBiquadFilter();
      breathFilter.type = 'bandpass';
      breathFilter.frequency.value = 720;
      breathFilter.Q.value = 1.6;
      const breathGain = ctx.createGain();
      breathGain.gain.value = 0;
      breathSrc.connect(breathFilter).connect(breathGain).connect(master);
      breathSrc.start();
      this.breathFilter = breathFilter;
      this.breathGain = breathGain;

      // 5. Directional rolling avalanche snow boulder rumble
      const boulderSrc = ctx.createBufferSource();
      boulderSrc.buffer = buffer;
      boulderSrc.loop = true;
      const boulderFilter = ctx.createBiquadFilter();
      boulderFilter.type = 'lowpass';
      boulderFilter.frequency.value = 180;
      boulderFilter.Q.value = 2.2;
      const boulderGain = ctx.createGain();
      boulderGain.gain.value = 0;
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.value = 0;
        boulderSrc.connect(boulderFilter).connect(boulderGain).connect(panner).connect(master);
        this.boulderPan = panner;
      } else {
        boulderSrc.connect(boulderFilter).connect(boulderGain).connect(master);
      }
      boulderSrc.start();
      this.boulderFilter = boulderFilter;
      this.boulderGain = boulderGain;

      this.started = true;
    } catch {
      // Ignore audio init errors in restricted environments
    }
  }

  public updateContinuous(params: {
    playing: boolean;
    speedNorm: number; // 0..1
    carveAmount: number; // 0..1
    onIce: boolean;
    grounded: boolean;
    dangerProximity: number; // 0..1
    waveGap?: number; // meters between player and avalanche wall
    boulderProximity?: number; // 0..1
    boulderPan?: number; // -1 (left) .. +1 (right)
    whiteoutIntensity?: number; // 0..1
    skidIntensity?: number; // 0..1 lateral skid/drift snow scrape
    inDeepSnow?: boolean;
    onHardpack?: boolean;
    glancingMuffle?: number; // 0..1 brief post-graze ear-ringing muffle
    lookingBehind: boolean;
    time: number;
  }): void {
    if (
      !this.ctx ||
      !this.carveGain ||
      !this.carveFilter ||
      !this.windGain ||
      !this.windFilter ||
      !this.windLowpass ||
      !this.rumbleGain ||
      !this.rumbleFilter ||
      !this.rumbleOsc ||
      !this.rumbleOscGain ||
      !this.breathGain ||
      !this.breathFilter
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const dt =
      this.lastContinuousTime > 0
        ? Math.min(0.1, Math.max(0, params.time - this.lastContinuousTime))
        : 0;
    this.lastContinuousTime = params.time;

    if (!params.playing) {
      this.carveGain.gain.setTargetAtTime(0, now, 0.08);
      this.windGain.gain.setTargetAtTime(0.035, now, 0.15);
      this.windFilter.frequency.setTargetAtTime(280 + Math.sin(params.time * 0.5) * 60, now, 0.2);
      this.windLowpass.frequency.setTargetAtTime(16000, now, 0.2);
      this.rumbleGain.gain.setTargetAtTime(0.02, now, 0.2);
      this.rumbleOscGain.gain.setTargetAtTime(0, now, 0.2);
      this.breathGain.gain.setTargetAtTime(0, now, 0.15);
      this.boulderGain?.gain.setTargetAtTime(0, now, 0.12);
      this.heartbeatAccum = 0;
      return;
    }

    const waveGap = params.waveGap ?? (1 - params.dangerProximity) * 32;
    const closeDanger = Math.max(0, Math.min(1, 1 - waveGap / 18.0)); // ramps 0..1 inside 18m

    // Ski carving reacts to ground contact, speed, carving angle, hardpack scraping, skidding, and deep powder
    const skid = Math.max(0, Math.min(1, params.skidIntensity ?? 0));
    const deepSnow = Boolean(params.inDeepSnow);
    const hardpack = Boolean(params.onHardpack);
    const muffle = Math.max(0, Math.min(1, params.glancingMuffle ?? 0));
    const carveVol = params.grounded
      ? (0.04 + params.speedNorm * 0.12 + params.carveAmount * 0.18 + skid * 0.16) *
        (hardpack ? 1.24 : deepSnow ? 1.12 : 0.94)
      : 0;
    const carveFreq =
      (hardpack ? 1480 : deepSnow ? 380 : 620) +
      params.speedNorm * 720 +
      params.carveAmount * 840 +
      skid * 620;
    this.carveGain.gain.setTargetAtTime(Math.min(0.46, carveVol), now, 0.035);
    this.carveFilter.frequency.setTargetAtTime(carveFreq, now, 0.035);
    this.carveFilter.Q.setTargetAtTime(hardpack ? 2.6 : deepSnow ? 0.72 : 1.15, now, 0.05);

    // Alpine wind howls higher & louder with speed and whiteout gusts, muffled slightly inside 18m avalanche tension or post-glancing daze
    const whiteout = Math.max(0, Math.min(1, params.whiteoutIntensity ?? 0));
    const gust = 0.5 + 0.5 * Math.sin(params.time * (1.4 + whiteout * 2.2) + Math.sin(params.time * 0.43) * 2.0);
    const windVol =
      ((0.045 + params.speedNorm * 0.22 + gust * 0.04) * (1 - closeDanger * 0.28)) +
      whiteout * (0.24 + gust * 0.1);
    const windFreq = 260 + params.speedNorm * 680 + gust * (140 + whiteout * 380) + whiteout * 320;
    const windLpCutoff = 16000 - Math.max(closeDanger, muffle * 0.85) * 14800;
    this.windGain.gain.setTargetAtTime(Math.min(0.55, windVol), now, 0.08);
    this.windFilter.frequency.setTargetAtTime(windFreq, now, 0.08);
    this.windLowpass.frequency.setTargetAtTime(Math.max(820, windLpCutoff), now, 0.1);

    // Chasing avalanche rumble swells dramatically with proximity and looking back
    const lookBoost = params.lookingBehind ? 1.45 : 1.0;
    const prox = params.dangerProximity;
    const rumbleVol = (0.05 + prox * prox * 0.34 + closeDanger * 0.14) * lookBoost;
    const subVol = (0.03 + prox * 0.18 + closeDanger * 0.12) * lookBoost;
    this.rumbleGain.gain.setTargetAtTime(Math.min(0.52, rumbleVol), now, 0.08);
    this.rumbleFilter.frequency.setTargetAtTime(
      95 + prox * 170 + (params.lookingBehind ? 90 : 0),
      now,
      0.1
    );
    this.rumbleOsc.frequency.setTargetAtTime(
      36 + prox * 20 + Math.sin(params.time * 5.0) * 3,
      now,
      0.1
    );
    this.rumbleOscGain.gain.setTargetAtTime(Math.min(0.3, subVol), now, 0.08);

    // Subtle frantic breathing cycle & accelerating double-thump heartbeat inside 18m
    if (closeDanger > 0.01) {
      const breathRate = 0.65 + closeDanger * 1.15; // cycles per second
      const phase = Math.sin(params.time * Math.PI * 2 * breathRate);
      const isInhale = phase > 0;
      const env = Math.pow(Math.abs(phase), 1.45);
      const bVol = env * (0.02 + closeDanger * 0.095);
      this.breathGain.gain.setTargetAtTime(bVol, now, 0.05);
      this.breathFilter.frequency.setTargetAtTime(
        (isInhale ? 840 : 540) + closeDanger * 180,
        now,
        0.06
      );

      // BPM speeds up smoothly from 68 BPM at 18m to 156 BPM near impact
      const bpm = 68 + closeDanger * 88;
      const interval = 60 / bpm;
      this.heartbeatAccum += dt;
      if (this.heartbeatAccum >= interval) {
        this.heartbeatAccum %= interval;
        this.playHeartbeatDoubleThump(0.35 + closeDanger * 0.65, closeDanger);
      }
    } else {
      this.breathGain.gain.setTargetAtTime(0, now, 0.15);
      this.heartbeatAccum = 0;
    }

    // Distinct directional rolling snow boulder rumble behind the player
    if (this.boulderGain && this.boulderFilter) {
      const bProx = Math.max(0, Math.min(1, params.boulderProximity ?? 0));
      const wobble = 0.72 + 0.28 * Math.sin(params.time * (14 + bProx * 12));
      this.boulderGain.gain.setTargetAtTime(bProx * bProx * 0.28 * wobble, now, 0.06);
      this.boulderFilter.frequency.setTargetAtTime(135 + bProx * 230, now, 0.08);
      if (this.boulderPan) {
        const pan = Math.max(-0.9, Math.min(0.9, params.boulderPan ?? 0));
        this.boulderPan.pan.setTargetAtTime(pan, now, 0.08);
      }
    }
  }

  private playHeartbeatDoubleThump(intensity: number, danger01: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const triggerThump = (offset: number, startFreq: number, endFreq: number, gain: number, dur: number) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 140;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(lp).connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };

    // Classic lub-dub cadence that tightens as BPM climbs
    const dubDelay = 0.165 * (1 - danger01 * 0.25);
    triggerThump(0, 66, 36, 0.24 * intensity, 0.14);
    triggerThump(dubDelay, 58, 34, 0.17 * intensity, 0.12);
  }

  public playPolePush(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Crisp dual ski-pole snow plant crunch + forward push whoosh
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.022;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1180 + i * 160, t);
      bp.frequency.exponentialRampToValueAtTime(420, t + 0.13);
      bp.Q.value = 1.4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      src.connect(bp).connect(g).connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.17);
    }

    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(110, now);
    thump.frequency.exponentialRampToValueAtTime(52, now + 0.11);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.09, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    thump.connect(tg).connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.14);
  }

  public playTreeCrack(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Sharp splintering pine timber cracks
    for (let i = 0; i < 3; i++) {
      const t = now + i * (0.048 + Math.random() * 0.032);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(980 + i * 420, t);
      bp.frequency.exponentialRampToValueAtTime(280, t + 0.14);
      bp.Q.value = 3.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.26 - i * 0.04, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      src.connect(bp).connect(g).connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.18);
    }

    // Low creaking trunk groan
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.42);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.001, now);
    og.gain.linearRampToValueAtTime(0.11, now + 0.04);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(lp).connect(og).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  public playTreeThud(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(290, now);
    lp.frequency.exponentialRampToValueAtTime(75, now + 0.36);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    src.connect(lp).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.42);
  }

  public playDuckWhoosh(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.28);
    bp.Q.value = 1.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    src.connect(bp).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.32);
  }

  public playCleanJump(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  public playIceCrack(intensity = 0.8): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const pitchVar = 0.92 + Math.random() * 0.18;

    // 2 crisp staggered fracture snaps for realistic spiderweb ice crack
    for (let i = 0; i < 2; i++) {
      const t = now + i * (0.025 + Math.random() * 0.035);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime((1600 + i * 900) * pitchVar, t);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((2600 + i * 700) * pitchVar, t);
      bp.Q.value = 3.5;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.26 * intensity * (i === 0 ? 1 : 0.65), t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);

      src.connect(hp).connect(bp).connect(g).connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.12);
    }

    // Resonant crystalline snap ping
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180 * pitchVar, now);
    osc.frequency.exponentialRampToValueAtTime(240 * pitchVar, now + 0.11);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.08 * intensity, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(og).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playSlabBreak(intensity = 0.8): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 0.34);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    src.connect(lp).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.38);
  }

  public playJump(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playRampLaunch(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + 0.28);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    src.connect(bp).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.35);
  }

  public playLand(intensity = 0.6): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(380, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22 * Math.max(0.3, intensity), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(lp).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.2);
  }

  public playObstacleHit(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.24, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(og).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.28, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(bp).connect(ng).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  public playDeepSnowPlow(intensity = 1): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const amt = Math.max(0.55, Math.min(1.35, intensity));

    // 1. Soft compressed powder "thump / poof" body
    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(118, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.19);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.001, now);
    tg.gain.linearRampToValueAtTime(0.18 * amt, now + 0.014);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    thump.connect(tg).connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.24);

    // 2. Heavy muffled powder-splash rush sweeping downward
    const splash = this.ctx.createBufferSource();
    splash.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(760, now);
    lp.frequency.exponentialRampToValueAtTime(155, now + 0.44);
    lp.Q.value = 0.85;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32 * amt, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    splash.connect(lp).connect(g).connect(this.masterGain);
    splash.start(now);
    splash.stop(now + 0.5);

    // 3. Light airy scattered snow tail brushing goggles
    const scatter = this.ctx.createBufferSource();
    scatter.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now + 0.03);
    bp.frequency.exponentialRampToValueAtTime(620, now + 0.58);
    bp.Q.value = 1.2;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, now + 0.03);
    sg.gain.linearRampToValueAtTime(0.12 * amt, now + 0.08);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    scatter.connect(bp).connect(sg).connect(this.masterGain);
    scatter.start(now + 0.03);
    scatter.stop(now + 0.65);
  }

  public playWipeoutThud(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    // Deep muffled snow impact thud
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.32);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.32, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    sub.connect(sg).connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.38);

    // Muffled tumbling snow slide noise
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(480, now);
    lp.frequency.exponentialRampToValueAtTime(150, now + 0.65);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.3, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    src.connect(lp).connect(ng).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.75);
  }

  public playGlancingHit(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    // Sharp shoulder/branch deflection crunch
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(860, now);
    bp.frequency.exponentialRampToValueAtTime(220, now + 0.22);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.3, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(bp).connect(ng).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.26);

    // Subtle brief ear-ringing sine tone fading over ~1.2s
    const ring = this.ctx.createOscillator();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(2860, now + 0.02);
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(0.001, now + 0.02);
    rg.gain.linearRampToValueAtTime(0.032, now + 0.07);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    ring.connect(rg).connect(this.masterGain);
    ring.start(now + 0.02);
    ring.stop(now + 1.3);
  }

  public playStumble(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(102, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.2);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.24, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(og).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 390;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.22, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(lp).connect(ng).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  public playFatalCrash(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.36, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(lp).connect(og).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.65);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const blp = this.ctx.createBiquadFilter();
    blp.type = 'lowpass';
    blp.frequency.setValueAtTime(1200, now);
    blp.frequency.exponentialRampToValueAtTime(120, now + 0.85);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.38, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    src.connect(blp).connect(ng).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.92);
  }

  public playGameOver(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.65);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 460;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    osc.connect(lp).connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  public playNearMiss(combo = 2): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Crisp airy snow-brush "whoosh"
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(750, now);
    bp.frequency.exponentialRampToValueAtTime(2400, now + 0.14);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.34);
    bp.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.24, now + 0.04);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    src.connect(bp).connect(ng).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.36);

    // Subtle rising harmonic chime scaled upward with combo multiplier
    const step = Math.min(8, Math.max(0, combo - 2));
    const baseFreq = 523.25 * Math.pow(1.06, step * 2); // C5 stepping up cleanly
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now + 0.02);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, now + 0.16);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.001, now + 0.02);
    og.gain.linearRampToValueAtTime(0.11, now + 0.045);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(og).connect(this.masterGain);
    osc.start(now + 0.02);
    osc.stop(now + 0.44);
  }

  public playNewRecord(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Celebratory ascending alpine chime triad (G5 - B5 - D6)
    const notes = [783.99, 987.77, 1174.66];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.09;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const harm = this.ctx.createOscillator();
      harm.type = 'triangle';
      harm.frequency.setValueAtTime(freq * 2, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.028, t);
      hg.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g).connect(this.masterGain);
      harm.connect(hg).connect(this.masterGain);
      osc.start(t);
      harm.start(t);
      osc.stop(t + 0.9);
      harm.stop(t + 0.45);
    });
  }

  public playVictoryFanfare(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Warm golden-hour alpine horn chord (F3 - C4 - F4 - A4)
    const hornNotes = [
      { freq: 174.61, delay: 0, dur: 2.3, gain: 0.085 },
      { freq: 261.63, delay: 0.08, dur: 2.25, gain: 0.075 },
      { freq: 349.23, delay: 0.16, dur: 2.2, gain: 0.08 },
      { freq: 440.0, delay: 0.24, dur: 2.15, gain: 0.065 },
    ];
    hornNotes.forEach((n) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + n.delay;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.freq, t);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, t);
      lp.frequency.exponentialRampToValueAtTime(1180, t + 0.45);
      lp.frequency.exponentialRampToValueAtTime(620, t + n.dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(n.gain, t + 0.24);
      g.gain.exponentialRampToValueAtTime(0.001, t + n.dur);
      osc.connect(lp).connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + n.dur + 0.05);
    });

    // Shimmering alpine village bell chimes soaring above the horn
    const chimes = [698.46, 880.0, 1046.5, 1396.91];
    chimes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + 0.28 + i * 0.14;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.095, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.45);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 1.5);
    });
  }

  public dispose(): void {
    try {
      this.rumbleOsc?.stop();
      if (this.ctx) {
        void this.ctx.close();
      }
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.started = false;
  }
}
