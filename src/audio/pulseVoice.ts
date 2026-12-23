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
  /** Turns of the crank in which all of them fire: 2 for a 4-stroke, 1 for a rotary. */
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
const firingBanks = (cylinders: number, _v8Sound?: V8Sound) =>
  getEngineFiringOrder('V', cylinders).map((c) => (c > cylinders / 2 ? 1 : 0));

/** V10 and up. */
function highRevRecipe(cylinders: number): PulseRecipe {
  return {
    banks: firingBanks(cylinders),
    turns: 2,
    quiet: 0.6,
    crowd: 0,
    uneven: 0.07,
    decay: 3.2,
    hiss: 0.16,
    highpass: 45,
    peaks: [
      [150, 0.9, 3],
      [480, 1.1, 4],
      [1250, 1.3, 6],
      [2700, 1.2, 4],
    ],
    low: [900, 2600, 3000],
    drive: [0.22, 0.18, 0.3],
    lope: 0,
    room: 0.22,
  };
}

const V8_EUROPEAN: PulseRecipe = {
  banks: [0, 1, 0, 1, 0, 1, 0, 1],
  turns: 2,
  quiet: 0.6,
  crowd: 0,
  uneven: 0.07,
  decay: 3.4,
  hiss: 0.16,
  highpass: 32,
  peaks: [
    [170, 0.9, 2],
    [560, 1.1, 4],
    [1450, 1.3, 7],
    [3000, 1.2, 5],
  ],
  low: [900, 2900, 3200],
  drive: [0.24, 0.16, 0.3],
  lope: 0,
  room: 0.22,
};

const V8_AMERICAN: PulseRecipe = {
  banks: [0, 1, 0, 0, 1, 1, 1, 0],
  turns: 2,
  quiet: 0.28,
  crowd: 0.42,
  uneven: 0.12,
  decay: 2.2,
  hiss: 0.14,
  highpass: 32,
  peaks: [
    [85, 0.9, 6],
    [230, 1.1, 5],
    [620, 1.2, 3],
    [1900, 1.2, -1],
  ],
  low: [520, 1200, 1700],
  drive: [0.288, 0.192, 0.36],
  lope: 0.2,
  room: 0.24,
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
  hiss: 0.2,
  highpass: 40,
  peaks: [
    [130, 1.4, 6],
    [620, 1, 2],
    [1300, 1.2, 6],
    [3300, 0.7, 11],
  ],
  low: [350, 2800, 7400],
  drive: [0.26, 0.2, 0.34],
  lope: 0.12,
  room: 0.24,
};

const recipes = new Map<string, PulseRecipe>();

function rotaryRecipe(cylinders: number): PulseRecipe {
  return {
    banks: Array.from({ length: cylinders }, (_, i) => i % 2),
    turns: 1,
    quiet: 0.65,
    crowd: 0,
    uneven: 0.22,
    decay: 3.4,
    hiss: 0.2,
    highpass: 45,
    peaks: [
      [150, 1.3, 5],
      [680, 1.0, 3],
      [1500, 1.2, 6],
      [3200, 0.8, 9],
    ],
    low: [420, 2600, 6200],
    drive: [0.24, 0.18, 0.32],
    lope: 0.1,
    room: 0.22,
  };
}

function twoStrokeRecipe(cylinders: number): PulseRecipe {
  return {
    banks: Array.from({ length: cylinders }, (_, i) => i % 2),
    turns: 1,
    quiet: 0.75,
    crowd: 0,
    uneven: 0.16,
    decay: 4.4,
    hiss: 0.24,
    highpass: 65,
    peaks: [
      [210, 0.9, 4],
      [780, 1.2, 6],
      [1850, 1.3, 7],
      [3600, 1.0, 4],
    ],
    low: [1100, 3200, 4400],
    drive: [0.26, 0.2, 0.34],
    lope: 0.14,
    room: 0.2,
  };
}

function inlineRecipe(cylinders: number): PulseRecipe {
  const isOdd = cylinders % 2 === 1;
  return {
    banks: Array.from({ length: cylinders }, () => 0),
    turns: 2,
    quiet: 0.7,
    crowd: 0,
    uneven: isOdd ? 0.16 : 0.09,
    decay: cylinders <= 3 ? 2.8 : 3.2,
    hiss: 0.15,
    highpass: cylinders <= 2 ? 28 : 38,
    peaks: [
      [cylinders <= 4 ? 115 : 145, 1.0, 4],
      [420, 1.1, 4],
      [1150, 1.2, 5],
      [2500, 1.1, 3],
    ],
    low: [750, 2200, 2800],
    drive: [0.22, 0.18, 0.3],
    lope: cylinders <= 3 ? 0.12 : 0.04,
    room: 0.22,
  };
}

function boxerRecipe(cylinders: number): PulseRecipe {
  return {
    banks: Array.from({ length: cylinders }, (_, i) => i % 2),
    turns: 2,
    quiet: 0.45,
    crowd: 0.18,
    uneven: 0.12,
    decay: 2.6,
    hiss: 0.15,
    highpass: 34,
    peaks: [
      [95, 1.0, 6],
      [290, 1.1, 5],
      [780, 1.2, 4],
      [2100, 1.1, 1],
    ],
    low: [620, 1600, 2200],
    drive: [0.26, 0.18, 0.32],
    lope: 0.12,
    room: 0.23,
  };
}

function smallVRecipe(cylinders: number): PulseRecipe {
  return {
    banks: firingBanks(cylinders),
    turns: 2,
    quiet: 0.58,
    crowd: 0.12,
    uneven: 0.11,
    decay: 3.0,
    hiss: 0.16,
    highpass: 36,
    peaks: [
      [130, 1.0, 4],
      [440, 1.1, 5],
      [1200, 1.2, 5],
      [2600, 1.1, 3],
    ],
    low: [800, 2300, 2900],
    drive: [0.24, 0.18, 0.3],
    lope: 0.06,
    room: 0.22,
  };
}

function vrRecipe(cylinders: number): PulseRecipe {
  return {
    banks: Array.from({ length: cylinders }, (_, i) => (i % 3 === 0 ? 1 : 0)),
    turns: 2,
    quiet: 0.62,
    crowd: 0.14,
    uneven: 0.22,
    decay: 2.7,
    hiss: 0.16,
    highpass: 34,
    peaks: [
      [110, 1.1, 5],
      [360, 1.2, 6],
      [980, 1.3, 6],
      [2250, 1.0, 2],
    ],
    low: [700, 1950, 2600],
    drive: [0.26, 0.19, 0.32],
    lope: 0.1,
    room: 0.23,
  };
}

function wRecipe(cylinders: number): PulseRecipe {
  return {
    banks: Array.from({ length: cylinders }, (_, i) => i % 2),
    turns: 2,
    quiet: 0.72,
    crowd: 0.08,
    uneven: 0.1,
    decay: 3.1,
    hiss: 0.15,
    highpass: 36,
    peaks: [
      [125, 1.0, 4],
      [380, 1.1, 4],
      [1050, 1.2, 5],
      [2450, 1.1, 4],
    ],
    low: [820, 2400, 3100],
    drive: [0.25, 0.19, 0.31],
    lope: 0.05,
    room: 0.23,
  };
}

/** The pulse sound of an engine. */
export function pulseRecipe(
  format: string,
  cylinders: number,
  twoStroke: boolean,
  v8Sound?: V8Sound
): PulseRecipe | null {
  const count = Math.max(1, Math.round(cylinders));
  if (format === 'WANKEL') {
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
  if (format === 'V') {
    if (count === 8) return v8Sound === 'Americano' ? V8_AMERICAN : V8_EUROPEAN;
    const key = `V:${count}`;
    let recipe = recipes.get(key);
    if (!recipe) {
      recipe = count >= 10 ? highRevRecipe(count) : smallVRecipe(count);
      recipes.set(key, recipe);
    }
    return recipe;
  }
  if (format === 'BOXER' || format === 'FLAT' || format === 'H') {
    const key = `BOXER:${count}`;
    let recipe = recipes.get(key);
    if (!recipe) recipes.set(key, (recipe = boxerRecipe(count)));
    return recipe;
  }
  if (format === 'VR') {
    const key = `VR:${count}`;
    let recipe = recipes.get(key);
    if (!recipe) recipes.set(key, (recipe = vrRecipe(count)));
    return recipe;
  }
  if (format === 'W') {
    const key = `W:${count}`;
    let recipe = recipes.get(key);
    if (!recipe) recipes.set(key, (recipe = wRecipe(count)));
    return recipe;
  }
  const key = `I:${count}`;
  let recipe = recipes.get(key);
  if (!recipe) recipes.set(key, (recipe = inlineRecipe(count)));
  return recipe;
}

/**
 * 192 turns of an engine at 3000 rpm. Each combustion is a pulse of its own, slightly
 * different from the last, and the banks differ, which gives the low orders of real engines.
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
  for (let i = 0; i < cycles * cylinders; i++) {
    const amp = own[i % cylinders] * (1 + 0.09 * rnd());
    const at = Math.round(i * gap + gap * 0.02 * rnd());
    let hiss = 0;
    for (let k = 0; k < gap * 2.4; k++) {
      const x = k / gap;
      hiss += 0.35 * (rnd() - hiss);
      const pulse = (1 - Math.exp(-x * 14)) * Math.exp(-x * recipe.decay) * Math.cos(x * 2.4);
      out[(at + k + n) % n] += amp * (pulse + recipe.hiss * hiss * Math.exp(-x * 4));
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

/** Combustion pulses through the fixed resonances of the exhaust and a small room. */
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
    curve[i] = Math.tanh(1.6 * (i / 1024 - 1) + 0.18) - Math.tanh(0.18);
  }
  shaper.curve = curve;
  shaper.oversample = '4x';
  const peaks = [150, 480, 1250, 2700].map((hz) => filter('peaking', hz, 1));
  const low = filter('lowpass', 900, 0.6);
  const level = ctx.createGain();
  level.gain.value = 0;
  const chain: AudioNode[] = [
    input,
    drive,
    shaper,
    ...peaks,
    low,
    level,
    output,
  ];
  chain.reduce((from, to) => (from.connect(to), to));

  const rnd = createRandom();
  const echo = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.22), ctx.sampleRate);
  const tail = echo.getChannelData(0);
  for (let i = 0; i < tail.length; i++) tail[i] = rnd() * Math.exp(-i / (ctx.sampleRate * 0.045));
  const room = ctx.createConvolver();
  room.buffer = echo;
  const wet = ctx.createGain();
  wet.gain.value = 0.22;
  low.connect(room);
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
      const wander = 1 + 0.004 * (Math.random() * 2 - 1) + lope;
      source?.playbackRate.setTargetAtTime(Math.max(0.05, rpm / REF_RPM) * wander, now, 0.018);
      drive.gain.setTargetAtTime((push[0] + push[1] * rev + push[2] * load) * bright * (1 + 2 * lope), now, 0.06);
      peaks[3].gain.setTargetAtTime(current.peaks[3][2] + 10 * (bright - 1), now, 0.06);
      low.frequency.setTargetAtTime((tone[0] + tone[1] * rev + tone[2] * load) * bright, now, 0.06);
    },
  };
}
