import type { UserAlertPreferences } from '../services/weatherService';

const SIREN_STORAGE_KEY = 'alertapy_siren_enabled_v1';

class SirenAudioEngine {
  private ctx: AudioContext | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private gainNode: GainNode | null = null;
  private intervalId: number | null = null;
  private autoStopTimer: number | null = null;
  private active = false;
  private blocked = false;
  private listeners = new Set<(playing: boolean) => void>();
  private blockListeners = new Set<(blocked: boolean) => void>();

  constructor() {
    // Lazy: AudioContext will be created on explicit user gesture
  }

  isAudioEnabled(): boolean {
    try {
      const val = localStorage.getItem(SIREN_STORAGE_KEY);
      return val === null ? true : val === 'true';
    } catch {
      return true;
    }
  }

  setAudioEnabled(enabled: boolean) {
    try {
      localStorage.setItem(SIREN_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore localStorage errors
    }
  }

  subscribe(cb: (playing: boolean) => void): () => void {
    this.listeners.add(cb);
    cb(this.active);
    return () => {
      this.listeners.delete(cb);
    };
  }

  subscribeBlocked(cb: (blocked: boolean) => void): () => void {
    this.blockListeners.add(cb);
    cb(this.blocked);
    return () => {
      this.blockListeners.delete(cb);
    };
  }

  private emit() {
    this.listeners.forEach((cb) => cb(this.active));
  }

  private setBlocked(val: boolean) {
    if (this.blocked !== val) {
      this.blocked = val;
      this.blockListeners.forEach((cb) => cb(this.blocked));
    }
  }

  isBlocked(): boolean {
    return this.blocked;
  }

  isPlaying(): boolean {
    return this.active;
  }

  private needsResume(state: AudioContextState): boolean {
    return state === 'suspended' || (state as string) === 'interrupted';
  }

  /**
   * Must be called inside a direct user gesture (click/tap) to create or resume AudioContext
   */
  async unlockAudio(): Promise<boolean> {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;

      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new AudioCtx();
      }

      if (this.needsResume(this.ctx.state)) {
        await this.ctx.resume();
      }

      const unlocked = this.ctx.state === 'running';
      this.setBlocked(!unlocked);
      return unlocked;
    } catch {
      this.setBlocked(true);
      return false;
    }
  }

  async start(
    tone: UserAlertPreferences['sirenTone'] = 'defensa_civil',
    volume = 0.7,
    durationMs = 25000,
    options?: { force?: boolean }
  ): Promise<boolean> {
    this.stop();

    if (!options?.force && !this.isAudioEnabled()) {
      return false;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx || this.ctx.state === 'closed') {
      try {
        this.ctx = new AudioCtx();
      } catch {
        this.setBlocked(true);
        return false;
      }
    }

    if (this.needsResume(this.ctx.state)) {
      try {
        await this.ctx.resume();
        if (this.ctx.state !== 'running') {
          this.setBlocked(true);
          return false;
        }
      } catch {
        this.setBlocked(true);
        return false;
      }
    }

    this.setBlocked(false);
    const ctx = this.ctx;

    const masterGain = ctx.createGain();
    const clampedVol = Math.max(0.05, Math.min(1, volume)) * 0.85;
    masterGain.gain.setValueAtTime(clampedVol, ctx.currentTime);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, ctx.currentTime);

    const compressor = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : null;
    if (compressor) {
      compressor.threshold.setValueAtTime(-6, ctx.currentTime);
      compressor.knee.setValueAtTime(6, ctx.currentTime);
      compressor.ratio.setValueAtTime(12, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.12, ctx.currentTime);
      filter.connect(masterGain);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
    } else {
      filter.connect(masterGain);
      masterGain.connect(ctx.destination);
    }

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.connect(filter);
    osc2.connect(filter);

    this.osc1 = osc1;
    this.osc2 = osc2;
    this.gainNode = masterGain;
    this.active = true;
    this.emit();

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([400, 150, 400, 150, 700]);
      } catch {
        // Ignore vibration block on desktop
      }
    }

    if (tone === 'defensa_civil') {
      let high = true;
      osc1.frequency.setValueAtTime(880, ctx.currentTime);
      osc2.frequency.setValueAtTime(440, ctx.currentTime);
      osc1.start();
      osc2.start();

      this.intervalId = window.setInterval(() => {
        if (!this.ctx || !this.osc1 || !this.osc2) return;
        const now = this.ctx.currentTime;
        high = !high;
        const f1 = high ? 880 : 622;
        const f2 = high ? 440 : 311;
        this.osc1.frequency.setTargetAtTime(f1, now, 0.04);
        this.osc2.frequency.setTargetAtTime(f2, now, 0.04);
      }, 520);
    } else if (tone === 'tornado_wail') {
      osc1.frequency.setValueAtTime(420, ctx.currentTime);
      osc2.frequency.setValueAtTime(210, ctx.currentTime);
      osc1.start();
      osc2.start();

      let step = 0;
      this.intervalId = window.setInterval(() => {
        if (!this.ctx || !this.osc1 || !this.osc2) return;
        const now = this.ctx.currentTime;
        step = (step + 1) % 2;
        if (step === 1) {
          this.osc1.frequency.exponentialRampToValueAtTime(980, now + 1.35);
          this.osc2.frequency.exponentialRampToValueAtTime(490, now + 1.35);
        } else {
          this.osc1.frequency.exponentialRampToValueAtTime(420, now + 1.35);
          this.osc2.frequency.exponentialRampToValueAtTime(210, now + 1.35);
        }
      }, 1400);
    } else {
      // pulso_electrico: urgent triple-burst emergency alert
      osc1.type = 'square';
      osc1.frequency.setValueAtTime(1046, ctx.currentTime);
      osc2.frequency.setValueAtTime(523, ctx.currentTime);
      osc1.start();
      osc2.start();

      let tick = 0;
      this.intervalId = window.setInterval(() => {
        if (!this.ctx || !this.gainNode) return;
        const now = this.ctx.currentTime;
        tick = (tick + 1) % 6;
        const on = tick === 0 || tick === 2 || tick === 4;
        this.gainNode.gain.setTargetAtTime(on ? clampedVol : 0.001, now, 0.015);
      }, 170);
    }

    if (durationMs > 0) {
      this.autoStopTimer = window.setTimeout(() => {
        this.stop();
      }, durationMs);
    }

    return true;
  }

  stop() {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.autoStopTimer !== null) {
      clearTimeout(this.autoStopTimer);
      this.autoStopTimer = null;
    }
    try {
      this.osc1?.stop();
      this.osc2?.stop();
      // Keep ctx open so future user-triggered sounds don't need re-unlock
    } catch {
      // Ignore already stopped audio nodes
    }
    this.osc1 = null;
    this.osc2 = null;
    this.gainNode = null;
    if (this.active) {
      this.active = false;
      this.emit();
    }
  }
}

export const sirenAudio = new SirenAudioEngine();
