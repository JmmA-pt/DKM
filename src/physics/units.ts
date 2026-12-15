import type { AppLang, DynoPoint, UnitMode } from '../types/powertrain';

export const POWER_TORQUE_CONSTANT = 9550;

/** P = (T × n) / 9550 — Power in kW from Torque (Nm) and speed n (RPM) */
export function calcPowerKw(torqueNm: number, rpm: number): number {
  return (torqueNm * rpm) / POWER_TORQUE_CONSTANT;
}

/** T = (9550 × P) / n — Torque in Nm from Power (kW) and speed n (RPM) */
export function calcTorqueNm(powerKw: number, rpm: number): number {
  return rpm > 0 ? (POWER_TORQUE_CONSTANT * powerKw) / rpm : 0;
}

export function formatFormulaVerifyLine(
  rpm: number,
  torqueNm: number,
  powerKw: number,
  lang: AppLang = 'pt'
): string {
  const verLabel = lang === 'en' ? 'Verify' : 'Verif.';
  if (rpm <= 0 || powerKw <= 0 || torqueNm <= 0) {
    return `P = (T × n) / 9550  ·  ${verLabel}: T = (9550 × P) / n`;
  }
  const pCheck = calcPowerKw(torqueNm, rpm);
  const tCheck = calcTorqueNm(pCheck, rpm);
  return `P = (T×n)/9550 = ${pCheck.toFixed(1)} kW  ·  ${verLabel} T = (9550×P)/n = ${tCheck.toFixed(1)} Nm`;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function convertPower(kw: number, unitMode: UnitMode): number {
  return unitMode === 'imperial' ? kw / 0.74569987 : kw;
}

export function convertTorque(nm: number, unitMode: UnitMode): number {
  return unitMode === 'imperial' ? nm * 0.73756215 : nm;
}

export function powerUnitLabel(unitMode: UnitMode): string {
  return unitMode === 'imperial' ? 'hp' : 'kW';
}

export function torqueUnitLabel(unitMode: UnitMode): string {
  return unitMode === 'imperial' ? 'lb-ft' : 'Nm';
}

export function formatPowerStr(kw: number, unitMode: UnitMode): string {
  return `${Math.round(convertPower(kw, unitMode))} ${powerUnitLabel(unitMode)}`;
}

export function formatTorqueStr(nm: number, unitMode: UnitMode): string {
  return `${Math.round(convertTorque(nm, unitMode))} ${torqueUnitLabel(unitMode)}`;
}

export function niceAxisMax(val: number): number {
  const target = Math.max(16, val * 1.12);
  const stepRaw = target / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(stepRaw)));
  const norm = stepRaw / mag;
  let niceStep = 1;
  if (norm <= 1.2) niceStep = 1;
  else if (norm <= 2.5) niceStep = 2.5;
  else if (norm <= 5.0) niceStep = 5;
  else niceStep = 10;
  return Math.ceil(target / (niceStep * mag * 4)) * (niceStep * mag * 4);
}

export function sampleDynoAtRpm(
  pts: DynoPoint[],
  rpm: number,
  zeroStartsAtZero = true
): { powerKw: number; torqueNm: number } {
  if (!pts.length) return { powerKw: 0, torqueNm: 0 };
  if (rpm <= pts[0].rpm) {
    if (!zeroStartsAtZero) {
      return { powerKw: pts[0].powerKw, torqueNm: pts[0].torqueNm };
    }
    const ratio = Math.max(0, rpm / Math.max(1, pts[0].rpm));
    return {
      powerKw: pts[0].powerKw * ratio,
      torqueNm: pts[0].torqueNm * (0.45 + 0.55 * ratio),
    };
  }
  if (rpm >= pts[pts.length - 1].rpm) {
    const last = pts[pts.length - 1];
    return { powerKw: last.powerKw, torqueNm: last.torqueNm };
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (rpm >= a.rpm && rpm <= b.rpm) {
      const t = (rpm - a.rpm) / Math.max(1, b.rpm - a.rpm);
      return {
        powerKw: a.powerKw + (b.powerKw - a.powerKw) * t,
        torqueNm: a.torqueNm + (b.torqueNm - a.torqueNm) * t,
      };
    }
  }
  return { powerKw: 0, torqueNm: 0 };
}
