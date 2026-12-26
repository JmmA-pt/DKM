import { describe, expect, it } from 'vitest';
import { CHASSIS_FRAME_TYPE_SPECS, sanitizeChassisConfig } from '../src/physics/chassisPhysics';
import { ENGINE_EASTER_EGGS } from '../src/physics/easterEggs';
import { SECRET_CHASSIS } from '../src/physics/secretChassis';
import { DEFAULT_ICE_SAMPLE } from '../src/physics/trackPresets';
import { engineEnvelopeOf, fitChassisToEngine, layoutTubular } from '../src/physics/tubularChassis';
import type { ChassisConfig, EnginePosition, IceConfig } from '../src/types/powertrain';

// Measured on the 3D models (mm from the crank centre):
// format, cylinders, bore, stroke, V angle, aspiration, intake, gearbox, speeds, front, back, up, down, half width, tail
type Row = [string, number, number, number, string, string, string, string, number, number, number, number, number, number, number];
const MEASURED: Row[] = [
  ['I', 3, 70, 66, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 414, 242, 335, 150, 265, 809],
  ['I', 4, 86, 81, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 541, 386, 378, 158, 281, 944],
  ['I', 6, 145, 137, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 856, 741, 466, 176, 309, 1280],
  ['I', 12, 86, 81, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 1165, 1090, 378, 158, 281, 1608],
  ['I', 16, 100, 95, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 1714, 1677, 417, 166, 296, 2162],
  ['V', 2, 86, 81, '60', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 268, 392, 334, 154, 238, 785],
  ['V', 8, 86, 81, '60', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 437, 550, 334, 154, 238, 954],
  ['V', 12, 100, 95, '60', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 692, 790, 373, 161, 333, 1209],
  ['V', 16, 145, 137, '60', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 998, 1078, 421, 171, 358, 1515],
  ['VR', 4, 86, 81, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 478, 315, 378, 158, 327, 877],
  ['VR', 6, 145, 137, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 732, 601, 466, 176, 369, 1147],
  ['W', 8, 70, 66, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 310, 432, 298, 145, 337, 828],
  ['W', 16, 86, 81, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 632, 734, 334, 154, 367, 1149],
  ['B', 4, 86, 81, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 273, 396, 279, 194, 373, 790],
  ['B', 12, 145, 137, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 791, 883, 346, 223, 462, 1308],
  ['WANKEL', 1, 70, 66, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 192, 139, 299, 301, 240, 713],
  ['WANKEL', 2, 86, 81, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 321, 247, 367, 370, 286, 836],
  ['WANKEL', 4, 145, 137, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 6, 672, 576, 476, 480, 373, 1161],
  ['I', 4, 86, 84, '90', 'Turbo', 'Plenum OEM', 'Manual', 6, 497, 386, 385, 160, 383, 944],
  ['I', 6, 86, 84, '90', 'Supercompressor', 'Plenum OEM', 'Manual', 6, 663, 701, 471, 160, 269, 1110],
  ['I', 5, 86, 84, '90', 'Twincharge', 'Plenum OEM', 'Manual', 6, 580, 474, 471, 160, 379, 1027],
  ['V', 6, 86, 84, '90', 'Turbo', 'Plenum OEM', 'Manual', 6, 353, 304, 314, 155, 370, 870],
  ['V', 8, 86, 84, '90', 'Supercompressor', 'Plenum OEM', 'Manual', 6, 447, 549, 382, 155, 370, 954],
  ['B', 6, 86, 84, '90', 'Turbo', 'Plenum OEM', 'Manual', 6, 358, 387, 273, 208, 380, 876],
  ['WANKEL', 2, 86, 84, '90', 'Supercompressor', 'Plenum OEM', 'Manual', 6, 332, 436, 417, 377, 291, 841],
  ['WANKEL', 4, 86, 84, '90', 'Turbo', 'Plenum OEM', 'Manual', 6, 527, 452, 374, 377, 291, 1041],
  ['V', 8, 90, 85, '90', 'Atmosférico', 'Plenum OEM', 'Manual', 4, 454, 567, 343, 156, 373, 923],
  ['V', 8, 90, 85, '90', 'Atmosférico', 'Plenum OEM', 'DCT', 9, 454, 567, 343, 156, 373, 1045],
  ['V', 8, 90, 85, '90', 'Atmosférico', 'Plenum OEM', 'E-CVT', 6, 454, 567, 343, 156, 373, 999],
  ['V', 6, 86, 86, '60', 'Atmosférico', 'ITBs', 'Manual', 6, 353, 304, 343, 156, 244, 870],
];

const engine = (formato: string, cilindros: number, bore = 86, stroke = 86): Partial<IceConfig> => ({
  formato, cilindros, bore, stroke, v_angle: '60', admissao: 'Atmosférico',
});

const chassis = (engine_position: EnginePosition, wheelbase_mm = 2700): ChassisConfig =>
  sanitizeChassisConfig({
    frame_type: 'tubular_spaceframe', engine_position, wheelbase_mm, vehicle_length_mm: wheelbase_mm + 1920,
  });

describe('engine envelope', () => {
  it('covers the measured 3D models without much slack', () => {
    for (const [formato, cilindros, bore, stroke, v_angle, admissao, intake_type, gearbox_type, gearbox_speeds, ...mm] of MEASURED) {
      const e = engineEnvelopeOf(
        { formato, cilindros, bore, stroke, v_angle, admissao, intake_type, gearbox_type, gearbox_speeds },
        false
      );
      const got = [e.frontMm, e.backMm, e.upMm, e.downMm, e.halfWidthMm, e.tailMm];
      const slack = [15, 15, 25, 25, 25, 15];
      got.forEach((v, i) => {
        const msg = `${formato}${cilindros} ${bore} ${admissao} ${gearbox_type}${gearbox_speeds} #${i}: ${v} vs ${mm[i]}`;
        expect(v - mm[i], msg).toBeGreaterThanOrEqual(-0.6);
        expect(v - mm[i], msg).toBeLessThanOrEqual(slack[i] + 0.6);
      });
    }
  });

  it('reports the turbo zone only past 395 mm', () => {
    const turbo = (formato: string, admissao: string, cilindros = 8) =>
      engineEnvelopeOf({ ...engine(formato, cilindros), v_angle: '90', admissao }, false).turbo;
    expect(turbo('I', 'Turbo', 4)).toBeNull();
    expect(turbo('B', 'Biturbo', 4)).toBeNull();
    expect(turbo('V', 'Atmosférico')).toBeNull();
    const measured = [
      [turbo('V', 'Turbo'), -94, 264, 530],
      [turbo('V', 'Biturbo'), -109, 224, 517],
      [turbo('V', 'Twincharge'), -88, 252, 519],
      [turbo('V', 'Quad Turbo'), -240, 586, 501],
      [turbo('W', 'Quad Turbo', 16), -330, 781, 501],
      [turbo('VR', 'Turbo', 6), -117, 41, 429],
      [turbo('WANKEL', 'Quad Turbo', 4), -349, 346, 405],
    ] as const;
    for (const [zone, x0, x1, half] of measured) {
      for (const slack of [x0 - zone!.x0Mm, zone!.x1Mm - x1, zone!.halfWidthMm - half]) {
        expect(slack).toBeGreaterThanOrEqual(0);
        expect(slack).toBeLessThanOrEqual(30);
      }
    }
  });

  it('shifts only the tail for hybrids and survives junk values', () => {
    const base = engineEnvelopeOf(engine('I', 4), false);
    const tail = (hybrid_type: string) => engineEnvelopeOf({ ...engine('I', 4), hybrid_type }, true).tailMm;
    expect(tail('MHEV 48V')).toBe(base.tailMm);
    expect(tail('PHEV P2+P4') - base.tailMm).toBeCloseTo(126);
    expect(Math.abs(tail('EREV Série') - 921)).toBeLessThanOrEqual(15);
    const junk = engineEnvelopeOf({ formato: '?', cilindros: 'x', bore: NaN } as unknown as IceConfig, false);
    expect(junk).toEqual(engineEnvelopeOf({ formato: 'I', cilindros: 4 }, false));
    expect(engineEnvelopeOf(engine('I', 99), false)).toEqual(engineEnvelopeOf(engine('I', 16), false));
  });
});

describe('tubular layout', () => {
  const v16 = engine('V', 16, 95);

  it('grows the wheelbase around a V16', () => {
    const front = layoutTubular(chassis('front'), v16);
    expect(front.wheelbaseMm).toBeGreaterThanOrEqual(2770);
    expect(front.wheelbaseMm).toBeLessThanOrEqual(2800);
    const midRear = layoutTubular(chassis('mid_rear'), v16);
    expect(midRear.wheelbaseMm).toBeGreaterThanOrEqual(3020);
    expect(midRear.wheelbaseMm).toBeLessThanOrEqual(3050);
  });

  it('keeps the bay, cabin and tail consistent in every position', () => {
    for (const pos of ['front', 'mid', 'mid_rear', 'rear'] as const) {
      const l = layoutTubular(chassis(pos), v16);
      const e = l.engine!;
      expect(l.kind, pos).toBe(pos === 'front' ? 'front' : 'mid');
      expect(l.turned, pos).toBe(pos === 'rear');
      expect(l.cabinMm[1] - l.cabinMm[0], pos).toBeGreaterThanOrEqual(900);
      expect(l.cabinMm[1] - l.cabinMm[0], pos).toBeLessThanOrEqual(1500);
      // turned engines point the gearbox forward and the crank pulley back
      if (pos === 'front') expect(l.engineXMm + e.backMm).toBeLessThanOrEqual(l.cabinMm[0]);
      else expect(l.engineXMm - (l.turned ? e.tailMm : e.frontMm), pos).toBeGreaterThanOrEqual(l.cabinMm[1]);
      if (pos !== 'front') expect(l.tailMm, pos).toBeGreaterThanOrEqual(l.engineXMm + (l.turned ? e.frontMm : e.tailMm));
      // the symmetric overhang of the body reaches past the frame tail
      expect((l.lengthMm + l.wheelbaseMm) / 2, pos).toBeGreaterThanOrEqual(l.tailMm);
    }
  });

  it('fits once and leaves small engines alone', () => {
    for (const pos of ['front', 'mid', 'mid_rear', 'rear'] as const) {
      const fitted = fitChassisToEngine(chassis(pos), v16);
      expect(fitChassisToEngine(fitted, v16), pos).toBe(fitted);
      expect(sanitizeChassisConfig(fitted), pos).toEqual(fitted);
    }
    for (const pos of ['front', 'mid_rear'] as const) {
      const cfg = chassis(pos);
      expect(fitChassisToEngine(cfg, engine('I', 4)), pos).toBe(cfg);
      expect(fitChassisToEngine(cfg, null), pos).toBe(cfg);
    }
    const other = { ...chassis('front'), frame_type: 'monocoque_tub' as const };
    expect(fitChassisToEngine(other, v16)).toBe(other);
  });

  it('gives electric cars a plain bay', () => {
    expect(layoutTubular(chassis('front'), null)).toMatchObject({ engine: null, bayMm: [0, 620], engineXMm: 310, wheelbaseMm: 2700 });
    expect(layoutTubular(chassis('mid'), undefined)).toMatchObject({ bayMm: [2080, 2700], engineXMm: 2390 });
  });
});

describe('tubular frame types', () => {
  it('is one frame, whatever the engine position', () => {
    for (const engine_position of ['front', 'mid', 'mid_rear', 'rear'] as const) {
      for (const frame_type of Object.keys(CHASSIS_FRAME_TYPE_SPECS) as ChassisConfig['frame_type'][]) {
        expect(sanitizeChassisConfig({ frame_type, engine_position })).toMatchObject({ frame_type, engine_position });
      }
      // names from before the tubular frames became one, in saved cars
      for (const old of ['tubular_mid', 'spaceframe_honeycomb']) {
        const cfg = sanitizeChassisConfig({ frame_type: old as ChassisConfig['frame_type'], engine_position });
        expect(cfg).toMatchObject({ frame_type: 'tubular_spaceframe', engine_position });
      }
    }
  });

  it('is worn by the one secret car that has it, unstretched', () => {
    const tubular = Object.keys(SECRET_CHASSIS).filter((id) => SECRET_CHASSIS[id].frame_type === 'tubular_spaceframe');
    expect(tubular).toEqual(['crimson_twelve_head']);
    for (const id of tubular) {
      const cfg = { ...DEFAULT_ICE_SAMPLE, ...ENGINE_EASTER_EGGS.find((e) => e.id === id)!.config } as IceConfig;
      const car = SECRET_CHASSIS[id];
      expect(fitChassisToEngine(car, cfg), id).toBe(car);
    }
  });
});
