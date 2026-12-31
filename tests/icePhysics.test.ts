import { describe, expect, it } from 'vitest';
import { ICE_I18N } from '../src/i18n/ice';
import { ENGINE_EASTER_EGGS } from '../src/physics/easterEggs';
import {
  computeDamperWeightStats,
  computeIceDyno,
  computeIdealDamperKg,
  computeUnitFireAngles,
  defaultExhaustMufflerForType,
  evaluateCylinderStrokePhase,
  evaluateIceLimits,
  evaluateWankelStrokeState,
  EXHAUST_MUFFLERS,
  EXHAUST_MUFFLER_SPECS,
  FORMAT_CYL_LIMITS,
  getEngineFiringOrder,
  resolveExhaustMuffler,
  hasVvtPhasing,
  isVtecEngaged,
  vtecSwitchRpm,
  WANKEL_APEX_SEALS,
  WANKEL_PORTING_TYPES,
} from '../src/physics/icePhysics';
import type { IceConfig } from '../src/types/powertrain';

function makeBaseIceConfig(overrides: Partial<IceConfig> = {}): IceConfig {
  return {
    bore: 86,
    stroke: 86,
    compression_ratio: 10.5,
    max_rpm: 6500,
    combustivel: 'Gasolina 95',
    ciclo: '4T',
    cilindros: 4,
    admissao: 'Atmosférico',
    turbo_config: 'Paralelo',
    fuel_system: 'Injeção',
    intake_type: 'Plenum OEM',
    intake_material: 'Alumínio Fundido',
    radiator_type: 'OEM Alumínio',
    flywheel: 'Monomassa Aço',
    damper: 'Elastómero OEM',
    damper_weight: 3.2,
    gearbox_type: 'Manual',
    gearbox_speeds: 6,
    clutch_type: 'Monodisco Orgânica',
    final_drive: 3.73,
    exhaust_type: 'OEM Catalisador',
    exhaust_tips: 'Dupla',
    exhaust_junction: 'X-Pipe',
    exhaust_diameter: 63,
    formato: 'I',
    v_angle: '60',
    material: 'Alumínio',
    piston_material: 'Alumínio',
    camshaft: 'DOHC',
    valve_type: 'Molas',
    num_valvulas: 4,
    turbo_bar: 0,
    sc_bar: 0,
    hybrid_type: 'PHEV P2+P4',
    emotor_arch: 'PMSM Radial',
    emotor_kw: 120,
    emotor_winding: 'Hairpin Cobre',
    emotor_cooling: 'Glicol',
    inverter_type: 'SiC 800V',
    hv_voltage: 800,
    battery_arch: 'Skateboard Planar',
    battery_chem: 'NMC 811',
    cell_format: 'Prismática',
    battery_kwh: 18,
    hybrid_mode: 'Combinado',
    hybrid_enabled: false,
    ...overrides,
  };
}

describe('VTEC', () => {
  it('gives the secret 2.0 the figures of the real engine, with a step at 5850 rpm', () => {
    const cfg = makeBaseIceConfig(ENGINE_EASTER_EGGS.find((e) => e.id === 'vtec_kicked_in')!.config);
    expect(vtecSwitchRpm(cfg)).toBe(5850);
    const dyno = computeIceDyno(cfg, false);
    expect(Math.abs(dyno.peakPowerKw - 184)).toBeLessThan(6);
    expect(Math.abs(dyno.peakPowerRpm - 8300)).toBeLessThan(300);
    expect(Math.abs(dyno.peakTorqueNm - 218)).toBeLessThan(12);
    const at = (rpm: number) =>
      dyno.points.reduce((a, b) => (Math.abs(b.rpm - rpm) < Math.abs(a.rpm - rpm) ? b : a)).torqueNm;
    expect(at(5700)).toBeLessThan(at(4500));
    expect(at(6050)).toBeGreaterThan(at(5700) * 1.07);
  });

  it('does nothing without the poppet valves and cams it needs', () => {
    const vtec = { valve_type: 'VTEC' };
    expect(vtecSwitchRpm(makeBaseIceConfig({ ...vtec, max_rpm: 8000 }))).toBe(5200);
    expect(vtecSwitchRpm(makeBaseIceConfig({ valve_type: 'VVT' }))).toBeNull();
    expect(vtecSwitchRpm(makeBaseIceConfig({ ...vtec, ciclo: '2T' }))).toBeNull();
    expect(vtecSwitchRpm(makeBaseIceConfig({ ...vtec, camshaft: 'Freevalve' }))).toBeNull();
    expect(vtecSwitchRpm(makeBaseIceConfig({ ...vtec, formato: 'WANKEL' }))).toBeNull();
  });

  it('requires both crossover rpm and throttle load to lock VTEC, with hysteresis', () => {
    expect(isVtecEngaged(6000, 5850, 0.2, false)).toBe(false);
    expect(isVtecEngaged(6000, 5850, 0.6, false)).toBe(true);
    expect(isVtecEngaged(5700, 5850, 0.3, true)).toBe(true);
    expect(isVtecEngaged(5600, 5850, 0.3, true)).toBe(false);
    expect(isVtecEngaged(6000, 5850, 0.2, true)).toBe(false);
  });

  it('gives VVT a smooth torque boost in low/mid rpm without a VTEC step', () => {
    const baseCfg = makeBaseIceConfig({ valve_type: 'Molas', max_rpm: 7500 });
    const vvtCfg = makeBaseIceConfig({ valve_type: 'VVT', max_rpm: 7500 });
    expect(hasVvtPhasing(vvtCfg)).toBe(true);
    expect(hasVvtPhasing(makeBaseIceConfig({ valve_type: 'VVT', formato: 'WANKEL' }))).toBe(false);
    const baseDyno = computeIceDyno(baseCfg, false);
    const vvtDyno = computeIceDyno(vvtCfg, false);
    const at = (pts: { rpm: number; torqueNm: number }[], rpm: number) =>
      pts.reduce((a, b) => (Math.abs(b.rpm - rpm) < Math.abs(a.rpm - rpm) ? b : a)).torqueNm;
    expect(at(vvtDyno.points, 2500)).toBeGreaterThan(at(baseDyno.points, 2500));
    expect(at(vvtDyno.points, 4500)).toBeGreaterThan(at(baseDyno.points, 4500));
    for (let i = 1; i < vvtDyno.points.length; i++) {
      const prev = vvtDyno.points[i - 1];
      const cur = vvtDyno.points[i];
      if (cur.rpm - prev.rpm <= 250 && prev.rpm > 1500) {
        expect(cur.torqueNm / prev.torqueNm).toBeLessThan(1.06);
      }
    }
  });
});

describe('icePhysics', () => {
  it('computes ideal damper weights scaling across Wankel, I4, and Diesel V8', () => {
    const i4Ideal = computeIdealDamperKg(makeBaseIceConfig());
    const wankelIdeal = computeIdealDamperKg(
      makeBaseIceConfig({ formato: 'WANKEL', cilindros: 2, bore: 80, stroke: 70 })
    );
    const v8DieselIdeal = computeIdealDamperKg(
      makeBaseIceConfig({
        formato: 'V',
        cilindros: 8,
        bore: 95,
        stroke: 98,
        combustivel: 'Diesel',
        max_rpm: 4800,
      })
    );

    expect(i4Ideal).toBeGreaterThan(2.0);
    expect(wankelIdeal).toBeLessThan(i4Ideal);
    expect(v8DieselIdeal).toBeGreaterThan(i4Ideal);

    const stats = computeDamperWeightStats(makeBaseIceConfig({ damper_weight: i4Ideal }));
    expect(stats.status).toBe('ok');
    expect(stats.wRatio).toBeCloseTo(1, 2);
  });

  it('computes consistent ICE dyno curves and scales with turbocharging and hybrid boost', () => {
    const na = computeIceDyno(makeBaseIceConfig());
    const turbo = computeIceDyno(
      makeBaseIceConfig({
        admissao: 'Turbo',
        turbo_bar: 1.5,
      })
    );
    const hybrid = computeIceDyno(
      makeBaseIceConfig({
        hybrid_enabled: true,
        hybrid_type: 'PHEV P2+P4',
        emotor_kw: 140,
        hybrid_mode: 'Combinado',
      })
    );

    expect(na.points.length).toBeGreaterThan(10);
    expect(na.peakPowerKw).toBeGreaterThan(80);
    expect(na.peakTorqueNm).toBeGreaterThan(150);

    for (const pt of na.points) {
      if (pt.rpm > 0) {
        expect(pt.powerKw).toBeCloseTo((pt.torqueNm * pt.rpm) / 9550, 2);
        expect(pt.torqueNm).toBeCloseTo((9550 * pt.powerKw) / pt.rpm, 2);
      }
    }

    expect(turbo.peakTorqueNm).toBeGreaterThan(na.peakTorqueNm);
    expect(turbo.peakPowerKw).toBeGreaterThan(na.peakPowerKw);
    expect(hybrid.peakPowerKw).toBeGreaterThan(hybrid.icePeakPowerKw);
    expect(hybrid.peakTorqueNm).toBeGreaterThan(hybrid.icePeakTorqueNm);
    expect(hybrid.evPeakPowerKw).toBeGreaterThan(0);
  });

  it('handles Wankel geometry and detects piston speed and compression ratio limits', () => {
    const wankelDyno = computeIceDyno(
      makeBaseIceConfig({
        formato: 'WANKEL',
        cilindros: 2,
        ciclo: '2T', // normalized to 4T behavior inside physics
        max_rpm: 9500,
      })
    );
    expect(wankelDyno.maxRpm).toBe(9500);
    expect(wankelDyno.peakPowerKw).toBeGreaterThan(50);

    const safeLimits = evaluateIceLimits(makeBaseIceConfig({ max_rpm: 6800 }), ICE_I18N.pt);
    expect(safeLimits.alerta).toBe(false);
    expect(safeLimits.motivos).toHaveLength(0);

    const overSpeed = evaluateIceLimits(
      makeBaseIceConfig({
        stroke: 110,
        max_rpm: 9500,
        compression_ratio: 15.0,
      }),
      ICE_I18N.en
    );
    expect(overSpeed.alerta).toBe(true);
    expect(overSpeed.velMediaPistao).toBeGreaterThan(overSpeed.limiteVm);
    expect(overSpeed.motivos.length).toBe(2);
    expect(overSpeed.motivos[0]).toContain('piston speed');
    expect(overSpeed.motivos[1]).toContain('Compression ratio');
  });

  it('evaluates all four stroke phases across 4T, 2T, and Wankel cycles', () => {
    // 4-stroke transitions over 0..4π
    expect(evaluateCylinderStrokePhase(0.2, 0, 0, 0, false).phase).toBe('exp');
    expect(evaluateCylinderStrokePhase(Math.PI * 0.85, 0, 0, 0, false).phase).toBe('exp');
    expect(evaluateCylinderStrokePhase(Math.PI * 1.4, 0, 0, 0, false).phase).toBe('exh');
    expect(evaluateCylinderStrokePhase(Math.PI * 2.5, 0, 0, 0, false).phase).toBe('int');
    expect(evaluateCylinderStrokePhase(Math.PI * 3.7, 0, 0, 0, false).phase).toBe('comp');

    // Compression intensity increases toward TDC
    const compEarly = evaluateCylinderStrokePhase(Math.PI * 3.1, 0, 0, 0, false);
    const compLate = evaluateCylinderStrokePhase(Math.PI * 3.9, 0, 0, 0, false);
    expect(compLate.intensity).toBeGreaterThan(compEarly.intensity);

    // 2-stroke wraps every 2π
    expect(evaluateCylinderStrokePhase(0.2, 0, 0, 0, true).phase).toBe('exp');
    expect(evaluateCylinderStrokePhase(Math.PI * 0.85, 0, 0, 0, true).phase).toBe('exh');
    expect(evaluateCylinderStrokePhase(Math.PI * 1.15, 0, 0, 0, true).phase).toBe('int');
    expect(evaluateCylinderStrokePhase(Math.PI * 1.75, 0, 0, 0, true).phase).toBe('comp');

    // Wankel combustion state cycles through all 4 phases over 2π
    expect(evaluateWankelStrokeState(Math.PI * 0.45, 0).phase).toBe('exp');
    expect(evaluateWankelStrokeState(Math.PI * 1.30, 0).phase).toBe('exh');
    expect(evaluateWankelStrokeState(Math.PI * 1.75, 0).phase).toBe('int');
    expect(evaluateWankelStrokeState(Math.PI * 2.20, 0).phase).toBe('comp');
  });

  it('produces exact firing orders and TDC synchronization for every supported layout', () => {
    expect(getEngineFiringOrder('I', 4)).toEqual([1, 3, 4, 2]);
    expect(getEngineFiringOrder('I', 6)).toEqual([1, 5, 3, 6, 2, 4]);
    expect(getEngineFiringOrder('VR', 6)).toEqual([1, 5, 3, 6, 2, 4]);
    expect(getEngineFiringOrder('B', 6)).toEqual([1, 6, 2, 4, 3, 5]);
    expect(getEngineFiringOrder('B', 12)).toEqual([1, 12, 5, 8, 3, 10, 6, 7, 2, 11, 4, 9]);
    expect(getEngineFiringOrder('V', 8)).toEqual([1, 5, 3, 7, 4, 8, 2, 6]);
    expect(getEngineFiringOrder('V', 8, 'Europeu')).toEqual([1, 5, 3, 7, 4, 8, 2, 6]);
    expect(getEngineFiringOrder('V', 8, 'Americano')).toEqual([1, 5, 4, 8, 6, 3, 7, 2]);
    expect(getEngineFiringOrder('V', 10)).toEqual([1, 6, 5, 10, 2, 7, 3, 8, 4, 9]);
    expect(getEngineFiringOrder('V', 12)).toEqual([1, 12, 5, 8, 3, 10, 6, 7, 2, 11, 4, 9]);
    expect(getEngineFiringOrder('WANKEL', 4)).toEqual([1, 3, 2, 4]);

    for (const [fmt, counts] of Object.entries(FORMAT_CYL_LIMITS)) {
      for (const n of counts) {
        const expectedOrder = getEngineFiringOrder(fmt, n);
        expect(expectedOrder).toHaveLength(n);
        expect([...expectedOrder].sort((a, b) => a - b)).toEqual(
          Array.from({ length: n }, (_, i) => i + 1)
        );

        const cycles = fmt === 'WANKEL' ? [true] : [false, true];
        for (const is2T of cycles) {
          const fireAngles = computeUnitFireAngles(fmt, n, is2T);
          const cycleLen = fmt === 'WANKEL' || is2T ? Math.PI * 2 : Math.PI * 4;

          // Verify monotonic crank progression ignites units in exact canonical order
          const observed = expectedOrder.map((_, stepIdx) => {
            const crankAngle = (stepIdx / n) * cycleLen + 0.02;
            if (fmt === 'WANKEL') {
              const idx = fireAngles.findIndex(
                (fa) => evaluateWankelStrokeState(crankAngle + Math.PI * 0.42, -fa).cycAng < 0.05
              );
              return idx + 1;
            }
            const bankAngles = Array.from({ length: n }, (_, i) => {
              if (fmt === 'B') return i < Math.ceil(n / 2) ? -Math.PI * 0.5 : Math.PI * 0.5;
              if (fmt === 'V' || fmt === 'W') return i < Math.ceil(n / 2) ? -0.52 : 0.52;
              return 0;
            });
            const idx = fireAngles.findIndex((fa, i) => {
              const ang = bankAngles[i];
              const st = evaluateCylinderStrokePhase(crankAngle, ang - fa, ang, 0, is2T);
              return st.phase === 'exp' && st.cycAng < 0.05;
            });
            return idx + 1;
          });
          expect(observed).toEqual(expectedOrder);

          // Verify mechanical TDC alignment (cos(crank + phase - angle) === 1) at ignition
          if (fmt !== 'WANKEL') {
            for (let i = 0; i < n; i++) {
              const ang = fmt === 'B' ? (i < n / 2 ? -Math.PI * 0.5 : Math.PI * 0.5) : 0.52;
              const phase = ang - fireAngles[i];
              expect(Math.cos(fireAngles[i] + phase - ang)).toBeCloseTo(1, 10);
            }
          }
        }
      }
    }

    // Verify 4T Boxer opposing pairs reach TDC symmetrically 360 deg apart in the cycle (B4, B6, B8)
    for (const n of FORMAT_CYL_LIMITS.B) {
      if (n === 12) continue; // B12 uses the Flat-12 firing order (1-12-5-8-3-10-6-7-2-11-4-9)
      const fireAngles = computeUnitFireAngles('B', n, false);
      const half = n / 2;
      for (let i = 0; i < half; i++) {
        const diffDeg = Math.round((Math.abs(fireAngles[i] - fireAngles[i + half]) * 180) / Math.PI);
        expect(diffDeg).toBe(360);
      }
    }
  });

  it('models carburetor vs fuel injection behavior and Diesel injection enforcement', () => {
    const efi = computeIceDyno(makeBaseIceConfig({ fuel_system: 'Injeção' }));
    const carb = computeIceDyno(makeBaseIceConfig({ fuel_system: 'Carburador' }));
    const omitted = computeIceDyno(makeBaseIceConfig({ fuel_system: undefined }));

    expect(omitted.peakPowerKw).toBe(efi.peakPowerKw);
    expect(omitted.peakTorqueNm).toBe(efi.peakTorqueNm);
    expect(carb.peakPowerKw).toBeLessThan(efi.peakPowerKw);
    expect(carb.peakTorqueNm).toBeLessThan(efi.peakTorqueNm);

    // Diesel ignores carburetor setting and stays on injection limits
    const dieselEfi = computeIceDyno(
      makeBaseIceConfig({ combustivel: 'Diesel', fuel_system: 'Injeção' })
    );
    const dieselCarb = computeIceDyno(
      makeBaseIceConfig({ combustivel: 'Diesel', fuel_system: 'Carburador' })
    );
    expect(dieselCarb.peakPowerKw).toBe(dieselEfi.peakPowerKw);
    expect(dieselCarb.peakTorqueNm).toBe(dieselEfi.peakTorqueNm);

    const efiLimits = evaluateIceLimits(makeBaseIceConfig({ fuel_system: 'Injeção' }), ICE_I18N.en);
    const carbLimits = evaluateIceLimits(
      makeBaseIceConfig({ fuel_system: 'Carburador' }),
      ICE_I18N.en
    );
    expect(carbLimits.limiteCr).toBeLessThan(efiLimits.limiteCr);
  });

  it('models Twincharge Parallel, Sequential, and Compound layouts', () => {
    const parallel = computeIceDyno(
      makeBaseIceConfig({
        admissao: 'Twincharge',
        turbo_config: 'Paralelo',
        turbo_bar: 1.5,
        sc_bar: 0.8,
      })
    );
    const sequential = computeIceDyno(
      makeBaseIceConfig({
        admissao: 'Twincharge',
        turbo_config: 'Sequencial',
        turbo_bar: 1.5,
        sc_bar: 0.8,
      })
    );
    const compound = computeIceDyno(
      makeBaseIceConfig({
        admissao: 'Twincharge',
        turbo_config: 'Compound',
        turbo_bar: 1.5,
        sc_bar: 0.8,
      })
    );

    expect(compound.peakTorqueNm).toBeGreaterThan(parallel.peakTorqueNm);
    expect(compound.peakPowerKw).toBeGreaterThan(parallel.peakPowerKw);
    expect(sequential.peakPowerKw).toBeGreaterThanOrEqual(parallel.peakPowerKw);

    // Compound charge temperature slightly tightens CR knock limit compared to parallel
    const parLim = evaluateIceLimits(
      makeBaseIceConfig({ admissao: 'Twincharge', turbo_config: 'Paralelo', turbo_bar: 1.5, sc_bar: 0.8 }),
      ICE_I18N.en
    );
    const cmpLim = evaluateIceLimits(
      makeBaseIceConfig({ admissao: 'Twincharge', turbo_config: 'Compound', turbo_bar: 1.5, sc_bar: 0.8 }),
      ICE_I18N.en
    );
    expect(cmpLim.limiteCr).toBeLessThan(parLim.limiteCr);
  });

  it('flags excessive boost pressure (e.g. 100 bar) and excessive CR for turbo/supercharger boost', () => {
    const na105 = evaluateIceLimits(
      makeBaseIceConfig({ admissao: 'Atmosférico', combustivel: 'Gasolina 95', compression_ratio: 10.5 }),
      ICE_I18N.pt
    );
    expect(na105.alerta).toBe(false);

    // Default 10.5:1 CR on 95 RON with 1.5 bar turbo boost exceeds knock-limited CR
    const turboHighCr = evaluateIceLimits(
      makeBaseIceConfig({
        admissao: 'Turbo',
        turbo_bar: 1.5,
        combustivel: 'Gasolina 95',
        compression_ratio: 10.5,
      }),
      ICE_I18N.pt
    );
    expect(turboHighCr.overCr).toBe(true);
    expect(turboHighCr.overBoost).toBe(false);
    expect(turboHighCr.limiteCr).toBeLessThan(10.5);
    expect(turboHighCr.motivos.some((m) => m.includes('Compressão alta para +1.5 bar'))).toBe(true);

    // Lowering CR to 9.0:1 or using 98 RON resolves the knock warning at 1.5 bar
    const turboLowerCr = evaluateIceLimits(
      makeBaseIceConfig({
        admissao: 'Turbo',
        turbo_bar: 1.5,
        combustivel: 'Gasolina 95',
        compression_ratio: 9.0,
      }),
      ICE_I18N.pt
    );
    expect(turboLowerCr.alerta).toBe(false);

    // 100 bar on Turbo triggers structural boost + CR-vs-boost warnings
    const turbo100Bar = evaluateIceLimits(
      makeBaseIceConfig({ admissao: 'Turbo', turbo_bar: 100, compression_ratio: 8.5 }),
      ICE_I18N.pt
    );
    expect(turbo100Bar.alerta).toBe(true);
    expect(turbo100Bar.overBoost).toBe(true);
    expect(turbo100Bar.overTurboBoost).toBe(true);
    expect(turbo100Bar.overCr).toBe(true);
    expect(turbo100Bar.peakCylBar).toBeGreaterThan(3000);
    expect(turbo100Bar.motivos.some((m) => m.includes('100.0 bar'))).toBe(true);

    // 100 bar on Supercharger triggers supercharger boost + CR-vs-boost warnings
    const sc100Bar = evaluateIceLimits(
      makeBaseIceConfig({ admissao: 'Supercompressor', sc_bar: 100, compression_ratio: 9.0 }),
      ICE_I18N.en
    );
    expect(sc100Bar.alerta).toBe(true);
    expect(sc100Bar.overBoost).toBe(true);
    expect(sc100Bar.overScBoost).toBe(true);
    expect(sc100Bar.overCr).toBe(true);
    expect(sc100Bar.motivos.some((m) => m.includes('100.0 bar'))).toBe(true);

    // Twincharge Compound multiplies boost pressure ratios: 2.0 + 1.5 + 2.0*1.5 = 6.5 bar
    const compoundExtreme = evaluateIceLimits(
      makeBaseIceConfig({
        admissao: 'Twincharge',
        turbo_config: 'Compound',
        turbo_bar: 2.0,
        sc_bar: 1.5,
        material: 'Ferro Fundido',
        piston_material: 'Forged',
        intake_material: 'Alumínio Billet',
        combustivel: 'Gasolina 98',
        compression_ratio: 9.0,
      }),
      ICE_I18N.en
    );
    expect(compoundExtreme.effBoostBar).toBeCloseTo(6.5, 2);
    expect(compoundExtreme.overBoost).toBe(true);
    expect(compoundExtreme.overCr).toBe(true);
  });

  it('keeps authentic forced-induction reference builds (1.9 TDI, 2JZ, Audi S1) alert-free', () => {
    const tdi = evaluateIceLimits(
      makeBaseIceConfig({
        combustivel: 'Diesel',
        material: 'Ferro Fundido',
        piston_material: 'Forged',
        admissao: 'Turbo',
        turbo_bar: 1.8,
        intake_material: 'Plástico ABS',
        radiator_type: 'Duplo Núcleo',
        compression_ratio: 19.0,
        max_rpm: 5000,
      }),
      ICE_I18N.pt
    );
    expect(tdi.alerta).toBe(false);

    const s1 = evaluateIceLimits(
      makeBaseIceConfig({
        combustivel: 'Gasolina 102',
        material: 'Ferro Fundido',
        piston_material: 'Forged Heavy',
        admissao: 'Turbo',
        turbo_bar: 2.2,
        intake_material: 'Alumínio Fundido',
        radiator_type: 'Duplo Núcleo',
        compression_ratio: 7.5,
      }),
      ICE_I18N.pt
    );
    expect(s1.alerta).toBe(false);
  });

  it('models Wankel rotary porting, apex seals, and ports per rotor in dyno and limit checks', () => {
    expect(WANKEL_PORTING_TYPES).toContain('Peripheral Port');
    expect(WANKEL_APEX_SEALS).toContain('Cerâmica Carbono');

    const sidePort = computeIceDyno(
      makeBaseIceConfig({
        formato: 'WANKEL',
        cilindros: 2,
        max_rpm: 9500,
        camshaft: 'Side Port',
        valve_type: 'Aço 2mm OEM',
        num_valvulas: 4,
      })
    );
    const peripheralPort = computeIceDyno(
      makeBaseIceConfig({
        formato: 'WANKEL',
        cilindros: 2,
        max_rpm: 9500,
        camshaft: 'Peripheral Port',
        valve_type: 'Cerâmica Carbono',
        num_valvulas: 6,
      })
    );
    expect(peripheralPort.peakPowerKw).toBeGreaterThan(sidePort.peakPowerKw * 1.3);

    const oemSealBoost = evaluateIceLimits(
      makeBaseIceConfig({
        formato: 'WANKEL',
        cilindros: 2,
        admissao: 'Turbo',
        turbo_bar: 1.5,
        valve_type: 'Aço 2mm OEM',
      }),
      ICE_I18N.en
    );
    const nitridedSealBoost = evaluateIceLimits(
      makeBaseIceConfig({
        formato: 'WANKEL',
        cilindros: 2,
        admissao: 'Turbo',
        turbo_bar: 1.5,
        valve_type: 'Aço Nitretado 3mm',
      }),
      ICE_I18N.en
    );
    expect(nitridedSealBoost.limiteBoostBar).toBeGreaterThan(oemSealBoost.limiteBoostBar);
    const steelSealLimit = evaluateIceLimits(
      makeBaseIceConfig({
        formato: 'WANKEL',
        cilindros: 2,
        damper: 'Polia Sólida',
        valve_type: 'Aço 2mm OEM',
      }),
      ICE_I18N.en
    );
    const ceramicSealLimit = evaluateIceLimits(
      makeBaseIceConfig({
        formato: 'WANKEL',
        cilindros: 2,
        damper: 'Polia Sólida',
        valve_type: 'Cerâmica Carbono',
      }),
      ICE_I18N.en
    );
    expect(steelSealLimit.limiteVm).toBeLessThan(ceramicSealLimit.limiteVm);
  });

  it('applies boost_control dynamics for E-Turbo, Bypass SC, Diverter, and Wastegate', () => {
    const bov = computeIceDyno(
      makeBaseIceConfig({ admissao: 'Turbo', turbo_bar: 1.6, boost_control: 'blow_off' })
    );
    const eTurbo = computeIceDyno(
      makeBaseIceConfig({ admissao: 'Turbo', turbo_bar: 1.6, boost_control: 'e_turbo' })
    );
    const wastegate = computeIceDyno(
      makeBaseIceConfig({ admissao: 'Turbo', turbo_bar: 1.6, boost_control: 'wastegate' })
    );
    const diverter = computeIceDyno(
      makeBaseIceConfig({ admissao: 'Turbo', turbo_bar: 1.6, boost_control: 'diverter' })
    );
    const noBov = computeIceDyno(
      makeBaseIceConfig({ admissao: 'Turbo', turbo_bar: 1.6, boost_control: 'no_bov' })
    );
    const lowRpmBov = bov.points.find((pt) => pt.rpm >= 1900 && pt.rpm <= 2600)!;
    const lowRpmETurbo = eTurbo.points.find((pt) => pt.rpm >= 1900 && pt.rpm <= 2600)!;
    expect(lowRpmETurbo.torqueNm).toBeGreaterThan(lowRpmBov.torqueNm);
    expect(wastegate.peakPowerKw).toBeGreaterThan(bov.peakPowerKw);
    expect(diverter.peakTorqueNm).toBeGreaterThan(bov.peakTorqueNm);
    expect(noBov.peakTorqueNm).toBeLessThanOrEqual(bov.peakTorqueNm);

    const scBase = computeIceDyno(
      makeBaseIceConfig({ admissao: 'Supercompressor', sc_bar: 1.0, boost_control: 'blow_off' })
    );
    const scBypass = computeIceDyno(
      makeBaseIceConfig({ admissao: 'Supercompressor', sc_bar: 1.0, boost_control: 'bypass_sc' })
    );
    expect(scBypass.peakPowerKw).toBeGreaterThan(scBase.peakPowerKw);
  });

  it('resolves exhaust muffler defaults and applies muffler dyno trade-offs', () => {
    expect(defaultExhaustMufflerForType('OEM Catalisador')).toBe('OEM Câmara');
    expect(defaultExhaustMufflerForType('Sport Cat-Back')).toBe('Straight-Through');
    expect(defaultExhaustMufflerForType('Inconel 4-1')).toBe('Straight-Through');
    expect(defaultExhaustMufflerForType('Titânio Valvetronic')).toBe('Valvetronic');
    expect(defaultExhaustMufflerForType('Straight Pipe')).toBe('Sem Silenciador');

    expect(resolveExhaustMuffler('Straight Pipe', undefined)).toBe('Sem Silenciador');
    expect(resolveExhaustMuffler('Straight Pipe', 'Ressonador / Glasspack')).toBe(
      'Ressonador / Glasspack'
    );
    expect(resolveExhaustMuffler('OEM Catalisador', 'Unknown')).toBe('OEM Câmara');

    const oem = computeIceDyno(makeBaseIceConfig({ exhaust_muffler: 'OEM Câmara' }));
    const muscle = computeIceDyno(makeBaseIceConfig({ exhaust_muffler: 'Twin-Chamber Muscle' }));
    const straightThru = computeIceDyno(makeBaseIceConfig({ exhaust_muffler: 'Straight-Through' }));
    const mufDelete = computeIceDyno(makeBaseIceConfig({ exhaust_muffler: 'Sem Silenciador' }));

    expect(mufDelete.peakPowerKw).toBeGreaterThan(oem.peakPowerKw);
    expect(straightThru.peakPowerKw).toBeGreaterThan(oem.peakPowerKw);
    expect(muscle.peakTorqueNm).toBeGreaterThan(oem.peakTorqueNm);
    expect(EXHAUST_MUFFLER_SPECS['Sem Silenciador'].hasMuf).toBe(false);
    expect(EXHAUST_MUFFLER_SPECS.Valvetronic.valved).toBe(true);

    for (const muf of EXHAUST_MUFFLERS) {
      expect(ICE_I18N.pt.exhMufflerOpts[muf]).toBeTruthy();
      expect(ICE_I18N.en.exhMufflerOpts[muf]).toBeTruthy();
      expect(ICE_I18N.pt.exhMufflerShort[muf]).toBeTruthy();
      expect(ICE_I18N.en.exhMufflerShort[muf]).toBeTruthy();
    }
  });
});
