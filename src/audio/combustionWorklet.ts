export const COMBUSTION_WORKLET_NAME = 'dkm-combustion-proc';

const WORKLET_SOURCE = `
class DkmCombustionProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 0, minValue: 0, maxValue: 100000, automationRate: 'k-rate' },
      { name: 'throttle', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'cycleRevs', defaultValue: 2, minValue: 1, maxValue: 2, automationRate: 'k-rate' },
      { name: 'strokeScale', defaultValue: 1, minValue: 0.5, maxValue: 1.8, automationRate: 'k-rate' },
      { name: 'unevenness', defaultValue: 0.04, minValue: 0, maxValue: 0.35, automationRate: 'k-rate' },
      { name: 'lope', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'limiterCut', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'valveClick', defaultValue: 0.02, minValue: 0, maxValue: 0.25, automationRate: 'k-rate' },
      { name: 'isDiesel', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'isWankel', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.phase = 0;
    this.firingPhases = [0, 0.25, 0.5, 0.75];
    this.bankIds = [0, 0, 0, 0];
    this.bankAEnv = 0;
    this.bankBEnv = 0;
    this.subEnv = 0;
    this.valveEnv = 0;
    this.dieselEnv = 0;
    this.strokeAmp = 1.0;
    this.seed = 1337;
    this.lpBankA = 0;
    this.lpBankB = 0;
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d && Array.isArray(d.firingPhases) && d.firingPhases.length > 0) {
        this.firingPhases = d.firingPhases;
        this.bankIds = Array.isArray(d.bankIds) ? d.bankIds : d.firingPhases.map(() => 0);
      }
    };
  }

  rand() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return (this.seed & 0xffff) / 65536;
  }

  process(inputs, outputs, parameters) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const chA = out[0];
    const chB = out.length > 1 ? out[1] : null;
    const len = chA.length;

    const rpm = Math.max(0, parameters.rpm[0]);
    if (rpm < 15) {
      for (let i = 0; i < len; i++) {
        chA[i] = 0;
        if (chB) chB[i] = 0;
      }
      return true;
    }

    const thr = parameters.throttle[0];
    const cycleRevs = Math.max(1, parameters.cycleRevs[0]);
    const strokeScale = parameters.strokeScale[0];
    const uneven = parameters.unevenness[0];
    const lope = parameters.lope[0];
    const limCut = parameters.limiterCut[0];
    const valveClick = parameters.valveClick[0];
    const isDiesel = parameters.isDiesel[0] > 0.5;
    const isWankel = parameters.isWankel[0] > 0.5;

    const sr = sampleRate;
    const dPhase = (rpm / (60.0 * cycleRevs)) / sr;

    // Physical pulse decay times shrink gracefully at high RPM so pulses remain crisp up to 25k RPM
    const fireHz = (rpm * this.firingPhases.length) / (60.0 * cycleRevs);
    const pulseDecay = Math.exp(-1.0 / Math.max(18, sr / Math.max(60, fireHz * (isWankel ? 1.85 : 2.35))));
    const subDecay = Math.exp(-1.0 / Math.max(36, (sr * 0.0042) / strokeScale));
    const valveDecay = Math.exp(-1.0 / Math.max(10, sr * 0.00085));
    const dieselDecay = Math.exp(-1.0 / Math.max(14, sr * 0.0014));
    const lpCoeff = Math.min(0.82, Math.max(0.16, (180 + fireHz * 1.45) / sr * 6.283));

    const numCyl = this.firingPhases.length;
    const loadBoost = 0.52 + 0.65 * thr;

    for (let i = 0; i < len; i++) {
      const prev = this.phase;
      let next = prev + dPhase;
      const wrapped = next >= 1.0;
      if (wrapped) next -= 1.0;

      for (let c = 0; c < numCyl; c++) {
        const fp = this.firingPhases[c];
        const crossed = wrapped ? (fp >= prev || fp < next) : (fp >= prev && fp < next);
        if (crossed) {
          // Soft fuel/ignition cut limiter skips cylinder firing stochastically above rev limit
          const skipped = limCut > 0.1 && this.rand() < limCut * 0.72;
          if (!skipped) {
            const varAmt = uneven + lope * 0.22;
            const jitter = 1.0 + (this.rand() * 2 - 1) * varAmt;
            this.strokeAmp = Math.max(0.45, Math.min(1.45, jitter));
            const pulse = this.strokeAmp * loadBoost;
            if (this.bankIds[c] === 1 && chB) {
              this.bankBEnv = Math.min(1.5, this.bankBEnv + pulse);
            } else {
              this.bankAEnv = Math.min(1.5, this.bankAEnv + pulse);
            }
            this.subEnv = Math.min(1.4, this.subEnv + pulse * (isDiesel ? 0.9 : 0.78));
            this.valveEnv = Math.min(0.9, this.valveEnv + valveClick * (0.7 + 0.6 * this.rand()));
            if (isDiesel) {
              this.dieselEnv = Math.min(1.2, this.dieselEnv + (0.65 + 0.45 * thr) * (0.8 + 0.4 * this.rand()));
            }
          } else {
            // Unburned fuel pop/flutter during rev-limiter cut
            this.bankAEnv *= 0.6;
            if (chB) this.bankBEnv *= 0.6;
          }
        }
      }

      this.bankAEnv *= pulseDecay;
      this.bankBEnv *= pulseDecay;
      this.subEnv *= subDecay;
      this.valveEnv *= valveDecay;
      this.dieselEnv *= dieselDecay;

      const grit = (this.rand() * 2 - 1) * (0.14 + 0.12 * thr);
      const rawA = (this.bankAEnv * (1.0 + grit) + this.subEnv * 0.55) - 0.22 * this.subEnv;
      const rawB = chB ? (this.bankBEnv * (1.0 + grit) + this.subEnv * 0.35) : 0;

      this.lpBankA += lpCoeff * (rawA - this.lpBankA);
      const clatter = (this.rand() * 2 - 1) * (this.valveEnv + (isDiesel ? this.dieselEnv * 0.42 : 0));
      const outA = Math.tanh((this.lpBankA * 1.15 + rawA * 0.38 + clatter) * 1.25) * 0.68;
      chA[i] = outA;

      if (chB) {
        this.lpBankB += lpCoeff * (rawB - this.lpBankB);
        const outB = Math.tanh((this.lpBankB * 1.15 + rawB * 0.38 + clatter * 0.7) * 1.25) * 0.68;
        chB[i] = outB;
      }

      this.phase = next;
    }
    return true;
  }
}
registerProcessor('${COMBUSTION_WORKLET_NAME}', DkmCombustionProcessor);
`;

let cachedBlobUrl: string | null = null;

export function getCombustionWorkletUrl(): string | null {
  if (cachedBlobUrl) return cachedBlobUrl;
  if (typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return null;
  }
  const blob = new Blob([WORKLET_SOURCE], { type: 'application/javascript' });
  cachedBlobUrl = URL.createObjectURL(blob);
  return cachedBlobUrl;
}
