export interface IceStartupParams {
  idleRpm: number;
  maxRpm: number;
  cylinders: number;
  isDiesel: boolean;
  isWankel: boolean;
}

export interface IceStartupResult {
  active: boolean;
  phase: 'crank' | 'flare' | 'done';
  rpm: number;
}

/** Evaluates cold-start cranking pulses and ignition flare RPM over elapsed milliseconds. */
export function evaluateIceStartupStep(
  elapsedMs: number,
  params: IceStartupParams
): IceStartupResult {
  const maxR = Math.max(1500, params.maxRpm || 6500);
  const idleR = Math.min(maxR - 200, Math.max(600, params.idleRpm || 950));
  const cyl = Math.max(1, Math.round(params.cylinders) || 4);
  const crankMs = params.isDiesel ? 460 : cyl <= 4 ? 370 : 420;
  const flareMs = params.isDiesel ? 250 : 280;

  if (elapsedMs < 0) {
    return { active: true, phase: 'crank', rpm: 140 };
  }

  if (elapsedMs < crankMs) {
    const u = elapsedMs / crankMs;
    const strokes = params.isWankel ? 2 : Math.min(4, Math.max(2, Math.round(cyl / 2)));
    const base = (params.isDiesel ? 165 : 185) + u * (params.isDiesel ? 70 : 95);
    const amp = params.isWankel ? 18 : params.isDiesel ? 52 : 38;
    const pulse = Math.sin(u * strokes * Math.PI * 2) * amp;
    // Keep cranking speed below 320 RPM so audio starter-crank detection stays locked in sync
    const rpm = Math.max(95, Math.min(315, base + pulse));
    return { active: true, phase: 'crank', rpm };
  }

  const flareElapsed = elapsedMs - crankMs;
  if (flareElapsed < flareMs) {
    const f = flareElapsed / flareMs;
    const eased = 1 - Math.pow(1 - f, 2.4);
    const catchStart = params.isDiesel ? 240 : 280;
    const flareScale = params.isDiesel ? 1.32 : maxR >= 11000 ? 1.62 : 1.46;
    const flarePeak = Math.min(maxR * 0.82, Math.max(idleR + 260, idleR * flareScale));
    return {
      active: true,
      phase: 'flare',
      rpm: catchStart + (flarePeak - catchStart) * eased,
    };
  }

  return { active: false, phase: 'done', rpm: idleR };
}

export interface JetStartupParams {
  idleRpm: number;
  maxRpm: number;
  idleEgtC: number;
  spools: number;
}

export interface JetStartupResult {
  active: boolean;
  phase: 'spool' | 'lightoff' | 'done';
  targetRpm: number;
  targetEgtC: number;
  climbRateMult: number;
}

/** Evaluates turbine starter N1/N2 spool-up and combustor light-off EGT flare. */
export function evaluateJetStartupStep(
  elapsedMs: number,
  params: JetStartupParams
): JetStartupResult {
  const idleR = Math.max(500, params.idleRpm || 3000);
  const idleEgt = Math.max(240, params.idleEgtC || 320);
  const scale = Math.max(0.85, Math.min(1.45, 0.75 + 0.25 * Math.max(1, params.spools || 2)));
  const spoolMs = 520 * scale;
  const lightoffMs = 660 * scale;

  if (elapsedMs < spoolMs) {
    const u = Math.max(0, elapsedMs) / spoolMs;
    const eased = 1 - Math.pow(1 - u, 1.8);
    return {
      active: true,
      phase: 'spool',
      targetRpm: idleR * (0.04 + 0.20 * eased),
      targetEgtC: 22 + 46 * eased,
      climbRateMult: 2.2,
    };
  }

  const lightElapsed = elapsedMs - spoolMs;
  if (lightElapsed < lightoffMs) {
    const f = lightElapsed / lightoffMs;
    const spoolRpm = idleR * 0.24;
    const overshootRpm = Math.min(params.maxRpm * 0.65, idleR * 1.18);
    const easedRpm = 1 - Math.pow(1 - f, 2.2);
    const egtPulse = Math.sin(Math.min(1, f) * Math.PI);
    return {
      active: true,
      phase: 'lightoff',
      targetRpm: spoolRpm + (overshootRpm - spoolRpm) * easedRpm,
      targetEgtC: 68 + (idleEgt - 68) * easedRpm + 145 * egtPulse,
      climbRateMult: 3.1,
    };
  }

  return {
    active: false,
    phase: 'done',
    targetRpm: idleR,
    targetEgtC: idleEgt,
    climbRateMult: 1.0,
  };
}

export interface SteamStartupParams {
  idleRpm: number;
  maxRpm: number;
  boilerBar: number;
  inertiaMult: number;
}

export interface SteamStartupResult {
  active: boolean;
  targetRpm: number;
  pressureDipBar: number;
  responseMult: number;
}

/** Evaluates regulator-open cylinder purge surge and initial boiler pressure drop. */
export function evaluateSteamStartupStep(
  elapsedMs: number,
  params: SteamStartupParams
): SteamStartupResult {
  const idleR = Math.max(20, params.idleRpm || 80);
  const maxR = Math.max(idleR + 20, params.maxRpm || 400);
  const durMs = 680 * Math.max(0.85, Math.min(1.45, params.inertiaMult || 1));

  if (elapsedMs < 0 || elapsedMs >= durMs) {
    return { active: false, targetRpm: idleR, pressureDipBar: 0, responseMult: 1.0 };
  }

  const u = elapsedMs / durMs;
  const surgeCurve = Math.sin(Math.min(1, u) * Math.PI);
  const surgeRpm = Math.min(maxR * 0.72, idleR * (1.0 + 0.36 * surgeCurve));
  const dip = Math.max(0.15, (params.boilerBar || 12) * 0.085) * surgeCurve;
  return {
    active: true,
    targetRpm: surgeRpm,
    pressureDipBar: dip,
    responseMult: 2.2,
  };
}
