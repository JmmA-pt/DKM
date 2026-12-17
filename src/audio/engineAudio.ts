import { canJetEngineUseAfterburner } from '../physics/jetPhysics';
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
import { COMBUSTION_WORKLET_NAME, getCombustionWorkletUrl } from './combustionWorklet';
import {
  computeFiringSchedule,
  computeIceAcousticTuning,
  createEnvironmentImpulse,
} from './firingSchedule';

interface AudioNodesGraph {
  masterGain: GainNode;
  whiteNoiseBuf: AudioBuffer;
  pinkNoiseBuf: AudioBuffer;
  brownNoiseBuf: AudioBuffer;
  garageIrBuf: AudioBuffer;
  trackIrBuf: AudioBuffer;

  combustionWave: PeriodicWave;
  wankelWave: PeriodicWave;
  propSlapWave: PeriodicWave;
  fanBuzzWave: PeriodicWave;

  // Spatial Environment Bus
  convolver: ConvolverNode;
  envWetGain: GainNode;

  // AudioWorklet Combustion Pulse Generator + Dual Bank Summation
  workletNode: AudioWorkletNode | null;
  workletGain: GainNode;
  fallbackOscBus: GainNode;
  exhBankBDelay: DelayNode;

  // ICE Combustion + Exhaust Pipe Comb Resonator + Induction + Valvetrain + Gear Whine
  exhLow: BiquadFilterNode;
  exhPeak: BiquadFilterNode;
  exhMid: BiquadFilterNode;
  exhPipeDelay: DelayNode;
  exhPipeFb: GainNode;
  exhPipeDamp: BiquadFilterNode;
  exhPipeWet: GainNode;
  iceShaper: WaveShaperNode;
  iceBusGain: GainNode;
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
  gearWhineOsc: OscillatorNode;
  gearWhineGain: GainNode;
  intakeFilter: BiquadFilterNode;
  intakeGain: GainNode;
  knockFilter: BiquadFilterNode;
  knockGain: GainNode;

  // Shared Aero / Jet / BOV / Whine / Turbulence layers
  bovFilter: BiquadFilterNode;
  bovGain: GainNode;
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

  // EV / Hybrid Stator + Helical Gear Mesh + Inverter Carrier (shared N3 slot for 3-spool Jet)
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
  private prevThr = 0;
  private prevSpool = 0;
  private lastCrackleAt = 0;
  private lastSteamChuffAt = 0;
  private steamChuffIdx = 0;
  private prevIceOn = false;
  private prevJetOn = false;
  private prevJetAb = false;
  private workletLoading = false;
  private workletReady = false;
  private lastFiringKey = '';
  private lastEnvMode: 'none' | 'garage' | 'track' = 'none';
  private lastGearStyle: string = 'manual';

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
    const n = 32;
    const cReal = new Float32Array(n);
    const cImag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      const roll = Math.exp(-k * 0.16) / Math.pow(k, 1.12);
      cImag[k] = roll * (k % 2 === 0 ? 0.92 : 1.0);
      cReal[k] = roll * 0.28 * Math.sin(k * 0.7);
    }
    const combustionWave = ac.createPeriodicWave(cReal, cImag, { disableNormalization: false });

    const wReal = new Float32Array(n);
    const wImag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      const boost = k === 2 || k === 4 || k === 6 ? 1.35 : 0.85;
      wImag[k] = (boost * Math.exp(-k * 0.11)) / Math.pow(k, 0.92);
      wReal[k] = 0.22 * wImag[k];
    }
    const wankelWave = ac.createPeriodicWave(wReal, wImag, { disableNormalization: false });

    const pReal = new Float32Array(n);
    const pImag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      const d = k * 0.22;
      pReal[k] = Math.cos(d) * Math.exp(-k * 0.09);
      pImag[k] = Math.sin(d) * Math.exp(-k * 0.09) * 0.75;
    }
    const propSlapWave = ac.createPeriodicWave(pReal, pImag, { disableNormalization: false });

    const fReal = new Float32Array(n);
    const fImag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      const band = k >= 2 && k <= 12 ? 1.15 : 0.45;
      fImag[k] = (band * Math.exp(-k * 0.08)) / Math.sqrt(k);
    }
    const fanBuzzWave = ac.createPeriodicWave(fReal, fImag, { disableNormalization: false });

    return { combustionWave, wankelWave, propSlapWave, fanBuzzWave };
  }

  private tryInitWorklet(ctx: AudioContext, graph: AudioNodesGraph): void {
    if (this.workletLoading || this.workletReady) return;
    if (typeof ctx.audioWorklet === 'undefined' || typeof AudioWorkletNode === 'undefined') return;
    const url = getCombustionWorkletUrl();
    if (!url) return;

    this.workletLoading = true;
    ctx.audioWorklet
      .addModule(url)
      .then(() => {
        if (!this.ctx || !this.nodes || this.ctx !== ctx) return;
        const node = new AudioWorkletNode(ctx, COMBUSTION_WORKLET_NAME, {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });
        const splitter = ctx.createChannelSplitter(2);
        node.connect(splitter);
        // Bank A direct into iceShaper, Bank B staggered through bank delay before iceShaper
        splitter.connect(graph.workletGain, 0);
        splitter.connect(graph.exhBankBDelay, 1);
        graph.exhBankBDelay.connect(graph.workletGain);
        graph.workletGain.connect(graph.iceShaper);

        graph.workletNode = node;
        this.workletReady = true;
        this.lastFiringKey = '';
      })
      .catch(() => {
        // Fallback oscillator chain stays active silently
      })
      .finally(() => {
        this.workletLoading = false;
      });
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
        // Dry direct path
        masterGain.connect(masterLimiter);

        // Environment Convolution Wet Path (Garage Bay vs Open Track)
        const garageIrBuf = createEnvironmentImpulse(ctx, 'garage');
        const trackIrBuf = createEnvironmentImpulse(ctx, 'track');
        const convolver = ctx.createConvolver();
        convolver.normalize = false;
        convolver.buffer = garageIrBuf;
        const envWetGain = ctx.createGain();
        envWetGain.gain.value = 0.0001;
        masterGain.connect(convolver);
        convolver.connect(envWetGain);
        envWetGain.connect(masterLimiter);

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

        // --- ICE Exhaust + Dual Bank Delay + Metallic Pipe Comb Resonator ---
        const iceShaper = ctx.createWaveShaper();
        iceShaper.curve = this.makeWaveShaperCurve(2.25, 0.24);
        iceShaper.oversample = '2x';

        const workletGain = ctx.createGain();
        workletGain.gain.value = 0.0001;

        const fallbackOscBus = ctx.createGain();
        fallbackOscBus.gain.value = 1.0;
        fallbackOscBus.connect(iceShaper);

        const exhBankBDelay = ctx.createDelay(0.03);
        exhBankBDelay.delayTime.value = 0.0022;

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
        iceShaper.connect(exhLow);
        exhLow.connect(exhPeak);
        exhPeak.connect(exhMid);
        exhMid.connect(iceBusGain);
        exhMid.connect(exhPipeDelay);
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
        oscMainG.connect(fallbackOscBus);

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
        oscHarmG.connect(fallbackOscBus);

        const oscHarm2 = ctx.createOscillator();
        oscHarm2.type = 'triangle';
        const oscHarm2G = ctx.createGain();
        oscHarm2G.gain.value = 0.08;
        oscHarm2.connect(oscHarm2G);
        oscHarm2G.connect(fallbackOscBus);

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

        const gritOsc = ctx.createOscillator();
        gritOsc.type = 'triangle';
        gritOsc.frequency.value = 37.5;
        const gritDepth = ctx.createGain();
        gritDepth.gain.value = 0.0;
        gritOsc.connect(gritDepth);
        gritDepth.connect(oscMain.frequency);
        gritDepth.connect(oscSub.frequency);

        // Straight-cut Gearbox / Sequencial whine layer
        const gearWhineOsc = ctx.createOscillator();
        gearWhineOsc.type = 'triangle';
        gearWhineOsc.frequency.value = 900;
        const gearWhineGain = ctx.createGain();
        gearWhineGain.gain.value = 0.0001;
        gearWhineOsc.connect(gearWhineGain);
        gearWhineGain.connect(masterGain);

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

        // --- Aero / BOV / Jet Sub + Shear Roar + Fan Buzzsaw + Turbulence ---
        const bovFilter = ctx.createBiquadFilter();
        bovFilter.type = 'bandpass';
        bovFilter.frequency.value = 1900;
        bovFilter.Q.value = 2.6;
        const bovGain = ctx.createGain();
        bovGain.gain.value = 0.0001;
        whiteSrc.connect(bovFilter);
        bovFilter.connect(bovGain);
        bovGain.connect(masterGain);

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
        gearWhineOsc.start(now);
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

        const graph: AudioNodesGraph = {
          masterGain,
          whiteNoiseBuf,
          pinkNoiseBuf,
          brownNoiseBuf,
          garageIrBuf,
          trackIrBuf,
          ...waves,
          convolver,
          envWetGain,
          workletNode: null,
          workletGain,
          fallbackOscBus,
          exhBankBDelay,
          exhLow,
          exhPeak,
          exhMid,
          exhPipeDelay,
          exhPipeFb,
          exhPipeDamp,
          exhPipeWet,
          iceShaper,
          iceBusGain,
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
          gearWhineOsc,
          gearWhineGain,
          intakeFilter,
          intakeGain,
          knockFilter,
          knockGain,
          bovFilter,
          bovGain,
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
        this.nodes = graph;
        this.tryInitWorklet(ctx, graph);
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

  private syncEnvironment(modeOverride?: 'track'): void {
    if (!this.nodes) return;
    // Bypass spatial convolution cleanly when Modo Leve is enabled
    if (appState.isPerfEnabled()) {
      this.ramp(this.nodes.envWetGain.gain, 0.0001, 0.05);
      return;
    }
    const target: 'none' | 'garage' | 'track' =
      modeOverride === 'track' || appState.activePowertrainMode === 'track'
        ? 'track'
        : appState.isStudioBgEnabled()
          ? 'garage'
          : 'none';

    if (target !== this.lastEnvMode) {
      this.lastEnvMode = target;
      if (target === 'garage') {
        this.nodes.convolver.buffer = this.nodes.garageIrBuf;
      } else if (target === 'track') {
        this.nodes.convolver.buffer = this.nodes.trackIrBuf;
      }
    }
    const wetLevel = target === 'garage' ? 0.16 : target === 'track' ? 0.12 : 0.0001;
    this.ramp(this.nodes.envWetGain.gain, wetLevel, 0.06);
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

  private triggerTurboFlutter(boostBar: number): void {
    if (!this.ctx || !this.nodes) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    try {
      const baseFreq = 2100 + Math.min(1200, boostBar * 240);
      this.nodes.bovFilter.frequency.cancelScheduledValues(now);
      this.nodes.bovFilter.Q.value = 3.8;
      this.nodes.bovFilter.frequency.setValueAtTime(baseFreq, now);
      this.nodes.bovFilter.frequency.exponentialRampToValueAtTime(780, now + 0.30);

      this.nodes.bovGain.gain.cancelScheduledValues(now);
      this.nodes.bovGain.gain.setValueAtTime(0.0001, now);
      const pulses = [0.0, 0.072, 0.145, 0.215];
      pulses.forEach((off, idx) => {
        const amp = 0.28 * (1 - idx * 0.22);
        this.nodes!.bovGain.gain.linearRampToValueAtTime(amp, now + off + 0.012);
        this.nodes!.bovGain.gain.exponentialRampToValueAtTime(0.025, now + off + 0.062);
      });
      this.nodes.bovGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    } catch {
      // Ignore AudioParam edge cases
    }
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
    this.ramp(this.nodes.workletGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.intakeGain.gain, 0.0001, 0.03);
    this.ramp(this.nodes.gearWhineGain.gain, 0.0001, 0.03);
    this.ramp(this.nodes.turboGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.fanBuzzGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.scGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.evGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.bovGain.gain, 0.0001, 0.03);
    this.ramp(this.nodes.jetSubGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.jetRoarGain.gain, 0.0001, 0.035);
    this.ramp(this.nodes.turbLfoRoarDepth.gain, 0.0, 0.03);
    this.ramp(this.nodes.turbLfoFreqDepth.gain, 0.0, 0.03);
    this.ramp(this.nodes.knockGain.gain, 0.0001, 0.03);
    if (this.nodes.workletNode) {
      const rp = this.nodes.workletNode.parameters.get('rpm');
      if (rp) this.ramp(rp, 0, 0.02);
    }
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
    const uNorm = Math.min(1.0, rpm / Math.min(25000, maxR));

    if (sim.on && !this.prevIceOn && rpm < 320) {
      this.playStarterCrankCue(isDiesel, cyl);
    }
    this.prevIceOn = Boolean(sim.on);

    this.syncEnvironment();

    // Silence jet-only aero buses
    this.ramp(this.nodes.jetRoarGain.gain, 0.0001, 0.03);
    this.ramp(this.nodes.fanBuzzGain.gain, 0.0001, 0.03);
    this.ramp(this.nodes.turbLfoRoarDepth.gain, 0.0, 0.03);
    this.ramp(this.nodes.turbLfoFreqDepth.gain, 0.0, 0.03);

    const schedule = computeFiringSchedule(p);
    const tuning = computeIceAcousticTuning(p);

    const mGain = Math.min(0.52, this.volume * (0.31 + 0.19 * thr));
    this.ramp(this.nodes.masterGain.gain, mGain, 0.03);

    // Drive AudioWorklet sample-accurate firing synthesis when ready, otherwise native fallback waves
    const atLimiter = sim.on && thr >= 0.96 && rpm >= maxR * 0.978;
    const limiterCut = atLimiter ? 0.85 : 0.0;
    const idleLopeNorm = rpm < 1800 ? (1 - rpm / 1800) * Math.min(1, tuning.lopeIntensity * 0.5) : 0;

    if (this.workletReady && this.nodes.workletNode) {
      const fKey = `${fmt}|${cyl}|${p.ciclo || '4T'}|${p.v_angle || '90'}|${p.exhaust_junction || ''}`;
      if (fKey !== this.lastFiringKey) {
        this.lastFiringKey = fKey;
        this.nodes.workletNode.port.postMessage({
          firingPhases: schedule.firingPhases,
          bankIds: schedule.bankIds,
        });
      }
      const wp = this.nodes.workletNode.parameters;
      this.ramp(wp.get('rpm'), rpm, 0.012);
      this.ramp(wp.get('throttle'), thr, 0.018);
      wp.get('cycleRevs')?.setValueAtTime(schedule.cycleRevs, this.ctx.currentTime);
      wp.get('strokeScale')?.setValueAtTime(tuning.strokeToneScale, this.ctx.currentTime);
      wp.get('unevenness')?.setValueAtTime(schedule.crankUnevenness, this.ctx.currentTime);
      this.ramp(wp.get('lope'), idleLopeNorm, 0.03);
      this.ramp(wp.get('limiterCut'), limiterCut, 0.015);
      wp.get('valveClick')?.setValueAtTime(tuning.valvetrainGain, this.ctx.currentTime);
      wp.get('isDiesel')?.setValueAtTime(isDiesel ? 1 : 0, this.ctx.currentTime);
      wp.get('isWankel')?.setValueAtTime(isWankel ? 1 : 0, this.ctx.currentTime);

      this.ramp(this.nodes.exhBankBDelay.delayTime, schedule.bankDelayMs / 1000, 0.04);
      this.ramp(this.nodes.workletGain.gain, 1.05, 0.03);
      this.ramp(this.nodes.fallbackOscBus.gain, 0.0001, 0.03);
    } else {
      this.ramp(this.nodes.workletGain.gain, 0.0001, 0.03);
      this.ramp(this.nodes.fallbackOscBus.gain, 1.0, 0.03);
    }

    const cycleMult = isWankel || is2T ? 1.0 : 0.5;
    const rawFireHz = Math.max(16, (rpm * cyl * cycleMult) / 60.0);
    const f0 = this.compressPitch(rawFireHz * tuning.strokeToneScale, 520, 2600);

    let subRatio = 0.5;
    let subAmt = this.workletReady ? 0.16 : 0.40;
    let harmRatio = 2.0;
    let harmAmt = 0.20;
    let harm2Ratio = 3.0;
    let harm2Amt = 0.09;
    let lfoAmt = 0.0;
    let lfoFilterAmt = 0.0;
    let lfoHz = 10.0;
    let gritAmt = f0 * 0.018 * (1.0 - 0.55 * uNorm);

    this.nodes.oscMain.setPeriodicWave(isWankel ? this.nodes.wankelWave : this.nodes.combustionWave);
    this.nodes.oscHarm.setPeriodicWave(isWankel ? this.nodes.wankelWave : this.nodes.combustionWave);
    this.nodes.oscSub.type = isDiesel ? 'sawtooth' : 'triangle';

    if (isWankel) {
      subRatio = 0.996;
      harmRatio = 2.004;
      harmAmt = 0.28;
      harm2Ratio = 3.008;
      harm2Amt = 0.16;
      const brapFade = Math.max(0, 1.0 - Math.max(0, rpm - 1100) / 2400);
      lfoHz = 8.5 + (rpm / 1000) * 3.2;
      lfoAmt = 0.26 * brapFade;
      lfoFilterAmt = 200 * brapFade;
    } else if (fmt === 'V' && cyl === 8) {
      subRatio = 0.25;
      if (!this.workletReady) subAmt = 0.54;
      harmRatio = 1.5;
      harmAmt = 0.24;
      harm2Ratio = 2.5;
      harm2Amt = 0.12;
      const chop = rpm < 2000 ? 1.0 - Math.max(0, rpm - 750) / 1250 : 0;
      lfoHz = Math.max(7.0, (rpm / 60) * 0.65);
      lfoAmt = 0.12 * chop * tuning.lopeIntensity;
      lfoFilterAmt = 110 * chop * tuning.lopeIntensity;
      gritAmt *= 1.45;
    } else if (fmt === 'V' && cyl >= 10) {
      subRatio = 0.5;
      if (!this.workletReady) subAmt = 0.26;
      harmRatio = 2.0;
      harmAmt = 0.36;
      harm2Ratio = 4.0;
      harm2Amt = 0.18;
      gritAmt *= 0.7;
    } else if (fmt === 'B') {
      subRatio = 0.506;
      if (!this.workletReady) subAmt = 0.46;
      harmRatio = 1.992;
      harmAmt = 0.24;
      harm2Ratio = 2.988;
      harm2Amt = 0.11;
      const boxChop = rpm < 2100 ? 0.09 * (1 - rpm / 2100) : 0;
      lfoHz = Math.max(6.5, (rpm / 60) * 0.5);
      lfoAmt = boxChop * tuning.lopeIntensity;
      lfoFilterAmt = 85 * (rpm < 1800 ? 1 : 0);
    } else if (fmt === 'I' && (cyl === 3 || cyl === 5)) {
      subRatio = 0.504;
      if (!this.workletReady) subAmt = 0.45;
      harmRatio = 1.5;
      harmAmt = 0.28;
      harm2Ratio = 2.5;
      harm2Amt = 0.13;
      gritAmt *= 1.25;
    } else if (fmt === 'VR' || fmt === 'W') {
      subRatio = 0.495;
      if (!this.workletReady) subAmt = 0.38;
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
    this.ramp(this.nodes.oscSub.frequency, Math.max(14, f0 * subRatio), 0.018);
    this.ramp(this.nodes.oscHarm.frequency, Math.min(5400, f0 * harmRatio), 0.018);
    this.ramp(this.nodes.oscHarm2.frequency, Math.min(6400, f0 * harm2Ratio), 0.02);
    this.ramp(this.nodes.oscSubG.gain, subAmt, 0.03);
    this.ramp(this.nodes.oscHarmG.gain, harmAmt * (0.45 + 0.55 * thr), 0.03);
    this.ramp(this.nodes.oscHarm2G.gain, harm2Amt * (0.25 + 0.75 * uNorm) * (0.4 + 0.6 * thr), 0.03);
    this.ramp(this.nodes.lfoOsc.frequency, lfoHz, 0.03);
    this.ramp(this.nodes.lfoDepth.gain, lfoAmt, 0.04);
    this.ramp(this.nodes.lfoFilterDepth.gain, lfoFilterAmt, 0.04);
    this.ramp(this.nodes.gritOsc.frequency, 29 + (rpm % 31) * 0.7, 0.05);
    this.ramp(this.nodes.gritDepth.gain, Math.min(18, gritAmt), 0.04);

    const lpHz = Math.min(6200, (320 + uNorm * 2550 + thr * 1020) * tuning.exhLowMult);
    this.ramp(this.nodes.exhLow.frequency, lpHz, 0.03);
    this.ramp(this.nodes.exhLow.Q, tuning.exhLowQ, 0.04);
    this.ramp(this.nodes.exhPeak.frequency, tuning.exhPeakHz, 0.04);
    this.ramp(this.nodes.exhPeak.gain, 5.5, 0.04);
    this.ramp(this.nodes.exhMid.frequency, tuning.exhMidHz, 0.04);
    this.ramp(this.nodes.exhMid.gain, tuning.exhMidGainDb, 0.04);

    this.ramp(this.nodes.exhPipeDelay.delayTime, tuning.pipeDelayMs / 1000, 0.05);
    this.ramp(this.nodes.exhPipeFb.gain, tuning.pipeFeedback, 0.05);
    this.ramp(this.nodes.exhPipeDamp.frequency, tuning.pipeDampHz, 0.05);
    this.ramp(this.nodes.exhPipeWet.gain, tuning.pipeWetGain, 0.05);

    this.ramp(this.nodes.iceBusGain.gain, sim.on ? 0.44 + 0.52 * thr : 0.14, 0.03);

    // Exhaust body + ITB / Carbon intake snarl
    const exhBass = (0.045 + 0.15 * thr + (tuning.exhLowMult > 1.3 ? 0.08 : 0.02)) * (0.35 + 0.65 * uNorm);
    this.ramp(this.nodes.jetSubFilter.frequency, 90 + uNorm * 82, 0.04);
    this.ramp(this.nodes.jetSubGain.gain, Math.min(0.26, exhBass), 0.04);

    const intakeGulp =
      (0.015 + 0.13 * Math.pow(thr, 1.15)) *
      (0.25 + 0.75 * uNorm) *
      (isCarb ? 1.32 : 1.0) *
      tuning.intakeGainMult;
    this.ramp(this.nodes.intakeFilter.frequency, 340 + uNorm * 1150 + thr * 340 + tuning.intakeFreqBiasHz, 0.03);
    this.ramp(this.nodes.intakeGain.gain, Math.min(0.28, intakeGulp), 0.03);

    // Straight-cut dogbox/sequential transmission gear whine scaled by speed & gear
    if (tuning.gearWhineGain > 0 && (sim.currentGear || 1) >= 1) {
      const gearTone = 520 + (rpm / maxR) * 2400 + (sim.currentGear || 1) * 140;
      this.ramp(this.nodes.gearWhineOsc.frequency, Math.min(4800, gearTone), 0.03);
      this.ramp(this.nodes.gearWhineGain.gain, tuning.gearWhineGain * (0.35 + 0.65 * uNorm) * (0.4 + 0.6 * thr), 0.04);
    } else {
      this.ramp(this.nodes.gearWhineGain.gain, 0.0001, 0.04);
    }

    // Valvetrain, diesel clatter, & multi-disc clutch chatter at low RPM
    const clutchRattle = rpm < 1450 && thr < 0.15 ? tuning.clutchChatterGain * (1 - rpm / 1450) : 0;
    const dieselKnock = isDiesel
      ? 0.14 + 0.17 * thr + (1.0 - Math.min(1, uNorm * 2.2)) * 0.11
      : tuning.valvetrainGain * (0.5 + uNorm * 0.8) + clutchRattle;
    this.ramp(
      this.nodes.knockFilter.frequency,
      isDiesel ? 950 + uNorm * 700 : clutchRattle > 0.01 ? 1550 : 2200 + uNorm * 1400,
      0.03
    );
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
      this.nodes.turboOsc.type = 'sine';
      this.ramp(this.nodes.turboOsc.frequency, Math.min(6200, tHz), 0.04);
      this.ramp(
        this.nodes.turboGain.gain,
        Math.min(0.19, spool * (0.075 + Math.min(1.5, turboB * 0.05))),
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
      this.nodes.scOsc.type = 'triangle';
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
      this.prevThr > 0.36 &&
      thr < 0.09 &&
      this.prevSpool > 0.20 &&
      nowMs - this.lastCrackleAt > 300
    ) {
      this.lastCrackleAt = nowMs;
      this.triggerTurboFlutter(turboB);
    } else if (
      (tuning.exhLowMult >= 1.18 || isCarb) &&
      thr < 0.06 &&
      rpm > maxR * 0.32 &&
      this.prevThr > 0.42 &&
      nowMs - this.lastCrackleAt > 240
    ) {
      this.lastCrackleAt = nowMs;
      const popCount = tuning.exhLowMult >= 1.4 ? 3 : 2;
      this.triggerCracklePops(popCount, tuning.exhLowMult >= 1.4 ? 1.0 : 0.74);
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
    const topo = String(p.topology || '');
    const bearing = String(p.bearing_type || '');
    const voltage = Number(p.voltage) || 400;
    const poles = Math.max(4, Number(p.poles) || 8);
    const inv = String(p.inverter || 'SiC Dual');
    const gb = String(p.gearbox_type || 'Redutor 1V Direto');

    this.syncEnvironment();
    this.ramp(this.nodes.iceBusGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.workletGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.gearWhineGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.turboGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.fanBuzzGain.gain, 0.0001, 0.025);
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

    const invCarrierHz =
      (inv === 'IGBT Silício' ? 1650 + u * 1200 : 2850 + u * 1650) * (voltage >= 750 ? 1.15 : 1.0);
    if (inv === 'IGBT Silício') gain2 += 0.08;
    const regGain = sim.isRegening ? 1.25 : 0.3 + 0.7 * thr;
    const mGain = Math.min(0.42, this.volume * 0.34);

    this.ramp(this.nodes.masterGain.gain, mGain, 0.03);
    this.ramp(this.nodes.evOsc1.frequency, sim.isRegening ? fEv * 1.12 : fEv, 0.02);
    this.ramp(this.nodes.evOsc2.frequency, Math.min(5800, fEv * ratio2), 0.02);
    this.ramp(this.nodes.evOsc2G.gain, gain2, 0.03);
    this.ramp(this.nodes.evOsc3.frequency, Math.min(5600, invCarrierHz), 0.03);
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

    // Multi-motor topology chorus (dual / tri / quad motor slight phase offset)
    const isMultiMotor = /dual|tri|quad|2|3|4/i.test(topo);
    if (isMultiMotor && u > 0.05) {
      this.nodes.scOsc.type = 'sine';
      this.ramp(this.nodes.scOsc.frequency, Math.min(5800, fEv * 1.007), 0.025);
      this.ramp(this.nodes.scGain.gain, Math.min(0.09, 0.025 + 0.06 * u), 0.04);
    } else {
      this.ramp(this.nodes.scGain.gain, 0.0001, 0.03);
    }

    const ceramicScale = /ceram|cerâm/i.test(bearing) ? 1.25 : 1.0;
    this.ramp(this.nodes.intakeFilter.frequency, (450 + u * 1650) * ceramicScale, 0.04);
    this.ramp(this.nodes.intakeGain.gain, u > 0.1 ? Math.min(0.09, u * 0.075 * ceramicScale) : 0.0001, 0.04);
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
    const valveGear = String(p.valve_gear || 'Walschaerts');
    const flywheel = String(p.flywheel || 'Padrão');
    const isReverse = p.reverser === 'reverse';
    const condMute = cond === 'Atmosférico' ? 1.0 : cond === 'Jato de Água' ? 0.58 : 0.42;

    this.syncEnvironment();
    this.ramp(this.nodes.iceBusGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.workletGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.gearWhineGain.gain, 0.0001, 0.025);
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

    this.ramp(this.nodes.exhPipeDelay.delayTime, 0.0092, 0.05);
    this.ramp(this.nodes.exhPipeFb.gain, 0.32, 0.05);
    this.ramp(this.nodes.exhPipeDamp.frequency, 1300, 0.05);

    const pressScale = Math.min(1.45, 0.55 + pressureBar / 22);
    const flywheelBoost = /beam|industrial/i.test(flywheel) ? 0.045 : 0.0;
    this.ramp(this.nodes.jetSubFilter.frequency, 95 + u * 70, 0.05);
    this.ramp(this.nodes.jetSubGain.gain, (0.025 + 0.055 * thr + flywheelBoost) * pressScale, 0.05);

    const baseHiss = (0.018 + 0.05 * thr) * pressScale;
    this.ramp(this.nodes.bovFilter.frequency, 950 + u * 1100, 0.04);
    this.ramp(this.nodes.bovFilter.Q, 1.4, 0.04);
    this.ramp(this.nodes.bovGain.gain, baseHiss * condMute, 0.04);

    const isCorliss = /corliss/i.test(valveGear);
    const isPoppet = /poppet/i.test(valveGear);
    const chuffsPerRev = cyl * actingMult;
    const chuffHz = Math.max(0.6, (rpm / 60) * chuffsPerRev);
    const intervalMs = Math.max(36, 1000 / Math.min(30, chuffHz));
    const nowMs = performance.now();
    if (sim.on && rpm >= 2 && nowMs - this.lastSteamChuffAt >= intervalMs) {
      this.lastSteamChuffAt = nowMs;
      this.steamChuffIdx = (this.steamChuffIdx + 1) % Math.max(1, chuffsPerRev);
      const t = this.ctx.currentTime;
      const revBias = isReverse && this.steamChuffIdx % 2 === 1 ? 1.12 : 1.0;
      const accent = (this.steamChuffIdx === 0 ? 1.24 : this.steamChuffIdx % 2 === 0 ? 1.05 : 0.88) * revBias;
      const sharpScale = isCorliss ? 0.72 : isPoppet ? 0.82 : 1.0;
      const chuffDur = Math.max(0.032, Math.min(0.22, (intervalMs / 1000) * (0.38 + cutoff * 0.45) * sharpScale));
      const peak = Math.min(0.44, (0.14 + 0.28 * thr) * condMute * accent * pressScale);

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

      const barkSrc = this.ctx.createBufferSource();
      barkSrc.buffer = this.nodes.pinkNoiseBuf;
      const barkFilt = this.ctx.createBiquadFilter();
      barkFilt.type = 'bandpass';
      barkFilt.frequency.setValueAtTime((isCorliss ? 920 : 780) + u * 520 + (this.steamChuffIdx % 2) * 80, t);
      barkFilt.frequency.exponentialRampToValueAtTime(220 + u * 160, t + chuffDur);
      barkFilt.Q.value = isCorliss ? 1.85 : 1.35;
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
        clinkOsc.frequency.setValueAtTime((isCorliss ? 840 : 620) + (this.steamChuffIdx % 2) * 90, t);
        clinkOsc.frequency.exponentialRampToValueAtTime(240, t + 0.028);
        clinkG.gain.setValueAtTime(0.0001, t);
        clinkG.gain.linearRampToValueAtTime(Math.min(0.11, peak * (isCorliss ? 0.30 : 0.24)), t + 0.003);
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
    const nozzle = String(p.nozzle_type || '');
    const combustor = String(p.combustor_type || '');
    const spools = String(p.spools || '2 Eixos');
    const fuel = String(p.fuel_type || '');
    const revDeployed = p.reverser === 'deployed';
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

    this.syncEnvironment();
    this.ramp(this.nodes.workletGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.gearWhineGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.knockGain.gain, 0.0001, 0.025);
    this.ramp(this.nodes.gritDepth.gain, 0.0, 0.03);

    const mGain = Math.min(0.60, this.volume * 0.48);
    this.ramp(this.nodes.masterGain.gain, mGain, 0.03);

    const isChevron = /chevron/i.test(nozzle);
    const isConDi = /convergente-divergente/i.test(nozzle);
    const isLh2 = /hidrog|hydrogen/i.test(fuel);
    const isCanular = /canular/i.test(combustor) && !/can-anular/i.test(combustor);

    // 1. Sub-bass exhaust jet rumble (Chevron dampens sub roar; Canular combustor adds low rumble)
    const chevronMult = isChevron ? 0.78 : 1.0;
    const subFreq = abActive ? 220 + u * 115 : 115 + u * 85;
    const subGain =
      (0.06 + 0.30 * Math.pow(u, 1.15)) *
      (abActive ? 1.55 : isRamOrScram ? 1.28 : 1.0 - Math.min(0.35, bpr * 0.028)) *
      chevronMult *
      (isCanular ? 1.12 : 1.0);
    this.ramp(this.nodes.jetSubFilter.frequency, subFreq, 0.04);
    this.ramp(this.nodes.jetSubGain.gain, Math.min(0.56, subGain), 0.04);

    // 2. Churning shear-layer exhaust roar + afterburner crackle (Hydrogen lifts exhaust pitch)
    const lh2Shift = isLh2 ? 1.24 : 1.0;
    const roarFreq =
      (abActive
        ? 620 + u * 780
        : isRamOrScram
          ? 480 + u * 920
          : 310 + u * (840 - Math.min(380, bpr * 32))) * lh2Shift;
    const roarGain =
      (0.05 + 0.32 * Math.pow(u, 1.25)) *
      (abActive ? 1.62 : 0.72 + 0.48 * thr) *
      (isAnyProp ? 0.52 : 1.0) *
      chevronMult *
      (revDeployed ? 0.72 : 1.0);
    this.nodes.jetRoarShaper.curve = this.makeWaveShaperCurve(
      abActive ? 2.45 : isConDi ? 1.85 : isRamOrScram ? 1.65 : 1.08,
      0.14
    );
    this.ramp(this.nodes.jetRoarFilter.frequency, Math.min(4800, roarFreq), 0.04);
    this.ramp(this.nodes.jetRoarFilter.Q, abActive ? 0.55 : isCanular ? 0.98 : 0.85, 0.04);
    this.ramp(this.nodes.jetRoarGain.gain, Math.min(0.56, roarGain), 0.04);

    this.ramp(this.nodes.turbLfo.frequency, abActive ? 11.5 : 6.4 + u * 3.2, 0.05);
    this.ramp(this.nodes.turbLfoRoarDepth.gain, Math.min(0.14, roarGain * (abActive ? 0.28 : 0.16)), 0.05);
    this.ramp(this.nodes.turbLfoFreqDepth.gain, abActive ? 165 : 75, 0.05);

    // 3. Intake rush OR Thrust Reverser cascade turbulent air blast
    if (revDeployed && !isAnyProp) {
      this.ramp(this.nodes.bovFilter.frequency, 780 + u * 820, 0.04);
      this.ramp(this.nodes.bovFilter.Q, 0.65, 0.04);
      this.ramp(this.nodes.bovGain.gain, Math.min(0.42, (0.09 + 0.28 * u) * (0.4 + 0.6 * thr)), 0.04);
    } else {
      this.ramp(this.nodes.bovFilter.frequency, 1500 + u * 2600, 0.04);
      this.ramp(this.nodes.bovFilter.Q, 0.9, 0.04);
      this.ramp(this.nodes.bovGain.gain, (0.015 + 0.11 * u) * (0.4 + 0.6 * thr), 0.04);
    }

    // 4. N1 / N2 / N3 Multi-Spool Whine vs Prop Blade Slap vs Ramjet Shock
    if (isAnyProp) {
      this.ramp(this.nodes.evGain.gain, 0.0001, 0.025);
      this.ramp(this.nodes.fanBuzzGain.gain, 0.0001, 0.03);
      const bladePassHz = Math.max(36, (38 + u * 115) * (cycle === 'Propfan' ? 1.45 : 1.0));
      this.ramp(this.nodes.fallbackOscBus.gain, 1.0, 0.03);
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
      this.ramp(this.nodes.evGain.gain, 0.0001, 0.025);
      this.ramp(this.nodes.iceBusGain.gain, 0.0001, 0.03);
      this.ramp(this.nodes.fanBuzzGain.gain, 0.0001, 0.03);
      this.ramp(this.nodes.turboGain.gain, 0.0001, 0.04);
      this.ramp(this.nodes.scGain.gain, 0.0001, 0.04);
      this.ramp(this.nodes.intakeFilter.frequency, 900 + u * 2200, 0.04);
      this.ramp(this.nodes.intakeGain.gain, 0.08 + 0.18 * u, 0.04);
    } else {
      this.ramp(this.nodes.iceBusGain.gain, 0.0001, 0.03);
      this.ramp(this.nodes.intakeGain.gain, 0.0001, 0.04);

      const buzzAmt = cycle === 'Turbofan' && u > 0.45 ? (u - 0.45) * 0.22 * (0.4 + 0.6 * thr) : 0.0001;
      this.ramp(this.nodes.fanBuzzOsc.frequency, 115 + u * 175, 0.03);
      this.ramp(this.nodes.fanBuzzFilter.frequency, 480 + u * 640, 0.04);
      this.ramp(this.nodes.fanBuzzGain.gain, Math.min(0.16, buzzAmt), 0.04);

      const isSingleSpool = spools === '1 Eixo';
      const isThreeSpool = spools === '3 Eixos';
      const n1Hz = this.compressPitch(280 + u * 2150 - Math.min(180, bpr * 18), 1800, 3800);
      const n2Hz = this.compressPitch(720 + u * 3650, 2400, 5200);
      const n3Hz = this.compressPitch(1050 + u * 4400, 2600, 5800);

      this.nodes.turboOsc.type = bpr >= 3 ? 'triangle' : 'sine';
      this.ramp(this.nodes.turboOsc.frequency, Math.max(140, n1Hz), 0.03);
      this.ramp(this.nodes.turboGain.gain, (0.022 + 0.105 * u) * (1 / (1 + bpr * 0.07)), 0.04);

      if (!isSingleSpool) {
        this.nodes.scOsc.type = 'sine';
        this.ramp(this.nodes.scOsc.frequency, Math.max(240, n2Hz), 0.03);
        this.ramp(this.nodes.scGain.gain, (0.014 + 0.075 * u) * (1 / (1 + bpr * 0.11)), 0.04);
      } else {
        this.ramp(this.nodes.scGain.gain, 0.0001, 0.04);
      }

      if (isThreeSpool) {
        this.ramp(this.nodes.evOsc3.frequency, Math.max(400, n3Hz), 0.03);
        this.ramp(this.nodes.evOsc3G.gain, 0.045, 0.03);
        this.ramp(this.nodes.evGain.gain, (0.01 + 0.045 * u) * (1 / (1 + bpr * 0.12)), 0.04);
      } else {
        this.ramp(this.nodes.evGain.gain, 0.0001, 0.03);
      }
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

  public playGearShift(
    isUp: boolean,
    style: 'manual' | 'gated' | 'dogbox' | 'dct' | 'auto' | 'amt' | 'cvt' | 'ev2' | 'ev1' = 'manual'
  ): void {
    this.lastGearStyle = style;
    if (this.muted || this.volume <= 0.01) return;
    if (style === 'cvt' || style === 'ev1') return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const isEv = style === 'ev2';
    const vol = Math.min(0.34, this.volume * (style === 'dogbox' ? 0.32 : style === 'auto' ? 0.16 : 0.25));

    // 1. Primary synchro/engagement transient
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

    // 2. Driveline mechanical thud + downshift rev-match exhaust bark
    if (!isEv && this.nodes) {
      const clunk = ctx.createOscillator();
      const cg = ctx.createGain();
      clunk.type = 'sine';
      clunk.frequency.setValueAtTime(135, now);
      clunk.frequency.exponentialRampToValueAtTime(54, now + 0.065);
      cg.gain.setValueAtTime(0.0001, now);
      cg.gain.linearRampToValueAtTime(vol * 0.65, now + 0.005);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      clunk.connect(cg);
      cg.connect(this.nodes.masterGain);
      clunk.start(now);
      clunk.stop(now + 0.08);

      if (!isUp && style !== 'auto') {
        const bark = ctx.createBufferSource();
        bark.buffer = this.nodes.pinkNoiseBuf;
        const bf = ctx.createBiquadFilter();
        bf.type = 'bandpass';
        bf.frequency.setValueAtTime(420, now + 0.015);
        bf.frequency.exponentialRampToValueAtTime(210, now + 0.14);
        bf.Q.value = 1.4;
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.0001, now + 0.015);
        bg.gain.linearRampToValueAtTime(vol * 0.55, now + 0.035);
        bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
        bark.connect(bf);
        bf.connect(bg);
        bg.connect(this.nodes.masterGain);
        bark.start(now + 0.015);
        bark.stop(now + 0.16);
      }
    }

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

  public getLastGearStyle(): string {
    return this.lastGearStyle;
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
