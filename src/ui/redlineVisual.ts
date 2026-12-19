import { smoothstep } from '../physics/units';

export function updateRpmRedlineVisual(
  telemetryRpmPill: HTMLElement | null,
  liveRpmValue: HTMLElement | null,
  lblTelRpm: HTMLElement | null,
  isOn: boolean,
  rpm: number,
  maxRpm: number
): void {
  if (!telemetryRpmPill || !liveRpmValue) return;
  if (telemetryRpmPill.classList.contains('has-analog-tach')) {
    if (telemetryRpmPill.dataset.heated === '1') {
      telemetryRpmPill.dataset.heated = '0';
      telemetryRpmPill.style.background = '';
      telemetryRpmPill.style.borderColor = '';
      telemetryRpmPill.style.boxShadow = '';
      if (lblTelRpm) lblTelRpm.style.color = '';
      liveRpmValue.style.color = '';
      liveRpmValue.style.backgroundImage = '';
      liveRpmValue.style.webkitBackgroundClip = '';
      liveRpmValue.style.backgroundClip = '';
      liveRpmValue.style.webkitTextFillColor = '';
    }
    return;
  }
  const maxR = Math.max(1000, maxRpm);
  const ratio = isOn && rpm > 20 ? Math.max(0, Math.min(1, rpm / maxR)) : 0;
  const heat = smoothstep(0.35, 0.96, ratio);
  const redline = smoothstep(0.84, 0.99, ratio);

  if (heat <= 0.01) {
    if (telemetryRpmPill.dataset.heated === '1') {
      telemetryRpmPill.dataset.heated = '0';
      telemetryRpmPill.style.background = '';
      telemetryRpmPill.style.borderColor = '';
      telemetryRpmPill.style.boxShadow = '';
      if (lblTelRpm) lblTelRpm.style.color = '';
      liveRpmValue.style.color = '';
      liveRpmValue.style.backgroundImage = '';
      liveRpmValue.style.webkitBackgroundClip = '';
      liveRpmValue.style.backgroundClip = '';
      liveRpmValue.style.webkitTextFillColor = '';
    }
    return;
  }

  telemetryRpmPill.dataset.heated = '1';
  const pct = Math.round(ratio * 100);
  const pMid = Math.max(10, pct);
  const pTail = Math.min(100, pMid + 14);
  const aStart = (0.06 + 0.16 * heat).toFixed(3);
  const aFill = (0.14 + 0.34 * heat + 0.14 * redline).toFixed(3);
  const aTail = (0.02 + 0.08 * heat).toFixed(3);
  telemetryRpmPill.style.background = `linear-gradient(90deg, rgba(127, 29, 29, ${aStart}) 0%, rgba(220, 38, 38, ${aFill}) ${pMid}%, rgba(28, 10, 12, ${aTail}) ${pTail}%, rgba(255, 255, 255, 0.02) 100%)`;
  telemetryRpmPill.style.borderColor = `rgba(239, 68, 68, ${(0.2 + 0.68 * heat).toFixed(3)})`;
  telemetryRpmPill.style.boxShadow = `0 0 ${(6 + 16 * heat + 8 * redline).toFixed(1)}px rgba(239, 68, 68, ${(0.1 + 0.42 * heat + 0.18 * redline).toFixed(3)})`;

  if (lblTelRpm) {
    const lr = Math.min(255, Math.round(156 + 96 * heat));
    const lg = Math.max(60, Math.round(163 - 68 * heat - 15 * redline));
    const lb = Math.max(60, Math.round(175 - 78 * heat - 15 * redline));
    lblTelRpm.style.color = `rgb(${lr}, ${lg}, ${lb})`;
  }

  const g1 = Math.max(70, Math.round(255 - 110 * heat - 35 * redline));
  const r2 = Math.round(255 - 12 * redline);
  const g2 = Math.max(45, Math.round(250 - 175 * heat - 25 * redline));
  const r3 = Math.round(248 - 28 * redline);
  const g3 = Math.max(30, Math.round(220 - 182 * heat));
  liveRpmValue.style.color = `rgb(${r2}, ${g2}, ${g2})`;
  liveRpmValue.style.backgroundImage = `linear-gradient(90deg, rgb(255, ${g1}, ${g1}) 0%, rgb(${r2}, ${g2}, ${g2}) 52%, rgb(${r3}, ${g3}, ${g3}) 100%)`;
  liveRpmValue.style.webkitBackgroundClip = 'text';
  liveRpmValue.style.backgroundClip = 'text';
  liveRpmValue.style.webkitTextFillColor = 'transparent';
}

/** Triggers a short mechanical cranking / HV-arming highlight on Start + Throttle dock controls. */
export function triggerEngineStartPulse(
  btn: HTMLElement | null,
  throttleWrap: HTMLElement | null
): void {
  const triggerClass = (el: HTMLElement | null, cls: string) => {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  };
  triggerClass(btn, 'is-cranking');
  triggerClass(throttleWrap, 'is-arming');
}
