import type { IceConfig } from '../types/powertrain';

export interface FiringSchedule {
  firingPhases: number[];
  bankIds: number[];
  bankDelayMs: number;
  cycleRevs: number;
  crankUnevenness: number;
}

export interface IceAcousticTuning {
  intakeGainMult: number;
  intakeFreqBiasHz: number;
  valvetrainGain: number;
  gearWhineGain: number;
  clutchChatterGain: number;
  strokeToneScale: number;
  lopeIntensity: number;
  pipeDelayMs: number;
  pipeFeedback: number;
  pipeDampHz: number;
  pipeWetGain: number;
  exhLowMult: number;
  exhLowQ: number;
  exhPeakHz: number;
  exhMidHz: number;
  exhMidGainDb: number;
}

/**
 * Computes normalized crank firing phases [0..1) and dual-bank routing for the engine layout.
 * 4-stroke cycles span 2 crank revolutions (cycleRevs = 2); 2-stroke and Wankel span 1 revolution.
 */
export function computeFiringSchedule(params: {
  formato?: string;
  cilindros?: number;
  ciclo?: string;
  v_angle?: string;
  exhaust_junction?: string;
}): FiringSchedule {
  const fmt = String(params.formato || 'I').toUpperCase();
  const cyl = Math.max(1, Math.min(16, Math.round(Number(params.cilindros) || 4)));
  const isWankel = fmt === 'WANKEL';
  const is2T = !isWankel && String(params.ciclo || '4T').toUpperCase() === '2T';
  const cycleRevs = isWankel || is2T ? 1 : 2;
  const totalDeg = cycleRevs * 360;
  const vDeg = parseFloat(String(params.v_angle || '90')) || 90;
  const junction = String(params.exhaust_junction || '');

  const phases: number[] = [];
  const banks: number[] = [];
  let bankDelayMs = 0.8;
  let crankUnevenness = 0.02;

  if (isWankel) {
    for (let i = 0; i < cyl; i++) {
      phases.push((i / cyl) % 1);
      banks.push(i % 2);
    }
    bankDelayMs = 1.4;
    crankUnevenness = 0.08;
  } else if (fmt === 'V' && cyl === 8 && vDeg >= 80) {
    // Classic 90° crossplane V8 firing pattern: uneven bank-to-bank intervals (90-180-90-90-90-180...)
    const crossplaneDegs = [0, 90, 180, 270, 360, 450, 540, 630];
    const bankAssign = [0, 1, 0, 0, 1, 1, 0, 1];
    const bankOffset = [0, -14, 18, 0, -12, 16, -8, 12];
    for (let i = 0; i < 8; i++) {
      phases.push(((crossplaneDegs[i] + bankOffset[i] + totalDeg) % totalDeg) / totalDeg);
      banks.push(bankAssign[i]);
    }
    bankDelayMs = junction.includes('X-Pipe') ? 0.5 : junction.includes('H-Pipe') ? 1.4 : 2.6;
    crankUnevenness = 0.14;
  } else if (fmt === 'V' && cyl === 10) {
    // 90° vs 72° V10 split-pin / odd-fire spacing
    const stepDeg = totalDeg / 10;
    const oddSplit = Math.abs(vDeg - 72) > 8 ? 16 : 4;
    for (let i = 0; i < 10; i++) {
      const bank = i % 2;
      const offset = bank === 1 ? oddSplit : 0;
      phases.push(((i * stepDeg + offset) % totalDeg) / totalDeg);
      banks.push(bank);
    }
    bankDelayMs = junction.includes('X-Pipe') ? 0.4 : 1.5;
    crankUnevenness = 0.05;
  } else if (fmt === 'B') {
    // Boxer layout: opposing banks, unequal-length headers give classic Subaru off-beat pulse
    const isEqual = junction.includes('Igual') || junction.includes('4-1') || junction.includes('X-Pipe');
    const stepDeg = totalDeg / cyl;
    for (let i = 0; i < cyl; i++) {
      const bank = i % 2;
      const offset = !isEqual && bank === 1 ? 22 : 0;
      phases.push(((i * stepDeg + offset) % totalDeg) / totalDeg);
      banks.push(bank);
    }
    bankDelayMs = isEqual ? 0.9 : 3.9;
    crankUnevenness = isEqual ? 0.03 : 0.12;
  } else if (fmt === 'V' || fmt === 'VR' || fmt === 'W') {
    const stepDeg = totalDeg / cyl;
    const asymDeg = fmt === 'V' && cyl === 6 && vDeg >= 85 ? 24 : 6;
    for (let i = 0; i < cyl; i++) {
      const bank = i % 2;
      const offset = bank === 1 ? asymDeg : 0;
      phases.push(((i * stepDeg + offset) % totalDeg) / totalDeg);
      banks.push(bank);
    }
    bankDelayMs = junction.includes('X-Pipe') ? 0.5 : 1.8;
    crankUnevenness = cyl === 6 && vDeg >= 85 ? 0.11 : 0.04;
  } else {
    // Inline I1..I8
    for (let i = 0; i < cyl; i++) {
      phases.push((i / cyl) % 1);
      banks.push(0);
    }
    bankDelayMs = 0.6;
    crankUnevenness = cyl <= 3 || cyl === 5 ? 0.07 : 0.025;
  }

  return {
    firingPhases: phases,
    bankIds: banks,
    bankDelayMs,
    cycleRevs,
    crankUnevenness,
  };
}

/**
 * Maps unused ICE configuration parameters (intake, camshaft, valvetrain, bore/stroke, gearbox, clutch)
 * into concrete Web Audio DSP parameters.
 */
export function computeIceAcousticTuning(params: Partial<IceConfig>): IceAcousticTuning {
  const cyl = Math.max(1, Number(params.cilindros) || 4);
  const bore = Math.max(40, Number(params.bore) || 86);
  const stroke = Math.max(40, Number(params.stroke) || 86);
  const strokeRatio = Math.max(0.65, Math.min(1.45, stroke / bore));

  const intakeType = String(params.intake_type || '');
  const intakeMat = String(params.intake_material || '');
  const cam = String(params.camshaft || '');
  const valve = String(params.valve_type || '');
  const gb = String(params.gearbox_type || '');
  const clutch = String(params.clutch_type || '');
  const exh = String(params.exhaust_type || 'OEM Catalisador');
  const exhD = Math.max(35, Number(params.exhaust_diameter) || 63);

  const isItb = /itb|corneta|individual/i.test(intakeType);
  const isCarbonIntake = /carbon/i.test(intakeMat);
  const intakeGainMult = (isItb ? 1.55 : 1.0) * (isCarbonIntake ? 1.15 : 1.0);
  const intakeFreqBiasHz = (isItb ? 280 : 0) + (isCarbonIntake ? 220 : 0);

  const isAggCam = /race|agress|corrida|alta|stage 3|pista/i.test(cam);
  const isSportCam = /sport|desport|stage 2/i.test(cam);
  const lopeIntensity = isAggCam ? 1.65 : isSportCam ? 1.25 : 1.0;

  const isDesmo = /desmo/i.test(valve);
  const isOhv = /ohv|vareta|pushrod/i.test(valve);
  const valvetrainGain = isDesmo ? 0.042 : isOhv ? 0.032 : 0.014;

  const isStraightCutGb = /dogbox|sequencial|sequential|amt/i.test(gb);
  const gearWhineGain = /dogbox/i.test(gb) ? 0.085 : isStraightCutGb ? 0.045 : 0.0;

  const isRaceClutch = /multi|carbon|ceram|sinter/i.test(clutch);
  const clutchChatterGain = isRaceClutch ? 0.038 : 0.0;

  const exhMap: Record<string, { mult: number; q: number; fb: number; wet: number; midGain: number; midHz: number }> = {
    'OEM Catalisador': { mult: 0.54, q: 1.25, fb: 0.16, wet: 0.22, midGain: 1.2, midHz: 310 },
    'Sport Cat-Back': { mult: 0.88, q: 1.45, fb: 0.32, wet: 0.38, midGain: 2.4, midHz: 380 },
    'Titânio Valvetronic': { mult: 1.20, q: 2.15, fb: 0.45, wet: 0.48, midGain: 4.5, midHz: 490 },
    'Inconel 4-1': { mult: 1.32, q: 2.75, fb: 0.54, wet: 0.52, midGain: 5.5, midHz: 590 },
    'Straight Pipe': { mult: 1.48, q: 2.25, fb: 0.48, wet: 0.50, midGain: 4.2, midHz: 430 },
  };
  const em = exhMap[exh] || exhMap['Sport Cat-Back'];

  const strokeToneScale = 1.0 + (1.0 - strokeRatio) * 0.24;
  const pipeDelayMs = Math.max(4.0, Math.min(14.5, 5.2 + cyl * 0.45 + (exhD - 63) * 0.045 + (strokeRatio - 1) * 1.4));

  return {
    intakeGainMult,
    intakeFreqBiasHz,
    valvetrainGain,
    gearWhineGain,
    clutchChatterGain,
    strokeToneScale,
    lopeIntensity,
    pipeDelayMs,
    pipeFeedback: em.fb,
    pipeDampHz: 1050 + em.mult * 1050,
    pipeWetGain: em.wet,
    exhLowMult: em.mult,
    exhLowQ: em.q,
    exhPeakHz: Math.max(64, (162 - (exhD - 63) * 0.78) * (2.0 - strokeRatio * 0.95)),
    exhMidHz: em.midHz * strokeToneScale,
    exhMidGainDb: em.midGain,
  };
}

/**
 * Generates an algorithmic stereo/mono acoustic impulse response for enclosed Garage Bay
 * vs open Track/Test-Cell reflections without external audio files.
 */
export function createEnvironmentImpulse(
  ac: AudioContext,
  env: 'garage' | 'track'
): AudioBuffer {
  const sr = ac.sampleRate;
  const durSec = env === 'garage' ? 0.24 : 0.14;
  const len = Math.max(64, Math.floor(sr * durSec));
  const buf = ac.createBuffer(1, len, sr);
  const ch = buf.getChannelData(0);

  // Early discrete reflections (concrete walls/roof in garage vs pit wall on track)
  const tapsMs = env === 'garage' ? [6, 13, 21, 31, 44, 62] : [18, 39, 68];
  const tapsGain = env === 'garage' ? [0.65, 0.48, 0.36, 0.25, 0.18, 0.11] : [0.42, 0.24, 0.12];
  for (let i = 0; i < tapsMs.length; i++) {
    const idx = Math.min(len - 1, Math.floor((tapsMs[i] / 1000) * sr));
    ch[idx] += tapsGain[i] * (i % 2 === 0 ? 1 : -0.9);
  }

  // Smooth exponential diffuse decay tail with high-frequency air damping
  let lp = 0;
  const damp = env === 'garage' ? 0.32 : 0.18;
  const decayRate = env === 'garage' ? 17.5 : 28.0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const white = Math.random() * 2 - 1;
    lp = lp + damp * (white - lp);
    ch[i] += lp * Math.exp(-t * decayRate) * (env === 'garage' ? 0.22 : 0.11);
  }
  return buf;
}
