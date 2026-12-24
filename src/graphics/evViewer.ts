/* eslint-disable @typescript-eslint/no-explicit-any */
import { appState } from '../state/appState';
import { buildStudioEnvironment } from './studioEnvironment';
import { BaseMotor3DViewer, type Color4, type PartInspectMeta, type Vec3 } from './webglCore';

export interface EvViewerConfig {
  topology: string;
  motorType: string;
  statorDiam: number;
  stackLen: number;
  poles: number;
  winding: string;
  housingMat: string;
  rotorType: string;
  cooling: string;
  bearingType: string;
  fieldWeakening: string;
  regenMode: string;
  rotorMass: number;
  voltage: number;
  inverter: string;
  currentLimit: number;
  batteryChem: string;
  batteryKwh: number;
  cellFormat: string;
  packArch: string;
  driveMode: string;
  maxRpm: number;
  gearboxType: string;
  gearboxSpeeds: string;
  diffType: string;
  finalDrive: number;
  viewMode: string;
  /** Chassis mounting points, in motor units, origin between the axles at wheel height (embedded only). */
  mount?: { halfWheelbase: number; halfTrack: number; frontDrive: boolean; pack: { y: number; len: number; width: number } };
}

export interface EvViewerSimHooks {
  isActiveMode: () => boolean;
  isOn: () => boolean;
  isRegening: () => boolean;
  getCurrentRpm: () => number;
  getMaxRpm: () => number;
  getThrottlePct: () => number;
  getSlowMo: () => number;
  getOutputDriveScale?: () => number;
  getCurrentGear?: () => number;
  onTick: (dt: number, now: number) => void;
  stageId?: string;
  dashboardMainId?: string;
}

export class EvMotor3DViewer extends BaseMotor3DViewer {
  public config: EvViewerConfig = {
    topology: 'Single',
    motorType: 'PMSM',
    statorDiam: 240,
    stackLen: 165,
    poles: 8,
    winding: 'Hairpin Cobre',
    housingMat: 'Alumínio Fundido',
    rotorType: 'Neodímio N52 (V-Shape)',
    cooling: 'Glicol (Camisa Água)',
    bearingType: 'Aço Padrão',
    fieldWeakening: 'Equilibrado',
    regenMode: 'One-Pedal Alta (180 kW)',
    rotorMass: 14.5,
    voltage: 800,
    inverter: 'SiC Dual',
    currentLimit: 650,
    batteryChem: 'NMC 811',
    batteryKwh: 85,
    cellFormat: 'Prismática',
    packArch: 'Skateboard (Piso)',
    driveMode: 'Normal',
    maxRpm: 16000,
    gearboxType: 'Redutor 1V Direto',
    gearboxSpeeds: '1',
    diffType: 'Diferencial Aberto',
    finalDrive: 9.73,
    viewMode: 'engine',
  };

  public dynamicEvRotors: any[] = [];
  public dynamicRotors: any[] = [];
  public hvPaths: any[] = [];
  public energyPhase = 0;
  public evGearShiftMetas: Array<{
    gear1X: number;
    gear2X: number;
    yLay: number;
    zLay: number;
    zCenter: number;
    caseR: number;
    s: number;
    isTwoSpd: boolean;
  }> = [];
  private evShiftTracker = {
    lastGear: 1,
    fromGear: 1,
    toGear: 1,
    progress: 1.0,
    active: false,
  };

  private readonly hooks: EvViewerSimHooks;

  constructor(canvas: HTMLCanvasElement, hooks: EvViewerSimHooks, embedded = false) {
    super(
      canvas,
      hooks.stageId || 'ev-motor-bg-stage',
      hooks.dashboardMainId || 'ev-dashboard-main',
      embedded
    );
    this.hooks = hooks;
    this.baseDist = 5.4;
    this.defaultCam.yaw = -0.58;
    this.defaultCam.pitch = 0.36;
    this.cam = { ...this.defaultCam };
    this.targetCam = { ...this.defaultCam };
    this.initBase();
  }

  public setConfig(cfg: Partial<EvViewerConfig>): void {
    this.config = { ...this.config, ...cfg };
    this.rebuildScene();
  }

  private _lastEnvFloorY = NaN;

  public rebuildEnv(): void {
    const viewMode = this.config.viewMode || 'engine';
    const topo = this.config.topology || 'Single';
    const floorY = viewMode === 'all' || viewMode === 'battery' || topo === 'In-Wheel' ? -1.45 : -1.18;
    const accent: Color4 = [0.22, 0.74, 0.96, 1.0];
    this._lastEnvFloorY = floorY;
    this.envOpaque = this.embedded ? [] : buildStudioEnvironment(this, { floorY, accent });
    this._staticSorted = false;
    this._needsRender = true;
  }

  private ensureSceneEnv(): void {
    const viewMode = this.config.viewMode || 'engine';
    const topo = this.config.topology || 'Single';
    const floorY = viewMode === 'all' || viewMode === 'battery' || topo === 'In-Wheel' ? -1.45 : -1.18;
    if (this.envOpaque.length === 0 || this._lastEnvFloorY !== floorY) {
      this.rebuildEnv();
    } else {
      this._staticSorted = false;
      this._needsRender = true;
    }
  }

  /** Turns the moving parts as far as the engine goes in `dt` seconds. */
  public stepMotion(dt: number): void {
    const gearNow = this.hooks.getCurrentGear ? this.hooks.getCurrentGear() : 1;
    if (gearNow !== this.evShiftTracker.lastGear) {
      this.evShiftTracker.fromGear = this.evShiftTracker.lastGear;
      this.evShiftTracker.toGear = gearNow;
      this.evShiftTracker.lastGear = gearNow;
      this.evShiftTracker.progress = 0.0;
      this.evShiftTracker.active = true;
      this._needsRender = true;
    }
    if (this.evShiftTracker.active) {
      this.evShiftTracker.progress = Math.min(1.0, this.evShiftTracker.progress + dt / 0.24);
      if (this.evShiftTracker.progress >= 1.0) {
        this.evShiftTracker.active = false;
      }
    }

    const curRpm = this.hooks.getCurrentRpm();
    const maxR = Math.max(3000, this.hooks.getMaxRpm() || 16000);
    const slowDiv = Math.max(1, this.hooks.getSlowMo() || 1);

    if (curRpm > 5) {
      const omega = Math.min(54.0, 2.5 + Math.pow(curRpm / 100, 0.52) * 3.1);
      const crankStep = Math.min(0.62, (dt * omega) / slowDiv);
      this.crankAngle += crankStep;
      for (const er of this.dynamicEvRotors) {
        const sym = Math.max(4, er.poles || 8);
        const maxSafeStep = (Math.PI * 0.56) / sym;
        const rawStep = crankStep * (er.speedMult || 1);
        const step = Math.sign(rawStep) * Math.min(maxSafeStep, Math.abs(rawStep));
        er.angle = ((((er.angle || 0) + step) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      }
      const outputScale = this.hooks.getOutputDriveScale ? this.hooks.getOutputDriveScale() : 1.0;
      for (const r of this.dynamicRotors) {
        const sym = r.symmetry || 8;
        const maxSafeStep = (Math.PI * 0.56) / sym;
        const mult = (r.speedMult || 1) * (r.isOutputDrive ? outputScale : 1.0);
        const rawStep = crankStep * mult;
        const step = Math.sign(rawStep) * Math.min(maxSafeStep, Math.abs(rawStep));
        r.angle = ((((r.angle || 0) + step) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      }
      const eRate = 0.6 + Math.min(3.2, (curRpm / maxR) * 2.8);
      const dir = this.hooks.isRegening() ? -1.0 : 1.0;
      this.energyPhase = (((this.energyPhase + (dir * dt * eRate) / slowDiv) % 1000.0) + 1000.0) % 1000.0;
    } else if (this.hooks.isOn() || (this.config.viewMode || 'engine') === 'all') {
      this.energyPhase = (this.energyPhase + dt * 0.22) % 1000.0;
    }
  }

  public loop(now: number): void {
    if (!this.hooks.isActiveMode()) {
      this._loopPaused = true;
      this.lastTime = now;
      return;
    }
    this._loopPaused = false;
    const perfOn = appState.isPerfEnabled();
    const rafDelta = this._lastRafMs ? now - this._lastRafMs : 16.7;
    this._lastRafMs = now;
    if (rafDelta > 1 && rafDelta < 100) {
      this._rafStepMs = this._rafStepMs ? this._rafStepMs * 0.85 + rafDelta * 0.15 : rafDelta;
    }
    const targetMinMs = perfOn && this._rafStepMs < 13.5 ? 16.0 : 0;
    if (targetMinMs > 0 && this._lastFrameMs && now - this._lastFrameMs < targetMinMs && !this._needsRender) {
      requestAnimationFrame((t) => this.loop(t));
      return;
    }
    this._lastFrameMs = now;
    const dt = Math.min(0.033, Math.max(0.001, (now - this.lastTime) * 0.001));
    this.lastTime = now;

    this.hooks.onTick(dt, now);

    this.stepMotion(dt);

    const curRpm = this.hooks.getCurrentRpm();
    const isRunningNow = this.hooks.isOn() || curRpm > 5;
    const animActive = this.stepAssemblySequence(now, dt, isRunningNow);
    if (animActive && !isRunningNow) {
      for (const er of this.dynamicEvRotors) {
        er.angle = ((((er.angle || 0) + dt * 3.8 * (er.speedMult || 1)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      }
      for (const r of this.dynamicRotors) {
        r.angle = ((((r.angle || 0) + dt * 3.8 * (r.speedMult || 1)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      }
      this.energyPhase = (this.energyPhase + dt * 0.75) % 1000.0;
    }

    const camMoving = this.stepCamera(dt);
    const exploding = this.stepExplode(dt);
    const hasIdleFlow = (this.config.viewMode || 'engine') === 'all';
    const shouldRender =
      this._needsRender ||
      animActive ||
      this.evShiftTracker.active ||
      camMoving ||
      exploding ||
      this.hooks.isOn() ||
      curRpm > 5 ||
      hasIdleFlow ||
      (this.autoRotate && this.pointers.size === 0) ||
      this.pointers.size > 0;
    if (shouldRender) {
      if (this.gl) {
        this.beginFrameMatPool();
        try {
          this.renderGL();
        } finally {
          this.endFrameMatPool();
        }
      } else {
        this.renderFallback2D();
      }
      this._needsRender = false;
    }
    requestAnimationFrame((t) => this.loop(t));
  }

getHousingAppearance(matName: string) {
    switch (matName) {
        case 'Alumínio Billet':
            return { col: [0.80, 0.84, 0.90, 1.0], spec: [0.86, 74], bell: [0.70, 0.75, 0.82, 1.0], bellSpec: [0.82, 68] };
        case 'Magnésio':
            return { col: [0.42, 0.39, 0.34, 1.0], spec: [0.44, 32], bell: [0.35, 0.32, 0.28, 1.0], bellSpec: [0.48, 36] };
        case 'Fibra de Carbono':
            return { col: [0.13, 0.15, 0.19, 1.0], spec: [0.38, 28], bell: [0.64, 0.69, 0.76, 1.0], bellSpec: [0.80, 66] };
        case 'Titânio':
            return { col: [0.65, 0.62, 0.56, 1.0], spec: [0.78, 62], bell: [0.58, 0.55, 0.49, 1.0], bellSpec: [0.76, 60] };
        default:
            return { col: [0.56, 0.60, 0.66, 1.0], spec: [0.46, 36], bell: [0.48, 0.52, 0.58, 1.0], bellSpec: [0.50, 40] };
    }
}

getWindingStyle(windingName: string) {
    switch (windingName) {
        case 'Distribuído Litz':
            return { col: [0.79, 0.43, 0.19, 1.0], spec: [0.72, 52], barStyle: 'litz' };
        case 'Concentrado':
            return { col: [0.84, 0.45, 0.18, 1.0], spec: [0.78, 58], barStyle: 'bobbin' };
        case 'Alumínio Leve':
            return { col: [0.76, 0.80, 0.86, 1.0], spec: [0.84, 68], barStyle: 'alu' };
        default:
            return { col: [0.89, 0.49, 0.20, 1.0], spec: [0.86, 68], barStyle: 'hairpin' };
    }
}

addInverterUnit(x: number, y: number, z: number, scale = 1.0, phaseTargets: Vec3[] | null = null) {
    const inv = this.config.inverter || 'SiC Dual';
    const s = scale;
    const isTrack = inv === 'SiC Racing 1200A';
    const isGan = inv === 'GaN Alta Freq.';
    const isIgbt = inv === 'IGBT Silício';

    const wX = (isGan ? 0.34 : (isTrack ? 0.56 : 0.46)) * s;
    const hY = (isIgbt ? 0.19 : (isGan ? 0.11 : 0.15)) * s;
    const dZ = (isTrack ? 0.46 : 0.38) * s;

    const bodyCol = isTrack ? [0.16, 0.18, 0.22, 1.0] : (isGan ? [0.28, 0.33, 0.40, 1.0] : [0.60, 0.65, 0.72, 1.0]);
    const trimCol = isTrack ? [0.84, 0.64, 0.22, 1.0] : (isGan ? [0.18, 0.76, 0.74, 1.0] : (isIgbt ? [0.38, 0.44, 0.52, 1.0] : [0.52, 0.40, 0.90, 1.0]));

    // Caixa principal do inversor + tampa superior anodizada
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y, z, 0, 0, 0, wX, hY, dZ), bodyCol, [0.68, 52]);
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y + hY * 0.48, z, 0, 0, 0, wX * 0.90, hY * 0.16, dZ * 0.86), trimCol, [0.76, 60]);

    // Aletas de dissipação de calor no topo do inversor
    const finCnt = isGan ? 9 : 7;
    for (let f = 0; f < finCnt; f++) {
        const fz = z + (-0.36 + (0.72 * f) / Math.max(1, finCnt - 1)) * dZ;
        this.addPart(this.staticOpaque, 'box', this.matTRS(x, y + hY * 0.59, fz, 0, 0, 0, wX * 0.80, hY * 0.14, 0.012 * s), [0.74, 0.78, 0.84, 1.0], [0.80, 64]);
    }

    // Condensadores DC-Link laterais e conectores laranja HV (+/-)
    const C_HV_ORANGE = [0.96, 0.42, 0.08, 1.0];
    const C_COPPER = [0.88, 0.50, 0.20, 1.0];
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x - wX * 0.36, y, z, 0, 0, 0, wX * 0.24, hY * 0.78, dZ * 0.90), [0.22, 0.25, 0.31, 1.0], [0.35, 24]);
    for (const sgn of [-1, 1]) {
        const hz = z + sgn * dZ * 0.24;
        const hx = x - wX * 0.53;
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(hx, y, hz, 0, 0, Math.PI * 0.5, 0.036 * s, 0.10 * s, 0.036 * s), C_HV_ORANGE, [0.55, 38]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(hx - 0.04 * s, y, hz, 0, 0, Math.PI * 0.5, 0.022 * s, 0.06 * s, 0.022 * s), [0.84, 0.87, 0.92, 1.0], [0.84, 68]);
    }

    // Barramentos trifásicos U / V / W em cobre do inversor ao estator
    const targets = phaseTargets || [
        [x + wX * 0.16, y - hY * 1.45, z - dZ * 0.26],
        [x + wX * 0.16, y - hY * 1.45, z],
        [x + wX * 0.16, y - hY * 1.45, z + dZ * 0.26]
    ];
    for (let p = 0; p < 3; p++) {
        const pz = z + (p - 1) * dZ * 0.24;
        const pStart = [x + wX * 0.28, y - hY * 0.36, pz];
        const pMid = [x + wX * 0.34, (pStart[1] + targets[p][1]) * 0.52, (pz + targets[p][2]) * 0.5];
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(pStart[0], pStart[1], pStart[2], 0, 0, 0, 0.055 * s, 0.04 * s, 0.045 * s), C_HV_ORANGE, [0.52, 36]);
        this.addPipe(this.staticOpaque, [pStart, pMid, targets[p]], 0.020 * s, C_COPPER, [0.86, 68], [], true);
        this.hvPaths.push({ pts: [pStart, pMid, targets[p]], r: 0.028 * s, phaseOff: p * 0.22, kind: 'phase' });
    }

    return {
        hvInputPos: [x - wX * 0.55, y, z - dZ * 0.24],
        hvInputNeg: [x - wX * 0.55, y, z + dZ * 0.24]
    };
}

addEvDriveUnit({ x = 0, y = 0, z = 0, scale = 1.0, isInWheel = false, flipDir = 1, includeInverter = true, rotorIdx = 0 }) {
    const s = scale;
    const dMm = Math.max(120, Math.min(1000, Number(this.config.statorDiam) || 240));
    const lMm = Math.max(50, Math.min(1000, Number(this.config.stackLen) || 165));
    const mType = this.config.motorType || 'PMSM';
    const isAxial = mType === 'Axial Flux' || isInWheel;
    const poles = Math.max(4, Math.min(16, parseInt(String(this.config.poles), 10) || 8));
    const cooling = this.config.cooling || 'Glicol (Camisa Água)';
    const bearing = this.config.bearingType || 'Aço Padrão';
    const rotorType = this.config.rotorType || 'Neodímio N52 (V-Shape)';

    const hs = this.getHousingAppearance(this.config.housingMat || 'Alumínio Fundido');
    const wd = this.getWindingStyle(this.config.winding || 'Hairpin Cobre');

    this.setInspectMeta({
      id: 'ev-stator',
      namePt: `Estator & Carcaça ${mType}`,
      nameEn: `${mType} Stator & Housing`,
      sizePt: `Ø ${dMm} × ${lMm} mm · ${poles}P`,
      sizeEn: `Ø ${dMm} × ${lMm} mm · ${poles}P`,
      matPt: `${this.config.housingMat || 'Alumínio Fundido'} · ${this.config.winding || 'Cobre'}`,
      matEn: `${this.config.housingMat || 'Cast Aluminum'} · ${this.config.winding || 'Copper'}`,
      explode: [0, 0.92, 0],
    });

    const baseR = (0.31 + Math.min(0.42, Math.max(-0.04, (dMm - 160) / 840) * 0.42)) * s;
    const rStat = isAxial ? baseR * 1.24 : baseR;
    const lenCore = isAxial
        ? Math.max(0.14 * s, (0.14 + Math.min(0.32, Math.max(-0.02, (lMm - 60) / 940) * 0.32)) * s)
        : Math.max(0.24 * s, (0.26 + Math.min(0.68, Math.max(-0.02, (lMm - 60) / 940) * 0.68)) * s);
    const rRotor = isAxial ? rStat * 0.86 : rStat * 0.60;
    const rInnerEnd = isAxial ? rStat * 0.34 : rStat * 0.65;

    const C_CORE = [0.22, 0.25, 0.31, 1.0];
    const C_STEEL = [0.76, 0.80, 0.86, 1.0];
    const C_INSUL = [0.90, 0.92, 0.95, 1.0];
    const C_HV = [0.96, 0.42, 0.08, 1.0];

    // Eixo principal interno / veio motor (Z para hub de roda, X para motor central)
    const shaftLen = lenCore + (isAxial ? 0.36 : 0.44) * s;
    const shaftM = isInWheel
        ? this.matTRS(x, y, z, Math.PI * 0.5, 0, 0, 0.052 * s, shaftLen, 0.052 * s)
        : this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, 0.052 * s, shaftLen, 0.052 * s);
    this.addPart(this.staticOpaque, 'cyl', shaftM, [0.58, 0.63, 0.70, 1.0], [0.80, 68]);

    // Rolamentos nas tampas frontal e traseira do eixo
    const bearOff = lenCore * 0.56 + 0.045 * s;
    for (const bSide of [-1, 1]) {
        const bx = isInWheel ? x : x + bSide * bearOff;
        const bz = isInWheel ? z + bSide * bearOff : z;
        const raceR = (isAxial ? 0.12 : 0.135) * s;
        const raceM = isInWheel
            ? this.matTRS(bx, y, bz, Math.PI * 0.5, 0, 0, raceR, 0.046 * s, raceR)
            : this.matTRS(bx, y, bz, 0, 0, Math.PI * 0.5, raceR, 0.046 * s, raceR);
        this.addPart(this.staticOpaque, 'cyl', raceM, C_STEEL, [0.84, 70]);
        if (bearing === 'Magnético Ativo') {
            const torM = isInWheel
                ? this.matTRS(bx, y, bz, 0, 0, 0, raceR * 1.05, raceR * 1.05, 0.055 * s)
                : this.matTRS(bx, y, bz, 0, Math.PI * 0.5, 0, raceR * 1.05, raceR * 1.05, 0.055 * s);
            this.addPart(this.staticOpaque, 'torus', torM, [0.34, 0.42, 0.54, 1.0], [0.72, 60]);
            for (let c = 0; c < 6; c++) {
                const ca = (c * Math.PI * 2) / 6;
                const cm = isInWheel
                    ? this.matTRS(bx + Math.cos(ca) * raceR * 0.88, y + Math.sin(ca) * raceR * 0.88, bz, 0, 0, ca, 0.032 * s, 0.026 * s, 0.036 * s)
                    : this.matTRS(bx, y + Math.cos(ca) * raceR * 0.88, bz + Math.sin(ca) * raceR * 0.88, ca, 0, 0, 0.036 * s, 0.032 * s, 0.026 * s);
                this.addPart(this.staticOpaque, 'box', cm, wd.col, wd.spec);
            }
        } else {
            const ballCol = bearing === 'Cerâmica Si3N4' ? [0.14, 0.16, 0.20, 1.0] : [0.82, 0.86, 0.92, 1.0];
            const ballSpec = bearing === 'Cerâmica Si3N4' ? [0.68, 54] : [0.88, 76];
            for (let b = 0; b < 8; b++) {
                const ba = (b * Math.PI * 2) / 8;
                const br = raceR * 0.72;
                const spM = isInWheel
                    ? this.matTRS(bx + Math.cos(ba) * br, y + Math.sin(ba) * br, bz, 0, 0, 0, 0.020 * s, 0.020 * s, 0.020 * s)
                    : this.matTRS(bx, y + Math.cos(ba) * br, bz + Math.sin(ba) * br, 0, 0, 0, 0.020 * s, 0.020 * s, 0.020 * s);
                this.addPart(this.staticOpaque, 'sphere', spM, ballCol, ballSpec);
            }
        }
    }

    // Estator & Bobinagem
    const slotCount = Math.max(8, Math.min(20, poles));
    if (isInWheel) {
        // Estator toroidal pancake montado no cubo da roda (eixo Z lateral)
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y, z, Math.PI * 0.5, 0, 0, rStat * 0.96, lenCore * 0.34, rStat * 0.96), C_CORE, [0.42, 30]);
        for (let i = 0; i < slotCount; i++) {
            const a = (i * Math.PI * 2) / slotCount;
            const cr = rStat * 0.66;
            const cx = x + Math.cos(a) * cr;
            const cy = y + Math.sin(a) * cr;
            const coilH = (rStat - rInnerEnd) * 0.72;
            const coilW = Math.min(0.11 * s, (rStat * 1.45) / slotCount);
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx, cy, z, 0, 0, a, coilH, coilW, lenCore * 0.54), wd.col, wd.spec);
        }
        this.addPart(this.staticTrans, 'cyl', this.matTRS(x, y, z, Math.PI * 0.5, 0, 0, rStat * 1.07, lenCore * 1.12, rStat * 1.07), hs.col, hs.spec);
        this.addPart(this.staticOpaque, 'torus', this.matTRS(x, y, z, 0, 0, 0, rStat * 1.03, rStat * 1.03, lenCore * 0.45), hs.bell, hs.bellSpec);
        // Pinça de travão e manga de suspensão no cubo da roda
        const sideDir = z >= 0 ? 1 : -1;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x - rStat * 0.72, y + rStat * 0.56, z + sideDir * lenCore * 0.62, 0, 0, 0.48, 0.16 * s, 0.24 * s, 0.12 * s), [0.84, 0.18, 0.16, 1.0], [0.76, 58]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y - rStat * 0.54, z - sideDir * lenCore * 0.55, 0, 0, 0, 0.14 * s, rStat * 0.85, 0.11 * s), [0.34, 0.38, 0.44, 1.0], [0.58, 44]);
    } else if (isAxial) {
        // Estator central fino estilo disco Axial Flux (bobines toroidais concentradas no eixo X)
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, rStat * 0.96, lenCore * 0.34, rStat * 0.96), C_CORE, [0.42, 30]);
        for (let i = 0; i < slotCount; i++) {
            const a = (i * Math.PI * 2) / slotCount;
            const cr = rStat * 0.66;
            const cy = y + Math.cos(a) * cr;
            const cz = z + Math.sin(a) * cr;
            const coilH = (rStat - rInnerEnd) * 0.72;
            const coilW = Math.min(0.11 * s, (rStat * 1.45) / slotCount);
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, cy, cz, a, 0, 0, lenCore * 0.54, coilH, coilW), wd.col, wd.spec);
            if (wd.barStyle === 'bobbin') {
                this.addPart(this.staticOpaque, 'box', this.matTRS(x, cy, cz, a, 0, 0, lenCore * 0.58, coilH * 0.32, coilW * 1.12), C_INSUL, [0.25, 16]);
            }
        }
        // Discos exteriores da carcaça Axial Flux em corte transparente
        this.addPart(this.staticTrans, 'cyl', this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, rStat * 1.07, lenCore * 1.12, rStat * 1.07), hs.col, hs.spec);
        this.addPart(this.staticOpaque, 'torus', this.matTRS(x, y, z, 0, Math.PI * 0.5, 0, rStat * 1.03, rStat * 1.03, lenCore * 0.45), hs.bell, hs.bellSpec);
        for (let b = 0; b < 10; b++) {
            const ba = (b * Math.PI * 2) / 10;
            const br = rStat * 1.04;
            this.addPart(this.staticOpaque, 'hex', this.matTRS(x, y + Math.cos(ba) * br, z + Math.sin(ba) * br, 0, 0, Math.PI * 0.5, 0.022 * s, lenCore * 1.18, 0.022 * s), C_STEEL, [0.82, 66]);
        }
    } else {
        // Estator radial laminado + ranhuras + coroas Hairpin / Litz / Concentrado
        const lamSlices = 5;
        for (let ls = 0; ls < lamSlices; ls++) {
            const lx = x + (-0.42 + (0.84 * ls) / (lamSlices - 1)) * lenCore;
            const colLam = ls % 2 === 0 ? C_CORE : [0.16, 0.19, 0.24, 1.0];
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(lx, y, z, 0, 0, Math.PI * 0.5, rStat * 0.94, lenCore / lamSlices * 0.92, rStat * 0.94), colLam, [0.38, 28]);
        }
        for (let i = 0; i < slotCount; i++) {
            const a = (i * Math.PI * 2) / slotCount;
            const tr = rStat * 0.82;
            const ty = y + Math.cos(a) * tr;
            const tz = z + Math.sin(a) * tr;
            const toothW = Math.min(0.068 * s, (rStat * 1.35) / slotCount);
            this.addPart(this.staticOpaque, 'box', this.matTRS(x, ty, tz, a, 0, 0, lenCore * 1.02, rStat * 0.24, toothW), C_CORE, [0.40, 28]);

            // Cabeças de bobine nas extremidades front/rear do estator
            for (const endS of [-1, 1]) {
                const ex = x + endS * (lenCore * 0.54 + 0.03 * s);
                const wr = rStat * 0.78;
                const wy = y + Math.cos(a) * wr;
                const wz = z + Math.sin(a) * wr;
                if (wd.barStyle === 'hairpin') {
                    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(ex, wy, wz, a, 0, 0, 0.088 * s, rStat * 0.20, toothW * 0.86), wd.col, wd.spec);
                } else if (wd.barStyle === 'bobbin') {
                    this.addPart(this.staticOpaque, 'box', this.matTRS(ex, wy, wz, a, 0, 0, 0.065 * s, rStat * 0.23, toothW * 1.02), C_INSUL, [0.24, 16]);
                    this.addPart(this.staticOpaque, 'cyl', this.matTRS(ex, wy, wz, a, 0, 0, toothW * 0.56, rStat * 0.18, toothW * 0.56), wd.col, wd.spec);
                } else {
                    this.addPart(this.staticOpaque, 'cyl', this.matTRS(ex, wy, wz, a, 0, 0, toothW * 0.60, rStat * 0.22, toothW * 0.60), wd.col, wd.spec);
                }
            }
        }
        // Anéis coletores front/rear dos enrolamentos
        for (const endS of [-1, 1]) {
            const ex = x + endS * (lenCore * 0.58 + 0.03 * s);
            this.addPart(this.staticOpaque, 'torus', this.matTRS(ex, y, z, 0, Math.PI * 0.5, 0, rStat * 0.77, rStat * 0.77, 0.045 * s), wd.col, wd.spec);
        }

        // Carcaça exterior translúcida + tampas rígidas dianteira/traseira + parafusos estruturais
        this.addPart(this.staticTrans, 'cyl', this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, rStat * 1.07, lenCore * 1.24, rStat * 1.07), hs.col, hs.spec);
        for (const endS of [-1, 1]) {
            const bx = x + endS * (lenCore * 0.62);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(bx, y, z, 0, 0, Math.PI * 0.5, rStat * 1.09, 0.068 * s, rStat * 1.09), hs.bell, hs.bellSpec);
            for (let b = 0; b < 8; b++) {
                const ba = (b * Math.PI * 2) / 8;
                const br = rStat * 1.02;
                this.addPart(this.staticOpaque, 'hex', this.matTRS(bx + endS * 0.042 * s, y + Math.cos(ba) * br, z + Math.sin(ba) * br, 0, 0, Math.PI * 0.5, 0.022 * s, 0.045 * s, 0.022 * s), C_STEEL, [0.84, 68]);
            }
        }
    }

    // Hardware de Arrefecimento visível na carcaça
    if (isInWheel) {
        if (cooling === 'Ar (Aletas)') {
            for (let f = 0; f < 4; f++) {
                const fz = z + (-0.36 + (0.72 * f) / 3) * lenCore;
                this.addPart(this.staticTrans, 'cyl', this.matTRS(x, y, fz, Math.PI * 0.5, 0, 0, rStat * 1.13, 0.015 * s, rStat * 1.13), hs.col, hs.spec);
            }
        } else if (cooling === 'Glicol (Camisa Água)' || cooling === 'Imersão Dielétrica') {
            const cCol = cooling === 'Imersão Dielétrica' ? [0.42, 0.34, 0.68, 1.0] : [0.38, 0.44, 0.52, 1.0];
            this.addPart(this.staticTrans, 'cyl', this.matTRS(x, y, z, Math.PI * 0.5, 0, 0, rStat * 1.10, lenCore * 0.55, rStat * 1.10), cCol, [0.70, 56]);
        }
    } else if (cooling === 'Ar (Aletas)') {
        const finNum = isAxial ? 4 : 8;
        for (let f = 0; f < finNum; f++) {
            const fx = x + (-0.42 + (0.84 * f) / Math.max(1, finNum - 1)) * lenCore;
            this.addPart(this.staticTrans, 'cyl', this.matTRS(fx, y, z, 0, 0, Math.PI * 0.5, rStat * 1.15, 0.016 * s, rStat * 1.15), hs.col, hs.spec);
        }
        // Ventoinha traseira acoplada ao eixo
        this.dynamicRotors.push({
            type: 'coolingFan',
            cx: x - lenCore * 0.69,
            cy: y,
            cz: z,
            r: rStat * 0.66,
            speedMult: flipDir * 1.0,
            symmetry: 7,
            colorHub: C_STEEL,
            colorBlade: [0.64, 0.70, 0.78, 1.0]
        });
    } else if (cooling === 'Glicol (Camisa Água)') {
        // Camisa de refrigeração maquilhada na carcaça + tomadas AN metálicas (sem círculos azuis)
        const C_JACKET = [0.38, 0.43, 0.50, 1.0];
        const C_PORT = [0.72, 0.77, 0.84, 1.0];
        const C_AN = [0.22, 0.38, 0.56, 1.0];
        if (!isAxial) {
            this.addPart(this.staticTrans, 'cyl', this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, rStat * 1.10, lenCore * 0.72, rStat * 1.10), C_JACKET, [0.64, 52]);
        }
        const pIn = [x - lenCore * 0.32, y + rStat * 1.08, z + rStat * 0.40];
        const pOut = [x + lenCore * 0.32, y + rStat * 1.08, z - rStat * 0.40];
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(pIn[0], pIn[1], pIn[2], 0, 0, 0, 0.034 * s, 0.10 * s, 0.034 * s), C_PORT, [0.80, 64]);
        this.addPart(this.staticOpaque, 'hex', this.matTRS(pIn[0], pIn[1] + 0.055 * s, pIn[2], 0, 0, 0, 0.042 * s, 0.035 * s, 0.042 * s), C_AN, [0.78, 60]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(pOut[0], pOut[1], pOut[2], 0, 0, 0, 0.034 * s, 0.10 * s, 0.034 * s), C_PORT, [0.80, 64]);
        this.addPart(this.staticOpaque, 'hex', this.matTRS(pOut[0], pOut[1] + 0.055 * s, pOut[2], 0, 0, 0, 0.042 * s, 0.035 * s, 0.042 * s), C_AN, [0.78, 60]);
    } else if (cooling === 'Óleo Direto') {
        const C_BRASS = [0.82, 0.64, 0.24, 1.0];
        for (const endS of [-1, 1]) {
            this.addPart(this.staticOpaque, 'torus', this.matTRS(x + endS * (lenCore * 0.52), y, z, 0, Math.PI * 0.5, 0, rStat * 0.94, rStat * 0.94, 0.026 * s), C_BRASS, [0.80, 62]);
        }
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y - rStat * 1.04, z, 0, 0, 0, lenCore * 0.92, 0.09 * s, rStat * 0.85), [0.18, 0.21, 0.26, 1.0], [0.46, 34]);
        this.addPipe(this.staticOpaque, [
            [x - lenCore * 0.45, y - rStat * 0.98, z + rStat * 0.36],
            [x - lenCore * 0.45, y + rStat * 0.10, z + rStat * 1.05],
            [x + lenCore * 0.45, y + rStat * 0.10, z + rStat * 1.05],
            [x + lenCore * 0.45, y + rStat * 0.65, z + rStat * 0.65]
        ], 0.022 * s, C_BRASS, [0.78, 60], [1], true);
    } else if (cooling === 'Imersão Dielétrica') {
        const C_DIEL = [0.42, 0.28, 0.86, 1.0];
        this.addPart(this.staticTrans, 'bevelBox', this.matTRS(x, y, z, 0, 0, 0, lenCore * 1.15, rStat * 2.15, rStat * 2.15), [0.16, 0.24, 0.40, 1.0], [0.65, 50]);
        for (const sgn of [-1, 1]) {
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y, z + sgn * rStat * 1.16, 0, 0, 0, lenCore * 0.95, 0.14 * s, 0.07 * s), C_DIEL, [0.72, 56]);
        }
    }

    // Rotor dinâmico registado para animação em renderGL
    this.dynamicEvRotors.push({
        cx: x,
        cy: y,
        cz: z,
        rRotor,
        lenCore,
        poles,
        rotorType,
        motorType: mType,
        isAxial,
        isInWheel,
        scale: s,
        speedMult: flipDir,
        angle: rotorIdx * 0.42
    });

    // Bloco de terminais trifásicos + Inversor opcional montado acima da unidade
    const termY = y + rStat * 1.07;
    this.setInspectMeta({
      id: 'ev-inverter',
      namePt: `Inversor & Barramento HV`,
      nameEn: `Inverter & HV Busbar`,
      sizePt: `${Math.round(this.config.voltage || 800)} V · ${Math.round(this.config.currentLimit || 650)} A`,
      sizeEn: `${Math.round(this.config.voltage || 800)} V · ${Math.round(this.config.currentLimit || 650)} A`,
      matPt: `${this.config.inverter || 'SiC MOSFET'} · Alumínio CNC`,
      matEn: `${this.config.inverter || 'SiC MOSFET'} · CNC Aluminum`,
      explode: [0, 2.05, 0],
    });
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, termY, z, 0, 0, 0, 0.16 * s, 0.07 * s, 0.24 * s), C_HV, [0.54, 40]);

    let hvPorts = null;
    if (includeInverter) {
        const phaseTargets = [
            [x, termY + 0.02 * s, z - 0.07 * s],
            [x, termY + 0.02 * s, z],
            [x, termY + 0.02 * s, z + 0.07 * s]
        ];
        hvPorts = this.addInverterUnit(x - 0.04 * s, termY + 0.26 * s, z, s * 0.88, phaseTargets);
    }
    this.setInspectMeta(null);

    return {
        x, y, z, rStat, lenCore, shaftR: 0.052 * s,
        termTop: [x, termY + 0.03 * s, z],
        hvPorts
    };
}

addEvGearboxModel(xOrigin: number, zCenter: number, scale = 1.0, showHalfShafts = true, dir = 1) {
    const s = scale;
    const gb = this.config.gearboxType || 'Redutor 1V Direto';
    const diffType = this.config.diffType || 'Diferencial Aberto';
    const fd = Math.max(5.5, Math.min(14.5, parseFloat(String(this.config.finalDrive)) || 9.73));
    const fdNorm = (fd - 6.8) / (13.5 - 6.8);

    const C_CASE = [0.52, 0.57, 0.64, 1.0];
    const C_GEAR = [0.76, 0.80, 0.86, 1.0];
    const C_BRONZE = [0.80, 0.60, 0.24, 1.0];
    const C_AXLE = [0.22, 0.26, 0.34, 1.0];
    const C_ELSD = [0.20, 0.56, 0.92, 1.0];
    const C_BOOT = [0.10, 0.12, 0.15, 1.0];

    const ringR = (0.28 + fdNorm * 0.11) * s;
    const pinR = (0.145 - fdNorm * 0.025) * s;
    const caseR = Math.max(ringR * 1.24, 0.39 * s);
    const isCoaxial = gb === 'Coaxial Direto';
    const isEcvt = gb === 'E-CVT Planetária';
    const isTwoSpd = gb === 'Caixa EV 2V';
    const d = dir < 0 ? -1 : 1;

    const xPin = xOrigin - d * (isCoaxial ? 0.08 : 0.18) * s;
    const xMid = xOrigin + d * 0.04 * s;
    const xDiff = isCoaxial ? xOrigin + d * 0.12 * s : xOrigin + d * 0.24 * s;

    const crownGearR = ringR * 0.88;
    const boxW = Math.max(0.46 * s, crownGearR * 2.28);
    const boxH = Math.max(ringR * 2.10, crownGearR * 2.28);
    const boxD = Math.max(ringR * 2.14, crownGearR * 2.32);

    // Carcaça redutora EV em corte translúcido + parafusos de união
    this.setInspectMeta({
      id: 'ev-gearbox',
      namePt: `Redutor & Diferencial EV`,
      nameEn: `EV Reducer & Differential`,
      sizePt: `${gb} · ${fd.toFixed(2)}:1`,
      sizeEn: `${gb} · ${fd.toFixed(2)}:1`,
      matPt: `Alumínio Fundido · Aço Cementado`,
      matEn: `Cast Aluminum · Hardened Steel`,
      explode: [d * 1.85, 0.65, 0],
    });
    this.addPart(this.staticTrans, 'cyl', this.matTRS(xOrigin, 0, zCenter, 0, 0, Math.PI * 0.5, caseR, 0.58 * s, caseR), C_CASE, [0.48, 36]);
    this.addPart(this.staticTrans, 'bevelBox', this.matTRS(xDiff, 0, zCenter, 0, 0, 0, boxW, boxH, boxD), C_CASE, [0.46, 34]);
    for (let b = 0; b < 8; b++) {
        const ba = (b * Math.PI * 2) / 8;
        const br = caseR * 0.96;
        this.addPart(this.staticOpaque, 'hex', this.matTRS(xOrigin - d * 0.26 * s, Math.cos(ba) * br, zCenter + Math.sin(ba) * br, 0, 0, Math.PI * 0.5, 0.020 * s, 0.04 * s, 0.020 * s), C_GEAR, [0.82, 66]);
    }

    // Veio de entrada + carreto primário
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(xPin - d * 0.08 * s, 0, zCenter, 0, 0, Math.PI * 0.5, 0.045 * s, 0.34 * s, 0.045 * s), C_GEAR, [0.78, 62]);
    this.dynamicRotors.push({
        type: 'evGear',
        cx: xPin,
        cy: 0,
        cz: zCenter,
        r: pinR * 0.94,
        thick: 0.095 * s,
        speedMult: d * 1.0,
        symmetry: 14,
        colorRim: C_GEAR
    });

    if (isEcvt || isCoaxial) {
        // Engrenagem planetária epicicloidal contida na carcaça (Sol central + 3 satélites, sem anéis/toros exteriores)
        const sunR = Math.min(pinR * 0.90, caseR * 0.32);
        const planetR = Math.min(pinR * 0.56, caseR * 0.20);
        const orbR = sunR + planetR;
        this.dynamicRotors.push({
            type: 'evGear',
            cx: xMid,
            cy: 0,
            cz: zCenter,
            r: sunR * 0.90,
            thick: 0.090 * s,
            speedMult: d * 1.0,
            symmetry: 14,
            colorRim: C_GEAR
        });
        this.addPart(this.staticOpaque, 'cyl', this.matTRS((xMid + xDiff) * 0.5, 0, zCenter, 0, 0, Math.PI * 0.5, 0.040 * s, Math.max(0.14 * s, Math.abs(xDiff - xMid)), 0.040 * s), C_GEAR, [0.76, 60]);
        for (let p = 0; p < 3; p++) {
            const pa = (p * Math.PI * 2) / 3;
            this.dynamicRotors.push({
                type: 'evGear',
                cx: xMid,
                cy: Math.cos(pa) * orbR,
                cz: zCenter + Math.sin(pa) * orbR,
                r: planetR,
                thick: 0.082 * s,
                speedMult: -d * 1.45,
                symmetry: 12,
                colorRim: C_BRONZE
            });
        }
        if (isEcvt) {
            // Atuador interno da planetária E-CVT alojado no topo interior da carcaça
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMid, caseR * 0.78, zCenter, 0, 0, Math.PI * 0.5, 0.048 * s, 0.14 * s, 0.048 * s), C_ELSD, [0.72, 56]);
        }
    } else {
        // Contra-eixo paralelo (layshaft) + segundo estágio para Caixa EV 2V dentro da carcaça
        const yLay = -caseR * 0.42;
        const zLay = zCenter + caseR * 0.26;
        const distLay = Math.hypot(yLay, zLay - zCenter);
        const layGear1R = Math.min(pinR * 1.38, (caseR * 0.90 - distLay) / 1.04);
        const layGear2R = isTwoSpd
            ? Math.min(pinR * 1.10, (caseR * 0.88 - distLay) / 1.04)
            : Math.min(pinR * 0.86, (caseR * 0.86 - distLay) / 1.04);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMid, yLay, zLay, 0, 0, Math.PI * 0.5, 0.036 * s, 0.42 * s, 0.036 * s), C_GEAR, [0.76, 60]);
        this.dynamicRotors.push({
            type: 'evGear',
            gearIndex: 1,
            cx: xPin,
            cy: yLay,
            cz: zLay,
            r: layGear1R,
            thick: 0.088 * s,
            speedMult: -d * 0.68,
            symmetry: 18,
            colorRim: C_GEAR
        });
        this.dynamicRotors.push({
            type: 'evGear',
            gearIndex: isTwoSpd ? 2 : 1,
            cx: xMid + d * 0.08 * s,
            cy: yLay,
            cz: zLay,
            r: layGear2R,
            thick: 0.078 * s,
            speedMult: -d * 0.68,
            symmetry: 14,
            colorRim: isTwoSpd ? C_BRONZE : C_GEAR
        });
        this.evGearShiftMetas.push({
            gear1X: xPin,
            gear2X: xMid + d * 0.08 * s,
            yLay,
            zLay,
            zCenter,
            caseR,
            s,
            isTwoSpd,
        });
        if (isTwoSpd) {
            // Tambor de embraiagem multidisco e atuador de troca da 2ª velocidade alojados na carcaça
            this.dynamicRotors.push({
                type: 'evGear',
                isEvClutchDrum: true,
                cx: xMid - d * 0.04 * s,
                cy: 0,
                cz: zCenter,
                r: Math.min(pinR * 1.24, caseR * 0.44),
                thick: 0.070 * s,
                speedMult: d * 0.82,
                symmetry: 16,
                colorRim: C_BRONZE
            });
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xMid, caseR * 0.78, zCenter, 0, 0, 0, 0.16 * s, 0.07 * s, 0.12 * s), [0.84, 0.30, 0.20, 1.0], [0.68, 52]);
        }
    }

    // Coroa final do diferencial (montada no plano Z para rodar com os semi-eixos)
    this.dynamicRotors.push({
        type: 'zAxle',
        cx: xDiff,
        cy: 0,
        cz: zCenter,
        ringR: crownGearR,
        shaftR: 0.042 * s,
        spanZ: showHalfShafts ? 0.78 * s : 0.28 * s,
        speedMult: 1.0 / (fd / 9.73),
        isOutputDrive: true,
        diffType,
        C_GEAR,
        C_BRONZE,
        C_AXLE,
        C_BOOT,
        C_ELSD,
        showHalfShafts
    });

    if (diffType === 'e-LSD Vetorizado') {
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(xDiff + boxW * 0.26, 0.06 * s, zCenter + boxD * 0.26, Math.PI * 0.5, 0, 0, 0.068 * s, 0.14 * s, 0.068 * s), C_ELSD, [0.76, 62]);
    }
    this.setInspectMeta(null);
}

buildStandaloneGearboxScene() {
    this.addEvGearboxModel(0, 0, 1.18, true);
    this.sceneCenterX = 0;
    this.baseDist = 3.8;
}

addHvBatteryPack(cx: number, cy: number, cz: number, lenX: number, widthZ: number) {
    const chem = this.config.batteryChem || 'NMC 811';
    const cellFmt = this.config.cellFormat || 'Prismática';
    const packArch = this.config.packArch || 'Skateboard (Piso)';
    const kwh = Math.max(20, Math.min(250, Number(this.config.batteryKwh) || 85));
    const thickY = 0.23 + (kwh - 20) / 230 * 0.12;

    const C_TRAY = packArch === 'Estrutural 800V' ? [0.15, 0.18, 0.24, 1.0] : [0.22, 0.26, 0.32, 1.0];
    const C_COOLPLATE = [0.22, 0.38, 0.48, 1.0];
    const C_HV_ORANGE = [0.96, 0.42, 0.08, 1.0];
    const C_COPPER = [0.86, 0.52, 0.22, 1.0];
    const C_STEEL = [0.76, 0.80, 0.86, 1.0];

    let cellCol = [0.46, 0.38, 0.86, 1.0];
    let cellSpec = [0.68, 52];
    if (chem === 'LFP (LiFePO4)') {
        cellCol = [0.24, 0.62, 0.66, 1.0];
        cellSpec = [0.56, 42];
    } else if (chem === 'NCA Performance') {
        cellCol = [0.22, 0.48, 0.84, 1.0];
        cellSpec = [0.76, 60];
    } else if (chem === 'Estado Sólido') {
        cellCol = [0.80, 0.66, 0.28, 1.0];
        cellSpec = [0.84, 68];
    } else if (chem === 'Supercondensador') {
        cellCol = [0.16, 0.78, 0.72, 1.0];
        cellSpec = [0.80, 64];
    }

    // Base arrefecida + chapa térmica inferior + tampa superior em corte transparente
    this.setInspectMeta({
      id: 'ev-battery',
      namePt: `Pack Bateria HV · ${packArch}`,
      nameEn: `HV Battery Pack · ${packArch}`,
      sizePt: `${kwh} kWh · ${Math.round(lenX * 920)}×${Math.round(widthZ * 920)} mm`,
      sizeEn: `${kwh} kWh · ${Math.round(lenX * 920)}×${Math.round(widthZ * 920)} mm`,
      matPt: `${chem} (${cellFmt})`,
      matEn: `${chem} (${cellFmt})`,
      explode: [0, 0.12, 2.1],
    });
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx, cy - thickY * 0.46, cz, 0, 0, 0, lenX * 1.04, 0.044, widthZ * 1.04), C_TRAY, [0.52, 38]);
    this.addPart(this.staticOpaque, 'box', this.matTRS(cx, cy - thickY * 0.36, cz, 0, 0, 0, lenX * 0.96, 0.020, widthZ * 0.96), C_COOLPLATE, [0.64, 48]);
    this.addPart(this.staticTrans, 'bevelBox', this.matTRS(cx, cy + 0.02, cz, 0, 0, 0, lenX, thickY, widthZ), [0.32, 0.38, 0.48, 1.0], [0.56, 46]);

    // Travessas laterais contra impacto e pernos perimetrais
    for (const sz of [-1, 1]) {
        const railZ = cz + sz * widthZ * 0.51;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx, cy, railZ, 0, 0, 0, lenX * 1.03, thickY * 0.85, 0.058), [0.44, 0.48, 0.54, 1.0], [0.62, 46]);
        for (let lb = 0; lb < 5; lb++) {
            const lx = cx + (-0.42 + (0.84 * lb) / 4) * lenX;
            this.addPart(this.staticOpaque, 'hex', this.matTRS(lx, cy + thickY * 0.44, railZ, 0, 0, 0, 0.022, 0.032, 0.022), C_STEEL, [0.84, 68]);
        }
    }

    // Bocais hidráulicos de refrigeração da placa base (dianteira)
    for (const sz of [-1, 1]) {
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx - lenX * 0.54, cy - thickY * 0.28, cz + sz * widthZ * 0.26, 0, 0, Math.PI * 0.5, 0.026, 0.11, 0.026), [0.54, 0.62, 0.72, 1.0], [0.80, 62]);
    }

    if (packArch === 'Estrutural 800V') {
        for (let r = 0; r < 3; r++) {
            const rxPos = cx + (-0.26 + r * 0.26) * lenX;
            this.addPart(this.staticOpaque, 'box', this.matTRS(rxPos, cy + thickY * 0.05, cz, 0, 0, 0, 0.032, thickY * 0.80, widthZ * 0.94), [0.28, 0.32, 0.38, 1.0], [0.64, 48]);
        }
    }

    // Módulos internos consoante formato escolhido (Prismática, 4680, Blade, Pouch)
    if (cellFmt === 'Cilíndrica 4680') {
        const rows = 9, cols = 6;
        const cellH = thickY * 0.68;
        for (let rx = 0; rx < rows; rx++) {
            const mx = cx + (-0.39 + (0.72 * rx) / (rows - 1)) * lenX;
            for (let czIdx = 0; czIdx < cols; czIdx++) {
                const mz = cz + (-0.37 + (0.74 * czIdx) / (cols - 1)) * widthZ;
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(mx, cy - 0.01, mz, 0, 0, 0, 0.052, cellH, 0.052), [0.74, 0.79, 0.86, 1.0], [0.84, 68]);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(mx, cy + cellH * 0.50, mz, 0, 0, 0, 0.024, 0.014, 0.024), cellCol, cellSpec);
            }
            this.addPart(this.staticOpaque, 'box', this.matTRS(mx, cy + cellH * 0.53, cz, 0, 0, 0, 0.026, 0.012, widthZ * 0.80), C_COPPER, [0.84, 64]);
        }
    } else if (cellFmt === 'Blade (Lâmina)') {
        const blades = 11;
        const bladeH = thickY * 0.66;
        for (let bx = 0; bx < blades; bx++) {
            const mx = cx + (-0.41 + (0.76 * bx) / (blades - 1)) * lenX;
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(mx, cy - 0.01, cz, 0, 0, 0, (lenX * 0.66) / blades, bladeH, widthZ * 0.86), cellCol, cellSpec);
            this.addPart(this.staticOpaque, 'box', this.matTRS(mx, cy + bladeH * 0.51, cz + widthZ * 0.34, 0, 0, 0, (lenX * 0.55) / blades, 0.014, 0.065), C_COPPER, [0.82, 62]);
        }
    } else if (cellFmt === 'Pouch (Bolsa)') {
        const stacks = 6;
        const pouchH = thickY * 0.70;
        for (let sx = 0; sx < stacks; sx++) {
            const mx = cx + (-0.39 + (0.72 * sx) / (stacks - 1)) * lenX;
            for (const sgn of [-1, 1]) {
                const mz = cz + sgn * widthZ * 0.23;
                this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(mx, cy - 0.01, mz, 0, 0, 0, (lenX * 0.64) / stacks, pouchH, widthZ * 0.38), [0.76, 0.79, 0.84, 1.0], [0.80, 62]);
                this.addPart(this.staticOpaque, 'box', this.matTRS(mx, cy + pouchH * 0.52, mz, 0, 0, 0, (lenX * 0.50) / stacks, 0.020, widthZ * 0.14), C_COPPER, [0.84, 66]);
            }
        }
    } else {
        // Prismática (módulos padrão)
        const rowsX = chem === 'LFP (LiFePO4)' ? 8 : 5;
        const colsZ = chem === 'LFP (LiFePO4)' ? 1 : 2;
        for (let rx = 0; rx < rowsX; rx++) {
            const mx = cx + (-0.39 + (0.72 * rx) / Math.max(1, rowsX - 1)) * lenX;
            for (let czIdx = 0; czIdx < colsZ; czIdx++) {
                const mz = colsZ === 1 ? cz : cz + (czIdx === 0 ? -0.23 : 0.23) * widthZ;
                const mwX = (lenX * 0.68) / rowsX;
                const mwZ = (widthZ * 0.82) / colsZ;
                const mhY = thickY * (chem === 'Estado Sólido' ? 0.55 : 0.70);
                this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(mx, cy - 0.01, mz, 0, 0, 0, mwX, mhY, mwZ), cellCol, cellSpec);
                this.addPart(this.staticOpaque, 'box', this.matTRS(mx, cy + mhY * 0.52, mz, 0, 0, 0, mwX * 0.85, 0.014, mwZ * 0.28), C_COPPER, [0.80, 62]);
            }
        }
    }

    if (packArch === 'T-Pack Central') {
        const spineH = thickY * 0.72;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx - lenX * 0.04, cy + thickY * 0.78, cz, 0, 0, 0, lenX * 0.56, spineH, widthZ * 0.26), cellCol, cellSpec);
        this.addPart(this.staticTrans, 'bevelBox', this.matTRS(cx - lenX * 0.04, cy + thickY * 0.80, cz, 0, 0, 0, lenX * 0.60, spineH * 1.15, widthZ * 0.30), C_TRAY, [0.56, 44]);
        this.addPart(this.staticOpaque, 'box', this.matTRS(cx - lenX * 0.04, cy + thickY * 1.16, cz, 0, 0, 0, lenX * 0.50, 0.022, 0.06), C_HV_ORANGE, [0.58, 42]);
    }

    if (chem === 'Supercondensador') {
        // Bancos de supercondensadores cilíndricos no topo dianteiro do pack
        for (let sc = 0; sc < 6; sc++) {
            const scz = cz + (-0.32 + (0.64 * sc) / 5) * widthZ;
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx - lenX * 0.34, cy + thickY * 0.32, scz, 0, 0, Math.PI * 0.5, 0.044, 0.22, 0.044), [0.18, 0.80, 0.74, 1.0], [0.82, 66]);
        }
    }

    // Unidade BMS e Caixa de Contactores HV (BDU)
    const xBdu = cx + lenX * 0.42;
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xBdu, cy + thickY * 0.42, cz, 0, 0, 0, 0.28, 0.14, 0.36), [0.14, 0.16, 0.22, 1.0], [0.46, 36]);
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xBdu, cy + thickY * 0.52, cz, 0, 0, 0, 0.18, 0.04, 0.22), C_HV_ORANGE, [0.58, 42]);
    // Barramento coletor HV central
    this.addPart(this.staticOpaque, 'box', this.matTRS(cx, cy + thickY * 0.36, cz, 0, 0, 0, lenX * 0.76, 0.018, 0.044), C_HV_ORANGE, [0.56, 40]);
    this.setInspectMeta(null);

    return {
        frontHv: [cx - lenX * 0.48, cy + thickY * 0.22, cz],
        rearHv: [cx + lenX * 0.48, cy + thickY * 0.22, cz]
    };
}

buildStandaloneBatteryScene() {
    this.addHvBatteryPack(0, 0, 0, 2.35, 1.48);
    this.sceneCenterX = 0;
    this.baseDist = 3.9;
}

routeHvConduit(pA: Vec3, pB: Vec3, r = 0.026) {
    const C_HV_ORANGE = [0.96, 0.42, 0.08, 1.0];
    const mx = (pA[0] + pB[0]) * 0.5;
    const my = Math.max(pA[1], pB[1]) + 0.08;
    const mz = (pA[2] + pB[2]) * 0.5;
    const pts = [pA, [mx, my, mz], pB];
    this.addPipe(this.staticOpaque, pts, r, C_HV_ORANGE, [0.58, 42], [], true);
    this.hvPaths.push({ pts, r: r * 1.45, phaseOff: 0.15, kind: 'hv' });
}

public override samplePolyline(pts: Vec3[], t: number): any {
    if (!pts || !pts.length) return [0, 0, 0];
    if (pts.length === 1 || t <= 0) return pts[0];
    if (t >= 1) return pts[pts.length - 1];
    let totalLen = 0;
    const segLens = [];
    for (let i = 0; i < pts.length - 1; i++) {
        const d = Math.hypot(
            pts[i + 1][0] - pts[i][0],
            pts[i + 1][1] - pts[i][1],
            pts[i + 1][2] - pts[i][2]
        );
        segLens.push(d);
        totalLen += d;
    }
    if (totalLen < 1e-6) return pts[0];
    let target = Math.max(0, Math.min(1, t)) * totalLen;
    for (let i = 0; i < segLens.length; i++) {
        const seg = segLens[i];
        if (target <= seg || i === segLens.length - 1) {
            const f = seg > 1e-6 ? Math.max(0, Math.min(1, target / seg)) : 0;
            const a = pts[i], b = pts[i + 1];
            return [
                a[0] + (b[0] - a[0]) * f,
                a[1] + (b[1] - a[1]) * f,
                a[2] + (b[2] - a[2]) * f
            ];
        }
        target -= seg;
    }
    return pts[pts.length - 1];
}

/** Same motors, reducers and battery, with each differential on the car's own axle. */
private coreLength(s: number): number {
    const l = Math.max(50, Math.min(1000, Number(this.config.stackLen) || 165));
    return this.config.motorType === 'Axial Flux'
        ? Math.max(0.14, 0.14 + Math.min(0.32, Math.max(-0.02, (l - 60) / 940) * 0.32)) * s
        : Math.max(0.24, 0.26 + Math.min(0.68, Math.max(-0.02, (l - 60) / 940) * 0.68)) * s;
}

private buildMountedScene(topo: string, m: NonNullable<EvViewerConfig['mount']>) {
    const pack = this.addHvBatteryPack(0, m.pack.y, 0, m.pack.len, m.pack.width);
    if (topo === 'In-Wheel') {
        for (const dir of [-1, 1]) {
            const axX = dir * (m.halfWheelbase - 0.75);
            const inv = this.addInverterUnit(axX, 0.3, 0, 0.86);
            this.routeHvConduit(dir < 0 ? pack.frontHv : pack.rearHv, inv.hvInputPos, 0.026);
            for (const side of [-1, 1]) {
                const u = this.addEvDriveUnit({ x: dir * m.halfWheelbase, y: 0, z: side * (m.halfTrack - 0.42), scale: 0.78, isInWheel: true, flipDir: dir, includeInverter: false, rotorIdx: dir + 1 + (side + 1) / 2 });
                this.routeHvConduit([axX, 0.3, side * 0.16], u.termTop, 0.022);
            }
        }
        return;
    }
    const pairs = { front: topo === 'Quad', rear: topo === 'Quad' || topo === 'Tri' };
    let idx = 0;
    for (const dir of [-1, 1]) {
        if (topo === 'Single' && (dir < 0) !== m.frontDrive) continue;
        const paired = dir < 0 ? pairs.front : pairs.rear;
        const s = paired ? 0.78 : 0.96;
        const gs = paired ? 0.64 : 0.88;
        for (const z of paired ? [-0.5, 0.5] : [0]) {
            const xGear = dir * (m.halfWheelbase - 0.24 * gs);
            const u = this.addEvDriveUnit({ x: xGear - dir * (this.coreLength(s) * 0.62 + 0.22), y: 0, z, scale: s, flipDir: dir, includeInverter: true, rotorIdx: idx++ });
            if (u.hvPorts) this.routeHvConduit(dir < 0 ? pack.frontHv : pack.rearHv, u.hvPorts.hvInputPos, 0.026);
            this.addEvGearboxModel(xGear, z, gs, false, dir);
        }
    }
}

rebuildScene() {
    this.staticOpaque = [];
    this.staticTrans = [];
    this.envOpaque = [];
    this.dynamicRotors = [];
    this.dynamicEvRotors = [];
    this.hvPaths = [];
    this.evGearShiftMetas = [];
    this.crankAngle = 0;

    const viewMode = this.config.viewMode || 'engine';
    if (viewMode === 'gearbox') {
        this.buildStandaloneGearboxScene();
        this.ensureSceneEnv();
        return;
    }
    if (viewMode === 'battery') {
        this.buildStandaloneBatteryScene();
        this.ensureSceneEnv();
        return;
    }

    const topo = this.config.topology || 'Single';
    if (this.config.mount) {
        this.buildMountedScene(topo, this.config.mount);
        return;
    }
    const isAll = viewMode === 'all';
    let units = [];
    let xMinAll = -1.2;
    let xMaxAll = 1.2;
    let maxSpanZ = 1.1;

    if (topo === 'Single') {
        const u = this.addEvDriveUnit({ x: isAll ? 1.55 : 0.0, y: 0, z: 0, scale: isAll ? 1.02 : 1.08, flipDir: 1, includeInverter: true, rotorIdx: 0 });
        units.push(u);
        if (isAll) {
            this.addEvGearboxModel(u.x + u.lenCore * 0.65 + 0.24, 0, 0.94, true, 1);
            const pack = this.addHvBatteryPack(-0.28, -0.26, 0, 2.10, 1.28);
            if (u.hvPorts) this.routeHvConduit(pack.rearHv, u.hvPorts.hvInputPos, 0.028);
            xMinAll = -1.55;
            xMaxAll = 2.45;
            maxSpanZ = 1.25;
        } else {
            this.sceneCenterX = 0.0;
            this.baseDist = 3.15;
            this.ensureSceneEnv();
            return;
        }
    } else if (topo === 'Dual') {
        const xF = isAll ? -1.85 : -1.02;
        const xR = isAll ? 1.85 : 1.02;
        const uF = this.addEvDriveUnit({ x: xF, y: 0, z: 0, scale: 0.90, flipDir: -1, includeInverter: true, rotorIdx: 0 });
        const uR = this.addEvDriveUnit({ x: xR, y: 0, z: 0, scale: 0.96, flipDir: 1, includeInverter: true, rotorIdx: 1 });
        units.push(uF, uR);
        if (isAll) {
            this.addEvGearboxModel(xF - uF.lenCore * 0.62 - 0.22, 0, 0.84, true, -1);
            this.addEvGearboxModel(xR + uR.lenCore * 0.62 + 0.22, 0, 0.88, true, 1);
            const pack = this.addHvBatteryPack(0, -0.26, 0, 2.25, 1.32);
            if (uF.hvPorts) this.routeHvConduit(pack.frontHv, uF.hvPorts.hvInputPos, 0.026);
            if (uR.hvPorts) this.routeHvConduit(pack.rearHv, uR.hvPorts.hvInputPos, 0.026);
            xMinAll = -2.65;
            xMaxAll = 2.65;
        } else {
            xMinAll = -1.65;
            xMaxAll = 1.65;
        }
        maxSpanZ = 1.15;
    } else if (topo === 'Tri') {
        const xF = isAll ? -1.90 : -1.06;
        const xR = isAll ? 1.82 : 1.02;
        const uF = this.addEvDriveUnit({ x: xF, y: 0, z: 0, scale: 0.88, flipDir: -1, includeInverter: true, rotorIdx: 0 });
        const uRL = this.addEvDriveUnit({ x: xR, y: 0, z: -0.58, scale: 0.80, flipDir: 1, includeInverter: true, rotorIdx: 1 });
        const uRR = this.addEvDriveUnit({ x: xR, y: 0, z: 0.58, scale: 0.80, flipDir: 1, includeInverter: true, rotorIdx: 2 });
        units.push(uF, uRL, uRR);
        if (isAll) {
            this.addEvGearboxModel(xF - uF.lenCore * 0.60 - 0.20, 0, 0.82, true, -1);
            this.addEvGearboxModel(xR + uRL.lenCore * 0.58 + 0.16, -0.58, 0.68, false, 1);
            this.addEvGearboxModel(xR + uRR.lenCore * 0.58 + 0.16, 0.58, 0.68, false, 1);
            const pack = this.addHvBatteryPack(0, -0.26, 0, 2.25, 1.36);
            if (uF.hvPorts) this.routeHvConduit(pack.frontHv, uF.hvPorts.hvInputPos, 0.026);
            if (uRL.hvPorts) this.routeHvConduit(pack.rearHv, uRL.hvPorts.hvInputPos, 0.024);
            if (uRR.hvPorts) this.routeHvConduit(pack.rearHv, uRR.hvPorts.hvInputPos, 0.024);
            xMinAll = -2.65;
            xMaxAll = 2.55;
        } else {
            xMinAll = -1.68;
            xMaxAll = 1.65;
        }
        maxSpanZ = 1.35;
    } else if (topo === 'Quad') {
        const xF = isAll ? -1.88 : -1.04;
        const xR = isAll ? 1.88 : 1.04;
        const uFL = this.addEvDriveUnit({ x: xF, y: 0, z: -0.56, scale: 0.78, flipDir: -1, includeInverter: true, rotorIdx: 0 });
        const uFR = this.addEvDriveUnit({ x: xF, y: 0, z: 0.56, scale: 0.78, flipDir: -1, includeInverter: true, rotorIdx: 1 });
        const uRL = this.addEvDriveUnit({ x: xR, y: 0, z: -0.56, scale: 0.78, flipDir: 1, includeInverter: true, rotorIdx: 2 });
        const uRR = this.addEvDriveUnit({ x: xR, y: 0, z: 0.56, scale: 0.78, flipDir: 1, includeInverter: true, rotorIdx: 3 });
        units.push(uFL, uFR, uRL, uRR);
        if (isAll) {
            this.addEvGearboxModel(xF - uFL.lenCore * 0.58 - 0.14, -0.56, 0.64, false, -1);
            this.addEvGearboxModel(xF - uFR.lenCore * 0.58 - 0.14, 0.56, 0.64, false, -1);
            this.addEvGearboxModel(xR + uRL.lenCore * 0.58 + 0.14, -0.56, 0.64, false, 1);
            this.addEvGearboxModel(xR + uRR.lenCore * 0.58 + 0.14, 0.56, 0.64, false, 1);
            const pack = this.addHvBatteryPack(0, -0.26, 0, 2.15, 1.32);
            for (const uu of [uFL, uFR]) {
                if (uu.hvPorts) this.routeHvConduit(pack.frontHv, uu.hvPorts.hvInputPos, 0.022);
            }
            for (const uu of [uRL, uRR]) {
                if (uu.hvPorts) this.routeHvConduit(pack.rearHv, uu.hvPorts.hvInputPos, 0.022);
            }
            xMinAll = -2.65;
            xMaxAll = 2.65;
        } else {
            xMinAll = -1.65;
            xMaxAll = 1.65;
        }
        maxSpanZ = 1.35;
    } else {
        // In-Wheel: 4 motores pancake diretamente nos cubos das rodas + inversores montados em subchassis
        const corners = [
            [-1.55, -0.05, -1.16],
            [-1.55, -0.05, 1.16],
            [1.55, -0.05, -1.16],
            [1.55, -0.05, 1.16]
        ];
        for (const axX of [-1.15, 1.15]) {
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(axX, 0.09, 0, 0, 0, 0, 0.24, 0.045, 0.68), [0.24, 0.28, 0.34, 1.0], [0.56, 42]);
        }
        const invF = this.addInverterUnit(-1.15, 0.22, 0, 0.86);
        const invR = this.addInverterUnit(1.15, 0.22, 0, 0.86);
        corners.forEach((c, idx) => {
            const u = this.addEvDriveUnit({
                x: c[0], y: c[1], z: c[2],
                scale: 0.78, isInWheel: true, flipDir: idx < 2 ? -1 : 1, includeInverter: false, rotorIdx: idx
            });
            const axX = idx < 2 ? -1.15 : 1.15;
            const sideZ = (c[2] < 0 ? -1 : 1) * 0.16;
            this.routeHvConduit([axX, 0.20, sideZ], u.termTop, 0.022);
            units.push(u);
        });
        if (isAll) {
            const pack = this.addHvBatteryPack(0, -0.24, 0, 2.05, 1.30);
            this.routeHvConduit(pack.frontHv, invF.hvInputPos, 0.026);
            this.routeHvConduit(pack.rearHv, invR.hvInputPos, 0.026);
        }
        xMinAll = -2.25;
        xMaxAll = 2.25;
        maxSpanZ = 1.65;
    }

    this.sceneCenterX = (xMinAll + xMaxAll) * 0.5;
    this.baseDist = Math.max(4.6, (xMaxAll - xMinAll) * 1.18 + maxSpanZ * 1.05);
    this.ensureSceneEnv();
}

renderGL() {
    const gl = this.gl;
    if (!gl) return;
    if (!gl) return;
    const w = this.canvas.width, h = this.canvas.height;
    if (!w || !h) return;
    gl.viewport(0, 0, w, h);
    const studioOn = appState.isStudioBgEnabled();
    const cadRealism = appState.isCadRealismEnabled() ? 1.0 : 0.0;
    const cinematicOn = appState.isFineTunerEnabled() || this.assemblyAnimActive ? 1.0 : 0.0;
    if (studioOn) {
        if (cinematicOn > 0.5 || cadRealism > 0.5) {
            gl.clearColor(0.003, 0.004, 0.007, 1.0);
        } else {
            gl.clearColor(0.012, 0.014, 0.020, 1.0);
        }
    } else {
        gl.clearColor(0, 0, 0, 0);
    }
    if (!this.embedded) gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const { eye, viewProj } = this.computeCameraFraming(w, h);
    this.syncRenderFrameHover(viewProj);
    const lowPerf = (appState.isPerfEnabled()) ? 1.0 : 0.0;
    this.meshes = (lowPerf > 0.5 && this.loMeshes) ? this.loMeshes : (this.hiMeshes || this.meshes);
    gl.uniformMatrix4fv(this.loc.uViewProj, false, viewProj);
    gl.uniform1f(this.loc.uLowPerf, lowPerf);
    if (this.loc.uCinematic) gl.uniform1f(this.loc.uCinematic, cinematicOn);
    if (this.loc.uCadRealism) gl.uniform1f(this.loc.uCadRealism, cadRealism);
    gl.uniform3fv(this.loc.uCamPos, eye);
    this._boundMesh = null;

    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    if (!this._staticSorted && this.staticOpaque.length > 1) {
        this.staticOpaque.sort((a, b) => (a.type < b.type ? -1 : (a.type > b.type ? 1 : 0)));
        this._staticSorted = true;
    }

    this.drawPartListWithAssembly(this.staticOpaque);

    if (this.envOpaque && this.envOpaque.length) {
        for (const item of this.envOpaque) {
            if (item.clipSide === 'posZ' && eye[2] > (item.clipLim ?? 0)) continue;
            if (item.clipSide === 'negZ' && eye[2] < (item.clipLim ?? 0)) continue;
            if (item.clipSide === 'posX' && eye[0] > (item.clipLim ?? 0)) continue;
            if (item.clipSide === 'negX' && eye[0] < (item.clipLim ?? 0)) continue;
            if (item.clipSide === 'ceil' && eye[1] > (item.clipLim ?? 0)) continue;
            if (item.clipSide === 'floor' && eye[1] < (item.clipLim ?? 0)) continue;
            const nMat = item.normMat || (item.normMat = this.normalMat3(item.model, new Float32Array(9)));
            this.drawItem(this.meshes[item.type], item.model, item.color, item.spec, nMat);
        }
    }

    // Rotores elétricos dinâmicos (N52 V-Shape, Halbach Array, Gaiola Cobre, EESM Bobinado, Manga Carbono, Fluxo Axial)
    const C_ROTOR_STEEL = [0.36, 0.40, 0.48, 1.0];
    const C_MAG_N52 = [0.84, 0.88, 0.94, 1.0];
    const C_MAG_CYAN = [0.24, 0.78, 0.96, 1.0];
    const C_COPPER = [0.88, 0.48, 0.20, 1.0];
    const C_CARBON = [0.12, 0.14, 0.18, 1.0];

    const evRotorMeta: PartInspectMeta = {
        id: 'ev-rotor',
        namePt: `Rotor EV · ${this.config.poles || 8} Pólos`,
        nameEn: `EV Rotor · ${this.config.poles || 8} Poles`,
        sizePt: `Ø ${Math.round((Number(this.config.statorDiam) || 240) * 0.62)} × ${Math.round(Number(this.config.stackLen) || 165)} mm`,
        sizeEn: `Ø ${Math.round((Number(this.config.statorDiam) || 240) * 0.62)} × ${Math.round(Number(this.config.stackLen) || 165)} mm`,
        matPt: this.config.rotorType || 'Neodímio N52',
        matEn: this.config.rotorType || 'Neodymium N52',
        explode: [-1.75, 0.92, 0],
    };
    const evGearMeta: PartInspectMeta = {
        id: 'ev-gears',
        namePt: `Engrenagem & Eixo EV`,
        nameEn: `EV Gearset & Half-Shafts`,
        sizePt: `Relação ${(parseFloat(String(this.config.finalDrive)) || 9.73).toFixed(2)}:1`,
        sizeEn: `Ratio ${(parseFloat(String(this.config.finalDrive)) || 9.73).toFixed(2)}:1`,
        matPt: `Aço Ni-Cr Cementado`,
        matEn: `Case-Hardened Ni-Cr Steel`,
        explode: [1.85, 0.65, 0],
    };

    const evPStep = lowPerf > 0.5 ? 2 : 1;
    for (const er of this.dynamicEvRotors) {
        const ang = er.angle || 0;
        const s = er.scale || 1.0;
        const nP = Math.max(4, Math.min(16, er.poles || 8));
        if (er.isInWheel) {
            // Motor Hub de roda gira em torno de Z (eixo lateral das rodas)
            for (const discSide of [-1, 1]) {
                const dz = er.cz + discSide * er.lenCore * 0.36;
                const discM = this.matTRS(er.cx, er.cy, dz, Math.PI * 0.5, 0, ang, er.rRotor, er.lenCore * 0.18, er.rRotor);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', discM, er.rotorType === 'Manga Carbono (Alta RPM)' ? C_CARBON : C_ROTOR_STEEL, [0.68, 52], evRotorMeta);
                for (let p = 0; p < nP; p += evPStep) {
                    const pa = ang + (p * Math.PI * 2) / nP;
                    const mr = er.rRotor * 0.72;
                    const mCol = (er.rotorType === 'Halbach Array' && p % 2 === 1) ? C_MAG_CYAN : C_MAG_N52;
                    const mSize = Math.min(0.11 * s, (er.rRotor * 1.45) / nP);
                    const magM = this.matTRS(er.cx + Math.cos(pa) * mr, er.cy + Math.sin(pa) * mr, dz - discSide * er.lenCore * 0.06, 0, 0, pa, er.rRotor * 0.34, mSize, 0.036 * s);
                    this.drawDynamicItem(this.meshes.box, 'box', magM, mCol, [0.84, 68], evRotorMeta);
                }
            }
            const sideDir = er.cz >= 0 ? 1 : -1;
            const hubM = this.matTRS(er.cx, er.cy, er.cz + sideDir * er.lenCore * 0.56, Math.PI * 0.5, 0, ang, er.rRotor * 0.82, 0.032 * s, er.rRotor * 0.82);
            this.drawDynamicItem(this.meshes.cyl, 'cyl', hubM, [0.64, 0.68, 0.74, 1.0], [0.82, 66], evRotorMeta);
            if (lowPerf < 0.5) {
                for (let k = 0; k < 5; k++) {
                    const ka = ang + (k * Math.PI * 2) / 5;
                    const lugR = er.rRotor * 0.32;
                    const lugM = this.matTRS(er.cx + Math.cos(ka) * lugR, er.cy + Math.sin(ka) * lugR, er.cz + sideDir * (er.lenCore * 0.64), Math.PI * 0.5, 0, ka, 0.022 * s, 0.05 * s, 0.022 * s);
                    this.drawDynamicItem(this.meshes.hex, 'hex', lugM, [0.88, 0.90, 0.95, 1.0], [0.88, 72], evRotorMeta);
                }
            }
        } else if (er.isAxial) {
            // Rotores duplos em disco a flanquear o estator central Axial Flux (eixo X)
            for (const discSide of [-1, 1]) {
                const dx = er.cx + discSide * er.lenCore * 0.36;
                const discM = this.matSpinX(dx, er.cy, er.cz, ang, 0, 0, Math.PI * 0.5, er.rRotor, er.lenCore * 0.18, er.rRotor);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', discM, er.rotorType === 'Manga Carbono (Alta RPM)' ? C_CARBON : C_ROTOR_STEEL, [0.68, 52], evRotorMeta);
                for (let p = 0; p < nP; p += evPStep) {
                    const pa = ang + (p * Math.PI * 2) / nP;
                    const mr = er.rRotor * 0.72;
                    const mCol = (er.rotorType === 'Halbach Array' && p % 2 === 1) ? C_MAG_CYAN : C_MAG_N52;
                    const mSize = Math.min(0.11 * s, (er.rRotor * 1.45) / nP);
                    const magM = this.matTRS(dx - discSide * er.lenCore * 0.06, er.cy + Math.cos(pa) * mr, er.cz + Math.sin(pa) * mr, pa, 0, 0, 0.036 * s, er.rRotor * 0.34, mSize);
                    this.drawDynamicItem(this.meshes.box, 'box', magM, mCol, [0.84, 68], evRotorMeta);
                }
            }
        } else {
            // Rotor radial
            const bodyCol = er.rotorType === 'Manga Carbono (Alta RPM)' ? C_CARBON : C_ROTOR_STEEL;
            const bodySpec = er.rotorType === 'Manga Carbono (Alta RPM)' ? [0.34, 24] : [0.64, 50];
            const rCore = er.rotorType === 'Manga Carbono (Alta RPM)'
                ? er.rRotor * 1.02
                : (er.rotorType === 'Neodímio N52 (V-Shape)' ? er.rRotor * 0.80 : (er.rotorType === 'Rotor Bobinado (EESM)' ? er.rRotor * 0.78 : er.rRotor * 0.88));
            const coreM = this.matSpinX(er.cx, er.cy, er.cz, ang, 0, 0, Math.PI * 0.5, rCore, er.lenCore * 0.98, rCore);
            this.drawDynamicItem(this.meshes.cyl, 'cyl', coreM, bodyCol, bodySpec, evRotorMeta);

            if (er.rotorType === 'Gaiola de Cobre') {
                for (const eS of [-1, 1]) {
                    const endRM = this.matSpinX(er.cx + eS * er.lenCore * 0.49, er.cy, er.cz, ang, 0, 0, Math.PI * 0.5, er.rRotor * 0.98, 0.035 * s, er.rRotor * 0.98);
                    this.drawDynamicItem(this.meshes.cyl, 'cyl', endRM, C_COPPER, [0.86, 68], evRotorMeta);
                }
                const barCnt = Math.max(10, nP * 2);
                for (let b = 0; b < barCnt; b += evPStep) {
                    const ba = ang + (b * Math.PI * 2) / barCnt;
                    const br = er.rRotor * 0.92;
                    const barM = this.matTRS(er.cx, er.cy + Math.cos(ba) * br, er.cz + Math.sin(ba) * br, ba, 0, 0, er.lenCore * 1.01, 0.028 * s, 0.024 * s);
                    this.drawDynamicItem(this.meshes.box, 'box', barM, C_COPPER, [0.86, 68], evRotorMeta);
                }
            } else if (er.rotorType === 'Rotor Bobinado (EESM)') {
                for (let p = 0; p < nP; p += evPStep) {
                    const pa = ang + (p * Math.PI * 2) / nP;
                    const pr = er.rRotor * 0.86;
                    const poleW = Math.min(0.08 * s, (er.rRotor * 1.3) / nP);
                    const poleM = this.matTRS(er.cx, er.cy + Math.cos(pa) * pr, er.cz + Math.sin(pa) * pr, pa, 0, 0, er.lenCore * 0.86, er.rRotor * 0.24, poleW);
                    this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', poleM, C_COPPER, [0.82, 62], evRotorMeta);
                }
                // Anéis coletores no eixo traseiro
                for (const srOff of [-0.04, 0.04]) {
                    const srM = this.matSpinX(er.cx - er.lenCore * 0.56 + srOff * s, er.cy, er.cz, ang, 0, 0, Math.PI * 0.5, er.rRotor * 0.34, 0.024 * s, er.rRotor * 0.34);
                    this.drawDynamicItem(this.meshes.cyl, 'cyl', srM, [0.84, 0.62, 0.24, 1.0], [0.84, 68], evRotorMeta);
                }
            } else if (er.rotorType === 'Halbach Array') {
                for (let p = 0; p < nP; p += evPStep) {
                    const pa = ang + (p * Math.PI * 2) / nP;
                    const mr = er.rRotor * 0.96;
                    const mCol = p % 2 === 0 ? C_MAG_N52 : C_MAG_CYAN;
                    const arcW = Math.min(0.11 * s, (er.rRotor * 1.6) / nP);
                    const magM = this.matTRS(er.cx, er.cy + Math.cos(pa) * mr, er.cz + Math.sin(pa) * mr, pa, 0, 0, er.lenCore * 0.94, 0.035 * s, arcW);
                    this.drawDynamicItem(this.meshes.box, 'box', magM, mCol, [0.86, 70], evRotorMeta);
                }
            } else if (er.rotorType === 'Manga Carbono (Alta RPM)') {
                for (const eS of [-1, 1]) {
                    const capM = this.matSpinX(er.cx + eS * er.lenCore * 0.48, er.cy, er.cz, ang, 0, 0, Math.PI * 0.5, er.rRotor * 1.04, 0.036 * s, er.rRotor * 1.04);
                    this.drawDynamicItem(this.meshes.cyl, 'cyl', capM, [0.76, 0.72, 0.60, 1.0], [0.84, 68], evRotorMeta);
                }
                const stripeM = this.matTRS(er.cx, er.cy + Math.cos(ang) * er.rRotor * 1.03, er.cz + Math.sin(ang) * er.rRotor * 1.03, ang, 0, 0, er.lenCore * 0.84, 0.018 * s, 0.032 * s);
                this.drawDynamicItem(this.meshes.box, 'box', stripeM, [0.24, 0.78, 0.96, 1.0], [0.72, 54], evRotorMeta);
            } else {
                // Neodímio N52 (V-Shape): ranhuras V expostas no núcleo laminado com pratos de retenção
                for (const eS of [-1, 1]) {
                    const endPlateM = this.matSpinX(er.cx + eS * er.lenCore * 0.48, er.cy, er.cz, ang, 0, 0, Math.PI * 0.5, er.rRotor * 0.96, 0.024 * s, er.rRotor * 0.96);
                    this.drawDynamicItem(this.meshes.cyl, 'cyl', endPlateM, C_ROTOR_STEEL, [0.72, 56], evRotorMeta);
                }
                for (let p = 0; p < nP; p += evPStep) {
                    const pa = ang + (p * Math.PI * 2) / nP;
                    const mr = er.rRotor * 0.88;
                    for (const vSign of [-1, 1]) {
                        const va = pa + vSign * 0.16;
                        const magM = this.matTRS(er.cx, er.cy + Math.cos(va) * mr, er.cz + Math.sin(va) * mr, va + vSign * 0.36, 0, 0, er.lenCore * 0.92, 0.075 * s, 0.024 * s);
                        this.drawDynamicItem(this.meshes.box, 'box', magM, C_MAG_N52, [0.86, 72], evRotorMeta);
                    }
                }
            }
            // Veio estriado central que roda sempre com o rotor
            const markerM = this.matTRS(er.cx, er.cy + Math.cos(ang) * (er.rRotor * 0.25), er.cz + Math.sin(ang) * (er.rRotor * 0.25), ang, 0, 0, er.lenCore * 1.06, 0.032 * s, 0.032 * s);
            this.drawDynamicItem(this.meshes.box, 'box', markerM, [0.92, 0.38, 0.24, 1.0], [0.70, 52], evRotorMeta);
        }
    }

    // Engrenagens EV, semi-eixos em Z e ventoinha de arrefecimento
    for (const r of this.dynamicRotors) {
        const ang = r.angle !== undefined ? r.angle : this.crankAngle * (r.speedMult || 1);
        if (r.type === 'evGear') {
            const st = this.evShiftTracker;
            const pulse = st.active ? Math.sin(Math.PI * st.progress) : 0;
            const xShift = r.isEvClutchDrum ? pulse * 0.042 : 0;
            const gearM = this.matSpinX(r.cx + xShift, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r, r.thick, r.r);
            this.drawDynamicItem(this.meshes.gear, 'gear', gearM, r.colorRim, [0.78, 60], evGearMeta);
        } else if (r.type === 'coolingFan') {
            const hubM = this.matSpinX(r.cx, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.26, 0.045, r.r * 0.26);
            this.drawDynamicItem(this.meshes.cyl, 'cyl', hubM, r.colorHub, [0.78, 62], evRotorMeta);
            const wheelM = this.matSpinX(r.cx, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r, 0.068, r.r);
            this.drawDynamicItem(this.meshes.impeller, 'impeller', wheelM, r.colorBlade, [0.82, 66], evRotorMeta);
        } else if (r.type === 'zAxle') {
            // Coroa principal do diferencial a rodar em torno de Z
            const crownM = this.matTRS(r.cx, r.cy, r.cz, Math.PI * 0.5, 0, ang, r.ringR, 0.085, r.ringR);
            this.drawDynamicItem(this.meshes.gear, 'gear', crownM, r.C_GEAR, [0.78, 62], evGearMeta);
            const carrierCol = r.diffType === 'LSD Mecânico' ? r.C_BRONZE : (r.diffType === 'e-LSD Vetorizado' ? r.C_ELSD : (r.diffType === 'Spool Direto' ? [0.84, 0.26, 0.22, 1.0] : r.C_GEAR));
            const carrierLen = Math.min(0.22, r.ringR * 0.64);
            const carrierM = this.matTRS(r.cx, r.cy, r.cz, Math.PI * 0.5, 0, ang, r.ringR * 0.54, carrierLen, r.ringR * 0.54);
            this.drawDynamicItem(this.meshes.cyl, 'cyl', carrierM, carrierCol, [0.74, 58], evGearMeta);
            if (r.showHalfShafts) {
                for (const side of [-1, 1]) {
                    const sz = r.cz + side * (r.spanZ * 0.55);
                    const axM = this.matTRS(r.cx, r.cy, sz, Math.PI * 0.5, 0, ang, r.shaftR, r.spanZ * 0.90, r.shaftR);
                    this.drawDynamicItem(this.meshes.cyl, 'cyl', axM, r.C_AXLE, [0.68, 52], evGearMeta);
                    const bootM = this.matTRS(r.cx, r.cy, r.cz + side * r.spanZ * 0.30, Math.PI * 0.5, 0, ang, r.shaftR * 1.55, 0.14, r.shaftR * 1.55);
                    if (lowPerf < 0.5) this.drawDynamicItem(this.meshes.cyl, 'cyl', bootM, r.C_BOOT, [0.22, 16], evGearMeta);
                    const outerFlange = this.matTRS(r.cx, r.cy, r.cz + side * r.spanZ, Math.PI * 0.5, 0, ang, r.shaftR * 2.1, 0.06, r.shaftR * 2.1);
                    this.drawDynamicItem(this.meshes.gear, 'gear', outerFlange, r.C_GEAR, [0.80, 64], evGearMeta);
                }
            }
        }
    }

    // Mecanismo interno deslizante (forquilha + anel sincronizador) da caixa EV ao mudar de velocidade
    if (this.evGearShiftMetas.length > 0) {
        const st = this.evShiftTracker;
        const p = st.active ? st.progress : 1.0;
        const ease = p * p * (3 - 2 * p);
        const shiftPulse = st.active ? Math.sin(Math.PI * p) : 0;
        for (const em of this.evGearShiftMetas) {
            const midX = 0.5 * (em.gear1X + em.gear2X);
            const targetX = (g: number) => {
                if (g <= 0) return midX;
                return g >= 2 && em.isTwoSpd ? em.gear2X : em.gear1X;
            };
            const fx = targetX(st.fromGear) + (targetX(st.toGear) - targetX(st.fromGear)) * ease;
            const collarCol = st.active ? [0.22, 0.90, 0.96, 1.0] : [0.88, 0.66, 0.24, 1.0];
            const dogM = this.matSpinX(fx, em.yLay, em.zLay, this.crankAngle * 0.6, 0, 0, Math.PI * 0.5, 0.088 * em.s, 0.042 * em.s, 0.088 * em.s);
            this.drawDynamicItem(this.meshes.gear, 'gear', dogM, collarCol, [0.82, 64], evGearMeta);
            const forkM = this.matTRS(fx, em.yLay + 0.14 * em.s + shiftPulse * 0.03 * em.s, em.zLay, 0, 0, 0, 0.032 * em.s, 0.22 * em.s, 0.048 * em.s);
            this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', forkM, [0.20, 0.72, 0.88, 1.0], [0.76, 58], evGearMeta);
        }
    }

    // Pulsos HV nas cablagens entre bateria/inversor/motor (sem anéis azuis no entreferro)
    const isActive = this.hooks.isOn() && (this.hooks.getCurrentRpm() > 5 || this.hooks.getThrottlePct() > 0);
    if (this.hvPaths.length) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);

        const regen = this.hooks.isRegening();
        const pulseAlpha = isActive ? 0.88 : 0.28;
        const pulseCol = regen
            ? [0.14, 0.95, 0.56, pulseAlpha]
            : [1.0, 0.64, 0.22, pulseAlpha];
        const pulseCnt = lowPerf > 0.5 ? 1 : 2;
        for (const hp of this.hvPaths) {
            for (let k = 0; k < pulseCnt; k++) {
                const s = ((this.energyPhase * 0.85 + hp.phaseOff + k * 0.5) % 1.0 + 1.0) % 1.0;
                const pt = this.samplePolyline(hp.pts, s);
                const pm = this.matTRS(pt[0], pt[1], pt[2], 0, 0, 0, hp.r, hp.r, hp.r);
                this.drawItem(this.meshes.sphere, pm, pulseCol, [0.0, 1.0], viewProj);
            }
        }

        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
    }

    // Carcaças exteriores em corte transparente
    if (this.isCutawayRender()) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        const cullFaces = lowPerf > 0.5 ? [gl.BACK] : [gl.FRONT, gl.BACK];
        for (const cullFace of cullFaces) {
            gl.cullFace(cullFace);
            this.drawPartListWithAssembly(this.staticTrans, 0.24);
        }
        gl.cullFace(gl.BACK);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
    } else {
        this.drawPartListWithAssembly(this.staticTrans);
    }
    if (this.hiMeshes) this.meshes = this.hiMeshes;
}

renderFallback2D() {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const w = this.canvas.width, h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w * 0.40 - this.cam.panX * 40, h * 0.50 - this.cam.panY * 40);
    ctx.scale(this.cam.zoom * 65, this.cam.zoom * 65);
    const cy = Math.cos(this.cam.yaw), sy = Math.sin(this.cam.yaw);
    const cp = Math.cos(this.cam.pitch), sp = Math.sin(this.cam.pitch);
    const proj = (x: number, y: number, z: number) => {
        const rx = x * cy + z * sy;
        const rz = -x * sy + z * cy;
        const ry = y * cp - rz * sp;
        return [rx, -ry];
    };
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 0.03;
    for (const er of this.dynamicEvRotors) {
        const [px, py] = proj(er.cx, er.cy, er.cz);
        ctx.beginPath();
        ctx.arc(px, py, er.rRotor, 0, Math.PI * 2);
        ctx.stroke();
        const pa = er.angle || 0;
        const [mx, my] = proj(er.cx, er.cy + Math.cos(pa) * er.rRotor, er.cz + Math.sin(pa) * er.rRotor);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(mx, my);
        ctx.stroke();
    }
    ctx.restore();
}
}
