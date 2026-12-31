/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  computeUnitFireAngles,
  type CylinderStrokePhase,
  type CylinderStrokeState,
  evaluateCylinderStrokePhase,
  evaluateWankelStrokeState,
  EXHAUST_JUNCTION_FORMATS,
  EXHAUST_MUFFLER_SPECS,
  isVtecEngaged,
  resolveExhaustMuffler,
  vtecSwitchRpm,
} from '../physics/icePhysics';
import { smoothstep } from '../physics/units';
import { appState } from '../state/appState';
import type { V8Sound } from '../types/powertrain';
import {
  type BlockCylinder,
  type BlockLayout,
  buildBankMeshes,
  buildCaseMeshes,
  computeBlockLayout,
  cutPlanes,
  cutSide,
} from './engineBlock';
import { buildStudioEnvironment } from './studioEnvironment';
import { ExhaustParticleSystem, explodeTips, type ExhaustEmitterTip } from './particleSystem';
import {
  buildCrankMeshes,
  buildPistonMeshes,
  buildRodMeshes,
  computeCrankLayout,
  type CrankLayout,
  type CrankLayoutInput,
  type MeshDetail,
} from './rotatingAssembly';
import { type ChainPath, chainPath, chainPins, chainStep } from './timingChain';
import {
  buildWankelHousingMeshes,
  buildWankelIronMeshes,
  buildWankelRotorMeshes,
  buildWankelShaftMeshes,
  computeWankelLayout,
  epitrochoidOffset,
  epitrochoidPoint,
  type WankelInput,
  type WankelLayout,
} from './wankelEngine';
import {
  BaseMotor3DViewer,
  type Color4,
  filletPath,
  type MeshBuffer,
  type MeshData,
  type MeshType,
  type PartInspectMeta,
  type ScenePart,
  type SectionCut,
  type Spec2,
  type Vec3,
} from './webglCore';

const C_CRANK_FORGED: Color4 = [0.40, 0.43, 0.48, 1.0];
const C_CRANK_GROUND: Color4 = [0.66, 0.70, 0.76, 1.0];

/** Parts that turn see-through while they stand between the camera and the cut. */
const FADING_PARTS = new Set([
  'ice-block', 'ice-head', 'ice-sump', 'ice-intake', 'ice-exhaust', 'ice-turbo', 'ice-supercharger',
]);

interface BlockPart {
  kind: 'block' | 'cap' | 'bolt' | 'liner' | 'water' | 'gasket';
  /** Index of the bank, or -1 for the crankcase. */
  bank: number;
  mesh: MeshBuffer;
  hoverBoxes?: Float32Array[];
}

interface TimingChain {
  path: ChainPath;
  pitch: number;
  /** The parts of each link: `size` for a plate or tooth between two pins, `pin` for a pin. */
  links: Array<Array<{ item: ScenePart; dx: number; size?: number[]; pin?: number[] }>>;
  offset: number;
  x: number;
  moved: boolean;
}

/** Distance from the crank axis to its chain. */
const CHAIN_CRANK_R = 0.25;

interface RotatingMeshes {
  crank: Record<keyof ReturnType<typeof buildCrankMeshes>, MeshBuffer>;
  rod: Record<keyof ReturnType<typeof buildRodMeshes>, MeshBuffer>;
  piston: Record<keyof ReturnType<typeof buildPistonMeshes>, MeshBuffer>;
}

interface WankelMeshes {
  housing: Record<keyof ReturnType<typeof buildWankelHousingMeshes>, MeshBuffer>;
  iron: {
    iron: MeshBuffer;
    stationaryGear: MeshBuffer;
    bolts: MeshBuffer;
    sidePorts: MeshBuffer | null;
    cover: MeshBuffer;
  };
  shaft: Record<keyof ReturnType<typeof buildWankelShaftMeshes>, MeshBuffer>;
  rotor: Record<keyof ReturnType<typeof buildWankelRotorMeshes>, MeshBuffer>;
}

export interface IceMount {
  /** End of the car. Ahead of the engine (negative) for one behind the rear axle: its exhaust turns round. */
  tailX: number;
  /** Intercooler over the gearbox, because the cabin is where it would otherwise be. */
  coolerBehind: boolean;
  /** Axle turned by the hybrid's own motor, and on which side of it the motor sits. */
  axleX: number;
  axleY: number;
  axleSide: number;
  pack: { x: number; y: number; len: number; width: number };
}

export interface IceViewerConfig {
  cilindros: number;
  formato: string;
  admissao: string;
  bore: number;
  stroke: number;
  maxRpm: number;
  ciclo: string;
  combustivel: string;
  vAngle: string;
  v8Sound?: V8Sound;
  material: string;
  pistonMaterial: string;
  camshaft: string;
  valveType: string;
  numValvulas: number;
  turboConfig: string;
  boostControl?: string;
  fuelSystem?: string;
  intakeType: string;
  intakeMaterial: string;
  flywheel: string;
  damper: string;
  damperWeight: number;
  viewMode: string;
  gearboxType: string;
  gearboxSpeeds: number;
  gearRatios?: number[];
  clutchType: string;
  clutchCount?: number;
  finalDrive: number;
  exhaustType: string;
  exhaustMuffler?: string;
  exhaustTips: string;
  exhaustJunction: string;
  exhaustDiameter: number;
  /** How the engine sits in a car, in engine units from the middle of the crankshaft (chassis page only). */
  mount?: IceMount;
  radiatorType: string;
  hybridEnabled: boolean;
  hybridType: string;
  emotorArch: string;
  emotorKw: number;
  emotorWinding: string;
  emotorCooling: string;
  inverterType: string;
  hvVoltage: number;
  batteryArch: string;
  batteryChem: string;
  cellFormat: string;
  batteryKwh: number;
  hybridMode: string;
  turboBar: number;
  scBar: number;
}

export interface IceViewerSimHooks {
  isActiveMode: () => boolean;
  isOn: () => boolean;
  getCurrentRpm: () => number;
  getMaxRpm: () => number;
  getIdleRpm: () => number;
  getThrottlePct: () => number;
  getSlowMo: () => number;
  getOutputDriveScale?: () => number;
  getCurrentGear?: () => number;
  onTick: (dt: number, now: number) => void;
  stageId?: string;
  dashboardMainId?: string;
}

export class IceMotor3DViewer extends BaseMotor3DViewer {
  public config: IceViewerConfig = {
    cilindros: 4,
    formato: 'I',
    admissao: 'Atmosférico',
    bore: 75.0,
    stroke: 79.0,
    maxRpm: 6500,
    ciclo: '4T',
    combustivel: 'Gasolina 95',
    vAngle: '60',
    material: 'Alumínio',
    pistonMaterial: 'Alumínio',
    camshaft: 'DOHC',
    valveType: 'Molas',
    numValvulas: 4,
    turboConfig: 'Paralelo',
    boostControl: 'blow_off',
    fuelSystem: 'Injeção',
    intakeType: 'Plenum OEM',
    intakeMaterial: 'Plástico ABS',
    flywheel: 'Monomassa Aço',
    damper: 'Elastómero OEM',
    damperWeight: 3.2,
    viewMode: 'engine',
    gearboxType: 'Manual',
    gearboxSpeeds: 6,
    clutchType: 'Monodisco Orgânica',
    clutchCount: 3,
    finalDrive: 3.73,
    exhaustType: 'OEM Catalisador',
    exhaustMuffler: 'OEM Câmara',
    exhaustTips: 'Simples',
    exhaustJunction: 'X-Pipe',
    exhaustDiameter: 63,
    radiatorType: 'OEM Alumínio',
    hybridEnabled: true,
    hybridType: 'PHEV P2+P4',
    emotorArch: 'PMSM Radial',
    emotorKw: 165,
    emotorWinding: 'Hairpin Cobre',
    emotorCooling: 'Glicol (Camisa)',
    inverterType: 'SiC Dual 800V',
    hvVoltage: 400,
    batteryArch: 'Sub-Piso',
    batteryChem: 'NMC 811',
    cellFormat: 'Prismática',
    batteryKwh: 18.5,
    hybridMode: 'Equilibrado',
    turboBar: 0.0,
    scBar: 0.0,
  };

  public exhaustTips: any[] = [];
  public exhaustGasPaths: any[] = [];
  public gasFlowPhase = 0;
  public dynamicEvRotors: any[] = [];
  public hvPaths: any[] = [];
  public energyPhase = 0;
  public dynamicCyls: any[] = [];
  public dynamicWankel: any[] = [];
  public dynamicRotors: any[] = [];
  private timingChains: TimingChain[] = [];
  /** Every part of the timing drives: they move, so they never fade with the cutaway. */
  private driveParts = new Set<ScenePart>();
  public dynamicCams: any[] = [];
  public dynamicValves: any[] = [];
  private vtecEngaged = false;
  public gearboxShiftMeta: {
    isEcvt: boolean;
    gbType: string;
    clutchType: string;
    speeds: number;
    xStartG: number;
    xEndG: number;
    xCase: number;
    caseLen: number;
    clutchX: number;
    clutchR: number;
    gearXPositions: number[];
    synchroSleeves: Array<{ restX: number; leftGear: number; rightGear: number }>;
  } | null = null;
  private block: { key: string; meshes: MeshBuffer[]; parts: BlockPart[] } | null = null;
  /** How the current engine is cut open; null when it has no generated block (Wankel). */
  private cutaway3D: { angles: number[]; rodLen: number; main: SectionCut; banks: SectionCut[] } | null = null;
  private openSide: 1 | -1 = 1;
  /** staticOpaque split into what is drawn solid and what fades in front of the cut. */
  private solidParts: ScenePart[] = [];
  private fadedParts: ScenePart[] = [];
  private partSplitKey = '';
  private rotating: { key: string; layout: CrankLayout; hi: RotatingMeshes; lo: RotatingMeshes } | null = null;
  private wankel: { key: string; layout: WankelLayout; hi: WankelMeshes; lo: WankelMeshes } | null = null;
  private shiftTracker = {
    lastGear: 1,
    fromGear: 1,
    toGear: 1,
    progress: 1.0,
    active: false,
  };

  private readonly hooks: IceViewerSimHooks;
  private exhaustParticles = new ExhaustParticleSystem(300);

  constructor(canvas: HTMLCanvasElement, hooks: IceViewerSimHooks, embedded = false) {
    super(
      canvas,
      hooks.stageId || 'motor-bg-stage',
      hooks.dashboardMainId || 'dashboard-main',
      embedded
    );
    this.hooks = hooks;
    this.initBase();
  }

  public setConfig(cfg: Partial<IceViewerConfig>): void {
    this.config = { ...this.config, ...cfg };
    this.rebuildScene();
  }

  /** Where the gearbox ends, along the crankshaft. */
  public tailEndX = 0;
  /** Underside of the sump. */
  public sumpY = 0;
  private _lastEnvKey = '';

  public rebuildEnv(): void {
    const hybOn = this.config.hybridEnabled !== false;
    const accent: Color4 = hybOn ? [0.18, 0.85, 0.72, 1.0] : [0.95, 0.42, 0.16, 1.0];
    this._lastEnvKey = hybOn ? 'hyb' : 'ice';
    this.setEnvParts(this.embedded ? [] : buildStudioEnvironment(this, { floorY: -1.62, accent }));
  }

  private ensureSceneEnv(): void {
    const key = this.config.hybridEnabled !== false ? 'hyb' : 'ice';
    if (!this.hasEnv() || this._lastEnvKey !== key) {
      this.rebuildEnv();
    } else {
      this._staticSorted = false;
      this._needsRender = true;
    }
  }

  private getCylState(c: any): CylinderStrokeState {
    const is2T = this.config.ciclo === '2T';
    return evaluateCylinderStrokePhase(this.crankAngle, c.phase, c.angle, c.fireShift, is2T);
  }

  public getUnitPhaseStates(): Array<{
    label: string;
    phase: CylinderStrokePhase | 'idle';
    intensity: number;
  }> {
    const active = this.hooks.isOn() || this.hooks.getCurrentRpm() > 20;
    if (this.dynamicWankel.length > 0) {
      return this.dynamicWankel.map((w, idx) => {
        if (!active) return { label: `R${idx + 1}`, phase: 'idle' as const, intensity: 0 };
        const st = evaluateWankelStrokeState(this.crankAngle, w.phase);
        return { label: `R${idx + 1}`, phase: st.phase, intensity: st.intensity };
      });
    }
    return this.dynamicCyls.map((c, idx) => {
      if (!active) return { label: `C${idx + 1}`, phase: 'idle' as const, intensity: 0 };
      const st = this.getCylState(c);
      return { label: `C${idx + 1}`, phase: st.phase, intensity: st.intensity };
    });
  }

  /** Turns the moving parts as far as the engine goes in `dt` seconds. */
  public stepMotion(dt: number): void {
    const gearNow = this.hooks.getCurrentGear ? this.hooks.getCurrentGear() : 1;
    if (gearNow !== this.shiftTracker.lastGear) {
      this.shiftTracker.fromGear = this.shiftTracker.lastGear;
      this.shiftTracker.toGear = gearNow;
      this.shiftTracker.lastGear = gearNow;
      this.shiftTracker.progress = 0.0;
      this.shiftTracker.active = true;
      this._needsRender = true;
    }
    if (this.shiftTracker.active) {
      const gb = this.config.gearboxType || 'Manual';
      const shiftDur = gb === 'Manual' || gb === 'Gated Manual' ? 0.36 : 0.28;
      this.shiftTracker.progress = Math.min(1.0, this.shiftTracker.progress + dt / shiftDur);
      if (this.shiftTracker.progress >= 1.0) {
        this.shiftTracker.active = false;
        this._needsRender = true;
      }
    }

    const curRpm = this.hooks.getCurrentRpm();
    const maxR = Math.max(1500, this.hooks.getMaxRpm() || 6500);
    const idleR = this.hooks.getIdleRpm() || 950;
    const thrPct = this.hooks.getThrottlePct();
    const slowDiv = Math.max(1, this.hooks.getSlowMo() || 1);

    if (curRpm > 5) {
      const omega = Math.min(48.0, 2.5 + Math.pow(curRpm / 100, 0.55) * 3.1);
      const crankStep = Math.min(0.62, (dt * omega) / slowDiv);
      this.crankAngle += crankStep;
      const impMult = 1.0 + Math.min(2.0, Math.max(0, Number(this.config.turboBar) || 0) * 0.25);
      const uRpm = curRpm / Math.max(1, maxR);
      const outputScale = this.hooks.getOutputDriveScale ? this.hooks.getOutputDriveScale() : 1.0;
      for (const r of this.dynamicRotors) {
        const sym = r.symmetry || (r.type === 'impeller' ? 7 : 1);
        const maxSafeStep = (Math.PI * 0.56) / sym;
        let mult = r.speedMult;
        if (r.isOutputDrive) mult *= outputScale;
        if (r.type === 'impeller') {
          let stageFactor = impMult;
          if (r.stage === 'primary') stageFactor *= 1.18;
          else if (r.stage === 'secondary') stageFactor *= 0.24 + 0.86 * smoothstep(0.32, 0.58, uRpm);
          mult = r.speedMult * stageFactor;
        }
        const rotorStep = Math.min(maxSafeStep, crankStep * mult);
        r.angle = ((r.angle || 0) + rotorStep) % (Math.PI * 2);
      }
      for (const chain of this.timingChains) {
        chain.offset += chainStep(crankStep * CHAIN_CRANK_R, chain.pitch);
        chain.moved = true;
      }
      for (const er of this.dynamicEvRotors) {
        const nP = Math.max(4, Math.min(16, er.poles || 8));
        const maxSafe = (Math.PI * 0.42) / nP;
        const evStep = Math.sign(er.speedMult || 1) * Math.min(maxSafe, Math.abs(crankStep * (er.speedMult || 1)));
        er.angle = ((er.angle || 0) + evStep) % (Math.PI * 2);
      }
      const gasSpeed = 0.45 + Math.min(2.2, (curRpm / maxR) * 2.0);
      this.gasFlowPhase = (this.gasFlowPhase + (dt * gasSpeed) / slowDiv) % 1000.0;
      const eDir = thrPct <= 0.5 && curRpm > idleR + 120 ? -1.0 : 1.0;
      this.energyPhase = (((this.energyPhase + (eDir * dt * gasSpeed * 1.15) / slowDiv) % 1000.0) + 1000.0) % 1000.0;
    } else {
      const vm = this.config.viewMode || 'engine';
      if (vm === 'exhaust' || vm === 'all') {
        this.gasFlowPhase = (this.gasFlowPhase + dt * 0.16) % 1000.0;
      }
      if (vm === 'electric' || vm === 'emotor' || vm === 'battery' || (vm === 'all' && this.config.hybridEnabled !== false)) {
        this.energyPhase = (this.energyPhase + dt * 0.22) % 1000.0;
      }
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
    if (this.shouldThrottleFrame(now) || (targetMinMs > 0 && this._lastFrameMs && now - this._lastFrameMs < targetMinMs && !this._needsRender)) {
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
      for (const r of this.dynamicRotors) {
        r.angle = ((r.angle || 0) + dt * 3.8 * (r.speedMult || 1)) % (Math.PI * 2);
      }
      for (const er of this.dynamicEvRotors) {
        er.angle = ((er.angle || 0) + dt * 3.8 * (er.speedMult || 1)) % (Math.PI * 2);
      }
      this.gasFlowPhase = (this.gasFlowPhase + dt * 0.65) % 1000.0;
      this.energyPhase = (this.energyPhase + dt * 0.65) % 1000.0;
    }

    const camMoving = this.stepCamera(dt);
    const exploding = this.stepExplode(dt);
    const vm = this.config.viewMode || 'engine';
    const cadParticlesOn = !this.embedded && appState.isCadRealismEnabled() && !perfOn;
    if (cadParticlesOn && this.exhaustTips.length > 0 && (vm === 'exhaust' || vm === 'all')) {
      const slowDiv = Math.max(1, this.hooks.getSlowMo() || 1);
      const maxR = Math.max(1, this.hooks.getMaxRpm() || this.config.maxRpm || 6500);
      const tips: ExhaustEmitterTip[] = this.exhaustTips.map((t: any) => ({
        x: t.x,
        y: t.y,
        z: t.z,
        dx: t.dir ?? 1,
        dy: 0.04,
        dz: 0,
        r: t.r ?? 0.06,
        hot: Boolean(t.hot),
        explode: t.explode,
      }));
      this.exhaustParticles.updateExhaust({
        dt: dt / slowDiv,
        isOn: isRunningNow,
        rpmRatio: curRpm / maxR,
        throttle01: Math.max(0, Math.min(1, (this.hooks.getThrottlePct() || 0) / 100)),
        gear: this.hooks.getCurrentGear ? this.hooks.getCurrentGear() : undefined,
        fuel: this.config.combustivel || 'Gasolina 95',
        muffler: resolveExhaustMuffler(this.config.exhaustType, this.config.exhaustMuffler),
        isRotary: this.config.formato === 'WANKEL',
        isTurbo: /turbo/i.test(this.config.admissao || ''),
        tips: explodeTips(tips, this.getExplodeScale()),
        scale: 1.0,
      });
    } else if (!cadParticlesOn && this.exhaustParticles.getActiveCount() > 0) {
      this.exhaustParticles.clear();
    }
    const hasIdleFlow = vm === 'exhaust' || vm === 'all' || vm === 'electric' || vm === 'emotor' || vm === 'battery';
    const shouldRender =
      this._needsRender ||
      animActive ||
      this.shiftTracker.active ||
      camMoving ||
      exploding ||
      this.hooks.isOn() ||
      curRpm > 5 ||
      this.exhaustParticles.getActiveCount() > 0 ||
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

addCoilPackAndDetails(x: number, y: number, z: number, tiltAngle: number, isDiesel = false) {
    const cosA = Math.cos(tiltAngle), sinA = Math.sin(tiltAngle);
    const dBase = y;
    if (isDiesel) {
        const C_INJ = [0.76, 0.62, 0.28, 1.0];
        const C_CAP = [0.22, 0.25, 0.30, 1.0];
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, dBase * cosA, z + dBase * sinA, tiltAngle, 0, 0, 0.044, 0.16, 0.044), C_INJ, [0.75, 58]);
        const dTop = y + 0.10;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, dTop * cosA, z + dTop * sinA, tiltAngle, 0, 0, 0.095, 0.06, 0.11), C_CAP, [0.45, 34]);
        // Linha metálica de alta pressão Common Rail para cada injetor
        const dSide = y + 0.04;
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, dSide * cosA - 0.06 * sinA, z + dSide * sinA + 0.06 * cosA, tiltAngle + 0.6, 0, 0, 0.018, 0.14, 0.018), [0.80, 0.84, 0.88, 1.0], [0.8, 64]);
    } else {
        const C_COIL = [0.68, 0.22, 0.22, 1.0];
        const C_BOOT = [0.18, 0.20, 0.24, 1.0];
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, dBase * cosA, z + dBase * sinA, tiltAngle, 0, 0, 0.055, 0.13, 0.055), C_BOOT, [0.3, 18]);
        const dTop = y + 0.08;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, dTop * cosA, z + dTop * sinA, tiltAngle, 0, 0, 0.12, 0.075, 0.14), C_COIL, [0.58, 44]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, (dTop + 0.045) * cosA, z + (dTop + 0.045) * sinA, tiltAngle, 0, 0, 0.06, 0.025, 0.08), C_BOOT, [0.4, 24]);
    }
}

addReedValveCage(px: number, py: number, pz: number, orientation = 'z+', scale = 1.0, tiltAngle = 0) {
    const s = Math.max(0.65, Math.min(1.4, scale));
    const C_FLANGE = [0.76, 0.80, 0.86, 1.0];
    const C_PETAL  = [0.13, 0.15, 0.19, 1.0];
    const C_STOP   = [0.68, 0.72, 0.78, 1.0];
    const C_BOLT   = [0.84, 0.64, 0.24, 1.0];

    if (orientation === 'y+') {
        // Admissão vertical superior (Boxer): V-block aponta para baixo no pórtico
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(px, py, pz, 0, 0, 0, 0.145 * s, 0.042 * s, 0.125 * s), C_FLANGE, [0.72, 56]);
        for (const bx of [-0.055 * s, 0.055 * s]) {
            for (const bz of [-0.045 * s, 0.045 * s]) {
                this.addPart(this.staticOpaque, 'hex', this.matTRS(px + bx, py + 0.024 * s, pz + bz, 0, 0, 0, 0.015 * s, 0.018 * s, 0.015 * s), C_BOLT, [0.80, 62]);
            }
        }
        for (const side of [-1, 1]) {
            this.addPart(this.staticOpaque, 'box', this.matTRS(px, py - 0.045 * s, pz + side * 0.022 * s, side * 0.36, 0, 0, 0.105 * s, 0.068 * s, 0.014 * s), C_PETAL, [0.28, 18]);
            this.addPart(this.staticOpaque, 'box', this.matTRS(px, py - 0.045 * s, pz + side * 0.030 * s, side * 0.36, 0, 0, 0.095 * s, 0.054 * s, 0.008 * s), C_STOP, [0.76, 58]);
        }
    } else if (orientation === 'v') {
        // Admissão inclinada pelo ângulo de bancada V / W
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(px, py, pz, tiltAngle, 0, 0, 0.140 * s, 0.042 * s, 0.120 * s), C_FLANGE, [0.72, 56]);
        this.addPart(this.staticOpaque, 'hex', this.matTRS(px - 0.052 * s, py + 0.018 * s, pz, tiltAngle, 0, 0, 0.015 * s, 0.018 * s, 0.015 * s), C_BOLT, [0.80, 62]);
        this.addPart(this.staticOpaque, 'hex', this.matTRS(px + 0.052 * s, py + 0.018 * s, pz, tiltAngle, 0, 0, 0.015 * s, 0.018 * s, 0.015 * s), C_BOLT, [0.80, 62]);
        for (const side of [-1, 1]) {
            this.addPart(this.staticOpaque, 'box', this.matTRS(px, py - 0.032 * s, pz + side * 0.020 * s, tiltAngle + side * 0.36, 0, 0, 0.098 * s, 0.060 * s, 0.014 * s), C_PETAL, [0.28, 18]);
            this.addPart(this.staticOpaque, 'box', this.matTRS(px, py - 0.032 * s, pz + side * 0.028 * s, tiltAngle + side * 0.36, 0, 0, 0.088 * s, 0.048 * s, 0.008 * s), C_STOP, [0.76, 58]);
        }
    } else {
        // Admissão lateral (+Z em I / VR): flange vertical + bloco de lâminas em V
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(px, py, pz, 0, 0, 0, 0.155 * s, 0.130 * s, 0.044 * s), C_FLANGE, [0.72, 56]);
        for (const bx of [-0.058 * s, 0.058 * s]) {
            for (const by of [-0.046 * s, 0.046 * s]) {
                this.addPart(this.staticOpaque, 'hex', this.matTRS(px + bx, py + by, pz + 0.025 * s, Math.PI * 0.5, 0, 0, 0.015 * s, 0.018 * s, 0.015 * s), C_BOLT, [0.80, 62]);
            }
        }
        for (const side of [-1, 1]) {
            this.addPart(this.staticOpaque, 'box', this.matTRS(px, py + side * 0.024 * s, pz + 0.050 * s, -side * 0.38, 0, 0, 0.112 * s, 0.014 * s, 0.072 * s), C_PETAL, [0.28, 18]);
            this.addPart(this.staticOpaque, 'box', this.matTRS(px, py + side * 0.032 * s, pz + 0.050 * s, -side * 0.38, 0, 0, 0.100 * s, 0.008 * s, 0.058 * s), C_STOP, [0.76, 58]);
        }
    }
}

addStarterMotor(x: number, y: number, z: number) {
    const C_BODY = [0.24, 0.27, 0.33, 1.0];
    const C_CAP  = [0.54, 0.58, 0.64, 1.0];
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, 0.15, 0.44, 0.15), C_BODY, [0.5, 38]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(x - 0.04, y + 0.16, z, 0, 0, Math.PI * 0.5, 0.085, 0.28, 0.085), C_CAP, [0.6, 48]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(x + 0.24, y, z, 0, 0, Math.PI * 0.5, 0.11, 0.08, 0.11), C_CAP, [0.65, 52]);
}

addThrottleBody(x: number, y: number, z: number) {
    const C_TB = [0.68, 0.72, 0.78, 1.0];
    const C_TPS = [0.16, 0.18, 0.22, 1.0];
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, 0.15, 0.14, 0.15), C_TB, [0.72, 60]);
    this.addPart(this.staticOpaque, 'box', this.matTRS(x, y + 0.13, z + 0.08, 0, 0, 0, 0.09, 0.09, 0.07), C_TPS, [0.35, 22]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y, z - 0.16, Math.PI * 0.5, 0, 0, 0.045, 0.07, 0.045), [0.76, 0.62, 0.28, 1.0], [0.7, 56]);
}

addTurboUnit(cx: number, cy: number, cz: number, scale: number, flipZ = 1, stage = 'all') {
    const s = scale;
    const C_COMP = [0.78, 0.82, 0.87, 1.0];
    const C_TURB = [0.50, 0.36, 0.28, 1.0];
    const C_CART = [0.34, 0.38, 0.44, 1.0];
    const C_HUB  = stage === 'primary'
        ? [0.80, 0.58, 0.22, 1.0]
        : (stage === 'secondary' ? [0.74, 0.24, 0.26, 1.0] : [0.24, 0.41, 0.60, 1.0]);
    const C_BLADE = [0.90, 0.93, 0.96, 1.0];
    const C_WASTE = stage === 'primary' ? [0.80, 0.62, 0.26, 1.0] : [0.58, 0.62, 0.68, 1.0];

    const boostCtrl = this.config.boostControl || 'blow_off';
    const isETurbo = boostCtrl === 'e_turbo';
    const isSurge = boostCtrl === 'no_bov';
    const isDiverter = boostCtrl === 'diverter';
    const isWastegate = boostCtrl === 'wastegate';
    const isBypassSc = boostCtrl === 'bypass_sc';

    // Center bearing housing (CHRA) + linha AN malha de aço + V-bands
    // E-Turbo upgrades the center cartridge into a cyan/copper MGU-H electric spool motor sleeve + HV cable
    this.setInspectMeta(this.getInspectMetas().turbo);
    this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(cx, cy, cz, 0, 0, Math.PI * 0.5, isETurbo ? 0.19 * s : 0.14 * s, isETurbo ? 0.36 * s : 0.32 * s, isETurbo ? 0.19 * s : 0.14 * s),
        isETurbo ? [0.16, 0.58, 0.68, 1.0] : C_CART,
        [0.58, 44]
    );
    if (isETurbo) {
        // Copper stator bands + orange HV MGU-H inverter terminal on top of CHRA
        for (const ox of [-0.07 * s, 0.07 * s]) {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx + ox, cy, cz, 0, 0, Math.PI * 0.5, 0.20 * s, 0.032 * s, 0.20 * s), [0.82, 0.48, 0.20, 1.0], [0.76, 62]);
        }
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx, cy + 0.23 * s, cz, 0, 0, 0, 0.14 * s, 0.09 * s, 0.14 * s), [0.94, 0.44, 0.12, 1.0], [0.68, 54]);
        this.addPipe(this.staticOpaque, [[cx, cy + 0.27 * s, cz], [cx, cy + 0.34 * s, cz + 0.24 * s * flipZ]], 0.018 * s, [0.94, 0.44, 0.12, 1.0], [0.62, 48]);
    } else {
        this.addPart(this.staticOpaque, 'hex', this.matTRS(cx, cy + 0.16 * s, cz, 0, 0, 0, 0.044 * s, 0.10 * s, 0.044 * s), [0.20, 0.46, 0.78, 1.0], [0.74, 58]);
        this.addPipe(this.staticOpaque, [[cx, cy + 0.21 * s, cz], [cx, cy + 0.30 * s, cz + 0.18 * s * flipZ], [cx, cy + 0.12 * s, cz + 0.34 * s * flipZ]], 0.015 * s, C_COMP, [0.80, 64]);
    }
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx, cy - 0.16 * s, cz, 0, 0, 0, 0.042 * s, 0.12 * s, 0.042 * s), C_CART, [0.5, 36]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx - 0.09 * s, cy, cz, 0, 0, Math.PI * 0.5, 0.21 * s, 0.03 * s, 0.21 * s), stage === 'primary' ? C_WASTE : C_COMP, [0.78, 64]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx + 0.09 * s, cy, cz, 0, 0, Math.PI * 0.5, 0.19 * s, 0.03 * s, 0.19 * s), C_WASTE, [0.68, 54]);
    // Compressor snail + intake bellmouth (+ ported anti-surge shroud slots in Surge mode)
    this.addPart(this.staticOpaque, 'torus', this.matTRS(cx - 0.17 * s, cy, cz, 0, Math.PI * 0.5, 0, 0.25 * s, 0.25 * s, 0.25 * s), C_COMP, [0.78, 68]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx - 0.25 * s, cy, cz, 0, 0, Math.PI * 0.5, 0.19 * s, 0.15 * s, 0.19 * s), C_COMP, [0.72, 60]);
    this.addPart(this.staticOpaque, 'cone', this.matTRS(cx - 0.34 * s, cy, cz, 0, 0, Math.PI * 0.5, 0.22 * s, 0.09 * s, 0.22 * s), C_COMP, [0.78, 66]);
    if (isSurge) {
        // Ported anti-surge shroud collar ring + CNC block-off plate on charge neck (no BOV valve!)
        this.addPart(this.staticOpaque, 'torus', this.matTRS(cx - 0.31 * s, cy, cz, 0, Math.PI * 0.5, 0, 0.21 * s, 0.21 * s, 0.04 * s), [0.16, 0.19, 0.24, 1.0], [0.68, 52]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx - 0.17 * s, cy + 0.22 * s, cz - 0.14 * s * flipZ, 0, 0, 0, 0.09 * s, 0.028 * s, 0.09 * s), C_CART, [0.72, 56]);
    } else if (isDiverter) {
        // Billet black & cyan Diverter Valve + heavy curved recirculation tube back to compressor inlet bellmouth
        const dvPos: Vec3 = [cx - 0.17 * s, cy + 0.26 * s, cz - 0.14 * s * flipZ];
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(dvPos[0], dvPos[1], dvPos[2], 0, 0, 0, 0.072 * s, 0.13 * s, 0.072 * s), [0.16, 0.18, 0.23, 1.0], [0.74, 58]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(dvPos[0], dvPos[1] + 0.045 * s, dvPos[2], 0, 0, 0, 0.078 * s, 0.03 * s, 0.078 * s), [0.16, 0.78, 0.86, 1.0], [0.78, 62]);
        this.addPipe(this.staticOpaque, [dvPos, [cx - 0.26 * s, cy + 0.26 * s, cz - 0.12 * s * flipZ], [cx - 0.30 * s, cy + 0.14 * s, cz - 0.04 * s * flipZ]], 0.032 * s, [0.18, 0.52, 0.86, 1.0], [0.58, 46]);
    } else if (!isBypassSc && !isWastegate) {
        // Atmospheric Blow-Off Valve (red anodized horn + brass adjustment screw)
        const bovPos: Vec3 = [cx - 0.17 * s, cy + 0.26 * s, cz - 0.14 * s * flipZ];
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(bovPos[0], bovPos[1], bovPos[2], 0, 0, 0, 0.068 * s, 0.14 * s, 0.068 * s), [0.80, 0.18, 0.18, 1.0], [0.72, 56]);
        this.addPart(this.staticOpaque, 'cone', this.matTRS(bovPos[0], bovPos[1] + 0.08 * s, bovPos[2], 0, 0, Math.PI, 0.086 * s, 0.055 * s, 0.086 * s), C_COMP, [0.82, 68]);
        this.addPart(this.staticOpaque, 'hex', this.matTRS(bovPos[0], bovPos[1] + 0.115 * s, bovPos[2], 0, 0, 0, 0.025 * s, 0.035 * s, 0.025 * s), [0.88, 0.68, 0.22, 1.0], [0.76, 60]);
    }
    // Turbine snail + heat-tinted downpipe + lambda O2 sensor
    this.addPart(this.staticOpaque, 'torus', this.matTRS(cx + 0.17 * s, cy, cz, 0, Math.PI * 0.5, 0, 0.22 * s, 0.22 * s, 0.22 * s), C_TURB, [0.40, 28]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx + 0.26 * s, cy, cz, 0, 0, Math.PI * 0.5, 0.15 * s, 0.16 * s, 0.15 * s), C_TURB, [0.35, 24]);
    this.addPipe(this.staticOpaque, [[cx + 0.33 * s, cy, cz], [cx + 0.62 * s, cy - 0.08 * s, cz], [cx + 0.78 * s, cy - 0.36 * s, cz]], 0.115 * s, C_TURB, [0.44, 34]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx + 0.55 * s, cy + 0.05 * s, cz, -0.35, 0, -0.35, 0.028 * s, 0.14 * s, 0.028 * s), C_WASTE, [0.7, 56]);
    if (isWastegate) {
        // Tall External Wastegate with finned violet/titanium cap + open stainless Screamer Pipe
        const wgX = cx + 0.05 * s;
        const wgY = cy + 0.29 * s;
        const wgZ = cz + 0.25 * s * flipZ;
        this.addPipe(this.staticOpaque, [[cx + 0.17 * s, cy + 0.14 * s, cz + 0.10 * s * flipZ], [wgX, wgY - 0.08 * s, wgZ]], 0.044 * s, C_TURB, [0.55, 42]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(wgX, wgY - 0.04 * s, wgZ, 0, 0, 0, 0.068 * s, 0.12 * s, 0.068 * s), C_WASTE, [0.72, 56]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(wgX, wgY + 0.05 * s, wgZ, 0, 0, 0, 0.095 * s, 0.085 * s, 0.095 * s), [0.56, 0.24, 0.78, 1.0], [0.78, 64]);
        // External open screamer pipe dumping downward beside turbine
        this.addPipe(this.staticOpaque, [[wgX + 0.04 * s, wgY - 0.06 * s, wgZ], [wgX + 0.22 * s, cy - 0.16 * s, wgZ + 0.14 * s * flipZ], [wgX + 0.30 * s, cy - 0.48 * s, wgZ + 0.18 * s * flipZ]], 0.036 * s, [0.78, 0.80, 0.84, 1.0], [0.84, 70]);
    } else if (!isETurbo && !isSurge) {
        // Internal wastegate pneumatic canister + actuator rod
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx - 0.04 * s, cy + 0.26 * s, cz + 0.16 * s * flipZ, 0, 0, Math.PI * 0.5, 0.08 * s, 0.16 * s, 0.08 * s), C_WASTE, [0.6, 48]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx + 0.10 * s, cy + 0.21 * s, cz + 0.10 * s * flipZ, 0.3, 0, Math.PI * 0.5, 0.018 * s, 0.24 * s, 0.018 * s), C_COMP, [0.7, 56]);
    }

    this.dynamicRotors.push({
        type: 'impeller',
        stage: stage || 'all',
        symmetry: 7,
        cx: cx - 0.35 * s, cy, cz,
        r: 0.148 * s,
        speedMult: 2.2,
        colorHub: C_HUB,
        colorBlade: C_BLADE
    });

    return {
        inlet: [cx - 0.36 * s, cy, cz],
        compOut: [cx - 0.17 * s, cy + 0.25 * s, cz],
        turbOut: [cx + 0.34 * s, cy, cz],
        downpipeOut: [cx + 0.78 * s, cy - 0.36 * s, cz],
        chra: [cx, cy, cz]
    };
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

addGearboxModel(xFront: number, bellR = 0.68) {
    const gbType = this.config.gearboxType || 'Manual';
    const speeds = Math.max(4, Math.min(9, parseInt(String(this.config.gearboxSpeeds), 10) || 6));
    const clutchType = this.config.clutchType || 'Monodisco Orgânica';
    const finalDrive = Math.max(2.0, Math.min(5.0, Number(this.config.finalDrive) || 3.73));

    const styles: Record<string, any> = {
        'Manual':           { caseCol: [0.50, 0.54, 0.60, 1.0], ribCol: [0.36, 0.40, 0.47, 1.0], turretCol: [0.24, 0.27, 0.33, 1.0], spec: [0.48, 38] },
        'Gated Manual':     { caseCol: [0.56, 0.60, 0.68, 1.0], ribCol: [0.80, 0.64, 0.24, 1.0], turretCol: [0.76, 0.80, 0.86, 1.0], spec: [0.74, 58] },
        'Sequencial':       { caseCol: [0.24, 0.27, 0.33, 1.0], ribCol: [0.76, 0.22, 0.22, 1.0], turretCol: [0.78, 0.60, 0.24, 1.0], spec: [0.68, 56] },
        'DCT':              { caseCol: [0.40, 0.45, 0.52, 1.0], ribCol: [0.72, 0.58, 0.26, 1.0], turretCol: [0.18, 0.22, 0.28, 1.0], spec: [0.58, 46] },
        'Multi-Embraiagem': { caseCol: [0.30, 0.36, 0.44, 1.0], ribCol: [0.18, 0.72, 0.68, 1.0], turretCol: [0.82, 0.64, 0.24, 1.0], spec: [0.72, 58] },
        'Automática':       { caseCol: [0.34, 0.37, 0.43, 1.0], ribCol: [0.48, 0.52, 0.58, 1.0], turretCol: [0.16, 0.18, 0.22, 1.0], spec: [0.46, 36] },
        'AMT':              { caseCol: [0.36, 0.42, 0.50, 1.0], ribCol: [0.20, 0.72, 0.86, 1.0], turretCol: [0.84, 0.52, 0.20, 1.0], spec: [0.70, 56] },
        'E-CVT':            { caseCol: [0.68, 0.75, 0.84, 1.0], ribCol: [0.90, 0.44, 0.12, 1.0], turretCol: [0.16, 0.56, 0.78, 1.0], spec: [0.76, 62] }
    };
    const st = styles[gbType] || styles['Manual'];
    const isEcvt = gbType === 'E-CVT';

    const bellRad = bellR * 0.88;
    const extraLen = isEcvt ? 0.12 : (speeds - 6) * 0.105;
    const caseLen = 1.12 + extraLen;
    const isMultiClutch = gbType === 'Multi-Embraiagem' || clutchType === 'Multi-Embraiagem';
    const effectiveClutchCount = isMultiClutch
      ? Math.max(3, Math.min(6, Math.round(Number(this.config.clutchCount) || 3)))
      : gbType === 'DCT'
        ? 2
        : 1;
    const bellLen = 0.46 + Math.max(0, effectiveClutchCount - 2) * 0.044;
    const xBell = xFront + bellLen * 0.55;
    const xCase = xFront + bellLen + 0.08 + caseLen * 0.5;
    const xTail = xCase + caseLen * 0.5 + 0.17;

    // Cloche da embraiagem translúcida + flange de aperto + atuador hidráulico
    this.setInspectMeta(this.getInspectMetas().gearbox);
    this.addPart(this.staticTrans, 'cone', this.matTRS(xBell, 0, 0, 0, 0, -Math.PI * 0.5, bellRad, bellLen, bellRad), st.caseCol, st.spec);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(xFront + 0.035, 0, 0, 0, 0, Math.PI * 0.5, bellRad * 1.03, 0.038, bellRad * 1.03), st.ribCol, [0.64, 50]);
    for (let b = 0; b < 8; b++) {
        const ba = (b * Math.PI * 2) / 8;
        this.addPart(this.staticOpaque, 'hex', this.matTRS(xFront + 0.01, Math.cos(ba) * (bellRad * 0.91), Math.sin(ba) * (bellRad * 0.91), ba, 0, Math.PI * 0.5, 0.026, 0.034, 0.026), [0.82, 0.86, 0.92, 1.0], [0.8, 62]);
    }
    const slaveZ = bellRad * 0.76;
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(xBell + 0.09, -0.11, slaveZ, 0, 0, Math.PI * 0.5, 0.044, 0.21, 0.044), [0.72, 0.76, 0.82, 1.0], [0.7, 56]);
    this.addPipe(this.staticOpaque, [[xBell + 0.09, -0.05, bellRad * 0.80], [xBell + 0.09, 0.17, bellRad * 0.85], [xBell + 0.30, 0.24, bellRad * 0.62]], 0.015, [0.78, 0.60, 0.24, 1.0], [0.78, 62]);

    // Embraiagem rotativa exposta consoante o Tipo de Caixa e Embraiagem selecionado
    this.dynamicRotors.push({
        type: 'clutchAssembly',
        clutchStyle: clutchType,
        clutchCount: effectiveClutchCount,
        symmetry: 6,
        cx: xFront + 0.17 + Math.max(0, effectiveClutchCount - 2) * 0.020, cy: 0, cz: 0,
        r: Math.min(0.38, bellRad * 0.70), thick: 0.11,
        speedMult: 1.0
    });

    // Carcaça principal da caixa (cutaway) + nervuras estruturais + cárter inferior
    this.addPart(this.staticTrans, 'bevelBox', this.matTRS(xCase, -0.09, 0, 0, 0, 0, caseLen, 0.62, 0.56), st.caseCol, st.spec);
    const ribCount = isEcvt ? 6 : Math.max(4, speeds - 1);
    for (let rk = 0; rk < ribCount; rk++) {
        const rx = xCase - caseLen * 0.40 + (rk / (ribCount - 1)) * (caseLen * 0.80);
        this.addPart(this.staticOpaque, 'box', this.matTRS(rx, -0.41, 0, 0, 0, 0, 0.030, 0.042, 0.54), st.ribCol, [0.55, 42]);
    }
    this.addPart(this.staticOpaque, 'hex', this.matTRS(xCase + 0.11, -0.44, 0, 0, 0, 0, 0.030, 0.034, 0.030), [0.84, 0.64, 0.24, 1.0], [0.78, 60]);

    if (gbType === 'E-CVT') {
        // Inversor de potência (PCU) superior + cabos laranja High-Voltage para MG1/MG2
        const C_HV = [0.92, 0.40, 0.08, 1.0];
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xCase, 0.27, 0, 0, 0, 0, caseLen * 0.68, 0.11, 0.42), [0.72, 0.78, 0.86, 1.0], [0.78, 64]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xCase, 0.34, 0, 0, 0, 0, caseLen * 0.56, 0.034, 0.30), st.turretCol, [0.68, 54]);
        this.addPipe(this.staticOpaque, [[xCase - 0.22, 0.27, 0.22], [xCase - 0.22, 0.14, 0.31], [xCase - 0.28, 0.03, 0.26]], 0.022, C_HV, [0.38, 28]);
        this.addPipe(this.staticOpaque, [[xCase + 0.22, 0.27, 0.22], [xCase + 0.22, 0.14, 0.31], [xCase + 0.28, 0.03, 0.26]], 0.022, C_HV, [0.38, 28]);
    } else if (gbType === 'Automática') {
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xCase, -0.43, 0, 0, 0, 0, caseLen * 0.92, 0.09, 0.50), st.turretCol, [0.35, 22]);
        this.addPipe(this.staticOpaque, [[xCase - 0.26, -0.20, 0.30], [xCase - 0.26, -0.02, 0.36], [xCase + 0.26, -0.02, 0.36], [xCase + 0.26, -0.20, 0.30]], 0.018, [0.80, 0.62, 0.24, 1.0], [0.78, 60]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(xCase + 0.16, 0.24, 0, 0, 0, 0, 0.095, 0.08, 0.095), [0.22, 0.25, 0.30, 1.0], [0.55, 40]);
    } else if (gbType === 'AMT') {
        // Módulo atuador eletro-hidráulico robotizado (bomba + acumulador + solenoides seletores + linhas para a cloche)
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xCase, 0.25, 0, 0, 0, 0, caseLen * 0.62, 0.11, 0.34), [0.24, 0.28, 0.35, 1.0], [0.66, 52]);
        this.addPart(this.staticOpaque, 'sphere', this.matTRS(xCase - 0.14, 0.35, 0.10, 0, 0, 0, 0.068, 0.068, 0.068), [0.18, 0.22, 0.28, 1.0], [0.72, 56]);
        for (const solX of [0.02, 0.14]) {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(xCase + solX, 0.34, -0.05, 0, 0, 0, 0.036, 0.096, 0.036), st.ribCol, [0.80, 62]);
        }
        this.addPipe(this.staticOpaque, [[xCase - 0.13, 0.25, -0.14], [xBell + 0.13, 0.19, -0.18], [xBell + 0.08, 0.05, -0.14]], 0.015, st.turretCol, [0.78, 60]);
    } else if (gbType === 'Sequencial') {
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xCase, 0.25, 0, 0, 0, 0, caseLen * 0.72, 0.11, 0.26), [0.74, 0.22, 0.22, 1.0], [0.68, 54]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(xCase, 0.35, 0, 0, 0, Math.PI * 0.5, 0.060, caseLen * 0.58, 0.060), st.turretCol, [0.78, 62]);
        this.addPipe(this.staticOpaque, [[xCase - 0.26, 0.35, 0.14], [xCase + 0.28, 0.35, 0.14]], 0.020, [0.84, 0.88, 0.92, 1.0], [0.82, 66]);
    } else if (gbType === 'DCT') {
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xCase, 0.25, 0, 0, 0, 0, caseLen * 0.68, 0.10, 0.32), st.ribCol, [0.66, 52]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xCase - 0.04, -0.08, -0.32, 0, 0, 0, 0.44, 0.25, 0.09), st.ribCol, [0.72, 56]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(xCase - 0.04, 0.11, -0.32, 0, 0, 0, 0.036, 0.13, 0.036), [0.20, 0.23, 0.28, 1.0], [0.5, 36]);
    } else if (gbType === 'Multi-Embraiagem') {
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xCase, 0.25, 0, 0, 0, 0, caseLen * 0.74, 0.105, 0.35), st.ribCol, [0.72, 56]);
        for (const solOff of [-0.18, 0.0, 0.18]) {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(xCase + solOff, 0.34, 0.10, 0, 0, 0, 0.034, 0.08, 0.034), st.turretCol, [0.78, 62]);
        }
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xCase - 0.03, -0.08, -0.33, 0, 0, 0, 0.50, 0.27, 0.10), st.ribCol, [0.74, 58]);
    } else if (gbType === 'Gated Manual') {
        // Torre aberta estilo Gated Manual: placa maquinada em H com canais marcados (alavanca animada no renderGL)
        const gX = xCase + 0.11;
        const cols = Math.max(2, Math.ceil(speeds / 2));
        const halfSpan = cols >= 4 ? 0.092 : cols === 3 ? 0.080 : 0.060;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(gX, 0.25, 0, 0, 0, 0, 0.34, 0.12, 0.27), [0.22, 0.25, 0.31, 1.0], [0.58, 44]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(gX, 0.355, 0, 0, 0, 0, 0.36, 0.030, 0.31), [0.84, 0.88, 0.94, 1.0], [0.86, 72]);
        for (const sx of [-0.14, 0.14]) {
            for (const sz of [-0.11, 0.11]) {
                this.addPart(this.staticOpaque, 'hex', this.matTRS(gX + sx, 0.335, sz, 0, 0, 0, 0.015, 0.065, 0.015), st.ribCol, [0.78, 60]);
            }
        }
        for (let ci = 0; ci < cols; ci++) {
            const gz = cols <= 1 ? 0 : -halfSpan + (ci / (cols - 1)) * (halfSpan * 2);
            this.addPart(this.staticOpaque, 'box', this.matTRS(gX, 0.371, gz, 0, 0, 0, 0.21, 0.012, 0.021), [0.06, 0.07, 0.10, 1.0], [0.15, 10]);
        }
        this.addPart(this.staticOpaque, 'box', this.matTRS(gX, 0.371, 0, 0, 0, 0, 0.028, 0.012, halfSpan * 2 + 0.022), [0.06, 0.07, 0.10, 1.0], [0.15, 10]);
        this.addPipe(this.staticOpaque, [[gX - 0.13, 0.27, 0.14], [xCase - 0.16, 0.21, 0.21], [xCase - 0.16, 0.05, 0.26]], 0.016, st.ribCol, [0.76, 60]);
    } else {
        // Torre Manual sincronizada com fole de base (alavanca + punho animados no renderGL)
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xCase + 0.13, 0.25, 0, 0, 0, 0, 0.29, 0.13, 0.22), st.turretCol, [0.60, 48]);
        this.addPart(this.staticOpaque, 'torus', this.matTRS(xCase + 0.13, 0.32, 0, Math.PI * 0.5, 0, 0, 0.076, 0.076, 0.044), [0.14, 0.16, 0.20, 1.0], [0.22, 14]);
    }

    // Veios internos + Power-Split Planetário E-CVT ou N pares de carretos dentados (4 a 9 mudanças)
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(xCase - 0.07, 0.02, 0, 0, 0, Math.PI * 0.5, 0.044, caseLen + 0.50, 0.044), [0.74, 0.78, 0.84, 1.0], [0.78, 64]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(xCase, -0.20, 0, 0, 0, Math.PI * 0.5, 0.038, caseLen * 0.92, 0.038), [0.62, 0.66, 0.72, 1.0], [0.72, 58]);

    const xStartG = xCase - caseLen * 0.41;
    const xEndG = xCase + caseLen * 0.22;
    const gearXPositions: number[] = [];
    const synchroSleeves: Array<{ restX: number; leftGear: number; rightGear: number }> = [];
    if (isEcvt) {
        // Motor-Gerador MG1 (Gerador + arranque híbrido)
        const xMg1 = xCase - caseLen * 0.32;
        const C_STATOR = [0.22, 0.26, 0.33, 1.0];
        const C_COPPER = [0.82, 0.42, 0.16, 1.0];
        this.addPart(this.staticOpaque, 'torus', this.matTRS(xMg1, 0.02, 0, 0, Math.PI * 0.5, 0, 0.185, 0.185, 0.185), C_STATOR, [0.55, 42]);
        this.addPart(this.staticOpaque, 'torus', this.matTRS(xMg1 - 0.05, 0.02, 0, 0, Math.PI * 0.5, 0, 0.15, 0.15, 0.15), C_COPPER, [0.74, 58]);
        this.dynamicRotors.push({ type: 'gearboxGear', symmetry: 16, cx: xMg1, cy: 0.02, cz: 0, r: 0.132, thick: 0.084, speedMult: -1.35, colorRim: [0.18, 0.62, 0.84, 1.0] });

        // Conjunto Planetário Divisor de Potência (Power-Split Device)
        const xPsd = xCase - caseLen * 0.06;
        this.addPart(this.staticTrans, 'torus', this.matTRS(xPsd, 0.02, 0, 0, Math.PI * 0.5, 0, 0.195, 0.195, 0.195), [0.74, 0.78, 0.84, 1.0], [0.72, 56]);
        this.dynamicRotors.push({ type: 'gearboxGear', symmetry: 18, cx: xPsd, cy: 0.02, cz: 0, r: 0.082, thick: 0.054, speedMult: 1.0, colorRim: [0.84, 0.68, 0.28, 1.0] });
        for (let pi = 0; pi < 3; pi++) {
            const pa = (pi * Math.PI * 2) / 3;
            this.dynamicRotors.push({
                type: 'gearboxGear', symmetry: 14,
                cx: xPsd, cy: 0.02 + Math.cos(pa) * 0.134, cz: Math.sin(pa) * 0.134,
                r: 0.050, thick: 0.052, speedMult: -1.65,
                colorRim: [0.64, 0.70, 0.78, 1.0]
            });
        }

        // Motor-Gerador MG2 (Tração elétrica de binário elevado + redução)
        const xMg2 = xCase + caseLen * 0.19;
        this.addPart(this.staticOpaque, 'torus', this.matTRS(xMg2, 0.02, 0, 0, Math.PI * 0.5, 0, 0.208, 0.208, 0.208), C_STATOR, [0.55, 42]);
        this.addPart(this.staticOpaque, 'torus', this.matTRS(xMg2 - 0.055, 0.02, 0, 0, Math.PI * 0.5, 0, 0.175, 0.175, 0.175), C_COPPER, [0.74, 58]);
        this.addPart(this.staticOpaque, 'torus', this.matTRS(xMg2 + 0.055, 0.02, 0, 0, Math.PI * 0.5, 0, 0.175, 0.175, 0.175), C_COPPER, [0.74, 58]);
        this.dynamicRotors.push({ type: 'gearboxGear', symmetry: 20, cx: xMg2, cy: 0.02, cz: 0, r: 0.164, thick: 0.115, speedMult: 0.90, colorRim: [0.20, 0.66, 0.88, 1.0] });
        this.dynamicRotors.push({ type: 'gearboxGear', symmetry: 18, cx: xMg2, cy: -0.20, cz: 0, r: 0.100, thick: 0.056, speedMult: -1.25, colorRim: [0.54, 0.59, 0.66, 1.0] });
    } else {
        const customRatios = Array.isArray(this.config.gearRatios) ? this.config.gearRatios : [];
        for (let gi = 0; gi < speeds; gi++) {
            const frac = speeds > 1 ? gi / (speeds - 1) : 0.5;
            const gx = xStartG + frac * (xEndG - xStartG);
            gearXPositions.push(gx);
            const rawRatio = Number(customRatios[gi]);
            const hasCustom = Number.isFinite(rawRatio) && rawRatio > 0;
            const clampedRatio = hasCustom ? Math.max(0.4, Math.min(5.0, rawRatio)) : (3.9 - frac * 2.9);
            const tNorm = (clampedRatio - 0.4) / 4.6;
            const topR = 0.115 - tNorm * 0.048;
            const botR = 0.220 - topR;
            const gCol = (gi % 2 === 0) ? [0.66, 0.71, 0.78, 1.0] : [0.54, 0.59, 0.66, 1.0];
            this.dynamicRotors.push({ type: 'gearboxGear', gearIndex: gi + 1, symmetry: 20, cx: gx, cy: 0.02, cz: 0, r: topR, thick: 0.046, speedMult: 1.0, colorRim: gCol });
            this.dynamicRotors.push({ type: 'gearboxGear', gearIndex: gi + 1, symmetry: 20, cx: gx, cy: -0.20, cz: 0, r: botR, thick: 0.046, speedMult: -0.78, isOutputDrive: true, colorRim: [0.48, 0.53, 0.60, 1.0] });
        }
        for (let gi = 0; gi < speeds; gi += 2) {
            if (gi + 1 < speeds) {
                synchroSleeves.push({
                    restX: 0.5 * (gearXPositions[gi] + gearXPositions[gi + 1]),
                    leftGear: gi + 1,
                    rightGear: gi + 2,
                });
            } else {
                synchroSleeves.push({
                    restX: gearXPositions[gi] - 0.038,
                    leftGear: 0,
                    rightGear: gi + 1,
                });
            }
        }
        // Carreto de marcha-atrás lateral
        this.dynamicRotors.push({ type: 'gearboxGear', symmetry: 20, cx: xStartG, cy: -0.09, cz: 0.18, r: 0.068, thick: 0.044, speedMult: -0.95, colorRim: [0.76, 0.58, 0.26, 1.0] });
    }
    this.gearboxShiftMeta = {
        isEcvt,
        gbType,
        clutchType,
        speeds,
        xStartG,
        xEndG,
        xCase,
        caseLen,
        clutchX: xFront + 0.17 + Math.max(0, effectiveClutchCount - 2) * 0.020,
        clutchR: Math.min(0.38, bellRad * 0.70),
        gearXPositions,
        synchroSleeves,
    };

    // Coroa do diferencial traseiro contida no interior da carcaça (atrás do trem de engrenagens, proporcional à relação final)
    const ringR = Math.max(0.13, Math.min(0.205, 0.13 + (finalDrive - 2.0) * 0.025));
    this.dynamicRotors.push({ type: 'gearboxGear', symmetry: 20, cx: xCase + caseLen * 0.405, cy: -0.14, cz: 0.03, r: ringR, thick: 0.054, speedMult: 1.0 / Math.max(1.5, finalDrive), isOutputDrive: true, colorRim: [0.78, 0.62, 0.28, 1.0] });
    this.addPart(this.staticOpaque, 'cone', this.matTRS(xTail, 0.02, 0, 0, 0, -Math.PI * 0.5, 0.22, 0.35, 0.22), st.caseCol, st.spec);
    this.dynamicRotors.push({
        type: 'driveshaft',
        symmetry: 4,
        cx: xTail + 0.23, cy: 0.02, cz: 0,
        r: 0.105, thick: 0.26,
        speedMult: 0.85,
        isOutputDrive: true,
        colorRim: [0.78, 0.82, 0.88, 1.0],
        colorHub: st.ribCol
    });

    return { xTailEnd: xTail + 0.37, caseLen, xCase };
}

getExhaustParams() {
    const exType = this.config.exhaustType || 'OEM Catalisador';
    const exMuffler = resolveExhaustMuffler(exType, this.config.exhaustMuffler);
    const mufSpec = EXHAUST_MUFFLER_SPECS[exMuffler];
    const tipsMode = this.config.exhaustTips || 'Simples';
    const exJunc = this.config.exhaustJunction || 'X-Pipe';
    const diamMm = Math.max(35, Math.min(140, Number(this.config.exhaustDiameter) || 63));
    const pipeR = (diamMm / 63.0) * 0.082;
    const styles: Record<string, { col: Color4; spec: [number, number]; catCol: Color4; mufCol: Color4; tipCol: Color4; hasCat: boolean; hasMuf: boolean; valved: boolean }> = {
        'OEM Catalisador':     { col: [0.54, 0.57, 0.62, 1.0], spec: [0.52, 40], catCol: [0.38, 0.41, 0.46, 1.0], mufCol: [0.48, 0.51, 0.56, 1.0], tipCol: [0.78, 0.82, 0.88, 1.0], hasCat: true, hasMuf: true, valved: false },
        'Sport Cat-Back':      { col: [0.72, 0.76, 0.82, 1.0], spec: [0.78, 62], catCol: [0.64, 0.68, 0.74, 1.0], mufCol: [0.74, 0.78, 0.84, 1.0], tipCol: [0.86, 0.90, 0.94, 1.0], hasCat: true, hasMuf: true, valved: false },
        'Inconel 4-1':         { col: [0.76, 0.60, 0.34, 1.0], spec: [0.76, 60], catCol: [0.68, 0.52, 0.28, 1.0], mufCol: [0.72, 0.56, 0.32, 1.0], tipCol: [0.82, 0.68, 0.42, 1.0], hasCat: false, hasMuf: true, valved: false },
        'Titânio Valvetronic': { col: [0.64, 0.62, 0.58, 1.0], spec: [0.78, 64], catCol: [0.58, 0.56, 0.54, 1.0], mufCol: [0.52, 0.56, 0.74, 1.0], tipCol: [0.34, 0.44, 0.86, 1.0], hasCat: true, hasMuf: true, valved: true },
        'Straight Pipe':       { col: [0.70, 0.62, 0.52, 1.0], spec: [0.72, 56], catCol: [0.62, 0.54, 0.44, 1.0], mufCol: [0.58, 0.48, 0.40, 1.0], tipCol: [0.36, 0.46, 0.86, 1.0], hasCat: false, hasMuf: false, valved: false }
    };
    const baseSt = styles[exType] || styles['OEM Catalisador'];
    return {
        exType,
        exMuffler,
        tipsMode,
        exJunc,
        diamMm,
        pipeR,
        st: { ...baseSt, hasMuf: mufSpec.hasMuf, valved: mufSpec.valved }
    };
}

addExhaustDownstreamSystem({ lanesZ, yLine, xStartPipe, xMid, xJunc, xCat, xMuf, xTip, pathItems, st, pipeR, exType, exMuffler = 'OEM Câmara', tipsMode, exJunc = 'X-Pipe', placeCatBeforeJunc = false }: any) {
    const hasDualLanes = lanesZ.length >= 2;
    const zMid = hasDualLanes ? (lanesZ[0] + lanesZ[1]) * 0.5 : lanesZ[0];
    const isMergedJunc = exJunc === 'Y-Pipe' || exJunc === 'Coletor Merge';
    const outLanesZ = (hasDualLanes && isMergedJunc) ? [zMid] : lanesZ;
    const trunkR = (hasDualLanes && isMergedJunc) ? pipeR * 1.18 : pipeR;
    const jX = (xJunc !== undefined && xJunc !== null) ? xJunc : ((xMid + xCat) * 0.5);
    const splitJunction = hasDualLanes && exJunc !== 'H-Pipe' && exJunc !== 'Sem União';
    const preEnd = splitJunction ? (jX - 0.24) : (jX + 0.02);
    const postStart = splitJunction ? (jX + 0.24) : (jX + 0.02);

    const drawCatAt = (lzCat: number, rCatBase: number) => {
        const catR = Math.max(0.14, rCatBase * 1.90);
        this.addPart(this.staticTrans, 'cyl', this.matTRS(xCat, yLine, lzCat, 0, 0, Math.PI * 0.5, catR, 0.46, catR), st.catCol, [0.58, 44]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(xCat, yLine, lzCat, 0, 0, Math.PI * 0.5, catR * 0.78, 0.34, catR * 0.78), [0.76, 0.54, 0.26, 1.0], [0.30, 18]);
        this.addPart(this.staticOpaque, 'hex', this.matTRS(xCat - 0.20, yLine + catR * 1.02, lzCat, 0, 0, 0, 0.026, 0.09, 0.026), [0.82, 0.64, 0.24, 1.0], [0.78, 62]);
    };

    // Troço a montante (coletor -> fole flexível -> junção)
    for (let bi = 0; bi < lanesZ.length; bi++) {
        const lz = lanesZ[bi];
        const startPt = (xStartPipe && xStartPipe[bi]) ? xStartPipe[bi] : [xMid - 0.30, yLine, lz];
        const pipePts = [startPt];
        if (Math.abs(startPt[0] - xMid) > 0.45) {
            pipePts.push([Math.min(startPt[0] + 0.24, xMid - 0.22), yLine, lz]);
        }
        pipePts.push([xMid - 0.14, yLine, lz], [xMid, yLine, lz], [preEnd, yLine, lz]);
        this.addPipe(this.staticOpaque, pipePts, pipeR, st.col, st.spec);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMid - 0.08, yLine, lz, 0, 0, Math.PI * 0.5, pipeR * 1.30, 0.18, pipeR * 1.30), [0.34, 0.37, 0.43, 1.0], [0.4, 28]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMid + 0.10, yLine, lz, 0, 0, Math.PI * 0.5, pipeR * 1.24, 0.04, pipeR * 1.24), [0.86, 0.89, 0.94, 1.0], [0.82, 68]);
        if (st.hasCat && placeCatBeforeJunc) {
            drawCatAt(lz, pipeR);
        }
    }

    // Geometria da forma de união / junção (X-Pipe, H-Pipe, Y-Pipe, Coletor Merge, Sem União)
    if (hasDualLanes) {
        const zL = lanesZ[0], zR = lanesZ[1];
        if (exJunc === 'X-Pipe') {
            this.addPipe(this.staticOpaque, [[preEnd, yLine, zL], [jX, yLine, zMid], [postStart, yLine, zR]], pipeR * 0.94, st.col, st.spec);
            this.addPipe(this.staticOpaque, [[preEnd, yLine, zR], [jX, yLine, zMid], [postStart, yLine, zL]], pipeR * 0.94, st.col, st.spec);
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(jX, yLine, zMid, 0, 0, 0, 0.24, pipeR * 2.15, Math.min(0.42, Math.abs(zR - zL) * 0.46)), st.catCol, [0.74, 56]);
            this.addPart(this.staticOpaque, 'hex', this.matTRS(jX, yLine + pipeR * 1.18, zMid, 0, 0, 0, 0.024, 0.05, 0.024), [0.82, 0.64, 0.24, 1.0], [0.78, 60]);
        } else if (exJunc === 'H-Pipe') {
            this.addPipe(this.staticOpaque, [[jX, yLine, zL], [jX, yLine, zR]], pipeR * 0.84, st.col, st.spec, [], false);
            for (const lz of lanesZ) {
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(jX, yLine, lz, 0, 0, Math.PI * 0.5, pipeR * 1.26, 0.14, pipeR * 1.26), st.catCol, [0.72, 54]);
            }
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(jX, yLine, zMid, Math.PI * 0.5, 0, 0, pipeR * 1.08, 0.06, pipeR * 1.08), [0.84, 0.88, 0.92, 1.0], [0.80, 64]);
        } else if (exJunc === 'Y-Pipe') {
            this.addPipe(this.staticOpaque, [[preEnd, yLine, zL], [jX - 0.06, yLine, (zL + zMid) * 0.5], [jX + 0.10, yLine, zMid]], pipeR * 0.96, st.col, st.spec);
            this.addPipe(this.staticOpaque, [[preEnd, yLine, zR], [jX - 0.06, yLine, (zR + zMid) * 0.5], [jX + 0.10, yLine, zMid]], pipeR * 0.96, st.col, st.spec);
            this.addPart(this.staticOpaque, 'cone', this.matTRS(jX + 0.12, yLine, zMid, 0, 0, -Math.PI * 0.5, trunkR * 1.34, 0.28, trunkR * 1.34), st.catCol, st.spec);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(postStart, yLine, zMid, 0, 0, Math.PI * 0.5, trunkR * 1.22, 0.05, trunkR * 1.22), [0.86, 0.89, 0.94, 1.0], [0.82, 68]);
        } else if (exJunc === 'Coletor Merge') {
            this.addPipe(this.staticOpaque, [[preEnd, yLine, zL], [jX - 0.05, yLine, zMid]], pipeR * 0.95, st.col, st.spec);
            this.addPipe(this.staticOpaque, [[preEnd, yLine, zR], [jX - 0.05, yLine, zMid]], pipeR * 0.95, st.col, st.spec);
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(jX - 0.08, yLine, zMid, 0, 0, 0, 0.16, pipeR * 2.2, Math.abs(zR - zL) * 0.65), [0.28, 0.32, 0.38, 1.0], [0.64, 48]);
            this.addPart(this.staticOpaque, 'cone', this.matTRS(jX + 0.08, yLine, zMid, 0, 0, -Math.PI * 0.5, trunkR * 1.56, 0.30, trunkR * 1.56), [0.76, 0.58, 0.28, 1.0], [0.74, 58]);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(postStart, yLine, zMid, 0, 0, Math.PI * 0.5, trunkR * 1.25, 0.05, trunkR * 1.25), [0.86, 0.89, 0.94, 1.0], [0.82, 68]);
        }
    } else if (exJunc === 'Coletor Merge' || exJunc === 'Y-Pipe') {
        this.addPart(this.staticOpaque, 'cone', this.matTRS(jX, yLine, lanesZ[0], 0, 0, -Math.PI * 0.5, pipeR * 1.65, 0.28, pipeR * 1.65), [0.76, 0.58, 0.28, 1.0], [0.74, 58]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(jX + 0.15, yLine, lanesZ[0], 0, 0, Math.PI * 0.5, pipeR * 1.28, 0.05, pipeR * 1.28), [0.86, 0.89, 0.94, 1.0], [0.82, 68]);
    }

    // Troço a jusante (junção -> catalisador opcional -> panela -> ponteiras)
    for (let oi = 0; oi < outLanesZ.length; oi++) {
        const lzOut = outLanesZ[oi];
        this.addPipe(this.staticOpaque, [[postStart, yLine, lzOut], [xTip - 0.06, yLine, lzOut]], trunkR, st.col, st.spec);
        if (st.hasCat && !placeCatBeforeJunc) {
            drawCatAt(lzOut, trunkR);
        }
        if (st.hasMuf) {
            const mufR = Math.max(0.15, trunkR * 1.75);
            if (exMuffler === 'Ressonador / Glasspack') {
                const resR = Math.max(0.115, trunkR * 1.42);
                const resLen = 0.60;
                this.addPart(this.staticTrans, 'cyl', this.matTRS(xMuf, yLine, lzOut, 0, 0, Math.PI * 0.5, resR, resLen, resR), st.mufCol, st.spec);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMuf, yLine, lzOut, 0, 0, Math.PI * 0.5, resR * 0.84, resLen * 0.80, resR * 0.84), [0.80, 0.56, 0.24, 1.0], [0.22, 14]);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMuf, yLine, lzOut, 0, 0, Math.PI * 0.5, trunkR * 0.92, resLen * 0.98, trunkR * 0.92), [0.82, 0.85, 0.90, 1.0], [0.68, 54]);
                this.addPart(this.staticOpaque, 'cone', this.matTRS(xMuf - resLen * 0.56, yLine, lzOut, 0, 0, -Math.PI * 0.5, resR * 0.98, 0.10, resR * 0.98), st.col, st.spec);
                this.addPart(this.staticOpaque, 'cone', this.matTRS(xMuf + resLen * 0.56, yLine, lzOut, 0, 0, Math.PI * 0.5, resR * 0.98, 0.10, resR * 0.98), st.col, st.spec);
            } else if (exMuffler === 'Straight-Through') {
                const stLen = exType === 'Inconel 4-1' ? 0.42 : 0.48;
                this.addPart(this.staticTrans, 'bevelBox', this.matTRS(xMuf, yLine, lzOut, 0, 0, 0, stLen, mufR * 1.24, mufR * 1.56), st.mufCol, st.spec);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMuf, yLine, lzOut, 0, 0, Math.PI * 0.5, trunkR * 0.96, stLen * 1.06, trunkR * 0.96), [0.84, 0.88, 0.92, 1.0], [0.76, 62]);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMuf - stLen * 0.51, yLine, lzOut, 0, 0, Math.PI * 0.5, trunkR * 1.28, 0.04, trunkR * 1.28), [0.88, 0.90, 0.94, 1.0], [0.82, 68]);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMuf + stLen * 0.51, yLine, lzOut, 0, 0, Math.PI * 0.5, trunkR * 1.28, 0.04, trunkR * 1.28), [0.88, 0.90, 0.94, 1.0], [0.82, 68]);
            } else if (exMuffler === 'Twin-Chamber Muscle') {
                const tcLen = 0.62;
                const tcW = mufR * 2.28;
                const tcH = mufR * 1.48;
                this.addPart(this.staticTrans, 'bevelBox', this.matTRS(xMuf, yLine, lzOut, 0, 0, 0, tcLen, tcH, tcW), st.mufCol, st.spec);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMuf, yLine, lzOut - mufR * 0.36, 0, 0, Math.PI * 0.5, trunkR * 0.72, tcLen * 0.84, trunkR * 0.72), [0.74, 0.78, 0.84, 1.0], [0.64, 48]);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMuf, yLine, lzOut + mufR * 0.36, 0, 0, Math.PI * 0.5, trunkR * 0.72, tcLen * 0.84, trunkR * 0.72), [0.74, 0.78, 0.84, 1.0], [0.64, 48]);
                for (const bx of [-0.16, 0.0, 0.16]) {
                    this.addPart(this.staticOpaque, 'box', this.matTRS(xMuf + bx, yLine, lzOut, 0, 0, 0, 0.024, tcH * 0.90, tcW * 0.90), st.col, [0.55, 40]);
                }
                for (const rx of [-0.21, 0.21]) {
                    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xMuf + rx, yLine, lzOut, 0, 0, 0, 0.032, tcH * 1.04, tcW * 1.03), [0.28, 0.32, 0.38, 1.0], [0.68, 52]);
                }
            } else {
                const mufLen = exType === 'Inconel 4-1' ? 0.42 : 0.56;
                this.addPart(this.staticTrans, 'bevelBox', this.matTRS(xMuf, yLine, lzOut, 0, 0, 0, mufLen, mufR * 1.48, mufR * 1.94), st.mufCol, st.spec);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMuf, yLine, lzOut, 0, 0, Math.PI * 0.5, trunkR * 0.88, mufLen * 0.92, trunkR * 0.88), [0.78, 0.82, 0.88, 1.0], [0.65, 52]);
                this.addPart(this.staticOpaque, 'box', this.matTRS(xMuf - 0.09, yLine, lzOut, 0, 0, 0, 0.024, mufR * 1.32, mufR * 1.70), st.col, [0.5, 36]);
                this.addPart(this.staticOpaque, 'box', this.matTRS(xMuf + 0.09, yLine, lzOut, 0, 0, 0, 0.024, mufR * 1.32, mufR * 1.70), st.col, [0.5, 36]);
                if (st.valved) {
                    const valveZ = lzOut + (lzOut <= 0 ? -mufR * 1.12 : mufR * 1.12);
                    this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMuf + 0.16, yLine + mufR * 1.05, lzOut, 0, 0, 0, 0.056, 0.12, 0.056), [0.84, 0.64, 0.24, 1.0], [0.78, 62]);
                    this.addPart(this.staticOpaque, 'cyl', this.matTRS(xMuf, yLine + trunkR * 0.96, valveZ, 0, 0, 0, 0.042, 0.09, 0.042), [0.84, 0.64, 0.24, 1.0], [0.78, 62]);
                    this.addPipe(this.staticOpaque, [[xMuf - 0.34, yLine, lzOut], [xMuf, yLine, valveZ], [xTip - 0.28, yLine, lzOut]], trunkR * 0.72, st.tipCol, [0.80, 64]);
                }
            }
        }
    }

    const hasOutDual = outLanesZ.length >= 2;
    const tipPositions = [];
    if (tipsMode === 'Simples') {
        const cZ = hasOutDual ? (outLanesZ[0] + outLanesZ[1]) * 0.5 : outLanesZ[0];
        if (hasOutDual) {
            this.addPipe(this.staticOpaque, [[xTip - 0.42, yLine, outLanesZ[0]], [xTip - 0.10, yLine, cZ]], trunkR * 0.92, st.col, st.spec);
            this.addPipe(this.staticOpaque, [[xTip - 0.42, yLine, outLanesZ[1]], [xTip - 0.10, yLine, cZ]], trunkR * 0.92, st.col, st.spec);
        }
        tipPositions.push({ lz: outLanesZ[0], tz: cZ });
    } else if (tipsMode === 'Dupla') {
        if (hasOutDual) {
            tipPositions.push({ lz: outLanesZ[0], tz: outLanesZ[0] }, { lz: outLanesZ[1], tz: outLanesZ[1] });
        } else {
            for (const s of [-1, 1]) {
                const tz = outLanesZ[0] + s * Math.max(0.14, pipeR * 1.38);
                this.addPipe(this.staticOpaque, [[xTip - 0.30, yLine, outLanesZ[0]], [xTip - 0.08, yLine, tz]], pipeR * 0.85, st.col, st.spec);
                tipPositions.push({ lz: outLanesZ[0], tz });
            }
        }
    } else {
        if (hasOutDual) {
            for (const bZ of outLanesZ) {
                const off = Math.max(0.11, pipeR * 1.28);
                for (const s of [-1, 1]) {
                    const tz = bZ + s * off;
                    this.addPipe(this.staticOpaque, [[xTip - 0.30, yLine, bZ], [xTip - 0.08, yLine, tz]], pipeR * 0.82, st.col, st.spec);
                    tipPositions.push({ lz: bZ, tz });
                }
            }
        } else {
            const stepZ = Math.max(0.13, pipeR * 1.50);
            for (let qi = -1.5; qi <= 1.5; qi += 1.0) {
                const tz = outLanesZ[0] + qi * stepZ;
                this.addPipe(this.staticOpaque, [[xTip - 0.32, yLine, outLanesZ[0]], [xTip - 0.08, yLine, tz]], pipeR * 0.78, st.col, st.spec);
                tipPositions.push({ lz: outLanesZ[0], tz });
            }
        }
    }

    const tipR = pipeR * 1.24;
    for (const tp of tipPositions) {
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(xTip + 0.08, yLine, tp.tz, 0, 0, Math.PI * 0.5, tipR, 0.32, tipR), st.tipCol, [0.85, 72]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(xTip + 0.25, yLine, tp.tz, 0, 0, Math.PI * 0.5, tipR * 0.82, 0.02, tipR * 0.82), [0.06, 0.07, 0.09, 1.0], [0.1, 8]);
        this.exhaustTips.push({ dir: 1, x: xTip + 0.26, y: yLine, z: tp.tz, r: tipR * 0.90, hot: exType === 'Straight Pipe' || exType === 'Inconel 4-1' || exType === 'Titânio Valvetronic' || exMuffler === 'Sem Silenciador', explode: this.currentInspectMeta?.explode });
    }

    for (let pi = 0; pi < pathItems.length; pi++) {
        const pItem = pathItems[pi];
        let postLz = pItem.lz;
        const jPts = [];
        if (hasDualLanes && exJunc === 'X-Pipe') {
            const otherLz = pItem.lz === lanesZ[0] ? lanesZ[1] : lanesZ[0];
            jPts.push([preEnd, yLine, pItem.lz], [jX, yLine, zMid], [postStart, yLine, otherLz]);
            postLz = otherLz;
        } else if (hasDualLanes && isMergedJunc) {
            jPts.push([preEnd, yLine, pItem.lz], [jX + 0.08, yLine, zMid]);
            postLz = zMid;
        } else {
            jPts.push([jX, yLine, pItem.lz]);
        }
        const matchTips = tipPositions.filter(tp => tp.lz === postLz);
        const chosenTip = matchTips.length ? matchTips[pi % matchTips.length] : tipPositions[pi % tipPositions.length];
        const midAndCat = placeCatBeforeJunc
            ? [[xMid, yLine, pItem.lz], [xCat, yLine, pItem.lz], ...jPts]
            : [[xMid, yLine, pItem.lz], ...jPts, [xCat, yLine, postLz]];
        const fullPath = [
            ...pItem.prefixPts,
            ...midAndCat,
            [xMuf, yLine, postLz],
            [xTip - 0.12, yLine, chosenTip.tz],
            [xTip + 0.32, yLine, chosenTip.tz]
        ];
        this.exhaustGasPaths.push({ pts: fullPath, phaseOff: pi / Math.max(1, pathItems.length), r: Math.max(0.030, pipeR * 0.54) });
    }
}

/**
 * Exhaust of an engine behind the rear axle: it runs back under the sump. Built as usual, half a turn
 * round the crankshaft's middle away from where it goes, and then turned into place.
 */
private addRearExitExhaust(exhaust: any, halfLenX: number, tailX: number) {
    const turn = ([x, y, z]: Vec3): Vec3 => [-x, y, -z];
    const yLine = this.sumpY - 0.3;
    const xMid = -halfLenX - 0.1;
    const xCat = xMid + 0.55;
    const xTip = Math.max(tailX, halfLenX + 0.9);
    const xMuf = xTip - 0.64;
    const xJunc = (xCat + xMuf) * 0.5;
    const starts: Vec3[] = exhaust.xStartPipe.map(turn);
    // Turned round, the left pipe is the right one
    const lanesZ = exhaust.lanesZ.map((z: number) => -z);
    const pathItems = lanesZ.map((lz: number, i: number) => ({ lz, prefixPts: [starts[i], [starts[i][0], yLine, lz]] }));
    const opaque = this.staticOpaque.length;
    const trans = this.staticTrans.length;
    for (let i = 0; i < starts.length; i++) {
        this.addPipe(this.staticOpaque, [starts[i], [starts[i][0] - 0.06, yLine + 0.25, lanesZ[i]], [xMid - 0.3, yLine, lanesZ[i]]], exhaust.pipeR, exhaust.st.col, exhaust.st.spec);
    }
    this.addExhaustDownstreamSystem({ ...exhaust, lanesZ, yLine, xMid, xCat, xJunc, xMuf, xTip, pathItems, xStartPipe: null });
    const half = this.matTRS(0, 0, 0, 0, Math.PI, 0, 1, 1, 1);
    for (const part of [...this.staticOpaque.slice(opaque), ...this.staticTrans.slice(trans)]) {
        part.model = this.matMul(half, part.model);
    }
    for (const tip of this.exhaustTips) { tip.x *= -1; tip.z *= -1; tip.dir = -1; }
    for (const gas of this.exhaustGasPaths) gas.pts = gas.pts.map(turn);
}

buildStandaloneGearboxScene() {
    this.sceneCenterX = 0;
    const isEcvt = this.config.gearboxType === 'E-CVT';
    const speeds = Math.max(4, Math.min(9, parseInt(String(this.config.gearboxSpeeds), 10) || 6));
    const extraLen = isEcvt ? 0.12 : (speeds - 6) * 0.105;
    this.addGearboxModel(-1.18 - extraLen * 0.3, 0.62);
    this.baseDist = 4.6 + (isEcvt ? 0.12 : Math.max(0, speeds - 6) * 0.20);
}

buildStandaloneExhaustScene() {
    this.sceneCenterX = 0;
    const n = Math.max(1, Math.min(16, parseInt(String(this.config.cilindros), 10) || 4));
    const fmt = ['I', 'V', 'VR', 'W', 'B', 'WANKEL'].includes(this.config.formato) ? this.config.formato : 'I';
    const supportsJunc = EXHAUST_JUNCTION_FORMATS.includes(fmt);
    const { exType, exMuffler, tipsMode, exJunc, pipeR, st } = this.getExhaustParams();
    const effJunc = supportsJunc ? exJunc : 'Sem União';
    const runnerR = Math.max(0.036, Math.min(0.095, pipeR * 0.66));

    const useDualHeaders = supportsJunc;
    const lanesZ = useDualHeaders ? [-0.46, 0.46] : [0.0];
    const portCounts = useDualHeaders
        ? [Math.max(1, Math.min(5, Math.ceil(n / 2))), Math.max(1, Math.min(5, Math.floor(n / 2)))]
        : [Math.min(6, n)];
    const xPortStart = -1.78, xPortEnd = -1.04;
    const xCol = -0.82, xMid = -0.44, xJunc = 0.00, xCat = 0.54, xMuf = 1.14, xTip = 1.80;
    const yLine = -0.06;
    const pathItems = [];
    const xStartPipe = [];

    for (let bi = 0; bi < lanesZ.length; bi++) {
        const lz = lanesZ[bi];
        const collPt = [xCol, yLine, lz];
        xStartPipe.push(collPt);
        const pCount = portCounts[bi];

        for (let pi = 0; pi < pCount; pi++) {
            const frac = pCount > 1 ? pi / (pCount - 1) : 0.5;
            const px = xPortStart + frac * (xPortEnd - xPortStart);
            const py = 0.24;
            const pz = useDualHeaders ? (lz * 1.15) : ((pi % 2 === 0 ? -0.10 : 0.10));
            this.addPart(this.staticTrans, 'cyl', this.matTRS(px, py + 0.14, pz, 0, 0, 0, 0.10, 0.26, 0.10), [0.56, 0.60, 0.66, 1.0], [0.46, 36]);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(px, py + 0.04, pz, 0, 0, 0, 0.072, 0.025, 0.072), [0.95, 0.46, 0.18, 1.0], [0.7, 50]);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(px, py + 0.17, pz, 0, 0, 0, 0.016, 0.22, 0.016), [0.80, 0.84, 0.88, 1.0], [0.8, 64]);
            this.addPart(this.staticOpaque, 'box', this.matTRS(px, py, pz, 0, 0, 0, 0.13, 0.036, 0.14), st.col, st.spec);

            const midRun = [px + 0.18, 0.08 + (pi % 2) * 0.05, lz * (1.12 + 0.08 * (1 - frac))];
            this.addPipe(this.staticOpaque, [[px, py, pz], midRun, collPt], runnerR, st.col, st.spec);
            pathItems.push({ lz, prefixPts: [[px, py, pz], midRun, collPt] });
        }

        this.addPart(this.staticOpaque, 'cone', this.matTRS(xCol + 0.08, yLine, lz, 0, 0, -Math.PI * 0.5, runnerR * 1.85, 0.22, runnerR * 1.85), st.catCol, st.spec);
    }

    this.addExhaustDownstreamSystem({ lanesZ, yLine, xStartPipe, xMid, xJunc, xCat, xMuf, xTip, pathItems, st, pipeR, exType, exMuffler, tipsMode, exJunc: effJunc, placeCatBeforeJunc: false });
    this.baseDist = 5.4;
}

getWindingStyle(wName: string) {
    switch (wName) {
        case 'Litz Alta Freq.':
            return { col: [0.92, 0.66, 0.24, 1.0], spec: [0.84, 66], barStyle: 'hairpin' };
        case 'Concentrado':
            return { col: [0.78, 0.36, 0.16, 1.0], spec: [0.74, 54], barStyle: 'bobbin' };
        case 'Alumínio Leve':
            return { col: [0.76, 0.80, 0.86, 1.0], spec: [0.84, 68], barStyle: 'alu' };
        default:
            return { col: [0.89, 0.49, 0.20, 1.0], spec: [0.86, 68], barStyle: 'hairpin' };
    }
}

addInverterUnit(x: number, y: number, z: number, scale = 1.0, phaseTargets: Vec3[] | null = null) {
    const inv = this.config.inverterType || 'SiC Dual 800V';
    const s = scale;
    const isGan = inv === 'GaN Alta Freq.';
    const isSic = inv === 'SiC Dual 800V';
    const isMos = inv === 'MOSFET 48V';

    const wX = (isGan ? 0.34 : (isSic ? 0.52 : (isMos ? 0.32 : 0.46))) * s;
    const hY = (isGan ? 0.11 : (isMos ? 0.10 : 0.15)) * s;
    const dZ = (isSic ? 0.42 : (isMos ? 0.28 : 0.36)) * s;

    const bodyCol = isSic ? [0.16, 0.19, 0.24, 1.0] : (isGan ? [0.26, 0.32, 0.40, 1.0] : [0.58, 0.63, 0.70, 1.0]);
    const trimCol = isSic ? [0.52, 0.40, 0.90, 1.0] : (isGan ? [0.18, 0.76, 0.74, 1.0] : (isMos ? [0.78, 0.60, 0.24, 1.0] : [0.38, 0.44, 0.52, 1.0]));

    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y, z, 0, 0, 0, wX, hY, dZ), bodyCol, [0.68, 52]);
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y + hY * 0.48, z, 0, 0, 0, wX * 0.90, hY * 0.16, dZ * 0.86), trimCol, [0.76, 60]);

    const finCnt = isGan ? 9 : 6;
    for (let f = 0; f < finCnt; f++) {
        const fz = z + (-0.36 + (0.72 * f) / Math.max(1, finCnt - 1)) * dZ;
        this.addPart(this.staticOpaque, 'box', this.matTRS(x, y + hY * 0.59, fz, 0, 0, 0, wX * 0.80, hY * 0.14, 0.012 * s), [0.74, 0.78, 0.84, 1.0], [0.80, 64]);
    }

    const C_HV_ORANGE = [0.96, 0.42, 0.08, 1.0];
    const C_COPPER = [0.88, 0.50, 0.20, 1.0];
    for (const sgn of [-1, 1]) {
        const hz = z + sgn * dZ * 0.24;
        const hx = x - wX * 0.53;
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(hx, y, hz, 0, 0, Math.PI * 0.5, 0.032 * s, 0.09 * s, 0.032 * s), C_HV_ORANGE, [0.55, 38]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(hx - 0.035 * s, y, hz, 0, 0, Math.PI * 0.5, 0.020 * s, 0.05 * s, 0.020 * s), [0.84, 0.87, 0.92, 1.0], [0.84, 68]);
    }

    const targets = phaseTargets || [
        [x + wX * 0.14, y - hY * 1.45, z - dZ * 0.24],
        [x + wX * 0.14, y - hY * 1.45, z],
        [x + wX * 0.14, y - hY * 1.45, z + dZ * 0.24]
    ];
    for (let p = 0; p < 3; p++) {
        const pz = z + (p - 1) * dZ * 0.22;
        const pStart = [x + wX * 0.24, y - hY * 0.36, pz];
        const pMid = [x + wX * 0.30, (pStart[1] + targets[p][1]) * 0.52, (pz + targets[p][2]) * 0.5];
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(pStart[0], pStart[1], pStart[2], 0, 0, 0, 0.052 * s, 0.038 * s, 0.042 * s), C_HV_ORANGE, [0.52, 36]);
        this.addPipe(this.staticOpaque, [pStart, pMid, targets[p]], 0.018 * s, C_COPPER, [0.86, 68], [], true);
        this.hvPaths.push({ pts: [pStart, pMid, targets[p]], r: 0.024 * s, phaseOff: p * 0.22, kind: 'phase' });
    }

    return {
        hvInputPos: [x - wX * 0.55, y, z - dZ * 0.24],
        hvInputNeg: [x - wX * 0.55, y, z + dZ * 0.24]
    };
}

addEvMguUnit({ x = 0, y = 0, z = 0, scale = 1.0, flipDir = 1, includeInverter = true, rotorIdx = 0, archOverride = null as string | null, includeDiffAxle = false, isCompactPancake = false }) {
    const baseMeta = this.getInspectMetas().hybridMotor;
    const curVm = this.config.viewMode || 'engine';
    const isStandaloneEm = curVm === 'electric' || curVm === 'emotor';
    const bx = isStandaloneEm ? 0 : 1.35;
    const by = isStandaloneEm ? 0 : 0.72;
    const bz = isStandaloneEm ? 0 : 0.95;

    const s = scale;
    const mArch = archOverride || this.config.emotorArch || 'PMSM Radial';
    const isInWheel = mArch === 'In-Wheel Hub';
    const isAxial = mArch === 'Axial Flux' || isInWheel;
    const emKw = Math.max(5, Math.min(600, Number(this.config.emotorKw) || 165));
    const cooling = this.config.emotorCooling || 'Glicol (Camisa)';
    const wd = this.getWindingStyle(this.config.emotorWinding || 'Hairpin Cobre');

    const withExp = (
      idSuffix: string,
      namePt: string,
      nameEn: string,
      ex: number,
      ey: number,
      ez: number
    ) => ({
      ...baseMeta,
      id: `${baseMeta.id}-${idSuffix}`,
      namePt,
      nameEn,
      explode: [ex, ey, ez] as [number, number, number],
    });
    const caseMeta = withExp('case', 'Carcaça & Refrigeração MGU', 'MGU Housing & Cooling', bx, by + 1.08 * s, bz);
    const bellRearMeta = withExp('bell-rear', 'Tampa Traseira MGU', 'MGU Rear End Bell', bx - 0.56 * s, by, bz);
    const bellFrontMeta = withExp('bell-front', 'Tampa Frontal MGU', 'MGU Front End Bell', bx + 0.56 * s, by, bz);
    const hubOutDir = z >= 0 ? 1 : -1;
    const statorMeta = isInWheel
      ? withExp('stator', `Estator & Bobinagem (${this.config.emotorWinding || 'Hairpin'})`, `Stator & Winding (${this.config.emotorWinding || 'Hairpin'})`, bx, by, bz - hubOutDir * 0.36 * s)
      : withExp('stator', `Estator & Bobinagem (${this.config.emotorWinding || 'Hairpin'})`, `Stator & Winding (${this.config.emotorWinding || 'Hairpin'})`, bx, by, bz - 0.36 * s);
    const rotorMeta = isInWheel
      ? withExp('rotor', `Núcleo Rotor EV · ${mArch}`, `EV Rotor Core · ${mArch}`, bx, by, bz + hubOutDir * 0.96 * s)
      : withExp('rotor', `Núcleo Rotor EV · ${mArch}`, `EV Rotor Core · ${mArch}`, bx, by, bz + 1.02 * s);
    const rotorAxialRearMeta = withExp('rotor-rear', `Disco Rotor Traseiro · ${mArch}`, `Rear Rotor Disc · ${mArch}`, bx - 0.42 * s, by, bz + 0.98 * s);
    const rotorAxialFrontMeta = withExp('rotor-front', `Disco Rotor Frontal · ${mArch}`, `Front Rotor Disc · ${mArch}`, bx + 0.42 * s, by, bz + 0.98 * s);
    const invMeta = withExp('inverter', `Inversor & Terminais (${this.config.inverterType || 'SiC'})`, `Inverter & Busbar (${this.config.inverterType || 'SiC'})`, bx, by + 1.65 * s, bz);
    const diffMeta = withExp('diff', 'Diferencial & Semieixos MGU', 'MGU Diff & Half-Shafts', bx + 0.98 * s, by - 0.14 * s, bz);

    const kwNorm = Math.min(1.0, emKw / 320.0);
    const rStat = (isAxial ? 0.44 : 0.36) * (0.86 + kwNorm * 0.24) * s;
    const lenCore = isCompactPancake
        ? Math.max(0.18 * s, 0.24 * s)
        : (isAxial ? Math.max(0.16 * s, 0.22 * s) : Math.max(0.32 * s, (0.36 + kwNorm * 0.28) * s));
    const rRotor = isAxial ? rStat * 0.85 : rStat * 0.62;
    const rInnerEnd = isAxial ? rStat * 0.34 : rStat * 0.65;
    const poles = 8;

    const C_CASE = [0.54, 0.59, 0.66, 1.0];
    const C_BELL = [0.22, 0.25, 0.31, 1.0];
    const C_CORE = [0.20, 0.24, 0.30, 1.0];
    const C_STEEL = [0.76, 0.80, 0.86, 1.0];
    const C_INSUL = [0.90, 0.92, 0.95, 1.0];
    const C_HV = [0.96, 0.42, 0.08, 1.0];

    const rotorMode = mArch === 'Motor Indução' ? 'cage' : (mArch === 'EESM Bobinado' ? 'eesm' : 'n52');

    if (isInWheel) {
        // Motor Hub em eixo Z (roda/cubo)
        this.setInspectMeta(rotorMeta);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y, z, Math.PI * 0.5, 0, 0, 0.050 * s, lenCore + 0.34 * s, 0.050 * s), C_STEEL, [0.80, 66]);
        this.setInspectMeta(statorMeta);
        this.addPart(this.staticOpaque, 'hollowCyl', this.matTRS(x, y, z, Math.PI * 0.5, 0, 0, rStat * 0.94, lenCore * 0.34, rStat * 0.94), C_CORE, [0.44, 32]);
        for (let i = 0; i < 12; i++) {
            const a = (i * Math.PI * 2) / 12;
            const cr = rStat * 0.66;
            const coilH = (rStat - rInnerEnd) * 0.72;
            const coilW = Math.min(0.10 * s, (rStat * 1.4) / 12);
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x + Math.cos(a) * cr, y + Math.sin(a) * cr, z, 0, 0, a, coilH, coilW, lenCore * 0.54), wd.col, wd.spec);
        }
        this.setInspectMeta(caseMeta);
        this.addPart(this.staticTrans, 'hollowCyl', this.matTRS(x, y, z, Math.PI * 0.5, 0, 0, rStat * 1.07, lenCore * 1.12, rStat * 1.07), C_CASE, [0.58, 46]);
        const sideDir = z >= 0 ? 1 : -1;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x - rStat * 0.72, y + rStat * 0.54, z + sideDir * lenCore * 0.56, 0, 0, 0.45, 0.14 * s, 0.22 * s, 0.11 * s), [0.84, 0.18, 0.16, 1.0], [0.76, 58]);
    } else {
        // Veio central X + rolamentos internos + estator Radial / Fluxo Axial
        const shaftLen = lenCore + (isAxial ? 0.34 : 0.42) * s;
        this.setInspectMeta(rotorMeta);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, 0.052 * s, shaftLen, 0.052 * s), [0.60, 0.65, 0.72, 1.0], [0.80, 68]);
        if (isAxial) {
            this.setInspectMeta(statorMeta);
            this.addPart(this.staticOpaque, 'hollowCyl', this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, rStat * 0.94, lenCore * 0.34, rStat * 0.94), C_CORE, [0.42, 30]);
            for (let i = 0; i < 12; i++) {
                const a = (i * Math.PI * 2) / 12;
                const cr = rStat * 0.66;
                const coilH = (rStat - rInnerEnd) * 0.72;
                const coilW = Math.min(0.10 * s, (rStat * 1.45) / 12);
                this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y + Math.cos(a) * cr, z + Math.sin(a) * cr, a, 0, 0, lenCore * 0.54, coilH, coilW), wd.col, wd.spec);
            }
            this.setInspectMeta(caseMeta);
            this.addPart(this.staticTrans, 'hollowCyl', this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, rStat * 1.07, lenCore * 1.12, rStat * 1.07), C_CASE, [0.58, 46]);
            for (const endS of [-1, 1]) {
                this.setInspectMeta(endS < 0 ? bellRearMeta : bellFrontMeta);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(x + endS * lenCore * 0.58, y, z, 0, 0, Math.PI * 0.5, rStat * 1.07, 0.045 * s, rStat * 1.07), C_BELL, [0.64, 50]);
            }
        } else {
            this.setInspectMeta(statorMeta);
            const lamSlices = 5;
            for (let ls = 0; ls < lamSlices; ls++) {
                const lx = x + (-0.42 + (0.84 * ls) / (lamSlices - 1)) * lenCore;
                const colLam = ls % 2 === 0 ? C_CORE : [0.16, 0.19, 0.24, 1.0];
                this.addPart(this.staticOpaque, 'hollowCyl', this.matTRS(lx, y, z, 0, 0, Math.PI * 0.5, rStat * 0.94, lenCore / lamSlices * 0.92, rStat * 0.94), colLam, [0.38, 28]);
            }
            const slotCount = 12;
            for (let i = 0; i < slotCount; i++) {
                const a = (i * Math.PI * 2) / slotCount;
                const tr = rStat * 0.82;
                const ty = y + Math.cos(a) * tr;
                const tz = z + Math.sin(a) * tr;
                const toothW = Math.min(0.068 * s, (rStat * 1.35) / slotCount);
                this.addPart(this.staticOpaque, 'box', this.matTRS(x, ty, tz, a, 0, 0, lenCore * 1.02, rStat * 0.24, toothW), C_CORE, [0.40, 28]);
                for (const endS of [-1, 1]) {
                    const ex = x + endS * (lenCore * 0.52 + 0.025 * s);
                    const wr = rStat * 0.78;
                    const wy = y + Math.cos(a) * wr;
                    const wz = z + Math.sin(a) * wr;
                    if (wd.barStyle === 'bobbin') {
                        this.addPart(this.staticOpaque, 'box', this.matTRS(ex, wy, wz, a, 0, 0, 0.06 * s, rStat * 0.22, toothW), C_INSUL, [0.24, 16]);
                    }
                    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(ex, wy, wz, a, 0, 0, 0.075 * s, rStat * 0.20, toothW * 0.86), wd.col, wd.spec);
                }
            }
            this.setInspectMeta(caseMeta);
            this.addPart(this.staticTrans, 'hollowCyl', this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, rStat * 1.07, lenCore * 1.24, rStat * 1.07), C_CASE, [0.58, 46]);
            for (const endS of [-1, 1]) {
                this.setInspectMeta(endS < 0 ? bellRearMeta : bellFrontMeta);
                const bx = x + endS * (lenCore * 0.62);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(bx, y, z, 0, 0, Math.PI * 0.5, rStat * 1.09, 0.062 * s, rStat * 1.09), C_BELL, [0.64, 50]);
            }
        }

        // Arrefecimento EV visível na carcaça
        if (cooling === 'Ar (Aletas)') {
            this.setInspectMeta(caseMeta);
            const finNum = isAxial ? 4 : 7;
            for (let f = 0; f < finNum; f++) {
                const fx = x + (-0.42 + (0.84 * f) / Math.max(1, finNum - 1)) * lenCore;
                this.addPart(this.staticTrans, 'hollowCyl', this.matTRS(fx, y, z, 0, 0, Math.PI * 0.5, rStat * 1.14, 0.015 * s, rStat * 1.14), C_CASE, [0.56, 44]);
            }
            this.dynamicRotors.push({
                type: 'coolingFan',
                cx: x - lenCore * 0.68, cy: y, cz: z,
                r: rStat * 0.64, speedMult: flipDir * 1.0, symmetry: 7,
                colorHub: C_STEEL, colorBlade: [0.64, 0.70, 0.78, 1.0],
                meta: bellRearMeta
            });
        } else if (cooling === 'Glicol (Camisa)') {
            this.setInspectMeta(caseMeta);
            if (!isAxial) {
                this.addPart(this.staticTrans, 'hollowCyl', this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, rStat * 1.10, lenCore * 0.72, rStat * 1.10), [0.34, 0.42, 0.52, 1.0], [0.64, 52]);
            }
            for (const pSgn of [-1, 1]) {
                const px = x + pSgn * lenCore * 0.30, py = y + rStat * 1.08, pz = z - pSgn * rStat * 0.36;
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(px, py, pz, 0, 0, 0, 0.032 * s, 0.09 * s, 0.032 * s), C_STEEL, [0.80, 64]);
                this.addPart(this.staticOpaque, 'hex', this.matTRS(px, py + 0.05 * s, pz, 0, 0, 0, 0.040 * s, 0.032 * s, 0.040 * s), [0.22, 0.42, 0.64, 1.0], [0.78, 60]);
            }
        } else if (cooling === 'Óleo Direto') {
            this.setInspectMeta(caseMeta);
            const C_BRASS = [0.82, 0.64, 0.24, 1.0];
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y - rStat * 1.04, z, 0, 0, 0, lenCore * 0.90, 0.08 * s, rStat * 0.80), [0.18, 0.21, 0.26, 1.0], [0.46, 34]);
            this.addPipe(this.staticOpaque, [
                [x - lenCore * 0.42, y - rStat * 0.96, z + rStat * 0.35],
                [x - lenCore * 0.42, y + rStat * 0.10, z + rStat * 1.02],
                [x + lenCore * 0.42, y + rStat * 0.10, z + rStat * 1.02],
                [x + lenCore * 0.42, y + rStat * 0.62, z + rStat * 0.62]
            ], 0.020 * s, C_BRASS, [0.78, 60], [], true);
        } else if (cooling === 'Imersão Dielétrica') {
            this.setInspectMeta(caseMeta);
            this.addPart(this.staticTrans, 'bevelBox', this.matTRS(x, y, z, 0, 0, 0, lenCore * 1.14, rStat * 2.12, rStat * 2.12), [0.16, 0.24, 0.40, 1.0], [0.65, 50]);
            for (const sgn of [-1, 1]) {
                this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y, z + sgn * rStat * 1.12, 0, 0, 0, lenCore * 0.92, 0.12 * s, 0.06 * s), [0.42, 0.28, 0.86, 1.0], [0.72, 56]);
            }
        }
    }

    this.dynamicEvRotors.push({
        cx: x, cy: y, cz: z,
        rRotor, lenCore, poles,
        rotorMode, isAxial, isInWheel,
        scale: s, speedMult: flipDir, angle: rotorIdx * 0.45,
        meta: rotorMeta,
        metaRear: rotorAxialRearMeta,
        metaFront: rotorAxialFrontMeta,
    });

    if (includeDiffAxle) {
        this.setInspectMeta(diffMeta);
        const xDiff = x + lenCore * 0.68 + 0.16 * s;
        this.addPart(this.staticTrans, 'bevelBox', this.matTRS(xDiff, y, z, 0, 0, 0, 0.36 * s, rStat * 1.45, rStat * 1.45), C_CASE, [0.48, 36]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(xDiff, y, z, Math.PI * 0.5, 0, 0, 0.038 * s, 1.48 * s, 0.038 * s), [0.22, 0.26, 0.34, 1.0], [0.68, 52]);
        this.dynamicRotors.push({ type: 'gearboxGear', symmetry: 18, cx: xDiff, cy: y, cz: z, r: rStat * 0.58, thick: 0.08 * s, speedMult: 0.72, colorRim: C_STEEL, meta: diffMeta });
        for (const side of [-1, 1]) {
            const hubZ = z + side * 0.74 * s;
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(xDiff, y, hubZ, Math.PI * 0.5, 0, 0, 0.095 * s, 0.055 * s, 0.095 * s), C_STEEL, [0.80, 64]);
        }
    }

    const termY = y + rStat * 1.06;
    this.setInspectMeta(invMeta);
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, termY, z, 0, 0, 0, 0.15 * s, 0.065 * s, 0.22 * s), C_HV, [0.54, 40]);

    let hvPorts = null;
    if (includeInverter) {
        const phaseTargets = [
            [x, termY + 0.02 * s, z - 0.06 * s],
            [x, termY + 0.02 * s, z],
            [x, termY + 0.02 * s, z + 0.06 * s]
        ];
        hvPorts = this.addInverterUnit(x - 0.03 * s, termY + 0.24 * s, z, s * 0.86, phaseTargets);
    }
    this.setInspectMeta(null);

    return { x, y, z, rStat, lenCore, hvPorts };
}

addHvBatteryPack(cx: number, cy: number, cz: number, lenXBase: number, widthZBase: number) {
    this.setInspectMeta(this.getInspectMetas().hybrid);
    const chem = this.config.batteryChem || 'NMC 811';
    const cellFmt = this.config.cellFormat || 'Prismática';
    const packArch = this.config.batteryArch || 'Sub-Piso';
    const kwh = Math.max(0.5, Math.min(60.0, Number(this.config.batteryKwh) || 18.5));
    const capNorm = (kwh - 0.5) / 59.5;
    const isRearPack = packArch === 'Traseira Compacta';
    const isTPack = packArch === 'T-Pack Central';

    const lenX = lenXBase * (isRearPack ? 0.58 : (0.76 + capNorm * 0.26));
    const widthZ = widthZBase * (isRearPack ? 0.74 : (0.82 + capNorm * 0.20));
    const thickY = (isRearPack ? 0.28 : 0.20) + capNorm * 0.11;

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
    } else if (chem === 'NiMH Clássica') {
        cellCol = [0.80, 0.66, 0.28, 1.0];
        cellSpec = [0.74, 58];
    } else if (chem === 'Supercondensador') {
        cellCol = [0.16, 0.78, 0.72, 1.0];
        cellSpec = [0.82, 64];
    }

    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx, cy - thickY * 0.46, cz, 0, 0, 0, lenX * 1.04, 0.044, widthZ * 1.04), C_TRAY, [0.52, 38]);
    this.addPart(this.staticOpaque, 'box', this.matTRS(cx, cy - thickY * 0.36, cz, 0, 0, 0, lenX * 0.96, 0.020, widthZ * 0.96), C_COOLPLATE, [0.64, 48]);
    this.addPart(this.staticTrans, 'bevelBox', this.matTRS(cx, cy + 0.02, cz, 0, 0, 0, lenX, thickY, widthZ), [0.32, 0.38, 0.48, 1.0], [0.56, 46]);

    for (const sz of [-1, 1]) {
        const railZ = cz + sz * widthZ * 0.51;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx, cy, railZ, 0, 0, 0, lenX * 1.03, thickY * 0.85, 0.052), [0.44, 0.48, 0.54, 1.0], [0.62, 46]);
        for (let lb = 0; lb < 5; lb++) {
            const lx = cx + (-0.42 + (0.84 * lb) / 4) * lenX;
            this.addPart(this.staticOpaque, 'hex', this.matTRS(lx, cy + thickY * 0.44, railZ, 0, 0, 0, 0.020, 0.030, 0.020), C_STEEL, [0.84, 68]);
        }
    }

    for (const sz of [-1, 1]) {
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx - lenX * 0.54, cy - thickY * 0.28, cz + sz * widthZ * 0.26, 0, 0, Math.PI * 0.5, 0.024, 0.10, 0.024), [0.54, 0.62, 0.72, 1.0], [0.80, 62]);
    }

    if (packArch === 'Estrutural 800V') {
        for (let r = 0; r < 3; r++) {
            const rxPos = cx + (-0.26 + r * 0.26) * lenX;
            this.addPart(this.staticOpaque, 'box', this.matTRS(rxPos, cy + thickY * 0.05, cz, 0, 0, 0, 0.032, thickY * 0.80, widthZ * 0.94), [0.28, 0.32, 0.38, 1.0], [0.64, 48]);
        }
    }

    if (cellFmt === 'Cilíndrica 4680') {
        const rows = 8, cols = 5;
        const cellH = thickY * 0.68;
        for (let rx = 0; rx < rows; rx++) {
            const mx = cx + (-0.39 + (0.72 * rx) / (rows - 1)) * lenX;
            for (let czIdx = 0; czIdx < cols; czIdx++) {
                const mz = cz + (-0.36 + (0.72 * czIdx) / (cols - 1)) * widthZ;
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(mx, cy - 0.01, mz, 0, 0, 0, 0.044, cellH, 0.044), [0.74, 0.79, 0.86, 1.0], [0.84, 68]);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(mx, cy + cellH * 0.50, mz, 0, 0, 0, 0.022, 0.014, 0.022), cellCol, cellSpec);
            }
            this.addPart(this.staticOpaque, 'box', this.matTRS(mx, cy + cellH * 0.53, cz, 0, 0, 0, 0.024, 0.012, widthZ * 0.78), C_COPPER, [0.84, 64]);
        }
    } else if (cellFmt === 'Blade (Lâmina)') {
        const blades = 10;
        const bladeH = thickY * 0.66;
        for (let bx = 0; bx < blades; bx++) {
            const mx = cx + (-0.40 + (0.74 * bx) / (blades - 1)) * lenX;
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(mx, cy - 0.01, cz, 0, 0, 0, (lenX * 0.64) / blades, bladeH, widthZ * 0.84), cellCol, cellSpec);
            this.addPart(this.staticOpaque, 'box', this.matTRS(mx, cy + bladeH * 0.51, cz + widthZ * 0.34, 0, 0, 0, (lenX * 0.52) / blades, 0.014, 0.060), C_COPPER, [0.82, 62]);
        }
    } else if (cellFmt === 'Pouch (Bolsa)') {
        const stacks = 6;
        const pouchH = thickY * 0.70;
        for (let sx = 0; sx < stacks; sx++) {
            const mx = cx + (-0.39 + (0.72 * sx) / (stacks - 1)) * lenX;
            for (const sgn of [-1, 1]) {
                const mz = cz + sgn * widthZ * 0.23;
                this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(mx, cy - 0.01, mz, 0, 0, 0, (lenX * 0.62) / stacks, pouchH, widthZ * 0.38), [0.76, 0.79, 0.84, 1.0], [0.80, 62]);
                this.addPart(this.staticOpaque, 'box', this.matTRS(mx, cy + pouchH * 0.52, mz, 0, 0, 0, (lenX * 0.48) / stacks, 0.020, widthZ * 0.14), C_COPPER, [0.84, 66]);
            }
        }
    } else {
        const rowsX = chem === 'LFP (LiFePO4)' ? 7 : 5;
        const colsZ = chem === 'LFP (LiFePO4)' ? 1 : 2;
        for (let rx = 0; rx < rowsX; rx++) {
            const mx = cx + (-0.39 + (0.72 * rx) / Math.max(1, rowsX - 1)) * lenX;
            for (let czIdx = 0; czIdx < colsZ; czIdx++) {
                const mz = colsZ === 1 ? cz : cz + (czIdx === 0 ? -0.23 : 0.23) * widthZ;
                const mwX = (lenX * 0.66) / rowsX;
                const mwZ = (widthZ * 0.80) / colsZ;
                const mhY = thickY * 0.68;
                this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(mx, cy - 0.01, mz, 0, 0, 0, mwX, mhY, mwZ), cellCol, cellSpec);
                this.addPart(this.staticOpaque, 'box', this.matTRS(mx, cy + mhY * 0.52, mz, 0, 0, 0, mwX * 0.84, 0.014, mwZ * 0.28), C_COPPER, [0.80, 62]);
            }
        }
    }

    if (isTPack) {
        const spineH = thickY * 0.74;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx - lenX * 0.04, cy + thickY * 0.78, cz, 0, 0, 0, lenX * 0.56, spineH, widthZ * 0.26), cellCol, cellSpec);
        this.addPart(this.staticTrans, 'bevelBox', this.matTRS(cx - lenX * 0.04, cy + thickY * 0.80, cz, 0, 0, 0, lenX * 0.60, spineH * 1.15, widthZ * 0.30), C_TRAY, [0.56, 44]);
        this.addPart(this.staticOpaque, 'box', this.matTRS(cx - lenX * 0.04, cy + thickY * 1.16, cz, 0, 0, 0, lenX * 0.50, 0.022, 0.056), C_HV_ORANGE, [0.58, 42]);
    }

    if (chem === 'Supercondensador') {
        for (let sc = 0; sc < 5; sc++) {
            const scz = cz + (-0.30 + (0.60 * sc) / 4) * widthZ;
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx - lenX * 0.32, cy + thickY * 0.32, scz, 0, 0, Math.PI * 0.5, 0.040, 0.20, 0.040), [0.18, 0.80, 0.74, 1.0], [0.82, 66]);
        }
    }

    const xBdu = cx + lenX * 0.40;
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xBdu, cy + thickY * 0.42, cz, 0, 0, 0, 0.24, 0.13, 0.32), [0.14, 0.16, 0.22, 1.0], [0.46, 36]);
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(xBdu, cy + thickY * 0.52, cz, 0, 0, 0, 0.16, 0.04, 0.20), C_HV_ORANGE, [0.58, 42]);
    this.addPart(this.staticOpaque, 'box', this.matTRS(cx, cy + thickY * 0.36, cz, 0, 0, 0, lenX * 0.74, 0.018, 0.042), C_HV_ORANGE, [0.56, 40]);
    this.setInspectMeta(null);

    return {
        frontHv: [cx - lenX * 0.48, cy + thickY * 0.22, cz],
        rearHv: [cx + lenX * 0.48, cy + thickY * 0.22, cz]
    };
}

routeHvConduit(pA: Vec3, pB: Vec3, r = 0.025) {
    const C_HV_ORANGE = [0.96, 0.42, 0.08, 1.0];
    const mx = (pA[0] + pB[0]) * 0.5;
    const my = Math.max(pA[1], pB[1]) + 0.08;
    const mz = (pA[2] + pB[2]) * 0.5;
    const pts = [pA, [mx, my, mz], pB];
    this.addPipe(this.staticOpaque, pts, r, C_HV_ORANGE, [0.58, 42], [], true);
    this.hvPaths.push({ pts, r: r * 1.45, phaseOff: 0.15, kind: 'hv' });
}

buildStandaloneElectricScene() {
    const hyb = this.config.hybridType || 'PHEV P2+P4';
    const arch = this.config.emotorArch || 'PMSM Radial';
    const hvNodes = [];
    const yMotor = 0.42;

    if (arch === 'In-Wheel Hub') {
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(0.18, yMotor, 0, Math.PI * 0.5, 0, 0, 0.045, 1.48, 0.045), [0.34, 0.38, 0.44, 1.0], [0.68, 52]);
        const uL = this.addEvMguUnit({ x: 0.18, y: yMotor, z: -0.74, scale: 0.86, flipDir: 1, includeInverter: true, rotorIdx: 0 });
        const uR = this.addEvMguUnit({ x: 0.18, y: yMotor, z: 0.74, scale: 0.86, flipDir: 1, includeInverter: true, rotorIdx: 1 });
        if (uL.hvPorts) hvNodes.push(uL.hvPorts.hvInputPos);
        if (uR.hvPorts) hvNodes.push(uR.hvPorts.hvInputPos);
    } else if (hyb === 'Hypercar MGU-K+H') {
        const mguK = this.addEvMguUnit({ x: -0.14, y: yMotor, z: 0, scale: 0.94, flipDir: 1, includeInverter: true, rotorIdx: 0 });
        const mguH = this.addEvMguUnit({ x: 0.78, y: yMotor + 0.14, z: 0.54, scale: 0.54, flipDir: -1, includeInverter: false, rotorIdx: 1, archOverride: 'PMSM Radial' });
        if (mguK.hvPorts) hvNodes.push(mguK.hvPorts.hvInputPos);
        hvNodes.push([mguH.x, mguH.y + mguH.rStat * 1.08, mguH.z]);
    } else if (hyb === 'HEV Power-Split') {
        const mg1 = this.addEvMguUnit({ x: -0.34, y: yMotor, z: 0, scale: 0.80, flipDir: -1, includeInverter: false, rotorIdx: 0, isCompactPancake: true });
        const mg2 = this.addEvMguUnit({ x: 0.44, y: yMotor, z: 0, scale: 0.92, flipDir: 1, includeInverter: true, rotorIdx: 1 });
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(0.05, yMotor, 0, 0, 0, Math.PI * 0.5, 0.11, 0.40, 0.11), [0.76, 0.80, 0.86, 1.0], [0.78, 62]);
        hvNodes.push([mg1.x, mg1.y + mg1.rStat * 1.08, mg1.z]);
        if (mg2.hvPorts) hvNodes.push(mg2.hvPorts.hvInputPos);
    } else if (hyb === 'EREV Série') {
        const gen = this.addEvMguUnit({ x: -0.52, y: yMotor, z: 0, scale: 0.72, flipDir: -1, includeInverter: false, rotorIdx: 0, isCompactPancake: true });
        const trac = this.addEvMguUnit({ x: 0.42, y: yMotor, z: 0, scale: 0.96, flipDir: 1, includeInverter: true, rotorIdx: 1, includeDiffAxle: true });
        hvNodes.push([gen.x, gen.y + gen.rStat * 1.08, gen.z]);
        if (trac.hvPorts) hvNodes.push(trac.hvPorts.hvInputPos);
    } else {
        const mgu = this.addEvMguUnit({ x: 0.14, y: yMotor, z: 0, scale: 0.98, flipDir: 1, includeInverter: true, rotorIdx: 0, includeDiffAxle: hyb === 'PHEV P2+P4' });
        if (mgu.hvPorts) hvNodes.push(mgu.hvPorts.hvInputPos);
    }

    const pack = this.addHvBatteryPack(-0.08, -0.78, 0, hyb === 'MHEV 48V' ? 1.25 : 2.05, hyb === 'MHEV 48V' ? 0.96 : 1.28);
    for (let hi = 0; hi < hvNodes.length; hi++) {
        const srcHv = (hi % 2 === 0) ? pack.frontHv : pack.rearHv;
        this.routeHvConduit(srcHv, hvNodes[hi], 0.024);
    }
    this.sceneCenterX = 0;
    this.baseDist = 4.6;
}

buildStandaloneEmotorScene() {
    const hyb = this.config.hybridType || 'PHEV P2+P4';
    const arch = this.config.emotorArch || 'PMSM Radial';
    if (arch === 'In-Wheel Hub') {
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, 0, 0, Math.PI * 0.5, 0, 0, 0.045, 1.48, 0.045), [0.34, 0.38, 0.44, 1.0], [0.68, 52]);
        const uL = this.addEvMguUnit({ x: 0, y: 0, z: -0.74, scale: 0.92, flipDir: 1, includeInverter: true, rotorIdx: 0 });
        const uR = this.addEvMguUnit({ x: 0, y: 0, z: 0.74, scale: 0.92, flipDir: 1, includeInverter: true, rotorIdx: 1 });
        if (uL.hvPorts) this.routeHvConduit([0, 0.12, 0], uL.hvPorts.hvInputPos, 0.022);
        if (uR.hvPorts) this.routeHvConduit([0, 0.12, 0], uR.hvPorts.hvInputPos, 0.022);
        this.baseDist = 3.8;
    } else if (hyb === 'Hypercar MGU-K+H') {
        const mguK = this.addEvMguUnit({ x: -0.22, y: 0, z: 0, scale: 1.05, flipDir: 1, includeInverter: true, rotorIdx: 0 });
        const mguH = this.addEvMguUnit({ x: 0.82, y: 0.18, z: 0.62, scale: 0.62, flipDir: -1, includeInverter: false, rotorIdx: 1, archOverride: 'PMSM Radial' });
        if (mguK.hvPorts) this.routeHvConduit(mguK.hvPorts.hvInputPos, [mguH.x, mguH.y + mguH.rStat * 1.08, mguH.z], 0.024);
        this.baseDist = 4.1;
    } else if (hyb === 'HEV Power-Split') {
        const mg1 = this.addEvMguUnit({ x: -0.46, y: 0, z: 0, scale: 0.88, flipDir: -1, includeInverter: false, rotorIdx: 0, isCompactPancake: true });
        const mg2 = this.addEvMguUnit({ x: 0.42, y: 0, z: 0, scale: 1.02, flipDir: 1, includeInverter: true, rotorIdx: 1 });
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(-0.02, 0, 0, 0, 0, Math.PI * 0.5, 0.12, 0.42, 0.12), [0.76, 0.80, 0.86, 1.0], [0.78, 62]);
        if (mg2.hvPorts) this.routeHvConduit([mg1.x, mg1.y + mg1.rStat * 1.08, mg1.z], mg2.hvPorts.hvInputPos, 0.024);
        this.baseDist = 3.9;
    } else {
        this.addEvMguUnit({ x: 0, y: 0, z: 0, scale: 1.15, flipDir: 1, includeInverter: true, rotorIdx: 0, includeDiffAxle: hyb === 'PHEV P2+P4' || hyb === 'EREV Série' });
        this.baseDist = 3.5;
    }
    this.sceneCenterX = 0;
}

buildStandaloneBatteryScene() {
    this.addHvBatteryPack(0, 0, 0, 2.25, 1.40);
    this.sceneCenterX = 0;
    this.baseDist = 3.8;
}

addCarburetorUnit(x: number, y: number, z: number, scale = 1.0, rotX = 0) {
    const s = Math.max(0.55, Math.min(1.45, scale));
    const C_ZINC  = [0.64, 0.66, 0.69, 1.0];
    const C_BOWL  = [0.76, 0.72, 0.56, 1.0];
    const C_BRASS = [0.84, 0.65, 0.24, 1.0];
    const C_DARK  = [0.16, 0.18, 0.22, 1.0];
    // Venturi throat barrel + flange
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y, z, rotX, 0, 0, 0.068 * s, 0.16 * s, 0.068 * s), C_ZINC, [0.58, 44]);
    this.addPart(this.staticOpaque, 'box', this.matTRS(x, y - 0.05 * s, z, rotX, 0, 0, 0.16 * s, 0.036 * s, 0.16 * s), C_ZINC, [0.52, 36]);
    // Float bowl chamber (cuba) + brass sight plug
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y - 0.01 * s, z + 0.088 * s, rotX, 0, 0, 0.13 * s, 0.12 * s, 0.095 * s), C_BOWL, [0.62, 46]);
    this.addPart(this.staticOpaque, 'hex', this.matTRS(x, y - 0.02 * s, z + 0.142 * s, rotX + Math.PI * 0.5, 0, 0, 0.022 * s, 0.022 * s, 0.022 * s), C_BRASS, [0.80, 62]);
    // Air horn / choke collar on top + brass throttle linkage lever
    this.addPart(this.staticOpaque, 'torus', this.matTRS(x, y + 0.085 * s, z, rotX + Math.PI * 0.5, 0, 0, 0.062 * s, 0.062 * s, 0.062 * s), C_ZINC, [0.78, 60]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(x + 0.078 * s, y - 0.02 * s, z, rotX, 0, Math.PI * 0.5, 0.016 * s, 0.06 * s, 0.016 * s), C_BRASS, [0.78, 60]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y + 0.02 * s, z, rotX, 0, 0, 0.054 * s, 0.02 * s, 0.054 * s), C_DARK, [0.22, 16]);
}

addTwinchargeChargePiping(opts: {
    icOut: Vec3;
    scY: number;
    scZ: number;
    scFeedX: number;
    plenumEntry: Vec3;
    halfLenX: number;
    routeZ: number;
    turboCfg: string;
    C_PIPE: Color4;
}) {
    const { scY, scZ, scFeedX, halfLenX, routeZ, turboCfg, C_PIPE } = opts;
    const icOut = this.coolerPoint(opts.icOut);
    const rearElbowX = halfLenX + 0.30;
    // With the intercooler behind, the plenum is fed from that end too
    const behind = Boolean(this.config.mount?.coolerBehind);
    const d = behind ? -1 : 1;
    const plenumEntry: Vec3 = [opts.plenumEntry[0] * d, opts.plenumEntry[1], opts.plenumEntry[2]];

    if (turboCfg === 'Compound') {
        // Série Compound: Turbo -> Intercooler -> Entrada traseira do Supercompressor -> Ponte para o Coletor
        this.addPipe(
            this.staticOpaque,
            [
                icOut,
                ...(behind ? [] : [
                    [icOut[0] + 0.24, icOut[1] + 0.08, routeZ],
                    [-halfLenX * 0.42, scY - 0.04, routeZ],
                    [rearElbowX - 0.04, scY, routeZ]
                ] as Vec3[]),
                [rearElbowX, scY, scZ],
                [scFeedX, scY, scZ]
            ],
            0.076,
            C_PIPE,
            [0.62, 52],
            behind ? [0, 1] : [0, 2, 4]
        );
        this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(scFeedX + 0.03, scY, scZ, 0, 0, Math.PI * 0.5, 0.105, 0.09, 0.105),
            [0.80, 0.42, 0.20, 1.0],
            [0.72, 56]
        );
        return;
    }

    if (turboCfg === 'Sequencial') {
        // Sequencial: Válvula desviadora montada à entrada do coletor (bypass dourado direto + linha prata ao SC)
        const divPos: Vec3 = [
            plenumEntry[0] - 0.28 * d,
            plenumEntry[1] + 0.08,
            Math.max(plenumEntry[2] + 0.04, icOut[2])
        ];
        this.addPipe(
            this.staticOpaque,
            [icOut, [icOut[0] + 0.22 * d, icOut[1] + 0.05, divPos[2]], divPos],
            0.076,
            C_PIPE,
            [0.62, 52],
            [0, 1]
        );
        // Corpo da válvula desviadora + atuador superior dourado
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(divPos[0], divPos[1], divPos[2], 0, 0, 0, 0.19, 0.18, 0.19), [0.22, 0.25, 0.30, 1.0], [0.55, 40]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(divPos[0], divPos[1] + 0.12, divPos[2], 0, 0, 0, 0.092, 0.13, 0.092), [0.80, 0.62, 0.24, 1.0], [0.74, 58]);
        // Bypass direto para a entrada do coletor
        this.addPipe(
            this.staticOpaque,
            [divPos, [plenumEntry[0] - 0.10 * d, plenumEntry[1] + 0.02, plenumEntry[2]], plenumEntry],
            0.068,
            [0.76, 0.54, 0.22, 1.0],
            [0.64, 50],
            [1]
        );
        // Linha secundária que contorna o exterior (routeZ) até à traseira do supercompressor
        this.addPipe(
            this.staticOpaque,
            [
                divPos,
                ...(behind ? [] : [
                    [divPos[0] + 0.26, scY + 0.02, routeZ],
                    [rearElbowX - 0.04, scY + 0.02, routeZ]
                ] as Vec3[]),
                [rearElbowX, scY, scZ],
                [scFeedX, scY, scZ]
            ],
            0.064,
            C_PIPE,
            [0.62, 52],
            behind ? [1] : [1, 3]
        );
        this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(scFeedX + 0.03, scY, scZ, 0, 0, Math.PI * 0.5, 0.096, 0.08, 0.096),
            [0.74, 0.78, 0.84, 1.0],
            [0.70, 56]
        );
        return;
    }

    // Paralelo: Turbo -> Intercooler -> Entrada do Coletor + Supercompressor com filtro traseiro próprio
    this.addPipe(
        this.staticOpaque,
        [
            icOut,
            [icOut[0] + 0.24 * d, icOut[1] + 0.04, plenumEntry[2]],
            [plenumEntry[0] - 0.22 * d, plenumEntry[1], plenumEntry[2]],
            plenumEntry
        ],
        0.074,
        C_PIPE,
        [0.62, 52],
        [0, 2]
    );
    this.addPipe(
        this.staticOpaque,
        [[scFeedX, scY, scZ], [halfLenX + 0.26, scY, scZ]],
        0.094,
        C_PIPE,
        [0.62, 52],
        [0]
    );
    this.addConeFilter(halfLenX + 0.46, scY, scZ, 1);
}

addSideSuperchargerPlenum(opts: {
    halfLenX: number;
    py: number;
    pz: number;
    scY: number;
    scZ: number;
    plenumW: number;
    runnersX: number[];
    intType: string;
    app: any;
    boreScale: number;
    C_PIPE: Color4;
    capFront: boolean;
}) {
    const { halfLenX, py, pz, scY, scZ, plenumW, runnersX, intType, app, boreScale, C_PIPE, capFront } = opts;
    this.addSideIntakeAssembly({ halfLenX, py, pz, plenumW, runnersX, feedDirX: -1, isBoosted: true, intType, app, boreScale });
    if (capFront) {
        this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(-halfLenX * 0.96, py, pz, 0, 0, Math.PI * 0.5, 0.135, 0.08, 0.135),
            app.accent,
            app.spec
        );
    }
    // Duas pontes curvas de descarga do Supercompressor para o plenum lateral (acima da rampa/carburadores)
    for (const bx of [-halfLenX * 0.34, halfLenX * 0.34]) {
        this.addPipe(
            this.staticOpaque,
            [
                [bx, scY - 0.10, scZ + 0.20],
                [bx, scY - 0.06, pz * 0.72],
                [bx, py + 0.14, pz]
            ],
            0.068,
            C_PIPE,
            [0.62, 52],
            [0, 1]
        );
        this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(bx, py + 0.11, pz, 0, 0, 0, 0.092, 0.06, 0.092),
            app.accent,
            app.rSpec
        );
    }
}

addValleySuperchargerCollector(halfLenX: number, baseTopY: number, app: any, includePort = true): Vec3 {
    const colW = Math.max(halfLenX * 1.62, 1.25);
    this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(0, baseTopY, 0, 0, 0, 0, colW, 0.16, 0.56),
        app.col,
        app.spec
    );
    const portPos: Vec3 = [-halfLenX * 0.56, baseTopY, 0.38];
    if (includePort) {
        this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(portPos[0], portPos[1], portPos[2] - 0.06, Math.PI * 0.5, 0, 0, 0.115, 0.18, 0.115),
            app.accent,
            app.spec
        );
    }
    return portPos;
}

addSequentialCrossover(pA: Vec3, pB: Vec3, dropY = -0.14, rad = 0.052) {
    const mx = (pA[0] + pB[0]) * 0.5;
    const my = (pA[1] + pB[1]) * 0.5 + dropY;
    const mz = (pA[2] + pB[2]) * 0.5;
    this.addPipe(this.staticOpaque, [pA, [mx, my, mz], pB], rad, [0.76, 0.54, 0.22, 1.0], [0.62, 48]);
    // Válvula de derivação sequencial (flapper + atuador)
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(mx, my + 0.08, mz, 0, 0, 0, rad * 1.65, 0.14, rad * 1.65), [0.80, 0.62, 0.24, 1.0], [0.74, 58]);
    this.addPart(this.staticOpaque, 'box', this.matTRS(mx, my, mz, 0, 0, 0, rad * 2.2, rad * 2.2, rad * 2.2), [0.22, 0.25, 0.30, 1.0], [0.55, 40]);
}

getIntakeAppearance(matName: string) {
    const map: Record<string, { col: Color4; runner: Color4; spec: [number, number]; rSpec: [number, number]; accent: Color4; isCarbon: boolean; isTitanium: boolean }> = {
        'Alumínio Fundido': { col: [0.54, 0.58, 0.64, 1.0], runner: [0.60, 0.64, 0.70, 1.0], spec: [0.46, 34], rSpec: [0.50, 38], accent: [0.70, 0.74, 0.80, 1.0], isCarbon: false, isTitanium: false },
        'Plástico ABS':     { col: [0.16, 0.18, 0.22, 1.0], runner: [0.22, 0.24, 0.29, 1.0], spec: [0.22, 16], rSpec: [0.24, 18], accent: [0.44, 0.48, 0.54, 1.0], isCarbon: false, isTitanium: false },
        'Alumínio Billet':  { col: [0.78, 0.83, 0.90, 1.0], runner: [0.70, 0.75, 0.82, 1.0], spec: [0.85, 72], rSpec: [0.78, 64], accent: [0.92, 0.95, 0.99, 1.0], isCarbon: false, isTitanium: false },
        'Fibra de Carbono': { col: [0.13, 0.15, 0.19, 1.0], runner: [0.19, 0.21, 0.26, 1.0], spec: [0.68, 58], rSpec: [0.58, 46], accent: [0.78, 0.62, 0.22, 1.0], isCarbon: true,  isTitanium: false },
        'Magnésio':         { col: [0.62, 0.54, 0.43, 1.0], runner: [0.56, 0.49, 0.40, 1.0], spec: [0.50, 38], rSpec: [0.50, 38], accent: [0.78, 0.68, 0.54, 1.0], isCarbon: false, isTitanium: false },
        'Titânio':          { col: [0.64, 0.61, 0.56, 1.0], runner: [0.60, 0.58, 0.66, 1.0], spec: [0.76, 62], rSpec: [0.74, 58], accent: [0.38, 0.48, 0.78, 1.0], isCarbon: false, isTitanium: true }
    };
    return map[matName] || map['Plástico ABS'];
}

addPlenumRibsAndFinish(x: number, y: number, z: number, plenumW: number, radY: number, radZ: number, isCyl: boolean, app: any) {
    const ribCol = (app.isCarbon || app.isTitanium) ? app.accent : app.runner;
    const ribSpec = app.isTitanium ? [0.82, 68] : app.rSpec;
    for (let r = -2; r <= 2; r++) {
        const rx = x + r * (plenumW * 0.18);
        if (isCyl) {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(rx, y, z, 0, 0, Math.PI * 0.5, radY * 1.07, 0.032, radZ * 1.07), ribCol, ribSpec);
        } else {
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(rx, y, z, 0, 0, 0, 0.036, radY * 1.07, radZ * 1.05), ribCol, ribSpec);
        }
    }
    if (app.isCarbon && !isCyl) {
        this.addPart(this.staticOpaque, 'box', this.matTRS(x, y - radY * 0.48, z, 0, 0, 0, plenumW * 0.96, 0.022, radZ * 0.92), [0.82, 0.64, 0.22, 1.0], [0.78, 62]);
    }
}

addVelocityTrumpet(tx: number, ty: number, tz: number, tiltX: number, tiltZ: number, radScale: number, app: any, tall = false) {
    const bodyR = 0.078 * radScale;
    const bodyH = (tall ? 0.16 : 0.12) * radScale;
    const bellH = (tall ? 0.15 : 0.11) * radScale;
    const bellR = (tall ? 0.135 : 0.115) * radScale;
    const ux = -Math.sin(tiltZ);
    const uy = Math.cos(tiltX) * Math.cos(tiltZ);
    const uz = Math.sin(tiltX) * Math.cos(tiltZ);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(tx, ty, tz, tiltX, 0, tiltZ, bodyR, bodyH, bodyR), app.col, app.spec);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(tx + ux * bodyH * 0.38, ty + uy * bodyH * 0.38, tz + uz * bodyH * 0.38, tiltX, 0, tiltZ, bodyR * 1.20, 0.026, bodyR * 1.20), [0.76, 0.62, 0.26, 1.0], [0.76, 60]);
    const bellDist = bodyH * 0.5 + bellH * 0.48;
    const bx = tx + ux * bellDist, by = ty + uy * bellDist, bz = tz + uz * bellDist;
    this.addPart(this.staticOpaque, 'cone', this.matTRS(bx, by, bz, tiltX + Math.PI, 0, -tiltZ, bellR, bellH, bellR), app.runner, app.rSpec);
    const rimDist = bodyH * 0.5 + bellH * 0.96;
    const mx = tx + ux * rimDist, my = ty + uy * rimDist, mz = tz + uz * rimDist;
    this.addPart(this.staticOpaque, 'torus', this.matTRS(mx, my, mz, tiltX + Math.PI * 0.5, 0, tiltZ, bellR * 0.78, bellR * 0.78, bellR * 0.78), app.accent, [0.84, 68]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(mx, my, mz, tiltX, 0, tiltZ, bellR * 0.76, 0.012, bellR * 0.76), [0.16, 0.18, 0.22, 1.0], [0.22, 16]);
}

addIntakeFeedEnd(x: number, y: number, z: number, dirX: number, isBoosted: boolean, isCAI: boolean, app: any) {
    if (isBoosted) {
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y, z, 0, 0, Math.PI * 0.5, 0.125, 0.14, 0.125), app.accent, app.spec);
        return;
    }
    this.addThrottleBody(x + dirX * 0.04, y, z);
    if (isCAI) {
        const boxX = x + dirX * 0.62;
        this.addPipe(this.staticOpaque, [[x + dirX * 0.02, y, z], [x + dirX * 0.26, y + 0.05, z + 0.08], [boxX - dirX * 0.12, y + 0.02, z + 0.10]], 0.124, app.runner, app.rSpec, [0]);
        this.addPart(this.staticTrans, 'bevelBox', this.matTRS(boxX + dirX * 0.08, y + 0.02, z + 0.10, 0, 0, 0, 0.56, 0.56, 0.56), app.col, app.spec);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(boxX + dirX * 0.08, y - 0.24, z + 0.10, 0, 0, 0, 0.58, 0.06, 0.58), app.accent, app.rSpec);
        this.addConeFilter(boxX + dirX * 0.08, y + 0.02, z + 0.10, dirX);
    } else {
        this.addPipe(this.staticOpaque, [[x, y, z], [x + dirX * 0.42, y, z]], 0.11, app.runner, app.rSpec, [0]);
        this.addConeFilter(x + dirX * 0.62, y, z, dirX);
    }
}

addSideIntakeAssembly({ halfLenX, py, pz, plenumW, runnersX, feedDirX, isBoosted, intType, app, boreScale }: any) {
    const feedX = feedDirX < 0 ? -halfLenX * 0.94 : halfLenX * 0.94;
    if (intType === 'ITBs' || intType === 'Velocity Stacks') {
        const isStacks = intType === 'Velocity Stacks';
        for (const rx of runnersX) {
            if (isStacks) {
                this.addVelocityTrumpet(rx, py + 0.10, pz + 0.04, 0.24, 0, boreScale * 1.05, app, true);
            } else {
                this.addVelocityTrumpet(rx, py + 0.05, pz + 0.02, 0.42, 0, boreScale * 0.95, app, false);
            }
        }
        if (!isStacks) {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, py + 0.06, pz + 0.06, 0, 0, Math.PI * 0.5, 0.020, plenumW * 0.94, 0.020), [0.84, 0.88, 0.92, 1.0], [0.82, 66]);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(feedDirX * plenumW * 0.48, py + 0.06, pz + 0.06, 0, 0, Math.PI * 0.5, 0.048, 0.024, 0.048), [0.76, 0.58, 0.22, 1.0], [0.74, 58]);
        }
        if (isBoosted) {
            this.addPart(this.staticTrans, 'bevelBox', this.matTRS(0, py + 0.10, pz + 0.06, 0, 0, 0, plenumW * 1.04, 0.34, 0.42), app.col, app.spec);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(feedX, py, pz, 0, 0, Math.PI * 0.5, 0.125, 0.14, 0.125), app.accent, app.spec);
        }
        return;
    }
    if (intType === 'Dual-Plenum') {
        const zA = pz - 0.04, zB = pz + 0.22;
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, py, zA, 0, 0, Math.PI * 0.5, 0.14, plenumW, 0.14), app.col, app.spec);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, py + 0.06, zB, 0, 0, Math.PI * 0.5, 0.13, plenumW * 0.92, 0.13), app.col, app.spec);
        for (const bx of [-plenumW * 0.30, 0, plenumW * 0.30]) {
            this.addPipe(this.staticOpaque, [[bx, py, zA], [bx, py + 0.06, zB]], 0.056, app.runner, app.rSpec);
        }
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(feedDirX * plenumW * 0.44, py + 0.20, zB, 0, 0, 0, 0.062, 0.09, 0.062), app.accent, app.rSpec);
        this.addPipe(this.staticOpaque, [[feedX, py, zA], [feedX, py + 0.06, zB]], 0.095, app.runner, app.rSpec);
        this.addIntakeFeedEnd(feedX, py, pz, feedDirX, isBoosted, false, app);
        return;
    }
    if (intType === 'Cold Air Intake') {
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, py + 0.02, pz + 0.02, 0, 0, 0, plenumW, 0.30, 0.36), app.col, app.spec);
        this.addPlenumRibsAndFinish(0, py + 0.02, pz + 0.02, plenumW, 0.30, 0.36, false, app);
        this.addIntakeFeedEnd(feedX, py, pz, feedDirX, isBoosted, true, app);
        return;
    }
    // Plenum OEM (default)
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, py, pz, 0, 0, Math.PI * 0.5, 0.19, plenumW, 0.19), app.col, app.spec);
    this.addPlenumRibsAndFinish(0, py, pz, plenumW, 0.19, 0.19, true, app);
    this.addIntakeFeedEnd(feedX, py, pz, feedDirX, isBoosted, false, app);
}

addValleyIntakeAssembly({ halfLenX, topY, plenumW, cylSpecs, isBoosted, intType, app, boreScale }: any) {
    const feedX = isBoosted ? -halfLenX * 0.90 : halfLenX * 0.94;
    const feedDirX = isBoosted ? -1 : 1;
    if (intType === 'ITBs' || intType === 'Velocity Stacks') {
        const isStacks = intType === 'Velocity Stacks';
        for (const c of cylSpecs) {
            const s = c.bank >= 0 ? 1 : -1;
            const zOff = s * 0.16;
            const tilt = s * (isStacks ? 0.16 : 0.24);
            this.addVelocityTrumpet(c.x, topY - 0.04, zOff, tilt, 0, boreScale * (isStacks ? 1.02 : 0.92), app, isStacks);
        }
        if (!isStacks) {
            for (const s of [-1, 1]) {
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, topY + 0.02, s * 0.21, 0, 0, Math.PI * 0.5, 0.018, plenumW * 0.92, 0.018), [0.84, 0.88, 0.92, 1.0], [0.82, 66]);
            }
        }
        if (isBoosted) {
            this.addPart(this.staticTrans, 'bevelBox', this.matTRS(0, topY + 0.06, 0, 0, 0, 0, plenumW * 1.04, 0.30, 0.56), app.col, app.spec);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(feedX, topY, 0, 0, 0, Math.PI * 0.5, 0.125, 0.14, 0.125), app.accent, app.spec);
        }
        return;
    }
    if (intType === 'Dual-Plenum') {
        for (const s of [-1, 1]) {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, topY, s * 0.17, 0, 0, Math.PI * 0.5, 0.145, plenumW, 0.145), app.col, app.spec);
        }
        for (const bx of [-plenumW * 0.34, 0, plenumW * 0.34]) {
            this.addPipe(this.staticOpaque, [[bx, topY, -0.17], [bx, topY + 0.06, 0], [bx, topY, 0.17]], 0.062, app.runner, app.rSpec);
        }
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, topY + 0.14, 0, 0, 0, 0, 0.068, 0.10, 0.068), app.accent, app.rSpec);
        this.addPipe(this.staticOpaque, [[feedX, topY, -0.17], [feedX, topY, 0], [feedX, topY, 0.17]], 0.10, app.runner, app.rSpec);
        this.addIntakeFeedEnd(feedX, topY, 0, feedDirX, isBoosted, false, app);
        return;
    }
    if (intType === 'Cold Air Intake') {
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, topY, 0, 0, 0, 0, plenumW, 0.24, 0.58), app.col, app.spec);
        this.addPlenumRibsAndFinish(0, topY, 0, plenumW, 0.24, 0.58, false, app);
        this.addIntakeFeedEnd(feedX, topY, 0, feedDirX, isBoosted, true, app);
        return;
    }
    // Plenum OEM
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, topY, 0, 0, 0, 0, plenumW, 0.27, 0.52), app.col, app.spec);
    this.addPlenumRibsAndFinish(0, topY, 0, plenumW, 0.27, 0.52, false, app);
    this.addIntakeFeedEnd(feedX, topY, 0, feedDirX, isBoosted, false, app);
}

addSuperchargerUnit(x: number, y: number, z: number, lenX: number, widthZ: number, pulleyX: number, app: any = null, intType = 'Plenum OEM') {
    const C_BODY = app ? app.col : [0.35, 0.40, 0.47, 1.0];
    const C_RIB  = app ? app.accent : [0.60, 0.65, 0.72, 1.0];
    const C_SNOUT = app ? app.runner : [0.68, 0.73, 0.79, 1.0];
    const sp = app ? app.spec : [0.55, 44];
    const C_BELT = [0.15, 0.17, 0.20, 1.0];

    this.setInspectMeta(this.getInspectMetas().supercharger);
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y - 0.18, z, 0, 0, 0, lenX * 1.06, 0.08, widthZ * 1.08), app ? app.runner : C_BODY, sp);
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y, z, 0, 0, 0, lenX, 0.42, widthZ), C_BODY, sp);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y + 0.08, z - widthZ * 0.22, 0, 0, Math.PI * 0.5, 0.18, lenX * 0.98, 0.18), C_RIB, [0.68, 58]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y + 0.08, z + widthZ * 0.22, 0, 0, Math.PI * 0.5, 0.18, lenX * 0.98, 0.18), C_RIB, [0.68, 58]);
    for (let k = -3; k <= 3; k++) {
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x + k * (lenX * 0.13), y + 0.25, z, 0, 0, 0, 0.045, 0.055, widthZ * 0.94), C_RIB, [0.62, 50]);
    }
    if (intType === 'ITBs' || intType === 'Velocity Stacks') {
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x, y + 0.36, z, 0, 0, 0, lenX * 0.58, 0.20, widthZ * 0.72), C_RIB, [0.80, 66]);
        for (const bOff of [-widthZ * 0.18, widthZ * 0.18]) {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(x + lenX * 0.31, y + 0.36, z + bOff, 0, 0, Math.PI * 0.5, 0.095, 0.08, 0.095), [0.76, 0.22, 0.22, 1.0], [0.65, 52]);
        }
    } else if (intType === 'Dual-Plenum') {
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(x, y + 0.30, z + widthZ * 0.34, 0, 0, Math.PI * 0.5, 0.065, lenX * 0.62, 0.065), C_RIB, [0.72, 58]);
    }
    const snoutLen = Math.max(0.25, (x - lenX * 0.5) - pulleyX);
    const snoutCx = pulleyX + snoutLen * 0.5;
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(snoutCx, y, z, 0, 0, Math.PI * 0.5, 0.098, snoutLen + 0.14, 0.098), C_SNOUT, [0.72, 62]);
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(x - lenX * 0.5, y, z, 0, 0, 0, 0.07, 0.30, 0.32), C_RIB, [0.65, 52]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(x + lenX * 0.2, y + 0.10, z + widthZ * 0.55, Math.PI * 0.5, 0, 0, 0.07, 0.16, 0.07), C_SNOUT, [0.6, 48]);
    if (this.config.boostControl === 'bypass_sc') {
        // Supercharger Bypass Valve + brass vacuum diaphragm actuator + curved recirculation pipe back to blower inlet
        const bpX = x + lenX * 0.24;
        const bpY = y - 0.06;
        const bpZ = z + widthZ * 0.62;
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(bpX, bpY, bpZ, 0, 0, 0, 0.075, 0.14, 0.075), [0.84, 0.64, 0.20, 1.0], [0.74, 58]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(bpX + 0.08, bpY + 0.02, bpZ, 0, 0, Math.PI * 0.5, 0.045, 0.12, 0.045), [0.18, 0.20, 0.25, 1.0], [0.6, 46]);
        this.addPipe(this.staticOpaque, [[bpX, bpY + 0.04, bpZ], [x + lenX * 0.44, y + 0.02, bpZ], [x + lenX * 0.54, y + 0.08, z]], 0.038, C_RIB, [0.72, 58]);
    } else if (this.config.boostControl === 'blow_off' || this.config.boostControl === 'diverter') {
        const colBov: Color4 = this.config.boostControl === 'diverter' ? [0.16, 0.72, 0.84, 1.0] : [0.80, 0.18, 0.18, 1.0];
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(x + lenX * 0.24, y + 0.08, z + widthZ * 0.62, 0, 0, 0, 0.068, 0.13, 0.068), colBov, [0.72, 56]);
    }

    this.dynamicRotors.push({
        type: 'pulley',
        cx: pulleyX - 0.04, cy: y, cz: z,
        r: 0.21, thick: 0.095, speedMult: 1.5,
        colorRim: [0.62, 0.44, 0.20, 1.0],
        colorHub: [0.80, 0.84, 0.88, 1.0]
    });
    const px = pulleyX - 0.04;
    const addDrive = this.config.formato === 'WANKEL' ? this.addAccessoryBelt.bind(this) : this.addTimingDrive.bind(this);
    addDrive([
        [px, y, z - 0.18],
        [px, 0, -0.25],
        [px, -0.25, 0],
        [px, 0, 0.25],
        [px, y, z + 0.18],
        [px, y + 0.19, z],
        [px, y, z - 0.18]
    ], 0.030, C_BELT, [0.15, 10]);
}

/** Draws a smooth rubber accessory V-belt / blower belt without timing-chain links or pins. */
private addAccessoryBelt(pts: Vec3[], radius: number, beltColor: Color4, beltSpec: Spec2): void {
    const first = this.staticOpaque.length;
    this.addPipe(this.staticOpaque, pts, radius, beltColor, beltSpec);
    this.staticOpaque.slice(first).forEach((item) => this.driveParts.add(item));
}

addTimingDrive(pts: Vec3[], radius: number, beltColor: Color4, beltSpec: Spec2) {
    const first = this.staticOpaque.length;
    const cad = appState.isCadRealismEnabled();
    const path = chainPath(appState.isPerfEnabled() ? pts : filletPath(pts));
    const total = path.dist[path.dist.length - 1];
    // An even number of links, so that outer and inner ones alternate all the way round
    const count = 2 * Math.round(total / (2 * (cad ? Math.max(0.046, radius * 1.95) : 0.085)));
    const x = pts[0][0];
    const chain: TimingChain = { path, pitch: total / count, links: [], offset: 0, x, moved: true };
    const add = (type: MeshType, color: Color4, spec: Spec2) => {
        this.addPart(this.staticOpaque, type, new Float32Array(16), color, spec);
        return this.staticOpaque[this.staticOpaque.length - 1];
    };
    if (!cad) this.addPipe(this.staticOpaque, pts, radius, beltColor, beltSpec);
    for (let i = 0; i < count; i++) {
        if (!cad) {
            // Belt teeth, so that its movement can be seen
            const size = [radius * 2.3, radius * 2.3, chain.pitch * 0.34];
            chain.links.push([{ item: add('bevelBox', [0.34, 0.38, 0.44, 1.0], [0.4, 28]), dx: 0, size }]);
            continue;
        }
        // Real articulated metallic roller timing chain for CAD Realism mode
        const outer = i % 2 === 0;
        const color: Color4 = outer ? [0.46, 0.50, 0.56, 1.0] : [0.28, 0.32, 0.38, 1.0];
        const spec: Spec2 = outer ? [0.72, 56] : [0.58, 46];
        const dx = radius * (outer ? 0.85 : 0.50);
        const size = [radius * 0.42, radius * 1.45, chain.pitch * 1.12];
        chain.links.push([
            { item: add('bevelBox', color, spec), dx: -dx, size },
            { item: add('bevelBox', color, spec), dx, size },
            { item: add('cyl', [0.78, 0.82, 0.88, 1.0], [0.84, 68]), dx: 0, pin: [radius * 0.52, radius * 2.35] },
        ]);
    }
    this.placeChain(chain);
    this.timingChains.push(chain);
    this.staticOpaque.slice(first).forEach((item) => this.driveParts.add(item));
}

/** Writes each link's position into its scene part. */
private placeChain(chain: TimingChain): void {
    const pins = chainPins(chain.path, chain.links.length, chain.offset);
    chain.links.forEach((link, i) => {
        const [y0, z0] = pins[i];
        const [y1, z1] = pins[(i + 1) % pins.length];
        const tilt = -Math.atan2(y1 - y0, z1 - z0);
        for (const { item, dx, size, pin } of link) {
            item.model.set(size
                ? this.matTRS(chain.x + dx, (y0 + y1) / 2, (z0 + z1) / 2, tilt, 0, 0, size[0], size[1], size[2])
                : this.matTRS(chain.x, y0, z0, 0, 0, Math.PI * 0.5, pin![0], pin![1], pin![0]));
            if (item.normMat) this.normalMat3(item.model, item.normMat);
        }
    });
    chain.moved = false;
}

addConeFilter(cx: number, cy: number, cz: number, dirX = -1) {
    const rotZ = dirX < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    this.addPart(this.staticOpaque, 'cone', this.matTRS(cx, cy, cz, 0, 0, rotZ, 0.25, 0.40, 0.25), [0.58, 0.22, 0.22, 1.0], [0.22, 14]);
    for (let r = -1; r <= 1; r++) {
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx + r * 0.08, cy, cz, 0, 0, rotZ, 0.215 - r * dirX * 0.025, 0.015, 0.215 - r * dirX * 0.025), [0.35, 0.14, 0.14, 1.0], [0.15, 10]);
    }
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx + dirX * 0.21, cy, cz, 0, 0, rotZ, 0.15, 0.055, 0.15), [0.78, 0.82, 0.87, 1.0], [0.76, 64]);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx - dirX * 0.20, cy, cz, 0, 0, rotZ, 0.255, 0.04, 0.255), [0.72, 0.76, 0.82, 1.0], [0.7, 56]);
}

/** Moves a point of the intercooler or its pipes from ahead of the engine to over the gearbox. */
private coolerPoint([x, y, z]: Vec3): Vec3 {
    if (!this.config.mount?.coolerBehind) return [x, y, z];
    return [-x, y < 0.6 ? y + 1.2 : y, z];
}

/** A pipe that starts or ends at the intercooler. */
private addCoolerPipe(points: Vec3[], r: number, color: Color4, spec: Spec2, couplers: number[]): void {
    const fromCooler = points[0][0] === Math.min(...points.map((p) => p[0]));
    this.addPipe(this.staticOpaque, points.map((p, i) => (i === 0 && !fromCooler ? p : this.coolerPoint(p))), r, color, spec, couplers);
}

addIntercooler(frontX: number, frontY: number, cz: number, wX: number, hY: number, dZ: number) {
    const [cx, cy] = this.coolerPoint([frontX, frontY, cz]);
    const rType = this.config.radiatorType || 'OEM Alumínio';
    const isDual = rType === 'Duplo Núcleo';
    const isRace = rType === 'Triple-Pass Racing';
    const isCopper = rType === 'Cobre / Latão';
    const isWater = rType === 'Água-Ar (Charge Cooler)';

    const coreW = isRace ? wX * 1.56 : (isDual ? wX * 1.42 : (isWater ? wX * 1.18 : wX));
    const coreH = isRace ? hY * 1.12 : (isDual ? hY * 1.08 : (isWater ? hY * 0.90 : hY));
    const coreD = isRace ? dZ * 1.08 : (isWater ? dZ * 0.88 : dZ);

    const C_CORE = isCopper ? [0.72, 0.42, 0.20, 1.0]
                 : (isWater ? [0.18, 0.22, 0.28, 1.0]
                 : (isRace ? [0.80, 0.84, 0.90, 1.0] : [0.74, 0.78, 0.84, 1.0]));
    const C_TANK = isCopper ? [0.78, 0.58, 0.24, 1.0]
                 : (isWater ? [0.24, 0.28, 0.35, 1.0]
                 : (isRace ? [0.68, 0.73, 0.80, 1.0] : [0.42, 0.47, 0.54, 1.0]));
    const C_FIN  = isCopper ? [0.46, 0.26, 0.14, 1.0]
                 : (isWater ? [0.28, 0.34, 0.42, 1.0] : [0.48, 0.52, 0.58, 1.0]);
    const coreSpec = isCopper ? [0.78, 60] : (isRace ? [0.82, 66] : [0.65, 50]);
    const tankSpec = isCopper ? [0.80, 62] : (isRace ? [0.84, 68] : [0.54, 44]);

    // Núcleo e depósitos laterais adaptados ao tipo de radiador
    this.setInspectMeta(this.getInspectMetas().intercooler);
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx, cy, cz, 0, 0, 0, coreW, coreH, coreD * 0.76), C_CORE, coreSpec);
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx, cy, cz - coreD * 0.48, 0, 0, 0, coreW * 1.08, coreH * 1.04, coreD * 0.20), C_TANK, tankSpec);
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx, cy, cz + coreD * 0.48, 0, 0, 0, coreW * 1.08, coreH * 1.04, coreD * 0.20), C_TANK, tankSpec);

    const finSpan = (isDual || isRace) ? 5 : 3;
    const finStep = 1.0 / (finSpan * 2.15);
    for (let k = -finSpan; k <= finSpan; k++) {
        this.addPart(this.staticOpaque, 'box', this.matTRS(cx, cy + k * (coreH * finStep), cz, 0, 0, 0, coreW * 1.05, isDual || isRace ? 0.015 : 0.020, coreD * 0.73), C_FIN, [0.4, 24]);
    }
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx, cy + coreH * 0.54, cz - coreD * 0.3, 0, 0, 0, coreW * 0.62, 0.06, 0.08), C_TANK, [0.5, 36]);
    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx, cy + coreH * 0.54, cz + coreD * 0.3, 0, 0, 0, coreW * 0.62, 0.06, 0.08), C_TANK, [0.5, 36]);

    if (isDual) {
        this.addPart(this.staticOpaque, 'box', this.matTRS(cx, cy + coreH * 0.51, cz, 0, 0, 0, coreW * 0.28, 0.028, coreD * 0.92), [0.76, 0.80, 0.86, 1.0], [0.78, 62]);
    } else if (isRace) {
        // Triple-Pass Racing: deflectores nos tanques, tampões AN e ventoinhas duplas traseiras
        for (const zS of [-1, 1]) {
            const fz = cz + zS * (coreD * 0.22);
            const fx = cx + coreW * 0.54;
            const fR = Math.min(coreH * 0.42, coreD * 0.19);
            this.addPart(this.staticOpaque, 'box', this.matTRS(cx, cy + (zS * coreH * 0.16), cz + zS * coreD * 0.56, 0, 0, 0, coreW * 1.12, 0.025, 0.06), [0.86, 0.26, 0.20, 1.0], [0.76, 60]);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx, cy + coreH * 0.57, cz + zS * coreD * 0.44, 0, 0, 0, 0.045, 0.055, 0.045), zS < 0 ? [0.84, 0.24, 0.22, 1.0] : [0.22, 0.52, 0.88, 1.0], [0.80, 62]);
            this.addPart(this.staticOpaque, 'torus', this.matTRS(fx, cy, fz, 0, Math.PI * 0.5, 0, fR, fR, 0.036), [0.16, 0.19, 0.24, 1.0], [0.42, 28]);
            this.dynamicRotors.push({
                type: 'impeller',
                cx: fx + 0.01,
                cy: cy,
                cz: fz,
                r: fR * 0.92,
                speedMult: zS * 1.35,
                symmetry: 7,
                colorHub: [0.82, 0.26, 0.22, 1.0],
                colorBlade: [0.24, 0.28, 0.34, 1.0]
            });
        }
    } else if (isCopper) {
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx, cy - coreH * 0.48, cz + coreD * 0.46, 0, 0, 0, 0.028, 0.08, 0.028), [0.86, 0.68, 0.26, 1.0], [0.82, 64]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx, cy + coreH * 0.57, cz, 0, 0, 0, 0.055, 0.045, 0.055), [0.84, 0.64, 0.24, 1.0], [0.82, 66]);
    } else if (isWater) {
        // Água-Ar: bomba de água elétrica + vaso expansor + conexões AN azuis
        const C_AN = [0.20, 0.52, 0.88, 1.0];
        const C_FIT = [0.84, 0.64, 0.24, 1.0];
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx, cy + coreH * 0.62, cz - coreD * 0.16, 0, 0, Math.PI * 0.5, 0.068, 0.18, 0.068), [0.22, 0.26, 0.32, 1.0], [0.64, 48]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx, cy + coreH * 0.60, cz + coreD * 0.22, 0, 0, 0, 0.065, 0.12, 0.065), C_AN, [0.76, 60]);
        this.addPipe(this.staticOpaque, [
            [cx, cy + coreH * 0.60, cz - coreD * 0.16],
            [cx + 0.12, cy + coreH * 0.60, cz + coreD * 0.04],
            [cx, cy + coreH * 0.60, cz + coreD * 0.22]
        ], 0.024, C_AN, [0.72, 56], [], true);
        for (const zS of [-1, 1]) {
            this.addPart(this.staticOpaque, 'hex', this.matTRS(cx + coreW * 0.42, cy - coreH * 0.22, cz + zS * coreD * 0.44, 0, 0, Math.PI * 0.5, 0.035, 0.06, 0.035), C_FIT, [0.82, 64]);
        }
    }
}

addFreevalveBank(cylSpecs: any[], xValOffs: number[], deckDist: number, cylR: number, halfLenX: number) {
    const C_ACT  = [0.18, 0.48, 0.78, 1.0];
    const C_SOL  = [0.15, 0.18, 0.24, 1.0];
    const C_FIT  = [0.84, 0.65, 0.25, 1.0];
    const C_RAIL = [0.68, 0.75, 0.84, 1.0];
    const banks = new Map();
    for (const c of cylSpecs) {
        const cosA = Math.cos(c.angle), sinA = Math.sin(c.angle);
        const latY = -sinA, latZ = cosA;
        if (!banks.has(c.bank)) banks.set(c.bank, c.angle);
        for (const xOff of xValOffs) {
            for (const sideSign of [-1, 1]) {
                const latOff = sideSign * (cylR * 0.34);
                const tilt = c.angle + sideSign * 0.08;
                const dBody = deckDist + 0.34;
                const dCap  = deckDist + 0.45;
                const dFit  = deckDist + 0.49;
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(c.x + xOff, dBody * cosA + latOff * latY, c.zOff + dBody * sinA + latOff * latZ, tilt, 0, 0, 0.044, 0.20, 0.044), C_ACT, [0.72, 58]);
                this.addPart(this.staticOpaque, 'box', this.matTRS(c.x + xOff, dCap * cosA + latOff * latY, c.zOff + dCap * sinA + latOff * latZ, tilt, 0, 0, 0.088, 0.048, 0.088), C_SOL, [0.35, 22]);
                this.addPart(this.staticOpaque, 'hex', this.matTRS(c.x + xOff, dFit * cosA + latOff * latY, c.zOff + dFit * sinA + latOff * latZ, tilt, 0, 0, 0.022, 0.028, 0.022), C_FIT, [0.78, 60]);
            }
        }
    }
    for (const [, bAng] of banks.entries()) {
        const bCos = Math.cos(bAng), bSin = Math.sin(bAng);
        const latY = -bSin, latZ = bCos;
        const rDist = deckDist + 0.49;
        for (const sideSign of [-1, 1]) {
            const lOff = sideSign * (cylR * 0.40);
            this.addPart(
                this.staticOpaque,
                'cyl',
                this.matTRS(0, rDist * bCos + lOff * latY, rDist * bSin + lOff * latZ, 0, 0, Math.PI * 0.5, 0.024, halfLenX * 1.92, 0.024),
                C_RAIL,
                [0.78, 62]
            );
        }
    }
}

private getInspectMetas(): Record<string, PartInspectMeta> {
    const n = Math.max(1, Math.min(16, parseInt(String(this.config.cilindros), 10) || 4));
    const fmt = this.config.formato || 'I';
    const bore = Math.round(this.config.bore || 86);
    const stroke = Math.round(this.config.stroke || 86);
    const matOpt = this.config.material || 'Alumínio';
    const pMatOpt = this.config.pistonMaterial || 'Alumínio';
    const intMat = this.config.intakeMaterial || 'Plástico ABS';
    const intType = this.config.intakeType || 'Plenum OEM';
    const camMode = this.config.camshaft || 'DOHC';
    const valvesCount = parseInt(String(this.config.numValvulas), 10) === 2 ? 2 : 4;
    const vType = this.config.valveType || 'Molas';
    const fwType = this.config.flywheel || 'Monomassa Aço';
    const dmpType = this.config.damper || 'Elastómero OEM';
    const exDia = Math.round(this.config.exhaustDiameter || 63);
    const exType = this.config.exhaustType || 'Aço Inox';
    const exMuffler = resolveExhaustMuffler(this.config.exhaustType, this.config.exhaustMuffler);
    const lenMm = Math.round(n * bore * (fmt === 'V' || fmt === 'B' ? 0.65 : 1.15));
    const widMm = Math.round(bore * (fmt === 'B' ? 5.2 : fmt === 'V' || fmt === 'W' ? 3.8 : 2.3));
    return {
        block: {
            id: 'ice-block',
            namePt: fmt === 'WANKEL' ? `Bloco Epitrocoidal Wankel (${n}R)` : `Bloco de Cilindros (${n}×${fmt})`,
            nameEn: fmt === 'WANKEL' ? `Wankel Epitrochoid Housing (${n}R)` : `Cylinder Block (${n}×${fmt})`,
            sizePt: fmt === 'WANKEL' ? `${n}×654 cc · ${lenMm}×${widMm} mm` : `Ø ${bore}×${stroke} mm · ${lenMm}×${widMm} mm`,
            sizeEn: fmt === 'WANKEL' ? `${n}×654 cc · ${lenMm}×${widMm} mm` : `Ø ${bore}×${stroke} mm · ${lenMm}×${widMm} mm`,
            matPt: matOpt,
            matEn: matOpt,
            explode: [0, 0.65, 0],
        },
        sump: {
            id: 'ice-sump',
            namePt: `Cárter & Bomba de Óleo`,
            nameEn: `Oil Sump & Pickup`,
            sizePt: `${lenMm} × ${widMm} × ${Math.round(stroke * 1.4)} mm`,
            sizeEn: `${lenMm} × ${widMm} × ${Math.round(stroke * 1.4)} mm`,
            matPt: `${matOpt} / Alumínio Aletado`,
            matEn: `${matOpt} / Finned Aluminum`,
            explode: [0, -0.45, 0],
        },
        head: {
            id: 'ice-head',
            namePt: `Cabeça & Tampa (${camMode} · ${valvesCount}V)`,
            nameEn: `Cylinder Head & Cover (${camMode} · ${valvesCount}V)`,
            sizePt: `${lenMm} × ${Math.round(bore * 1.9)} × ${Math.round(bore * 1.4)} mm`,
            sizeEn: `${lenMm} × ${Math.round(bore * 1.9)} × ${Math.round(bore * 1.4)} mm`,
            matPt: matOpt,
            matEn: matOpt,
            explode: [0, 2.75, 0],
        },
        timing: {
            id: 'ice-timing',
            namePt: fmt === 'WANKEL' ? `Correia de Acessórios (Alternador / Bomba Água)` : `Distribuição & Acessórios`,
            nameEn: fmt === 'WANKEL' ? `Accessory Belt (Alternator / Water Pump)` : `Timing & Accessory Drive`,
            sizePt: `Polias Ø ~${Math.round(stroke * 1.4)} mm`,
            sizeEn: `Pulleys Ø ~${Math.round(stroke * 1.4)} mm`,
            matPt: fmt === 'WANKEL' ? `Borracha EPDM / Alumínio` : `Aço Temperado / Elastómero`,
            matEn: fmt === 'WANKEL' ? `EPDM Rubber / Aluminum` : `Tempered Steel / Elastomer`,
            explode: [-1.75, 0.65, 0],
        },
        intake: {
            id: 'ice-intake',
            namePt: `Coletor de Admissão (${intType})`,
            nameEn: `Intake Manifold (${intType})`,
            sizePt: `Condutas Ø ~${Math.round(bore * 0.56)} mm`,
            sizeEn: `Runners Ø ~${Math.round(bore * 0.56)} mm`,
            matPt: intMat,
            matEn: intMat,
            explode: [0, 1.50, 1.95],
        },
        exhaust: {
            id: 'ice-exhaust',
            namePt: `Coletor & Sistema de Escape`,
            nameEn: `Exhaust Manifold & System`,
            sizePt: `Linha Ø ${exDia} mm`,
            sizeEn: `Piping Ø ${exDia} mm`,
            matPt: `${exType} · ${exMuffler}`,
            matEn: `${exType} · ${exMuffler}`,
            explode: [0, 0.45, -1.95],
        },
        turbo: {
            id: 'ice-turbo',
            namePt: `Turbocompressor (${({ blow_off: 'BOV', no_bov: 'Surge', e_turbo: 'E-Turbo', bypass_sc: 'Bypass', diverter: 'Diverter', wastegate: 'Wastegate' } as Record<string, string>)[this.config.boostControl || 'blow_off'] || 'BOV'})`,
            nameEn: `Turbocharger (${({ blow_off: 'BOV', no_bov: 'Surge', e_turbo: 'E-Turbo', bypass_sc: 'Bypass', diverter: 'Diverter', wastegate: 'Wastegate' } as Record<string, string>)[this.config.boostControl || 'blow_off'] || 'BOV'})`,
            sizePt: `Comp. Ø ~${Math.round(bore * 0.78)} mm`,
            sizeEn: `Comp. Ø ~${Math.round(bore * 0.78)} mm`,
            matPt: `Inconel (Quente) / Alumínio CNC`,
            matEn: `Inconel (Hot) / CNC Aluminum`,
            explode: [-0.45, 0.85, -2.55],
        },
        supercharger: {
            id: 'ice-supercharger',
            namePt: `Supercompressor${this.config.boostControl === 'bypass_sc' ? ' (Bypass Valve)' : ''}`,
            nameEn: `Supercharger${this.config.boostControl === 'bypass_sc' ? ' (Bypass Valve)' : ''}`,
            sizePt: `${Math.round(lenMm * 0.8)} × ${Math.round(bore * 2.2)} mm`,
            sizeEn: `${Math.round(lenMm * 0.8)} × ${Math.round(bore * 2.2)} mm`,
            matPt: intMat,
            matEn: intMat,
            explode: [0, 3.40, 0.35],
        },
        intercooler: {
            id: 'ice-intercooler',
            namePt: `Intercooler / Radiador`,
            nameEn: `Intercooler / Radiator`,
            sizePt: `${Math.round(bore * 4.5)} × 260 × 85 mm`,
            sizeEn: `${Math.round(bore * 4.5)} × 260 × 85 mm`,
            matPt: this.config.radiatorType || 'Alumínio Bar&Plate',
            matEn: this.config.radiatorType || 'Bar&Plate Aluminum',
            explode: [-3.05, 0.20, 0],
        },
        damper: {
            id: 'ice-damper',
            namePt: `Polia Harmónica Damper`,
            nameEn: `Harmonic Crank Damper`,
            sizePt: `Ø ${Math.round(stroke * 1.6)} mm · ${(Number(this.config.damperWeight) || 3.2).toFixed(1)} kg`,
            sizeEn: `Ø ${Math.round(stroke * 1.6)} mm · ${(Number(this.config.damperWeight) || 3.2).toFixed(1)} kg`,
            matPt: dmpType,
            matEn: dmpType,
            explode: [-2.40, 0.65, 0],
        },
        flywheel: {
            id: 'ice-flywheel',
            namePt: `Volante do Motor`,
            nameEn: `Engine Flywheel`,
            sizePt: `Ø ${Math.round(stroke * 2.35)} mm`,
            sizeEn: `Ø ${Math.round(stroke * 2.35)} mm`,
            matPt: fwType,
            matEn: fwType,
            explode: [1.65, 0.65, 0],
        },
        gearbox: {
            id: 'ice-gearbox',
            namePt: `Caixa & Embraiagem (${this.config.gearboxType || 'Manual'})`,
            nameEn: `Gearbox & Clutch (${this.config.gearboxType || 'Manual'})`,
            sizePt: `${this.config.gearboxSpeeds || 6}V · ${this.config.clutchType || 'Monodisco'}`,
            sizeEn: `${this.config.gearboxSpeeds || 6}S · ${this.config.clutchType || 'Single Disc'}`,
            matPt: `Alumínio / ${this.config.clutchType || 'Aço'}`,
            matEn: `Aluminum / ${this.config.clutchType || 'Steel'}`,
            explode: [2.70, 0.40, 0],
        },
        crank: {
            id: 'ice-crank',
            namePt: `Cambota Forjada`,
            nameEn: `Forged Crankshaft`,
            sizePt: `Curso ${stroke} mm (${n} moentes)`,
            sizeEn: `Stroke ${stroke} mm (${n} throws)`,
            matPt: `Aço Forjado 4340 / Tungsténio`,
            matEn: `4340 Forged Steel / Tungsten`,
            explode: [0, 0.05, 0],
        },
        conrod: {
            id: 'ice-conrod',
            namePt: `Biela Forjada H-Beam`,
            nameEn: `Forged H-Beam Conrod`,
            sizePt: `Comp. ~${Math.round(stroke * 1.72)} mm`,
            sizeEn: `Length ~${Math.round(stroke * 1.72)} mm`,
            matPt: `Aço Forjado / Bronze`,
            matEn: `Forged Steel / Bronze`,
            explode: [0, 1.35, 0],
        },
        piston: {
            id: 'ice-piston',
            namePt: `Pistão & Anéis`,
            nameEn: `Piston & Rings`,
            sizePt: `Ø ${bore} × ${Math.round(bore * 0.56)} mm`,
            sizeEn: `Ø ${bore} × ${Math.round(bore * 0.56)} mm`,
            matPt: pMatOpt,
            matEn: pMatOpt,
            explode: [0, 2.05, 0],
        },
        valvetrain: {
            id: 'ice-valvetrain',
            namePt: `Árvores de Cames & Válvulas`,
            nameEn: `Camshafts & Valvetrain`,
            sizePt: `Lev. ~${Math.round(bore * 0.13)} mm · ${valvesCount}V/cil`,
            sizeEn: `Lift ~${Math.round(bore * 0.13)} mm · ${valvesCount}V/cyl`,
            matPt: `Aço Nitrurado (${vType})`,
            matEn: `Nitrided Steel (${vType})`,
            explode: [0, 3.45, 0],
        },
        wankel: {
            id: 'ice-wankel',
            namePt: `Rotor Triangular Wankel`,
            nameEn: `Wankel Triangular Rotor`,
            sizePt: `${n}×654 cc · Ecc. ${Math.round(stroke * 0.17)} mm`,
            sizeEn: `${n}×654 cc · Ecc. ${Math.round(stroke * 0.17)} mm`,
            matPt: `${pMatOpt} / Selos Cerâmicos`,
            matEn: `${pMatOpt} / Ceramic Apex Seals`,
            explode: [0, 1.65, 0],
        },
        hybrid: {
            id: 'ice-hybrid',
            namePt: `Bateria HV (${this.config.batteryArch || 'Sub-Piso'})`,
            nameEn: `HV Battery Pack (${this.config.batteryArch || 'Floor'})`,
            sizePt: `${this.config.batteryKwh || 14} kWh · ${this.config.batteryChem || 'NMC 811'}`,
            sizeEn: `${this.config.batteryKwh || 14} kWh · ${this.config.batteryChem || 'NMC 811'}`,
            matPt: `${this.config.batteryChem || 'NMC 811'} · Alumínio HV`,
            matEn: `${this.config.batteryChem || 'NMC 811'} · HV Aluminum`,
            explode: (this.config.viewMode === 'electric' || this.config.viewMode === 'battery')
                ? [0, -0.82, 0.20]
                : [0.45, -0.78, 1.95],
        },
        hybridMotor: {
            id: 'ice-hybrid-motor',
            namePt: `Motor Elétrico Híbrido (${this.config.hybridType || 'P2'})`,
            nameEn: `Hybrid Electric Motor (${this.config.hybridType || 'P2'})`,
            sizePt: `${this.config.emotorKw || 120} kW · ${this.config.emotorArch || 'PMSM Radial'}`,
            sizeEn: `${this.config.emotorKw || 120} kW · ${this.config.emotorArch || 'Radial PMSM'}`,
            matPt: `Íman N52 / Cobre Hairpin`,
            matEn: `N52 Magnet / Hairpin Copper`,
            explode: [1.85, 1.10, 1.15],
        },
    };
}

private releaseRotatingAssembly(): void {
    if (!this.rotating) return;
    for (const set of [this.rotating.hi, this.rotating.lo]) {
        for (const group of [set.crank, set.rod, set.piston]) {
            for (const mesh of Object.values(group)) this.releaseMesh(mesh);
        }
    }
    this.rotating = null;
}

/** Gera as malhas da cambota, bielas e pistões; reutiliza as atuais se a geometria não mudou. */
private buildRotatingAssembly(input: CrankLayoutInput, valves: number): void {
    const key = JSON.stringify([input, valves]);
    if (!this.gl || this.rotating?.key === key) return;
    const layout = computeCrankLayout(input);
    this.releaseRotatingAssembly();
    const { cylR, pistonH, rodLen } = input;
    const upload = <K extends string>(group: Record<K, MeshData>) =>
        Object.fromEntries(
            Object.entries<MeshData>(group).map(([name, data]) => [name, this.makeMesh(data)])
        ) as Record<K, MeshBuffer>;
    const build = (detail: MeshDetail) => ({
        crank: upload(buildCrankMeshes(layout, detail)),
        rod: upload(buildRodMeshes({ rodLen, rodW: layout.rodW, cylR }, detail)),
        piston: upload(buildPistonMeshes({ cylR, pistonH, valves }, detail))
    });
    this.rotating = { key, layout, hi: build('hi'), lo: build('lo') };
}

private releaseWankelMeshes(): void {
    if (!this.wankel) return;
    for (const set of [this.wankel.hi, this.wankel.lo]) {
        for (const group of [set.housing, set.iron, set.shaft, set.rotor]) {
            for (const mesh of Object.values(group)) {
                if (mesh) this.releaseMesh(mesh);
            }
        }
    }
    this.wankel = null;
}

/** Gera e coloca em cache as malhas CAD estanque do motor rotativo Wankel. */
private buildWankelMeshes(input: WankelInput): WankelLayout {
    const key = JSON.stringify(input);
    if (this.wankel?.key === key) return this.wankel.layout;
    const layout = computeWankelLayout(input);
    if (!this.gl) return layout;
    this.releaseWankelMeshes();
    const upload = <K extends string>(group: Record<K, MeshData>) =>
        Object.fromEntries(
            Object.entries<MeshData>(group).map(([name, data]) => [name, this.makeMesh(data)])
        ) as Record<K, MeshBuffer>;
    const build = (detail: MeshDetail): WankelMeshes => {
        const ironData = buildWankelIronMeshes(layout, detail);
        return {
            housing: upload(buildWankelHousingMeshes(layout, detail)),
            iron: {
                iron: this.makeMesh(ironData.iron),
                stationaryGear: this.makeMesh(ironData.stationaryGear),
                bolts: this.makeMesh(ironData.bolts),
                sidePorts: ironData.sidePorts ? this.makeMesh(ironData.sidePorts) : null,
                cover: this.makeMesh(ironData.cover),
            },
            shaft: upload(buildWankelShaftMeshes(layout, detail)),
            rotor: upload(buildWankelRotorMeshes(layout, detail)),
        };
    };
    this.wankel = { key, layout, hi: build('hi'), lo: build('lo') };
    return layout;
}

/** Prepara o corte e as medidas do bloco; as peças criadas a seguir podem usar esses planos. */
private planBlock(engine: CrankLayoutInput & { cyls: BlockCylinder[] }, bankAngles: number[], deckDist: number): BlockLayout {
    const { mains } = computeCrankLayout(engine);
    const layout = computeBlockLayout({ ...engine, bankAngles, deckDist, mains });
    const cut = (): SectionCut => ({ planes: [[0, 0, 0, 0], [0, 0, 0, 0]] });
    const main = cut();
    this.cutaway3D = {
        angles: bankAngles,
        rodLen: engine.rodLen,
        main,
        banks: bankAngles.length === 1 ? [main] : bankAngles.map(cut)
    };
    return layout;
}

/** Junta à cena as malhas do bloco; reutiliza as atuais se a geometria não mudou. */
private addBlockParts(layout: BlockLayout, colors: { block: Color4; cap: Color4; bolt: Color4; spec: Spec2 }): void {
    if (!this.gl || !this.cutaway3D) return;
    const detail: MeshDetail = appState.isPerfEnabled() ? 'lo' : 'hi';
    const key = JSON.stringify([layout, detail]);
    if (this.block?.key !== key) {
        this.block?.meshes.forEach((mesh) => this.releaseMesh(mesh));
        const meshes: MeshBuffer[] = [];
        const parts: BlockPart[] = [];
        const add = (kind: BlockPart['kind'], bank: number, data: MeshData | null, hoverBoxes?: Float32Array[]) => {
            if (!data) return;
            const mesh = this.makeMesh(data);
            meshes.push(mesh);
            parts.push({ kind, bank, mesh, hoverBoxes });
        };
        const crankcase = buildCaseMeshes(layout, detail);
        const top = layout.bankBot * Math.cos(layout.banks[layout.banks.length - 1].angle);
        const roof = Math.max(top, 0.1);
        add('block', -1, crankcase.block, [
            this.matTRS(0, (layout.skirtBot + roof) * 0.5, 0, 0, 0, 0, layout.lenX * 2, roof - layout.skirtBot, layout.skirtHalfZ * 2)
        ]);
        add('cap', -1, crankcase.caps);
        add('bolt', -1, crankcase.bolts);
        layout.banks.forEach((bank, i) => {
            const m = buildBankMeshes(layout, bank, detail);
            const mid = (layout.bankBot + layout.deck) * 0.5;
            add('block', i, m.block, [
                this.matTRS(0, mid * Math.cos(bank.angle), mid * Math.sin(bank.angle), bank.angle, 0, 0, layout.lenX * 2, layout.deck - layout.bankBot, layout.halfW * 2)
            ]);
            add('liner', i, m.liners);
            add('water', i, m.water);
            add('gasket', i, m.gasket);
        });
        this.block = { key, meshes, parts };
    }
    const looks: Record<BlockPart['kind'], { color: Color4; spec: Spec2; section?: Color4 }> = {
        block: { color: colors.block, spec: colors.spec },
        cap: { color: colors.cap, spec: [0.48, 34] },
        bolt: { color: colors.bolt, spec: [0.80, 62] },
        liner: { color: [0.62, 0.65, 0.70, 1.0], spec: [0.70, 56], section: [0.26, 0.29, 0.34, 1.0] },
        water: { color: [0.12, 0.42, 0.78, 1.0], spec: [0.40, 30], section: [0.13, 0.42, 0.74, 1.0] },
        gasket: { color: [0.34, 0.36, 0.40, 1.0], spec: [0.50, 34], section: [0.72, 0.46, 0.22, 1.0] }
    };
    for (const { kind, bank, mesh, hoverBoxes } of this.block.parts) {
        if (kind === 'water') continue;
        const isShell = kind === 'block' || kind === 'liner' || kind === 'gasket';
        const target = isShell ? this.staticTrans : this.staticOpaque;
        const cut = isShell ? undefined : (bank < 0 ? this.cutaway3D.main : this.cutaway3D.banks[bank]);
        target.push({
            type: 'bevelBox', model: this.matTRS(0, 0, 0, 0, 0, 0, 1, 1, 1), mesh, hoverBoxes, cut,
            ...looks[kind], meta: this.currentInspectMeta ?? undefined
        });
    }
}

/** Em V e W as duas bancadas sobrepõem-se em baixo; tapa a secção da bancada aberta. */
private capOpenBank(): void {
    const open = this.cutaway3D?.banks.find((bank) => bank.planes[1][2] !== 0);
    if (!open || this.getExplodeScale() > 0.001 || this.assemblyAnimActive) return;
    const z = open.planes[1][3] * this.openSide;
    this.capSection(this.solidParts.filter((item) => item.mesh && item.cut === open), this.openSide, z);
}

/** Orienta o corte para a câmara e separa os acessórios que ficariam à frente dele. */
private updateCutaway(eye: Vec3): number {
    const cut3D = this.cutaway3D;
    if (!cut3D) {
        this.solidParts = this.staticOpaque;
        this.fadedParts = [];
        return 1;
    }
    const open = this.isCutawayRender();
    const boxer = Math.abs(cut3D.angles[0]) > 1.5;
    this.openSide = cutSide(this.openSide, boxer ? eye[1] : eye[2], Math.hypot(eye[1], eye[2]));
    const planes = cutPlanes(cut3D.angles, this.openSide, cut3D.rodLen, false);
    cut3D.main.planes = planes.main;
    cut3D.banks.forEach((bank, i) => (bank.planes = planes.banks[i]));

    const alpha = 0.25 + 0.75 * this.getExplodeScale();
    const fading = open && alpha < 0.99;
    const splitKey = `${this.openSide}|${fading}`;
    if (this.partSplitKey !== splitKey) {
        this.partSplitKey = splitKey;
        const margin = cut3D.angles.length > 1 && !boxer ? 0.1 : 0.3;
        const inFront = (item: ScenePart) => {
            const id = item.meta?.id ?? '';
            // Os veios das cames ficam inteiros, para os ressaltos não parecerem soltos
            const camshaft = id === 'ice-head' && Math.hypot(item.model[4], item.model[5], item.model[6]) > 1.4;
            if (!fading || camshaft || this.driveParts.has(item)) return false;
            if (item.cut && (id === 'ice-block' || id === 'ice-head' || id === 'ice-sump')) return true;
            return FADING_PARTS.has(id) &&
                item.model[boxer ? 13 : 14] * this.openSide > margin;
        };
        this.solidParts = this.staticOpaque.filter((item) => !inFront(item));
        this.fadedParts = this.staticOpaque.filter(inFront);
    }
    return alpha;
}

rebuildScene() {
    this.currentCut = null;
    this.cutaway3D = null;
    this.partSplitKey = '';
    this.staticOpaque = [];
    this.staticTrans = [];
    this.setEnvParts([]);
    this.dynamicCyls = [];
    this._boundMesh = null;
    this._staticSorted = false;
    this._needsRender = true;
    this.dynamicWankel = [];
    this.dynamicRotors = [];
    this.timingChains = [];
    this.driveParts.clear();
    this.dynamicEvRotors = [];
    this.dynamicCams = [];
    this.dynamicValves = [];
    this.exhaustTips = [];
    this.exhaustGasPaths = [];
    this.hvPaths = [];
    this.gearboxShiftMeta = null;
    this.sceneCenterX = 0;
    const inspectMetas = this.getInspectMetas();
    const viewMode = this.config.viewMode || 'engine';
    if (viewMode === 'gearbox') {
        this.buildStandaloneGearboxScene();
        this.ensureSceneEnv();
        return;
    }
    if (viewMode === 'exhaust') {
        this.buildStandaloneExhaustScene();
        this.ensureSceneEnv();
        return;
    }
    if (viewMode === 'electric') {
        this.buildStandaloneElectricScene();
        this.ensureSceneEnv();
        return;
    }
    if (viewMode === 'emotor') {
        this.buildStandaloneEmotorScene();
        this.ensureSceneEnv();
        return;
    }
    if (viewMode === 'battery') {
        this.buildStandaloneBatteryScene();
        this.ensureSceneEnv();
        return;
    }

    const n = Math.max(1, Math.min(16, parseInt(String(this.config.cilindros), 10) || 4));
    const fmt = ['I', 'V', 'VR', 'W', 'B', 'WANKEL'].includes(this.config.formato) ? this.config.formato : 'I';
    const adm = this.config.admissao || 'Atmosférico';
    const intType = this.config.intakeType || 'Plenum OEM';
    const intMat = this.config.intakeMaterial || 'Plástico ABS';
    const intApp = this.getIntakeAppearance(intMat);
    const isDiesel = this.config.combustivel === 'Diesel' || this.config.combustivel === 'Biodiesel';
    const isCarb = !isDiesel && this.config.fuelSystem === 'Carburador';
    const vAngOpt = this.config.vAngle === '90' ? '90' : '60';
    const matOpt = this.config.material || 'Alumínio';
    const pMatOpt = this.config.pistonMaterial || 'Alumínio';
    const camMode = ['DOHC', 'SOHC', 'OHV', 'Freevalve'].includes(this.config.camshaft) ? this.config.camshaft : 'DOHC';
    const vType = this.config.valveType || 'Molas';
    const is2Stroke = fmt !== 'WANKEL' && this.config.ciclo === '2T';
    const isFreevalve = fmt !== 'WANKEL' && !is2Stroke && (camMode === 'Freevalve' || vType === 'Freevalve');
    const valvesCount = parseInt(String(this.config.numValvulas), 10) === 2 ? 2 : 4;
    const hasMultiTurbo = adm === 'Biturbo' || adm === 'Quad Turbo';
    const isTwincharge = adm === 'Twincharge';
    const turboCfg =
        isTwincharge && this.config.turboConfig === 'Compound'
            ? 'Compound'
            : (hasMultiTurbo || isTwincharge) && this.config.turboConfig === 'Sequencial'
              ? 'Sequencial'
              : 'Paralelo';
    const fwType = this.config.flywheel || 'Monomassa Aço';
    const dmpType = this.config.damper || 'Elastómero OEM';
    

    const boreScale = Math.max(0.72, Math.min(1.32, (this.config.bore || 86) / 86.0));
    const strokeScale = Math.max(0.72, Math.min(1.32, (this.config.stroke || 86) / 86.0));

    const cylR = 0.30 * boreScale;
    const crankR = 0.20 * strokeScale;
    const rodLen = 0.66 * strokeScale;
    const pistonH = 0.32 * boreScale;
    const deckDist = rodLen + crankR + pistonH * 0.55 + 0.05;

    const matPalettes: Record<string, any> = {
        'Alumínio':        { blk: [0.60, 0.65, 0.72, 1.0], hd: [0.40, 0.45, 0.52, 1.0], sp: [0.48, 36] },
        'Ferro Fundido':   { blk: [0.28, 0.30, 0.35, 1.0], hd: [0.24, 0.26, 0.31, 1.0], sp: [0.24, 18] },
        'Alumínio Billet': { blk: [0.74, 0.79, 0.86, 1.0], hd: [0.56, 0.62, 0.70, 1.0], sp: [0.78, 64] },
        'Forged':          { blk: [0.46, 0.50, 0.57, 1.0], hd: [0.35, 0.39, 0.46, 1.0], sp: [0.58, 44] },
        'Forged Heavy':    { blk: [0.34, 0.36, 0.40, 1.0], hd: [0.27, 0.29, 0.33, 1.0], sp: [0.46, 32] },
        'Billet':          { blk: [0.80, 0.84, 0.90, 1.0], hd: [0.62, 0.67, 0.74, 1.0], sp: [0.86, 76] },
        'Magnésio':        { blk: [0.50, 0.45, 0.39, 1.0], hd: [0.38, 0.35, 0.31, 1.0], sp: [0.42, 30] },
        'Titanium':        { blk: [0.62, 0.60, 0.58, 1.0], hd: [0.48, 0.47, 0.46, 1.0], sp: [0.70, 56] },
        'Titanium Billet': { blk: [0.70, 0.68, 0.65, 1.0], hd: [0.56, 0.55, 0.53, 1.0], sp: [0.88, 78] },
        'Titanium Forged': { blk: [0.54, 0.51, 0.52, 1.0], hd: [0.42, 0.40, 0.42, 1.0], sp: [0.66, 50] }
    };
    const matP = matPalettes[matOpt] || matPalettes['Alumínio'];
    const C_BLOCK   = matP.blk;
    const C_HEAD    = matP.hd;
    const BLK_SPEC  = matP.sp;
    const pistonPalettes: Record<string, any> = {
        'Alumínio':     { pis: [0.84, 0.87, 0.91, 1.0], rod: [0.46, 0.50, 0.56, 1.0] },
        'Forged':       { pis: [0.76, 0.80, 0.86, 1.0], rod: [0.52, 0.56, 0.62, 1.0] },
        'Forged Heavy': { pis: [0.48, 0.51, 0.56, 1.0], rod: [0.34, 0.37, 0.42, 1.0] },
        'Titânio':      { pis: [0.72, 0.67, 0.60, 1.0], rod: [0.64, 0.59, 0.52, 1.0] }
    };
    const pisP = pistonPalettes[pMatOpt] || pistonPalettes['Alumínio'];
    const C_HOSE    = [0.09, 0.11, 0.15, 1.0];
    const C_BRASS   = [0.82, 0.63, 0.24, 1.0];
    const C_DIP     = [0.92, 0.72, 0.10, 1.0];
    const C_VALVE   = [0.24, 0.30, 0.38, 1.0];
    const C_SUMP    = [0.22, 0.24, 0.29, 1.0];
    
    const C_PISTON  = pisP.pis;
    const C_RING    = [0.20, 0.23, 0.28, 1.0];
    const C_ROD     = pisP.rod;
    const C_CRANK   = [0.34, 0.37, 0.42, 1.0];
    
    const C_RUNNER  = intApp.runner;
    const C_EXHAUST = [0.58, 0.43, 0.32, 1.0];
    const C_PIPE    = [0.70, 0.74, 0.80, 1.0];
    const C_BELT    = [0.16, 0.18, 0.21, 1.0];
    const C_RAIL    = isDiesel ? [0.78, 0.65, 0.30, 1.0] : [0.68, 0.24, 0.24, 1.0];
    const C_ALT     = [0.52, 0.56, 0.62, 1.0];
    const C_FILTER  = [0.22, 0.35, 0.52, 1.0];
    const C_BOLT    = [0.76, 0.80, 0.85, 1.0];

    const fireAngles = computeUnitFireAngles(fmt, n, is2Stroke, this.config.v8Sound);

    const cylSpecs: Array<{ x: number; zOff: number; angle: number; phase: number; fireAt: number; bank: number }> = [];
    let halfLenX = 1.2;
    let maxSpanZ = 1.0;
    let exhaustAnchors = [];
    this.sumpY = -0.76;

    if (fmt === 'I' || fmt === 'VR') {
        const isVR = fmt === 'VR';
        const stepX = isVR ? cylR * 1.9 : cylR * 2.38;
        const startX = -((n - 1) * stepX) / 2;
        halfLenX = Math.max(0.85, (n * stepX) * 0.5 + cylR * 0.45);
        maxSpanZ = isVR ? cylR * 2.1 : cylR * 1.5;

        for (let i = 0; i < n; i++) {
            const x = startX + i * stepX;
            const sign = (i % 2 === 0) ? -1 : 1;
            const angle = isVR ? sign * 0.19 : 0;
            const fireAt = fireAngles[i] || 0;
            cylSpecs.push({ x, zOff: 0, angle, phase: angle - fireAt, fireAt, bank: 0 });
        }

        const blockW = halfLenX * 2.04;
        const block = this.planBlock({ cyls: cylSpecs, cylR, crankR, rodLen, pistonH, halfLenX }, [0], deckDist);
        const blockZ = isVR ? Math.max(cylR * 3.8, block.halfW * 2) : cylR * 2.5;
        const skirtZ = block.skirtHalfZ * 2;
        const skirtBot = block.skirtBot;
        // Cárter detalhado chanfrado + aletas de arrefecimento + parafusos do cárter + bujão em latão
        this.setInspectMeta(inspectMetas.sump);
        this.currentCut = this.cutaway3D!.main;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, skirtBot - 0.052, 0, 0, 0, 0, blockW * 1.04, 0.10, skirtZ + 0.05), C_SUMP, [0.44, 28]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, skirtBot - 0.20, 0, 0, 0, 0, blockW * 0.96, 0.28, skirtZ * 0.92), C_SUMP, [0.38, 22]);
        this.addPart(this.staticOpaque, 'hex', this.matTRS(halfLenX * 0.60, skirtBot - 0.366, 0, 0, 0, 0, 0.052, 0.05, 0.052), [0.80, 0.64, 0.28, 1.0], [0.74, 56]);
        for (let f = -2; f <= 2; f++) {
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, skirtBot - 0.357, f * (skirtZ * 0.15), 0, 0, 0, blockW * 0.88, 0.03, 0.03), C_BLOCK, [0.5, 32]);
        }

        // Bloco esculpido chanfrado, saia do cárter, bosses dos cilindros e capas de mancal
        this.setInspectMeta(inspectMetas.block);
        const ribY = (block.bankBot + deckDist) * 0.5;
        const ribH = (deckDist - block.bankBot) * 0.86;
        this.addBlockParts(block, { block: C_BLOCK, cap: C_CRANK, bolt: C_BOLT, spec: BLK_SPEC });
        const skirtH = 0.04 - skirtBot;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(block.lenX + 0.017, skirtBot + skirtH * 0.5, 0, 0, 0, 0, 0.03, skirtH, skirtZ * 0.98), C_BLOCK, BLK_SPEC);
        // Nervuras laterais + relas de latão + bosses dos cilindros
        for (const ribSide of [-1, 1]) {
            for (let rIdx = 0; rIdx < n; rIdx++) {
                const rx = cylSpecs[rIdx].x;
                this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(rx, ribY, ribSide * (block.halfW + 0.015), 0, 0, 0, 0.044, ribH, 0.026), C_BLOCK, BLK_SPEC);
                this.addPart(this.staticOpaque, 'hex', this.matTRS(rx, deckDist + 0.415, ribSide * (blockZ * 0.34), 0, 0, 0, 0.032, 0.024, 0.032), C_BOLT, [0.78, 60]);
                this.addPart(this.staticOpaque, 'hex', this.matTRS(rx, skirtBot - 0.005, ribSide * (skirtZ * 0.5 + 0.012), 0, 0, 0, 0.022, 0.036, 0.022), C_BOLT, [0.80, 62]);
            }
        }
        this.currentCut = null;
        // Termóstato frontal + mangueiras do radiador com abraçadeiras em inox
        const thermX = -halfLenX - 0.18;
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(thermX, deckDist + 0.08, blockZ * 0.32, 0, 0, Math.PI * 0.5, 0.085, 0.15, 0.085), C_HEAD, [0.55, 38]);
        this.addPart(this.staticOpaque, 'hex', this.matTRS(thermX - 0.06, deckDist + 0.14, blockZ * 0.32, 0, 0, 0, 0.028, 0.03, 0.028), C_BOLT, [0.8, 60]);
        this.addPipe(this.staticOpaque, [[thermX - 0.06, deckDist + 0.08, blockZ * 0.32], [thermX - 0.24, deckDist + 0.06, blockZ * 0.48], [thermX - 0.34, deckDist - 0.10, blockZ * 0.56]], 0.048, C_HOSE, [0.16, 12]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(thermX - 0.11, deckDist + 0.07, blockZ * 0.37, 0, -0.68, Math.PI * 0.5, 0.056, 0.030, 0.056), C_PIPE, [0.82, 64]);
        // Vareta de nível de óleo com pega amarela
        this.addPipe(this.staticOpaque, [[halfLenX * 0.28, -0.22, block.skirtHalfZ + 0.02], [halfLenX * 0.34, deckDist * 0.48, blockZ * 0.62], [halfLenX * 0.36, deckDist + 0.16, blockZ * 0.58]], 0.015, C_PIPE, [0.75, 58]);
        this.addPart(this.staticOpaque, 'torus', this.matTRS(halfLenX * 0.36, deckDist + 0.23, blockZ * 0.58, 0, 0, 0, 0.058, 0.058, 0.058), C_DIP, [0.42, 32]);
        if (adm !== 'Atmosférico' && adm !== 'Supercompressor') {
            this.addPipe(this.staticOpaque, [[halfLenX * 0.12, 0.06, -block.skirtHalfZ - 0.01], [halfLenX * 0.04, deckDist * 0.52, -blockZ * 0.72], [-halfLenX * 0.18, deckDist * 0.54, -blockZ * 0.78]], 0.012, C_PIPE, [0.84, 66]);
        }
        this.currentCut = this.cutaway3D!.main;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, block.bankBot + 0.07, block.halfW + 0.015, 0, 0, 0, blockW * 0.96, 0.048, 0.026), C_BLOCK, [0.5, 32]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, block.bankBot + 0.07, -block.halfW - 0.015, 0, 0, 0, blockW * 0.96, 0.048, 0.026), C_BLOCK, [0.5, 32]);
        for (let i = 0; i < n; i++) {
            const cx = cylSpecs[i].x;
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx, ribY, block.halfW + 0.018, Math.PI * 0.5, 0, 0, 0.075, 0.032, 0.075), C_BRASS, [0.74, 58]);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx, ribY, -block.halfW - 0.018, Math.PI * 0.5, 0, 0, 0.075, 0.032, 0.075), C_BRASS, [0.74, 58]);
        }
        this.currentCut = null;
        // Filtro de óleo + sensor de pressão + motor de arranque traseiro
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(-halfLenX * 0.32, -0.06, block.skirtHalfZ + 0.17, 0.65, 0, 0, 0.12, 0.28, 0.12), C_FILTER, [0.55, 44]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(-halfLenX * 0.05, 0.08, block.skirtHalfZ + 0.035, Math.PI * 0.5, 0, 0, 0.032, 0.08, 0.032), C_BRASS, [0.74, 58]);
        this.addStarterMotor(halfLenX * 0.62, -0.06, blockZ * 0.56 + 0.16);

        // Cabeça + tampa de válvulas esculpida em dois túneis (DOHC) / torre central + respiro PCV (ou cabeça 2T sem válvulas)
        this.setInspectMeta(inspectMetas.head);
        this.currentCut = this.cutaway3D!.main;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, deckDist + 0.16, 0, 0, 0, 0, blockW * 1.01, 0.28, blockZ * 1.04), C_HEAD, [0.46, 36]);
        if (is2Stroke) {
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, deckDist + 0.30, 0, 0, 0, 0, blockW * 1.00, 0.06, blockZ * 0.96), C_HEAD, [0.56, 44]);
            for (let i = 0; i < n; i++) {
                const cx = cylSpecs[i].x;
                this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(cx, deckDist + 0.34, 0, 0, 0, 0, 0.04, 0.045, blockZ * 0.90), C_BOLT, [0.70, 52]);
                this.currentCut = null;
                this.addCoilPackAndDetails(cx, deckDist + 0.36, 0, 0, isDiesel);
                this.currentCut = this.cutaway3D!.main;
            }
        } else {
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, deckDist + 0.36, 0, 0, 0, 0, blockW * 1.02, 0.11, blockZ * 1.02), C_VALVE, [0.58, 50]);
            if (!isFreevalve && camMode === 'DOHC') {
                this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, deckDist + 0.43, -blockZ * 0.26, 0, 0, 0, blockW * 0.99, 0.08, blockZ * 0.34), C_VALVE, [0.62, 54]);
                this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, deckDist + 0.43,  blockZ * 0.26, 0, 0, 0, blockW * 0.99, 0.08, blockZ * 0.34), C_VALVE, [0.62, 54]);
            } else if (!isFreevalve) {
                this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, deckDist + 0.43, 0, 0, 0, 0, blockW * 0.98, 0.075, blockZ * 0.62), C_VALVE, [0.60, 52]);
            }
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, deckDist + 0.47, -blockZ * 0.26, 0, 0, 0, blockW * 0.90, 0.025, 0.055), C_BOLT, [0.74, 58]);
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, deckDist + 0.47,  blockZ * 0.26, 0, 0, 0, blockW * 0.90, 0.025, 0.055), C_BOLT, [0.74, 58]);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(-halfLenX * 0.70, deckDist + 0.48, 0.12, 0, 0, 0, 0.092, 0.055, 0.092), C_BOLT, [0.78, 62]);
        }
        this.currentCut = null;

        // Distribuição DOHC / SOHC / OHV / Freevalve (ou 2T Reed Valve sem árvore de cames)
        const camZIn = blockZ * 0.22;
        const camZEx = -blockZ * 0.22;
        const tx = -halfLenX - 0.24;
        if (!is2Stroke) {
            this.addPart(this.staticOpaque, 'box', this.matTRS(0, deckDist + 0.46, 0.14, 0, 0, 0, blockW * 0.88, 0.04, 0.045), C_BELT, [0.25, 16]);
        }
        if (is2Stroke) {
            // Motor 2T utiliza Reed Valve na admissão — sem árvores de cames nem polias de distribuição
        } else if (isFreevalve) {
            for (let i = 0; i < n; i++) {
                const c = cylSpecs[i];
                this.addCoilPackAndDetails(c.x, deckDist + 0.45, 0, 0, isDiesel);
            }
        } else if (camMode === 'DOHC') {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, deckDist + 0.22, camZIn, 0, 0, Math.PI * 0.5, 0.046, blockW * 1.03, 0.046), C_CRANK, [0.65, 52]);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, deckDist + 0.22, camZEx, 0, 0, Math.PI * 0.5, 0.046, blockW * 1.03, 0.046), C_CRANK, [0.65, 52]);
            for (let i = 0; i < n; i++) {
                const c = cylSpecs[i];
                this.dynamicCams.push({ x: c.x, y: deckDist + 0.22, z: camZIn, phase: -c.fireAt * 0.5 - 0.75 * Math.PI });
                this.dynamicCams.push({ x: c.x, y: deckDist + 0.22, z: camZEx, phase: -c.fireAt * 0.5 - 0.25 * Math.PI });
                this.addCoilPackAndDetails(c.x, deckDist + 0.45, 0, 0, isDiesel);
                this.addPart(this.staticOpaque, 'box', this.matTRS(c.x + stepX * 0.45, deckDist + 0.23, 0, 0, 0, 0, 0.07, 0.08, blockZ * 0.62), C_HEAD, [0.5, 36]);
            }
            const vvtColor = vType === 'VVT' ? [0.76, 0.60, 0.24, 1.0] : vType === 'VTEC' ? [0.78, 0.16, 0.16, 1.0] : [0.26, 0.44, 0.64, 1.0];
            this.dynamicRotors.push({ type: 'pulley', cx: tx, cy: deckDist + 0.22, cz: camZEx, r: 0.21, thick: 0.075, speedMult: this.config.ciclo === '2T' ? 1.0 : 0.5, colorRim: [0.36, 0.41, 0.48, 1.0], colorHub: vvtColor });
            this.dynamicRotors.push({ type: 'pulley', cx: tx, cy: deckDist + 0.22, cz: camZIn, r: 0.21, thick: 0.075, speedMult: this.config.ciclo === '2T' ? 1.0 : 0.5, colorRim: [0.36, 0.41, 0.48, 1.0], colorHub: vvtColor });
        } else if (camMode === 'SOHC') {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, deckDist + 0.23, 0, 0, 0, Math.PI * 0.5, 0.055, blockW * 1.03, 0.055), C_CRANK, [0.65, 52]);
            for (let i = 0; i < n; i++) {
                const c = cylSpecs[i];
                this.dynamicCams.push({ x: c.x, y: deckDist + 0.23, z: 0, phase: -c.fireAt * 0.5 - 0.5 * Math.PI });
                this.addCoilPackAndDetails(c.x, deckDist + 0.45, 0, 0, isDiesel);
                this.addPart(this.staticOpaque, 'box', this.matTRS(c.x + stepX * 0.45, deckDist + 0.23, 0, 0, 0, 0, 0.07, 0.08, blockZ * 0.46), C_HEAD, [0.5, 36]);
            }
            const vvtColor = vType === 'VVT' ? [0.76, 0.60, 0.24, 1.0] : vType === 'VTEC' ? [0.78, 0.16, 0.16, 1.0] : [0.26, 0.44, 0.64, 1.0];
            this.dynamicRotors.push({ type: 'pulley', cx: tx, cy: deckDist + 0.23, cz: 0, r: 0.25, thick: 0.08, speedMult: this.config.ciclo === '2T' ? 1.0 : 0.5, colorRim: [0.36, 0.41, 0.48, 1.0], colorHub: vvtColor });
        } else {
            // OHV (Cam-in-block + Pushrod tubes + Rocker shaft)
            const ohvY = deckDist * 0.36;
            const ohvZ = blockZ * 0.28;
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, ohvY, ohvZ, 0, 0, Math.PI * 0.5, 0.052, blockW * 1.02, 0.052), C_CRANK, [0.65, 52]);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, deckDist + 0.24, 0, 0, 0, Math.PI * 0.5, 0.036, blockW * 0.94, 0.036), C_BOLT, [0.7, 56]);
            for (let i = 0; i < n; i++) {
                const c = cylSpecs[i];
                this.dynamicCams.push({ x: c.x, y: ohvY, z: ohvZ, phase: -c.fireAt * 0.5 - 0.5 * Math.PI });
                this.addPipe(this.staticOpaque, [[c.x - 0.05, ohvY, ohvZ], [c.x - 0.05, deckDist + 0.23, ohvZ * 0.5]], 0.022, C_PIPE, [0.75, 58]);
                this.addPipe(this.staticOpaque, [[c.x + 0.05, ohvY, ohvZ], [c.x + 0.05, deckDist + 0.23, -ohvZ * 0.3]], 0.022, C_PIPE, [0.75, 58]);
                this.addCoilPackAndDetails(c.x, deckDist + 0.45, 0, 0, isDiesel);
            }
            this.dynamicRotors.push({ type: 'pulley', cx: tx, cy: ohvY, cz: ohvZ, r: 0.20, thick: 0.075, speedMult: this.config.ciclo === '2T' ? 1.0 : 0.5, colorRim: [0.36, 0.41, 0.48, 1.0], colorHub: [0.72, 0.48, 0.26, 1.0] });
        }
        // Bomba de água / polia tensora + bomba alta pressão (Diesel)
        const wpY = deckDist * 0.52;
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(-block.lenX - 0.09, wpY, -blockZ * 0.22, 0, 0, Math.PI * 0.5, 0.15, 0.17, 0.15), C_HEAD, [0.55, 44]);
        this.dynamicRotors.push({
            type: 'pulley', cx: tx, cy: wpY, cz: -blockZ * 0.22,
            r: 0.13, thick: 0.07, speedMult: 1.35,
            colorRim: [0.46, 0.50, 0.56, 1.0], colorHub: [0.68, 0.72, 0.78, 1.0]
        });
        if (isDiesel) {
            this.addPart(this.staticOpaque, 'box', this.matTRS(-halfLenX * 0.66, deckDist * 0.74, blockZ * 0.55, 0, 0, 0, 0.24, 0.22, 0.20), [0.54, 0.58, 0.64, 1.0], [0.6, 46]);
        }
        // Alternador lateral + polia do alternador
        const altZ = blockZ * 0.56 + 0.16;
        const altY = 0.26;
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(-halfLenX * 0.62, altY, altZ, 0, 0, Math.PI * 0.5, 0.18, 0.34, 0.18), C_ALT, [0.6, 48]);
        this.dynamicRotors.push({
            type: 'pulley', cx: tx, cy: altY, cz: altZ,
            r: 0.12, thick: 0.07, speedMult: 1.8,
            colorRim: [0.46, 0.50, 0.56, 1.0], colorHub: [0.76, 0.80, 0.86, 1.0]
        });
        if (is2Stroke || isFreevalve) {
            this.addTimingDrive([
                [tx, 0, -0.25],
                [tx, wpY, -blockZ * 0.22 - 0.12],
                [tx, wpY + 0.10, -blockZ * 0.22],
                [tx, altY + 0.08, altZ],
                [tx, altY - 0.08, altZ],
                [tx, -0.25, 0],
                [tx, 0, -0.25]
            ], 0.026, C_BELT, [0.15, 10]);
        } else if (camMode === 'DOHC') {
            this.addTimingDrive([
                [tx, 0, -0.25],
                [tx, wpY, -blockZ * 0.22 - 0.12],
                [tx, deckDist + 0.22, camZEx - 0.18],
                [tx, deckDist + 0.42, camZEx],
                [tx, deckDist + 0.42, camZIn],
                [tx, deckDist + 0.22, camZIn + 0.18],
                [tx, altY + 0.06, altZ + 0.08],
                [tx, altY - 0.08, altZ],
                [tx, -0.25, 0],
                [tx, 0, -0.25]
            ], 0.028, C_BELT, [0.15, 10]);
        } else if (camMode === 'SOHC') {
            this.addTimingDrive([
                [tx, 0, -0.25],
                [tx, wpY, -blockZ * 0.22 - 0.12],
                [tx, deckDist + 0.23, -0.23],
                [tx, deckDist + 0.47, 0],
                [tx, deckDist + 0.23, 0.23],
                [tx, altY + 0.06, altZ + 0.08],
                [tx, altY - 0.08, altZ],
                [tx, -0.25, 0],
                [tx, 0, -0.25]
            ], 0.028, C_BELT, [0.15, 10]);
        } else {
            const ohvY = deckDist * 0.36;
            const ohvZ = blockZ * 0.28;
            this.addTimingDrive([
                [tx, 0, -0.25],
                [tx, wpY, -blockZ * 0.22 - 0.12],
                [tx, ohvY + 0.18, ohvZ],
                [tx, altY + 0.06, altZ + 0.08],
                [tx, altY - 0.08, altZ],
                [tx, -0.25, 0],
                [tx, 0, -0.25]
            ], 0.028, C_BELT, [0.15, 10]);
        }

        // Admissão, rampa de injeção, injetores e coletores de escape com flanges
        this.setInspectMeta(inspectMetas.intake);
        const intZ = blockZ * 0.5 + 0.48;
        const exhZ = -(blockZ * 0.5 + 0.46);
        const portY = deckDist + 0.15;

        for (let i = 0; i < n; i++) {
            const cx = cylSpecs[i].x;
            if (is2Stroke) {
                this.addReedValveCage(cx, portY + 0.02, blockZ * 0.50, 'z+', boreScale, 0);
            }
            this.addPipe(this.staticOpaque, [
                [cx, portY, blockZ * 0.45],
                [cx, portY + 0.11, intZ * 0.84],
                [cx, portY + 0.02, intZ]
            ], 0.072 * boreScale, C_RUNNER, intApp.rSpec);
            if (isCarb) {
                // Corpo do carburador & cuba no coletor de admissão
                this.addCarburetorUnit(cx, portY + 0.14, blockZ * 0.56, 0.92 * boreScale, -0.35);
            } else {
                // Injetor de combustível
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(cx, portY + 0.16, blockZ * 0.58, -0.45, 0, 0, 0.028, 0.14, 0.028), C_BOLT, [0.6, 48]);
            }
            // Escape com flange
            this.setInspectMeta(inspectMetas.exhaust);
            this.addPart(this.staticOpaque, 'box', this.matTRS(cx, portY, -blockZ * 0.50, 0, 0, 0, 0.16, 0.14, 0.05), C_EXHAUST, [0.45, 32]);
            this.addPipe(this.staticOpaque, [
                [cx, portY, -blockZ * 0.48],
                [cx, portY - 0.08, exhZ * 0.88],
                [cx, portY - 0.42, exhZ]
            ], 0.068 * boreScale, C_EXHAUST, [0.4, 28]);
        }
        if (isCarb) {
            // Linha de combustível em latão + tirante de sincronização dos carburadores
            this.setInspectMeta(inspectMetas.intake);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, portY + 0.21, blockZ * 0.65, 0, 0, Math.PI * 0.5, 0.018, halfLenX * 1.85, 0.018), C_BRASS, [0.80, 62]);
        } else {
            // Rampa de injeção (Fuel rail)
            this.setInspectMeta(inspectMetas.intake);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, portY + 0.23, blockZ * 0.62, 0, 0, Math.PI * 0.5, 0.042, halfLenX * 1.85, 0.042), C_RAIL, [0.65, 52]);
        }
        // Coletor de escape + cone de união + tubo de saída
        this.setInspectMeta(inspectMetas.exhaust);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, portY - 0.44, exhZ, 0, 0, Math.PI * 0.5, 0.115, halfLenX * 1.92, 0.115), C_EXHAUST, [0.4, 28]);
        this.addPart(this.staticOpaque, 'cone', this.matTRS(halfLenX * 0.96, portY - 0.44, exhZ, 0, 0, -Math.PI * 0.5, 0.145, 0.18, 0.145), C_EXHAUST, [0.48, 36]);
        this.addPipe(this.staticOpaque, [[halfLenX * 1.02, portY - 0.44, exhZ], [halfLenX + 0.38, portY - 0.58, exhZ], [halfLenX + 0.65, -0.15, exhZ * 0.9]], 0.10, C_EXHAUST, [0.4, 28]);
        if (isVR && viewMode === 'all' && (adm === 'Atmosférico' || adm === 'Supercompressor')) {
            this.addPipe(this.staticOpaque, [[halfLenX * 0.65, portY - 0.44, exhZ], [halfLenX + 0.30, -0.36, -0.88], [halfLenX + 0.65, -0.36, -0.88]], 0.085, C_EXHAUST, [0.4, 28]);
            exhaustAnchors = [
                [halfLenX + 0.65, -0.36, -0.88],
                [halfLenX + 0.65, -0.15, exhZ * 0.9]
            ];
        } else {
            exhaustAnchors = [[halfLenX + 0.65, -0.15, exhZ * 0.9]];
        }

        const plenumW = halfLenX * 1.88;
        const runnersX = cylSpecs.map(c => c.x);
        this.setInspectMeta(inspectMetas.intake);
        if (adm === 'Atmosférico') {
            this.addSideIntakeAssembly({ halfLenX, py: portY + 0.02, pz: intZ + 0.10, plenumW, runnersX, feedDirX: -1, isBoosted: false, intType, app: intApp, boreScale });
        } else if (adm === 'Turbo') {
            this.addSideIntakeAssembly({ halfLenX, py: portY + 0.02, pz: intZ + 0.10, plenumW, runnersX, feedDirX: -1, isBoosted: true, intType, app: intApp, boreScale });
            const t = this.addTurboUnit(-0.1, portY - 0.45, exhZ - 0.44, 1.05, -1);
            exhaustAnchors = [t.downpipeOut];
            const icX = -halfLenX - 1.15;
            this.addIntercooler(icX, 0.05, 0, 0.24, 0.72, 1.25);
            this.addCoolerPipe([t.compOut, [t.compOut[0] - 0.25, 0.25, exhZ - 0.45], [icX, 0.15, -0.58]], 0.075, C_PIPE, [0.62, 52], [0, 1]);
            this.addCoolerPipe([[icX, 0.15, 0.58], [icX + 0.3, portY + 0.02, intZ + 0.10], [-halfLenX * 0.94, portY + 0.02, intZ + 0.10]], 0.08, C_PIPE, [0.62, 52], [0, 1]);
        } else if (adm === 'Supercompressor') {
            this.addSideSuperchargerPlenum({ halfLenX, py: portY + 0.02, pz: intZ + 0.10, scY: deckDist + 0.68, scZ: 0.05, plenumW, runnersX, intType, app: intApp, boreScale, C_PIPE, capFront: true });
            this.addSuperchargerUnit(0, deckDist + 0.68, 0.05, halfLenX * 1.55, 0.58, -halfLenX - 0.24, intApp, intType);
            this.addPipe(this.staticOpaque, [[halfLenX * 0.78, deckDist + 0.68, 0.05], [halfLenX + 0.28, deckDist + 0.68, 0.05]], 0.11, C_PIPE, [0.62, 52], [0]);
            if (intType === 'Cold Air Intake') {
                this.addPart(this.staticTrans, 'bevelBox', this.matTRS(halfLenX + 0.50, deckDist + 0.68, 0.05, 0, 0, 0, 0.54, 0.54, 0.54), intApp.col, intApp.spec);
            }
            this.addConeFilter(halfLenX + 0.50, deckDist + 0.68, 0.05, 1);
        } else if (adm === 'Biturbo') {
            this.addSideIntakeAssembly({ halfLenX, py: portY + 0.02, pz: intZ + 0.10, plenumW, runnersX, feedDirX: -1, isBoosted: true, intType, app: intApp, boreScale });
            const isSeq = turboCfg === 'Sequencial';
            const t1 = this.addTurboUnit(-halfLenX * 0.45, portY - 0.45, exhZ - 0.44, isSeq ? 0.78 : 0.92, -1, isSeq ? 'primary' : 'all');
            const t2 = this.addTurboUnit(halfLenX * 0.45, portY - 0.45, exhZ - 0.44, isSeq ? 1.12 : 0.92, -1, isSeq ? 'secondary' : 'all');
            exhaustAnchors = [t2.downpipeOut];
            const icX = -halfLenX - 1.15;
            this.addIntercooler(icX, 0.05, 0, 0.24, 0.74, 1.35);
            if (isSeq) {
                this.addSequentialCrossover(t1.turbOut, [t2.chra[0] - 0.12, t2.chra[1], t2.chra[2] + 0.08], -0.14, 0.056);
                this.addCoolerPipe([t1.compOut, [icX + 0.35, 0.18, exhZ - 0.35], [icX, 0.15, -0.62]], 0.064, C_PIPE, [0.62, 52], [0, 1]);
                this.addCoolerPipe([t2.compOut, [t1.compOut[0], 0.32, exhZ - 0.56], [icX, 0.25, -0.62]], 0.072, C_PIPE, [0.62, 52], [0, 1]);
            } else {
                this.addCoolerPipe([t1.compOut, [icX + 0.35, 0.18, exhZ - 0.35], [icX, 0.15, -0.62]], 0.068, C_PIPE, [0.62, 52], [0, 1]);
                this.addCoolerPipe([t2.compOut, [t1.compOut[0], 0.35, exhZ - 0.55], [icX, 0.25, -0.62]], 0.064, C_PIPE, [0.62, 52], [0, 1]);
            }
            this.addCoolerPipe([[icX, 0.15, 0.62], [icX + 0.3, portY + 0.02, intZ + 0.10], [-halfLenX * 0.94, portY + 0.02, intZ + 0.10]], 0.082, C_PIPE, [0.62, 52], [0, 1]);
        } else if (adm === 'Quad Turbo') {
            this.addSideIntakeAssembly({ halfLenX, py: portY + 0.02, pz: intZ + 0.10, plenumW, runnersX, feedDirX: -1, isBoosted: true, intType, app: intApp, boreScale });
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.05, 0, 0.26, 0.78, 1.48);
            const isSeq = turboCfg === 'Sequencial';
            const qXs = [-0.72 * halfLenX, -0.24 * halfLenX, 0.24 * halfLenX, 0.72 * halfLenX];
            const qUnits = [];
            for (let qi = 0; qi < qXs.length; qi++) {
                const stg = isSeq ? (qi % 2 === 0 ? 'primary' : 'secondary') : 'all';
                const qScale = isSeq ? (qi % 2 === 0 ? 0.60 : 0.86) : 0.72;
                const qt = this.addTurboUnit(qXs[qi], portY - 0.45, exhZ - 0.42, qScale, -1, stg);
                qUnits.push(qt);
                this.addCoolerPipe([qt.compOut, [icX + 0.36, 0.15 + qi * 0.05, exhZ - 0.46], [icX, 0.15 + qi * 0.04, -0.64]], 0.048, C_PIPE, [0.62, 52], [0, 1]);
            }
            exhaustAnchors = [qUnits[3].downpipeOut];
            if (isSeq) {
                this.addSequentialCrossover(qUnits[0].turbOut, qUnits[1].chra, -0.10, 0.040);
                this.addSequentialCrossover(qUnits[2].turbOut, qUnits[3].chra, -0.10, 0.040);
            }
            this.addCoolerPipe([[icX, 0.15, 0.64], [icX + 0.3, portY + 0.02, intZ + 0.10], [-halfLenX * 0.94, portY + 0.02, intZ + 0.10]], 0.088, C_PIPE, [0.62, 52], [0, 1]);
        } else {
            this.addSideSuperchargerPlenum({
                halfLenX,
                py: portY + 0.02,
                pz: intZ + 0.10,
                scY: deckDist + 0.68,
                scZ: 0.05,
                plenumW,
                runnersX,
                intType,
                app: intApp,
                boreScale,
                C_PIPE,
                capFront: turboCfg === 'Compound'
            });
            this.addSuperchargerUnit(0, deckDist + 0.68, 0.05, halfLenX * 1.55, 0.58, -halfLenX - 0.24, intApp, intType);
            const t = this.addTurboUnit(0.15, portY - 0.45, exhZ - 0.44, 1.0, -1);
            exhaustAnchors = [t.downpipeOut];
            const icX = -halfLenX - 1.15;
            this.addIntercooler(icX, 0.05, 0, 0.24, 0.72, 1.25);
            this.addCoolerPipe([t.compOut, [icX + 0.4, 0.22, exhZ - 0.42], [icX, 0.15, -0.58]], 0.072, C_PIPE, [0.62, 52], [0, 1]);
            this.addTwinchargeChargePiping({
                icOut: [icX, 0.15, 0.58],
                scY: deckDist + 0.68,
                scZ: 0.05,
                scFeedX: halfLenX * 0.775,
                plenumEntry: [-halfLenX * 0.94, portY + 0.02, intZ + 0.10],
                halfLenX,
                routeZ: intZ + 0.40,
                turboCfg,
                C_PIPE
            });
        }
    } else if (fmt === 'B') {
        const nBankA = Math.ceil(n / 2);
        const nBankB = Math.floor(n / 2);
        const cols = Math.max(1, nBankA, nBankB);
        const stepX = cylR * 2.45;
        const startX = -((cols - 1) * stepX) / 2;
        halfLenX = Math.max(0.88, (cols * stepX) * 0.5 + cylR * 0.55);
        maxSpanZ = deckDist + 0.78;

        for (let i = 0; i < nBankA; i++) {
            const x = startX + i * stepX - stepX * 0.14;
            const angle = -Math.PI * 0.5;
            const fireAt = fireAngles[i] || 0;
            cylSpecs.push({ x, zOff: 0, angle, phase: angle - fireAt, fireAt, bank: -1 });
        }
        for (let i = 0; i < nBankB; i++) {
            const x = startX + i * stepX + stepX * 0.14;
            const angle = Math.PI * 0.5;
            const fireAt = fireAngles[nBankA + i] || 0;
            cylSpecs.push({ x, zOff: 0, angle, phase: angle - fireAt, fireAt, bank: 1 });
        }

        const blockW = halfLenX * 2.04;
        const bankH = cylR * 2.35;
        const block = this.planBlock({ cyls: cylSpecs, cylR, crankR, rodLen, pistonH, halfLenX }, [-Math.PI * 0.5, Math.PI * 0.5], deckDist);

        // Cárter central horizontal reforçado + cárter de óleo inferior + aletas + filtro frontal superior
        this.setInspectMeta(inspectMetas.block);
        const bCaseZ = block.skirtHalfZ * 2;
        this.addBlockParts(block, { block: C_BLOCK, cap: C_CRANK, bolt: C_BOLT, spec: BLK_SPEC });
        this.currentCut = this.cutaway3D!.main;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, block.halfW + 0.022, 0, 0, 0, 0, blockW * 0.96, 0.04, bCaseZ * 0.94), C_HEAD, [0.46, 36]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, block.skirtBot - 0.057, 0, 0, 0, 0, blockW * 0.98, 0.11, bCaseZ * 1.06), C_SUMP, [0.4, 24]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, block.skirtBot - 0.17, 0, 0, 0, 0, blockW * 0.88, 0.24, bCaseZ * 0.92), C_SUMP, [0.35, 20]);
        for (let f = -2; f <= 2; f++) {
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, block.skirtBot - 0.307, f * 0.11, 0, 0, 0, blockW * 0.80, 0.03, 0.03), C_BLOCK, [0.5, 32]);
        }
        this.currentCut = null;
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(-halfLenX * 0.62, block.halfW + 0.15, bCaseZ * 0.42, 0.2, 0, 0, 0.11, 0.24, 0.11), C_FILTER, [0.55, 44]);

        // Bancadas horizontais opostas (-Z e +Z)
        const vvtColorB = vType === 'VVT' ? [0.76, 0.60, 0.24, 1.0] : vType === 'VTEC' ? [0.78, 0.16, 0.16, 1.0] : [0.26, 0.44, 0.64, 1.0];
        for (const side of [-1, 1]) {
            const ang = side * Math.PI * 0.5;
            this.currentCut = this.cutaway3D!.banks[side < 0 ? 0 : 1];
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, 0, side * (deckDist + 0.14), ang, 0, 0, blockW * 1.01, 0.26, bankH * 1.04), C_HEAD, [0.45, 36]);
            for (const boltSide of [-1, 1]) {
                for (const c of cylSpecs) {
                    this.addPart(this.staticOpaque, 'hex', this.matTRS(c.x, boltSide * bankH * 0.36, side * (deckDist + 0.39), ang, 0, 0, 0.028, 0.022, 0.028), C_BOLT, [0.78, 60]);
                }
            }
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, 0, side * (deckDist + 0.35), ang, 0, 0, blockW * 1.02, 0.11, bankH * 1.02), C_VALVE, [0.58, 50]);
            if (!is2Stroke && !isFreevalve && camMode === 'DOHC') {
                for (const cyOff of [-bankH * 0.26, bankH * 0.26]) {
                    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, cyOff, side * (deckDist + 0.42), ang, 0, 0, blockW * 0.98, 0.075, bankH * 0.34), C_VALVE, [0.62, 54]);
                }
            }
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, 0, side * (deckDist + 0.425), ang, 0, 0, blockW * 0.90, 0.03, bankH * 0.26), C_BOLT, [0.7, 54]);

            this.currentCut = null;
            const camZ = side * (deckDist + 0.20);
            if (is2Stroke || isFreevalve) {
                // 2T Reed Valve / Freevalve: sem árvore de cames na bancada
            } else if (camMode === 'DOHC') {
                for (const cyOff of [-0.11, 0.11]) {
                    this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, cyOff, camZ, 0, 0, Math.PI * 0.5, 0.044, blockW * 1.03, 0.044), C_CRANK, [0.65, 52]);
                    this.dynamicRotors.push({ type: 'pulley', cx: -halfLenX - 0.24, cy: cyOff, cz: camZ, r: 0.16, thick: 0.07, speedMult: this.config.ciclo === '2T' ? 1.0 : 0.5, colorRim: [0.36, 0.41, 0.48, 1.0], colorHub: vvtColorB });
                }
            } else if (camMode === 'SOHC') {
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, 0, camZ, 0, 0, Math.PI * 0.5, 0.052, blockW * 1.03, 0.052), C_CRANK, [0.65, 52]);
                this.dynamicRotors.push({ type: 'pulley', cx: -halfLenX - 0.24, cy: 0, cz: camZ, r: 0.22, thick: 0.08, speedMult: this.config.ciclo === '2T' ? 1.0 : 0.5, colorRim: [0.36, 0.41, 0.48, 1.0], colorHub: vvtColorB });
            } else {
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, 0, camZ, 0, 0, Math.PI * 0.5, 0.036, blockW * 0.94, 0.036), C_BOLT, [0.7, 54]);
            }
        }
        // Bocal superior de enchimento de óleo Boxer + ponte frontal de refrigeração
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(-halfLenX * 0.38, block.halfW + 0.12, -0.18, 0.18, 0, 0, 0.068, 0.16, 0.056), C_HOSE, [0.22, 16]);
        this.addPart(this.staticOpaque, 'hex', this.matTRS(-halfLenX * 0.38, block.halfW + 0.21, -0.20, 0.18, 0, 0, 0.078, 0.036, 0.078), C_DIP, [0.42, 32]);
        this.addPipe(this.staticOpaque, [[-halfLenX - 0.06, -0.16, -deckDist - 0.10], [-halfLenX - 0.06, -0.28, 0], [-halfLenX - 0.06, -0.16, deckDist + 0.10]], 0.042, C_PIPE, [0.78, 60]);
        if (!is2Stroke && !isFreevalve && camMode === 'OHV') {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, 0.24, 0, 0, 0, Math.PI * 0.5, 0.052, blockW * 1.02, 0.052), C_CRANK, [0.65, 52]);
            this.dynamicRotors.push({ type: 'pulley', cx: -halfLenX - 0.24, cy: 0.24, cz: 0, r: 0.18, thick: 0.07, speedMult: this.config.ciclo === '2T' ? 1.0 : 0.5, colorRim: [0.36, 0.41, 0.48, 1.0], colorHub: [0.72, 0.48, 0.26, 1.0] });
        }

        // Motor de arranque traseiro + capas de mancal + cames/varetas + bobinas/injetores Boxer
        this.addStarterMotor(halfLenX * 0.62, bankH * 0.48 + 0.14, 0.24);
        for (const c of cylSpecs) {
            if (!is2Stroke && !isFreevalve) {
                if (camMode === 'OHV') {
                    this.dynamicCams.push({ x: c.x, y: 0.24, z: 0, phase: -c.fireAt * 0.5 - 0.5 * Math.PI });
                    this.addPipe(this.staticOpaque, [[c.x, 0.24, 0], [c.x, 0, (deckDist + 0.20) * Math.sin(c.angle)]], 0.020, C_PIPE, [0.75, 58]);
                } else if (camMode === 'DOHC') {
                    const camD = deckDist + 0.20;
                    this.dynamicCams.push({ x: c.x, y: -0.11, z: camD * Math.sin(c.angle), phase: -c.fireAt * 0.5 - 0.25 * Math.PI });
                    this.dynamicCams.push({ x: c.x, y:  0.11, z: camD * Math.sin(c.angle), phase: -c.fireAt * 0.5 - 0.75 * Math.PI });
                } else {
                    const camD = deckDist + 0.20;
                    this.dynamicCams.push({ x: c.x, y: 0, z: camD * Math.sin(c.angle), phase: -c.fireAt * 0.5 - 0.5 * Math.PI });
                }
            }
            this.addCoilPackAndDetails(c.x, deckDist + 0.43, 0, c.angle, isDiesel);
        }

        // Correia dentada horizontal Boxer + alternador superior
        const tx = -halfLenX - 0.24;
        const camZOut = deckDist + 0.20;
        const altY = bankH * 0.56 + 0.12;
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(-halfLenX * 0.55, altY, -0.18, 0, 0, Math.PI * 0.5, 0.16, 0.30, 0.16), C_ALT, [0.6, 48]);
        this.dynamicRotors.push({
            type: 'pulley',
            cx: tx, cy: altY, cz: -0.18,
            r: 0.11, thick: 0.07, speedMult: 1.8,
            colorRim: [0.46, 0.50, 0.56, 1.0],
            colorHub: [0.76, 0.80, 0.86, 1.0]
        });
        if (is2Stroke || isFreevalve) {
            this.addTimingDrive([
                [tx, -0.24, 0],
                [tx, 0, -0.24],
                [tx, altY + 0.07, -0.18],
                [tx, 0, 0.24],
                [tx, -0.24, 0]
            ], 0.026, C_BELT, [0.15, 10]);
        } else if (camMode === 'OHV') {
            this.addTimingDrive([
                [tx, -0.24, 0],
                [tx, 0.24, -0.16],
                [tx, altY + 0.07, -0.18],
                [tx, 0.24, 0.16],
                [tx, -0.24, 0]
            ], 0.028, C_BELT, [0.15, 10]);
        } else {
            this.addTimingDrive([
                [tx, -0.24, 0],
                [tx, -0.18, -camZOut],
                [tx, 0, -camZOut - 0.20],
                [tx, 0.18, -camZOut],
                [tx, altY + 0.07, -0.18],
                [tx, 0.20, camZOut],
                [tx, 0, camZOut + 0.20],
                [tx, -0.18, camZOut],
                [tx, -0.24, 0]
            ], 0.028, C_BELT, [0.15, 10]);
        }

        // Escapes inferiores Boxer (sob as cabeças)
        const exhY = -bankH * 0.55 - 0.34;
        const exhZOut = deckDist * 0.72;
        for (const c of cylSpecs) {
            const portZ = c.bank * (deckDist + 0.10);
            this.addPipe(this.staticOpaque, [
                [c.x, -bankH * 0.46, portZ],
                [c.x, exhY + 0.08, c.bank * (exhZOut + 0.14)],
                [c.x, exhY, c.bank * exhZOut]
            ], 0.062 * boreScale, C_EXHAUST, [0.4, 28]);
        }
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, exhY, -exhZOut, 0, 0, Math.PI * 0.5, 0.105, halfLenX * 1.9, 0.105), C_EXHAUST, [0.4, 28]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, exhY,  exhZOut, 0, 0, Math.PI * 0.5, 0.105, halfLenX * 1.9, 0.105), C_EXHAUST, [0.4, 28]);
        if (viewMode === 'all' && (adm === 'Atmosférico' || adm === 'Supercompressor')) {
            exhaustAnchors = [[halfLenX * 0.90, exhY, -exhZOut], [halfLenX * 0.90, exhY, exhZOut]];
        } else {
            this.addPipe(this.staticOpaque, [
                [halfLenX * 0.90, exhY, -exhZOut],
                [halfLenX + 0.35, exhY - 0.05, 0],
                [halfLenX * 0.90, exhY, exhZOut]
            ], 0.095, C_EXHAUST, [0.4, 28]);
            exhaustAnchors = [[halfLenX + 0.35, exhY - 0.05, 0]];
        }

        // Admissão superior aranha (spider) + rampas de injeção
        const intTopY = bankH * 0.52 + 0.46;
        const plenumW = halfLenX * 1.82;
        for (const c of cylSpecs) {
            const portZ = c.bank * (deckDist + 0.06);
            if (is2Stroke) {
                this.addReedValveCage(c.x, bankH * 0.45, portZ, 'y+', boreScale, 0);
            }
            this.addPipe(this.staticOpaque, [
                [c.x, bankH * 0.45, portZ],
                [c.x, intTopY - 0.08, c.bank * (deckDist * 0.48)],
                [c.x, intTopY, 0]
            ], 0.064 * boreScale, C_RUNNER, intApp.rSpec);
        }
        if (isCarb) {
            for (const c of cylSpecs) {
                this.addCarburetorUnit(c.x, bankH * 0.56 + 0.08, c.bank * (deckDist * 0.72), 0.86 * boreScale, 0);
            }
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, bankH * 0.56 + 0.10, -deckDist * 0.78, 0, 0, Math.PI * 0.5, 0.018, plenumW * 0.94, 0.018), C_BRASS, [0.80, 62]);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, bankH * 0.56 + 0.10,  deckDist * 0.78, 0, 0, Math.PI * 0.5, 0.018, plenumW * 0.94, 0.018), C_BRASS, [0.80, 62]);
        } else {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, bankH * 0.52 + 0.08, -deckDist * 0.78, 0, 0, Math.PI * 0.5, 0.036, plenumW * 0.94, 0.036), C_RAIL, [0.65, 52]);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, bankH * 0.52 + 0.08,  deckDist * 0.78, 0, 0, Math.PI * 0.5, 0.036, plenumW * 0.94, 0.036), C_RAIL, [0.65, 52]);
        }

        if (adm === 'Atmosférico') {
            this.addValleyIntakeAssembly({ halfLenX, topY: intTopY + 0.12, plenumW, cylSpecs, isBoosted: false, intType, app: intApp, boreScale });
        } else if (adm === 'Turbo') {
            this.addValleyIntakeAssembly({ halfLenX, topY: intTopY + 0.12, plenumW, cylSpecs, isBoosted: true, intType, app: intApp, boreScale });
            const t = this.addTurboUnit(0, exhY - 0.04, -exhZOut - 0.36, 1.02, -1);
            exhaustAnchors = [t.downpipeOut];
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.08, 0, 0.24, 0.72, 1.38);
            this.addCoolerPipe([t.compOut, [icX + 0.35, 0.12, -exhZOut - 0.28], [icX, 0.12, -0.62]], 0.076, C_PIPE, [0.62, 52], [0, 1]);
            this.addCoolerPipe([[icX, 0.12, 0.62], [icX + 0.30, intTopY + 0.12, 0.36], [-halfLenX * 0.90, intTopY + 0.12, 0]], 0.082, C_PIPE, [0.62, 52], [0, 1]);
        } else if (adm === 'Supercompressor') {
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, intTopY + 0.04, 0, 0, 0, 0, Math.max(halfLenX * 1.62, 1.25), 0.16, 0.56), intApp.col, intApp.spec);
            this.addSuperchargerUnit(0, intTopY + 0.28, 0, halfLenX * 1.55, 0.62, -halfLenX - 0.24, intApp, intType);
            this.addPipe(this.staticOpaque, [[halfLenX * 0.78, intTopY + 0.28, 0], [halfLenX + 0.30, intTopY + 0.28, 0]], 0.11, C_PIPE, [0.62, 52], [0]);
            if (intType === 'Cold Air Intake') {
                this.addPart(this.staticTrans, 'bevelBox', this.matTRS(halfLenX + 0.52, intTopY + 0.28, 0, 0, 0, 0, 0.54, 0.54, 0.54), intApp.col, intApp.spec);
            }
            this.addConeFilter(halfLenX + 0.52, intTopY + 0.28, 0, 1);
        } else if (adm === 'Biturbo') {
            this.addValleyIntakeAssembly({ halfLenX, topY: intTopY + 0.12, plenumW, cylSpecs, isBoosted: true, intType, app: intApp, boreScale });
            const isSeq = turboCfg === 'Sequencial';
            const tL = this.addTurboUnit(0, exhY - 0.04, -exhZOut - 0.34, isSeq ? 0.80 : 0.94, -1, isSeq ? 'primary' : 'all');
            const tR = this.addTurboUnit(0, exhY - 0.04,  exhZOut + 0.34, isSeq ? 1.12 : 0.94,  1, isSeq ? 'secondary' : 'all');
            exhaustAnchors = [tL.downpipeOut, tR.downpipeOut];
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.08, 0, 0.24, 0.74, 1.48);
            if (isSeq) {
                this.addSequentialCrossover(tL.turbOut, tR.chra, -0.26, 0.054);
            }
            this.addCoolerPipe([tL.compOut, [icX + 0.32, 0.12, -exhZOut - 0.20], [icX, 0.12, -0.68]], 0.070, C_PIPE, [0.62, 52], [0, 1]);
            this.addCoolerPipe([tR.compOut, [icX + 0.32, 0.12,  exhZOut + 0.20], [icX, 0.12,  0.68]], 0.070, C_PIPE, [0.62, 52], [0, 1]);
            this.addCoolerPipe([[icX, 0.26, 0], [-halfLenX * 0.90, intTopY + 0.12, 0]], 0.085, C_PIPE, [0.62, 52], [0]);
        } else if (adm === 'Quad Turbo') {
            this.addValleyIntakeAssembly({ halfLenX, topY: intTopY + 0.12, plenumW, cylSpecs, isBoosted: true, intType, app: intApp, boreScale });
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.08, 0, 0.26, 0.78, 1.56);
            const isSeq = turboCfg === 'Sequencial';
            const qPos = [-halfLenX * 0.46, halfLenX * 0.46];
            const lPair = [], rPair = [];
            for (let qi = 0; qi < 2; qi++) {
                const qx = qPos[qi];
                const stg = isSeq ? (qi === 0 ? 'primary' : 'secondary') : 'all';
                const qScale = isSeq ? (qi === 0 ? 0.62 : 0.88) : 0.74;
                const tL = this.addTurboUnit(qx, exhY - 0.04, -exhZOut - 0.34, qScale, -1, stg);
                const tR = this.addTurboUnit(qx, exhY - 0.04,  exhZOut + 0.34, qScale,  1, stg);
                lPair.push(tL); rPair.push(tR);
                this.addCoolerPipe([tL.compOut, [icX + 0.34, 0.12, -exhZOut - 0.24], [icX, 0.12, -0.72]], 0.052, C_PIPE, [0.62, 52], [0, 1]);
                this.addCoolerPipe([tR.compOut, [icX + 0.34, 0.12,  exhZOut + 0.24], [icX, 0.12,  0.72]], 0.052, C_PIPE, [0.62, 52], [0, 1]);
            }
            exhaustAnchors = [lPair[1].downpipeOut, rPair[1].downpipeOut];
            if (isSeq) {
                this.addSequentialCrossover(lPair[0].turbOut, lPair[1].chra, -0.10, 0.042);
                this.addSequentialCrossover(rPair[0].turbOut, rPair[1].chra, -0.10, 0.042);
            }
            this.addCoolerPipe([[icX, 0.26, 0], [-halfLenX * 0.90, intTopY + 0.12, 0]], 0.088, C_PIPE, [0.62, 52], [0]);
        } else {
            const boxPort = this.addValleySuperchargerCollector(halfLenX, intTopY + 0.04, intApp, turboCfg !== 'Compound');
            this.addSuperchargerUnit(0, intTopY + 0.28, 0, halfLenX * 1.55, 0.62, -halfLenX - 0.24, intApp, intType);
            const t = this.addTurboUnit(0, exhY - 0.04, -exhZOut - 0.36, 0.96, -1);
            exhaustAnchors = [t.downpipeOut];
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.08, 0, 0.24, 0.72, 1.38);
            this.addCoolerPipe([t.compOut, [icX + 0.35, 0.12, -exhZOut - 0.26], [icX, 0.12, -0.62]], 0.072, C_PIPE, [0.62, 52], [0, 1]);
            this.addTwinchargeChargePiping({
                icOut: [icX, 0.12, 0.62],
                scY: intTopY + 0.28,
                scZ: 0,
                scFeedX: halfLenX * 0.775,
                plenumEntry: boxPort,
                halfLenX,
                routeZ: 0.78,
                turboCfg,
                C_PIPE
            });
        }
    } else if (fmt === 'V' || fmt === 'W') {
        const isW = fmt === 'W';
        const nBankA = Math.ceil(n / 2);
        const nBankB = Math.floor(n / 2);
        const cols = Math.max(1, nBankA, nBankB);
        const stepX = isW ? cylR * 1.9 : cylR * 2.40;
        const startX = -((cols - 1) * stepX) / 2;
        halfLenX = Math.max(0.88, (cols * stepX) * 0.5 + cylR * 0.55);
        const baseBankAng = isW ? (vAngOpt === '90' ? 0.80 : 0.62) : (vAngOpt === '90' ? Math.PI * 0.25 : Math.PI / 6.0);
        maxSpanZ = vAngOpt === '90' ? 1.85 : 1.55;

        for (let i = 0; i < nBankA; i++) {
            const x = startX + i * stepX - stepX * 0.12;
            const subAng = isW ? ((i % 2 === 0 ? -1 : 1) * 0.19) : 0;
            const angle = -baseBankAng + subAng;
            const fireAt = fireAngles[i] || 0;
            cylSpecs.push({ x, zOff: 0, angle, phase: angle - fireAt, fireAt, bank: -1 });
        }
        for (let i = 0; i < nBankB; i++) {
            const x = startX + i * stepX + stepX * 0.12;
            const subAng = isW ? ((i % 2 === 0 ? -1 : 1) * 0.19) : 0;
            const angle = baseBankAng + subAng;
            const fireAt = fireAngles[nBankA + i] || 0;
            cylSpecs.push({ x, zOff: 0, angle, phase: angle - fireAt, fireAt, bank: 1 });
        }

        const blockW = halfLenX * 2.04;
        const block = this.planBlock({ cyls: cylSpecs, cylR, crankR, rodLen, pistonH, halfLenX }, [-baseBankAng, baseBankAng], deckDist);
        const bankZWidth = isW ? Math.max(cylR * 3.6, block.halfW * 2) : cylR * 2.3;
        const bankMidDist = (block.bankBot + deckDist) * 0.5;
        const bankH = deckDist - block.bankBot;

        // Cárter detalhado chanfrado + saia do bloco + tampa central do vale + filtro
        this.setInspectMeta(inspectMetas.sump);
        const skirtBotV = block.skirtBot;
        const vCaseZ = block.skirtHalfZ * 2;
        this.currentCut = this.cutaway3D!.main;
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, skirtBotV - 0.052, 0, 0, 0, 0, blockW * 1.03, 0.10, vCaseZ * 1.04), C_SUMP, [0.44, 28]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, skirtBotV - 0.20, 0, 0, 0, 0, blockW * 0.96, 0.28, vCaseZ * 0.92), C_SUMP, [0.38, 22]);
        for (let f = -2; f <= 2; f++) {
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, skirtBotV - 0.357, f * 0.14, 0, 0, 0, blockW * 0.88, 0.03, 0.03), C_BLOCK, [0.5, 32]);
        }
        this.setInspectMeta(inspectMetas.block);
        this.addBlockParts(block, { block: C_BLOCK, cap: C_CRANK, bolt: C_BOLT, spec: BLK_SPEC });
        this.currentCut = null;
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(-halfLenX * 0.45, -0.05, block.skirtHalfZ + 0.17, 0.7, 0, 0, 0.12, 0.26, 0.12), C_FILTER, [0.55, 44]);
        this.addStarterMotor(halfLenX * 0.62, -0.14, block.skirtHalfZ + 0.16);

        for (const side of [-1, 1]) {
            const ang = side * baseBankAng;
            const sinA = Math.sin(ang), cosA = Math.cos(ang);
            this.currentCut = this.cutaway3D!.banks[side < 0 ? 0 : 1];
            const outerSideZ = Math.sign(ang) * (block.halfW + 0.015);
            const bankCylSpecs = cylSpecs.filter(c => c.bank === side);
            for (const c of bankCylSpecs) {
                const rx = c.x;
                const ribY = bankMidDist * cosA - outerSideZ * sinA;
                const ribZ = bankMidDist * sinA + outerSideZ * cosA;
                this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(rx, ribY, ribZ, ang, 0, 0, 0.042, bankH * 0.86, 0.026), C_BLOCK, BLK_SPEC);
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(rx, ribY, ribZ, ang + Math.PI * 0.5, 0, 0, 0.068, 0.028, 0.068), C_BRASS, [0.74, 58]);
                const boltD = deckDist + 0.39;
                const boltY = boltD * cosA - (outerSideZ * 0.65) * sinA;
                const boltZ = boltD * sinA + (outerSideZ * 0.65) * cosA;
                this.addPart(this.staticOpaque, 'hex', this.matTRS(rx, boltY, boltZ, ang, 0, 0, 0.030, 0.022, 0.030), C_BOLT, [0.78, 60]);
            }
            const headD = deckDist + 0.14;
            this.setInspectMeta(inspectMetas.head);
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, headD * cosA, headD * sinA, ang, 0, 0, blockW * 1.01, 0.26, bankZWidth * 1.03), C_HEAD, [0.45, 36]);
            const vcD = deckDist + 0.35;
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, vcD * cosA, vcD * sinA, ang, 0, 0, blockW * 1.02, 0.11, bankZWidth * 1.02), C_VALVE, [0.58, 50]);
            if (!is2Stroke && !isFreevalve && camMode === 'DOHC') {
                const camRidgeD = deckDist + 0.415;
                for (const off of [-bankZWidth * 0.25, bankZWidth * 0.25]) {
                    this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, camRidgeD * cosA - off * sinA, camRidgeD * sinA + off * cosA, ang, 0, 0, blockW * 0.98, 0.072, bankZWidth * 0.34), C_VALVE, [0.62, 54]);
                }
            }
            const ribD = deckDist + 0.425;
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, ribD * cosA, ribD * sinA, ang, 0, 0, blockW * 0.90, 0.03, bankZWidth * 0.28), C_BOLT, [0.7, 54]);
            this.currentCut = null;

            const vvtColor = vType === 'VVT' ? [0.76, 0.60, 0.24, 1.0] : vType === 'VTEC' ? [0.78, 0.16, 0.16, 1.0] : [0.26, 0.44, 0.64, 1.0];
            if (is2Stroke || isFreevalve) {
                // 2T Reed Valve / Freevalve: sem árvore de cames na cabeça
            } else if (camMode === 'DOHC') {
                const camD = deckDist + 0.20;
                for (const off of [-0.11, 0.11]) {
                    const camY = camD * cosA - off * sinA, camZ = camD * sinA + off * cosA;
                    this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, camY, camZ, 0, 0, Math.PI * 0.5, 0.044, blockW * 1.03, 0.044), C_CRANK, [0.65, 52]);
                    this.dynamicRotors.push({ type: 'pulley', cx: -halfLenX - 0.24, cy: camY, cz: camZ, r: 0.17, thick: 0.07, speedMult: this.config.ciclo === '2T' ? 1.0 : 0.5, colorRim: [0.36, 0.41, 0.48, 1.0], colorHub: vvtColor });
                }
            } else if (camMode === 'SOHC') {
                const camD = deckDist + 0.20;
                const camY = camD * cosA, camZ = camD * sinA;
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, camY, camZ, 0, 0, Math.PI * 0.5, 0.052, blockW * 1.03, 0.052), C_CRANK, [0.65, 52]);
                this.dynamicRotors.push({ type: 'pulley', cx: -halfLenX - 0.24, cy: camY, cz: camZ, r: 0.22, thick: 0.08, speedMult: this.config.ciclo === '2T' ? 1.0 : 0.5, colorRim: [0.36, 0.41, 0.48, 1.0], colorHub: vvtColor });
            } else {
                // OHV pushrod rocker shaft on head
                const rD = deckDist + 0.22;
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, rD * cosA, rD * sinA, 0, 0, Math.PI * 0.5, 0.036, blockW * 0.94, 0.036), C_BOLT, [0.7, 54]);
            }
        }
        // Ponte dianteira de refrigeração no vale em V + tubo termóstato
        const vCrossX = -halfLenX - 0.06;
        const vCrossY = deckDist * 0.76;
        this.addPipe(this.staticOpaque, [[vCrossX, vCrossY, -0.44], [vCrossX, vCrossY + 0.04, 0], [vCrossX, vCrossY, 0.44]], 0.042, C_PIPE, [0.78, 60]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(vCrossX - 0.08, vCrossY + 0.05, 0, 0, 0, Math.PI * 0.5, 0.068, 0.14, 0.068), C_HEAD, [0.55, 38]);
        if (!is2Stroke && !isFreevalve && camMode === 'OHV') {
            const valleyCamY = 0.26;
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, valleyCamY, 0, 0, 0, Math.PI * 0.5, 0.055, blockW * 1.02, 0.055), C_CRANK, [0.65, 52]);
            this.dynamicRotors.push({ type: 'pulley', cx: -halfLenX - 0.24, cy: valleyCamY, cz: 0, r: 0.20, thick: 0.075, speedMult: this.config.ciclo === '2T' ? 1.0 : 0.5, colorRim: [0.36, 0.41, 0.48, 1.0], colorHub: [0.72, 0.48, 0.26, 1.0] });
        }
        // Bobinas/injetores + cames + varetas OHV + capas de mancal em cada cilindro
        for (const c of cylSpecs) {
            if (!is2Stroke && !isFreevalve) {
                if (camMode === 'OHV') {
                    this.dynamicCams.push({ x: c.x, y: 0.26, z: 0, phase: -c.fireAt * 0.5 - 0.5 * Math.PI });
                    const pTopD = deckDist + 0.20;
                    this.addPipe(this.staticOpaque, [[c.x, 0.26, 0], [c.x, pTopD * Math.cos(c.angle), pTopD * Math.sin(c.angle)]], 0.020, C_PIPE, [0.75, 58]);
                } else if (camMode === 'DOHC') {
                    const camD = deckDist + 0.20;
                    const bAng = c.bank * baseBankAng;
                    const bCos = Math.cos(bAng), bSin = Math.sin(bAng);
                    this.dynamicCams.push({ x: c.x, y: camD * bCos - (-0.11) * bSin, z: camD * bSin + (-0.11) * bCos, phase: -c.fireAt * 0.5 - 0.25 * Math.PI });
                    this.dynamicCams.push({ x: c.x, y: camD * bCos - (0.11) * bSin, z: camD * bSin + (0.11) * bCos, phase: -c.fireAt * 0.5 - 0.75 * Math.PI });
                } else {
                    const camD = deckDist + 0.20;
                    const bAng = c.bank * baseBankAng;
                    this.dynamicCams.push({ x: c.x, y: camD * Math.cos(bAng), z: camD * Math.sin(bAng), phase: -c.fireAt * 0.5 - 0.5 * Math.PI });
                }
            }
            this.addCoilPackAndDetails(c.x, deckDist + 0.43, 0, c.angle, isDiesel);
        }

        const camD = deckDist + 0.20;
        const camY = camD * Math.cos(baseBankAng);
        const camZ = camD * Math.sin(baseBankAng);
        const tx = -halfLenX - 0.24;
        if (is2Stroke || isFreevalve) {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(-halfLenX * 0.60, 0.34, 0.34, 0, 0, Math.PI * 0.5, 0.14, 0.28, 0.14), C_ALT, [0.6, 48]);
            this.dynamicRotors.push({ type: 'pulley', cx: tx, cy: 0.34, cz: 0.34, r: 0.11, thick: 0.07, speedMult: 1.8, colorRim: [0.46, 0.50, 0.56, 1.0], colorHub: [0.76, 0.80, 0.86, 1.0] });
            this.addTimingDrive([
                [tx, -0.25, 0],
                [tx, 0, -0.24],
                [tx, 0.34, 0.34],
                [tx, 0, 0.24],
                [tx, -0.25, 0]
            ], 0.026, C_BELT, [0.15, 10]);
        } else if (camMode === 'OHV') {
            this.addTimingDrive([
                [tx, -0.25, 0],
                [tx, 0, -0.22],
                [tx, 0.26, -0.18],
                [tx, 0.44, 0],
                [tx, 0.26, 0.18],
                [tx, 0, 0.22],
                [tx, -0.25, 0]
            ], 0.028, C_BELT, [0.15, 10]);
        } else {
            this.addTimingDrive([
                [tx, -0.25, 0],
                [tx, 0, -0.24],
                [tx, camY, -camZ - 0.18],
                [tx, camY + 0.20, -camZ],
                [tx, camY + 0.20, camZ],
                [tx, camY, camZ + 0.18],
                [tx, 0, 0.24],
                [tx, -0.25, 0]
            ], 0.028, C_BELT, [0.15, 10]);
        }

        const exhD = deckDist + 0.10;
        this.setInspectMeta(inspectMetas.exhaust);
        const exhY = exhD * Math.cos(baseBankAng) - 0.22;
        const exhZOut = exhD * Math.sin(baseBankAng) + 0.66;
        for (const c of cylSpecs) {
            const s = c.bank;
            const portY = (deckDist + 0.12) * Math.cos(c.angle);
            const portZ = (deckDist + 0.12) * Math.sin(c.angle) + s * (bankZWidth * 0.42);
            this.addPipe(this.staticOpaque, [
                [c.x, portY, portZ],
                [c.x, exhY + 0.05, s * (exhZOut - 0.10)],
                [c.x, exhY - 0.18, s * exhZOut]
            ], 0.062 * boreScale, C_EXHAUST, [0.4, 28]);
        }
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, exhY - 0.20, -exhZOut, 0, 0, Math.PI * 0.5, 0.105, halfLenX * 1.9, 0.105), C_EXHAUST, [0.4, 28]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, exhY - 0.20,  exhZOut, 0, 0, Math.PI * 0.5, 0.105, halfLenX * 1.9, 0.105), C_EXHAUST, [0.4, 28]);
        exhaustAnchors = [[halfLenX * 0.94, exhY - 0.20, -exhZOut], [halfLenX * 0.94, exhY - 0.20, exhZOut]];

        const valleyY = deckDist * 0.85 + 0.16;
        this.setInspectMeta(inspectMetas.intake);
        const plenumW = halfLenX * 1.82;
        for (const c of cylSpecs) {
            const portY = (deckDist + 0.08) * Math.cos(c.angle);
            const portZ = (deckDist + 0.08) * Math.sin(c.angle) - c.bank * (bankZWidth * 0.35);
            if (is2Stroke) {
                this.addReedValveCage(c.x, portY + 0.02, portZ, 'v', boreScale, c.angle);
            }
            this.addPipe(this.staticOpaque, [[c.x, valleyY, 0], [c.x, portY, portZ]], 0.064 * boreScale, C_RUNNER, intApp.rSpec);
        }
        if (isCarb) {
            // Carburadores & linha de latão no vale central
            const carbCount = Math.max(1, Math.min(4, Math.round(cylSpecs.length / 2)));
            const carbSpan = plenumW * 0.65;
            for (let ci = 0; ci < carbCount; ci++) {
                const cxCarb = carbCount === 1 ? 0 : -carbSpan * 0.5 + (ci / (carbCount - 1)) * carbSpan;
                this.addCarburetorUnit(cxCarb, valleyY + 0.08, 0, 0.95 * boreScale, 0);
            }
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, valleyY + 0.12, 0.14, 0, 0, Math.PI * 0.5, 0.018, plenumW * 0.88, 0.018), C_BRASS, [0.80, 62]);
        } else {
            // Rampas de injeção no vale central
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, valleyY + 0.06, -0.32, 0, 0, Math.PI * 0.5, 0.036, plenumW * 0.94, 0.036), C_RAIL, [0.65, 52]);
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, valleyY + 0.06,  0.32, 0, 0, Math.PI * 0.5, 0.036, plenumW * 0.94, 0.036), C_RAIL, [0.65, 52]);
        }

        if (adm === 'Atmosférico') {
            this.addValleyIntakeAssembly({ halfLenX, topY: valleyY + 0.14, plenumW, cylSpecs, isBoosted: false, intType, app: intApp, boreScale });
        } else if (adm === 'Turbo') {
            this.addValleyIntakeAssembly({ halfLenX, topY: valleyY + 0.14, plenumW, cylSpecs, isBoosted: true, intType, app: intApp, boreScale });
            const t = this.addTurboUnit(0, exhY - 0.20, -exhZOut - 0.42, 1.05, -1);
            exhaustAnchors = [
                [t.downpipeOut[0], t.downpipeOut[1], -exhZOut - 0.42],
                [halfLenX * 0.94, exhY - 0.20, exhZOut]
            ];
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.06, 0, 0.24, 0.74, 1.45);
            this.addCoolerPipe([t.compOut, [icX + 0.35, 0.20, -exhZOut - 0.35], [icX, 0.15, -0.68]], 0.078, C_PIPE, [0.62, 52], [0, 1]);
            this.addCoolerPipe([[icX, 0.15, 0.68], [icX + 0.32, valleyY + 0.14, 0.40], [-halfLenX * 0.90, valleyY + 0.14, 0]], 0.082, C_PIPE, [0.62, 52], [0, 1]);
        } else if (adm === 'Supercompressor') {
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, valleyY + 0.06, 0, 0, 0, 0, Math.max(halfLenX * 1.62, 1.25), 0.16, 0.56), intApp.col, intApp.spec);
            this.addSuperchargerUnit(0, valleyY + 0.30, 0, halfLenX * 1.55, 0.62, -halfLenX - 0.24, intApp, intType);
            this.addPipe(this.staticOpaque, [[halfLenX * 0.78, valleyY + 0.30, 0], [halfLenX + 0.30, valleyY + 0.30, 0]], 0.11, C_PIPE, [0.62, 52], [0]);
            if (intType === 'Cold Air Intake') {
                this.addPart(this.staticTrans, 'bevelBox', this.matTRS(halfLenX + 0.52, valleyY + 0.30, 0, 0, 0, 0, 0.54, 0.54, 0.54), intApp.col, intApp.spec);
            }
            this.addConeFilter(halfLenX + 0.52, valleyY + 0.30, 0, 1);
        } else if (adm === 'Biturbo') {
            this.addValleyIntakeAssembly({ halfLenX, topY: valleyY + 0.14, plenumW, cylSpecs, isBoosted: true, intType, app: intApp, boreScale });
            const isSeq = turboCfg === 'Sequencial';
            const tL = this.addTurboUnit(-0.1, exhY - 0.20, -exhZOut - 0.40, isSeq ? 0.80 : 0.96, -1, isSeq ? 'primary' : 'all');
            const tR = this.addTurboUnit(-0.1, exhY - 0.20,  exhZOut + 0.40, isSeq ? 1.15 : 0.96,  1, isSeq ? 'secondary' : 'all');
            exhaustAnchors = [tL.downpipeOut, tR.downpipeOut];
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.06, 0, 0.24, 0.76, 1.55);
            if (isSeq) {
                this.addSequentialCrossover(tL.turbOut, tR.chra, -0.28, 0.056);
            }
            this.addCoolerPipe([tL.compOut, [icX + 0.30, 0.18, -exhZOut - 0.2], [icX, 0.15, -0.72]], 0.07, C_PIPE, [0.62, 52], [0, 1]);
            this.addCoolerPipe([tR.compOut, [icX + 0.30, 0.18,  exhZOut + 0.2], [icX, 0.15,  0.72]], 0.07, C_PIPE, [0.62, 52], [0, 1]);
            this.addCoolerPipe([[icX, 0.30, 0], [-halfLenX * 0.90, valleyY + 0.14, 0]], 0.085, C_PIPE, [0.62, 52], [0]);
        } else if (adm === 'Quad Turbo') {
            this.addValleyIntakeAssembly({ halfLenX, topY: valleyY + 0.14, plenumW, cylSpecs, isBoosted: true, intType, app: intApp, boreScale });
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.06, 0, 0.26, 0.80, 1.62);
            const isSeq = turboCfg === 'Sequencial';
            const qPos = [-halfLenX * 0.46, halfLenX * 0.46];
            const lPair = [], rPair = [];
            for (let qi = 0; qi < 2; qi++) {
                const qx = qPos[qi];
                const stg = isSeq ? (qi === 0 ? 'primary' : 'secondary') : 'all';
                const qScale = isSeq ? (qi === 0 ? 0.64 : 0.90) : 0.76;
                const tL = this.addTurboUnit(qx, exhY - 0.20, -exhZOut - 0.40, qScale, -1, stg);
                const tR = this.addTurboUnit(qx, exhY - 0.20,  exhZOut + 0.40, qScale,  1, stg);
                lPair.push(tL); rPair.push(tR);
                this.addCoolerPipe([tL.compOut, [icX + 0.32, 0.18, -exhZOut - 0.22], [icX, 0.15, -0.74]], 0.052, C_PIPE, [0.62, 52], [0, 1]);
                this.addCoolerPipe([tR.compOut, [icX + 0.32, 0.18,  exhZOut + 0.22], [icX, 0.15,  0.74]], 0.052, C_PIPE, [0.62, 52], [0, 1]);
            }
            exhaustAnchors = [lPair[1].downpipeOut, rPair[1].downpipeOut];
            if (isSeq) {
                this.addSequentialCrossover(lPair[0].turbOut, lPair[1].chra, -0.10, 0.044);
                this.addSequentialCrossover(rPair[0].turbOut, rPair[1].chra, -0.10, 0.044);
            }
            this.addCoolerPipe([[icX, 0.30, 0], [-halfLenX * 0.90, valleyY + 0.14, 0]], 0.088, C_PIPE, [0.62, 52], [0]);
        } else {
            const vPort = this.addValleySuperchargerCollector(halfLenX, valleyY + 0.06, intApp, turboCfg !== 'Compound');
            this.addSuperchargerUnit(0, valleyY + 0.30, 0, halfLenX * 1.55, 0.62, -halfLenX - 0.24, intApp, intType);
            const t = this.addTurboUnit(0, exhY - 0.20, -exhZOut - 0.40, 0.98, -1);
            exhaustAnchors = [
                t.downpipeOut,
                [halfLenX * 0.94, exhY - 0.20, exhZOut]
            ];
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.06, 0, 0.24, 0.74, 1.45);
            this.addCoolerPipe([t.compOut, [icX + 0.35, 0.20, -exhZOut - 0.3], [icX, 0.15, -0.68]], 0.072, C_PIPE, [0.62, 52], [0, 1]);
            this.addTwinchargeChargePiping({
                icOut: [icX, 0.15, 0.68],
                scY: valleyY + 0.30,
                scZ: 0,
                scFeedX: halfLenX * 0.775,
                plenumEntry: vPort,
                halfLenX,
                routeZ: 0.78,
                turboCfg,
                C_PIPE
            });
        }
    } else {
        // Motor Wankel Rotativo CAD (1 a 4 rotores epitrocoidais com geometria estanque)
        const nRotors = Math.max(1, Math.min(4, n));
        const sizeScale = Math.max(0.75, Math.min(1.26, ((this.config.bore || 86) + (this.config.stroke || 86)) / 172.0));
        const isPeripheralPort = this.config.camshaft === 'Peripheral Port';
        const isSixPort = parseInt(String(this.config.numValvulas), 10) === 6;
        const wLayout = this.buildWankelMeshes({
            nRotors,
            wScale: sizeScale,
            porting: this.config.camshaft || 'Side Port',
            portCount: isSixPort ? 6 : 4,
            sealType: vType || 'Aço 2mm OEM',
        });
        const wScale = wLayout.wScale;
        const detailKey: MeshDetail = appState.isPerfEnabled() ? 'lo' : 'hi';
        const wSet = this.wankel?.[detailKey];
        const { R: rotorR, mm } = wLayout;
        const housingW = wLayout.housingW;
        const pitchX = wLayout.pitchX;
        const stackW = wLayout.stackW;
        halfLenX = wLayout.halfLenX;
        maxSpanZ = wLayout.R + wLayout.e + wLayout.wallT + 0.16 * wScale;
        const startRx = wLayout.rotors[0].x;

        // Ferro dianteiro, intermédios e traseiro + carcaças epitrocoidais + pernos de tensão + carretos fixos 34T
        this.setInspectMeta(inspectMetas.block);
        const addWankelMesh = (
            target: ScenePart[],
            mesh: MeshBuffer | null | undefined,
            model: Float32Array,
            color: Color4,
            spec: Spec2,
            hoverBoxes?: Float32Array[]
        ) => {
            if (!mesh) return;
            target.push({
                type: 'bevelBox',
                model,
                mesh,
                color,
                spec,
                hoverBoxes,
                meta: this.currentInspectMeta ?? undefined,
            });
        };

        const ironOuterBox = (cx: number) => [
            this.matTRS(cx, 0, 0, 0, 0, 0, wLayout.ironW, 2 * (wLayout.R + wLayout.e + wLayout.wallT), 2 * (wLayout.R - wLayout.e + wLayout.wallT)),
        ];
        for (let i = 0; i < wLayout.irons.length; i++) {
            const span = wLayout.irons[i];
            const px = (span.x0 + span.x1) * 0.5;
            const isEnd = i === 0 || i === wLayout.irons.length - 1;
            // As placas laterais da Mazda são de ferro fundido, mesmo com carcaças de alumínio
            const ironColor: Color4 = matOpt === 'Alumínio' ? [0.24, 0.26, 0.30, 1.0] : isEnd ? C_HEAD : C_BLOCK;
            addWankelMesh(this.staticTrans, wSet?.iron.iron, this.matTRS(px, 0, 0, 0, 0, 0, 1, 1, 1), ironColor, BLK_SPEC, ironOuterBox(px));
        }
        addWankelMesh(this.staticTrans, wSet?.iron.cover, this.matTRS(0, 0, 0, 0, 0, 0, 1, 1, 1), C_BLOCK, BLK_SPEC);
        // Pernos de tensão perimetrais, apertados por trás e roscados na placa dianteira
        addWankelMesh(this.staticOpaque, wSet?.iron.bolts, this.matTRS(0, 0, 0, 0, 0, 0, 1, 1, 1), C_BOLT, [0.80, 64]);

        const wSealColor: Color4 =
            vType === 'Cerâmica Carbono'
                ? [0.14, 0.16, 0.20, 1.0]
                : vType === 'Aço Nitretado 3mm'
                  ? [0.82, 0.64, 0.26, 1.0]
                  : [0.88, 0.91, 0.96, 1.0];

        const [leadBootY, leadBootZ] = epitrochoidOffset(
            wLayout.leadingPlug.theta,
            wLayout.R,
            wLayout.e,
            wLayout.wallT + 0.21 * wScale
        );
        const [trailBootY, trailBootZ] = epitrochoidOffset(
            wLayout.trailingPlug.theta,
            wLayout.R,
            wLayout.e,
            wLayout.wallT + 0.21 * wScale
        );

        for (const rSpec of wLayout.rotors) {
            const rx = rSpec.x;
            const idMat = this.matTRS(rx, 0, 0, 0, 0, 0, 1, 1, 1);
            const hBox = [
                this.matTRS(rx, 0, 0, 0, 0, 0, housingW, 2 * (wLayout.R + wLayout.e + wLayout.wallT), 2 * (wLayout.R - wLayout.e + wLayout.wallT)),
            ];
            // Carcaça epitrocoidal e camisa Nikasil em corte translúcido (tal como bloco/camisas dos pistões)
            addWankelMesh(this.staticTrans, wSet?.housing.housing, idMat, C_BLOCK, BLK_SPEC, hBox);
            addWankelMesh(this.staticTrans, wSet?.housing.liner, idMat, [0.62, 0.66, 0.72, 1.0], [0.76, 62]);
            // Colares de escape/admissão, bosses das velas e velas Leading/Trailing perpendiculares à cintura +Z
            addWankelMesh(this.staticOpaque, wSet?.housing.bosses, idMat, C_BLOCK, BLK_SPEC);
            addWankelMesh(this.staticOpaque, wSet?.housing.plugShell, idMat, C_BOLT, [0.78, 60]);
            addWankelMesh(this.staticOpaque, wSet?.housing.plugCeramic, idMat, [0.88, 0.90, 0.94, 1.0], [0.62, 46]);
            // Carreto estacionário fixo 34T (encaixa com o carreto interno 51T do rotor, razão exata 3:2)
            addWankelMesh(
                this.staticOpaque,
                wSet?.iron.stationaryGear,
                this.matTRS(rx - housingW * 0.405, 0, 0, 0, 0, 0, 1, 1, 1),
                [0.60, 0.63, 0.68, 1.0],
                [0.74, 58]
            );
            // Janelas laterais de admissão (kidney ports) refletindo o porting selecionado
            if (wSet?.iron.sidePorts) {
                for (const side of [-1, 1]) {
                    addWankelMesh(
                        this.staticOpaque,
                        wSet.iron.sidePorts,
                        this.matTRS(rx + side * (housingW * 0.5 + 0.011 * wScale), 0, 0, 0, 0, 0, 1, 1, 1),
                        [0.09, 0.11, 0.15, 1.0],
                        [0.32, 20]
                    );
                }
            }
            // Cabos HT das velas Leading & Trailing até à régua de ignição superior
            this.addPipe(
                this.staticOpaque,
                [[rx, leadBootY, leadBootZ - 6 * mm], [rx, leadBootY, leadBootZ + 24 * mm], [rx - 9 * mm, 60 * mm, leadBootZ + 34 * mm], [rx - 9 * mm, 152 * mm, 84 * mm]],
                3.6 * mm,
                [0.16, 0.18, 0.22, 1.0],
                [0.24, 18]
            );
            this.addPipe(
                this.staticOpaque,
                [[rx, trailBootY, trailBootZ - 6 * mm], [rx, trailBootY, trailBootZ + 18 * mm], [rx + 9 * mm, 80 * mm, trailBootZ + 24 * mm], [rx + 9 * mm, 152 * mm, 84 * mm]],
                3.6 * mm,
                [0.10, 0.30, 0.66, 1.0],
                [0.26, 20]
            );

            this.dynamicWankel.push({
                x: rx,
                phase: rSpec.phase,
                ecc: wLayout.e,
                R: wLayout.R,
                rotorR: wLayout.R - 0.008 * wScale,
                flankBulge: wLayout.rotorFlankBulge,
                rotorW: wLayout.rotorW,
                cRotor: pMatOpt === 'Alumínio' ? [0.50, 0.51, 0.53, 1.0] : C_PISTON,
                cRecess: [0.10, 0.11, 0.13, 1.0],
                cSeal: wSealColor,
                cSideSeal: [0.58, 0.62, 0.68, 1.0],
                cGear: [0.52, 0.55, 0.60, 1.0],
                cShaft: C_CRANK,
                leadPlug: wLayout.leadingPlug,
                trailPlug: wLayout.trailingPlug,
            });
        }

        // Cárter de chapa preta na base plana, bobinas, filtro de óleo no topo e bocal de enchimento
        const sumpY = wLayout.sumpY;
        const panDepth = 78 * mm;
        this.sumpY = sumpY - panDepth;
        const C_PAN: Color4 = [0.07, 0.08, 0.09, 1.0];
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, sumpY - 3 * mm, 0, 0, 0, 0, stackW * 1.01, 6 * mm, 318 * mm), C_PAN, [0.44, 34]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, sumpY - 18 * mm, 0, 0, 0, 0, stackW * 0.94, 30 * mm, 262 * mm), C_PAN, [0.44, 34]);
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(stackW * 0.14, sumpY - panDepth * 0.62, 0, 0, 0, 0, stackW * 0.62, panDepth * 0.76, 236 * mm), C_PAN, [0.44, 34]);
        this.addPart(this.staticOpaque, 'hex', this.matTRS(stackW * 0.3, sumpY - panDepth * 0.7, 122 * mm, Math.PI * 0.5, 0, 0, 9 * mm, 12 * mm, 9 * mm), C_BOLT, [0.74, 56]);
        const panBolts = 4 * nRotors + 2;
        for (let i = 0; i < panBolts; i++) {
            const bx = stackW * (((i + 0.5) / panBolts) - 0.5);
            for (const s of [-1, 1]) {
                this.addPart(this.staticOpaque, 'hex', this.matTRS(bx, sumpY - 8 * mm, s * 148 * mm, 0, 0, 0, 5.5 * mm, 6 * mm, 5.5 * mm), C_BOLT, [0.72, 54]);
            }
        }
        this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, 160 * mm, 84 * mm, 0, 0, 0, Math.max(pitchX * (nRotors - 1), 0) + 52 * mm, 26 * mm, 40 * mm), C_PAN, [0.4, 30]);
        for (const spec of wLayout.rotors) {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(spec.x, 134 * mm, 76 * mm, 0, 0, 0, 7 * mm, 32 * mm, 7 * mm), C_BOLT, [0.72, 54]);
        }
        const rearIronX = (stackW - wLayout.ironW) * 0.5;
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(rearIronX, 148 * mm, 78 * mm, 0, 0, 0, 24 * mm, 26 * mm, 24 * mm), C_BLOCK, BLK_SPEC);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(rearIronX, 196 * mm, 78 * mm, 0, 0, 0, 32 * mm, 74 * mm, 32 * mm), C_FILTER, [0.55, 44]);
        const fillX = wLayout.irons[Math.min(1, nRotors - 1)].x0 + wLayout.ironW * 0.5;
        this.addPipe(this.staticOpaque, [[fillX, 70 * mm, 122 * mm], [fillX, 112 * mm, 130 * mm], [fillX, 178 * mm, 138 * mm]], 13 * mm, C_PAN, [0.4, 30]);
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(fillX, 182 * mm, 139 * mm, 0.12, 0, 0, 20 * mm, 13 * mm, 20 * mm), C_PAN, [0.3, 20]);
        this.addStarterMotor(halfLenX * 0.56, -0.78 * rotorR, 1.52 * rotorR);
        if (adm !== 'Supercompressor' && adm !== 'Twincharge') {
            // Correia da bomba de água, movida pela polia da cambota
            this.setInspectMeta(inspectMetas.timing);
            const [py, pz] = wLayout.pump;
            const beltX = -halfLenX - 0.24;
            const pr = 42 * mm;
            this.dynamicRotors.push({
                type: 'pulley', cx: beltX, cy: py, cz: pz, r: pr, thick: 0.08, speedMult: 1.2,
                colorRim: C_PAN, colorHub: C_BOLT
            });
            this.addAccessoryBelt([
                [beltX, py, pz - pr], [beltX, 0, -0.27], [beltX, -0.19, -0.19], [beltX, -0.27, 0], [beltX, -0.19, 0.19],
                [beltX, 0, 0.27], [beltX, py, pz + pr], [beltX, py + pr * 0.7, pz + pr * 0.7], [beltX, py + pr, pz],
                [beltX, py + pr * 0.7, pz - pr * 0.7], [beltX, py, pz - pr]
            ], 0.018, C_BELT, [0.15, 10]);
        }

        // Coletores de escape (-Z inferior), runners de admissão ancorados nas flanges e rampa de injeção
        this.setInspectMeta(inspectMetas.exhaust);
        const [exhPortY, exhPortZ] = epitrochoidOffset(
            wLayout.exhaustPort.theta,
            wLayout.R,
            wLayout.e,
            wLayout.wallT + 0.07 * wScale
        );
        const [intPortY, intPortZ] = epitrochoidOffset(
            wLayout.intakePort.theta,
            wLayout.R,
            wLayout.e,
            wLayout.wallT + 0.075 * wScale
        );
        const exhY = exhPortY - 0.18 * wScale;
        const exhZ = exhPortZ - 0.28 * wScale;
        const intY = wLayout.R + wLayout.e + wLayout.wallT + 0.32 * wScale;
        const intZ = 0.20 * rotorR;
        const plenW = Math.max(0.85, stackW * 0.92);
        const rotorRunnersX = [];
        for (let rIdx = 0; rIdx < nRotors; rIdx++) {
            const rx = startRx + rIdx * pitchX;
            rotorRunnersX.push(rx);
            this.addPipe(this.staticOpaque, [[rx, exhPortY, exhPortZ], [rx, exhY, exhZ]], 20 * mm, C_EXHAUST, [0.4, 28]);
            if (isPeripheralPort) {
                this.addPipe(this.staticOpaque, [[rx, intPortY, intPortZ], [rx, intPortY + 14 * mm, intPortZ - 44 * mm], [rx, intY - 0.14 * wScale, intPortZ - 40 * mm], [rx, intY, intZ]], 21 * mm, C_RUNNER, intApp.rSpec);
            } else {
                // Cada câmara respira pelas duas placas: secundária na ponta, primária na intermédia
                for (const side of [-1, 1]) {
                    const portX = rx + side * (housingW * 0.5 + wLayout.ironW * 0.28);
                    this.addPipe(this.staticOpaque, [[portX, 52 * mm, -112 * mm], [portX, 62 * mm, -165 * mm], [rx + side * 24 * mm, 130 * mm, -168 * mm], [rx + side * 20 * mm, intY, intZ]], 15 * mm, C_RUNNER, intApp.rSpec);
                }
                if (isSixPort) {
                    this.addPipe(this.staticOpaque, [[rx + pitchX * 0.42, 84 * mm, -104 * mm], [rx + pitchX * 0.42, 98 * mm, -148 * mm], [rx, 160 * mm, -130 * mm], [rx, intY, intZ]], 10 * mm, C_RUNNER, intApp.rSpec);
                }
            }
            if (isCarb) {
                this.addCarburetorUnit(rx, 1.06 * rotorR, -0.58 * rotorR, 0.94 * wScale, -0.38);
            } else {
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(rx, 1.02 * rotorR, -0.58 * rotorR, -0.45, 0, 0, 0.030, 0.14, 0.030), C_BOLT, [0.6, 48]);
            }
        }
        this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, exhY, exhZ, 0, 0, Math.PI * 0.5, 0.12, plenW, 0.12), C_EXHAUST, [0.4, 28]);
        if (isCarb) {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, 1.06 * rotorR, -0.48 * rotorR, 0, 0, Math.PI * 0.5, 0.018, plenW, 0.018), C_BRASS, [0.80, 62]);
        } else {
            this.addPart(this.staticOpaque, 'cyl', this.matTRS(0, 1.04 * rotorR, -0.54 * rotorR, 0, 0, Math.PI * 0.5, 0.040, plenW, 0.040), C_RAIL, [0.65, 52]);
        }
        this.addPipe(this.staticOpaque, [[halfLenX * 0.88, exhY, exhZ], [halfLenX + 0.42, exhY - 0.12, exhZ]], 0.105, C_EXHAUST, [0.4, 28]);
        exhaustAnchors = [[halfLenX + 0.42, exhY - 0.12, exhZ]];

        if (adm === 'Atmosférico') {
            this.addSideIntakeAssembly({ halfLenX, py: intY, pz: intZ, plenumW: plenW, runnersX: rotorRunnersX, feedDirX: -1, isBoosted: false, intType, app: intApp, boreScale: sizeScale });
        } else if (adm === 'Turbo') {
            this.addSideIntakeAssembly({ halfLenX, py: intY, pz: intZ, plenumW: plenW, runnersX: rotorRunnersX, feedDirX: -1, isBoosted: true, intType, app: intApp, boreScale: sizeScale });
            const t = this.addTurboUnit(0, exhY, exhZ - 0.42, 1.08, -1);
            exhaustAnchors = [t.downpipeOut];
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.06, 0, 0.24, 0.74, 1.38);
            this.addCoolerPipe([t.compOut, [icX + 0.34, 0.16, exhZ - 0.35], [icX, 0.15, -0.62]], 0.078, C_PIPE, [0.62, 52], [0, 1]);
            this.addCoolerPipe([[icX, 0.15, 0.62], [icX + 0.32, intY, intZ], [-halfLenX * 0.90, intY, intZ]], 0.082, C_PIPE, [0.62, 52], [0, 1]);
        } else if (adm === 'Supercompressor') {
            const scLen = Math.max(0.95, plenW * 0.85);
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, intY, intZ, 0, 0, 0, Math.max(plenW, scLen * 1.04), 0.18, 0.38), intApp.col, intApp.spec);
            this.addSuperchargerUnit(0, intY + 0.24, intZ, scLen, 0.58, -halfLenX - 0.24, intApp, intType);
            this.addPipe(this.staticOpaque, [[scLen * 0.5, intY + 0.24, intZ], [halfLenX + 0.30, intY + 0.24, intZ]], 0.11, C_PIPE, [0.62, 52], [0]);
            if (intType === 'Cold Air Intake') {
                this.addPart(this.staticTrans, 'bevelBox', this.matTRS(halfLenX + 0.52, intY + 0.24, intZ, 0, 0, 0, 0.54, 0.54, 0.54), intApp.col, intApp.spec);
            }
            this.addConeFilter(halfLenX + 0.52, intY + 0.24, intZ, 1);
        } else if (adm === 'Biturbo') {
            this.addSideIntakeAssembly({ halfLenX, py: intY, pz: intZ, plenumW: plenW, runnersX: rotorRunnersX, feedDirX: -1, isBoosted: true, intType, app: intApp, boreScale: sizeScale });
            const isSeq = turboCfg === 'Sequencial';
            const t1 = this.addTurboUnit(-halfLenX * 0.40, exhY, exhZ - 0.42, isSeq ? 0.76 : 0.92, -1, isSeq ? 'primary' : 'all');
            const t2 = this.addTurboUnit( halfLenX * 0.40, exhY, exhZ - 0.42, isSeq ? 1.10 : 0.92, -1, isSeq ? 'secondary' : 'all');
            exhaustAnchors = [t2.downpipeOut];
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.06, 0, 0.24, 0.74, 1.42);
            if (isSeq) {
                this.addSequentialCrossover(t1.turbOut, t2.chra, -0.14, 0.052);
            }
            this.addCoolerPipe([t1.compOut, [icX + 0.34, 0.18, exhZ - 0.32], [icX, 0.15, -0.64]], 0.068, C_PIPE, [0.62, 52], [0, 1]);
            this.addCoolerPipe([t2.compOut, [t1.compOut[0], 0.30, exhZ - 0.52], [icX, 0.24, -0.64]], 0.064, C_PIPE, [0.62, 52], [0, 1]);
            this.addCoolerPipe([[icX, 0.15, 0.64], [icX + 0.32, intY, intZ], [-halfLenX * 0.90, intY, intZ]], 0.084, C_PIPE, [0.62, 52], [0, 1]);
        } else if (adm === 'Quad Turbo') {
            this.addSideIntakeAssembly({ halfLenX, py: intY, pz: intZ, plenumW: plenW, runnersX: rotorRunnersX, feedDirX: -1, isBoosted: true, intType, app: intApp, boreScale: sizeScale });
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.06, 0, 0.26, 0.78, 1.50);
            const isSeq = turboCfg === 'Sequencial';
            const qUnits = [];
            for (let qi = 0; qi < 4; qi++) {
                const qx = -0.66 * halfLenX + qi * (0.44 * halfLenX);
                const stg = isSeq ? (qi % 2 === 0 ? 'primary' : 'secondary') : 'all';
                const qScale = isSeq ? (qi % 2 === 0 ? 0.58 : 0.84) : 0.70;
                const qt = this.addTurboUnit(qx, exhY, exhZ - 0.42, qScale, -1, stg);
                qUnits.push(qt);
                this.addCoolerPipe([qt.compOut, [icX + 0.36, 0.14 + qi * 0.05, exhZ - 0.46], [icX, 0.14 + qi * 0.04, -0.66]], 0.048, C_PIPE, [0.62, 52], [0, 1]);
            }
            exhaustAnchors = [qUnits[3].downpipeOut];
            if (isSeq) {
                this.addSequentialCrossover(qUnits[0].turbOut, qUnits[1].chra, -0.10, 0.040);
                this.addSequentialCrossover(qUnits[2].turbOut, qUnits[3].chra, -0.10, 0.040);
            }
            this.addCoolerPipe([[icX, 0.15, 0.66], [icX + 0.32, intY, intZ], [-halfLenX * 0.90, intY, intZ]], 0.088, C_PIPE, [0.62, 52], [0, 1]);
        } else {
            const scLen = Math.max(0.95, plenW * 0.85);
            this.addPart(this.staticOpaque, 'bevelBox', this.matTRS(0, intY, intZ, 0, 0, 0, Math.max(plenW, scLen * 1.04), 0.18, 0.38), intApp.col, intApp.spec);
            const wPort: Vec3 = [-halfLenX * 0.54, intY, intZ + 0.26];
            if (turboCfg !== 'Compound') {
                this.addPart(this.staticOpaque, 'cyl', this.matTRS(wPort[0], wPort[1], wPort[2] - 0.04, Math.PI * 0.5, 0, 0, 0.11, 0.16, 0.11), intApp.accent, intApp.spec);
            }
            this.addSuperchargerUnit(0, intY + 0.24, intZ, scLen, 0.58, -halfLenX - 0.24, intApp, intType);
            const t = this.addTurboUnit(0.10, exhY, exhZ - 0.42, 1.0, -1);
            exhaustAnchors = [t.downpipeOut];
            const icX = -halfLenX - 1.18;
            this.addIntercooler(icX, 0.06, 0, 0.24, 0.74, 1.38);
            this.addCoolerPipe([t.compOut, [icX + 0.36, 0.18, exhZ - 0.38], [icX, 0.15, -0.62]], 0.072, C_PIPE, [0.62, 52], [0, 1]);
            this.addTwinchargeChargePiping({
                icOut: [icX, 0.15, 0.62],
                scY: intY + 0.24,
                scZ: intZ,
                scFeedX: scLen * 0.5,
                plenumEntry: wPort,
                halfLenX,
                routeZ: intZ + 0.44,
                turboCfg,
                C_PIPE
            });
        }
    }

    // Chapa frontal da distribuição + flange traseira da caixa + tubagem de respiro + cambota principal
    this.setInspectMeta(inspectMetas.timing);
    if (fmt !== 'WANKEL') {
        this.addPart(this.staticTrans, 'bevelBox', this.matTRS(-halfLenX - 0.11, (deckDist - crankR) * 0.36, 0, 0, 0, 0, 0.06, deckDist + crankR + 0.46, Math.max(cylR * 2.5, crankR * 2.5)), C_HEAD, [0.48, 36]);
    }
    this.setInspectMeta(inspectMetas.flywheel);
    this.addPart(this.staticOpaque, 'cyl', this.matTRS(halfLenX + 0.08, 0, 0, 0, 0, Math.PI * 0.5, 0.42, 0.06, 0.42), C_SUMP, [0.42, 30]);
    this.setInspectMeta(inspectMetas.crank);
    if (fmt === 'WANKEL') {
        // Veio excêntrico CAD é desenhado dinamicamente com os lóbulos exatos em renderFrame()
    } else {
        this.buildRotatingAssembly({ cyls: cylSpecs, cylR, crankR, rodLen, pistonH, halfLenX }, is2Stroke ? 0 : valvesCount);
    }
    const damperProfiles: Record<string, any> = {
        'Elastómero OEM':   { r: 0.28, thick: 0.105, rim: [0.30, 0.35, 0.42, 1.0], hub: [0.26, 0.44, 0.64, 1.0] },
        'Fluido Viscoso':   { r: 0.30, thick: 0.130, rim: [0.20, 0.23, 0.28, 1.0], hub: [0.76, 0.80, 0.86, 1.0] },
        'ATI Super Damper': { r: 0.29, thick: 0.120, rim: [0.15, 0.17, 0.21, 1.0], hub: [0.82, 0.64, 0.28, 1.0] },
        'Polia Sólida':     { r: 0.23, thick: 0.075, rim: [0.74, 0.78, 0.84, 1.0], hub: [0.72, 0.24, 0.24, 1.0] }
    };
    const dProf = damperProfiles[dmpType] || damperProfiles['Elastómero OEM'];
    const dWeight = Math.max(0.1, Math.min(2000.0, Number(this.config.damperWeight) || 3.2));
    const dWScale = Math.max(0.84, Math.min(1.85, 0.88 + Math.log1p(dWeight / 3.2) * 0.16));
    this.dynamicRotors.push({
        type: 'pulley',
        damperStyle: dmpType,
        cx: -halfLenX - 0.24 - (dWScale - 1.0) * 0.05, cy: 0, cz: 0,
        r: dProf.r * Math.min(1.42, 0.85 + dWScale * 0.15),
        thick: dProf.thick * dWScale, speedMult: 1.0,
        colorRim: dProf.rim,
        colorHub: dProf.hub
    });
    const flywheelProfiles: Record<string, any> = {
        'Monomassa Aço':       { r: 0.50, thick: 0.110, rim: [0.40, 0.44, 0.50, 1.0], hub: [0.68, 0.72, 0.78, 1.0] },
        'Dupla Massa':         { r: 0.52, thick: 0.170, rim: [0.32, 0.36, 0.42, 1.0], hub: [0.54, 0.58, 0.65, 1.0] },
        'Aligeirado Cromoly':  { r: 0.48, thick: 0.082, rim: [0.50, 0.56, 0.64, 1.0], hub: [0.74, 0.64, 0.34, 1.0] },
        'Alumínio Billet':     { r: 0.49, thick: 0.080, rim: [0.82, 0.86, 0.92, 1.0], hub: [0.66, 0.72, 0.78, 1.0] },
        'Carbono Multi-Disco': { r: 0.42, thick: 0.075, rim: [0.16, 0.18, 0.21, 1.0], hub: [0.78, 0.60, 0.24, 1.0] }
    };
    const fwProf = flywheelProfiles[fwType] || flywheelProfiles['Monomassa Aço'];
    this.dynamicRotors.push({
        type: 'flywheel',
        flywheelStyle: fwType,
        cx: halfLenX + 0.22, cy: 0, cz: 0,
        r: fwProf.r, thick: fwProf.thick, speedMult: 1.0,
        colorRim: fwProf.rim,
        colorHub: fwProf.hub
    });

    for (let ci = 0; ci < cylSpecs.length; ci++) {
        const c = cylSpecs[ci];
        const sinA = Math.sin(c.angle), cosA = Math.cos(c.angle);
        const latY = -sinA, latZ = cosA;
        this.dynamicCyls.push({
            x: c.x, zOff: c.zOff, angle: c.angle, phase: c.phase,
            fireShift: 0,
            cylR, crankR, rodLen, pistonH, deckDist,
            cPiston: C_PISTON, cRing: C_RING, cRod: C_ROD, cCrank: C_CRANK
        });
        if (!is2Stroke) {
            const xValOffs = valvesCount === 4 ? [-cylR * 0.30, cylR * 0.30] : [0];
            const vHeadScale = valvesCount === 4 ? 0.19 : 0.27;
            for (const xOff of xValOffs) {
                for (const sideSign of [-1, 1]) {
                    const latOff = sideSign * (cylR * 0.34);
                    if (!isFreevalve) {
                        const seatD = deckDist + 0.105;
                        const spRad = vType === 'Pneumático' ? 0.048 : 0.040;
                        this.addPart(
                            this.staticOpaque,
                            'cyl',
                            this.matTRS(c.x + xOff, seatD * cosA + latOff * latY, c.zOff + seatD * sinA + latOff * latZ, c.angle + sideSign * 0.10, 0, 0, spRad * 1.15, 0.012, spRad * 1.15),
                            C_CRANK,
                            [0.65, 52]
                        );
                        if (camMode !== 'DOHC') {
                            const rkD = deckDist + 0.232;
                            this.addPart(
                                this.staticOpaque,
                                'bevelBox',
                                this.matTRS(c.x + xOff, rkD * cosA + (latOff * 0.55) * latY, c.zOff + rkD * sinA + (latOff * 0.55) * latZ, c.angle, 0, 0, 0.032, 0.024, cylR * 0.42),
                                C_CRANK,
                                [0.65, 52]
                            );
                        }
                    }
                    const isIntakeValve = c.bank === 1 ? sideSign < 0 : sideSign > 0;
                    this.dynamicValves.push({
                        x: c.x + xOff, zOff: c.zOff, angle: c.angle,
                        phase: -c.fireAt * 0.5 - (isIntakeValve ? 0.75 * Math.PI : 0.25 * Math.PI),
                        deckDist, cylR, sideSign, vHeadScale,
                        vType, showSpring: !isFreevalve
                    });
                }
            }
        }
    }

    if (isFreevalve && cylSpecs.length) {
        const fvOffs = valvesCount === 4 ? [-cylR * 0.30, cylR * 0.30] : [0];
        this.addFreevalveBank(cylSpecs, fvOffs, deckDist, cylR, halfLenX);
    }

    if (viewMode === 'all') {
        const hybOn = this.config.hybridEnabled !== false;
        const hyb = this.config.hybridType || 'PHEV P2+P4';
        const emArch = this.config.emotorArch || 'PMSM Radial';
        const flyAnchorX = halfLenX + 0.22 + fwProf.thick * 0.5 + 0.04;
        let gbStartX = flyAnchorX;
        let gbInfo = null;
        const hvNodes = [];
        let xPackCenter = flyAnchorX;

        if (hybOn) {
            if (hyb === 'MHEV 48V') {
                const bsg = this.addEvMguUnit({ x: -halfLenX - 0.14, y: 0.58, z: 0.56, scale: 0.44, flipDir: 1, includeInverter: true, rotorIdx: 0, isCompactPancake: true });
                this.addPipe(this.staticOpaque, [[-halfLenX - 0.24, 0, 0], [bsg.x, bsg.y, bsg.z]], 0.030, [0.14, 0.16, 0.20, 1.0], [0.22, 16]);
                gbInfo = this.addGearboxModel(gbStartX, Math.max(0.56, fwProf.r * 1.14));
                if (bsg.hvPorts) hvNodes.push(bsg.hvPorts.hvInputPos);
            } else if (hyb === 'HEV Paralelo P2' || hyb === 'HEV Power-Split' || hyb === 'PHEV P2+P4' || hyb === 'Hypercar MGU-K+H') {
                const isSplit = hyb === 'HEV Power-Split';
                const isHyper = hyb === 'Hypercar MGU-K+H';
                const xP2 = flyAnchorX + 0.26;
                const p2 = this.addEvMguUnit({
                    x: xP2, y: 0, z: 0,
                    scale: isHyper ? 0.72 : 0.70, flipDir: 1, includeInverter: true, rotorIdx: 0,
                    isCompactPancake: true,
                    archOverride: emArch === 'In-Wheel Hub' ? 'PMSM Radial' : emArch
                });
                if (isSplit) {
                    this.addPart(this.staticTrans, 'cyl', this.matTRS(xP2 + 0.20, 0, 0, 0, 0, Math.PI * 0.5, 0.34, 0.22, 0.34), [0.56, 0.62, 0.70, 1.0], [0.60, 48]);
                }
                if (p2.hvPorts) hvNodes.push(p2.hvPorts.hvInputPos);
                gbStartX = xP2 + 0.28;
                gbInfo = this.addGearboxModel(gbStartX, Math.max(0.56, fwProf.r * 1.14));

                const mount = this.config.mount;
                if (hyb === 'PHEV P2+P4' && mount) {
                    const p4 = this.addEvMguUnit({ x: mount.axleX + mount.axleSide * 1.35, y: mount.axleY, z: 0, scale: 1.1, flipDir: 1, includeInverter: true, rotorIdx: 1, archOverride: emArch === 'In-Wheel Hub' ? 'PMSM Radial' : emArch });
                    if (p4.hvPorts) hvNodes.push(p4.hvPorts.hvInputPos);
                } else if (hyb === 'PHEV P2+P4') {
                    const xP4 = gbInfo.xTailEnd + 0.56;
                    if (emArch === 'In-Wheel Hub') {
                        this.addPart(this.staticOpaque, 'cyl', this.matTRS(xP4, -0.06, 0, Math.PI * 0.5, 0, 0, 0.042, 1.48, 0.042), [0.34, 0.38, 0.44, 1.0], [0.68, 52]);
                        const hL = this.addEvMguUnit({ x: xP4, y: -0.06, z: -0.74, scale: 0.72, flipDir: 1, includeInverter: true, rotorIdx: 1 });
                        const hR = this.addEvMguUnit({ x: xP4, y: -0.06, z: 0.74, scale: 0.72, flipDir: 1, includeInverter: true, rotorIdx: 2 });
                        if (hL.hvPorts) hvNodes.push(hL.hvPorts.hvInputPos);
                        if (hR.hvPorts) hvNodes.push(hR.hvPorts.hvInputPos);
                    } else {
                        const p4 = this.addEvMguUnit({ x: xP4, y: -0.06, z: 0, scale: 0.72, flipDir: 1, includeInverter: true, rotorIdx: 1, includeDiffAxle: true });
                        if (p4.hvPorts) hvNodes.push(p4.hvPorts.hvInputPos);
                    }
                } else if (isHyper) {
                    const mguH = this.addEvMguUnit({ x: -halfLenX * 0.15, y: 0.88, z: 0.74, scale: 0.38, flipDir: -1, includeInverter: false, rotorIdx: 1, archOverride: 'PMSM Radial' });
                    hvNodes.push([mguH.x, mguH.y + mguH.rStat * 1.06, mguH.z]);
                }
            } else {
                // EREV Série: Gerador acoplado ao volante + Motor elétrico de tração traseiro
                const xGen = flyAnchorX + 0.30;
                const gen = this.addEvMguUnit({ x: xGen, y: 0, z: 0, scale: 0.68, flipDir: -1, includeInverter: true, rotorIdx: 0, isCompactPancake: true });
                if (gen.hvPorts) hvNodes.push(gen.hvPorts.hvInputPos);
                const mount = this.config.mount;
                const xTrac = flyAnchorX + 2.25;
                const trac = mount
                    ? this.addEvMguUnit({ x: mount.axleX + mount.axleSide * 1.35, y: mount.axleY, z: 0, scale: 1.2, flipDir: 1, includeInverter: true, rotorIdx: 1 })
                    : this.addEvMguUnit({ x: xTrac, y: -0.06, z: 0, scale: 0.80, flipDir: 1, includeInverter: true, rotorIdx: 1, includeDiffAxle: emArch !== 'In-Wheel Hub' });
                if (trac.hvPorts) hvNodes.push(trac.hvPorts.hvInputPos);
                gbInfo = { xTailEnd: xTrac - 0.15 };
            }

            xPackCenter = gbStartX + (hyb === 'MHEV 48V' ? 1.55 : 0.68);
            this.setInspectMeta(inspectMetas.hybrid);
            const mp = this.config.mount?.pack;
            const small = hyb === 'MHEV 48V' ? 0.45 : 1;
            const pack = mp
                ? this.addHvBatteryPack(mp.x, mp.y, 0, mp.len * small, mp.width * small)
                : this.addHvBatteryPack(xPackCenter, -1.04, 0, hyb === 'MHEV 48V' ? 1.05 : 1.75, hyb === 'MHEV 48V' ? 0.85 : 1.18);
            for (let hi = 0; hi < hvNodes.length; hi++) {
                const srcHv = (hi % 2 === 0) ? pack.frontHv : pack.rearHv;
                this.routeHvConduit(srcHv, hvNodes[hi], 0.022);
            }
        } else {
            gbInfo = this.addGearboxModel(gbStartX, Math.max(0.56, fwProf.r * 1.14));
        }

        const { exType, exMuffler, tipsMode, exJunc, pipeR, st } = this.getExhaustParams();
        const supportsExhJunc = EXHAUST_JUNCTION_FORMATS.includes(fmt);
        const effExJunc = supportsExhJunc ? exJunc : 'Sem União';
        const isDualExhaust = exhaustAnchors.length >= 2;
        const yLine = -0.36;
        const lanesZ = isDualExhaust
            ? ((fmt === 'VR' && adm !== 'Biturbo' && adm !== 'Quad Turbo') ? [-0.88, -0.48] : [-0.66, 0.66])
            : [-0.64];
        const xMid = gbStartX + 0.28;
        const xCat = gbStartX + 0.82;
        const xJunc = (gbInfo ? gbInfo.xTailEnd : gbStartX + 1.8) + 0.22;
        this.tailEndX = gbInfo ? gbInfo.xTailEnd : gbStartX + 1.8;
        const tailX = this.config.mount?.tailX ?? 0;
        const xTip = Math.max(xJunc + 1.22, tailX);
        const xMuf = xTip - 0.64;
        const xStartPipe = [];
        const pathItems = [];
        for (let li = 0; li < lanesZ.length; li++) {
            const src = exhaustAnchors[li] || [halfLenX + 0.45, yLine, lanesZ[li]];
            const lz = lanesZ[li];
            const elbow = [Math.min(src[0] + 0.24, xMid - 0.22), yLine, lz];
            xStartPipe.push(src);
            pathItems.push({ lz, prefixPts: [src, elbow] });
        }
        this.setInspectMeta(inspectMetas.exhaust);
        const exhaust = { lanesZ, yLine, xStartPipe, xMid, xJunc, xCat, xMuf, xTip, pathItems, st, pipeR, exType, exMuffler, tipsMode, exJunc: effExJunc, placeCatBeforeJunc: true };
        if (tailX < 0) this.addRearExitExhaust(exhaust, halfLenX, -tailX);
        else this.addExhaustDownstreamSystem(exhaust);
        this.setInspectMeta(null);

        const xMinAll = -halfLenX - 1.25;
        const xMaxAll = hybOn ? Math.max(xTip + 0.42, xPackCenter + 1.25) : (xTip + 0.42);
        this.sceneCenterX = (xMinAll + xMaxAll) * 0.5;
        this.sceneAspect = 1.6;
        this.baseDist = Math.max(hybOn ? 8.4 : 7.8, (xMaxAll - xMinAll) * 1.06 + maxSpanZ * 1.20);
    } else {
        this.sceneCenterX = 0;
        // The intercooler sticks out at the front.
        this.sceneAspect = this.config.admissao === 'Atmosférico' ? 1.35 : 1.7;
        this.baseDist = Math.max(4.9, Math.hypot(halfLenX + 0.90, maxSpanZ) * 2.0 + 1.4);
    }
    this.ensureSceneEnv();
}

renderGL() {
    const gl = this.gl;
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
    if (!this.embedded) this.syncRenderFrameHover(viewProj);
    const lowPerf = appState.isPerfEnabled() ? 1.0 : 0.0;
    this.meshes = (lowPerf > 0.5 && this.loMeshes) ? this.loMeshes : (this.hiMeshes || this.meshes);
    gl.uniformMatrix4fv(this.loc.uViewProj, false, viewProj);
    gl.uniform1f(this.loc.uLowPerf, lowPerf);
    if (this.loc.uCinematic) gl.uniform1f(this.loc.uCinematic, cinematicOn);
    if (this.loc.uCadRealism) gl.uniform1f(this.loc.uCadRealism, cadRealism);
    if (this.loc.uExposure) gl.uniform1f(this.loc.uExposure, appState.getGarageExposureGain());
    gl.uniform3fv(this.loc.uCamPos, eye);
    this.resetUniformCache();

    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    if (!this._staticSorted && this.staticOpaque.length > 1) {
        this.staticOpaque.sort((a, b) => (a.type < b.type ? -1 : (a.type > b.type ? 1 : 0)));
        this._staticSorted = true;
    }

    for (const chain of this.timingChains) if (chain.moved) this.placeChain(chain);
    const fadeAlpha = this.updateCutaway(eye);
    this.drawPartListWithAssembly(this.solidParts);
    this.capOpenBank();

    this.drawEnv(eye, viewProj);

    const cutShow = this.isCutawayRender();
    const engineActive =
        this.hooks.isOn() ||
        this.hooks.getCurrentRpm() > 20 ||
        (this.assemblyAnimActive && this.assemblyProgress > 0.14 && this.assemblyProgress < 0.88);
    const dMetas = this.getInspectMetas();

    // Cambota
    const rot = this.rotating?.[lowPerf > 0.5 ? 'lo' : 'hi'];
    if (this.rotating && rot && this.dynamicCyls.length) {
        const crankM = this.matTRS(0, 0, 0, this.crankAngle, 0, 0, 1, 1, 1);
        this.drawDynamicItem(rot.crank.forged, null, crankM, C_CRANK_FORGED, [0.52, 40], dMetas.crank);
        this.drawDynamicItem(rot.crank.ground, null, crankM, C_CRANK_GROUND, [0.72, 60], dMetas.crank);
        if (lowPerf < 0.5) {
            this.drawDynamicItem(rot.crank.tungsten, null, crankM, [0.76, 0.58, 0.24, 1.0], [0.76, 60], dMetas.crank);
            this.drawDynamicItem(rot.crank.oilHoles, null, crankM, [0.04, 0.05, 0.06, 1.0], [0.12, 10], dMetas.crank);
        }
        const { mains, webs, crankR } = this.rotating.layout;
        for (const m of mains) {
            this.recordHoverProxy('cyl', this.matTRS((m.x0 + m.x1) * 0.5, 0, 0, 0, 0, Math.PI * 0.5, 0.11, m.x1 - m.x0, 0.11), dMetas.crank);
        }
        for (const w of webs) {
            this.recordHoverProxy('bevelBox', this.matTRS((w.x0 + w.x1) * 0.5, 0, 0, this.crankAngle + w.phases[0], 0, 0, w.x1 - w.x0, crankR * 2.7, crankR * 2.2), dMetas.crank);
        }
    }

    // Bielas e pistões
    for (const c of this.dynamicCyls) {
        if (!rot) break;
        const phi = this.crankAngle + c.phase;
        const yPin = c.crankR * Math.cos(phi);
        const zPin = c.crankR * Math.sin(phi);
        const uPin = c.crankR * Math.cos(phi - c.angle);
        const vPin = c.crankR * Math.sin(phi - c.angle);
        const uPis = uPin + Math.sqrt(Math.max(0.0001, c.rodLen * c.rodLen - vPin * vPin));

        const cosA = Math.cos(c.angle), sinA = Math.sin(c.angle);
        const phaseState = engineActive ? this.getCylState(c) : null;
        c._uPis = uPis;
        c._cosA = cosA;
        c._sinA = sinA;
        c._phaseState = phaseState;
        const yPis = uPis * cosA;
        const zPis = uPis * sinA;
        const zPinGlobal = c.zOff + zPin;
        const zPisGlobal = c.zOff + zPis;

        const rodAngle = Math.atan2(zPisGlobal - zPinGlobal, yPis - yPin);
        const rodM = this.matTRS(c.x, yPin, zPinGlobal, rodAngle, 0, 0, 1, 1, 1);
        this.drawDynamicItem(rot.rod.body, null, rodM, c.cRod, [0.66, 52], dMetas.conrod);
        this.drawDynamicItem(rot.rod.bronze, null, rodM, [0.80, 0.62, 0.28, 1.0], [0.76, 58], dMetas.conrod);

        const pisM = this.matTRS(c.x, yPis, zPisGlobal, c.angle, 0, 0, 1, 1, 1);
        this.drawDynamicItem(rot.piston.body, null, pisM, c.cPiston, [0.72, 58], dMetas.piston);
        this.drawDynamicItem(rot.piston.pin, null, pisM, [0.62, 0.66, 0.72, 1.0], [0.76, 60], dMetas.piston);
        this.drawDynamicItem(rot.piston.ring1, null, pisM, [0.92, 0.95, 0.98, 1.0], [0.86, 72], dMetas.piston);
        this.drawDynamicItem(rot.piston.ring3, null, pisM, [0.78, 0.56, 0.24, 1.0], [0.74, 56], dMetas.piston);
        if (lowPerf < 0.5) {
            this.drawDynamicItem(rot.rod.bolts, null, rodM, [0.84, 0.87, 0.92, 1.0], [0.82, 64], dMetas.conrod);
            this.drawDynamicItem(rot.piston.ring2, null, pisM, c.cRing, [0.42, 26], dMetas.piston);
            this.drawDynamicItem(rot.piston.coating, null, pisM, [0.16, 0.18, 0.22, 1.0], [0.28, 18], dMetas.piston);
        }

        const rodMidM = this.matTRS(c.x, (yPin + yPis) * 0.5, (zPinGlobal + zPisGlobal) * 0.5, rodAngle, 0, 0, this.rotating!.layout.rodW, c.rodLen + 0.2, 0.16);
        this.recordHoverProxy('bevelBox', rodMidM, dMetas.conrod);
        this.recordHoverProxy('cyl', this.matTRS(c.x, yPis, zPisGlobal, c.angle, 0, 0, c.cylR * 0.88, c.pistonH * 0.95, c.cylR * 0.88), dMetas.piston);
    }

    // Veio excêntrico CAD contínuo, rotores epitrocoidais Wankel, carretos internos 51T e selos
    const wSet = this.wankel?.[lowPerf > 0.5 ? 'lo' : 'hi'];
    if (this.wankel && wSet && this.dynamicWankel.length) {
        const shaftM = this.matTRS(0, 0, 0, this.crankAngle, 0, 0, 1, 1, 1);
        this.drawDynamicItem(wSet.shaft.forged, null, shaftM, C_CRANK_FORGED, [0.54, 42], dMetas.crank);
        this.drawDynamicItem(wSet.shaft.ground, null, shaftM, C_CRANK_GROUND, [0.76, 62], dMetas.crank);
        if (lowPerf < 0.5) {
            this.drawDynamicItem(wSet.shaft.oilHoles, null, shaftM, [0.04, 0.05, 0.06, 1.0], [0.12, 10], dMetas.crank);
        }
        const wl = this.wankel.layout;
        this.recordHoverProxy(
            'cyl',
            this.matTRS(0, 0, 0, 0, 0, Math.PI * 0.5, wl.mainR, wl.halfLenX * 2.1, wl.mainR),
            dMetas.crank
        );
    }
    for (const w of this.dynamicWankel) {
        if (!wSet) break;
        const phi = this.crankAngle + w.phase;
        const ey = w.ecc * Math.cos(phi);
        const ez = w.ecc * Math.sin(phi);
        const rotorSpin = phi / 3.0;
        const rotM = this.matSpinX(w.x, ey, ez, rotorSpin, 0, 0, 0, 1, 1, 1);

        this.drawDynamicItem(wSet.rotor.body, null, rotM, w.cRotor, [0.76, 62], dMetas.wankel);
        this.drawDynamicItem(wSet.rotor.recess, null, rotM, w.cRecess, [0.46, 34], dMetas.wankel);
        this.drawDynamicItem(wSet.rotor.gear, null, rotM, w.cGear, [0.78, 62], dMetas.wankel);
        this.drawDynamicItem(wSet.rotor.seals, null, rotM, w.cSeal, [0.72, 54], dMetas.wankel);
        if (lowPerf < 0.5) {
            this.drawDynamicItem(wSet.rotor.sideSeals, null, rotM, w.cSideSeal, [0.68, 52], dMetas.wankel);
        }
        this.recordHoverProxy(
            'cyl',
            this.matTRS(w.x, ey, ez, 0, 0, Math.PI * 0.5, w.rotorR * 0.72, w.rotorW, w.rotorR * 0.72),
            dMetas.wankel
        );
    }

    // Came rotativo interno + Válvulas animadas de admissão e escape
    const camMult = this.config.ciclo === '2T' ? 1.0 : 0.5;
    const isVvtCam =
        (this.config.valveType || 'Molas') === 'VVT' &&
        (this.config.formato || 'I') !== 'WANKEL' &&
        (this.config.ciclo || '4T') !== '2T' &&
        (this.config.camshaft || 'DOHC') !== 'Freevalve';
    const rpmNormVvt = Math.max(
        0,
        Math.min(
            1,
            (this.hooks.getCurrentRpm() - (this.hooks.getIdleRpm() || 850)) /
                Math.max(1000, (this.hooks.getMaxRpm() || 6500) - (this.hooks.getIdleRpm() || 850))
        )
    );
    const loadVvt = Math.max(0, Math.min(1, this.hooks.getThrottlePct() / 100));
    const vvtPhaseRad = isVvtCam
        ? 0.48 * Math.sin(Math.min(1, rpmNormVvt * 1.15) * Math.PI * 0.72) * (0.35 + 0.65 * loadVvt)
        : 0;
    const valveRev = this.getAssemblyReveal(0.14, 0.36);
    if (valveRev > 0.001) {
    const valveDrop = (1.0 - valveRev) * 0.95;
    const vtecRpm = vtecSwitchRpm({
        formato: this.config.formato || 'I',
        ciclo: this.config.ciclo || '4T',
        camshaft: this.config.camshaft || 'DOHC',
        valve_type: this.config.valveType || 'Molas',
        max_rpm: this.hooks.getMaxRpm() || 6500,
    });
    this.vtecEngaged = isVtecEngaged(
        this.hooks.getCurrentRpm(),
        vtecRpm,
        this.hooks.getThrottlePct() / 100,
        this.vtecEngaged
    );
    const vtecOn = this.vtecEngaged;
    const isVtecCam = vtecRpm !== null;
    for (const cam of this.dynamicCams) {
        const ang = this.crankAngle * camMult + cam.phase + vvtPhaseRad;
        if (isVtecCam) {
            // Dois lóbulos exteriores mais pequenos (baixas rotações / economia)
            const lowLobeL = this.matTRS(cam.x - 0.068, cam.y + valveDrop, cam.z, ang - Math.PI * 0.5, 0, 0, 0.036, 0.142, 0.142);
            const lowLobeR = this.matTRS(cam.x + 0.068, cam.y + valveDrop, cam.z, ang - Math.PI * 0.5, 0, 0, 0.036, 0.142, 0.142);
            this.drawDynamicItem(this.meshes.camLobe, 'camLobe', lowLobeL, [0.78, 0.82, 0.88, 1.0], [0.76, 62], dMetas.valvetrain);
            this.drawDynamicItem(this.meshes.camLobe, 'camLobe', lowLobeR, [0.78, 0.82, 0.88, 1.0], [0.76, 62], dMetas.valvetrain);
            // Lóbulo central maior de alta performance (VTEC high-cam)
            const hiLobeM = this.matTRS(cam.x, cam.y + valveDrop, cam.z, ang - Math.PI * 0.5, 0, 0, 0.048, 0.198, 0.198);
            const hiCol: Color4 = vtecOn ? [0.56, 0.44, 0.98, 1.0] : [0.42, 0.34, 0.84, 1.0];
            this.drawDynamicItem(this.meshes.camLobe, 'camLobe', hiLobeM, hiCol, [0.84, 68], dMetas.valvetrain);
            // Pino hidráulico de bloqueio que desliza sobre o lóbulo central ao ativar VTEC
            const pinX = vtecOn ? cam.x : cam.x - 0.072;
            const pinM = this.matTRS(pinX, cam.y + 0.145 + valveDrop, cam.z, 0, 0, Math.PI * 0.5, 0.014, vtecOn ? 0.165 : 0.095, 0.014);
            const pinCol: Color4 = vtecOn ? [0.95, 0.72, 0.16, 1.0] : [0.58, 0.62, 0.68, 1.0];
            this.drawDynamicItem(this.meshes.cyl, 'cyl', pinM, pinCol, [0.80, 64], dMetas.valvetrain);
        } else {
            const lobeM = this.matTRS(cam.x, cam.y + valveDrop, cam.z, ang - Math.PI * 0.5, 0, 0, 0.054, 0.165, 0.165);
            this.drawDynamicItem(this.meshes.camLobe, 'camLobe', lobeM, [0.78, 0.82, 0.88, 1.0], [0.76, 62], dMetas.valvetrain);
        }
    }
    for (const v of this.dynamicValves) {
        const camAng = this.crankAngle * camMult + v.phase + vvtPhaseRad;
        const maxLift = v.vType === 'VTEC' ? (vtecOn ? 0.108 : 0.062) : 0.085;
        const lift = Math.pow(Math.max(0, Math.sin(camAng)), 4) * maxLift;
        const axY = Math.cos(v.angle), axZ = Math.sin(v.angle);
        const latY = -axZ, latZ = axY;
        const latOff = v.sideSign * (v.cylR * 0.34);
        const tilt = v.angle + v.sideSign * 0.10;
        const dHead = v.deckDist + 0.035 - lift;
        const dStem = v.deckDist + 0.15 - lift;
        const vRadius = v.cylR * (v.vHeadScale || 0.22);
        const vHeadM = this.matTRS(v.x, dHead * axY + latOff * latY + valveDrop, v.zOff + dHead * axZ + latOff * latZ, tilt, 0, 0, vRadius, 0.022, vRadius);
        this.drawDynamicItem(this.meshes.cyl, 'cyl', vHeadM, [0.85, 0.88, 0.92, 1.0], [0.82, 68], dMetas.valvetrain);
        const vStemM = this.matTRS(v.x, dStem * axY + latOff * latY + valveDrop, v.zOff + dStem * axZ + latOff * latZ, tilt, 0, 0, 0.019, 0.22, 0.019);
        this.drawDynamicItem(this.meshes.cyl, 'cyl', vStemM, [0.72, 0.76, 0.82, 1.0], [0.75, 60], dMetas.valvetrain);
        if (v.showSpring) {
            const retD = v.deckDist + 0.21 - lift;
            const seatD = v.deckDist + 0.11;
            const spH = Math.max(0.024, retD - seatD);
            const spMidD = seatD + spH * 0.5;
            const spMeshType = v.vType === 'Pneumático' ? 'cyl' : 'spring';
            const spMesh = this.meshes[spMeshType];
            const spCol = v.vType === 'Pneumático'
                ? [0.62, 0.78, 0.86, 1.0]
                : (v.vType === 'Desmodrómico' ? [0.72, 0.56, 0.32, 1.0] : [0.78, 0.82, 0.88, 1.0]);
            const spRad = v.vType === 'Pneumático' ? 0.048 : 0.044;
            const spM = this.matTRS(v.x, spMidD * axY + latOff * latY + valveDrop, v.zOff + spMidD * axZ + latOff * latZ, tilt, 0, 0, spRad, spH, spRad);
            this.drawDynamicItem(spMesh, spMeshType, spM, spCol, [0.74, 58], dMetas.valvetrain);
            if (lowPerf < 0.5) {
                const retM = this.matTRS(v.x, retD * axY + latOff * latY + valveDrop, v.zOff + retD * axZ + latOff * latZ, tilt, 0, 0, spRad * 1.18, 0.016, spRad * 1.18);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', retM, [0.78, 0.82, 0.88, 1.0], [0.80, 64], dMetas.valvetrain);
            }
        }
    }
    }

    // Rodas/polias multi-raios e compressor 7 pás estáticos na posição e a rodar apenas num sentido em torno do eixo X
    const coreRotorRev = this.getAssemblyReveal(0.06, 0.34);
    const auxRotorRev = this.getAssemblyReveal(0.46, 0.80);
    for (const r of this.dynamicRotors) {
        const isCoreRotor = r.type === 'pulley' || r.type === 'flywheel' || r.type === 'clutchAssembly';
        if ((isCoreRotor ? coreRotorRev : auxRotorRev) <= 0.001) continue;
        const ang = r.angle !== undefined ? r.angle : this.crankAngle * r.speedMult;
        if (r.type === 'pulley') {
            const pMeta = r.damperStyle ? dMetas.damper : dMetas.timing;
            const rimM = this.matSpinX(r.cx, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r, r.thick, r.r);
            if (r.damperStyle) {
                const isFluid = r.damperStyle === 'Fluido Viscoso';
                this.drawDynamicItem(isFluid ? this.meshes.cyl : this.meshes.gear, isFluid ? 'cyl' : 'gear', rimM, r.colorRim, isFluid ? [0.78, 68] : [0.64, 52], pMeta);
                if (r.damperStyle === 'Elastómero OEM') {
                    const elastM = this.matSpinX(r.cx - r.thick * 0.28, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.72, r.thick * 0.56, r.r * 0.72);
                    this.drawDynamicItem(this.meshes.cyl, 'cyl', elastM, [0.09, 0.10, 0.12, 1.0], [0.15, 10], pMeta);
                } else if (isFluid) {
                    const sealRingM = this.matSpinX(r.cx - r.thick * 0.42, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.88, r.thick * 0.26, r.r * 0.88);
                    this.drawDynamicItem(this.meshes.cyl, 'cyl', sealRingM, [0.78, 0.82, 0.87, 1.0], [0.85, 72], pMeta);
                } else if (r.damperStyle === 'ATI Super Damper') {
                    if (lowPerf < 0.5) {
                        for (let b = 0; b < 6; b++) {
                            const ba = ang + (b * Math.PI * 2) / 6;
                            const bRad = r.r * 0.68;
                            const boltM = this.matSpinX(r.cx - r.thick * 0.52, r.cy + Math.cos(ba) * bRad, r.cz + Math.sin(ba) * bRad, ba, 0, 0, Math.PI * 0.5, 0.022, 0.028, 0.022);
                            this.drawDynamicItem(this.meshes.hex, 'hex', boltM, [0.86, 0.89, 0.94, 1.0], [0.84, 64], pMeta);
                        }
                    }
                } else if (r.damperStyle === 'Polia Sólida') {
                    for (let s = 0; s < 3; s++) {
                        const sa = ang + (s * Math.PI * 2) / 3;
                        const spM = this.matTRS(r.cx - r.thick * 0.44, r.cy + Math.cos(sa) * (r.r * 0.44), r.cz + Math.sin(sa) * (r.r * 0.44), sa, 0, 0, 0.024, r.r * 0.76, 0.032);
                        this.drawDynamicItem(this.meshes.box, 'box', spM, [0.20, 0.23, 0.28, 1.0], [0.55, 42], pMeta);
                    }
                }
                const hubM = this.matSpinX(r.cx - r.thick * 0.35, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.48, r.thick * 0.65, r.r * 0.48);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', hubM, r.colorHub, [0.76, 64], pMeta);
                const timingBarM = this.matTRS(r.cx - r.thick * 0.54, r.cy + Math.cos(ang) * (r.r * 0.40), r.cz + Math.sin(ang) * (r.r * 0.40), ang, 0, 0, 0.024, r.r * 0.74, 0.038);
                this.drawDynamicItem(this.meshes.box, 'box', timingBarM, r.colorHub, [0.72, 58], pMeta);
            } else {
                const phaserAng = isVvtCam ? ang + vvtPhaseRad : ang;
                this.drawDynamicItem(this.meshes.gear, 'gear', rimM, r.colorRim, [0.64, 52], pMeta);
                const hubM = this.matSpinX(r.cx - r.thick * 0.35, r.cy, r.cz, phaserAng, 0, 0, Math.PI * 0.5, r.r * 0.46, r.thick * 0.68, r.r * 0.46);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', hubM, r.colorHub, [0.76, 64], pMeta);
                const spStep = lowPerf > 0.5 ? 2 : 1;
                for (let sp = 0; sp < 4; sp += spStep) {
                    const sAng = phaserAng + sp * Math.PI * 0.5;
                    const spokeM = this.matTRS(r.cx - r.thick * 0.54, r.cy + Math.cos(sAng) * (r.r * 0.42), r.cz + Math.sin(sAng) * (r.r * 0.42), sAng, 0, 0, isVvtCam ? 0.032 : 0.024, r.r * 0.72, isVvtCam ? 0.044 : 0.036);
                    this.drawDynamicItem(this.meshes.box, 'box', spokeM, sp === 0 || isVvtCam ? r.colorHub : [0.56, 0.61, 0.68, 1.0], [0.74, 60], pMeta);
                }
                if (isVvtCam) {
                    // Marcador de fase do rotor interno hidráulico (avanço/atraso em tempo real face à polia)
                    const vvtMarkM = this.matTRS(r.cx - r.thick * 0.60, r.cy + Math.cos(phaserAng) * (r.r * 0.68), r.cz + Math.sin(phaserAng) * (r.r * 0.68), phaserAng, 0, 0, 0.034, 0.06, 0.052);
                    this.drawDynamicItem(this.meshes.box, 'box', vvtMarkM, [0.98, 0.80, 0.22, 1.0], [0.84, 68], pMeta);
                }
            }
            const pinMarkM = this.matTRS(r.cx - r.thick * 0.56, r.cy + Math.cos(ang) * (r.r * 0.74), r.cz + Math.sin(ang) * (r.r * 0.74), ang, 0, 0, 0.034, 0.055, 0.055);
            this.drawDynamicItem(this.meshes.box, 'box', pinMarkM, [0.92, 0.34, 0.24, 1.0], [0.7, 56], pMeta);
            const boltCenterM = this.matSpinX(r.cx - r.thick * 0.62, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.20, r.thick * 0.45, r.r * 0.20);
            this.drawDynamicItem(this.meshes.hex, 'hex', boltCenterM, [0.84, 0.87, 0.92, 1.0], [0.84, 68], pMeta);
        } else if (r.type === 'flywheel') {
            const fwS = r.flywheelStyle || 'Monomassa Aço';
            const ringM = this.matSpinX(r.cx, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r, r.thick, r.r);
            this.drawDynamicItem(this.meshes.cyl, 'cyl', ringM, r.colorRim, fwS === 'Carbono Multi-Disco' ? [0.24, 18] : [0.58, 48], dMetas.flywheel);
            const gDelta = this.crankAngle - (r.lastGearCrank !== undefined ? r.lastGearCrank : this.crankAngle);
            r.lastGearCrank = this.crankAngle;
            const gStep = gDelta >= 0 ? gDelta : 0;
            r.gearAngle = ((r.gearAngle || 0) + Math.min(0.11, gStep * (r.speedMult || 1))) % (Math.PI * 2);
            const teethRingM = this.matSpinX(r.cx - r.thick * 0.25, r.cy, r.cz, r.gearAngle, 0, 0, Math.PI * 0.5, r.r * 1.03, r.thick * 0.30, r.r * 1.03);
            this.drawDynamicItem(this.meshes.gear, 'gear', teethRingM, [0.56, 0.60, 0.66, 1.0], [0.72, 56], dMetas.flywheel);
            const frictionRingM = this.matSpinX(r.cx - r.thick * 0.38, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.78, r.thick * 0.18, r.r * 0.78);
            this.drawDynamicItem(this.meshes.cyl, 'cyl', frictionRingM, fwS === 'Alumínio Billet' ? [0.30, 0.34, 0.40, 1.0] : [0.22, 0.25, 0.30, 1.0], [0.42, 32], dMetas.flywheel);
            if (fwS === 'Dupla Massa') {
                const dmfCoreM = this.matSpinX(r.cx + r.thick * 0.04, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.86, r.thick * 0.46, r.r * 0.86);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', dmfCoreM, [0.12, 0.14, 0.18, 1.0], [0.22, 16], dMetas.flywheel);
                if (lowPerf < 0.5) {
                    for (let k = 0; k < 4; k++) {
                        const ka = ang + (k * Math.PI) / 2;
                        const sprM = this.matTRS(r.cx + r.thick * 0.48, r.cy + Math.cos(ka) * (r.r * 0.56), r.cz + Math.sin(ka) * (r.r * 0.56), ka, 0, 0, 0.025, r.r * 0.26, 0.065);
                        this.drawDynamicItem(this.meshes.box, 'box', sprM, [0.76, 0.56, 0.22, 1.0], [0.70, 54], dMetas.flywheel);
                    }
                }
            } else if (fwS === 'Aligeirado Cromoly') {
                if (lowPerf < 0.5) {
                    for (let k = 0; k < 4; k++) {
                        const ka = ang + (k * Math.PI) / 2;
                        const cutM = this.matTRS(r.cx + r.thick * 0.48, r.cy + Math.cos(ka) * (r.r * 0.56), r.cz + Math.sin(ka) * (r.r * 0.56), ka, 0, 0, 0.028, r.r * 0.34, 0.070);
                        this.drawDynamicItem(this.meshes.box, 'box', cutM, [0.16, 0.19, 0.24, 1.0], [0.35, 22], dMetas.flywheel);
                    }
                }
            } else if (fwS === 'Alumínio Billet') {
                for (let k = 0; k < 8; k++) {
                    const ka = ang + (k * Math.PI * 2) / 8;
                    const rPos = r.r * 0.72;
                    const rivM = this.matSpinX(r.cx + r.thick * 0.46, r.cy + Math.cos(ka) * rPos, r.cz + Math.sin(ka) * rPos, ka, 0, 0, Math.PI * 0.5, 0.026, 0.030, 0.026);
                    this.drawDynamicItem(this.meshes.hex, 'hex', rivM, [0.80, 0.62, 0.26, 1.0], [0.80, 62], dMetas.flywheel);
                }
            } else if (fwS === 'Carbono Multi-Disco') {
                const coverM = this.matSpinX(r.cx + r.thick * 0.42, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.84, r.thick * 0.42, r.r * 0.84);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', coverM, [0.78, 0.60, 0.24, 1.0], [0.80, 64], dMetas.flywheel);
            }
            const hexNutM = this.matSpinX(r.cx + r.thick * 0.56, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.18, r.thick * 0.42, r.r * 0.18);
            this.drawDynamicItem(this.meshes.hex, 'hex', hexNutM, [0.84, 0.87, 0.92, 1.0], [0.84, 66], dMetas.flywheel);
            const faceM = this.matSpinX(r.cx + r.thick * 0.32, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.78, r.thick * 0.55, r.r * 0.78);
            this.drawDynamicItem(this.meshes.cyl, 'cyl', faceM, r.colorHub, [0.72, 60], dMetas.flywheel);
            const bossM = this.matSpinX(r.cx + r.thick * 0.60, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.26, r.thick * 0.35, r.r * 0.26);
            this.drawDynamicItem(this.meshes.cyl, 'cyl', bossM, r.colorRim, [0.75, 62], dMetas.flywheel);
            const notchM = this.matTRS(r.cx + r.thick * 0.58, r.cy + Math.cos(ang) * (r.r * 0.48), r.cz + Math.sin(ang) * (r.r * 0.48), ang, 0, 0, 0.032, r.r * 0.56, 0.055);
            this.drawDynamicItem(this.meshes.box, 'box', notchM, [0.92, 0.34, 0.24, 1.0], [0.6, 48], dMetas.flywheel);
        } else if (r.type === 'impeller') {
            const noseM = this.matSpinX(r.cx - 0.02, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.26, 0.08, r.r * 0.26);
            this.drawDynamicItem(this.meshes.cone, 'cone', noseM, r.colorHub, [0.78, 64], dMetas.turbo);
            const wheelM = this.matSpinX(r.cx - 0.01, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r, 0.075, r.r);
            this.drawDynamicItem(this.meshes.impeller, 'impeller', wheelM, r.colorBlade, [0.86, 74], dMetas.turbo);
        } else if (r.type === 'clutchAssembly') {
            const cs = r.clutchStyle || 'Monodisco Orgânica';
            const cCount = Math.max(1, Math.min(6, Math.round(Number(r.clutchCount) || 1)));
            const st = this.shiftTracker;
            const shiftPulse = st.active ? Math.sin(Math.PI * st.progress) : 0;
            const hubLen = cCount >= 3 ? 0.20 + (cCount - 3) * 0.045 : cCount === 2 ? 0.22 : 0.20;
            const hubM = this.matSpinX(r.cx, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.32, hubLen, r.r * 0.32);
            this.drawDynamicItem(this.meshes.cyl, 'cyl', hubM, [0.76, 0.80, 0.86, 1.0], [0.78, 62], dMetas.gearbox);
            if (cCount >= 3) {
                // Pacote Multi-Embraiagem configurável (3 a 6 unidades independentes e acionamento sequencial)
                const span = 0.16 + (cCount - 3) * 0.042;
                const activePack = Math.max(0, (Math.max(1, st.toGear) - 1) % cCount);
                const multiPalette: [number, number, number, number][] = [
                    [0.84, 0.64, 0.24, 1.0],
                    [0.18, 0.72, 0.68, 1.0],
                    [0.74, 0.78, 0.86, 1.0],
                    [0.84, 0.44, 0.22, 1.0],
                    [0.32, 0.64, 0.90, 1.0],
                    [0.78, 0.28, 0.34, 1.0],
                ];
                for (let ci = 0; ci < cCount; ci++) {
                    const frac = cCount > 1 ? ci / (cCount - 1) - 0.5 : 0;
                    const axActuate = (ci === activePack ? 0.036 : -0.014) * shiftPulse;
                    const cxOff = r.cx + frac * span + axActuate;
                    const rad = r.r * (0.94 - ci * (0.38 / cCount));
                    const col = multiPalette[ci % multiPalette.length];
                    const plateM = this.matSpinX(cxOff, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, rad, 0.022, rad);
                    this.drawDynamicItem(this.meshes.cyl, 'cyl', plateM, col, [0.80, 62], dMetas.gearbox);
                    if (ci < cCount - 1) {
                        const sepX = r.cx + (frac + 0.5 / (cCount - 1)) * span;
                        const sepM = this.matSpinX(sepX, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.54, 0.010, r.r * 0.54);
                        this.drawDynamicItem(this.meshes.cyl, 'cyl', sepM, [0.24, 0.28, 0.34, 1.0], [0.55, 40], dMetas.gearbox);
                    }
                }
                for (let k = 0; k < 6; k++) {
                    const ka = ang + (k * Math.PI * 2) / 6;
                    const lugM = this.matTRS(r.cx, r.cy + Math.cos(ka) * (r.r * 0.90), r.cz + Math.sin(ka) * (r.r * 0.90), ka, 0, 0, span + 0.06, 0.042, 0.042);
                    this.drawDynamicItem(this.meshes.box, 'box', lugM, [0.90, 0.94, 0.98, 1.0], [0.84, 66], dMetas.gearbox);
                }
            } else if (cCount === 2) {
                // Dupla Embraiagem DCT (K1 exterior mudanças ímpares + K2 interior mudanças pares)
                const oddActive = st.toGear % 2 === 1;
                const k1Shift = (oddActive ? 0.044 : -0.022) * shiftPulse;
                const k2Shift = (oddActive ? -0.022 : 0.044) * shiftPulse;
                const k1M = this.matSpinX(r.cx - 0.055 + k1Shift, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.94, 0.036, r.r * 0.94);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', k1M, [0.84, 0.64, 0.24, 1.0], [0.82, 64], dMetas.gearbox);
                const centerPlateM = this.matSpinX(r.cx, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.86, 0.022, r.r * 0.86);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', centerPlateM, [0.72, 0.76, 0.84, 1.0], [0.78, 62], dMetas.gearbox);
                const k2M = this.matSpinX(r.cx + 0.055 + k2Shift, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.76, 0.036, r.r * 0.76);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', k2M, [0.18, 0.72, 0.68, 1.0], [0.78, 60], dMetas.gearbox);
                for (let k = 0; k < 6; k++) {
                    const ka = ang + (k * Math.PI * 2) / 6;
                    const lugM = this.matTRS(r.cx, r.cy + Math.cos(ka) * (r.r * 0.90), r.cz + Math.sin(ka) * (r.r * 0.90), ka, 0, 0, 0.16, 0.044, 0.044);
                    this.drawDynamicItem(this.meshes.box, 'box', lugM, [0.88, 0.92, 0.96, 1.0], [0.84, 66], dMetas.gearbox);
                }
            } else if (cs === 'Conversor de Binário') {
                const convM = this.matSpinX(r.cx, r.cy, r.cz, ang, 0, Math.PI * 0.5, 0, r.r * 0.86, r.r * 0.86, r.r * 0.86);
                this.drawDynamicItem(this.meshes.torus, 'torus', convM, [0.28, 0.38, 0.52, 1.0], [0.68, 54], dMetas.gearbox);
                for (let k = 0; k < 6; k++) {
                    const ka = ang + (k * Math.PI * 2) / 6;
                    const vaneM = this.matTRS(r.cx, r.cy + Math.cos(ka) * (r.r * 0.48), r.cz + Math.sin(ka) * (r.r * 0.48), ka, 0, 0, 0.08, r.r * 0.34, 0.025);
                    this.drawDynamicItem(this.meshes.box, 'box', vaneM, [0.78, 0.58, 0.24, 1.0], [0.72, 56], dMetas.gearbox);
                }
            } else if (cs === 'Cerâmica Racing') {
                const cRim = this.matSpinX(r.cx - 0.04, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.94, 0.036, r.r * 0.94);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', cRim, [0.74, 0.22, 0.22, 1.0], [0.70, 56], dMetas.gearbox);
                for (let k = 0; k < 6; k++) {
                    const ka = ang + (k * Math.PI * 2) / 6;
                    const padM = this.matTRS(r.cx + 0.02 + shiftPulse * 0.045, r.cy + Math.cos(ka) * (r.r * 0.58), r.cz + Math.sin(ka) * (r.r * 0.58), ka, 0, 0, 0.045, r.r * 0.38, 0.095);
                    this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', padM, [0.82, 0.50, 0.20, 1.0], [0.76, 60], dMetas.gearbox);
                }
            } else if (cs === 'Duplo Disco Aço') {
                for (const dOff of [-0.045, 0.045]) {
                    const spread = dOff * (1 + 0.42 * shiftPulse);
                    const discM = this.matSpinX(r.cx + spread, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.88, 0.030, r.r * 0.88);
                    this.drawDynamicItem(this.meshes.cyl, 'cyl', discM, [0.48, 0.53, 0.60, 1.0], [0.64, 48], dMetas.gearbox);
                }
                const midM = this.matSpinX(r.cx, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.94, 0.024, r.r * 0.94);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', midM, [0.78, 0.82, 0.88, 1.0], [0.80, 66], dMetas.gearbox);
            } else if (cs === 'Carbono Multi-Disco') {
                for (const dOff of [-0.055, 0.0, 0.055]) {
                    const spread = dOff * (1 + 0.45 * shiftPulse);
                    const cDiscM = this.matSpinX(r.cx + spread, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.82, 0.022, r.r * 0.82);
                    this.drawDynamicItem(this.meshes.cyl, 'cyl', cDiscM, [0.14, 0.16, 0.20, 1.0], [0.30, 20], dMetas.gearbox);
                }
                for (let k = 0; k < 6; k++) {
                    const ka = ang + (k * Math.PI * 2) / 6;
                    const postM = this.matTRS(r.cx + 0.01, r.cy + Math.cos(ka) * (r.r * 0.86), r.cz + Math.sin(ka) * (r.r * 0.86), ka, 0, 0, 0.15, 0.05, 0.06);
                    this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', postM, [0.84, 0.64, 0.24, 1.0], [0.82, 64], dMetas.gearbox);
                }
            } else if (cs === 'Multi-Discos') {
                // Pack de 5 discos alternados (aço + fricção sinterizada) com cesto aberto anodizado
                const discOffsets = [-0.072, -0.036, 0.0, 0.036, 0.072];
                for (let di = 0; di < discOffsets.length; di++) {
                    const spread = discOffsets[di] * (1 + 0.48 * shiftPulse);
                    const isFriction = di % 2 === 1;
                    const dRad = isFriction ? r.r * 0.80 : r.r * 0.88;
                    const dCol = isFriction ? [0.84, 0.56, 0.22, 1.0] : [0.72, 0.78, 0.86, 1.0];
                    const discM = this.matSpinX(r.cx + spread, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, dRad, 0.017, dRad);
                    this.drawDynamicItem(this.meshes.cyl, 'cyl', discM, dCol, [0.78, 62], dMetas.gearbox);
                }
                for (let k = 0; k < 8; k++) {
                    const ka = ang + (k * Math.PI * 2) / 8;
                    const splineM = this.matTRS(r.cx, r.cy + Math.cos(ka) * (r.r * 0.90), r.cz + Math.sin(ka) * (r.r * 0.90), ka, 0, 0, 0.19, 0.042, 0.048);
                    this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', splineM, [0.22, 0.68, 0.82, 1.0], [0.78, 60], dMetas.gearbox);
                }
            } else if (cs === 'Multi-Embraiagem') {
                // Conjunto coaxial multi-embraiagem (3 tambores concêntricos com atuação alternada)
                const oddShift = (st.toGear % 2 === 1 ? 1 : -1) * 0.048 * shiftPulse;
                const outerM = this.matSpinX(r.cx - 0.04 + oddShift, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.94, 0.034, r.r * 0.94);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', outerM, [0.84, 0.64, 0.24, 1.0], [0.82, 64], dMetas.gearbox);
                const midM = this.matSpinX(r.cx + 0.01 - oddShift, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.72, 0.040, r.r * 0.72);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', midM, [0.18, 0.72, 0.68, 1.0], [0.76, 60], dMetas.gearbox);
                const innerM = this.matSpinX(r.cx + 0.06 + oddShift * 0.7, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.50, 0.046, r.r * 0.50);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', innerM, [0.20, 0.24, 0.30, 1.0], [0.46, 34], dMetas.gearbox);
                for (let k = 0; k < 6; k++) {
                    const ka = ang + (k * Math.PI * 2) / 6;
                    const lugM = this.matTRS(r.cx + 0.01, r.cy + Math.cos(ka) * (r.r * 0.84), r.cz + Math.sin(ka) * (r.r * 0.84), ka, 0, 0, 0.16, 0.045, 0.045);
                    this.drawDynamicItem(this.meshes.box, 'box', lugM, [0.90, 0.94, 0.98, 1.0], [0.84, 66], dMetas.gearbox);
                }
            } else {
                // Monodisco Orgânica
                const orgM = this.matSpinX(r.cx - 0.02 + shiftPulse * 0.042, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.90, 0.036, r.r * 0.90);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', orgM, [0.24, 0.22, 0.20, 1.0], [0.24, 16], dMetas.gearbox);
                const covM = this.matSpinX(r.cx + 0.04 + shiftPulse * 0.052, r.cy, r.cz, ang, 0, 0, -Math.PI * 0.5, r.r * 0.92, 0.09, r.r * 0.92);
                this.drawDynamicItem(this.meshes.cone, 'cone', covM, [0.64, 0.68, 0.74, 1.0], [0.66, 52], dMetas.gearbox);
            }
        } else if (r.type === 'gearboxGear') {
            const gDelta = this.crankAngle - (r.lastGearCrank !== undefined ? r.lastGearCrank : this.crankAngle);
            r.lastGearCrank = this.crankAngle;
            const gStep = gDelta >= 0 ? gDelta : 0;
            r.gearAngle = ((r.gearAngle || 0) + Math.max(-0.11, Math.min(0.11, gStep * (r.speedMult || 1)))) % (Math.PI * 2);
            const gearM = this.matSpinX(r.cx, r.cy, r.cz, r.gearAngle, 0, 0, Math.PI * 0.5, r.r, r.thick, r.r);
            this.drawDynamicItem(this.meshes.gear, 'gear', gearM, r.colorRim, [0.74, 58], r.meta || dMetas.gearbox);
        } else if (r.type === 'coolingFan') {
            const hubM = this.matSpinX(r.cx, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r * 0.26, 0.045, r.r * 0.26);
            this.drawDynamicItem(this.meshes.cyl, 'cyl', hubM, r.colorHub, [0.78, 62], r.meta || dMetas.intercooler);
            const wheelM = this.matSpinX(r.cx, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, r.r, 0.068, r.r);
            this.drawDynamicItem(this.meshes.impeller, 'impeller', wheelM, r.colorBlade, [0.82, 66], r.meta || dMetas.intercooler);
        } else if (r.type === 'driveshaft') {
            const yokeM = this.matTRS(r.cx, r.cy, r.cz, ang, 0, 0, 0.072, r.r * 1.42, r.r * 1.42);
            this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', yokeM, r.colorHub, [0.72, 56], dMetas.gearbox);
            const shaftCx = r.cx + 0.19;
            const shaftLen = 0.42;
            const shaftR = r.r * 0.52;
            const shaftM = this.matSpinX(shaftCx, r.cy, r.cz, ang, 0, 0, Math.PI * 0.5, shaftR, shaftLen, shaftR);
            this.drawDynamicItem(this.meshes.cyl, 'cyl', shaftM, r.colorRim, [0.80, 66], dMetas.gearbox);
            const stripeR = r.r * 0.50;
            const stripeM = this.matTRS(shaftCx, r.cy + Math.cos(ang) * stripeR, r.cz + Math.sin(ang) * stripeR, ang, 0, 0, shaftLen * 0.54, 0.011, 0.011);
            this.drawDynamicItem(this.meshes.box, 'box', stripeM, [0.92, 0.34, 0.24, 1.0], [0.5, 36], dMetas.gearbox);
        }
    }

    // Mecanismos internos da caixa de velocidades em movimento ao trocar de mudança (forquilhas, seletores e sincronizadores)
    if (this.gearboxShiftMeta && !this.gearboxShiftMeta.isEcvt && this.gearboxShiftMeta.gearXPositions.length > 0) {
        const gm = this.gearboxShiftMeta;
        const st = this.shiftTracker;
        const p = st.active ? st.progress : 1.0;
        const ease = p * p * (3 - 2 * p);
        const shiftPulse = st.active ? Math.sin(Math.PI * p) : 0;
        const gearToX = (g: number) => {
            if (g <= 0) return gm.xCase;
            const idx = Math.max(0, Math.min(gm.gearXPositions.length - 1, g - 1));
            return gm.gearXPositions[idx];
        };
        const fromX = gearToX(st.fromGear);
        const toX = gearToX(st.toGear);
        const forkX = fromX + (toX - fromX) * ease;
        const forkLift = shiftPulse * 0.036;

        // Varão seletor longitudinal acima dos carretos + deslocamento axial durante a troca
        const railM = this.matTRS(gm.xCase + (forkX - gm.xCase) * 0.22, 0.14, 0.068, 0, 0, Math.PI * 0.5, 0.016, gm.caseLen * 0.86, 0.016);
        this.drawDynamicItem(this.meshes.cyl, 'cyl', railM, [0.80, 0.85, 0.92, 1.0], [0.82, 64], dMetas.gearbox);

        // Forquilha seletora ativa (desliza até ao carreto selecionado)
        const forkCol = st.active ? [0.22, 0.90, 0.96, 1.0] : [0.20, 0.68, 0.86, 1.0];
        const collarM = this.matTRS(forkX, 0.14 + forkLift * 0.25, 0.068, 0, 0, 0, 0.054, 0.044, 0.054);
        this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', collarM, forkCol, [0.76, 60], dMetas.gearbox);
        const armM = this.matTRS(forkX, 0.085 + forkLift * 0.5, 0.034, 0.42, 0, 0, 0.022, 0.125, 0.035);
        this.drawDynamicItem(this.meshes.box, 'box', armM, forkCol, [0.74, 58], dMetas.gearbox);
        const yokeM = this.matSpinX(forkX, 0.02 + forkLift * 0.15, 0, 0, 0, 0, Math.PI * 0.5, 0.076, 0.020, 0.076);
        this.drawDynamicItem(this.meshes.cyl, 'cyl', yokeM, [0.95, 0.66, 0.20, 1.0], [0.84, 66], dMetas.gearbox);

        // Anéis sincronizadores / dog-rings deslizantes nos pares de carretos
        const targetGear = st.toGear;
        const prevGear = st.fromGear;
        for (const syn of gm.synchroSleeves) {
            const targetOffsetFor = (g: number) => {
                if (g > 0 && g === syn.leftGear) return gm.gearXPositions[syn.leftGear - 1] + 0.022;
                if (g > 0 && g === syn.rightGear) return gm.gearXPositions[syn.rightGear - 1] - 0.022;
                return syn.restX;
            };
            const sx0 = targetOffsetFor(prevGear);
            const sx1 = targetOffsetFor(targetGear);
            const curSynX = sx0 + (sx1 - sx0) * ease;
            const isEngagedSyn = targetGear > 0 && (targetGear === syn.leftGear || targetGear === syn.rightGear);
            const synCol = isEngagedSyn ? [0.96, 0.72, 0.24, 1.0] : [0.78, 0.62, 0.26, 1.0];
            const synM = this.matSpinX(curSynX, 0.02, 0, this.crankAngle * 0.4, 0, 0, Math.PI * 0.5, 0.074, 0.028, 0.074);
            this.drawDynamicItem(this.meshes.gear, 'gear', synM, synCol, [0.82, 64], dMetas.gearbox);
        }

        // Garfo de acionamento da embraiagem a oscilar junto à cloche durante a troca
        const throwAngle = -0.35 + shiftPulse * 0.48;
        const forkClutchM = this.matTRS(gm.clutchX + 0.05 + shiftPulse * 0.03, -0.065, gm.clutchR * 0.74, throwAngle, 0, 0, 0.026, 0.19, 0.034);
        this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', forkClutchM, [0.86, 0.36, 0.24, 1.0], [0.72, 56], dMetas.gearbox);

        // Alavanca / manípulo exterior em movimento para caixas Manual e Gated Manual (trajetória em H)
        if (gm.gbType === 'Manual' || gm.gbType === 'Gated Manual') {
            const isGated = gm.gbType === 'Gated Manual';
            const cols = Math.max(2, Math.ceil(gm.speeds / 2));
            const halfSpan = cols >= 4 ? 0.092 : cols === 3 ? 0.080 : 0.060;
            const slotCoords = (g: number): [number, number] => {
                if (g <= 0) return [0, 0];
                const gClamped = Math.max(1, Math.min(gm.speeds, g));
                const ci = Math.floor((gClamped - 1) / 2);
                const z = cols <= 1 ? 0 : -halfSpan + (ci / (cols - 1)) * (halfSpan * 2);
                const x = gClamped % 2 === 1 ? -0.074 : 0.074;
                return [x, z];
            };
            const [x0, z0] = slotCoords(st.fromGear);
            const [x1, z1] = slotCoords(st.toGear);
            const smoothSeg = (t: number) => {
                const c = Math.max(0, Math.min(1, t));
                return c * c * (3 - 2 * c);
            };
            let curSlotX = x1;
            let curSlotZ = z1;
            if (st.active) {
                if (Math.abs(z1 - z0) < 1e-4) {
                    curSlotX = x0 + (x1 - x0) * ease;
                    curSlotZ = z0;
                } else if (p < 0.34) {
                    curSlotX = x0 * (1 - smoothSeg(p / 0.34));
                    curSlotZ = z0;
                } else if (p <= 0.66) {
                    curSlotX = 0;
                    curSlotZ = z0 + (z1 - z0) * smoothSeg((p - 0.34) / 0.32);
                } else {
                    curSlotX = x1 * smoothSeg((p - 0.66) / 0.34);
                    curSlotZ = z1;
                }
            }

            const baseX = isGated ? gm.xCase + 0.11 : gm.xCase + 0.13;
            const pivotY = 0.22;
            const dyGate = 0.15;
            const stalkLen = isGated ? 0.32 : 0.30;
            const dirLen = Math.hypot(curSlotX, dyGate, curSlotZ) || 1;
            const ux = curSlotX / dirLen;
            const uy = dyGate / dirLen;
            const uz = curSlotZ / dirLen;
            const rx = Math.asin(Math.max(-0.99, Math.min(0.99, uz)));
            const rz = Math.atan2(-ux, uy);

            const shaftR = isGated ? 0.020 : 0.026;
            const shaftCol: Color4 = isGated ? [0.90, 0.94, 0.98, 1.0] : [0.84, 0.88, 0.92, 1.0];
            const shaftM = this.matTRS(
                baseX + ux * (stalkLen * 0.5),
                pivotY + uy * (stalkLen * 0.5),
                uz * (stalkLen * 0.5),
                rx,
                0,
                rz,
                shaftR,
                stalkLen,
                shaftR
            );
            this.drawDynamicItem(this.meshes.cyl, 'cyl', shaftM, shaftCol, isGated ? [0.88, 74] : [0.80, 64], dMetas.gearbox);

            const knobR = isGated ? 0.058 : 0.055;
            const knobCol: Color4 = isGated ? [0.92, 0.95, 0.99, 1.0] : [0.74, 0.22, 0.22, 1.0];
            const knobM = this.matTRS(
                baseX + ux * stalkLen,
                pivotY + uy * stalkLen,
                uz * stalkLen,
                0,
                0,
                0,
                knobR,
                knobR,
                knobR
            );
            this.drawDynamicItem(this.meshes.sphere, 'sphere', knobM, knobCol, isGated ? [0.90, 76] : [0.65, 52], dMetas.gearbox);
        }
    }

    // Rotores elétricos dinâmicos (PMSM, Fluxo Axial, EESM, Indução, In-Wheel)
    const evPStep = lowPerf > 0.5 ? 2 : 1;
    for (const er of this.dynamicEvRotors) {
        const ang = er.angle || 0;
        const s = er.scale || 1.0;
        const nP = Math.max(4, Math.min(16, er.poles || 8));
        const rMeta = er.meta || dMetas.hybridMotor;
        if (er.isInWheel) {
            for (const discSide of [-1, 1]) {
                const dz = er.cz + discSide * er.lenCore * 0.36;
                const discM = this.matTRS(er.cx, er.cy, dz, Math.PI * 0.5, 0, ang, er.rRotor, er.lenCore * 0.18, er.rRotor);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', discM, [0.36, 0.40, 0.48, 1.0], [0.68, 52], rMeta);
                for (let p = 0; p < nP; p += evPStep) {
                    const pa = ang + (p * Math.PI * 2) / nP;
                    const mr = er.rRotor * 0.72;
                    const magM = this.matTRS(er.cx + Math.cos(pa) * mr, er.cy + Math.sin(pa) * mr, dz - discSide * er.lenCore * 0.06, 0, 0, pa, er.rRotor * 0.32, Math.min(0.10 * s, (er.rRotor * 1.4) / nP), 0.032 * s);
                    this.drawDynamicItem(this.meshes.box, 'box', magM, [0.84, 0.88, 0.94, 1.0], [0.84, 68], rMeta);
                }
            }
        } else if (er.isAxial) {
            for (const discSide of [-1, 1]) {
                const dx = er.cx + discSide * er.lenCore * 0.36;
                const sideMeta = (discSide < 0 ? er.metaRear : er.metaFront) || rMeta;
                const discM = this.matSpinX(dx, er.cy, er.cz, ang, 0, 0, Math.PI * 0.5, er.rRotor, er.lenCore * 0.18, er.rRotor);
                this.drawDynamicItem(this.meshes.cyl, 'cyl', discM, [0.36, 0.40, 0.48, 1.0], [0.68, 52], sideMeta);
                for (let p = 0; p < nP; p += evPStep) {
                    const pa = ang + (p * Math.PI * 2) / nP;
                    const mr = er.rRotor * 0.72;
                    const magM = this.matTRS(dx - discSide * er.lenCore * 0.06, er.cy + Math.cos(pa) * mr, er.cz + Math.sin(pa) * mr, pa, 0, 0, 0.032 * s, er.rRotor * 0.32, Math.min(0.10 * s, (er.rRotor * 1.4) / nP));
                    this.drawDynamicItem(this.meshes.box, 'box', magM, [0.84, 0.88, 0.94, 1.0], [0.84, 68], sideMeta);
                }
            }
        } else {
            const rCore = er.rotorMode === 'n52' ? er.rRotor * 0.80 : (er.rotorMode === 'eesm' ? er.rRotor * 0.78 : er.rRotor * 0.88);
            const coreM = this.matSpinX(er.cx, er.cy, er.cz, ang, 0, 0, Math.PI * 0.5, rCore, er.lenCore * 0.96, rCore);
            this.drawDynamicItem(this.meshes.cyl, 'cyl', coreM, [0.36, 0.40, 0.48, 1.0], [0.64, 50], rMeta);
            if (er.rotorMode === 'cage') {
                for (const eS of [-1, 1]) {
                    const endRM = this.matSpinX(er.cx + eS * er.lenCore * 0.48, er.cy, er.cz, ang, 0, 0, Math.PI * 0.5, er.rRotor * 0.96, 0.032 * s, er.rRotor * 0.96);
                    this.drawDynamicItem(this.meshes.cyl, 'cyl', endRM, [0.88, 0.48, 0.20, 1.0], [0.86, 68], rMeta);
                }
                for (let b = 0; b < 12; b += evPStep) {
                    const ba = ang + (b * Math.PI * 2) / 12;
                    const br = er.rRotor * 0.90;
                    const barM = this.matTRS(er.cx, er.cy + Math.cos(ba) * br, er.cz + Math.sin(ba) * br, ba, 0, 0, er.lenCore * 0.98, 0.025 * s, 0.022 * s);
                    this.drawDynamicItem(this.meshes.box, 'box', barM, [0.88, 0.48, 0.20, 1.0], [0.86, 68], rMeta);
                }
            } else if (er.rotorMode === 'eesm') {
                for (let p = 0; p < nP; p += evPStep) {
                    const pa = ang + (p * Math.PI * 2) / nP;
                    const pr = er.rRotor * 0.86;
                    const poleM = this.matTRS(er.cx, er.cy + Math.cos(pa) * pr, er.cz + Math.sin(pa) * pr, pa, 0, 0, er.lenCore * 0.84, er.rRotor * 0.24, Math.min(0.08 * s, (er.rRotor * 1.3) / nP));
                    this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', poleM, [0.88, 0.48, 0.20, 1.0], [0.82, 62], rMeta);
                }
            } else {
                for (let p = 0; p < nP; p += evPStep) {
                    const pa = ang + (p * Math.PI * 2) / nP;
                    const mr = er.rRotor * 0.88;
                    for (const vSign of [-1, 1]) {
                        const va = pa + vSign * 0.16;
                        const magM = this.matTRS(er.cx, er.cy + Math.cos(va) * mr, er.cz + Math.sin(va) * mr, va + vSign * 0.36, 0, 0, er.lenCore * 0.90, 0.070 * s, 0.022 * s);
                        this.drawDynamicItem(this.meshes.box, 'box', magM, [0.84, 0.88, 0.94, 1.0], [0.86, 72], rMeta);
                    }
                }
            }
            const markerM = this.matTRS(er.cx, er.cy + Math.cos(ang) * (er.rRotor * 0.28), er.cz + Math.sin(ang) * (er.rRotor * 0.28), ang, 0, 0, er.lenCore * 1.02, 0.028 * s, 0.028 * s);
            this.drawDynamicItem(this.meshes.box, 'box', markerM, [0.92, 0.38, 0.24, 1.0], [0.70, 52], rMeta);
        }
    }

    // Pulsos HV nas cablagens entre Bateria HV / Inversores / Motor Elétrico
    const curViewMode = this.config.viewMode || 'engine';
    if (this.hvPaths.length && (curViewMode === 'electric' || curViewMode === 'emotor' || curViewMode === 'battery' || curViewMode === 'all')) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
        const isActiveHv = this.hooks.isOn() && this.hooks.getCurrentRpm() > 5;
        const isRegenHv = isActiveHv && this.hooks.getThrottlePct() <= 0.5 && this.hooks.getCurrentRpm() > (this.hooks.getIdleRpm() || 950) + 120;
        const pAlpha = isActiveHv ? 0.88 : 0.32;
        const pCol = isRegenHv ? [0.14, 0.95, 0.56, pAlpha] : [1.0, 0.64, 0.22, pAlpha];
        const hvCnt = lowPerf > 0.5 ? 1 : 2;
        for (const hp of this.hvPaths) {
            for (let k = 0; k < hvCnt; k++) {
                const s = ((this.energyPhase * 0.85 + hp.phaseOff + k * 0.5) % 1.0 + 1.0) % 1.0;
                const pt = this.samplePolyline(hp.pts, s);
                const pm = this.matTRS(pt[0], pt[1], pt[2], 0, 0, 0, hp.r, hp.r, hp.r);
                this.drawItem(this.meshes.sphere, pm, pCol, [0.0, 1.0], viewProj);
            }
        }
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
    }

    // Fluxo animado dos gases de escape (no modo Escape ou Tudo Junto) + chamas/fumo nas ponteiras
    if (this.exhaustGasPaths.length && (curViewMode === 'exhaust' || curViewMode === 'all')) {
        const isDieselExh = this.config.combustivel === 'Diesel' || this.config.combustivel === 'Biodiesel';
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, isDieselExh ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
        gl.depthMask(false);
        const isActive = this.hooks.isOn() && this.hooks.getCurrentRpm() > 20;
        const alphaScale = isActive ? (isDieselExh ? 0.78 : 0.92) : 0.34;
        const rScale = isActive ? (0.95 + 0.35 * (this.hooks.getCurrentRpm() / Math.max(1500, this.hooks.getMaxRpm() || 6500))) : 0.75;
        const nitroExh = this.config.combustivel === 'Nitrometano';
        const gasCnt = lowPerf > 0.5 ? 1 : 3;
        for (const gp of this.exhaustGasPaths) {
            for (let k = 0; k < gasCnt; k++) {
                const s = (this.gasFlowPhase + gp.phaseOff + k * 0.3333) % 1.0;
                const pt = this.samplePolyline(gp.pts, s);
                let gCol;
                if (isDieselExh) {
                    if (s < 0.28) {
                        gCol = [0.22, 0.20, 0.18, alphaScale];
                    } else if (s < 0.65) {
                        gCol = [0.10, 0.11, 0.13, alphaScale * 0.92];
                    } else {
                        gCol = [0.05, 0.06, 0.08, alphaScale * 0.85];
                    }
                } else if (s < 0.24) {
                    gCol = [1.0, 0.72, 0.24, alphaScale];
                } else if (s < 0.58) {
                    gCol = [0.96, 0.42, 0.14, alphaScale * 0.85];
                } else if (s < 0.86) {
                    gCol = nitroExh ? [1.0, 0.55, 0.18, alphaScale * 0.75] : [0.80, 0.30, 0.18, alphaScale * 0.65];
                } else {
                    gCol = [0.46, 0.66, 0.95, alphaScale * 0.55];
                }
                const rad = gp.r * rScale * (s > 0.85 ? (isDieselExh ? 1.55 : 1.25) : 1.0);
                const gM = this.matTRS(pt[0], pt[1], pt[2], 0, 0, 0, rad, rad, rad);
                this.drawItem(this.meshes.sphere, gM, gCol, [0.0, 1.0], viewProj);
            }
        }
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
    }

    // Ambientes volumétricos e indicadores visuais dos ciclos na câmara de combustão
    if (engineActive) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        const isDieselGlow = this.config.combustivel === 'Diesel' || this.config.combustivel === 'Biodiesel';
        const isFineTunerCombustion = appState.isFineTunerEnabled() || this.assemblyAnimActive;
        const expOff = this.getExplodeScale();
        const cylExpY = dMetas.piston.explode ? dMetas.piston.explode[1] * expOff : 0;

        for (const c of this.dynamicCyls) {
            const st: CylinderStrokeState = c._phaseState || this.getCylState(c);
            const cosA = c._cosA !== undefined ? c._cosA : Math.cos(c.angle);
            const sinA = c._sinA !== undefined ? c._sinA : Math.sin(c.angle);
            const latY = -sinA, latZ = cosA;
            const uPis = c._uPis !== undefined ? c._uPis : (c.crankR + c.rodLen);
            const deckTop = (c.deckDist || (c.crankR + c.rodLen + c.pistonH * 0.55 + 0.05)) + 0.015;
            const crownTop = uPis + c.pistonH * 0.47 + 0.02;
            const chamberH = Math.max(0.045, deckTop - crownTop);
            const chamberMid = (deckTop + crownTop) * 0.5;
            const volM = this.matTRS(c.x, chamberMid * cosA + cylExpY, c.zOff + chamberMid * sinA, c.angle, 0, 0, c.cylR * 0.80, chamberH * 0.90, c.cylR * 0.80);

            if (st.phase === 'exh') {
                if (!isFineTunerCombustion) {
                    const aExh = (cutShow ? 0.72 : 0.56) * (0.58 + 0.42 * st.intensity);
                    this.drawItem(this.meshes.sphere, volM, [0.016, 0.018, 0.024, aExh], [1.0, -1.0]);
                }
                const exhCnt = isFineTunerCombustion ? (lowPerf < 0.5 ? 6 : 3) : (lowPerf < 0.5 ? 4 : 2);
                const bAlpha = Math.min(0.98, (cutShow ? (isFineTunerCombustion ? 0.96 : 0.90) : (isFineTunerCombustion ? 0.86 : 0.72)) * (0.68 + 0.32 * st.intensity));
                const bSpec: Spec2 = isFineTunerCombustion ? [0.24, 22] : [1.0, -1.0];
                const bCol: Color4 = isFineTunerCombustion ? [0.014, 0.016, 0.022, bAlpha] : [0.008, 0.010, 0.014, bAlpha];
                for (let k = 0; k < exhCnt; k++) {
                    const kProg = (st.progress * (isFineTunerCombustion ? 1.35 : 1.25) + k / exhCnt) % 1.0;
                    const kd = crownTop + 0.015 + Math.max(0.02, chamberH - 0.03) * kProg;
                    const angE = -this.crankAngle * 6.5 + k * ((Math.PI * 2) / exhCnt) + c.x * 2.1;
                    const rE = c.cylR * (0.24 + (isFineTunerCombustion ? 0.20 : 0.14) * Math.sin(kProg * Math.PI));
                    const bSize = c.cylR * ((isFineTunerCombustion ? 0.19 : 0.14) + 0.055 * (1.0 - kProg));
                    const mE = this.matTRS(
                        c.x + Math.cos(angE) * rE,
                        kd * cosA + Math.sin(angE) * rE * latY + cylExpY,
                        c.zOff + kd * sinA + Math.sin(angE) * rE * latZ,
                        0, 0, 0,
                        bSize, bSize, bSize
                    );
                    this.drawItem(this.meshes.sphere, mE, bCol, bSpec);
                }
            } else if (st.phase === 'int') {
                if (isFineTunerCombustion) {
                    const intCnt = lowPerf < 0.5 ? 6 : 3;
                    const bAlpha = Math.min(0.98, (cutShow ? 0.95 : 0.84) * (0.66 + 0.34 * st.intensity));
                    for (let k = 0; k < intCnt; k++) {
                        const kProg = (st.progress * 1.35 + k / intCnt) % 1.0;
                        const kd = deckTop - 0.015 - Math.max(0.02, chamberH - 0.03) * kProg;
                        const angI = this.crankAngle * 7.0 + k * ((Math.PI * 2) / intCnt) + c.x * 1.9;
                        const rI = c.cylR * (0.25 + 0.20 * Math.sin(kProg * Math.PI));
                        const bSize = c.cylR * (0.185 + 0.055 * Math.sin(kProg * Math.PI));
                        const mI = this.matTRS(
                            c.x + Math.cos(angI) * rI,
                            kd * cosA + Math.sin(angI) * rI * latY + cylExpY,
                            c.zOff + kd * sinA + Math.sin(angI) * rI * latZ,
                            0, 0, 0,
                            bSize, bSize, bSize
                        );
                        this.drawItem(this.meshes.sphere, mI, [0.14, 0.66, 1.0, bAlpha], [0.44, 34]);
                    }
                } else {
                    const aInt = (cutShow ? 0.46 : 0.32) * (0.50 + 0.50 * st.intensity);
                    this.drawItem(this.meshes.sphere, volM, [0.06, 0.48, 1.0, aInt], [1.10, -1.0]);
                }
            } else if (st.phase === 'comp') {
                if (!isFineTunerCombustion) {
                    const aComp = (cutShow ? 0.54 : 0.36) * (0.30 + 0.70 * st.progress);
                    this.drawItem(this.meshes.sphere, volM, [0.95, 0.16, 0.10, aComp], [1.14 + 0.36 * st.progress, -1.0]);
                }
            } else {
                const aExp = cutShow ? Math.min(0.92, 0.52 + 0.40 * st.intensity) : (0.58 * st.intensity);
                const gBoost = cutShow ? (1.48 + 0.45 * st.intensity) : 1.15;
                const expCol: Color4 = isDieselGlow
                    ? [1.0, 0.56 + 0.22 * st.intensity, 0.12, aExp]
                    : [1.0, 0.50 + 0.38 * st.intensity, 0.10 + 0.34 * st.intensity, aExp];
                this.drawItem(this.meshes.sphere, volM, expCol, [gBoost, -1.0]);
            }
        }

        for (const w of this.dynamicWankel) {
            const phi = this.crankAngle + w.phase;
            const ey = w.ecc * Math.cos(phi);
            const ez = w.ecc * Math.sin(phi);
            const rSpin = phi / 3.0;
            const wLen = w.rotorW * 0.78;
            const twoPi = Math.PI * 2;
            const flankR = 0.5 * w.rotorR + w.flankBulge;

            // As 3 câmaras em crescente rodam sincronizadas com cada face do rotor triangular
            for (let k = 0; k < 3; k++) {
                const faceA = (((rSpin + ((k + 0.5) / 3) * twoPi) % twoPi) + twoPi) % twoPi;
                const ry = ey + Math.cos(faceA) * flankR;
                const rz = ez + Math.sin(faceA) * flankR;
                const [epiY, epiZ] = epitrochoidPoint(faceA, w.R, w.ecc);
                const py = 0.45 * ry + 0.55 * epiY;
                const pz = 0.45 * rz + 0.55 * epiZ;
                const gapHalf = Math.max(0.055 * w.R, Math.hypot(epiY - ry, epiZ - rz) * 0.58);
                const spanTan = w.R * 0.42;

                // Ciclo sentido horário em YZ (+Y -> +Z -> -Y -> -Z):
                // Escape (3π/2..2π / 0) -> Admissão (..π/6) -> Compressão (π/6..π/2+0.08) -> Combustão (π/2+0.08..π)
                let col: Color4;
                let glow = 1.1;
                if (faceA < Math.PI * 0.08 || faceA > Math.PI * 1.48) {
                    // Admissão fria (azul)
                    col = [0.10, 0.54, 1.0, cutShow ? 0.52 : 0.30];
                    glow = 1.15;
                } else if (faceA < Math.PI * 0.54) {
                    // Compressão (âmbar -> vermelho vivo junto às velas +Z)
                    const p = (faceA - Math.PI * 0.08) / (Math.PI * 0.46);
                    col = [0.96, 0.38 - 0.24 * p, 0.12, cutShow ? (0.42 + 0.30 * p) : 0.30];
                    glow = 1.18 + 0.32 * p;
                } else if (faceA < Math.PI * 1.08) {
                    // Expansão / combustão ativa varrendo a face +Z -> -Y
                    const p = (faceA - Math.PI * 0.54) / (Math.PI * 0.54);
                    const intens = Math.max(0.28, 1.0 - 0.65 * Math.pow(p, 1.2));
                    col = isDieselGlow
                        ? [1.0, 0.58 + 0.20 * intens, 0.12, (cutShow ? 0.84 : 0.58) * intens]
                        : [1.0, 0.52 + 0.36 * intens, 0.12 + 0.28 * intens, (cutShow ? 0.86 : 0.60) * intens];
                    glow = cutShow ? 1.58 : 1.18;
                } else {
                    // Escape rumo à janela -Z
                    col = [0.022, 0.024, 0.032, cutShow ? 0.72 : 0.50];
                    glow = 0.95;
                }
                const pocketM = this.matTRS(w.x, py, pz, faceA, 0, 0, wLen, gapHalf, spanTan);
                this.drawItem(this.meshes.sphere, pocketM, col, [glow, -1.0]);
            }
        }

        // Passo aditivo emissivo: explosões intensas de combustão e realce de admissão/compressão
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        const cutBoost = cutShow ? 1.50 : 1.0;

        for (const c of this.dynamicCyls) {
            const st: CylinderStrokeState = c._phaseState || this.getCylState(c);
            const cosA = c._cosA !== undefined ? c._cosA : Math.cos(c.angle);
            const sinA = c._sinA !== undefined ? c._sinA : Math.sin(c.angle);
            const uPis = c._uPis !== undefined ? c._uPis : (c.crankR + c.rodLen);
            const deckTop = (c.deckDist || (c.crankR + c.rodLen + c.pistonH * 0.55 + 0.05)) + 0.015;
            const crownTop = uPis + c.pistonH * 0.47 + 0.02;
            const chamberH = Math.max(0.045, deckTop - crownTop);
            const chamberMid = (deckTop + crownTop) * 0.5;

            if (st.phase === 'exp') {
                const cool = st.progress;
                const fireGain = isFineTunerCombustion ? 1.32 : 1.0;
                const flameR = cool < 0.65 ? 1.0 : Math.max(0.76, 1.0 - (cool - 0.65) * 0.65);
                const flameG = cool < 0.20
                    ? 0.96 - cool * 1.05
                    : (cool < 0.68 ? 0.74 - (cool - 0.20) * 0.72 : Math.max(0.18, 0.39 - (cool - 0.68) * 0.62));
                const flameB = cool < 0.24
                    ? Math.max(0.18, 0.86 - cool * 2.8)
                    : Math.max(0.02, 0.18 - (cool - 0.24) * 0.22);
                const turb = 0.88 + 0.14 * Math.sin(this.crankAngle * 16.0 + c.x * 5.0);

                // 1. Bola de fogo expansiva entre a cabeça e a coroa do pistão
                const coreRScale = isFineTunerCombustion ? (0.86 * (0.72 + 0.32 * Math.sin(Math.min(1, cool * 2.4) * Math.PI * 0.5))) : 0.72;
                const coreM = this.matTRS(c.x, chamberMid * cosA + cylExpY, c.zOff + chamberMid * sinA, c.angle, 0, 0, c.cylR * coreRScale, chamberH * (isFineTunerCombustion ? 0.96 : 0.86), c.cylR * coreRScale);
                const coreCol: Color4 = isDieselGlow
                    ? [flameR, Math.min(0.84, flameG * 0.94), Math.min(0.32, flameB), Math.min(0.98, 0.66 * st.intensity * cutBoost * fireGain * turb)]
                    : [flameR, flameG, flameB, Math.min(0.98, 0.70 * st.intensity * cutBoost * fireGain * turb)];
                this.drawItem(this.meshes.sphere, coreM, coreCol, [cutShow ? 1.88 : 1.30, -1.0], viewProj);

                // 2. Jato/cone de chama descendente da vela/injetor sobre a coroa do pistão
                const coneProg = Math.min(1.0, cool * 3.1);
                const coneH = Math.max(0.04, chamberH * (0.45 + 0.55 * coneProg));
                const coneMid = deckTop - coneH * 0.5;
                const coneRad = c.cylR * (0.46 + 0.38 * coneProg) * (0.94 + 0.08 * turb);
                const coneM = this.matTRS(c.x, coneMid * cosA + cylExpY, c.zOff + coneMid * sinA, c.angle + Math.PI, 0, 0, coneRad, coneH, coneRad);
                this.drawItem(this.meshes.cone, coneM, [flameR, Math.min(1.0, flameG + 0.20), Math.min(1.0, flameB + 0.25), Math.min(0.98, 0.74 * st.intensity * cutBoost * fireGain)], [cutShow ? 1.94 : 1.38, -1.0], viewProj);

                // 3. Flash da vela & frente de onda radial de explosão
                const shockSpan = isFineTunerCombustion ? 0.42 : 0.24;
                if (st.cycAng < shockSpan) {
                    const shockProg = st.cycAng / shockSpan;
                    const spAlpha = 1.0 - shockProg;
                    const spD = deckTop - 0.022;
                    const spR = c.cylR * (0.24 + 0.34 * spAlpha);
                    const sparkM = this.matTRS(c.x, spD * cosA + cylExpY, c.zOff + spD * sinA, 0, 0, 0, spR, spR, spR);
                    const sparkCol: Color4 = isDieselGlow
                        ? [1.0, 0.90, 0.48, 0.98 * spAlpha]
                        : [0.85, 0.96, 1.0, 0.98 * spAlpha];
                    this.drawItem(this.meshes.sphere, sparkM, sparkCol, [2.0, -1.0], viewProj);

                    const waveR = c.cylR * (0.24 + 0.70 * shockProg);
                    const waveM = this.matTRS(c.x, spD * cosA + cylExpY, c.zOff + spD * sinA, c.angle, 0, 0, waveR, Math.max(0.03, chamberH * 0.62), waveR);
                    this.drawItem(this.meshes.sphere, waveM, [1.0, 0.82, 0.38, Math.min(0.95, 0.72 * spAlpha * cutBoost)], [1.95, -1.0], viewProj);
                }

                // 4. Brasas / núcleos de explosão turbulentos dentro do cilindro
                if (lowPerf < 0.5) {
                    const latY = -sinA, latZ = cosA;
                    const kCnt = isFineTunerCombustion ? 8 : 5;
                    for (let k = 0; k < kCnt; k++) {
                        const kf = k / kCnt;
                        const swirlAng = this.crankAngle * 9.5 + k * (Math.PI * 2 / kCnt) + c.x * 2.9;
                        const kProg = (cool * 1.25 + kf * 0.62) % 1.0;
                        const kd = deckTop - 0.022 - Math.max(0.02, chamberH - 0.04) * kProg;
                        const krOff = c.cylR * (0.20 + 0.46 * Math.sin(kProg * Math.PI));
                        const kx = c.x + Math.cos(swirlAng) * krOff;
                        const kRadOff = Math.sin(swirlAng) * krOff;
                        const ky = kd * cosA + kRadOff * latY + cylExpY;
                        const kz = c.zOff + kd * sinA + kRadOff * latZ;
                        const kSize = c.cylR * ((isFineTunerCombustion ? 0.16 : 0.14) + 0.12 * st.intensity) * (1.0 - 0.32 * kProg);
                        const km = this.matTRS(kx, ky, kz, 0, 0, 0, kSize, kSize, kSize);
                        this.drawItem(
                            this.meshes.sphere,
                            km,
                            [flameR, Math.min(1.0, flameG + 0.24), Math.min(1.0, flameB + 0.26), Math.min(0.98, 0.80 * st.intensity * cutBoost)],
                            [cutShow ? 1.92 : 1.38, -1.0],
                            viewProj
                        );
                    }
                }
            } else if (st.phase === 'comp') {
                if (!isFineTunerCombustion) {
                    const cmpCoreM = this.matTRS(c.x, chamberMid * cosA + cylExpY, c.zOff + chamberMid * sinA, c.angle, 0, 0, c.cylR * 0.72, chamberH * 0.82, c.cylR * 0.72);
                    this.drawItem(this.meshes.sphere, cmpCoreM, [1.0, 0.16, 0.10, (cutShow ? 0.46 : 0.24) * st.progress], [1.25 + 0.45 * st.progress, -1.0], viewProj);
                } else if (st.progress > 0.84) {
                    // Ignição elétrica pré-PMS na vela pouco antes da detonação
                    const pre = (st.progress - 0.84) / 0.16;
                    const spD = deckTop - 0.02;
                    const spR = c.cylR * (0.14 + 0.20 * pre);
                    const spM = this.matTRS(c.x, spD * cosA + cylExpY, c.zOff + spD * sinA, 0, 0, 0, spR, spR, spR);
                    this.drawItem(this.meshes.sphere, spM, [0.76, 0.95, 1.0, 0.92 * pre], [2.0, -1.0], viewProj);
                }
            } else if (st.phase === 'int') {
                if (!isFineTunerCombustion) {
                    const intCoreM = this.matTRS(c.x, chamberMid * cosA + cylExpY, c.zOff + chamberMid * sinA, c.angle, 0, 0, c.cylR * 0.68, chamberH * 0.80, c.cylR * 0.68);
                    this.drawItem(this.meshes.sphere, intCoreM, [0.16, 0.64, 1.0, (cutShow ? 0.34 : 0.20) * st.intensity], [1.25, -1.0], viewProj);
                    if (lowPerf < 0.5) {
                        const latY = -sinA, latZ = cosA;
                        for (let k = 0; k < 3; k++) {
                            const kProg = (st.progress * 1.2 + k / 3) % 1.0;
                            const kd = deckTop - 0.02 - Math.max(0.02, chamberH - 0.04) * kProg;
                            const angI = this.crankAngle * 6.0 + k * 2.09;
                            const rI = c.cylR * 0.28;
                            const mI = this.matTRS(c.x + Math.cos(angI) * rI, kd * cosA + Math.sin(angI) * rI * latY + cylExpY, c.zOff + kd * sinA + Math.sin(angI) * rI * latZ, 0, 0, 0, c.cylR * 0.13, c.cylR * 0.13, c.cylR * 0.13);
                            this.drawItem(this.meshes.sphere, mI, [0.28, 0.76, 1.0, (cutShow ? 0.42 : 0.24) * st.intensity], [1.35, -1.0], viewProj);
                        }
                    }
                } else if (lowPerf < 0.5) {
                    // Realce luminoso sutil sobre as bolas azuis de admissão no Fine Tuner
                    const latY = -sinA, latZ = cosA;
                    for (let k = 0; k < 6; k++) {
                        const kProg = (st.progress * 1.35 + k / 6) % 1.0;
                        const kd = deckTop - 0.015 - Math.max(0.02, chamberH - 0.03) * kProg;
                        const angI = this.crankAngle * 7.0 + k * ((Math.PI * 2) / 6) + c.x * 1.9;
                        const rI = c.cylR * (0.25 + 0.20 * Math.sin(kProg * Math.PI));
                        const gSz = c.cylR * 0.13;
                        const mI = this.matTRS(c.x + Math.cos(angI) * rI, kd * cosA + Math.sin(angI) * rI * latY + cylExpY, c.zOff + kd * sinA + Math.sin(angI) * rI * latZ, 0, 0, 0, gSz, gSz, gSz);
                        this.drawItem(this.meshes.sphere, mI, [0.26, 0.78, 1.0, (cutShow ? 0.42 : 0.24) * st.intensity], [1.40, -1.0], viewProj);
                    }
                }
            }
        }

        for (const w of this.dynamicWankel) {
            const phi = this.crankAngle + w.phase;
            const ey = w.ecc * Math.cos(phi);
            const ez = w.ecc * Math.sin(phi);
            const rSpin = phi / 3.0;
            const twoPi = Math.PI * 2;
            const flankR = 0.5 * w.rotorR + w.flankBulge;
            const wGain = isFineTunerCombustion ? 1.28 : 1.0;

            for (let k = 0; k < 3; k++) {
                const faceA = (((rSpin + ((k + 0.5) / 3) * twoPi) % twoPi) + twoPi) % twoPi;
                if (faceA < Math.PI * 0.50 || faceA > Math.PI * 0.98) continue;
                const p = (faceA - Math.PI * 0.50) / (Math.PI * 0.48);
                const intens = Math.max(0.22, 1.0 - 0.72 * Math.pow(p, 1.15));
                const ry = ey + Math.cos(faceA) * flankR;
                const rz = ez + Math.sin(faceA) * flankR;
                const [epiY, epiZ] = epitrochoidPoint(faceA, w.R, w.ecc);
                const py = 0.45 * ry + 0.55 * epiY;
                const pz = 0.45 * rz + 0.55 * epiZ;
                const gapHalf = Math.max(0.055 * w.R, Math.hypot(epiY - ry, epiZ - rz) * 0.52);

                const flashM = this.matTRS(w.x, py, pz, faceA, 0, 0, w.rotorW * 0.76, gapHalf, w.R * 0.34);
                const col: Color4 = isDieselGlow
                    ? [1.0, 0.62, 0.18, Math.min(0.98, 0.80 * intens * cutBoost * wGain)]
                    : [1.0, 0.56 + 0.38 * intens, 0.22 + 0.42 * intens, Math.min(0.98, 0.84 * intens * cutBoost * wGain)];
                this.drawItem(this.meshes.sphere, flashM, col, [cutShow ? 1.85 : 1.32, -1.0], viewProj);

                // Centelha dupla Leading & Trailing diretamente nos elétrodos da cintura +Z
                if (p < (isFineTunerCombustion ? 0.24 : 0.16)) {
                    const spA = 1.0 - p / (isFineTunerCombustion ? 0.24 : 0.16);
                    for (const plug of [w.leadPlug, w.trailPlug]) {
                        const spY = plug.y - plug.ny * 0.04 * w.R;
                        const spZ = plug.z - plug.nz * 0.04 * w.R;
                        const spR = 0.088 * w.R * (0.6 + 0.48 * spA);
                        const spM = this.matTRS(w.x, spY, spZ, 0, 0, 0, spR, spR, spR);
                        this.drawItem(this.meshes.sphere, spM, [0.82, 0.96, 1.0, 0.98 * spA], [2.0, -1.0], viewProj);
                    }
                }
            }
        }
        if (
            this.exhaustTips.length &&
            (curViewMode === 'exhaust' || curViewMode === 'all') &&
            !(cadRealism > 0.5 && lowPerf < 0.5 && !this.embedded)
        ) {
            const rpmRatio = this.hooks.getCurrentRpm() / Math.max(1, this.hooks.getMaxRpm() || 6500);
            const nitro = this.config.combustivel === 'Nitrometano';
            const isDieselTip = this.config.combustivel === 'Diesel' || this.config.combustivel === 'Biodiesel';
            const thr = isDieselTip ? 0.40 : nitro ? 0.55 : 0.84;
            if (rpmRatio > thr) {
                const pulse = Math.max(0, Math.sin(this.crankAngle * 1.5) * 0.65 + 0.35);
                if (isDieselTip) {
                    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
                    for (const tip of this.exhaustTips) {
                        for (let p = 0; p < 3; p++) {
                            const drift = ((this.gasFlowPhase * 1.4 + p * 0.33) % 1.0);
                            const puffR = tip.r * (0.95 + drift * 1.45);
                            const puffM = this.matTRS(
                                tip.x + tip.dir * (0.08 + drift * 0.55),
                                tip.y + drift * 0.14,
                                tip.z + Math.sin(drift * 6 + p) * 0.04,
                                0, 0, 0, puffR, puffR, puffR
                            );
                            this.drawItem(this.meshes.sphere, puffM, [0.06, 0.07, 0.09, (1 - drift * 0.7) * 0.76 * pulse], [0.0, 1.0], viewProj);
                        }
                    }
                } else {
                    for (const tip of this.exhaustTips) {
                        const fBoost = tip.hot || nitro ? 1.0 : 0.45;
                        const flLen = (0.16 + 0.28 * pulse) * fBoost;
                        const flM = this.matTRS(tip.x + tip.dir * flLen * 0.45, tip.y, tip.z, 0, 0, -tip.dir * Math.PI * 0.5, tip.r * 0.78, flLen, tip.r * 0.78);
                        const fCol = nitro
                            ? [1.0, 0.64, 0.16, 0.82 * pulse]
                            : [0.36, 0.66, 1.0, 0.75 * pulse * fBoost];
                        this.drawItem(this.meshes.cone, flM, fCol, [0.0, 1.0], viewProj);
                    }
                }
            }
        }
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
    }

    if (
        cadRealism > 0.5 &&
        lowPerf < 0.5 &&
        !this.embedded &&
        (curViewMode === 'exhaust' || curViewMode === 'all') &&
        this.exhaustParticles.getActiveCount() > 0
    ) {
        this.drawParticles(this.exhaustParticles, viewProj);
    }

    if (cutShow) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        this.drawPartListWithAssembly(this.fadedParts, fadeAlpha, false);
        const cullFaces = lowPerf > 0.5 ? [gl.BACK] : [gl.FRONT, gl.BACK];
        for (const cullFace of cullFaces) {
            gl.cullFace(cullFace);
            this.drawPartListWithAssembly(this.staticTrans, 0.25);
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
    ctx.translate(w * 0.35 - this.cam.panX * 40, h * 0.50 - this.cam.panY * 40);
    ctx.scale(this.cam.zoom * 55, this.cam.zoom * 55);
    const cy = Math.cos(this.cam.yaw), sy = Math.sin(this.cam.yaw);
    const cp = Math.cos(this.cam.pitch), sp = Math.sin(this.cam.pitch);
    const proj = (x: number, y: number, z: number) => {
        const rx = x * cy + z * sy;
        const rz = -x * sy + z * cy;
        const ry = y * cp - rz * sp;
        return [rx, -ry];
    };
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.03;
    for (const c of this.dynamicCyls) {
        const phi = this.crankAngle + c.phase;
        const yP = (c.rodLen + c.crankR * Math.cos(phi - c.angle)) * Math.cos(c.angle);
        const zP = c.zOff + (c.rodLen + c.crankR * Math.cos(phi - c.angle)) * Math.sin(c.angle);
        const [px, py] = proj(c.x, yP, zP);
        ctx.beginPath();
        ctx.arc(px, py, c.cylR * 0.7, 0, Math.PI * 2);
        ctx.stroke();
    }
    for (const w of this.dynamicWankel) {
        const phi = this.crankAngle + w.phase;
        const ey = w.ecc * Math.cos(phi);
        const ez = w.ecc * Math.sin(phi);
        const rSpin = phi / 3.0;
        ctx.beginPath();
        for (let k = 0; k <= 3; k++) {
            const a = rSpin + ((k % 3) * Math.PI * 2) / 3;
            const [px, py] = proj(w.x, ey + Math.cos(a) * w.rotorR, ez + Math.sin(a) * w.rotorR);
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.stroke();
    }
    ctx.restore();
}
}
