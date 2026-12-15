import { describe, expect, it } from 'vitest';
import { EV_I18N } from '../src/i18n/ev';
import {
  computeEvDyno,
  computeIdealRotorKg,
  computeRotorMassStats,
  evaluateEvLimits,
} from '../src/physics/evPhysics';
import type { EvConfig } from '../src/types/powertrain';

function makeBaseEvConfig(overrides: Partial<EvConfig> = {}): EvConfig {
  return {
    topology: 'Single',
    motor_type: 'PMSM',
    stator_diam: 220,
    stack_len: 160,
    poles: 8,
    winding: 'Hairpin Cobre',
    housing_mat: 'Alumínio A356',
    rotor_type: 'Neodímio N52 (V-Shape)',
    cooling: 'Glicol (Camisa Água)',
    bearing_type: 'Cerâmica Si3N4',
    field_weakening: 'Equilibrado',
    regen_mode: 'One-Pedal Alta (180 kW)',
    rotor_mass: 12,
    voltage: 800,
    inverter: 'SiC Dual',
    current_limit: 650,
    battery_chem: 'NMC 811',
    battery_kwh: 85,
    cell_format: 'Prismática',
    pack_arch: '800V Skateboard',
    drive_mode: 'Normal',
    max_rpm: 15000,
    gearbox_type: 'Redutor 1V Direto',
    gearbox_speeds: '1',
    diff_type: 'Diferencial Aberto',
    final_drive: 8.5,
    ...overrides,
  };
}

describe('evPhysics', () => {
  it('computes ideal rotor mass and flags overweight rotors', () => {
    const pmsmKg = computeIdealRotorKg(makeBaseEvConfig());
    const axialKg = computeIdealRotorKg(makeBaseEvConfig({ motor_type: 'Axial Flux' }));
    const inductionKg = computeIdealRotorKg(makeBaseEvConfig({ motor_type: 'Induction AC' }));

    expect(pmsmKg).toBeGreaterThan(2);
    expect(axialKg).toBeLessThan(pmsmKg);
    expect(inductionKg).toBeGreaterThan(pmsmKg);

    const okStats = computeRotorMassStats(makeBaseEvConfig({ rotor_mass: pmsmKg }));
    expect(okStats.status).toBe('ok');

    const heavyStats = computeRotorMassStats(makeBaseEvConfig({ rotor_mass: pmsmKg * 2.5 }));
    expect(heavyStats.status).toBe('alert');
    expect(heavyStats.tipStressPenalty).toBeGreaterThan(0);
  });

  it('computes EV dyno torque/power ceilings across topologies and regen modes', () => {
    const single = computeEvDyno(makeBaseEvConfig({ topology: 'Single' }));
    const quad = computeEvDyno(makeBaseEvConfig({ topology: 'Quad', drive_mode: 'Ludicrous' }));
    const noRegen = computeEvDyno(makeBaseEvConfig({ regen_mode: 'Desligada' }));

    expect(single.points).toHaveLength(51);
    expect(single.baseRpm).toBeGreaterThan(0);
    expect(single.baseRpm).toBeLessThan(single.maxRpm);
    expect(single.regenKw).toBe(180);
    expect(noRegen.regenKw).toBe(0);

    expect(quad.peakTorqueNm).toBeGreaterThan(single.peakTorqueNm);
    expect(quad.peakPowerKw).toBeGreaterThan(single.peakPowerKw);

    for (const pt of single.points) {
      if (pt.rpm > 0) {
        expect(pt.powerKw).toBeCloseTo((pt.torqueNm * pt.rpm) / 9550, 1);
        expect(pt.torqueNm).toBeCloseTo((9550 * pt.powerKw) / pt.rpm, 1);
      }
    }
  });

  it('detects tip-speed, back-EMF, and thermal warnings on extreme EV configurations', () => {
    const safeCfg = makeBaseEvConfig({ max_rpm: 14000, cooling: 'Glicol (Camisa Água)' });
    const safeDyno = computeEvDyno(safeCfg);
    const safeEval = evaluateEvLimits(safeCfg, safeDyno.peakPowerKw, EV_I18N.en);
    expect(safeEval.alerta).toBe(false);
    expect(safeEval.motivos).toHaveLength(0);

    const extremeCfg = makeBaseEvConfig({
      stator_diam: 360,
      max_rpm: 28000,
      voltage: 400,
      cooling: 'Ar (Aletas)',
      bearing_type: 'Aço Padrão',
      rotor_type: 'Rotor Bobinado (EESM)',
    });
    const extremeEval = evaluateEvLimits(extremeCfg, 320, EV_I18N.en);
    expect(extremeEval.alerta).toBe(true);
    expect(extremeEval.motivos).toHaveLength(3);
    expect(extremeEval.motivos[0]).toContain('tip speed');
    expect(extremeEval.motivos[1]).toContain('back-EMF');
    expect(extremeEval.motivos[2]).toContain('Thermal overload');
  });
});
