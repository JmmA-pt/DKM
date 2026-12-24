import { getEngineFiringOrder } from '../physics/icePhysics';
import type { V8Sound } from '../types/powertrain';

/** Engine speed at which the pulse loop is recorded: playbackRate 1. */
const REF_RPM = 3000;
/** Turns of the crank in the loop: long enough that the repetition is not heard. */
const TURNS = 192;

function createRandom(): () => number {
  let seed = 7;
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
}

type Peak = [hz: number, q: number, db: number];
/** Value at idle, and what the revs and the throttle add. */
type Range = [base: number, rev: number, load: number];

export interface PulseRecipe {
  /** Bank (0 or 1) of each combustion, in firing order. */
  banks: number[];
  /** Turns of the crank in which all of them fire: 2 for a 4-stroke, 1 for a rotary / 2-stroke. */
  turns: 1 | 2;
  /** Loudness of the second bank: the lower, the more the rhythm of one bank is heard. */
  quiet: number;
  /** Weakens a combustion right after one of its own bank, and strengthens one after a pause. */
  crowd: number;
  /** Fixed difference between the cylinders. */
  uneven: number;
  /** How fast each pulse dies: the higher, the sharper. */
  decay: number;
  hiss: number;
  highpass: number;
  peaks: [Peak, Peak, Peak, Peak];
  low: Range;
  drive: Range;
  /** How much the idle hunts. */
  lope: number;
  room: number;
}

/** The same firing order that the 3D engine shows. */
const firingBanks = (cylinders: number, v8Sound?: V8Sound) =>
  getEngineFiringOrder('V', cylinders, v8Sound).map((c) => (c > cylinders / 2 ? 1 : 0));

/** V10 and up (Formula 1 / V12 scream). */
function highRevRecipe(cylinders: number): PulseRecipe {
  return {
    banks: firingBanks(cylinders),
    turns: 2,
    quiet: 0.6,
    crowd: 0,
    uneven: 0.08,
    decay: 3.2,
    hiss: 0.14,
    highpass: 45,
    peaks: [
      [150, 0.9, 3],
      [480, 1.1, 4],
      [1250, 1.3, 5.5],
      [2650, 1.15, 3.5],
    ],
    low: [900, 2600, 3000],
    drive: [0.22, 0.18, 0.3],
    lope: 0,
    room: 0.18,
  };
}

const V8_EUROPEAN: PulseRecipe = {
  banks: firingBanks(8, 'Europeu'),
  turns: 2,
  quiet: 0.6,
  crowd: 0,
  uneven: 0.08,
  decay: 3.4,
  hiss: 0.14,
  highpass: 34,
  peaks: [
    [168, 0.95, 2.5],
    [550, 1.1, 4],
    [1420, 1.25, 6],
    [2900, 1.15, 4],
  ],
  low: [880, 2850, 3100],
  drive: [0.24, 0.16, 0.3],
  lope: 0,
  room: 0.18,
};

const V8_AMERICAN: PulseRecipe = {
  banks: firingBanks(8, 'Americano'),
  turns: 2,
  quiet: 0.28,
  crowd: 0.42,
  uneven: 0.12,
  decay: 2.2,
  hiss: 0.12,
  highpass: 32,
  peaks: [
    [85, 0.9, 6],
    [230, 1.1, 5],
    [620, 1.2, 3],
    [1900, 1.15, -1],
  ],
  low: [520, 1200, 1700],
  drive: [0.28, 0.19, 0.35],
  lope: 0.19,
  room: 0.2,
};

/** Supercharged American V8, after the Dodge Hellcat / Demon: the same burble, with as much middle as bass. */
export const V8_HEMI: PulseRecipe = {
  ...V8_AMERICAN,
  decay: 2.7,
  peaks: [
    [95, 0.9, -3],
    [230, 1.1, 0],
    [640, 0.8, 11],
    [1700, 1, 7],
  ],
  low: [620, 1700, 2300],
};

/**
 * Four rotors, after the Mazda 787B (R26B). Fitted to the levels measured in recordings of the
 * car: hoarse and deep when warming up at 3000 rpm, a clean scream with long harmonics flat out.
 */
const ROTARY_4: PulseRecipe = {
  banks: [0, 1, 0, 1],
  turns: 1,
  quiet: 0.55,
  crowd: 0,
  uneven: 0.4,
  decay: 3,
  hiss: 0.15,
  highpass: 40,
  peaks: [
    [130, 1.4, 6],
    [620, 1, 2],
    [1300, 1.2, 5.5],
    [3100, 0.75, 8.5],
  ],
  low: [360, 2750, 6800],
  drive: [0.26, 0.2, 0.33],
  lope: 0.12,
  room: 0.2,
};

const recipes = new Map<string, PulseRecipe>();

function rotaryRecipe(cylinders: number): PulseRecipe {
  return {
    banks: Array.from({ length: cylinders }, (_, i) => i % 2),
    turns: 1,
    quiet: 0.62,
    crowd: 0.08,
    uneven: 0.26,
    decay: 3.3,
    hiss: 0.14,
    highpass: 42,
    peaks: [
      [142, 1.25, 5.5],
      [640, 1.0, 3],
      [1450, 1.15, 5.5],
      [2950, 0.8, 6.5],
    ],
    low: [400, 2500, 5600],
    drive: [0.25, 0.19, 0.32],
    lope: 0.16,
    room: 0.19,
  };
}

function twoStrokeRecipe(cylinders: number): PulseRecipe {
  return {
    banks: Array.from({ length: cylinders }, (_, i) => i % 2),
    turns: 1,
    quiet: 0.72,
    crowd: 0.06,
    uneven: 0.19,
    decay: 4.3,
    hiss: 0.17,
    highpass: 62,
    peaks: [
      [205, 0.95, 4],
      [760, 1.2, 5.5],
      [1780, 1.25, 6],
      [3400, 1.0, 3.5],
    ],
    low: [1050, 3000, 4100],
    drive: [0.26, 0.2, 0.34],
    lope: 0.14,
    room: 0.17,
  };
}

function inlineRecipe(cylinders: number): PulseRecipe {
  const isOdd = cylinders % 2 === 1;
  const isFive = cylinders === 5;
  const isSixPlus = cylinders >= 6;
  return {
    // Pair front/rear runners on I5/I6 so uneven runner lengths yield realistic half-order warble
    banks: Array.from({ length: cylinders }, (_, i) =>
      isFive ? (i % 2 === 1 ? 1 : 0) : isSixPlus ? (i >= Math.ceil(cylinders / 2) ? 1 : 0) : 0
    ),
    turns: 2,
    quiet: isFive ? 0.56 : 0.74,
    crowd: isFive ? 0.18 : 0.05,
    uneven: isOdd ? 0.18 : 0.11,
    decay: cylinders <= 3 ? 2.75 : isSixPlus ? 2.85 : 3.05,
    hiss: 0.11,
    highpass: cylinders <= 2 ? 28 : 36,
    peaks: [
      [cylinders <= 4 ? 112 : 138, 1.05, 5.0],
      [cylinders <= 4 ? 410 : 490, 1.1, 4.0],
      [cylinders <= 4 ? 1120 : 1360, 1.15, 4.5],
      [2350, 1.05, 2.0],
    ],
    low: cylinders <= 4 ? [620, 1950, 2600] : [680, 2150, 2750],
    drive: [0.23, 0.18, 0.31],
    lope: cylinders <= 3 ? 0.13 : 0.05,
    room: 0.18,
  };
}

function boxerRecipe(cylinders: number): PulseRecipe {
  const uel = cylinders <= 4;
  return {
    banks: Array.from({ length: cylinders }, (_, i) => i % 2),
    turns: 2,
    quiet: uel ? 0.42 : 0.64,
    crowd: uel ? 0.24 : 0.10,
    uneven: 0.14,
    decay: uel ? 2.45 : 2.85,
    hiss: 0.12,
    highpass: 32,
    peaks: [
      [90, 1.0, 6.5],
      [275, 1.1, 5.0],
      [760, 1.15, 4.0],
      [2050, 1.05, 1.0],
    ],
    low: [560, 1550, 2150],
    drive: [0.27, 0.19, 0.33],
    lope: uel ? 0.13 : 0.05,
    room: 0.19,
  };
}

function smallVRecipe(cylinders: number): PulseRecipe {
  return {
    banks: firingBanks(cylinders),
    turns: 2,
    quiet: 0.56,
    crowd: 0.14,
    uneven: 0.12,
    decay: 2.95,
    hiss: 0.12,
    highpass: 34,
    peaks: [
      [126, 1.05, 4.5],
      [430, 1.1, 5.0],
      [1180, 1.15, 4.5],
      [2500, 1.05, 2.5],
    ],
    low: [760, 2250, 2850],
    drive: [0.24, 0.18, 0.31],
    lope: 0.07,
    room: 0.18,
  };
}

function vrRecipe(cylinders: number): PulseRecipe {
  return {
    banks: Array.from({ length: cylinders }, (_, i) => (i % 3 === 0 ? 1 : 0)),
    turns: 2,
    quiet: 0.6,
    crowd: 0.16,
    uneven: 0.22,
    decay: 2.65,
    hiss: 0.13,
    highpass: 34,
    peaks: [
      [108, 1.1, 5.5],
      [355, 1.2, 6.0],
      [960, 1.25, 5.5],
      [2200, 1.0, 2.0],
    ],
    low: [680, 1920, 2550],
    drive: [0.26, 0.19, 0.32],
    lope: 0.1,
    room: 0.19,
  };
}

function wRecipe(cylinders: number): PulseRecipe {
  return {
    banks: Array.from({ length: cylinders }, (_, i) => i % 2),
    turns: 2,
    quiet: 0.72,
    crowd: 0.08,
    uneven: 0.11,
    decay: 3.0,
    hiss: 0.13,
    highpass: 34,
    peaks: [
      [122, 1.0, 4.5],
      [375, 1.1, 4.5],
      [1040, 1.15, 5.0],
      [2400, 1.05, 3.0],
    ],
    low: [780, 2350, 3000],
    drive: [0.25, 0.19, 0.32],
    lope: 0.05,
    room: 0.19,
  };
}

/** The realistic combustion pulse sound for every ICE engine architecture (never falls back to synth oscillators). */
export function pulseRecipe(
  format: string,
  cylinders: number,
  twoStroke: boolean,
  v8Sound?: V8Sound
): PulseRecipe {
  const count = Math.max(1, Math.round(cylinders));
  const fmt = format.toUpperCase();
  if (fmt === 'WANKEL') {
    if (count === 4) return ROTARY_4;
    const key = `WANKEL:${count}`;
    let recipe = recipes.get(key);
    if (!recipe) recipes.set(key, (recipe = rotaryRecipe(count)));
    return recipe;
  }
  if (twoStroke) {
    const key = `2T:${count}`;
    let recipe = recipes.get(key);
    if (!recipe) recipes.set(key, (recipe = twoStrokeRecipe(count)));
    return recipe;
  }
  if (fmt === 'V') {
    if (count === 8) return v8Sound === 'Americano' ? V8_AMERICAN : V8_EUROPEAN;
    const key = `V:${count}`;
    let recipe = recipes.get(key);
    if (!recipe) {
      recipe = count >= 10 ? highRevRecipe(count) : smallVRecipe(count);
      recipes.set(key, recipe);
    }
    return recipe;
  }
  if (fmt === 'B' || fmt === 'BOXER' || fmt === 'FLAT' || fmt === 'H') {
    const key = `BOXER:${count}`;
    let recipe = recipes.get(key);
    if (!recipe) recipes.set(key, (recipe = boxerRecipe(count)));
    return recipe;
  }
  if (fmt === 'VR') {
    const key = `VR:${count}`;
    let recipe = recipes.get(key);
    if (!recipe) recipes.set(key, (recipe = vrRecipe(count)));
    return recipe;
  }
  if (fmt === 'W') {
    const key = `W:${count}`;
    let recipe = recipes.get(key);
    if (!recipe) recipes.set(key, (recipe = wRecipe(count)));
    return recipe;
  }
  // Side-effect-only subtle displacement/junction warmth without affecting recipe caching
  const key = `I:${count}`;
  let recipe = recipes.get(key);
  if (!recipe) recipes.set(key, (recipe = inlineRecipe(count)));
  return recipe;
}

/**
 * 192 turns of an engine at 3000 rpm. Each combustion is a unique physical exhaust blowdown puff
 * with manifold runner reflections and subtle cycle-to-cycle turbulence so high RPMs never drone.
 */
export function buildPulseLoop(recipe: PulseRecipe, sampleRate: number): Float32Array<ArrayBuffer> {
  const { banks } = recipe;
  const cylinders = banks.length;
  const rnd = createRandom();
  const cycles = TURNS / recipe.turns;
  const cycle = ((60 * recipe.turns) / REF_RPM) * sampleRate;
  const n = Math.round(cycle * cycles);
  const out = new Float32Array(n);
  const gap = cycle / cylinders;

  const own = banks.map((bank, i) => {
    let since = 1;
    while (banks[(i - since + cylinders) % cylinders] !== bank) since++;
    return (1 + recipe.uneven * rnd()) * (1 + recipe.crowd * (since - 2)) * (bank ? recipe.quiet : 1);
  });
  const runnerRnd = createRandom();
  const runnerRefl = banks.map(() => runnerRnd() * 0.42);
  const runnerDecay = banks.map(() => 1 + runnerRnd() * 0.06);

  for (let i = 0; i < cycles * cylinders; i++) {
    const cIdx = i % cylinders;
    const amp = own[cIdx] * (1 + 0.1 * rnd());
    const at = Math.round(i * gap + gap * 0.025 * rnd());
    const dec = recipe.decay * runnerDecay[cIdx];
    const refl = runnerRefl[cIdx];
    let gas = 0;
    for (let k = 0; k < gap * 2.4; k++) {
      const x = k / gap;
      gas += 0.18 * (rnd() - gas);
      const primary = Math.cos(x * 2.38);
      const rarefaction = -0.24 * (1 - Math.exp(-x * 7)) * Math.sin(x * 1.55) * Math.exp(-x * dec * 0.78);
      const reflection = 0.18 * Math.cos(x * (4.6 + refl) + 0.5) * Math.exp(-x * (dec + 0.85));
      const blowdown = (1 - Math.exp(-x * 15)) * Math.exp(-x * dec) * (primary + reflection) + rarefaction;
      out[(at + k + n) % n] += amp * (blowdown + recipe.hiss * gas * Math.exp(-x * 3.4));
    }
  }
  return out;
}

export interface PulseVoice {
  /** Starts the loop of this engine, or mutes the voice with null. */
  use(recipe: PulseRecipe | null): void;
  /** `load` is the throttle 0-1, `rev` the share of the maximum rpm, `bright` 1 for the standard exhaust. */
  update(rpm: number, idleRpm: number, load: number, rev: number, bright: number): void;
}

/** Combustion pulses shaped through fixed manifold resonances and warm dyno-cell acoustics. */
export function createPulseVoice(ctx: AudioContext, output: AudioNode): PulseVoice {
  const filter = (type: BiquadFilterType, hz: number, q: number, db = 0) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.gain.value = db;
    return f;
  };
  const input = filter('highpass', 45, 0.7);
  const drive = ctx.createGain();
  drive.gain.value = 0.22;
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const v = i / 1024 - 1;
    curve[i] = Math.tanh(1.22 * v + 0.14 * v * v) - Math.tanh(0.14);
  }
  shaper.curve = curve;
  shaper.oversample = '4x';
  const peaks = [150, 480, 1250, 2700].map((hz) => filter('peaking', hz, 1));
  // Cascaded 2-stage lowpass (-24 dB/oct) models acoustic exhaust pipe & muffler rolloff without synth buzz
  const low = filter('lowpass', 900, 0.72);
  const low2 = filter('lowpass', 1200, 0.56);
  const level = ctx.createGain();
  level.gain.value = 0;
  const chain: AudioNode[] = [
    input,
    drive,
    shaper,
    ...peaks,
    low,
    low2,
    level,
    output,
  ];
  chain.reduce((from, to) => (from.connect(to), to));

  // Low-pass damped dyno-cell reflections (avoids broadband white-noise static hiss)
  const rnd = createRandom();
  const echo = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.2), ctx.sampleRate);
  const tail = echo.getChannelData(0);
  let lp = 0;
  const taps: Array<[number, number]> = [
    [0.0085, 0.42],
    [0.0195, -0.28],
    [0.036, 0.18],
  ];
  for (let i = 0; i < tail.length; i++) {
    lp += 0.14 * (rnd() - lp);
    tail[i] = lp * 0.45 * Math.exp(-i / (ctx.sampleRate * 0.05));
  }
  for (const [sec, g] of taps) {
    const idx = Math.round(sec * ctx.sampleRate);
    if (idx >= 0 && idx < tail.length) tail[idx] += g;
  }
  const room = ctx.createConvolver();
  room.buffer = echo;
  const wet = ctx.createGain();
  wet.gain.value = 0.18;
  low2.connect(room);
  room.connect(wet);
  wet.connect(level);

  let source: AudioBufferSourceNode | null = null;
  let current: PulseRecipe | null = null;
  let hunt = 0;

  return {
    use(recipe) {
      if (recipe === current) return;
      current = recipe;
      level.gain.setTargetAtTime(recipe ? 1 : 0, ctx.currentTime, 0.03);
      if (!recipe) return;
      input.frequency.value = recipe.highpass;
      wet.gain.value = recipe.room;
      recipe.peaks.forEach(([hz, q, db], i) => {
        peaks[i].frequency.value = hz;
        peaks[i].Q.value = q;
        if (i < 3) peaks[i].gain.value = db;
      });
      source?.stop();
      source?.disconnect();
      const data = buildPulseLoop(recipe, ctx.sampleRate);
      const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buffer.copyToChannel(data, 0);
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(input);
      source.start();
    },
    update(rpm, idleRpm, load, rev, bright) {
      if (!current) return;
      const now = ctx.currentTime;
      const { low: tone, drive: push } = current;
      hunt += 0.12 * (Math.random() * 2 - 1 - hunt);
      const lope = current.lope * hunt * Math.max(0, Math.min(1, 1 - (rpm - idleRpm) / 900));
      const wander = 1 + 0.0028 * Math.sin(now * 19.3) + lope;
      source?.playbackRate.setTargetAtTime(Math.max(0.05, rpm / REF_RPM) * wander, now, 0.018);
      drive.gain.setTargetAtTime(
        (push[0] + push[1] * rev + push[2] * load) * (0.85 + 0.35 * bright) * (1 + 1.6 * lope),
        now,
        0.05
      );
      peaks[3].gain.setTargetAtTime(Math.min(10.5, current.peaks[3][2] + 5.0 * (bright - 1)), now, 0.06);
      const cutHz = (tone[0] + tone[1] * rev + tone[2] * load) * bright;
      low.frequency.setTargetAtTime(cutHz, now, 0.045);
      low2.frequency.setTargetAtTime(Math.min(9200, cutHz * 1.45), now, 0.045);
    },
  };
}
