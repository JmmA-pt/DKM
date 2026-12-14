import { appState } from '../state/appState';
import type {
  EvConfig,
  EvEngineSim,
  IceConfig,
  IceEngineSim,
  JetConfig,
  JetEngineSim,
  SteamConfig,
  SteamEngineSim,
} from '../types/powertrain';

interface AudioNodesGraph {
  masterGain: GainNode;
  exhLow: BiquadFilterNode;
  exhPeak: BiquadFilterNode;
  iceBusGain: GainNode;
  oscMain: OscillatorNode;
  oscMainG: GainNode;
  oscSub: OscillatorNode;
  oscSubG: GainNode;
  oscHarm: OscillatorNode;
  oscHarmG: GainNode;
  lfoOsc: OscillatorNode;
  lfoDepth: GainNode;
  knockFilter: BiquadFilterNode;
  knockGain: GainNode;
  bovFilter: BiquadFilterNode;
  bovGain: GainNode;
  turboOsc: OscillatorNode;
  turboGain: GainNode;
  scOsc: OscillatorNode;
  scGain: GainNode;
  evFilter: BiquadFilterNode;
  evGain: GainNode;
  evOsc1: OscillatorNode;
  evOsc1G: GainNode;
  evOsc2: OscillatorNode;
  evOsc2G: GainNode;
}

class EngineAudioSynthesizer {
  private ctx: AudioContext | null = null;
  private nodes: AudioNodesGraph | null = null;
  private muted = false;
  private volume = 0.6;
  private prevThr = 0;
  private prevSpool = 0;
  private lastCrackleAt = 0;
  private lastSteamChuffAt = 0;
  private steamChuffIdx = 0;

  private getAudioCtor(): typeof AudioContext | null {
    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    return win.AudioContext || win.webkitAudioContext || null;
  }

  private createNoiseBuffer(ac: AudioContext): AudioBuffer {
    const len = Math.floor(ac.sampleRate * 1.5);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2.0 - 1.0;
    return buf;
  }

  private ensureInit(): AudioNodesGraph | null {
    const AC = this.getAudioCtor();
    if (!AC) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (!this.nodes && this.ctx) {
      try {
        const ctx = this.ctx;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.004;
        comp.release.value = 0.14;
        comp.connect(ctx.destination);

        const masterGain = ctx.createGain();
        masterGain.gain.value = 0.0001;
        masterGain.connect(comp);

        const exhLow = ctx.createBiquadFilter();
        exhLow.type = 'lowpass';
        exhLow.frequency.value = 420;
        exhLow.Q.value = 1.4;

        const exhPeak = ctx.createBiquadFilter();
        exhPeak.type = 'peaking';
        exhPeak.frequency.value = 150;
        exhPeak.Q.value = 1.1;
        exhPeak.gain.value = 4.5;

        const iceBusGain = ctx.createGain();
        iceBusGain.gain.value = 0.0001;
        exhLow.connect(exhPeak);
        exhPeak.connect(iceBusGain);
        iceBusGain.connect(masterGain);

        const oscMain = ctx.createOscillator();
        oscMain.type = 'sawtooth';
        const oscMainG = ctx.createGain();
        oscMainG.gain.value = 0.42;
        oscMain.connect(oscMainG);
        oscMainG.connect(exhLow);

        const oscSub = ctx.createOscillator();
        oscSub.type = 'triangle';
        const oscSubG = ctx.createGain();
        oscSubG.gain.value = 0.36;
        oscSub.connect(oscSubG);
        oscSubG.connect(exhLow);

        const oscHarm = ctx.createOscillator();
        oscHarm.type = 'sawtooth';
        const oscHarmG = ctx.createGain();
        oscHarmG.gain.value = 0.18;
        oscHarm.connect(oscHarmG);
        oscHarmG.connect(exhLow);

        const lfoOsc = ctx.createOscillator();
        lfoOsc.type = 'sine';
        lfoOsc.frequency.value = 11.0;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 0.0;
        lfoOsc.connect(lfoDepth);
        lfoDepth.connect(oscMainG.gain);

        const noiseBuf = this.createNoiseBuffer(ctx);
        const noiseSrc = ctx.createBufferSource();
        noiseSrc.buffer = noiseBuf;
        noiseSrc.loop = true;

        const knockFilter = ctx.createBiquadFilter();
        knockFilter.type = 'bandpass';
        knockFilter.frequency.value = 1150;
        knockFilter.Q.value = 2.8;
        const knockGain = ctx.createGain();
        knockGain.gain.value = 0.0001;
        noiseSrc.connect(knockFilter);
        knockFilter.connect(knockGain);
        knockGain.connect(iceBusGain);

        const bovFilter = ctx.createBiquadFilter();
        bovFilter.type = 'bandpass';
        bovFilter.frequency.value = 1900;
        bovFilter.Q.value = 3.2;
        const bovGain = ctx.createGain();
        bovGain.gain.value = 0.0001;
        noiseSrc.connect(bovFilter);
        bovFilter.connect(bovGain);
        bovGain.connect(masterGain);

        const turboOsc = ctx.createOscillator();
        turboOsc.type = 'sine';
        turboOsc.frequency.value = 1800;
        const turboGain = ctx.createGain();
        turboGain.gain.value = 0.0001;
        turboOsc.connect(turboGain);
        turboGain.connect(masterGain);

        const scOsc = ctx.createOscillator();
        scOsc.type = 'triangle';
        scOsc.frequency.value = 720;
        const scGain = ctx.createGain();
        scGain.gain.value = 0.0001;
        scOsc.connect(scGain);
        scGain.connect(masterGain);

        const evFilter = ctx.createBiquadFilter();
        evFilter.type = 'bandpass';
        evFilter.frequency.value = 950;
        evFilter.Q.value = 1.2;
        const evGain = ctx.createGain();
        evGain.gain.value = 0.0001;
        evFilter.connect(evGain);
        evGain.connect(masterGain);

        const evOsc1 = ctx.createOscillator();
        evOsc1.type = 'sine';
        const evOsc1G = ctx.createGain();
        evOsc1G.gain.value = 0.55;
        evOsc1.connect(evOsc1G);
        evOsc1G.connect(evFilter);

        const evOsc2 = ctx.createOscillator();
        evOsc2.type = 'triangle';
        const evOsc2G = ctx.createGain();
        evOsc2G.gain.value = 0.25;
        evOsc2.connect(evOsc2G);
        evOsc2G.connect(evFilter);

        const now = ctx.currentTime;
        oscMain.start(now);
        oscSub.start(now);
        oscHarm.start(now);
        lfoOsc.start(now);
        noiseSrc.start(now);
        turboOsc.start(now);
        scOsc.start(now);
        evOsc1.start(now);
        evOsc2.start(now);

        this.nodes = {
          masterGain,
          exhLow,
          exhPeak,
          iceBusGain,
          oscMain,
          oscMainG,
          oscSub,
          oscSubG,
          oscHarm,
          oscHarmG,
          lfoOsc,
          lfoDepth,
          knockFilter,
          knockGain,
          bovFilter,
          bovGain,
          turboOsc,
          turboGain,
          scOsc,
          scGain,
          evFilter,
          evGain,
          evOsc1,
          evOsc1G,
          evOsc2,
          evOsc2G,
        };
      } catch {
        this.nodes = null;
      }
    }
    return this.ctx && this.nodes ? this.nodes : null;
  }

  private ramp(param: AudioParam | undefined, value: number, tau = 0.025): void {
    if (!this.ctx || !param) return;
    try {
      param.setTargetAtTime(value, this.ctx.currentTime, tau);
    } catch {
      // Ignore AudioParam scheduling edge cases
    }
  }

  private compressPitch(rawHz: number, kneeHz: number, maxHz: number): number {
    if (rawHz <= kneeHz) return rawHz;
    return Math.min(maxHz, kneeHz + Math.pow(rawHz - kneeHz, 0.72) * 3.1);
  }

  public syncUI(): void {
    const lang = appState.appLang === 'en' ? 'en' : 'pt';
    const sBtn = document.getElementById('settings-btn-sound-toggle');
    if (sBtn) {
      sBtn.classList.toggle('ativo', !this.muted);
      sBtn.setAttribute('aria-pressed', this.muted ? 'false' : 'true');
      sBtn.textContent = this.muted
        ? lang === 'en'
          ? 'Muted'
          : 'Silenciado'
        : lang === 'en'
          ? 'Active'
          : 'Ativo';
    }
    const sRange = document.getElementById('settings-sound-range') as HTMLInputElement | null;
    if (sRange) sRange.value = String(Math.round(this.volume * 100));
    const sVal = document.getElementById('settings-sound-val');
    if (sVal) sVal.textContent = `${Math.round(this.volume * 100)}%`;
  }

  public unlock(): boolean {
    const n = this.ensureInit();
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        void this.ctx.resume();
      } catch {
        // Ignore resume rejection
      }
    }
    return Boolean(n);
  }

  public silence(): void {
    if (!this.nodes || !this.ctx) return;
    this.ramp(this.nodes.masterGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.iceBusGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.turboGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.scGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.evGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.bovGain.gain, 0.0001, 0.03);
    this.ramp(this.nodes.knockGain.gain, 0.0001, 0.03);
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (!this.muted) this.unlock();
    if (this.muted) this.silence();
    this.syncUI();
    return !this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = Boolean(m);
    if (!this.muted) this.unlock();
    if (this.muted) this.silence();
    this.syncUI();
  }

  public setVolume(pct: number | string): void {
    const v = Math.max(0, Math.min(100, Number(pct) || 0)) / 100.0;
    this.volume = v;
    if (v > 0 && this.muted) this.muted = false;
    if (v === 0) this.silence();
    this.syncUI();
  }

  public getState(): { muted: boolean; volume: number; supported: boolean } {
    return {
      muted: this.muted,
      volume: Math.round(this.volume * 100),
      supported: Boolean(this.getAudioCtor()),
    };
  }

  public updateIce(params: Partial<IceConfig>, sim: IceEngineSim, isHybrid: boolean): void {
    if (
      !this.nodes ||
      !this.ctx ||
      this.muted ||
      this.volume <= 0.005 ||
      !sim ||
      (!sim.on && sim.currentRpm < 25)
    ) {
      if (this.nodes) this.silence();
      this.prevThr = 0;
      this.prevSpool = 0;
      return;
    }
    if (this.ctx.state === 'suspended') return;
    const p = params || {};
    const rpm = Math.max(0, Number(sim.currentRpm) || 0);
    const maxR = Math.max(1500, Number(sim.maxRpm) || 7500);
    const thr = Math.max(0, Math.min(1, (Number(sim.throttlePct) || 0) / 100.0));
    const fmt = String(p.formato || 'I').toUpperCase();
    const cyl = Math.max(1, Number(p.cilindros) || 4);
    const isWankel = fmt === 'WANKEL';
    const is2T = !isWankel && String(p.ciclo || '4T').toUpperCase() === '2T';
    const isDiesel = p.combustivel === 'Diesel' || p.combustivel === 'Biodiesel';
    const isCarb = !isDiesel && p.fuel_system === 'Carburador';
    const adm = String(p.admissao || 'Atmosférico');
    const turboB = Math.max(0, Number(p.turbo_bar) || 0);
    const scB = Math.max(0, Number(p.sc_bar) || 0);
    const exh = String(p.exhaust_type || 'OEM Catalisador');
    const exhD = Math.max(35, Number(p.exhaust_diameter) || 63);

    const mGain = Math.min(0.45, this.volume * (0.28 + 0.16 * thr));
    this.ramp(this.nodes.masterGain.gain, mGain, 0.03);

    const cycleMult = isWankel || is2T ? 1.0 : 0.5;
    const rawFireHz = Math.max(16, (rpm * cyl * cycleMult) / 60.0);
    const f0 = this.compressPitch(rawFireHz, 480, 2400);

    let subRatio = 0.5;
    let subAmt = 0.34;
    let harmRatio = 2.0;
    let harmAmt = 0.18;
    let lfoAmt = 0.0;
    let lfoHz = 10.0;
    this.nodes.oscMain.type = 'sawtooth';
    this.nodes.oscSub.type = isDiesel ? 'sawtooth' : 'triangle';

    if (isWankel) {
      subRatio = 0.996;
      subAmt = 0.36;
      harmRatio = 2.004;
      harmAmt = 0.24;
      const brapFade = Math.max(0, 1.0 - Math.max(0, rpm - 1100) / 2400);
      lfoHz = 8.5 + (rpm / 1000) * 3.2;
      lfoAmt = 0.22 * brapFade;
    } else if (fmt === 'V' && cyl === 8) {
      subRatio = 0.25;
      subAmt = 0.48;
      harmRatio = 1.5;
      harmAmt = 0.2;
      lfoAmt = rpm < 1800 ? 0.08 : 0.0;
    } else if (fmt === 'V' && cyl >= 10) {
      subRatio = 0.5;
      subAmt = 0.25;
      harmRatio = 2.0;
      harmAmt = 0.34;
    } else if (fmt === 'B') {
      subRatio = 0.506;
      subAmt = 0.44;
      harmRatio = 1.992;
      harmAmt = 0.22;
    } else if (fmt === 'I' && (cyl === 3 || cyl === 5)) {
      subRatio = 0.504;
      subAmt = 0.45;
      harmRatio = 1.5;
      harmAmt = 0.24;
    } else if (fmt === 'VR' || fmt === 'W') {
      subRatio = 0.495;
      subAmt = 0.38;
      harmRatio = 2.012;
      harmAmt = 0.26;
    }

    if (is2T) {
      this.nodes.oscMainG.gain.value = 0.48;
      harmRatio = 2.5;
      harmAmt = 0.3;
    }
    if (isCarb) {
      subAmt = Math.min(0.55, subAmt + 0.045);
      if (!isWankel && rpm < 1650) {
        lfoHz = Math.max(7.5, lfoHz);
        lfoAmt = Math.max(lfoAmt, 0.055 * (1.0 - Math.max(0, rpm - 850) / 800));
      }
    }

    this.ramp(this.nodes.oscMain.frequency, f0, 0.018);
    this.ramp(this.nodes.oscSub.frequency, Math.max(12, f0 * subRatio), 0.018);
    this.ramp(this.nodes.oscHarm.frequency, Math.min(5200, f0 * harmRatio), 0.018);
    this.ramp(this.nodes.oscSubG.gain, subAmt, 0.03);
    this.ramp(this.nodes.oscHarmG.gain, harmAmt * (0.45 + 0.55 * thr), 0.03);
    this.ramp(this.nodes.lfoOsc.frequency, lfoHz, 0.03);
    this.ramp(this.nodes.lfoDepth.gain, lfoAmt, 0.04);

    const exhBright =
      (
        {
          'OEM Catalisador': 0.55,
          'Sport Cat-Back': 0.85,
          'Titânio Valvetronic': 1.15,
          'Inconel 4-1': 1.25,
          'Straight Pipe': 1.45,
        } as Record<string, number>
      )[exh] || 0.85;
    const uNorm = Math.min(1.0, rpm / Math.min(18000, maxR));
    const lpHz = Math.min(5600, (360 + uNorm * 2400 + thr * 950) * exhBright);
    this.ramp(this.nodes.exhLow.frequency, lpHz, 0.03);
    this.ramp(
      this.nodes.exhLow.Q,
      exh === 'Inconel 4-1' ? 3.2 : exh === 'Straight Pipe' ? 2.4 : 1.4,
      0.04
    );
    this.ramp(this.nodes.exhPeak.frequency, Math.max(70, 175 - (exhD - 63) * 0.7), 0.04);
    this.ramp(this.nodes.iceBusGain.gain, sim.on ? 0.44 + 0.52 * thr : 0.14, 0.03);

    const dieselKnock = isDiesel
      ? 0.14 + 0.16 * thr + (1.0 - Math.min(1, uNorm * 2.2)) * 0.1
      : 0.0001;
    this.ramp(this.nodes.knockFilter.frequency, 950 + uNorm * 700, 0.03);
    this.ramp(this.nodes.knockGain.gain, dieselKnock, 0.03);

    const hasTurbo = ['Turbo', 'Biturbo', 'Quad Turbo', 'Twincharge'].includes(adm);
    const hasSc = adm === 'Supercompressor' || adm === 'Twincharge';
    const spool = hasTurbo
      ? Math.min(
          1.0,
          (rpm / Math.max(2200, Math.min(14000, maxR * 0.45))) *
            (0.35 + 0.65 * thr) *
            Math.min(2.2, 0.55 + turboB * 0.35)
        )
      : 0.0;
    if (hasTurbo) {
      const tHz =
        1250 +
        spool * 3600 +
        (adm === 'Quad Turbo' ? 420 : adm === 'Biturbo' ? 220 : 0);
      this.ramp(this.nodes.turboOsc.frequency, Math.min(6200, tHz), 0.04);
      this.ramp(
        this.nodes.turboGain.gain,
        Math.min(0.22, spool * (0.08 + Math.min(1.5, turboB * 0.05))),
        0.04
      );
    } else {
      this.ramp(this.nodes.turboGain.gain, 0.0001, 0.03);
    }

    if (hasSc) {
      const scHz = this.compressPitch(
        380 + (rpm / 7500) * 1450 * (1.0 + Math.min(2.5, scB * 0.14)),
        2400,
        4800
      );
      this.ramp(this.nodes.scOsc.frequency, scHz, 0.02);
      this.ramp(
        this.nodes.scGain.gain,
        Math.min(0.24, (0.045 + 0.075 * thr) * (0.65 + Math.min(2.0, scB * 0.2))),
        0.03
      );
    } else {
      this.ramp(this.nodes.scGain.gain, 0.0001, 0.03);
    }

    const nowMs = Date.now();
    if (
      hasTurbo &&
      this.prevThr > 0.38 &&
      thr < 0.08 &&
      this.prevSpool > 0.22 &&
      nowMs - this.lastCrackleAt > 260
    ) {
      this.lastCrackleAt = nowMs;
      try {
        const t0 = this.ctx.currentTime;
        this.nodes.bovFilter.frequency.setValueAtTime(
          2400 + Math.min(1200, turboB * 200),
          t0
        );
        this.nodes.bovFilter.frequency.exponentialRampToValueAtTime(750, t0 + 0.24);
        this.nodes.bovGain.gain.cancelScheduledValues(t0);
        this.nodes.bovGain.gain.setValueAtTime(0.0001, t0);
        this.nodes.bovGain.gain.linearRampToValueAtTime(0.3, t0 + 0.02);
        this.nodes.bovGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);
      } catch {
        // Ignore AudioParam error
      }
    } else if (
      (exh === 'Straight Pipe' || isCarb) &&
      thr < 0.05 &&
      rpm > maxR * 0.35 &&
      this.prevThr > 0.45 &&
      nowMs - this.lastCrackleAt > 190
    ) {
      this.lastCrackleAt = nowMs;
      try {
        const t0 = this.ctx.currentTime;
        this.nodes.bovFilter.frequency.setValueAtTime(520, t0);
        this.nodes.bovGain.gain.cancelScheduledValues(t0);
        this.nodes.bovGain.gain.setValueAtTime(0.0001, t0);
        this.nodes.bovGain.gain.linearRampToValueAtTime(0.26, t0 + 0.01);
        this.nodes.bovGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      } catch {
        // Ignore AudioParam error
      }
    }
    this.prevThr = thr;
    this.prevSpool = spool;

    if (isHybrid && sim.on) {
      const hKw = Math.max(10, Number(p.emotor_kw) || 120);
      const evHz = this.compressPitch(
        320 + (rpm / Math.min(18000, maxR)) * 1650,
        2200,
        3800
      );
      const regenBoost = thr <= 0.02 && rpm > 1400 ? 1.35 : 0.75;
      this.ramp(this.nodes.evOsc1.frequency, evHz, 0.025);
      this.ramp(this.nodes.evOsc2.frequency, evHz * 1.5, 0.025);
      this.ramp(this.nodes.evFilter.frequency, 1400, 0.04);
      this.ramp(
        this.nodes.evGain.gain,
        Math.min(0.16, (0.04 + 0.06 * thr) * Math.min(1.5, hKw / 160) * regenBoost),
        0.04
      );
    } else {
      this.ramp(this.nodes.evGain.gain, 0.0001, 0.035);
    }
  }

  public updateEv(params: Partial<EvConfig>, sim: EvEngineSim): void {
    if (
      !this.nodes ||
      !this.ctx ||
      this.muted ||
      this.volume <= 0.005 ||
      !sim ||
      (!sim.on && sim.currentRpm < 20)
    ) {
      if (this.nodes) this.silence();
      return;
    }
    if (this.ctx.state === 'suspended') return;
    const p = params || {};
    const rpm = Math.max(0, Number(sim.currentRpm) || 0);
    const maxR = Math.max(3000, Number(sim.maxRpm) || 16000);
    const thr = Math.max(0, Math.min(1, (Number(sim.throttlePct) || 0) / 100.0));
    const mType = String(p.motor_type || 'PMSM');
    const poles = Math.max(4, Number(p.poles) || 8);
    const inv = String(p.inverter || 'SiC Dual');
    const gb = String(p.gearbox_type || 'Redutor 1V Direto');

    this.ramp(this.nodes.iceBusGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.turboGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.scGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.knockGain.gain, 0.0001, 0.025);

    const u = Math.min(1.0, rpm / maxR);
    const gearShiftDrop = gb === 'Caixa EV 2V' && u > 0.48 ? 0.68 : 1.0;
    const fRaw = 95 + (rpm / 16000) * (1100 + poles * 42) * gearShiftDrop;
    const fEv = this.compressPitch(fRaw, 1800, 4400);

    let ratio2 = 2.0;
    let gain2 = 0.25;
    let filtHz = 1600 + u * 2400;
    this.nodes.evOsc1.type = 'sine';
    this.nodes.evOsc2.type = 'triangle';

    if (mType === 'Axial Flux') {
      ratio2 = 1.498;
      gain2 = 0.34;
      filtHz = 2200 + u * 2800;
    } else if (mType === 'Induction AC') {
      this.nodes.evOsc1.type = 'triangle';
      ratio2 = 0.968;
      gain2 = 0.38;
      filtHz = 1100 + u * 1800;
    } else if (mType === 'SynRM') {
      this.nodes.evOsc2.type = 'sawtooth';
      ratio2 = 2.5;
      gain2 = 0.3;
      filtHz = 1400 + u * 2100;
    }

    if (inv === 'IGBT Silício') gain2 += 0.08;
    const regGain = sim.isRegening ? 1.25 : 0.3 + 0.7 * thr;
    const mGain = Math.min(0.42, this.volume * 0.32);

    this.ramp(this.nodes.masterGain.gain, mGain, 0.03);
    this.ramp(this.nodes.evOsc1.frequency, sim.isRegening ? fEv * 1.12 : fEv, 0.02);
    this.ramp(this.nodes.evOsc2.frequency, Math.min(5800, fEv * ratio2), 0.02);
    this.ramp(this.nodes.evOsc2G.gain, gain2, 0.03);
    this.ramp(this.nodes.evFilter.frequency, Math.min(6000, filtHz), 0.03);
    this.ramp(this.nodes.evFilter.Q, mType === 'SynRM' ? 3.2 : 1.4, 0.03);
    this.ramp(
      this.nodes.evGain.gain,
      rpm < 25
        ? 0.025
        : Math.min(0.48, (0.08 + 0.34 * Math.min(1, u * 1.3)) * regGain),
      0.03
    );
  }

  public updateSteam(params: Partial<SteamConfig>, sim: SteamEngineSim): void {
    if (
      !this.nodes ||
      !this.ctx ||
      this.muted ||
      this.volume <= 0.005 ||
      !sim ||
      (!sim.on && sim.currentRpm < 2)
    ) {
      if (this.nodes) this.silence();
      return;
    }
    if (this.ctx.state === 'suspended') return;
    const p = params || {};
    const rpm = Math.max(0, Number(sim.currentRpm) || 0);
    const maxR = Math.max(20, Number(sim.maxRpm) || 320);
    const thr = Math.max(0, Math.min(1, (Number(sim.throttlePct) || 0) / 100.0));
    const isTurbine = p.engine_type === 'turbine';
    const cyl = Math.max(1, Number(p.cylinders) || 2);
    const actingMult = p.acting === 'Duplo Efeito' ? 2 : 1;
    const pressureBar = Math.max(0.5, Number(p.boiler_pressure_bar) || 12);
    const cutoff = Math.max(0.12, Math.min(0.85, (Number(p.cutoff_pct) || 45) / 100));
    const cond = p.condenser || 'Atmosférico';
    const condMute = cond === 'Atmosférico' ? 1.0 : cond === 'Jato de Água' ? 0.58 : 0.42;

    this.ramp(this.nodes.iceBusGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.evGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.scGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.knockGain.gain, 0.0001, 0.025);

    const mGain = Math.min(0.56, this.volume * 0.44);
    this.ramp(this.nodes.masterGain.gain, mGain, 0.03);

    const u = Math.min(1, rpm / maxR);
    if (isTurbine) {
      // Smooth continuous high-pressure steam rush + turbine blade whine
      this.ramp(this.nodes.bovFilter.frequency, 1100 + u * 2400, 0.04);
      this.ramp(this.nodes.bovFilter.Q, 0.85, 0.04);
      this.ramp(this.nodes.bovGain.gain, (0.08 + 0.34 * (0.3 + 0.7 * thr)) * (0.4 + 0.6 * u), 0.04);
      this.ramp(this.nodes.turboOsc.frequency, 420 + u * 2600, 0.03);
      this.ramp(this.nodes.turboGain.gain, (0.02 + 0.11 * u) * (0.4 + 0.6 * thr), 0.04);
      return;
    }

    this.ramp(this.nodes.turboGain.gain, 0.0001, 0.04);
    // Steady soft boiler steam hiss
    const baseHiss = (0.015 + 0.045 * thr) * Math.min(1.4, 0.5 + pressureBar / 24);
    this.ramp(this.nodes.bovFilter.frequency, 620 + u * 880, 0.04);
    this.ramp(this.nodes.bovFilter.Q, 1.3, 0.04);
    this.ramp(this.nodes.bovGain.gain, baseHiss * condMute, 0.04);

    // Rhythmic exhaust chuff bursts synchronized to stroke rate
    const chuffsPerRev = cyl * actingMult;
    const chuffHz = Math.max(0.6, (rpm / 60) * chuffsPerRev);
    const intervalMs = Math.max(38, 1000 / Math.min(28, chuffHz));
    const nowMs = performance.now();
    if (sim.on && rpm >= 2 && nowMs - this.lastSteamChuffAt >= intervalMs) {
      this.lastSteamChuffAt = nowMs;
      this.steamChuffIdx = (this.steamChuffIdx + 1) % Math.max(1, chuffsPerRev);
      const t = this.ctx.currentTime;
      const accent = this.steamChuffIdx === 0 ? 1.15 : 0.92;
      const chuffDur = Math.max(0.035, Math.min(0.18, (intervalMs / 1000) * (0.35 + cutoff * 0.45)));
      const peak = Math.min(0.45, (0.12 + 0.28 * thr) * condMute * accent * Math.min(1.3, 0.65 + pressureBar / 24));

      const src = this.ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(this.ctx);
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(240 + u * 340 + (this.steamChuffIdx % 2) * 35, t);
      filt.frequency.exponentialRampToValueAtTime(140 + u * 180, t + chuffDur);
      filt.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + chuffDur);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.nodes.masterGain);
      src.start(t);
      src.stop(t + chuffDur + 0.02);
    }
  }

  public playSteamWhistle(): void {
    if (this.muted || this.volume <= 0.01) return;
    if (!this.unlock() || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = Math.min(0.32, this.volume * 0.28);

    // Classic chime brass steam whistle chord (G4 + B4 + D5 + slight steam hiss)
    const freqs = [392, 493.88, 587.33];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i] * 0.97, now);
      osc.frequency.exponentialRampToValueAtTime(freqs[i], now + 0.07);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.985, now + 0.72);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol * (i === 0 ? 0.55 : 0.36), now + 0.05);
      g.gain.setValueAtTime(vol * (i === 0 ? 0.52 : 0.34), now + 0.52);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.78);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.8);
    }
  }

  public updateJet(params: Partial<JetConfig>, sim: JetEngineSim): void {
    if (
      !this.nodes ||
      !this.ctx ||
      this.muted ||
      this.volume <= 0.005 ||
      !sim ||
      (!sim.on && sim.currentRpm < 120)
    ) {
      if (this.nodes) this.silence();
      return;
    }
    if (this.ctx.state === 'suspended') return;
    const p = params || {};
    const rpm = Math.max(0, Number(sim.currentRpm) || 0);
    const maxR = Math.max(3000, Number(sim.maxRpm) || 14000);
    const thr = Math.max(0, Math.min(1, (Number(sim.throttlePct) || 0) / 100.0));
    const u = Math.min(1, rpm / maxR);
    const bpr = Math.max(0, Number(p.bpr) || 0);
    const abActive = sim.afterburnerActive && p.engine_type !== 'turboprop' && thr > 0.65;

    this.ramp(this.nodes.iceBusGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.evGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.scGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.knockGain.gain, 0.0001, 0.025);

    const mGain = Math.min(0.55, this.volume * 0.42);
    this.ramp(this.nodes.masterGain.gain, mGain, 0.03);

    // Jet broadband exhaust roar (deep roar when BPR is low or afterburner is lit)
    const roarFreq = abActive ? 540 + u * 680 : 320 + u * (820 - Math.min(400, bpr * 35));
    const roarGain = (0.05 + 0.32 * Math.pow(u, 1.3)) * (abActive ? 1.55 : 0.75 + 0.45 * thr);
    this.ramp(this.nodes.bovFilter.frequency, roarFreq, 0.04);
    this.ramp(this.nodes.bovFilter.Q, abActive ? 0.65 : 0.95, 0.04);
    this.ramp(this.nodes.bovGain.gain, Math.min(0.55, roarGain), 0.04);

    // High-speed compressor / fan N1 + N2 turbine whine
    const whineHz = this.compressPitch(420 + u * 3100 - bpr * 90, 2200, 4600);
    this.ramp(this.nodes.turboOsc.frequency, Math.max(180, whineHz), 0.03);
    this.ramp(this.nodes.turboGain.gain, (0.02 + 0.14 * u) * (1 / (1 + bpr * 0.12)), 0.04);
  }

  public playJetIgnitionCue(): void {
    if (this.muted || this.volume <= 0.01) return;
    if (!this.unlock() || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = Math.min(0.32, this.volume * 0.28);

    // Spool whine sweep + afterburner light-off thump
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(2150, now + 0.85);
    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(vol * 0.45, now + 0.15);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.95);

    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx);
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(220, now + 0.25);
    filt.frequency.exponentialRampToValueAtTime(1400, now + 0.45);
    filt.frequency.exponentialRampToValueAtTime(380, now + 0.95);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now + 0.22);
    ng.gain.linearRampToValueAtTime(vol * 0.9, now + 0.36);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.98);
    src.connect(filt);
    filt.connect(ng);
    ng.connect(ctx.destination);
    src.start(now + 0.22);
    src.stop(now + 1.0);
  }

  public playGearShift(
    isUp: boolean,
    style: 'manual' | 'gated' | 'dogbox' | 'dct' | 'auto' | 'amt' | 'cvt' | 'ev2' | 'ev1' = 'manual'
  ): void {
    if (this.muted || this.volume <= 0.01) return;
    if (style === 'cvt' || style === 'ev1') return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const isEv = style === 'ev2';
    const vol = Math.min(0.32, this.volume * (style === 'dogbox' ? 0.3 : style === 'auto' ? 0.16 : 0.24));

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isEv ? 'sine' : style === 'gated' ? 'square' : 'triangle';

    let startHz = isUp ? 190 : 260;
    let endHz = isUp ? 95 : 150;
    let dur = 0.085;
    if (style === 'dogbox') {
      startHz = isUp ? 310 : 390;
      endHz = isUp ? 130 : 210;
      dur = 0.055;
    } else if (style === 'dct') {
      startHz = isUp ? 250 : 330;
      endHz = isUp ? 120 : 190;
      dur = 0.045;
    } else if (style === 'gated') {
      startHz = isUp ? 520 : 620;
      endHz = isUp ? 180 : 240;
      dur = 0.095;
    } else if (style === 'auto') {
      startHz = isUp ? 140 : 185;
      endHz = isUp ? 85 : 115;
      dur = 0.11;
    } else if (style === 'amt') {
      startHz = isUp ? 235 : 305;
      endHz = isUp ? 110 : 170;
      dur = 0.068;
    } else if (style === 'ev2') {
      startHz = isUp ? 280 : 420;
      endHz = isUp ? 410 : 240;
      dur = 0.075;
    }

    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(endHz, now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.01);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);

    if (style === 'gated') {
      // Secondary metallic H-gate click
      const click = ctx.createOscillator();
      const cg = ctx.createGain();
      click.type = 'triangle';
      click.frequency.setValueAtTime(980, now + 0.045);
      click.frequency.exponentialRampToValueAtTime(420, now + 0.09);
      cg.gain.setValueAtTime(0.0001, now + 0.045);
      cg.gain.linearRampToValueAtTime(vol * 0.55, now + 0.052);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      click.connect(cg);
      cg.connect(ctx.destination);
      click.start(now + 0.045);
      click.stop(now + 0.105);
    }
  }

  public playAssemblyCue(stage: number, mode: 'ice' | 'hybrid' | 'electric'): void {
    if (this.muted || this.volume <= 0.01) return;
    const n = this.ensureInit();
    if (!n || !this.ctx) return;
    const ctx = this.ctx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const vol = Math.min(0.5, this.volume * 0.42);

    const tone = (
      type: OscillatorType,
      f0: number,
      f1: number,
      startOffset: number,
      dur: number,
      gainPeak: number
    ) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, now + startOffset);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + startOffset + dur);
      g.gain.setValueAtTime(0.0001, now + startOffset);
      g.gain.linearRampToValueAtTime(gainPeak * vol, now + startOffset + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };

    const burst = (freq: number, q: number, startOffset: number, dur: number, gainPeak: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(freq, now + startOffset);
      filt.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + startOffset);
      g.gain.linearRampToValueAtTime(gainPeak * vol, now + startOffset + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(ctx.destination);
      src.start(now + startOffset);
      src.stop(now + startOffset + dur + 0.02);
    };

    if (stage <= 0) {
      // Stage 0: Block / Core seating + metallic wrench lock
      tone('sine', 120, 48, 0, 0.22, 0.75);
      tone('triangle', 420, 220, 0.06, 0.09, 0.35);
      burst(900, 2.2, 0.02, 0.08, 0.45);
    } else if (stage === 1) {
      // Stage 1: Internal kinematics / crank & pistons or rotor assembly clicks
      tone('triangle', 340, 520, 0, 0.08, 0.42);
      tone('triangle', 510, 760, 0.09, 0.09, 0.38);
      burst(1600, 3.0, 0.03, 0.06, 0.35);
    } else if (stage === 2) {
      // Stage 2: Valvetrain / Induction / HV lock-in + pneumatic seat
      burst(1400, 1.8, 0, 0.16, 0.45);
      tone('sine', 640, 960, 0.04, 0.12, 0.36);
      tone('triangle', 260, 180, 0.10, 0.14, 0.32);
    } else {
      // Stage 3: Final seal & ignition / HV arming
      if (mode === 'electric') {
        tone('sine', 240, 720, 0, 0.28, 0.45);
        tone('triangle', 360, 1080, 0.04, 0.30, 0.28);
      } else {
        tone('sawtooth', 72, 135, 0, 0.22, 0.42);
        tone('sine', 110, 58, 0.14, 0.26, 0.65);
        burst(550, 1.4, 0.02, 0.18, 0.40);
      }
    }
  }
}

export const engineAudio = new EngineAudioSynthesizer();
