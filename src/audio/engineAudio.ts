import { createPulseVoice, pulseRecipe, vtecRecipe, V8_HEMI, type PulseRecipe, type PulseVoice } from './pulseVoice';
import { EXHAUST_MUFFLER_SPECS, hasVvtPhasing, isVtecEngaged, resolveExhaustMuffler, vtecSwitchRpm } from '../physics/icePhysics';
import { canJetEngineUseAfterburner } from '../physics/jetPhysics';
import { appState } from '../state/appState';
import type {
  BoostControlType,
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
  whiteNoiseBuf: AudioBuffer;
  pinkNoiseBuf: AudioBuffer;
  brownNoiseBuf: AudioBuffer;

  combustionWave: PeriodicWave;
  wankelWave: PeriodicWave;
  propSlapWave: PeriodicWave;
  fanBuzzWave: PeriodicWave;
  blowerWave: PeriodicWave;

  // ICE Combustion + Exhaust Pipe Comb Resonator + Induction
  exhLow: BiquadFilterNode;
  exhPeak: BiquadFilterNode;
  exhMid: BiquadFilterNode;
  exhShelf: BiquadFilterNode;
  exhPipeDelay: DelayNode;
  exhPipeFb: GainNode;
  exhPipeDamp: BiquadFilterNode;
  exhPipeWet: GainNode;
  iceShaper: WaveShaperNode;
  iceBusGain: GainNode;
  iceToneGain: GainNode;
  pulseVoice: PulseVoice;
  oscMain: OscillatorNode;
  oscMainG: GainNode;
  oscSub: OscillatorNode;
  oscSubG: GainNode;
  oscHarm: OscillatorNode;
  oscHarmG: GainNode;
  oscHarm2: OscillatorNode;
  oscHarm2G: GainNode;
  lfoOsc: OscillatorNode;
  lfoDepth: GainNode;
  lfoFilterDepth: GainNode;
  gritOsc: OscillatorNode;
  gritDepth: GainNode;
  intakeFilter: BiquadFilterNode;
  intakeGain: GainNode;
  knockFilter: BiquadFilterNode;
  knockGain: GainNode;

  // Shared Aero / Jet / BOV / Whine / Turbulence layers
  valveBusGain: GainNode;
  bovFilter: BiquadFilterNode;
  bovGain: GainNode;
  wgFilter: BiquadFilterNode;
  wgGain: GainNode;
  jetSubFilter: BiquadFilterNode;
  jetSubGain: GainNode;
  jetRoarFilter: BiquadFilterNode;
  jetRoarShaper: WaveShaperNode;
  jetRoarGain: GainNode;
  turbLfo: OscillatorNode;
  turbLfoRoarDepth: GainNode;
  turbLfoFreqDepth: GainNode;
  fanBuzzOsc: OscillatorNode;
  fanBuzzFilter: BiquadFilterNode;
  fanBuzzGain: GainNode;
  turboOsc: OscillatorNode;
  turboGain: GainNode;
  scOsc: OscillatorNode;
  scGain: GainNode;

  // EV / Hybrid Stator + Helical Gear Mesh + Inverter Carrier
  evFilter: BiquadFilterNode;
  evGain: GainNode;
  evOsc1: OscillatorNode;
  evOsc1G: GainNode;
  evOsc2: OscillatorNode;
  evOsc2G: GainNode;
  evOsc3: OscillatorNode;
  evOsc3G: GainNode;
}

class EngineAudioSynthesizer {
  private ctx: AudioContext | null = null;
  private nodes: AudioNodesGraph | null = null;
  private muted = false;
  private volume = 0.6;
  private prevSpool = 0;
  private prevRpm = 0;
  private boostReleaseArmed = false;
  private lastCrackleAt = 0;
  private lastOverrunPopAt = 0;
  private valveBusyUntilMs = 0;
  private valveStartedAtMs = 0;
  private valveFromLiftOff = false;
  private lastGearShiftSoundAt = 0;
  private activeValveStop: (() => void) | null = null;
  private lastSteamChuffAt = 0;
  private steamChuffIdx = 0;
  private prevIceOn = false;
  private vtecOn = false;
  private prevJetOn = false;
  private prevJetAb = false;

  private getAudioCtor(): typeof AudioContext | null {
    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    return win.AudioContext || win.webkitAudioContext || null;
  }

  private createWhiteNoiseBuffer(ac: AudioContext, durSec = 2.5): AudioBuffer {
    const len = Math.floor(ac.sampleRate * durSec);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2.0 - 1.0;
    return buf;
  }

  private createPinkNoiseBuffer(ac: AudioContext, durSec = 2.5): AudioBuffer {
    const len = Math.floor(ac.sampleRate * durSec);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2.0 - 1.0;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      ch[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11));
      b6 = white * 0.115926;
    }
    return buf;
  }

  private createBrownNoiseBuffer(ac: AudioContext, durSec = 2.5): AudioBuffer {
    const len = Math.floor(ac.sampleRate * durSec);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2.0 - 1.0;
      lastOut = (lastOut + 0.032 * white) / 1.032;
      ch[i] = Math.max(-1, Math.min(1, lastOut * 3.4));
    }
    return buf;
  }

  private makeWaveShaperCurve(amount: number, asym = 0.18): Float32Array<ArrayBuffer> {
    const n = 512;
    const curve = new Float32Array(new ArrayBuffer(n * 4));
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      const shifted = x + asym * x * x;
      curve[i] = Math.tanh(shifted * amount) / Math.tanh(amount);
    }
    return curve;
  }

  private buildCustomWaves(ac: AudioContext) {
    // 1. Asymmetric cylinder blowdown pulse (heavy 1..6 harmonics, rounded top-end -> zero synth buzz)
    const n = 32;
    const cReal = new Float32Array(n);
    const cImag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      const roll = Math.exp(-k * 0.16) / Math.pow(k, 1.12);
      cImag[k] = roll * (k % 2 === 0 ? 0.92 : 1.0);
      cReal[k] = roll * 0.28 * Math.sin(k * 0.7);
    }
    const combustionWave = ac.createPeriodicWave(cReal, cImag, { disableNormalization: false });

    // 2. Rotary Wankel bridge-port brap wave (rich odd + 2nd/4th harmonic bite)
    const wReal = new Float32Array(n);
    const wImag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      const boost = k === 2 || k === 4 || k === 6 ? 1.35 : 0.85;
      wImag[k] = (boost * Math.exp(-k * 0.11)) / Math.pow(k, 0.92);
      wReal[k] = 0.22 * wImag[k];
    }
    const wankelWave = ac.createPeriodicWave(wReal, wImag, { disableNormalization: false });

    // 3. Sharp narrow propeller blade-slap pulse (for Turboprop & Propfan)
    const pReal = new Float32Array(n);
    const pImag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      const d = k * 0.22;
      pReal[k] = Math.cos(d) * Math.exp(-k * 0.09);
      pImag[k] = Math.sin(d) * Math.exp(-k * 0.09) * 0.75;
    }
    const propSlapWave = ac.createPeriodicWave(pReal, pImag, { disableNormalization: false });

    // 4. Jet fan supersonic tip-shock "buzzsaw" wave (dense mid harmonics)
    const fReal = new Float32Array(n);
    const fImag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      const band = k >= 2 && k <= 12 ? 1.15 : 0.45;
      fImag[k] = (band * Math.exp(-k * 0.08)) / Math.sqrt(k);
    }
    const fanBuzzWave = ac.createPeriodicWave(fReal, fImag, { disableNormalization: false });

    // 5. Twin-screw supercharger: nearly pure, with a faint 2nd to 4th harmonic
    const blowerWave = ac.createPeriodicWave(
      new Float32Array(5),
      new Float32Array([0, 1, 0.17, 0.06, 0.04]),
      { disableNormalization: false }
    );

    return { combustionWave, wankelWave, propSlapWave, fanBuzzWave, blowerWave };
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

        const masterLimiter = ctx.createWaveShaper();
        masterLimiter.curve = this.makeWaveShaperCurve(1.42, 0.0);
        masterLimiter.oversample = '2x';

        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -13;
        comp.knee.value = 16;
        comp.ratio.value = 5;
        comp.attack.value = 0.004;
        comp.release.value = 0.14;
        masterLimiter.connect(comp);
        comp.connect(ctx.destination);

        const masterGain = ctx.createGain();
        masterGain.gain.value = 0.0001;
        masterGain.connect(masterLimiter);

        const whiteNoiseBuf = this.createWhiteNoiseBuffer(ctx);
        const pinkNoiseBuf = this.createPinkNoiseBuffer(ctx);
        const brownNoiseBuf = this.createBrownNoiseBuffer(ctx);
        const waves = this.buildCustomWaves(ctx);

        const whiteSrc = ctx.createBufferSource();
        whiteSrc.buffer = whiteNoiseBuf;
        whiteSrc.loop = true;

        const pinkSrc = ctx.createBufferSource();
        pinkSrc.buffer = pinkNoiseBuf;
        pinkSrc.loop = true;

        const brownSrc = ctx.createBufferSource();
        brownSrc.buffer = brownNoiseBuf;
        brownSrc.loop = true;

        // --- ICE Exhaust + Metallic Pipe Comb Resonator Chain ---
        const iceShaper = ctx.createWaveShaper();
        iceShaper.curve = this.makeWaveShaperCurve(2.25, 0.24);
        iceShaper.oversample = '2x';

        const exhLow = ctx.createBiquadFilter();
        exhLow.type = 'lowpass';
        exhLow.frequency.value = 420;
        exhLow.Q.value = 1.35;

        const exhPeak = ctx.createBiquadFilter();
        exhPeak.type = 'peaking';
        exhPeak.frequency.value = 135;
        exhPeak.Q.value = 1.25;
        exhPeak.gain.value = 5.5;

        const exhMid = ctx.createBiquadFilter();
        exhMid.type = 'peaking';
        exhMid.frequency.value = 380;
        exhMid.Q.value = 1.65;
        exhMid.gain.value = 2.5;

        const exhShelf = ctx.createBiquadFilter();
        exhShelf.type = 'highshelf';
        exhShelf.frequency.value = 1400;
        exhShelf.gain.value = 0;

        // Physical short exhaust-tube / muffler-chamber comb delay resonator
        const exhPipeDelay = ctx.createDelay(0.05);
        exhPipeDelay.delayTime.value = 0.0072;
        const exhPipeDamp = ctx.createBiquadFilter();
        exhPipeDamp.type = 'lowpass';
        exhPipeDamp.frequency.value = 1600;
        const exhPipeFb = ctx.createGain();
        exhPipeFb.gain.value = 0.34;
        const exhPipeWet = ctx.createGain();
        exhPipeWet.gain.value = 0.42;

        const iceBusGain = ctx.createGain();
        iceBusGain.gain.value = 0.0001;
        // Keep legacy oscillator bank muted ahead of the live muffler chain
        const iceToneGain = ctx.createGain();
        iceToneGain.gain.value = 0.0;
        iceShaper.connect(iceToneGain);
        iceToneGain.connect(exhLow);

        // Route the live combustion pulse voice directly through muffler filters & pipe resonator
        const pulseVoice = createPulseVoice(ctx, exhLow, iceBusGain);
        exhLow.connect(exhPeak);
        exhPeak.connect(exhMid);
        exhMid.connect(exhShelf);
        // Dry muffler path
        exhShelf.connect(iceBusGain);
        // Resonant exhaust pipe / chamber feedback path
        exhShelf.connect(exhPipeDelay);
        exhPipeDelay.connect(exhPipeDamp);
        exhPipeDamp.connect(exhPipeFb);
        exhPipeFb.connect(exhPipeDelay);
        exhPipeDamp.connect(exhPipeWet);
        exhPipeWet.connect(iceBusGain);

        iceBusGain.connect(masterGain);

        const oscMain = ctx.createOscillator();
        oscMain.setPeriodicWave(waves.combustionWave);
        const oscMainG = ctx.createGain();
        oscMainG.gain.value = 0.44;
        oscMain.connect(oscMainG);
        oscMainG.connect(iceShaper);

        const oscSub = ctx.createOscillator();
        oscSub.type = 'triangle';
        const oscSubG = ctx.createGain();
        oscSubG.gain.value = 0.38;
        oscSub.connect(oscSubG);
        oscSubG.connect(iceShaper);

        const oscHarm = ctx.createOscillator();
        oscHarm.setPeriodicWave(waves.combustionWave);
        const oscHarmG = ctx.createGain();
        oscHarmG.gain.value = 0.18;
        oscHarm.connect(oscHarmG);
        oscHarmG.connect(iceShaper);

        const oscHarm2 = ctx.createOscillator();
        oscHarm2.type = 'triangle';
        const oscHarm2G = ctx.createGain();
        oscHarm2G.gain.value = 0.08;
        oscHarm2.connect(oscHarm2G);
        oscHarm2G.connect(iceShaper);

        // Cam-lope & cycle pulse modulator
        const lfoOsc = ctx.createOscillator();
        lfoOsc.type = 'sine';
        lfoOsc.frequency.value = 11.0;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 0.0;
        lfoOsc.connect(lfoDepth);
        lfoDepth.connect(oscMainG.gain);

        const lfoFilterDepth = ctx.createGain();
        lfoFilterDepth.gain.value = 0.0;
        lfoOsc.connect(lfoFilterDepth);
        lfoFilterDepth.connect(exhLow.frequency);

        // Cycle-to-cycle combustion FM micro-jitter (removes robotic pitch steadiness)
        const gritOsc = ctx.createOscillator();
        gritOsc.type = 'triangle';
        gritOsc.frequency.value = 37.5;
        const gritDepth = ctx.createGain();
        gritDepth.gain.value = 0.0;
        gritOsc.connect(gritDepth);
        gritDepth.connect(oscMain.frequency);
        gritDepth.connect(oscSub.frequency);

        const intakeFilter = ctx.createBiquadFilter();
        intakeFilter.type = 'bandpass';
        intakeFilter.frequency.value = 540;
        intakeFilter.Q.value = 1.25;
        const intakeGain = ctx.createGain();
        intakeGain.gain.value = 0.0001;
        pinkSrc.connect(intakeFilter);
        intakeFilter.connect(intakeGain);
        intakeGain.connect(masterGain);

        const knockFilter = ctx.createBiquadFilter();
        knockFilter.type = 'bandpass';
        knockFilter.frequency.value = 1150;
        knockFilter.Q.value = 2.8;
        const knockGain = ctx.createGain();
        knockGain.gain.value = 0.0001;
        whiteSrc.connect(knockFilter);
        knockFilter.connect(knockGain);
        knockGain.connect(iceBusGain);

        // --- Aero / BOV / Wastegate Screamer / Jet Sub + Shear Roar + Fan Buzzsaw + Turbulence ---
        const valveBusGain = ctx.createGain();
        valveBusGain.gain.value = 0.6;
        valveBusGain.connect(ctx.destination);

        const bovFilter = ctx.createBiquadFilter();
        bovFilter.type = 'bandpass';
        bovFilter.frequency.value = 1900;
        bovFilter.Q.value = 2.6;
        const bovGain = ctx.createGain();
        bovGain.gain.value = 0.0001;
        whiteSrc.connect(bovFilter);
        bovFilter.connect(bovGain);
        bovGain.connect(valveBusGain);

        const wgFilter = ctx.createBiquadFilter();
        wgFilter.type = 'bandpass';
        wgFilter.frequency.value = 1450;
        wgFilter.Q.value = 2.1;
        const wgGain = ctx.createGain();
        wgGain.gain.value = 0.0001;
        pinkSrc.connect(wgFilter);
        whiteSrc.connect(wgFilter);
        wgFilter.connect(wgGain);
        wgGain.connect(iceBusGain);

        const jetSubFilter = ctx.createBiquadFilter();
        jetSubFilter.type = 'lowpass';
        jetSubFilter.frequency.value = 165;
        jetSubFilter.Q.value = 1.1;
        const jetSubGain = ctx.createGain();
        jetSubGain.gain.value = 0.0001;
        brownSrc.connect(jetSubFilter);
        jetSubFilter.connect(jetSubGain);
        jetSubGain.connect(masterGain);

        const jetRoarFilter = ctx.createBiquadFilter();
        jetRoarFilter.type = 'bandpass';
        jetRoarFilter.frequency.value = 520;
        jetRoarFilter.Q.value = 0.72;
        const jetRoarShaper = ctx.createWaveShaper();
        jetRoarShaper.curve = this.makeWaveShaperCurve(1.1, 0.0);
        const jetRoarGain = ctx.createGain();
        jetRoarGain.gain.value = 0.0001;
        pinkSrc.connect(jetRoarFilter);
        jetRoarFilter.connect(jetRoarShaper);
        jetRoarShaper.connect(jetRoarGain);
        jetRoarGain.connect(masterGain);

        // Organic aerodynamic turbulence LFO for churning exhaust & afterburner roar
        const turbLfo = ctx.createOscillator();
        turbLfo.type = 'sine';
        turbLfo.frequency.value = 6.8;
        const turbLfoRoarDepth = ctx.createGain();
        turbLfoRoarDepth.gain.value = 0.0;
        turbLfo.connect(turbLfoRoarDepth);
        turbLfoRoarDepth.connect(jetRoarGain.gain);
        const turbLfoFreqDepth = ctx.createGain();
        turbLfoFreqDepth.gain.value = 0.0;
        turbLfo.connect(turbLfoFreqDepth);
        turbLfoFreqDepth.connect(jetRoarFilter.frequency);

        // Jet fan tip-shock buzzsaw oscillator
        const fanBuzzOsc = ctx.createOscillator();
        fanBuzzOsc.setPeriodicWave(waves.fanBuzzWave);
        fanBuzzOsc.frequency.value = 210;
        const fanBuzzFilter = ctx.createBiquadFilter();
        fanBuzzFilter.type = 'bandpass';
        fanBuzzFilter.frequency.value = 720;
        fanBuzzFilter.Q.value = 1.1;
        const fanBuzzGain = ctx.createGain();
        fanBuzzGain.gain.value = 0.0001;
        fanBuzzOsc.connect(fanBuzzFilter);
        fanBuzzFilter.connect(fanBuzzGain);
        fanBuzzGain.connect(masterGain);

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

        // --- EV / Hybrid Stator + Inverter Carrier ---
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

        const evOsc3 = ctx.createOscillator();
        evOsc3.type = 'sine';
        const evOsc3G = ctx.createGain();
        evOsc3G.gain.value = 0.05;
        evOsc3.connect(evOsc3G);
        evOsc3G.connect(evGain);

        const now = ctx.currentTime;
        oscMain.start(now);
        oscSub.start(now);
        oscHarm.start(now);
        oscHarm2.start(now);
        lfoOsc.start(now);
        gritOsc.start(now);
        turbLfo.start(now);
        whiteSrc.start(now);
        pinkSrc.start(now);
        brownSrc.start(now);
        fanBuzzOsc.start(now);
        turboOsc.start(now);
        scOsc.start(now);
        evOsc1.start(now);
        evOsc2.start(now);
        evOsc3.start(now);

        this.nodes = {
          masterGain,
          whiteNoiseBuf,
          pinkNoiseBuf,
          brownNoiseBuf,
          ...waves,
          exhLow,
          exhPeak,
          exhMid,
          exhShelf,
          exhPipeDelay,
          exhPipeFb,
          exhPipeDamp,
          exhPipeWet,
          iceShaper,
          iceBusGain,
          iceToneGain,
          pulseVoice,
          oscMain,
          oscMainG,
          oscSub,
          oscSubG,
          oscHarm,
          oscHarmG,
          oscHarm2,
          oscHarm2G,
          lfoOsc,
          lfoDepth,
          lfoFilterDepth,
          gritOsc,
          gritDepth,
          intakeFilter,
          intakeGain,
          knockFilter,
          knockGain,
          valveBusGain,
          bovFilter,
          bovGain,
          wgFilter,
          wgGain,
          jetSubFilter,
          jetSubGain,
          jetRoarFilter,
          jetRoarShaper,
          jetRoarGain,
          turbLfo,
          turbLfoRoarDepth,
          turbLfoFreqDepth,
          fanBuzzOsc,
          fanBuzzFilter,
          fanBuzzGain,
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
          evOsc3,
          evOsc3G,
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

  /** Plays the engine with combustion pulses, or with the oscillators when there is no recipe. */
  private usePulses(recipe: PulseRecipe | null): void {
    this.nodes?.pulseVoice.use(recipe);
    this.ramp(this.nodes?.iceToneGain.gain, recipe ? 0 : 1, 0.03);
  }

  private compressPitch(rawHz: number, kneeHz: number, maxHz: number): number {
    if (rawHz <= kneeHz) return rawHz;
    return Math.min(maxHz, kneeHz + Math.pow(rawHz - kneeHz, 0.72) * 3.1);
  }

  private playStarterCrankCue(isDiesel: boolean, cyl: number): void {
    if (!this.ctx || !this.nodes || this.muted || this.volume <= 0.01) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = Math.min(0.28, this.volume * 0.26);

    // 12V starter gear whine + 3 rhythmic compression strokes before catching
    const crankOsc = ctx.createOscillator();
    const crankG = ctx.createGain();
    crankOsc.type = 'triangle';
    crankOsc.frequency.setValueAtTime(isDiesel ? 290 : 340, now);
    crankOsc.frequency.linearRampToValueAtTime(isDiesel ? 360 : 440, now + 0.34);
    crankG.gain.setValueAtTime(0.0001, now);
    crankG.gain.linearRampToValueAtTime(vol * 0.25, now + 0.03);
    crankG.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    crankOsc.connect(crankG);
    crankG.connect(this.nodes.masterGain);
    crankOsc.start(now);
    crankOsc.stop(now + 0.38);

    const strokes = Math.min(4, Math.max(2, Math.round(cyl / 2)));
    for (let s = 0; s < strokes; s++) {
      const t = now + s * 0.11;
      const thud = ctx.createBufferSource();
      thud.buffer = this.nodes.brownNoiseBuf;
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(isDiesel ? 240 : 185, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * 0.85, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
      thud.connect(filt);
      filt.connect(g);
      g.connect(this.nodes.masterGain);
      thud.start(t);
      thud.stop(t + 0.11);
    }
  }

  private triggerCracklePops(count: number, volScale: number): void {
    if (!this.ctx || !this.nodes) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (let i = 0; i < count; i++) {
      const offset = i * (0.048 + Math.random() * 0.06);
      const t = now + offset;
      const dur = 0.08 + Math.random() * 0.05;
      const peak = Math.min(0.44, (0.22 + Math.random() * 0.18) * volScale);

      const src = ctx.createBufferSource();
      src.buffer = this.nodes.pinkNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(360 + Math.random() * 420, t);
      bp.frequency.exponentialRampToValueAtTime(95, t + dur);
      bp.Q.value = 1.25;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.nodes.exhPipeDelay);
      g.connect(this.nodes.masterGain);
      src.start(t);
      src.stop(t + dur + 0.02);
    }
  }

  private stopActiveBoostValve(nowMs = Date.now()): void {
    if (!this.ctx || !this.nodes) {
      this.activeValveStop = null;
      this.valveBusyUntilMs = nowMs;
      return;
    }
    const now = this.ctx.currentTime;
    try {
      this.nodes.valveBusGain.gain.cancelScheduledValues(now);
      this.nodes.valveBusGain.gain.setTargetAtTime(0.0001, now, 0.015);
      this.nodes.bovGain.gain.cancelScheduledValues(now);
      this.nodes.bovGain.gain.setTargetAtTime(0.0001, now, 0.015);
    } catch {
      // Ignore AudioParam edge cases
    }
    if (this.activeValveStop) {
      try {
        this.activeValveStop();
      } catch {
        // Ignore already-stopped nodes
      }
      this.activeValveStop = null;
    }
    this.valveBusyUntilMs = nowMs;
  }

  private triggerBoostValveSound(
    kind: BoostControlType,
    turboBar: number,
    scBar: number,
    previewVolScale = 1.0,
    source: 'lift' | 'shift' = 'lift'
  ): void {
    if (!this.ctx || !this.nodes || this.muted || this.volume <= 0.005) return;
    const nowMs = Date.now();
    const isBusy = nowMs < this.valveBusyUntilMs + 100;
    if (source === 'lift') {
      // Lift-off never interrupts an active stutter; wait until full finish + 0.1s gap
      if (isBusy) return;
    } else {
      // Shifts ignore duplicates within 280ms; if an earlier tail is still ringing, cut it and wait 0.1s
      if (nowMs - this.valveStartedAtMs < 280) return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const interrupted = isBusy;
    const t0 = interrupted ? now + 0.10 : now;
    const delayMs = interrupted ? 100 : 0;

    if (this.activeValveStop) {
      try {
        this.activeValveStop();
      } catch {
        // Ignore cleanup edge case
      }
      this.activeValveStop = null;
    }

    const boostBar = Math.max(turboBar, scBar, 0.8);
    const barScale = Math.min(1.4, 0.78 + boostBar * 0.22) * previewVolScale;
    const bFilt = this.nodes.bovFilter;
    const bGain = this.nodes.bovGain;
    const vBus = this.nodes.valveBusGain;
    const durMapMs: Record<BoostControlType, number> = {
      no_bov: source === 'shift' ? 420 : 1100,
      diverter: 680,
      bypass_sc: 580,
      blow_off: 540,
      e_turbo: 460,
      wastegate: 440,
    };
    this.valveStartedAtMs = nowMs + delayMs;
    this.valveBusyUntilMs = nowMs + delayMs + (durMapMs[kind] ?? 540);
    this.valveFromLiftOff = source === 'lift';

    vBus.gain.cancelScheduledValues(now);
    if (interrupted) {
      // Clean fade-out during the 0.1s gap so consecutive shift stutters never stack
      vBus.gain.setTargetAtTime(0.0001, now, 0.014);
      vBus.gain.setValueAtTime(0.0001, t0 - 0.005);
    } else {
      vBus.gain.setValueAtTime(Math.max(0.0001, vBus.gain.value), t0);
    }
    vBus.gain.linearRampToValueAtTime(
      Math.min(kind === 'no_bov' ? 1.35 : 0.98, this.volume * (kind === 'no_bov' ? 1.35 : 0.95)),
      t0 + 0.008
    );

    try {
      bFilt.frequency.cancelScheduledValues(now);
      bGain.gain.cancelScheduledValues(now);
      if (interrupted) {
        bGain.gain.setTargetAtTime(0.0001, now, 0.014);
      }
      bGain.gain.setValueAtTime(0.0001, t0);

      if (kind === 'blow_off') {
        // Atmospheric Blow-Off Valve: crisp, lingering "PSSSSSSSHHHHH-tshh!" vent (~0.54s)
        bFilt.Q.value = 1.95;
        bFilt.frequency.setValueAtTime(4500 + Math.min(1400, boostBar * 300), t0);
        bFilt.frequency.exponentialRampToValueAtTime(1350, t0 + 0.50);
        bGain.gain.linearRampToValueAtTime(Math.min(0.58, 0.44 * barScale), t0 + 0.006);
        bGain.gain.exponentialRampToValueAtTime(0.16 * barScale, t0 + 0.24);
        bGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.54);

        const pop = ctx.createOscillator();
        const pg = ctx.createGain();
        pop.type = 'sine';
        pop.frequency.setValueAtTime(2600, t0);
        pop.frequency.exponentialRampToValueAtTime(980, t0 + 0.032);
        pg.gain.setValueAtTime(0.0001, t0);
        pg.gain.linearRampToValueAtTime(0.17 * barScale, t0 + 0.004);
        pg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.038);
        pop.connect(pg);
        pg.connect(vBus);
        pop.start(t0);
        pop.stop(t0 + 0.045);
      } else if (kind === 'diverter') {
        // High-Flow Diverter Valve: MORE INTENSE & longer than BOV (~0.68s)
        bFilt.Q.value = 1.75;
        bFilt.frequency.setValueAtTime(4200 + Math.min(1600, boostBar * 360), t0);
        bFilt.frequency.exponentialRampToValueAtTime(640, t0 + 0.64);
        bGain.gain.linearRampToValueAtTime(Math.min(0.95, 0.74 * barScale), t0 + 0.006);
        bGain.gain.exponentialRampToValueAtTime(0.32 * barScale, t0 + 0.26);
        bGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.68);

        // Thick pressurized white-noise chesty intake blast layered under high-pressure hiss
        const dvSrc = ctx.createBufferSource();
        dvSrc.buffer = this.nodes.whiteNoiseBuf;
        const dvFilt = ctx.createBiquadFilter();
        dvFilt.type = 'bandpass';
        dvFilt.Q.value = 1.45;
        dvFilt.frequency.setValueAtTime(1650 + Math.min(500, boostBar * 150), t0);
        dvFilt.frequency.exponentialRampToValueAtTime(340, t0 + 0.56);
        const dvG = ctx.createGain();
        dvG.gain.setValueAtTime(0.0001, t0);
        dvG.gain.linearRampToValueAtTime(Math.min(0.68, 0.52 * barScale), t0 + 0.008);
        dvG.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.58);
        dvSrc.connect(dvFilt);
        dvFilt.connect(dvG);
        dvG.connect(vBus);
        dvSrc.start(t0);
        dvSrc.stop(t0 + 0.62);

        // Forceful valve diaphragm slam
        const slam = ctx.createOscillator();
        const sg = ctx.createGain();
        slam.type = 'triangle';
        slam.frequency.setValueAtTime(620, t0);
        slam.frequency.exponentialRampToValueAtTime(115, t0 + 0.075);
        sg.gain.setValueAtTime(0.0001, t0);
        sg.gain.linearRampToValueAtTime(Math.min(0.36, 0.28 * barScale), t0 + 0.005);
        sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.088);
        slam.connect(sg);
        sg.connect(vBus);
        slam.start(t0);
        slam.stop(t0 + 0.095);
        this.activeValveStop = () => {
          const tCut = ctx.currentTime;
          try {
            dvG.gain.cancelScheduledValues(tCut);
            dvG.gain.setTargetAtTime(0.0001, tCut, 0.012);
            dvSrc.stop(tCut + 0.04);
            slam.stop(tCut + 0.04);
          } catch {
            // Ignore stop edge cases
          }
        };
      } else if (kind === 'no_bov') {
        // Surge (No BOV): the air turns back through the compressor, over and over. Timed on recordings.
        // Gear shift (Audi 90 quattro IMSA GTO): 3 beats of 130 ms, the first a loud crack at 4 kHz.
        // Lift-off (Audi Sport quattro S1): 13 beats of 84 to 68 ms, each a chirp that falls to half its pitch
        const shifting = source === 'shift';
        const pipeDelay = ctx.createDelay(0.05);
        pipeDelay.delayTime.setValueAtTime(0.0042, t0);
        const pipeDamp = ctx.createBiquadFilter();
        pipeDamp.type = 'lowpass';
        pipeDamp.frequency.setValueAtTime(2600, t0);
        const pipeFb = ctx.createGain();
        pipeFb.gain.setValueAtTime(0.44, t0);
        const pipeOut = ctx.createGain();
        pipeOut.gain.setValueAtTime(0.62, t0);
        pipeDelay.connect(pipeDamp);
        pipeDamp.connect(pipeFb);
        pipeFb.connect(pipeDelay);
        pipeDelay.connect(pipeOut);
        pipeOut.connect(vBus);

        // Rush of air under the chirp
        const surgeSrc = ctx.createBufferSource();
        surgeSrc.buffer = this.nodes.whiteNoiseBuf;
        const surgeFilt = ctx.createBiquadFilter();
        surgeFilt.type = 'bandpass';
        surgeFilt.Q.value = 1.1;
        surgeFilt.frequency.setValueAtTime(shifting ? 4300 : 2400, t0);
        const surgeG = ctx.createGain();
        surgeG.gain.setValueAtTime(0.0001, t0);
        surgeSrc.connect(surgeFilt);
        surgeFilt.connect(surgeG);
        surgeG.connect(vBus);
        surgeG.connect(pipeDelay);

        bFilt.Q.value = 4.5;
        const beats = shifting ? 3 : 13;
        let at = t0;
        for (let i = 0; i < beats; i++) {
          const k = i / (beats - 1);
          const span = (shifting ? 0.13 : 0.084 - 0.016 * k) * (0.94 + 0.12 * Math.random());
          const level = barScale * (shifting ? [0.95, 0.5, 0.35][i] : 1 - 0.58 * k) * (0.85 + 0.3 * Math.random());
          const tone = shifting ? 4400 - 900 * k : 2700 - 800 * k;
          bFilt.frequency.setValueAtTime(tone, at);
          bFilt.frequency.exponentialRampToValueAtTime(tone * (shifting ? 0.85 : 0.52), at + span * 0.9);
          for (const [param, gain] of [[bGain.gain, 1.35], [surgeG.gain, 0.45]] as const) {
            param.linearRampToValueAtTime(gain * level, at + 0.01);
            param.exponentialRampToValueAtTime(gain * level * (shifting ? 0.3 : 0.6), at + span * 0.6);
            param.exponentialRampToValueAtTime(gain * level * 0.06, at + span * 0.95);
          }
          at += span;
        }
        bGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.04);
        surgeG.gain.exponentialRampToValueAtTime(0.0001, at + 0.04);

        surgeSrc.start(t0);
        surgeSrc.stop(at + 0.06);
        this.activeValveStop = () => {
          const tCut = ctx.currentTime;
          try {
            surgeG.gain.cancelScheduledValues(tCut);
            surgeG.gain.setTargetAtTime(0.0001, tCut, 0.012);
            surgeSrc.stop(tCut + 0.045);
          } catch {
            // Ignore stop edge cases
          }
        };
      } else if (kind === 'e_turbo') {
        // E-Turbo: sustained MGU-H electric spool regen drop + crisp electronic vent (~0.46s)
        bFilt.Q.value = 2.8;
        bFilt.frequency.setValueAtTime(4000, t0);
        bFilt.frequency.exponentialRampToValueAtTime(1950, t0 + 0.34);
        bGain.gain.linearRampToValueAtTime(Math.min(0.55, 0.42 * barScale), t0 + 0.006);
        bGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.36);

        const eWhine = ctx.createOscillator();
        const eWhine2 = ctx.createOscillator();
        const eg = ctx.createGain();
        eWhine.type = 'sine';
        eWhine2.type = 'triangle';
        eWhine.frequency.setValueAtTime(5300, t0);
        eWhine.frequency.exponentialRampToValueAtTime(1450, t0 + 0.42);
        eWhine2.frequency.setValueAtTime(2650, t0);
        eWhine2.frequency.exponentialRampToValueAtTime(725, t0 + 0.42);
        eg.gain.setValueAtTime(0.0001, t0);
        eg.gain.linearRampToValueAtTime(0.21 * barScale, t0 + 0.012);
        eg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.44);
        eWhine.connect(eg);
        eWhine2.connect(eg);
        eg.connect(vBus);
        eWhine.start(t0);
        eWhine2.start(t0);
        eWhine.stop(t0 + 0.46);
        eWhine2.stop(t0 + 0.46);
      } else if (kind === 'bypass_sc') {
        // Supercharger Bypass Valve: long warm recirculated blower intake "fwooooosh" (~0.58s)
        bFilt.Q.value = 1.55;
        bFilt.frequency.setValueAtTime(1500 + Math.min(450, scBar * 160), t0);
        bFilt.frequency.exponentialRampToValueAtTime(350, t0 + 0.54);
        bGain.gain.linearRampToValueAtTime(Math.min(0.70, 0.54 * barScale), t0 + 0.020);
        bGain.gain.exponentialRampToValueAtTime(0.16 * barScale, t0 + 0.28);
        bGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.58);

        const scDrop = ctx.createOscillator();
        const sg = ctx.createGain();
        scDrop.type = 'triangle';
        scDrop.frequency.setValueAtTime(1600, t0);
        scDrop.frequency.exponentialRampToValueAtTime(420, t0 + 0.42);
        sg.gain.setValueAtTime(0.0001, t0);
        sg.gain.linearRampToValueAtTime(0.17 * barScale, t0 + 0.012);
        sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.44);
        scDrop.connect(sg);
        sg.connect(vBus);
        scDrop.start(t0);
        scDrop.stop(t0 + 0.46);
      } else if (kind === 'wastegate') {
        // External Wastegate: sustained raw screamer-pipe bark + mechanical gate snap + exhaust pop (~0.44s)
        bFilt.Q.value = 1.45;
        bFilt.frequency.setValueAtTime(2100 + Math.min(700, boostBar * 180), t0);
        bFilt.frequency.exponentialRampToValueAtTime(480, t0 + 0.40);
        bGain.gain.linearRampToValueAtTime(Math.min(0.78, 0.62 * barScale), t0 + 0.005);
        bGain.gain.exponentialRampToValueAtTime(0.18 * barScale, t0 + 0.18);
        bGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.44);

        const clack = ctx.createOscillator();
        const cg = ctx.createGain();
        clack.type = 'sawtooth';
        clack.frequency.setValueAtTime(1650, t0);
        clack.frequency.exponentialRampToValueAtTime(320, t0 + 0.065);
        cg.gain.setValueAtTime(0.0001, t0);
        cg.gain.linearRampToValueAtTime(0.24 * barScale, t0 + 0.004);
        cg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.075);
        clack.connect(cg);
        cg.connect(vBus);
        clack.start(t0);
        clack.stop(t0 + 0.085);
        this.triggerCracklePops(2, 0.78 * barScale);
      }
    } catch {
      // Ignore AudioParam edge cases
    }
  }

  public triggerBoostShiftRelease(params: Partial<IceConfig>, sim: IceEngineSim): void {
    if (!this.ctx || !this.nodes || this.muted || this.volume <= 0.005 || !sim.on) return;
    const adm = String(params.admissao || 'Atmosférico');
    if (adm === 'Atmosférico') return;
    const nowMs = Date.now();
    if (nowMs - this.valveStartedAtMs < 240 || nowMs - this.lastCrackleAt < 240) return;
    this.lastCrackleAt = nowMs;
    this.boostReleaseArmed = false;
    const kind = (params.boost_control || 'blow_off') as BoostControlType;
    this.triggerBoostValveSound(
      kind,
      Math.max(0, Number(params.turbo_bar) || 0),
      Math.max(0, Number(params.sc_bar) || 0),
      1.15,
      'shift'
    );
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
    this.ramp(this.nodes.intakeGain.gain, 0.0001, 0.03);
    this.ramp(this.nodes.turboGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.fanBuzzGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.scGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.evGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.bovGain.gain, 0.0001, 0.03);
    this.ramp(this.nodes.valveBusGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.wgGain.gain, 0.0001, 0.03);
    this.ramp(this.nodes.jetSubGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.jetRoarGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.turbLfoRoarDepth.gain, 0.0, 0.03);
    this.ramp(this.nodes.turbLfoFreqDepth.gain, 0.0, 0.03);
    this.ramp(this.nodes.knockGain.gain, 0.0001, 0.03);
    this.boostReleaseArmed = false;
    this.stopActiveBoostValve(Date.now());
    this.valveBusyUntilMs = 0;
    this.prevRpm = 0;
    this.prevIceOn = false;
    this.prevJetOn = false;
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
      this.prevSpool = 0;
      this.prevRpm = 0;
      this.boostReleaseArmed = false;
      return;
    }
    if (this.ctx.state === 'suspended') return;
    const p = params || {};
    const rpm = Math.max(0, Number(sim.currentRpm) || 0);
    const maxR = Math.max(1500, Number(sim.maxRpm) || 6500);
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
    const exMuffler = resolveExhaustMuffler(exh, p.exhaust_muffler);
    const mufSpec = EXHAUST_MUFFLER_SPECS[exMuffler];
    const exhD = Math.max(35, Number(p.exhaust_diameter) || 63);
    const uNorm = Math.min(1.0, rpm / Math.min(18000, maxR));
    const idleRpm = Math.max(550, Number(sim.idleRpm) || 880);
    const isDecel = rpm < this.prevRpm - 5 && rpm > idleRpm * 1.2 && thr < 0.16;
    const decelDepth = isDecel
      ? Math.min(1.0, (rpm - idleRpm) / Math.max(1100, maxR * 0.55))
      : 0.0;

    if (sim.on && !this.prevIceOn && rpm < 320) {
      this.playStarterCrankCue(isDiesel, cyl);
    }
    this.prevIceOn = Boolean(sim.on);

    // Silence jet-only aero buses cleanly
    this.ramp(this.nodes.jetRoarGain.gain, 0.0001, 0.03);
    this.ramp(this.nodes.fanBuzzGain.gain, 0.0001, 0.03);
    this.ramp(this.nodes.turbLfoRoarDepth.gain, 0.0, 0.03);
    this.ramp(this.nodes.turbLfoFreqDepth.gain, 0.0, 0.03);

    const mGain = Math.min(0.54, this.volume * (0.33 + 0.19 * Math.max(thr, decelDepth * 0.68)));
    this.ramp(this.nodes.masterGain.gain, mGain, 0.03);

    const cycleMult = isWankel || is2T ? 1.0 : 0.5;
    const rawFireHz = Math.max(16, (rpm * cyl * cycleMult) / 60.0);
    const f0 = this.compressPitch(rawFireHz, 480, 2400);

    let subRatio = 0.5;
    let subAmt = 0.40;
    let harmRatio = 2.0;
    let harmAmt = 0.20;
    let harm2Ratio = 3.0;
    let harm2Amt = 0.09;
    let lfoAmt = 0.0;
    let lfoFilterAmt = 0.0;
    let lfoHz = 10.0;
    let gritAmt = f0 * 0.018 * (1.0 - 0.55 * uNorm);
    let wild = 0;

    this.nodes.oscMain.setPeriodicWave(isWankel ? this.nodes.wankelWave : this.nodes.combustionWave);
    this.nodes.oscHarm.setPeriodicWave(isWankel ? this.nodes.wankelWave : this.nodes.combustionWave);
    this.nodes.oscSub.type = isDiesel ? 'sawtooth' : 'triangle';

    if (isWankel) {
      subRatio = 0.996;
      subAmt = 0.36;
      harmRatio = 2.004;
      harmAmt = 0.28;
      harm2Ratio = 3.008;
      harm2Amt = 0.16;
      const wPort = String(p.camshaft || 'Side Port');
      const brapDepth =
        wPort === 'Full-Bridge' || wPort === 'Peripheral Port'
          ? 0.36
          : wPort === 'Half-Bridge'
            ? 0.31
            : wPort === 'Street Port'
              ? 0.25
              : 0.19;
      const brapFade = Math.max(0, 1.0 - Math.max(0, rpm - 1100) / 2400);
      lfoHz = 8.5 + (rpm / 1000) * 3.2;
      // From a hint with side ports to all of it with peripheral ports
      wild = ((brapDepth - 0.17) / 0.19) * brapFade * (1 - 0.7 * thr);
      lfoAmt = brapDepth * brapFade;
      lfoFilterAmt = (150 + brapDepth * 190) * brapFade;
    } else if (fmt === 'V' && cyl === 8) {
      subRatio = 0.25;
      subAmt = 0.54;
      harmRatio = 1.5;
      harmAmt = 0.24;
      harm2Ratio = 2.5;
      harm2Amt = 0.12;
      const chop = rpm < 2000 ? 1.0 - Math.max(0, rpm - 750) / 1250 : 0;
      lfoHz = Math.max(7.0, (rpm / 60) * 0.65);
      lfoAmt = 0.12 * chop;
      lfoFilterAmt = 110 * chop;
      gritAmt *= 1.45;
    } else if (fmt === 'V' && cyl >= 10) {
      subRatio = 0.5;
      subAmt = 0.26;
      harmRatio = 2.0;
      harmAmt = 0.36;
      harm2Ratio = 4.0;
      harm2Amt = 0.18;
      gritAmt *= 0.7;
    } else if (fmt === 'B') {
      subRatio = 0.506;
      subAmt = 0.46;
      harmRatio = 1.992;
      harmAmt = 0.24;
      harm2Ratio = 2.988;
      harm2Amt = 0.11;
      const boxChop = rpm < 2100 ? 0.09 * (1 - rpm / 2100) : 0;
      lfoHz = Math.max(6.5, (rpm / 60) * 0.5);
      lfoAmt = boxChop;
      lfoFilterAmt = 85 * (rpm < 1800 ? 1 : 0);
    } else if (fmt === 'I' && (cyl === 3 || cyl === 5)) {
      subRatio = 0.504;
      subAmt = 0.45;
      harmRatio = 1.5;
      harmAmt = 0.28;
      harm2Ratio = 2.5;
      harm2Amt = 0.13;
      gritAmt *= 1.25;
    } else if (fmt === 'VR' || fmt === 'W') {
      subRatio = 0.495;
      subAmt = 0.38;
      harmRatio = 2.012;
      harmAmt = 0.28;
      harm2Ratio = 3.015;
      harm2Amt = 0.14;
    }

    if (is2T) {
      this.nodes.oscMainG.gain.value = 0.48;
      harmRatio = 2.5;
      harmAmt = 0.32;
      harm2Ratio = 3.5;
      harm2Amt = 0.15;
    }
    if (isCarb) {
      subAmt = Math.min(0.58, subAmt + 0.045);
      if (!isWankel && rpm < 1650) {
        lfoHz = Math.max(7.5, lfoHz);
        lfoAmt = Math.max(lfoAmt, 0.075 * (1.0 - Math.max(0, rpm - 850) / 800));
        lfoFilterAmt = Math.max(lfoFilterAmt, 95);
      }
      gritAmt *= 1.25;
    }

    this.ramp(this.nodes.oscMain.frequency, f0, 0.018);
    this.ramp(this.nodes.oscSub.frequency, Math.max(12, f0 * subRatio), 0.018);
    this.ramp(this.nodes.oscHarm.frequency, Math.min(5200, f0 * harmRatio), 0.018);
    this.ramp(this.nodes.oscHarm2.frequency, Math.min(6200, f0 * harm2Ratio), 0.02);
    this.ramp(this.nodes.oscSubG.gain, subAmt, 0.03);
    this.ramp(this.nodes.oscHarmG.gain, harmAmt * (0.45 + 0.55 * thr), 0.03);
    this.ramp(this.nodes.oscHarm2G.gain, harm2Amt * (0.25 + 0.75 * uNorm) * (0.4 + 0.6 * thr), 0.03);
    this.ramp(this.nodes.lfoOsc.frequency, lfoHz, 0.03);
    this.ramp(this.nodes.lfoDepth.gain, lfoAmt, 0.04);
    this.ramp(this.nodes.lfoFilterDepth.gain, lfoFilterAmt, 0.04);
    this.ramp(this.nodes.gritOsc.frequency, 29 + (rpm % 31) * 0.7, 0.05);
    this.ramp(this.nodes.gritDepth.gain, Math.min(18, gritAmt), 0.04);

    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const valveOpen = mufSpec.valved ? Math.min(1, Math.max(0, (thr - 0.2) / 0.5)) : 0;
    const effMufBright = mufSpec.valved ? lerp(0.68, 1.28, valveOpen) : mufSpec.brightMult;
    const effMufGain = mufSpec.valved ? lerp(0.62, 1.28, valveOpen) : mufSpec.gainMult;
    const effLowMult = mufSpec.valved ? lerp(0.64, 1.44, valveOpen) : mufSpec.lowHzMult;
    const effLowQ = mufSpec.valved ? lerp(0.95, 1.9, valveOpen) : mufSpec.lowQ;
    const effMidGain = mufSpec.valved ? lerp(-3.0, 7.0, valveOpen) : mufSpec.midGain;
    const effShelfGain = mufSpec.valved ? lerp(-6.0, 4.5, valveOpen) : mufSpec.shelfGain;
    const effPipeFb = mufSpec.valved ? lerp(0.12, 0.46, valveOpen) : mufSpec.pipeFb;
    const effPipeWet = mufSpec.valved ? lerp(0.1, 0.42, valveOpen) : mufSpec.pipeWet;
    const effDampHz = mufSpec.valved ? lerp(1100, 3400, valveOpen) : mufSpec.dampHz;

    const kitBright =
      (
        {
          'OEM Catalisador': 0.88,
          'Sport Cat-Back': 1.0,
          'Titânio Valvetronic': 1.12,
          'Inconel 4-1': 1.18,
          'Straight Pipe': 1.24,
        } as Record<string, number>
      )[exh] || 1.0;
    const exhBright = Math.max(0.45, Math.min(1.65, kitBright * effMufBright));
    const decelDrive = Math.max(thr, decelDepth * 0.72);
    const lpHz = Math.max(
      340,
      Math.min(7200, (420 + uNorm * 2800 + decelDrive * 1150) * effLowMult * kitBright)
    );
    this.ramp(this.nodes.exhLow.frequency, lpHz, 0.03);
    this.ramp(this.nodes.exhLow.Q, Math.max(0.75, Math.min(2.8, effLowQ + decelDepth * 0.2)), 0.04);

    // Diameter shifts the bass body slightly lower as pipe size grows
    const diamShift = Math.max(0.78, Math.min(1.22, 1 - (exhD - 63) * 0.0045));
    this.ramp(this.nodes.exhPeak.frequency, Math.max(62, mufSpec.peakFreq * diamShift), 0.04);
    this.ramp(this.nodes.exhPeak.Q, mufSpec.peakQ, 0.04);
    this.ramp(
      this.nodes.exhPeak.gain,
      Math.max(0.5, Math.min(11.0, mufSpec.peakGain + decelDepth * 1.1)),
      0.04
    );

    this.ramp(this.nodes.exhMid.frequency, mufSpec.midFreq, 0.04);
    this.ramp(this.nodes.exhMid.Q, mufSpec.midQ, 0.04);
    this.ramp(
      this.nodes.exhMid.gain,
      Math.max(-7.5, Math.min(9.5, effMidGain + (effMidGain > 0 ? decelDepth * 0.9 : 0))),
      0.04
    );
    this.ramp(this.nodes.exhShelf.gain, Math.max(-9.0, Math.min(7.5, effShelfGain)), 0.04);

    const hasSc = adm === 'Supercompressor' || adm === 'Twincharge';
    const isHemi = hasSc && fmt === 'V' && cyl === 8 && !is2T && p.v8_sound === 'Americano';
    // The chamber echo rings on the firing note near 5000 rpm and would bury the Hemi's supercharger.
    // On a rotary it cancels the note at some revs, and the pitch seems to jump an octave
    const echo = isHemi ? 0.35 : isWankel && (cyl === 2 || cyl === 4) ? 0.12 : 1.0;

    // Exhaust pipe & muffler chamber comb resonator tuning
    const baseDelaySec = 0.0056 + cyl * 0.00045 + (exhD - 63) * 0.00004;
    const pipeDelaySec = Math.max(0.0038, Math.min(0.024, baseDelaySec * mufSpec.delayMult));
    const pipeFb = Math.max(0.04, Math.min(0.62, effPipeFb * echo));
    const pipeWet = Math.max(0.04, Math.min(0.58, effPipeWet * echo + decelDepth * (mufSpec.hasMuf ? 0.05 : 0.09)));
    this.ramp(this.nodes.exhPipeDelay.delayTime, pipeDelaySec, 0.05);
    this.ramp(this.nodes.exhPipeFb.gain, pipeFb, 0.05);
    this.ramp(this.nodes.exhPipeDamp.frequency, effDampHz, 0.05);
    this.ramp(this.nodes.exhPipeWet.gain, pipeWet, 0.05);

    const vtecRpm = vtecSwitchRpm(p as IceConfig);
    this.vtecOn = isVtecEngaged(rpm, vtecRpm, thr, this.vtecOn);
    if (this.vtecOn) wild = 1;
    const useVvt = hasVvtPhasing(p as IceConfig);
    const vvtShift = useVvt ? 1 + 0.08 * Math.max(0, Math.min(1, (uNorm - 0.28) / 0.56)) : 1;
    const plain = isHemi ? V8_HEMI : pulseRecipe(fmt, cyl, is2T, p.v8_sound);
    const pulses = vtecRpm === null ? plain : vtecRecipe(plain);
    this.usePulses(pulses);
    const boreMm = Math.max(40, Number(p.bore) || 86);
    const strokeMm = Math.max(40, Number(p.stroke) || 86);
    const dispLiters = (Math.PI / 4) * (boreMm / 100) * (boreMm / 100) * (strokeMm / 100) * cyl;
    const dispWarmth = Math.max(0.84, Math.min(1.12, 1.06 - Math.log1p(dispLiters) * 0.08));
    const dieselTone = isDiesel ? 0.68 : 1.0;
    this.nodes.pulseVoice.update(
      rpm,
      idleRpm,
      thr,
      uNorm,
      (1 + (exhBright - 0.55) * 0.48) * dispWarmth * dieselTone * vvtShift,
      wild
    );
    // Keep harsh treble static suppressed, while retaining physical sub-bass chest rumble and throttle intake suction
    const noiseAmt = 0.14;
    const subBodyScale = 0.68;
    const intakeScale = isCarb || String(p.intake_type || '').includes('ITB') || String(p.intake_type || '').includes('Velocity') ? 0.95 : 0.72;
    const busLevel =
      (sim.on
        ? 1.38 + 0.92 * Math.pow(thr, 0.72) + 0.32 * decelDepth
        : 0.85) * effMufGain;
    // Changing gear with no relief valve: the foot comes off, the engine hushes and the stutter is heard
    const surging = p.boost_control === 'no_bov' && Date.now() < this.valveBusyUntilMs;
    // Held back on the low-rpm cams, louder on the high ones (smoothed crossover ramp)
    const camLevel = vtecRpm === null ? 1.0 : this.vtecOn ? 1.32 : 0.78;
    const shiftHush = surging && !this.valveFromLiftOff ? 0.4 : 1.0;
    this.ramp(this.nodes.iceBusGain.gain, busLevel * shiftHush * camLevel * (isHemi ? 0.8 - 0.42 * thr : 1.0), vtecRpm !== null ? 0.055 : 0.03);

    // Brown-noise exhaust body rumble + deceleration engine-braking overrun burble
    const decelBurble = isDecel
      ? 0.12 * decelDepth * (exh === 'OEM Catalisador' ? 0.72 : 1.30) * mufSpec.burbleMult
      : 0.0;
    const mufBassBonus =
      exMuffler === 'Sem Silenciador'
        ? 0.08
        : exMuffler === 'Twin-Chamber Muscle'
          ? 0.06
          : exMuffler === 'Ressonador / Glasspack'
            ? 0.04
            : 0.02;
    const exhBass =
      (0.045 + 0.15 * thr + decelBurble + (exh === 'Straight Pipe' ? 0.08 : mufBassBonus)) *
      (0.35 + 0.65 * uNorm);
    this.ramp(this.nodes.jetSubFilter.frequency, 82 + uNorm * 72, 0.04);
    this.ramp(this.nodes.jetSubGain.gain, Math.min(0.28, exhBass) * subBodyScale, 0.04);

    const hasTurbo = ['Turbo', 'Biturbo', 'Quad Turbo', 'Twincharge'].includes(adm);
    const boostCtrl = (p.boost_control || 'blow_off') as BoostControlType;
    const isETurbo = boostCtrl === 'e_turbo';
    const isBypassSc = boostCtrl === 'bypass_sc';
    const isWastegate = boostCtrl === 'wastegate';
    const effRpmThreshold = isETurbo ? maxR * 0.24 : maxR * 0.45;
    const spool = hasTurbo
      ? Math.min(
          1.0,
          (rpm / Math.max(1200, Math.min(14000, effRpmThreshold))) *
            (isETurbo ? 0.52 + 0.48 * thr : 0.35 + 0.65 * thr) *
            Math.min(2.2, 0.55 + turboB * 0.35)
        )
      : 0.0;

    const turboAirWhoosh = hasTurbo ? 1.0 + spool * 0.35 : 1.0;
    const intakeGulp =
      (0.012 + 0.12 * Math.pow(thr, 1.1)) *
      (0.25 + 0.75 * uNorm) *
      (isCarb ? 1.35 : 1.0) *
      turboAirWhoosh;
    this.ramp(
      this.nodes.intakeFilter.frequency,
      300 + uNorm * 880 + thr * 320 + (hasTurbo ? spool * 480 : 0),
      0.03
    );
    this.ramp(this.nodes.intakeGain.gain, Math.min(0.22, intakeGulp) * intakeScale, 0.03);

    const dieselKnock = isDiesel
      ? 0.14 + 0.17 * thr + (1.0 - Math.min(1, uNorm * 2.2)) * 0.11
      : (0.01 + 0.025 * uNorm) * noiseAmt;
    this.ramp(this.nodes.knockFilter.frequency, isDiesel ? 950 + uNorm * 700 : 2200 + uNorm * 1400, 0.03);
    this.ramp(this.nodes.knockGain.gain, dieselKnock, 0.03);

    if (hasTurbo) {
      const ePitchOffset = isETurbo ? 620 : 0;
      const tHz =
        1220 +
        ePitchOffset +
        spool * (isETurbo ? 4100 : 3500) +
        (adm === 'Quad Turbo' ? 380 : adm === 'Biturbo' ? 200 : 0);
      // With no relief valve the compressor stalls when the throttle shuts, and its whistle goes
      const stalled = surging || (boostCtrl === 'no_bov' && thr < 0.14) ? 0.12 : 1.0;
      const multiTurboGainMult = adm === 'Quad Turbo' ? 1.12 : adm === 'Biturbo' ? 1.06 : 1.0;
      this.nodes.turboOsc.type = isETurbo ? 'triangle' : 'sine';
      this.ramp(this.nodes.turboOsc.frequency, Math.min(6200, tHz), 0.03);
      this.ramp(
        this.nodes.turboGain.gain,
        Math.min(
          0.30,
          spool * ((isETurbo ? 0.165 : 0.142) + Math.min(1.8, turboB * 0.08)) * multiTurboGainMult * stalled
        ),
        0.03
      );
    } else {
      this.ramp(this.nodes.turboGain.gain, 0.0001, 0.03);
    }

    if (isHemi) {
      // Twin-screw whine of the Hellcat / Demon: 11.65 beats a turn in the recordings, louder than the exhaust
      this.nodes.scOsc.setPeriodicWave(this.nodes.blowerWave);
      this.ramp(this.nodes.scOsc.frequency, (rpm / 60) * 11.65, 0.02);
      const whine = (0.05 + 0.95 * Math.pow(thr, 0.8)) * Math.min(1, rpm / 2200);
      this.ramp(this.nodes.scGain.gain, 0.8 * whine, 0.04);
    } else if (hasSc) {
      const scHz = this.compressPitch(
        520 + (rpm / 7500) * 1850 * (1.0 + Math.min(2.5, scB * 0.14)),
        2600,
        5200
      );
      this.nodes.scOsc.type = 'sine';
      this.ramp(this.nodes.scOsc.frequency, scHz, 0.02);
      // Supercharger Bypass Valve softens blower pressure whine under light cruise/vacuum
      const bypassCruiseScale = isBypassSc && thr < 0.22 ? 0.42 : 1.0;
      this.ramp(
        this.nodes.scGain.gain,
        Math.min(0.11, (0.022 + 0.048 * thr) * (0.65 + Math.min(2.0, scB * 0.2)) * bypassCruiseScale),
        0.03
      );
    } else {
      this.ramp(this.nodes.scGain.gain, 0.0001, 0.03);
    }

    // Continuous External Wastegate Screamer Pipe rasp at peak boost under heavy load
    if ((hasTurbo || hasSc) && isWastegate && thr > 0.58 && (hasTurbo ? spool > 0.62 : uNorm > 0.55)) {
      const wgIntensity = hasTurbo
        ? Math.min(1, (spool - 0.62) / 0.38) * Math.min(1, (thr - 0.58) / 0.42)
        : (uNorm - 0.55) * thr;
      const wgFreq = 1250 + uNorm * 950 + Math.sin(Date.now() * 0.22) * 190;
      this.ramp(this.nodes.wgFilter.frequency, wgFreq, 0.02);
      this.ramp(this.nodes.wgGain.gain, Math.min(0.26, 0.08 + wgIntensity * 0.18), 0.03);
    } else {
      this.ramp(this.nodes.wgGain.gain, 0.0001, 0.03);
    }

    const nowMs = Date.now();
    const aboveHalfRpm = rpm > maxR * 0.50;
    // Getting back on throttle stops trailing lift-off flutter cleanly (never cutting upshift stutters!)
    if (this.valveFromLiftOff && thr > 0.42 && nowMs < this.valveBusyUntilMs) {
      this.stopActiveBoostValve(nowMs);
    }
    const canValveRelease =
      aboveHalfRpm && ((hasTurbo && (spool > 0.16 || this.prevSpool > 0.16)) || hasSc);
    if ((hasTurbo || hasSc) && canValveRelease && thr > 0.28) {
      this.boostReleaseArmed = true;
    }
    if (
      (hasTurbo || hasSc) &&
      this.boostReleaseArmed &&
      thr < 0.14 &&
      nowMs >= this.valveBusyUntilMs + 100 &&
      nowMs - this.lastCrackleAt > 260
    ) {
      this.boostReleaseArmed = false;
      if (aboveHalfRpm) {
        this.lastCrackleAt = nowMs;
        this.triggerBoostValveSound(boostCtrl, turboB, scB, 1.15, 'lift');
      }
    }

    // Overrun exhaust burbles/crackles as RPM drops cleanly under deceleration
    const aggressiveExh =
      exh === 'Straight Pipe' ||
      exh === 'Inconel 4-1' ||
      exh === 'Titânio Valvetronic' ||
      exh === 'Sport Cat-Back' ||
      exMuffler === 'Sem Silenciador' ||
      exMuffler === 'Straight-Through' ||
      isCarb;
    const baseOverrunIntervalMs =
      exh === 'Straight Pipe' ? 210 : exh === 'Inconel 4-1' ? 270 : aggressiveExh ? 360 : 520;
    const overrunIntervalMs = Math.max(140, Math.min(720, baseOverrunIntervalMs + mufSpec.intervalDeltaMs));
    if (
      !isDiesel &&
      isDecel &&
      decelDepth > 0.24 &&
      rpm > maxR * 0.24 &&
      nowMs - this.lastOverrunPopAt > overrunIntervalMs
    ) {
      this.lastOverrunPopAt = nowMs;
      const basePopCount = exh === 'Straight Pipe' ? 3 : aggressiveExh ? 2 : 1;
      const basePopScale = exh === 'Straight Pipe' ? 1.05 : aggressiveExh ? 0.78 : 0.45;
      const popCount = Math.max(0, Math.min(4, basePopCount + mufSpec.popCountDelta));
      const popScale = Math.max(0.18, Math.min(1.5, basePopScale * mufSpec.popScaleMult));
      if (popCount > 0) {
        this.triggerCracklePops(popCount, popScale * (0.55 + 0.45 * decelDepth));
      }
    }
    this.prevSpool = spool;
    this.prevRpm = rpm;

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
      this.ramp(this.nodes.evOsc3.frequency, Math.min(4800, 2200 + uNorm * 1600), 0.03);
      this.ramp(this.nodes.evOsc3G.gain, 0.04, 0.03);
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
    this.ramp(this.nodes.fanBuzzGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.scGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.wgGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.knockGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.jetSubGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.jetRoarGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.turbLfoRoarDepth.gain, 0.0, 0.025);
    this.ramp(this.nodes.turbLfoFreqDepth.gain, 0.0, 0.025);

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

    const invCarrierHz = inv === 'IGBT Silício' ? 1650 + u * 1200 : 2850 + u * 1650;
    if (inv === 'IGBT Silício') gain2 += 0.08;
    const regGain = sim.isRegening ? 1.25 : 0.3 + 0.7 * thr;
    const mGain = Math.min(0.42, this.volume * 0.34);

    this.ramp(this.nodes.masterGain.gain, mGain, 0.03);
    this.ramp(this.nodes.evOsc1.frequency, sim.isRegening ? fEv * 1.12 : fEv, 0.02);
    this.ramp(this.nodes.evOsc2.frequency, Math.min(5800, fEv * ratio2), 0.02);
    this.ramp(this.nodes.evOsc2G.gain, gain2, 0.03);
    this.ramp(this.nodes.evOsc3.frequency, Math.min(5400, invCarrierHz), 0.03);
    this.ramp(this.nodes.evOsc3G.gain, sim.isRegening ? 0.095 : 0.035 + 0.03 * thr, 0.03);
    this.ramp(this.nodes.evFilter.frequency, Math.min(6000, filtHz), 0.03);
    this.ramp(this.nodes.evFilter.Q, mType === 'SynRM' ? 3.2 : 1.4, 0.03);
    this.ramp(
      this.nodes.evGain.gain,
      rpm < 25
        ? 0.025
        : Math.min(0.48, (0.08 + 0.34 * Math.min(1, u * 1.3)) * regGain),
      0.03
    );

    this.ramp(this.nodes.intakeFilter.frequency, 450 + u * 1500, 0.04);
    this.ramp(this.nodes.intakeGain.gain, u > 0.1 ? Math.min(0.08, u * 0.075) : 0.0001, 0.04);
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
    this.ramp(this.nodes.fanBuzzGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.knockGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.intakeGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.turbLfoRoarDepth.gain, 0.0, 0.03);
    this.ramp(this.nodes.turbLfoFreqDepth.gain, 0.0, 0.03);

    const mGain = Math.min(0.58, this.volume * 0.48);
    this.ramp(this.nodes.masterGain.gain, mGain, 0.03);

    const u = Math.min(1, rpm / maxR);
    if (isTurbine) {
      this.ramp(this.nodes.jetSubFilter.frequency, 150 + u * 160, 0.04);
      this.ramp(this.nodes.jetSubGain.gain, (0.06 + 0.16 * thr) * (0.4 + 0.6 * u) * condMute, 0.04);
      this.ramp(this.nodes.jetRoarFilter.frequency, 720 + u * 1450, 0.04);
      this.ramp(this.nodes.jetRoarGain.gain, (0.08 + 0.28 * (0.3 + 0.7 * thr)) * (0.4 + 0.6 * u), 0.04);
      this.ramp(this.nodes.bovFilter.frequency, 1800 + u * 2400, 0.04);
      this.ramp(this.nodes.bovFilter.Q, 1.1, 0.04);
      this.ramp(this.nodes.bovGain.gain, (0.03 + 0.12 * thr) * (0.4 + 0.6 * u), 0.04);

      const tHz = 460 + u * 2550;
      this.nodes.turboOsc.type = 'sine';
      this.ramp(this.nodes.turboOsc.frequency, tHz, 0.03);
      this.ramp(this.nodes.turboGain.gain, (0.025 + 0.10 * u) * (0.4 + 0.6 * thr), 0.04);
      this.nodes.scOsc.type = 'sine';
      this.ramp(this.nodes.scOsc.frequency, tHz * 1.498, 0.03);
      this.ramp(this.nodes.scGain.gain, (0.012 + 0.055 * u) * (0.4 + 0.6 * thr), 0.04);
      return;
    }

    this.ramp(this.nodes.turboGain.gain, 0.0001, 0.04);
    this.ramp(this.nodes.scGain.gain, 0.0001, 0.04);
    this.ramp(this.nodes.jetRoarGain.gain, 0.0001, 0.04);

    // Tune smokebox/chimney delay resonance for steam exhaust bursts
    this.ramp(this.nodes.exhPipeDelay.delayTime, 0.0092, 0.05);
    this.ramp(this.nodes.exhPipeFb.gain, 0.32, 0.05);
    this.ramp(this.nodes.exhPipeDamp.frequency, 1300, 0.05);

    const pressScale = Math.min(1.45, 0.55 + pressureBar / 22);
    this.ramp(this.nodes.jetSubFilter.frequency, 110 + u * 70, 0.05);
    this.ramp(this.nodes.jetSubGain.gain, (0.025 + 0.055 * thr) * pressScale, 0.05);

    const baseHiss = (0.018 + 0.05 * thr) * pressScale;
    this.ramp(this.nodes.bovFilter.frequency, 950 + u * 1100, 0.04);
    this.ramp(this.nodes.bovFilter.Q, 1.4, 0.04);
    this.ramp(this.nodes.bovGain.gain, baseHiss * condMute, 0.04);

    const chuffsPerRev = cyl * actingMult;
    const chuffHz = Math.max(0.6, (rpm / 60) * chuffsPerRev);
    const intervalMs = Math.max(36, 1000 / Math.min(30, chuffHz));
    const nowMs = performance.now();
    if (sim.on && rpm >= 2 && nowMs - this.lastSteamChuffAt >= intervalMs) {
      this.lastSteamChuffAt = nowMs;
      this.steamChuffIdx = (this.steamChuffIdx + 1) % Math.max(1, chuffsPerRev);
      const t = this.ctx.currentTime;
      const accent = this.steamChuffIdx === 0 ? 1.24 : this.steamChuffIdx % 2 === 0 ? 1.05 : 0.88;
      const chuffDur = Math.max(0.038, Math.min(0.22, (intervalMs / 1000) * (0.38 + cutoff * 0.45)));
      const peak = Math.min(0.44, (0.14 + 0.28 * thr) * condMute * accent * pressScale);

      // Layer 1: Chesty cylinder thump (brown noise)
      const thumpSrc = this.ctx.createBufferSource();
      thumpSrc.buffer = this.nodes.brownNoiseBuf;
      const thumpFilt = this.ctx.createBiquadFilter();
      thumpFilt.type = 'lowpass';
      thumpFilt.frequency.setValueAtTime(215 + u * 160, t);
      const thumpG = this.ctx.createGain();
      thumpG.gain.setValueAtTime(0.0001, t);
      thumpG.gain.linearRampToValueAtTime(peak * 0.96, t + 0.008);
      thumpG.gain.exponentialRampToValueAtTime(0.0001, t + chuffDur * 0.85);
      thumpSrc.connect(thumpFilt);
      thumpFilt.connect(thumpG);
      thumpG.connect(this.nodes.masterGain);
      thumpSrc.start(t);
      thumpSrc.stop(t + chuffDur + 0.02);

      // Layer 2: Pressurized steam exhaust bark (pink noise swept downward)
      const barkSrc = this.ctx.createBufferSource();
      barkSrc.buffer = this.nodes.pinkNoiseBuf;
      const barkFilt = this.ctx.createBiquadFilter();
      barkFilt.type = 'bandpass';
      barkFilt.frequency.setValueAtTime(790 + u * 520 + (this.steamChuffIdx % 2) * 80, t);
      barkFilt.frequency.exponentialRampToValueAtTime(220 + u * 160, t + chuffDur);
      barkFilt.Q.value = 1.35;
      const barkG = this.ctx.createGain();
      barkG.gain.setValueAtTime(0.0001, t);
      barkG.gain.linearRampToValueAtTime(peak * 0.72, t + 0.012);
      barkG.gain.exponentialRampToValueAtTime(0.0001, t + chuffDur);
      barkSrc.connect(barkFilt);
      barkFilt.connect(barkG);
      barkG.connect(this.nodes.masterGain);
      barkSrc.start(t);
      barkSrc.stop(t + chuffDur + 0.02);

      if (rpm < 150) {
        const clinkOsc = this.ctx.createOscillator();
        const clinkG = this.ctx.createGain();
        clinkOsc.type = 'triangle';
        clinkOsc.frequency.setValueAtTime(620 + (this.steamChuffIdx % 2) * 90, t);
        clinkOsc.frequency.exponentialRampToValueAtTime(240, t + 0.028);
        clinkG.gain.setValueAtTime(0.0001, t);
        clinkG.gain.linearRampToValueAtTime(Math.min(0.09, peak * 0.24), t + 0.003);
        clinkG.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
        clinkOsc.connect(clinkG);
        clinkG.connect(this.nodes.masterGain);
        clinkOsc.start(t);
        clinkOsc.stop(t + 0.038);
      }
    }
  }

  public playSteamWhistle(): void {
    if (this.muted || this.volume <= 0.01) return;
    if (!this.unlock() || !this.ctx || !this.nodes) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = Math.min(0.32, this.volume * 0.28);

    // Rich 4-chime brass locomotive whistle chord + steam breath
    const freqs = [392, 493.88, 587.33, 783.99];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i] * 0.965, now);
      osc.frequency.exponentialRampToValueAtTime(freqs[i], now + 0.075);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.985, now + 0.72);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol * (i === 0 ? 0.50 : 0.28), now + 0.05);
      g.gain.setValueAtTime(vol * (i === 0 ? 0.48 : 0.26), now + 0.52);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.78);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.8);
    }

    const hiss = ctx.createBufferSource();
    hiss.buffer = this.nodes.whiteNoiseBuf;
    const hf = ctx.createBiquadFilter();
    hf.type = 'bandpass';
    hf.frequency.setValueAtTime(2200, now);
    hf.Q.value = 1.6;
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0.0001, now);
    hg.gain.linearRampToValueAtTime(vol * 0.22, now + 0.04);
    hg.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
    hiss.connect(hf);
    hf.connect(hg);
    hg.connect(ctx.destination);
    hiss.start(now);
    hiss.stop(now + 0.78);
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
      this.prevJetAb = false;
      return;
    }
    if (this.ctx.state === 'suspended') return;
    const p = params || {};
    const rpm = Math.max(0, Number(sim.currentRpm) || 0);
    const maxR = Math.max(3000, Number(sim.maxRpm) || 14000);
    const thr = Math.max(0, Math.min(1, (Number(sim.throttlePct) || 0) / 100.0));
    const u = Math.min(1, rpm / maxR);
    const bpr = Math.max(0, Number(p.bpr) || 0);
    const cycle = p.cycle_mode || 'Turbofan';
    const isAnyProp = cycle === 'Turboprop' || cycle === 'Propfan';
    const isRamOrScram = cycle === 'Ramjet' || cycle === 'Scramjet';
    const compStages = Number(p.compressor_stages ?? 6);
    const abActive =
      sim.afterburnerActive &&
      thr > 0.65 &&
      canJetEngineUseAfterburner({
        engine_type: p.engine_type || 'turbofan_low',
        cycle_mode: cycle,
      });

    if (sim.on && !this.prevJetOn && rpm < 600) {
      this.playJetIgnitionCue();
    }
    this.prevJetOn = Boolean(sim.on);

    if (abActive && !this.prevJetAb) {
      try {
        const t0 = this.ctx.currentTime;
        const thump = this.ctx.createOscillator();
        const tg = this.ctx.createGain();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(92, t0);
        thump.frequency.exponentialRampToValueAtTime(34, t0 + 0.26);
        tg.gain.setValueAtTime(0.0001, t0);
        tg.gain.linearRampToValueAtTime(Math.min(0.46, this.volume * 0.44), t0 + 0.025);
        tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.30);
        thump.connect(tg);
        tg.connect(this.nodes.masterGain);
        thump.start(t0);
        thump.stop(t0 + 0.32);
      } catch {
        // Ignore AudioParam edge case
      }
    }
    this.prevJetAb = abActive;

    this.ramp(this.nodes.evGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.knockGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.gritDepth.gain, 0.0, 0.03);

    const mGain = Math.min(0.60, this.volume * 0.48);
    this.ramp(this.nodes.masterGain.gain, mGain, 0.03);

    // 1. Sub-bass exhaust jet rumble (brown noise)
    const subFreq = abActive ? 220 + u * 115 : 115 + u * 85;
    const subGain =
      (0.06 + 0.30 * Math.pow(u, 1.15)) *
      (abActive ? 1.55 : isRamOrScram ? 1.28 : 1.0 - Math.min(0.35, bpr * 0.028));
    this.ramp(this.nodes.jetSubFilter.frequency, subFreq, 0.04);
    this.ramp(this.nodes.jetSubGain.gain, Math.min(0.56, subGain), 0.04);

    // 2. Churning shear-layer exhaust roar + afterburner crackle (pink noise + turbulence LFO)
    const roarFreq = abActive
      ? 620 + u * 780
      : isRamOrScram
        ? 480 + u * 920
        : 310 + u * (840 - Math.min(380, bpr * 32));
    const roarGain =
      (0.05 + 0.32 * Math.pow(u, 1.25)) *
      (abActive ? 1.62 : 0.72 + 0.48 * thr) *
      (isAnyProp ? 0.52 : 1.0);
    this.nodes.jetRoarShaper.curve = this.makeWaveShaperCurve(abActive ? 2.45 : isRamOrScram ? 1.65 : 1.08, 0.14);
    this.ramp(this.nodes.jetRoarFilter.frequency, roarFreq, 0.04);
    this.ramp(this.nodes.jetRoarFilter.Q, abActive ? 0.55 : 0.85, 0.04);
    this.ramp(this.nodes.jetRoarGain.gain, Math.min(0.56, roarGain), 0.04);

    // Organic exhaust billowing turbulence
    this.ramp(this.nodes.turbLfo.frequency, abActive ? 11.5 : 6.4 + u * 3.2, 0.05);
    this.ramp(this.nodes.turbLfoRoarDepth.gain, Math.min(0.14, roarGain * (abActive ? 0.28 : 0.16)), 0.05);
    this.ramp(this.nodes.turbLfoFreqDepth.gain, abActive ? 165 : 75, 0.05);

    // 3. Intake rush / air whistle (white noise)
    this.ramp(this.nodes.bovFilter.frequency, 1500 + u * 2600, 0.04);
    this.ramp(this.nodes.bovFilter.Q, 0.9, 0.04);
    this.ramp(this.nodes.bovGain.gain, (0.015 + 0.11 * u) * (0.4 + 0.6 * thr), 0.04);

    // 4. Fan Tip-Shock Buzzsaw + N1/N2 Spool Whine vs Turboprop/Propfan Blade Slap
    if (isAnyProp) {
      this.ramp(this.nodes.fanBuzzGain.gain, 0.0001, 0.03);
      const bladePassHz = Math.max(36, (38 + u * 115) * (cycle === 'Propfan' ? 1.45 : 1.0));
      this.usePulses(null);
      this.ramp(this.nodes.iceBusGain.gain, 0.34 + 0.40 * thr, 0.03);
      this.nodes.oscMain.setPeriodicWave(this.nodes.propSlapWave);
      this.nodes.oscHarm.setPeriodicWave(this.nodes.propSlapWave);
      this.nodes.oscSub.type = 'triangle';
      this.ramp(this.nodes.oscMain.frequency, bladePassHz, 0.025);
      this.ramp(this.nodes.oscSub.frequency, bladePassHz * 0.5, 0.025);
      this.ramp(this.nodes.oscHarm.frequency, bladePassHz * (cycle === 'Propfan' ? 2.02 : 2.0), 0.025);
      this.ramp(this.nodes.oscSubG.gain, 0.44, 0.03);
      this.ramp(this.nodes.oscHarmG.gain, 0.26, 0.03);
      this.ramp(this.nodes.oscHarm2G.gain, 0.04, 0.03);
      this.ramp(this.nodes.exhLow.frequency, 320 + u * 360, 0.03);
      this.ramp(this.nodes.exhMid.gain, 0.0, 0.03);
      this.ramp(this.nodes.exhPeak.gain, 2.5, 0.03);
      this.ramp(this.nodes.exhPipeFb.gain, 0.18, 0.04);
      this.ramp(this.nodes.lfoOsc.frequency, Math.min(28, bladePassHz * 0.25), 0.03);
      this.ramp(this.nodes.lfoDepth.gain, 0.14, 0.03);
      this.ramp(this.nodes.lfoFilterDepth.gain, 0.0, 0.03);

      this.nodes.turboOsc.type = 'sine';
      this.ramp(this.nodes.turboOsc.frequency, 680 + u * 1950, 0.03);
      this.ramp(this.nodes.turboGain.gain, 0.02 + 0.065 * u, 0.04);
      this.ramp(this.nodes.scGain.gain, 0.0001, 0.04);
    } else if (isRamOrScram && compStages === 0) {
      this.ramp(this.nodes.iceBusGain.gain, 0.0001, 0.03);
      this.ramp(this.nodes.fanBuzzGain.gain, 0.0001, 0.03);
      this.ramp(this.nodes.turboGain.gain, 0.0001, 0.04);
      this.ramp(this.nodes.scGain.gain, 0.0001, 0.04);
      this.ramp(this.nodes.intakeFilter.frequency, 900 + u * 2200, 0.04);
      this.ramp(this.nodes.intakeGain.gain, 0.08 + 0.18 * u, 0.04);
    } else {
      this.ramp(this.nodes.iceBusGain.gain, 0.0001, 0.03);
      this.ramp(this.nodes.intakeGain.gain, 0.0001, 0.04);

      // Fan tip-shock "buzzsaw" resonance on turbofans above ~50% N1
      const buzzAmt = cycle === 'Turbofan' && u > 0.45 ? (u - 0.45) * 0.22 * (0.4 + 0.6 * thr) : 0.0001;
      this.ramp(this.nodes.fanBuzzOsc.frequency, 115 + u * 175, 0.03);
      this.ramp(this.nodes.fanBuzzFilter.frequency, 480 + u * 640, 0.04);
      this.ramp(this.nodes.fanBuzzGain.gain, Math.min(0.16, buzzAmt), 0.04);

      const n1Hz = this.compressPitch(280 + u * 2150 - Math.min(180, bpr * 18), 1800, 3800);
      const n2Hz = this.compressPitch(720 + u * 3650, 2400, 5200);
      this.nodes.turboOsc.type = bpr >= 3 ? 'triangle' : 'sine';
      this.ramp(this.nodes.turboOsc.frequency, Math.max(140, n1Hz), 0.03);
      this.ramp(this.nodes.turboGain.gain, (0.022 + 0.105 * u) * (1 / (1 + bpr * 0.07)), 0.04);
      this.nodes.scOsc.type = 'sine';
      this.ramp(this.nodes.scOsc.frequency, Math.max(240, n2Hz), 0.03);
      this.ramp(this.nodes.scGain.gain, (0.014 + 0.075 * u) * (1 / (1 + bpr * 0.11)), 0.04);
    }
  }

  public playJetIgnitionCue(): void {
    if (this.muted || this.volume <= 0.01) return;
    if (!this.unlock() || !this.ctx || !this.nodes) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = Math.min(0.34, this.volume * 0.30);

    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(2250, now + 0.85);
    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(vol * 0.42, now + 0.16);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.94);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.96);

    const src = ctx.createBufferSource();
    src.buffer = this.nodes.pinkNoiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(180, now + 0.22);
    filt.frequency.exponentialRampToValueAtTime(1650, now + 0.44);
    filt.frequency.exponentialRampToValueAtTime(360, now + 0.96);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now + 0.20);
    ng.gain.linearRampToValueAtTime(vol * 0.95, now + 0.34);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.98);
    src.connect(filt);
    filt.connect(ng);
    ng.connect(ctx.destination);
    src.start(now + 0.20);
    src.stop(now + 1.0);
  }

  public playLauncherCue(mode: 'ice' | 'hybrid' | 'electric' | 'track'): void {
    if (this.muted || this.volume <= 0.01) return;
    if (!this.unlock() || !this.ctx || !this.nodes) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = Math.min(0.30, this.volume * 0.26);

    const playTone = (
      type: OscillatorType,
      f0: number,
      f1: number,
      offset: number,
      dur: number,
      gain: number
    ) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, now + offset);
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, f1), now + offset + dur);
      g.gain.setValueAtTime(0.0001, now + offset);
      g.gain.linearRampToValueAtTime(gain, now + offset + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
    };

    if (mode === 'electric') {
      playTone('sine', 240, 1180, 0, 0.42, vol * 0.45);
      playTone('triangle', 480, 1760, 0.06, 0.38, vol * 0.24);
      const spark = ctx.createBufferSource();
      spark.buffer = this.nodes.pinkNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, now + 0.08);
      bp.frequency.exponentialRampToValueAtTime(900, now + 0.36);
      bp.Q.value = 3.2;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, now + 0.08);
      sg.gain.linearRampToValueAtTime(vol * 0.38, now + 0.11);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      spark.connect(bp);
      bp.connect(sg);
      sg.connect(ctx.destination);
      spark.start(now + 0.08);
      spark.stop(now + 0.38);
      return;
    }

    if (mode === 'hybrid') {
      playTone('sawtooth', 78, 175, 0, 0.38, vol * 0.28);
      playTone('sine', 220, 760, 0.05, 0.44, vol * 0.42);
      playTone('triangle', 330, 1040, 0.22, 0.30, vol * 0.25);
      return;
    }

    if (mode === 'track') {
      playTone('sine', 660, 660, 0.02, 0.09, vol * 0.36);
      playTone('sine', 660, 660, 0.16, 0.09, vol * 0.36);
      playTone('triangle', 990, 1120, 0.30, 0.22, vol * 0.45);
      return;
    }

    // 'ice': punchy thermal exhaust bark
    playTone('sawtooth', 85, 225, 0, 0.34, vol * 0.34);
    playTone('triangle', 120, 68, 0.14, 0.32, vol * 0.42);
  }

  public playGearShift(
    isUp: boolean,
    style: 'manual' | 'gated' | 'dogbox' | 'dct' | 'auto' | 'amt' | 'cvt' | 'ev2' | 'ev1' = 'manual'
  ): void {
    if (this.muted || this.volume <= 0.01) return;
    if (style === 'cvt' || style === 'ev1') return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const nowMs = Date.now();
    if (nowMs - this.lastGearShiftSoundAt < 100) return;
    this.lastGearShiftSoundAt = nowMs;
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
      src.buffer = n.pinkNoiseBuf;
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
      tone('sine', 120, 48, 0, 0.22, 0.75);
      tone('triangle', 420, 220, 0.06, 0.09, 0.35);
      burst(900, 2.2, 0.02, 0.08, 0.45);
    } else if (stage === 1) {
      tone('triangle', 340, 520, 0, 0.08, 0.42);
      tone('triangle', 510, 760, 0.09, 0.09, 0.38);
      burst(1600, 3.0, 0.03, 0.06, 0.35);
    } else if (stage === 2) {
      burst(1400, 1.8, 0, 0.16, 0.45);
      tone('sine', 640, 960, 0.04, 0.12, 0.36);
      tone('triangle', 260, 180, 0.10, 0.14, 0.32);
    } else {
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
