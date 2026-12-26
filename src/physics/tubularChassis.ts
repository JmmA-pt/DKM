import type { ChassisConfig, IceConfig } from '../types/powertrain';

export interface EngineEnvelope {
  frontMm: number; backMm: number;     // ahead of / behind the crank centre, engine without gearbox
  upMm: number; downMm: number;        // above / below the crank line
  halfWidthMm: number;                 // block, heads, manifolds, one-sided turbos up to 395
  tailMm: number;                      // crank centre to gearbox tail
  turbo: { x0Mm: number; x1Mm: number; halfWidthMm: number } | null; // only the zone that sticks out past 395 mm
}
export interface TubularLayout {
  kind: 'front' | 'mid';
  turned: boolean;                     // engine_position === 'rear': gearbox points forward
  engine: EngineEnvelope | null;       // null: electric
  wheelbaseMm: number; lengthMm: number;
  engineXMm: number;                   // crank centre, frame mm
  bayMm: [number, number];             // engine bay between the axles
  cabinMm: [number, number];           // firewall/front hoop to main hoop
  tailMm: number;                      // the frame must reach at least this far back (frame mm)
  floorMm: number;                     // lower rails, below the crank line (negative)
}

const MM = (2700 / 3.1) * (4 / 15);    // frame mm per unit of the 3D engine model
const P2_HYBRIDS = ['HEV Paralelo P2', 'HEV Power-Split', 'PHEV P2+P4', 'Hypercar MGU-K+H'];

export function isTubular(cfg: Pick<ChassisConfig, 'frame_type'>): boolean {
  return cfg.frame_type === 'tubular_spaceframe' || cfg.frame_type === 'tubular_mid';
}

const num = (v: unknown, fallback: number) => (Number(v) || fallback);
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

// Closed formulas fitted to the measured 3D models of iceViewer (same scales and clamps as there).
export function engineEnvelopeOf(ice: Partial<IceConfig>, hybrid: boolean): EngineEnvelope {
  const f = ice.formato && ['I', 'V', 'W', 'VR', 'B', 'WANKEL'].includes(ice.formato) ? ice.formato : 'I';
  const rotary = f === 'WANKEL';
  const n = clamp(Math.round(num(ice.cilindros, rotary ? 2 : 4)), 1, rotary ? 4 : 16);
  const bore = num(ice.bore, 86);
  const stroke = num(ice.stroke, 86);
  const bs = clamp(bore / 86, 0.72, 1.32);
  const ss = clamp(stroke / 86, 0.72, 1.32);
  const big = Math.max(0, bs - 1);
  const adm = ice.admissao;
  const sc = adm === 'Supercompressor';
  const twin = adm === 'Twincharge';
  const turbo = adm === 'Turbo' || adm === 'Biturbo' || adm === 'Quad Turbo' || twin;
  const short = turbo || ice.intake_type === 'ITBs' || ice.intake_type === 'Velocity Stacks';
  const pick = (t: number, bi: number, quad: number, tw: number) =>
    adm === 'Turbo' ? t : adm === 'Biturbo' ? bi : adm === 'Quad Turbo' ? quad : tw;

  let front: number, back: number, up: number, down: number, half: number, tail: number;
  let zone: EngineEnvelope['turbo'] = null;

  if (rotary) {
    const size = clamp((bore + stroke) / 172, 0.75, 1.26);
    front = Math.max(size * (102 * n + 127), size * 102 * n + 112) + 3 + (sc || twin ? 6 : 0);
    back = Math.max(size * (102 * n + 51), 140) + 6 + (sc ? 184 : 0);
    up = 379 * size + (sc || twin ? 43 : 0);
    down = 382 * size;
    half = 38 + 266 * size;
    tail = 102 * size * n + 605 + 37 * size;
    if (turbo) {
      const x = pick(0, 164 + 40 * (n - 2), 217 + 66.5 * (n - 2), 0);
      zone = {
        x0Mm: -(x || pick(98, 0, 0, 67)),
        x1Mm: x || pick(67, 0, 0, 85),
        halfWidthMm: pick(437, 424, 406, 431),
      };
    }
  } else {
    const inline = f === 'I' || f === 'VR';
    const cols = Math.ceil(n / 2);
    const len = inline
      ? Math.max(0.85, n * (f === 'I' ? 2.38 : 1.9) * 0.15 * bs + 0.135 * bs)
      : Math.max(0.88, cols * (f === 'B' ? 2.45 : f === 'W' ? 1.9 : 2.4) * 0.15 * bs + 0.165 * bs);
    const hl = len * MM;               // half length of the block
    tail = hl + 584;

    if (inline) {
      const k = f === 'I' ? 5 : 4;
      front = hl + (short || sc ? 135 : Math.max(136, 198 - k * bs * n) + 3);
      back = hl + (sc ? 173 : k * bs * n + 6);
      up = 191 + 200 * ss + 40 * (bs - 1) + (sc || twin ? 86 : 0);
      down = 115 + 47 * ss;
      half = f === 'I' ? 282 + 88 * (bs - 1) : 327 + 133 * (bs - 1);
      if (turbo && f === 'I') half = pick(383, 372, 351, 379) + 88 * (bs - 1);
      if (turbo && f === 'VR') {
        zone = {
          x0Mm: -pick(118, 253, 356, 30),
          x1Mm: pick(42, 250, 312, 97),
          halfWidthMm: pick(430, 419, 398, 425),
        };
      }
    } else {
      const k = f === 'W' ? 4 : 5;
      front = hl + (sc || twin ? 75 : 65);
      back = hl + (sc ? 178 : short ? (f === 'B' ? 94 : k * bs * cols + 3) : 198 - k * bs * cols);
      if (f === 'B') {
        up = Math.max(279, 97 + 180 * ss) + 50 * big + (sc || twin ? 43 : 0);
        down = 194.5 + 90 * (bs - 1) + (turbo ? 14 : 0);
        half = 185 + 200 * ss + 50 * big;
      } else {
        up = 173 + 172 * ss + 70 * big + (sc || twin ? 42 : turbo ? (f === 'W' ? -5 : -26) : 0);
        down = 112.5 + 46 * ss;
        // Manifolds: the widest part of V and W blocks
        if (f === 'W') half = 373 + (bs - 1) * (bs < 1 ? 165 : 250);
        else if (ice.v_angle === '90') half = 370 + (bs - 1) * (bs < 1 ? 160 : 195);
        else {
          const manifold = 240 + 84 * ss + 25 * big;
          half = manifold > 330 ? manifold : 145 + 100 * ss + 100 * big;
        }
        if (turbo) {
          const quad = adm === 'Quad Turbo';
          zone = {
            x0Mm: quad ? -(0.46 * hl + 70) : -pick(95, 110, 0, 89),
            x1Mm: quad ? hl + 214 + 50 * big : pick(265, 225, 0, 253),
            halfWidthMm: pick(532, 520, 504, 522) + 31 * (bs - 1),
          };
        }
      }
    }
  }

  // Gearbox length follows addGearboxModel
  const gearbox = ice.gearbox_type;
  const speeds = clamp(Math.round(num(ice.gearbox_speeds, 6)), 4, 9);
  const multi = gearbox === 'Multi-Embraiagem' || ice.clutch_type === 'Multi-Embraiagem';
  const gearboxExtra =
    (gearbox === 'E-CVT' ? 28 : (speeds - 6) * 24.4) +
    (multi ? (clamp(Math.round(num(ice.clutch_count, 3)), 3, 6) - 2) * 10.2 : 0) +
    (ice.flywheel === 'Dupla Massa' ? 7 : 0);
  const hyb = hybrid && ice.hybrid_enabled !== false ? ice.hybrid_type || 'PHEV P2+P4' : null;
  if (!hyb || hyb === 'MHEV 48V') tail += gearboxExtra;
  else if (P2_HYBRIDS.includes(hyb)) tail += gearboxExtra + 126;
  else tail -= 23; // range extender: no gearbox, only the generator

  return { frontMm: front, backMm: back, upMm: up, downMm: down, halfWidthMm: half, tailMm: tail, turbo: zone };
}

const up10 = (v: number) => Math.ceil(v / 10 - 1e-9) * 10;

export function layoutTubular(cfg: ChassisConfig, ice: Partial<IceConfig> | null | undefined, hybrid = false): TubularLayout {
  const pos = cfg.engine_position;
  const kind = pos === 'front' ? 'front' : 'mid';
  const turned = pos === 'rear';
  const e = ice ? engineEnvelopeOf(ice, hybrid) : null;
  let wb = cfg.wheelbase_mm;
  const grow = (min: number) => { if (min > wb) wb = up10(min); };
  let x: number;
  let bay: [number, number];

  if (kind === 'front') {
    if (e) {
      x = Math.max(e.frontMm - 230, 0.6 * e.frontMm, e.turbo ? 250 - e.turbo.x0Mm : 0);
      bay = [0, x + e.backMm + 60];
      grow(bay[1] + 1150);
    } else {
      bay = [0, 620];
      x = 310;
    }
  } else if (!e) {
    bay = [wb - 620, wb];
    x = wb - 310;
  } else if (turned) {
    grow(1030 - e.backMm + e.tailMm); // keeps the gearbox nose behind the cabin
    x = wb + 100 + e.backMm;
    bay = [Math.min(x - e.tailMm - 80, wb - 300), wb];
  } else {
    grow(1050 + 60 + e.frontMm + e.backMm + 120);
    x = wb - 120 - e.backMm;
    if (pos === 'mid') x = Math.min(x, Math.max(1110 + e.frontMm, wb - 200 - e.tailMm));
    bay = [x - e.frontMm - 60, wb];
  }

  const cabin: [number, number] = kind === 'front'
    ? [bay[1], Math.min(wb - 130, bay[1] + 1500)]
    : [Math.max(clamp(bay[0] - 1050, 80, 260), bay[0] - 1500), bay[0]];

  let tail = wb + (kind === 'front' ? 560 : 520);
  if (e && kind === 'mid') tail = Math.max(tail, turned ? x + e.frontMm + 90 : x + e.tailMm + 130);

  // Overhangs are drawn symmetric, so a longer tail takes the same off the nose side
  const length = cfg.vehicle_length_mm ?? cfg.wheelbase_mm + 1920;
  const grown = length + (wb - cfg.wheelbase_mm);
  const lengthMm = Math.max(grown, Math.min(6800, up10(wb + 2 * (tail - wb))));

  return {
    kind, turned, engine: e, wheelbaseMm: wb, lengthMm,
    engineXMm: x, bayMm: bay, cabinMm: cabin, tailMm: tail,
    // Just under the sump; a turned engine also has its exhaust down there
    floorMm: -((e?.downMm ?? 155) + (turned ? 80 : 35)),
  };
}

/** The config as built: wheelbase and length grown to hold the engine. Other frames come back unchanged (same object). Idempotent. */
export function fitChassisToEngine(cfg: ChassisConfig, ice: Partial<IceConfig> | null | undefined, hybrid = false): ChassisConfig {
  if (!isTubular(cfg) || !ice) return cfg;
  const layout = layoutTubular(cfg, ice, hybrid);
  const length = cfg.vehicle_length_mm ?? cfg.wheelbase_mm + 1920;
  if (layout.wheelbaseMm === cfg.wheelbase_mm && layout.lengthMm === length) return cfg;
  return { ...cfg, wheelbase_mm: layout.wheelbaseMm, vehicle_length_mm: layout.lengthMm };
}
