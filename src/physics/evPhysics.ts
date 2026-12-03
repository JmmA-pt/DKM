import type { EvTranslations } from '../i18n/ev';
import type { DynoPoint, EvConfig, RotorMassStats } from '../types/powertrain';
import { smoothstep } from './units';

export const TOPOLOGY_UNIT_COUNTS: Record<string, number> = {
  Single: 1,
  Dual: 2,
  Tri: 3,
  Quad: 4,
  'In-Wheel': 4,
};

export function computeIdealRotorKg(params: Partial<EvConfig>): number {
  const dM = Math.max(0.1, Math.min(1.0, (Number(params.stator_diam) || 240) / 1000.0));
  const lM = Math.max(0.03, Math.min(1.0, (Number(params.stack_len) || 165) / 1000.0));
  const cylVolRatio = (dM * dM * lM) / (0.24 * 0.24 * 0.165);
  const mTypeMult: Record<string, number> = {
    PMSM: 1.0,
    'Induction AC': 1.18,
    'Axial Flux': 0.62,
    SynRM: 0.94,
  };
  const rTypeMult: Record<string, number> = {
    'Neodímio N52 (V-Shape)': 1.0,
    'Halbach Array': 0.96,
    'Gaiola de Cobre': 1.12,
    'Rotor Bobinado (EESM)': 1.05,
    'Manga Carbono (Alta RPM)': 0.84,
  };
  const maxR = Math.max(3000, Number(params.max_rpm) || 16000);
  const rpmMult = Math.max(0.68, Math.min(1.18, 1.05 - (maxR - 14000) * 0.000018));
  const rawIdeal =
    14.5 *
    Math.pow(Math.max(0.18, cylVolRatio), 0.78) *
    (mTypeMult[params.motor_type ?? 'PMSM'] || 1.0) *
    (rTypeMult[params.rotor_type ?? 'Neodímio N52 (V-Shape)'] || 1.0) *
    rpmMult;
  return Math.round(Math.max(1.0, Math.min(500.0, rawIdeal)) * 2.0) / 2.0;
}

export function computeRotorMassStats(params: Partial<EvConfig>): RotorMassStats {
  const idealKg = computeIdealRotorKg(params);
  const rawM = Number(params.rotor_mass);
  const rotorMass =
    Number.isFinite(rawM) && rawM > 0 ? Math.max(1.0, Math.min(500.0, rawM)) : idealKg;
  const mRatio = rotorMass / Math.max(1.0, idealKg);
  const mInertia =
    rotorMass >= idealKg
      ? 1.0 + (rotorMass - idealKg) * 0.042
      : Math.max(0.62, 1.0 - (1.0 - mRatio) * 0.3);
  const tipStressPenalty =
    mRatio > 1.5
      ? Math.min(35.0, (mRatio - 1.5) * 18.0)
      : mRatio >= 0.8 && mRatio <= 1.25
        ? -5.0
        : 0.0;
  let status: 'ok' | 'warn' | 'alert' = 'ok';
  if (mRatio < 0.72) status = mRatio < 0.48 ? 'alert' : 'warn';
  else if (mRatio > 1.45) status = mRatio > 2.2 ? 'alert' : 'warn';
  return { idealKg, rotorMass, mRatio, mInertia, tipStressPenalty, status };
}

export interface EvDynoComputation {
  points: DynoPoint[];
  peakPowerKw: number;
  peakPowerRpm: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  baseRpm: number;
  effPct: number;
  regenKw: number;
  rotInertia: number;
  inertiaFactor: number;
  maxRpm: number;
  rotorIdealKg: number;
}

export function computeEvDyno(params: EvConfig): EvDynoComputation {
  const topoMultMap: Record<string, { units: number; tqScale: number; pwrBus: number }> = {
    Single: { units: 1, tqScale: 1.0, pwrBus: 1.0 },
    Dual: { units: 2, tqScale: 1.88, pwrBus: 1.65 },
    Tri: { units: 3, tqScale: 2.7, pwrBus: 2.25 },
    Quad: { units: 4, tqScale: 3.45, pwrBus: 2.8 },
    'In-Wheel': { units: 4, tqScale: 3.15, pwrBus: 2.4 },
  };
  const topoMult = topoMultMap[params.topology] || { units: 1, tqScale: 1.0, pwrBus: 1.0 };

  const mTypeMap: Record<
    string,
    { tq: number; eff: number; fwKeep: number; lowSlip: number }
  > = {
    PMSM: { tq: 1.0, eff: 0.962, fwKeep: 0.94, lowSlip: 1.0 },
    'Induction AC': { tq: 0.88, eff: 0.928, fwKeep: 0.88, lowSlip: 0.88 },
    'Axial Flux': { tq: 1.24, eff: 0.968, fwKeep: 0.91, lowSlip: 1.0 },
    SynRM: { tq: 0.92, eff: 0.945, fwKeep: 0.86, lowSlip: 0.96 },
  };
  const mType = mTypeMap[params.motor_type] || mTypeMap.PMSM;

  const rotorMap: Record<string, { tq: number; eff: number }> = {
    'Neodímio N52 (V-Shape)': { tq: 1.02, eff: 1.0 },
    'Halbach Array': { tq: 1.12, eff: 1.01 },
    'Gaiola de Cobre': { tq: 0.9, eff: 0.97 },
    'Rotor Bobinado (EESM)': { tq: 0.95, eff: 0.985 },
    'Manga Carbono (Alta RPM)': { tq: 1.08, eff: 1.01 },
  };
  const rotor = rotorMap[params.rotor_type] || rotorMap['Neodímio N52 (V-Shape)'];

  const windingMap: Record<string, { tq: number; eff: number }> = {
    'Hairpin Cobre': { tq: 1.06, eff: 1.012 },
    'Distribuído Litz': { tq: 1.0, eff: 1.002 },
    Concentrado: { tq: 0.97, eff: 0.995 },
    'Alumínio Leve': { tq: 0.88, eff: 0.98 },
  };
  const winding = windingMap[params.winding] || windingMap['Hairpin Cobre'];

  const poleTqMap: Record<number, number> = { 4: 0.94, 6: 0.98, 8: 1.0, 12: 1.05, 16: 1.09 };
  const poleTq = poleTqMap[parseInt(String(params.poles), 10)] || 1.0;

  const invMap: Record<string, { eff: number; gain: number }> = {
    'IGBT Silício': { eff: 0.96, gain: 0.93 },
    'SiC Dual': { eff: 0.986, gain: 1.0 },
    'SiC Racing 1200A': { eff: 0.989, gain: 1.08 },
    'GaN Alta Freq.': { eff: 0.992, gain: 1.04 },
  };
  const inv = invMap[params.inverter] || invMap['SiC Dual'];

  const battMap: Record<string, { crate: number; sag: number }> = {
    'LFP (LiFePO4)': { crate: 4.5, sag: 0.95 },
    'NMC 811': { crate: 6.8, sag: 1.0 },
    'NCA Performance': { crate: 8.2, sag: 1.03 },
    'Estado Sólido': { crate: 10.0, sag: 1.06 },
    Supercondensador: { crate: 14.0, sag: 1.09 },
  };
  const batt = battMap[params.battery_chem] || battMap['NMC 811'];

  const driveModeMap: Record<string, { tq: number; pwr: number }> = {
    Eco: { tq: 0.72, pwr: 0.7 },
    Normal: { tq: 1.0, pwr: 1.0 },
    Sport: { tq: 1.08, pwr: 1.12 },
    Ludicrous: { tq: 1.22, pwr: 1.28 },
  };
  const driveMode = driveModeMap[params.drive_mode] || driveModeMap.Normal;

  const fwMap: Record<string, number> = {
    Conservador: 0.84,
    Equilibrado: 0.96,
    Agressivo: 1.08,
  };
  const fw = fwMap[params.field_weakening] || 0.96;

  const coolingMap: Record<string, number> = {
    'Ar (Aletas)': 0.92,
    'Glicol (Camisa Água)': 1.0,
    'Óleo Direto': 1.04,
    'Imersão Dielétrica': 1.07,
  };
  const coolingBonus = coolingMap[params.cooling] || 1.0;

  const gbEffMap: Record<string, { tq: number; hp: number; in: number }> = {
    'Redutor 1V Direto': { tq: 0.988, hp: 0.988, in: 1.0 },
    'Caixa EV 2V': { tq: 1.065, hp: 0.982, in: 1.12 },
    'E-CVT Planetária': { tq: 1.02, hp: 0.965, in: 0.94 },
    'Coaxial Direto': { tq: 0.995, hp: 0.994, in: 0.88 },
  };
  const gbEff = gbEffMap[params.gearbox_type] || gbEffMap['Redutor 1V Direto'];

  const diffEffMap: Record<string, number> = {
    'Diferencial Aberto': 0.994,
    'LSD Mecânico': 0.986,
    'e-LSD Vetorizado': 0.992,
    'Spool Direto': 0.996,
  };
  const diffEff = diffEffMap[params.diff_type] || 0.994;

  const rotorStats = computeRotorMassStats(params);
  const inertiaFactor = gbEff.in * rotorStats.mInertia;

  const diamMm = Math.max(120, Math.min(1000, Number(params.stator_diam) || 240));
  const stackMm = Math.max(50, Math.min(1000, Number(params.stack_len) || 165));
  const diamScale = Math.pow(diamMm / 240.0, 2);
  const stackScale = stackMm / 165.0;
  const currentRatio = Math.sqrt(
    Math.max(0.25, Math.min(2.6, (Number(params.current_limit) || 650) / 650.0))
  );
  const effTotal = Math.min(
    0.985,
    mType.eff * rotor.eff * winding.eff * inv.eff * gbEff.hp * diffEff
  );

  const unitPeakTorque =
    495.0 *
    diamScale *
    stackScale *
    mType.tq *
    rotor.tq *
    winding.tq *
    poleTq *
    currentRatio *
    driveMode.tq;
  const shaftPeakTorque = Math.round(
    unitPeakTorque * topoMult.tqScale * batt.sag * gbEff.tq * diffEff
  );

  const busVolts = Math.max(200, Number(params.voltage) || 800);
  const busAmps = Math.max(100, Math.min(2400, Number(params.current_limit) || 650));
  const invPowerCeilingKw =
    ((busVolts * busAmps) / 1000.0) *
    topoMult.pwrBus *
    inv.gain *
    driveMode.pwr *
    coolingBonus *
    0.86;
  const packPowerCeilingKw =
    Math.max(20, Number(params.battery_kwh) || 85) *
    batt.crate *
    effTotal *
    (params.drive_mode === 'Ludicrous' ? 1.12 : 1.0);
  const elecPowerCeilingKw = Math.min(invPowerCeilingKw, packPowerCeilingKw);

  const maxRpm = Math.max(3000, Math.min(100000, Math.round(Number(params.max_rpm) || 16000)));
  const steps = 50;
  const points: DynoPoint[] = [];
  let bestP = { val: 0, rpm: maxRpm };
  let bestT = { val: 0, rpm: 0 };

  const baseSpeedRpm = Math.max(
    80.0,
    Math.min(maxRpm * 0.88, (elecPowerCeilingKw * 9549.2966) / Math.max(40, shaftPeakTorque))
  );
  const vHeadroom =
    (busVolts / 800.0) * fw * (params.gearbox_type === 'Caixa EV 2V' ? 1.14 : 1.0);

  for (let i = 0; i <= steps; i++) {
    const rpm = maxRpm * (i / steps);
    const u = rpm / maxRpm;
    const omega = (rpm * Math.PI * 2.0) / 60.0;

    let tqFactor = 1.0;
    if (mType.lowSlip < 0.99 && rpm < 950) {
      const lowMix = smoothstep(0, 950, rpm);
      tqFactor = mType.lowSlip + (1.0 - mType.lowSlip) * lowMix;
    }
    let torqueNm = shaftPeakTorque * tqFactor;
    if (rpm > baseSpeedRpm) {
      const pwrDrop = Math.max(0, u - 0.68) * (0.28 / Math.max(0.55, vHeadroom * mType.fwKeep));
      const hiRpmIron =
        1.0 /
        (1.0 +
          Math.pow(Math.max(0, (rpm - 22000.0) / 35000.0), 1.6) *
            (0.45 / Math.max(0.6, vHeadroom)));
      const pwrAtRpmKw = elecPowerCeilingKw * Math.max(0.28, 1.0 - pwrDrop) * hiRpmIron;
      const fwTorqueNm = (pwrAtRpmKw * 9549.2966) / Math.max(1, rpm);
      torqueNm = Math.min(torqueNm, fwTorqueNm);
    }
    const dragDrop = Math.max(0.35, 1.0 - Math.max(0, u - 0.85) * 0.25);
    torqueNm = Math.max(5.0, torqueNm * dragDrop);

    const powerKw = (torqueNm * omega) / 1000.0;
    points.push({ rpm, torqueNm, powerKw });
    if (powerKw >= bestP.val) bestP = { val: powerKw, rpm };
    if (torqueNm >= bestT.val) bestT = { val: torqueNm, rpm };
  }

  const regenMap: Record<string, number> = {
    Desligada: 0,
    'Standard (50 kW)': 50,
    'One-Pedal Alta (180 kW)': 180,
    'Track Regen (Max)': Math.round(Math.min(450, bestP.val * 0.55)),
  };
  const regenKw = regenMap[params.regen_mode] !== undefined ? regenMap[params.regen_mode] : 180;

  const rotInertia = Math.max(
    0.055,
    (0.075 + (rotorStats.rotorMass / 14.5) * 0.045) *
      Math.max(0.55, Math.min(6.0, inertiaFactor || 1.0))
  );

  return {
    points,
    peakPowerKw: Math.round(bestP.val),
    peakPowerRpm: Math.round(bestP.rpm),
    peakTorqueNm: Math.round(bestT.val),
    peakTorqueRpm: Math.round(bestT.rpm),
    baseRpm: Math.round(baseSpeedRpm),
    effPct: Math.round(effTotal * 1000) / 10,
    regenKw,
    rotInertia,
    inertiaFactor,
    maxRpm,
    rotorIdealKg: rotorStats.idealKg,
  };
}

export function evaluateEvLimits(
  payload: EvConfig,
  peakPowerKw: number,
  t: Pick<EvTranslations, 'warnTipSpeed' | 'warnBackEmf' | 'warnThermal'>
): {
  alerta: boolean;
  motivos: string[];
  tipSpeedMs: number;
  tipLimitMs: number;
  backEmfRpm: number;
  unitKw: number;
  coolingCapKw: number;
} {
  const rotorStats = computeRotorMassStats(payload);
  const isAxial = payload.motor_type === 'Axial Flux' || payload.topology === 'In-Wheel';
  const rotorDiaM = (payload.stator_diam * (isAxial ? 0.86 : 0.62)) / 1000.0;
  const tipSpeedMs = (Math.PI * rotorDiaM * payload.max_rpm) / 60.0;

  const rotorTipMap: Record<string, number> = {
    'Neodímio N52 (V-Shape)': 205.0,
    'Halbach Array': 192.0,
    'Gaiola de Cobre': 185.0,
    'Rotor Bobinado (EESM)': 172.0,
    'Manga Carbono (Alta RPM)': 275.0,
  };
  const bearingBonus =
    ({ 'Aço Padrão': 0.0, 'Cerâmica Si3N4': 20.0, 'Magnético Ativo': 38.0 } as Record<
      string,
      number
    >)[payload.bearing_type] || 0.0;
  const baseTipLim = (rotorTipMap[payload.rotor_type] || 205.0) * (isAxial ? 0.86 : 1.0);
  const tipLimitMs = Math.max(120.0, baseTipLim + bearingBonus - rotorStats.tipStressPenalty);

  const fwRpmMult =
    ({ Conservador: 0.88, Equilibrado: 1.04, Agressivo: 1.24 } as Record<string, number>)[
      payload.field_weakening
    ] || 1.04;
  const gbRpmMult = payload.gearbox_type === 'Caixa EV 2V' ? 1.15 : 1.0;
  const backEmfRpm = 17500.0 * (payload.voltage / 800.0) * fwRpmMult * gbRpmMult;

  const coolingCapMap: Record<string, number> = {
    'Ar (Aletas)': 160.0,
    'Glicol (Camisa Água)': 480.0,
    'Óleo Direto': 650.0,
    'Imersão Dielétrica': 880.0,
  };
  const coolingCapKw = (coolingCapMap[payload.cooling] || 480.0) * (isAxial ? 1.1 : 1.0);
  const units = TOPOLOGY_UNIT_COUNTS[payload.topology] || 1;
  const peakKwSafe = Number.isFinite(peakPowerKw) ? peakPowerKw : 447;
  const unitKw = peakKwSafe / Math.max(1, units);

  const motivos: string[] = [];
  if (tipSpeedMs > tipLimitMs) {
    motivos.push(t.warnTipSpeed(tipSpeedMs.toFixed(1), tipLimitMs.toFixed(1)));
  }
  if (payload.max_rpm > backEmfRpm) {
    motivos.push(t.warnBackEmf(Math.round(backEmfRpm), payload.voltage));
  }
  if (unitKw > coolingCapKw) {
    motivos.push(t.warnThermal(Math.round(unitKw), Math.round(coolingCapKw)));
  }

  return {
    alerta: motivos.length > 0,
    motivos,
    tipSpeedMs,
    tipLimitMs,
    backEmfRpm,
    unitKw,
    coolingCapKw,
  };
}
