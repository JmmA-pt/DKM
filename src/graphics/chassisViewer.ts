/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  BRAKE_MATERIAL_SPECS,
  BRAKE_TYPE_SPECS,
  CHASSIS_BODY_TYPE_SPECS,
  CHASSIS_FRAME_TYPE_SPECS,
  CHASSIS_MATERIAL_SPECS,
  computeChassisEngineDims,
  DEFAULT_CHASSIS_CONFIG,
  DIFF_MATERIAL_SPECS,
  DIFF_TYPE_SPECS,
  DRIVETRAIN_MATERIAL_SPECS,
  DRIVETRAIN_TYPE_SPECS,
  ENGINE_POSITION_SPECS,
  SUSPENSION_MATERIAL_SPECS,
  SUSPENSION_TYPE_SPECS,
  type ChassisEngineDims,
} from '../physics/chassisPhysics';
import {
  TIRE_COMPOUND_SPECS,
  tireRadiusMm,
  WHEEL_DESIGN_SPECS,
  WHEEL_FINISH_SPECS,
  WHEEL_MATERIAL_SPECS,
  wheelSetupOf,
} from '../physics/wheelPhysics';
import { engineEnvelopeOf, fitChassisToEngine, isTubular, layoutTubular, type TubularLayout } from '../physics/tubularChassis';
import { appState } from '../state/appState';
import type { ChassisConfig, EngineSnapshot, EvConfig, IceConfig } from '../types/powertrain';
import {
  buildBrakeCaliperMesh,
  buildBrakeHatMesh,
  buildBrakeRotorMesh,
  buildCvBootMesh,
  buildDiffCoverMesh,
  buildDiffHousingMesh,
  buildHelicalSpringMesh,
  buildHypoidRingGearMesh,
  buildInboardRockerMesh,
  buildKnuckleUprightMesh,
  buildMonocoqueTubMesh,
  buildShockTowerMesh,
  buildSwayBarMesh,
  buildSweptFrameRailMesh,
  railRise,
  buildWishboneArmMesh,
} from './chassisMesh';
import { EvMotor3DViewer } from './evViewer';
import { IceMotor3DViewer } from './iceViewer';
import { buildStudioEnvironment } from './studioEnvironment';
import { buildTubularFrame } from './tubularFrame';
import { ExhaustParticleSystem, explodeTips, type ExhaustEmitterTip } from './particleSystem';
import { resolveExhaustMuffler } from '../physics/icePhysics';
import {
  BaseMotor3DViewer,
  type Color4,
  type MeshBuffer,
  type MeshData,
  type PartInspectMeta,
  type ScenePart,
  type Spec2,
  type Vec3,
} from './webglCore';
import { buildRimMesh, buildTireMesh, WHEEL_UNITS_PER_MM } from './wheelMesh';

export type ChassisFocusView = 'all' | 'drivetrain' | 'diff' | 'brakes' | 'suspension';

export interface ChassisViewerHooks {
  isActiveMode: () => boolean;
  isRollRunning: () => boolean;
  isBraking: () => boolean;
  isEngineOn?: () => boolean;
  getEngineRpm?: () => number;
  getThrottlePct?: () => number;
  getGear?: () => number;
  getOutputDriveScale?: () => number;
  getWheelSpeedKmh: () => number;
  getBrakeHeat: () => number;
  onTick: (dt: number, now: number) => void;
  stageId?: string;
  dashboardMainId?: string;
}

const C_FRAME_DARK: Color4 = [0.14, 0.16, 0.20, 1.0];
const C_FRAME_ALUM: Color4 = [0.58, 0.62, 0.68, 1.0];
const C_ENGINE_BLOCK: Color4 = [0.36, 0.40, 0.46, 1.0];
const C_ENGINE_VALVE: Color4 = [0.84, 0.20, 0.16, 1.0];
const C_INTAKE_PLENUM: Color4 = [0.18, 0.21, 0.26, 1.0];
const C_EXHAUST_PIPE: Color4 = [0.70, 0.48, 0.34, 1.0];
const C_TURBO_HOUSING: Color4 = [0.76, 0.80, 0.86, 1.0];
const C_CHROME_PIPE: Color4 = [0.82, 0.85, 0.90, 1.0];
const C_PIPE_SILICONE: Color4 = [0.14, 0.56, 0.88, 1.0];
const C_FILTER_CONE: Color4 = [0.84, 0.16, 0.18, 1.0];
const C_EV_STATOR: Color4 = [0.18, 0.48, 0.56, 1.0];
const C_HV_ORANGE: Color4 = [0.94, 0.44, 0.12, 1.0];
const C_HUB_STEEL: Color4 = [0.74, 0.78, 0.84, 1.0];
const C_GOLD_BOBBIN: Color4 = [0.88, 0.68, 0.24, 1.0];
const C_TEAL_EDIF: Color4 = [0.18, 0.80, 0.74, 1.0];
const C_CG_GLOW: Color4 = [0.22, 0.84, 0.96, 1.0];

/** World units per unit of the garage models, so that their size matches this car's. */
const ICE_SCALE = 0.267;
const EV_SCALE = 0.427;
/** Frame mm of the tubular layout per scene unit. */
const FRAME_MM = 2700 / 3.1;

/** The garage viewers name the same settings in camelCase. */
function toViewerConfig(config: object): Record<string, any> {
  return Object.fromEntries(
    Object.entries(config).map(([key, v]) => [key.replace(/_(.)/g, (_, c: string) => c.toUpperCase()), v])
  );
}

const S_MATTE: Spec2 = [0.22, 16];
const S_CAST: Spec2 = [0.42, 32];
const S_PAINT: Spec2 = [0.64, 52];
const S_CNC: Spec2 = [0.78, 68];
const S_CHROME: Spec2 = [0.90, 82];

const C_TYRE: Color4 = [0.045, 0.048, 0.055, 1.0];
const S_TYRE: Spec2 = [0.20, 14];
const WHEEL_Y = -0.78;
/** Air under a tubular frame with the ride height at zero. */
const CLEARANCE_MM = 120;
/** The other frames: depth of the rails (scene units) and air under them. */
const RAIL_FRAMES: Partial<Record<ChassisConfig['frame_type'], { depth: number; clearanceMm: number }>> = {
  perimeter_rails: { depth: 0.115, clearanceMm: 130 },
  twin_spar_backbone: { depth: 0.115, clearanceMm: 130 },
  monocoque_tub: { depth: 0.125, clearanceMm: 110 },
  spaceframe_honeycomb: { depth: 0.125, clearanceMm: 110 },
  ladder_heavy: { depth: 0.165, clearanceMm: 200 },
};
/** Side of the car where the front propshaft runs, past gearbox and engine. */
const SHAFT_Z = 0.25;
/** Twin dyno rollers under each wheel: radius and distance from the axle along the car. */
const ROLLER_R = 0.132;
const ROLLER_X = 0.175;

const discRadius = (discMm: number) => discMm * 0.5 * WHEEL_UNITS_PER_MM;

export class Chassis3DViewer extends BaseMotor3DViewer {
  public config: ChassisConfig = { ...DEFAULT_CHASSIS_CONFIG };
  public engineSnapshot: EngineSnapshot | null = null;
  public focusView: ChassisFocusView = 'all';
  /** The config as asked for; `config` is what gets built, with a tubular frame grown to hold the engine. */
  private given: ChassisConfig | null = null;
  private built: ChassisConfig | null = null;
  private tubular: TubularLayout | null = null;
  /** How far the engine reaches below its crank line. */
  private sumpMm = 155;
  /** A mid engine's gearbox reaches the rear axle and holds the differential: no propshaft. */
  private transaxle = false;
  private readonly hooks: ChassisViewerHooks;
  private wheelAngle = 0;
  private engineAngle = 0;
  private ownedMeshes: MeshBuffer[] = [];
  private cadDyn: {
    frontRotor: MeshBuffer;
    frontHat: MeshBuffer;
    rearRotor: MeshBuffer;
    rearHat: MeshBuffer;
    diffRingGear: MeshBuffer;
    cvBoot: MeshBuffer;
  } | null = null;
  /** Kept across rebuilds: the tyre and rim solids only change with their own inputs. */
  private wheelMeshes: {
    key: string;
    frontTire: MeshBuffer;
    rearTire: MeshBuffer;
    frontRim: MeshBuffer;
    rearRim: MeshBuffer;
  } | null = null;
  private iceModel: IceMotor3DViewer | null = null;
  private evModel: EvMotor3DViewer | null = null;
  /** The garage's own engine model in its place in this car (CAD realism); null with the simple engine. */
  private cad: {
    model: IceMotor3DViewer | EvMotor3DViewer;
    pos: Vec3;
    scale: number;
    /** Gearbox towards the front, for an engine behind the rear axle. */
    turned: boolean;
    /** End of the gearbox. */
    tailX: number;
    /** Underside of the sump, below the crankshaft. */
    sumpDepth: number;
    /** Axles with a differential, and whether the model brings its own. */
    axles: { front: boolean; rear: boolean };
    ownDiffs: boolean;
    /** The gearbox drives the wheels. Not in electric cars, nor in hybrids whose engine only charges. */
    geared: boolean;
    /** The hybrid's own motor turns the front axle. */
    frontMotor: boolean;
  } | null = null;
  private explodeGuides: Array<{ base: Vec3; delta: Vec3; col: Color4 }> = [];
  private exhaustTips: ExhaustEmitterTip[] = [];
  private exhaustParticles = new ExhaustParticleSystem(280);

  private clearOwnedMeshes(): void {
    for (const m of this.ownedMeshes) {
      this.releaseMesh(m);
    }
    this.ownedMeshes = [];
    this.cadDyn = null;
  }

  private uploadOwned(data: MeshData): MeshBuffer {
    const m = this.makeMesh(data);
    this.ownedMeshes.push(m);
    return m;
  }

  /** Size and place of the wheels of each axle, in scene units. */
  private wheelSpec() {
    const setup = wheelSetupOf(this.config);
    const axle = (rimIn: number, widthMm: number, aspect: number) => {
      const radiusMm = tireRadiusMm(rimIn, widthMm, aspect);
      const outerR = radiusMm * WHEEL_UNITS_PER_MM;
      const halfW = widthMm * WHEEL_UNITS_PER_MM * 0.5;
      return {
        radiusMm,
        outerR,
        rimR: rimIn * 12.7 * WHEEL_UNITS_PER_MM,
        halfW,
        // Wheel centre outboard of the track line; narrow tyres move out so the spokes keep depth in front of the caliper
        off: Math.max(halfW - 0.05, 0.168 - 0.86 * halfW),
        rollerY: WHEEL_Y - Math.sqrt((outerR + ROLLER_R) ** 2 - ROLLER_X ** 2),
        size: `${widthMm}/${aspect} R${rimIn}`,
      };
    };
    return {
      setup,
      front: axle(setup.wheel_front_in, setup.tire_front_width_mm, setup.tire_front_aspect),
      rear: axle(setup.wheel_rear_in, setup.tire_rear_width_mm, setup.tire_rear_aspect),
    };
  }

  private buildWheelMeshes(): void {
    const { setup, front, rear } = this.wheelSpec();
    const detail = appState.isPerfEnabled() ? 'lo' : 'hi';
    const tyre = ({ outerR, rimR, halfW }: typeof front) => ({ outerR, rimR, halfW, compound: setup.tire_compound });
    const rim = ({ rimR, halfW, off }: typeof front) => ({
      rimR,
      halfW,
      design: setup.wheel_design,
      faceBackZ: 0.118 - off,
    });
    const tyres = [tyre(front), tyre(rear)] as const;
    const rims = [rim(front), rim(rear)] as const;
    const key = JSON.stringify([detail, tyres, rims]);
    const old = this.wheelMeshes;
    if (old?.key === key) return;
    if (old) {
      for (const m of new Set([old.frontTire, old.rearTire, old.frontRim, old.rearRim])) this.releaseMesh(m);
    }
    const same = (p: object, q: object) => JSON.stringify(p) === JSON.stringify(q);
    const frontTire = this.makeMesh(buildTireMesh(tyres[0], detail));
    const frontRim = this.makeMesh(buildRimMesh(rims[0], detail));
    this.wheelMeshes = {
      key,
      frontTire,
      rearTire: same(...tyres) ? frontTire : this.makeMesh(buildTireMesh(tyres[1], detail)),
      frontRim,
      rearRim: same(...rims) ? frontRim : this.makeMesh(buildRimMesh(rims[1], detail)),
    };
  }

  private addSolidPart(
    target: ScenePart[],
    mesh: MeshBuffer,
    model: Float32Array,
    color: Color4,
    spec: Spec2,
    meta?: PartInspectMeta,
    hoverBoxes?: Float32Array[]
  ): void {
    target.push({ type: 'bevelBox', model, mesh, hoverBoxes, color, spec, meta });
  }

  private registerGuide(base: Vec3, meta?: PartInspectMeta, col: Color4 = C_CG_GLOW): void {
    if (!meta?.explode) return;
    const [dx, dy, dz] = meta.explode;
    if (Math.hypot(dx, dy, dz) < 0.14) return;
    this.explodeGuides.push({ base, delta: [dx, dy, dz], col });
  }

  private drawExplodeGuides(exp: number): void {
    if (exp < 0.04 || this.explodeGuides.length === 0) return;
    const gl = this.gl;
    if (!gl) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const alpha = Math.min(0.62, exp * 0.68);
    for (const g of this.explodeGuides) {
      const dx = g.delta[0] * exp;
      const dy = g.delta[1] * exp;
      const dz = g.delta[2] * exp;
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.06) continue;
      const ux = dx / len;
      const uy = dy / len;
      const uz = dz / len;
      const mx = g.base[0] + dx * 0.5;
      const my = g.base[1] + dy * 0.5;
      const mz = g.base[2] + dz * 0.5;
      const ax = uz;
      const az = -ux;
      const axisLen = Math.hypot(ax, az);
      const m =
        axisLen < 1e-4
          ? this.matTRS(mx, my, mz, uy < 0 ? Math.PI : 0, 0, 0, 0.006, len, 0.006)
          : this.matAxisAngle(
              mx,
              my,
              mz,
              ax,
              0,
              az,
              Math.acos(Math.max(-1, Math.min(1, uy))),
              0.006,
              len,
              0.006
            );
      this.drawItem(this.meshes.cyl, m, [g.col[0], g.col[1], g.col[2], alpha], [0.9, -1.0]);
      // Datum anchor dots at mount origin & exploded part origin
      this.drawItem(
        this.meshes.sphere,
        this.matTRS(g.base[0], g.base[1], g.base[2], 0, 0, 0, 0.018, 0.018, 0.018),
        [g.col[0], g.col[1], g.col[2], alpha],
        [0.9, -1.0]
      );
      this.drawItem(
        this.meshes.sphere,
        this.matTRS(g.base[0] + dx, g.base[1] + dy, g.base[2] + dz, 0, 0, 0, 0.016, 0.016, 0.016),
        [g.col[0], g.col[1], g.col[2], alpha],
        [0.9, -1.0]
      );
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  constructor(canvas: HTMLCanvasElement, hooks: ChassisViewerHooks) {
    super(
      canvas,
      hooks.stageId || 'chassis-motor-bg-stage',
      hooks.dashboardMainId || 'chassis-dashboard-main'
    );
    this.hooks = hooks;
    this.baseDist = 6.9;
    this.defaultCam.yaw = -0.68;
    this.defaultCam.pitch = 0.36;
    this.setRightPanelVisible(true, true);
    this.cam = { ...this.defaultCam };
    this.targetCam = { ...this.defaultCam };
    this.initBase();
  }

  private mountCadModel(): void {
    this.cad = null;
    const snap = this.engineSnapshot;
    if (!this.gl || !snap || !appState.isCadRealismEnabled()) return;
    const h = this.hooks;
    const hooks = {
      isActiveMode: () => false,
      isOn: () => Boolean(h.isEngineOn?.()),
      getCurrentRpm: () => h.getEngineRpm?.() ?? 0,
      getMaxRpm: () => Number(this.engineSnapshot?.config.max_rpm),
      getIdleRpm: () => 880,
      getThrottlePct: () => (h.isBraking() ? 0 : 100),
      isRegening: h.isBraking,
      getSlowMo: () => 1,
      getCurrentGear: h.getGear,
      getOutputDriveScale: h.getOutputDriveScale,
      onTick: () => {},
    };
    const c = this.config;
    const { frontX, rearX, trackHalfZ } = this.getAxleCoords();
    const wheelY = WHEEL_Y;
    const { crankY: railY, frameY } = this.heights();
    const front = c.drivetrain_type !== 'RWD';
    const rear = c.drivetrain_type !== 'FWD';

    if (snap.mode === 'electric') {
      const { topology } = snap.config as EvConfig;
      const k = EV_SCALE;
      this.evModel ??= new EvMotor3DViewer(this.canvas, hooks, true);
      this.evModel.setConfig({
        ...toViewerConfig(snap.config),
        viewMode: 'all',
        mount: {
          halfWheelbase: rearX / k,
          halfTrack: trackHalfZ / k,
          frontDrive: !rear,
          pack: {
            y: (frameY + 45 / FRAME_MM - wheelY) / k,
            len: (rearX * 2 - 1.15) / k,
            // Between the rails
            width: (this.tubular ? trackHalfZ * 0.98 : Math.max(0.38, trackHalfZ * 0.43) * 2 - 0.14) / k,
          },
        },
      });
      const both = topology !== 'Single' && topology !== 'In-Wheel';
      this.cad = {
        model: this.evModel,
        pos: [0, wheelY, 0],
        scale: k,
        turned: false,
        tailX: 0,
        sumpDepth: 0,
        axles: { front: both || (topology === 'Single' && !rear), rear: both || (topology === 'Single' && rear) },
        ownDiffs: true,
        geared: false,
        frontMotor: false,
      };
      return;
    }

    const { engX, dims } = this.getEngineX(c.engine_position);
    const k = ICE_SCALE * dims.scaleToBay;
    const crankY = railY + 0.01;
    const turned = c.engine_position === 'rear';
    const d = turned ? -1 : 1;
    const hybridType = snap.mode === 'hybrid' ? (snap.config as IceConfig).hybrid_type : null;
    const charges = hybridType === 'EREV Série';
    const eAxle = charges || hybridType === 'PHEV P2+P4';
    // The hybrid's own motor turns the axle away from the engine
    const eFront = turned || c.engine_position === 'mid_rear';
    // Battery under the seats: low when a propshaft passes over it
    let packX0 = eFront ? frontX + 0.35 : -0.425;
    let packX1 = eFront ? Math.max(packX0 + 0.6, engX - 0.6) : 0.925;
    if (this.tubular) {
      const { kind, cabinMm, bayMm } = this.tubular;
      packX0 = frontX + (kind === 'front' ? cabinMm[0] / FRAME_MM : 0.35);
      packX1 = frontX + (kind === 'front' ? cabinMm[1] : bayMm[0]) / FRAME_MM;
    }
    const packY = frameY + 30 / FRAME_MM;
    const lenHalf = ((c.vehicle_length_mm || c.wheelbase_mm + 1920) * 0.5) * (3.1 / 2700);
    this.iceModel ??= new IceMotor3DViewer(this.canvas, hooks, true);
    this.iceModel.setConfig({
      ...toViewerConfig(snap.config),
      hybridEnabled: snap.mode === 'hybrid',
      viewMode: 'all',
      mount: {
        tailX: (d * (lenHalf - 0.05 - engX)) / k,
        coolerBehind: c.engine_position !== 'front',
        axleX: (d * ((eFront ? frontX : rearX) - engX)) / k,
        axleY: (wheelY - crankY) / k,
        axleSide: d * (eFront ? -1 : 1),
        pack: {
          x: (d * ((packX0 + packX1) * 0.5 - engX)) / k,
          y: (packY - crankY) / k,
          len: (packX1 - packX0) / k,
          width: (this.tubular ? 0.78 : 0.62) / k,
        },
      },
    });
    this.cad = {
      model: this.iceModel,
      pos: [engX, crankY, 0],
      scale: k,
      turned,
      tailX: engX + d * this.iceModel.tailEndX * k,
      sumpDepth: -this.iceModel.sumpY * k,
      axles: { front: (front && !charges) || (eAxle && eFront), rear: (rear && !charges) || (eAxle && !eFront) },
      ownDiffs: false,
      geared: !charges,
      frontMotor: eAxle && eFront,
    };
  }

  /** Tailpipes of the garage's own engine, where it sits in the car; the exploded view lifts it whole. */
  private cadExhaustTips(explode?: Vec3): ExhaustEmitterTip[] {
    if (!this.cad || this.cad.model !== this.iceModel) return [];
    const { pos, scale, turned } = this.cad;
    const d = turned ? -1 : 1;
    return this.iceModel.exhaustTips.map((t) => ({
      x: pos[0] + d * t.x * scale,
      y: pos[1] + t.y * scale,
      z: pos[2] + d * t.z * scale,
      dx: d * t.dir,
      dy: 0.04,
      dz: 0,
      r: t.r * scale,
      hot: t.hot,
      explode,
    }));
  }

  /** Crank line, and the lower rails that hang it just off the ground. */
  private heights(): { crankY: number; frameY: number } {
    const { front, rear } = this.wheelSpec();
    const ground = WHEEL_Y - Math.min(front.outerR, rear.outerR) + this.config.ride_height_mm / FRAME_MM;
    if (this.tubular) {
      const frameY = ground + (CLEARANCE_MM + 22) / FRAME_MM;
      return { crankY: frameY - this.tubular.floorMm / FRAME_MM, frameY };
    }
    const { depth, clearanceMm } = RAIL_FRAMES[this.config.frame_type]!;
    const frameY = ground + clearanceMm / FRAME_MM + depth * 0.5;
    // The exhaust of a rear engine runs under its sump
    const under = this.sumpMm + (this.config.engine_position === 'rear' ? 110 : 10);
    return { crankY: frameY + depth * 0.5 + under / FRAME_MM, frameY };
  }

  /** The front propshaft runs beside the engine, to a small differential next to the sump. */
  private sideShaft(): boolean {
    return (
      this.engineSnapshot?.mode !== 'electric' && this.config.drivetrain_type !== 'RWD' &&
      (this.cad?.geared ?? true) && !this.cad?.frontMotor
    );
  }

  private diffSpot(isFront: boolean): { y: number; z: number; scale: number } {
    if (this.cad?.ownDiffs) return { y: WHEEL_Y, z: 0, scale: 1 };
    if (!isFront || !this.sideShaft()) return { y: WHEEL_Y, z: 0, scale: 0.65 };
    // Level with the sump, which the far halfshaft crosses
    const y = this.config.engine_position === 'front' ? Math.min(WHEEL_Y, this.heights().crankY - 0.125) : WHEEL_Y;
    return { y, z: SHAFT_Z + 0.05, scale: 0.45 };
  }

  /** The transfer case sits where the real gearbox ends. */
  private transferCaseX(): number {
    const layout = this.tubular;
    if (layout?.engine && !layout.turned) {
      // Never inside the engine, which in a tubular frame can reach well past the old spots
      const { frontX, rearX } = this.getAxleCoords();
      const tail = this.cad?.tailX ?? this.getEngineX(this.config.engine_position).boxTailX;
      const behindEngine = frontX + (layout.engineXMm + layout.engine.backMm) / FRAME_MM + 0.19;
      return Math.max(behindEngine, Math.min(rearX - 0.32, tail + 0.14));
    }
    if (this.engineSnapshot?.mode === 'electric') return -0.18;
    const { frontX, rearX } = this.getAxleCoords();
    const pos = this.config.engine_position;
    const x = (this.cad?.tailX ?? this.getEngineX(pos).boxTailX) + (pos === 'rear' ? -0.14 : 0.14);
    return Math.max(frontX + 0.45, Math.min(rearX - 0.32, x));
  }

  private drivenAxles(): { front: boolean; rear: boolean } {
    const dt = this.config.drivetrain_type;
    return this.cad?.axles ?? { front: dt !== 'RWD', rear: dt !== 'FWD' };
  }

  /** Parts of the embedded engine are picked too: whichever is nearest. */
  public override pickHoveredPart(clientX: number, clientY: number): { meta: PartInspectMeta; dist: number } | null {
    const own = super.pickHoveredPart(clientX, clientY);
    const engine = this.cad?.model.pickHoveredPart(clientX, clientY);
    return engine && (!own || engine.dist < own.dist) ? engine : own;
  }

  private fitToEngine(): void {
    const snap = this.engineSnapshot;
    const ice = snap && snap.mode !== 'electric' ? (snap.config as IceConfig) : null;
    const hybrid = snap?.mode === 'hybrid';
    // The controller also assigns `config` directly: anything but the last built one is a new request
    if (this.config !== this.built) this.given = this.config;
    this.config = this.built = fitChassisToEngine(this.given!, ice, hybrid);
    this.tubular = isTubular(this.config) ? layoutTubular(this.config, ice, hybrid) : null;
    this.sumpMm = ice ? engineEnvelopeOf(ice, hybrid).downMm * this.getEngineBayDims().scaleToBay : 155;
  }

  public setConfig(next: ChassisConfig): void {
    this.config = { ...next };
    this.rebuildScene();
  }

  public setEngineSnapshot(snap: EngineSnapshot | null): void {
    this.engineSnapshot = snap;
    this.rebuildScene();
  }

  public setFocusView(view: ChassisFocusView): void {
    // Keep camera position/zoom fixed when switching subsystem tabs or pages
    this.focusView = view;
    this._needsRender = true;
  }

  public override resetView(): void {
    this.focusView = 'all';
    this.baseDist = 6.9;
    this.sceneCenterX = 0;
    super.resetView();
  }

  public rebuildEnv(): void {
    const accent: Color4 = [0.22, 0.78, 0.74, 1.0];
    this.setEnvParts(buildStudioEnvironment(this, { floorY: -1.35, accent }));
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
    if (
      targetMinMs > 0 &&
      this._lastFrameMs &&
      now - this._lastFrameMs < targetMinMs &&
      !this._needsRender
    ) {
      requestAnimationFrame((t) => this.loop(t));
      return;
    }
    this._lastFrameMs = now;
    const dt = Math.min(0.033, Math.max(0.001, (now - this.lastTime) * 0.001));
    this.lastTime = now;

    this.hooks.onTick(dt, now);

    const speedKmh = this.hooks.getWheelSpeedKmh();
    if (speedKmh > 0.2) {
      const omega = Math.min(34, speedKmh / 3.6 / (this.wheelSpec().front.radiusMm / 1000));
      this.wheelAngle = (this.wheelAngle + omega * dt) % (Math.PI * 2);
      this.crankAngle = this.wheelAngle;
    }
    const engRpm = this.hooks.getEngineRpm ? this.hooks.getEngineRpm() : speedKmh * 38;
    if (engRpm > 5) {
      const engOmega = Math.min(48, 2.2 + Math.pow(engRpm / 100, 0.56) * 2.8);
      this.engineAngle = (this.engineAngle + engOmega * dt) % (Math.PI * 2);
    }
    this.cad?.model.stepMotion(dt);

    const camMoving = this.stepCamera(dt);
    const exploding = this.stepExplode(dt);
    const isEvSnap = this.engineSnapshot?.mode === 'electric';
    const cadParticlesOn = appState.isCadRealismEnabled() && !perfOn && !isEvSnap;
    if (cadParticlesOn && this.exhaustTips.length > 0) {
      const iceCfg = this.engineSnapshot?.config as Partial<IceConfig> | undefined;
      const maxRpm = Math.max(1000, iceCfg?.max_rpm || 7000);
      const isOnNow = Boolean(this.hooks.isEngineOn ? this.hooks.isEngineOn() : engRpm > 5);
      const thr01 = this.hooks.getThrottlePct
        ? Math.max(0, Math.min(1, this.hooks.getThrottlePct() / 100))
        : 0;
      this.exhaustParticles.updateExhaust({
        dt,
        isOn: isOnNow,
        rpmRatio: Math.max(0, engRpm / maxRpm),
        throttle01: thr01,
        gear: this.hooks.getGear ? this.hooks.getGear() : 1,
        fuel: iceCfg?.combustivel || 'Gasolina 98',
        muffler: resolveExhaustMuffler(iceCfg?.exhaust_type, iceCfg?.exhaust_muffler),
        isRotary: iceCfg?.formato === 'WANKEL',
        isTurbo: /turbo/i.test(iceCfg?.admissao || ''),
        tips: explodeTips(this.exhaustTips, this.getExplodeScale()),
        scale: 0.92,
      });
    } else if (!cadParticlesOn && this.exhaustParticles.getActiveCount() > 0) {
      this.exhaustParticles.clear();
    }
    const shouldRender =
      this._needsRender ||
      camMoving ||
      exploding ||
      speedKmh > 0.2 ||
      engRpm > 5 ||
      this.exhaustParticles.getActiveCount() > 0 ||
      Boolean(this.hooks.isEngineOn && this.hooks.isEngineOn()) ||
      this.hooks.isRollRunning() ||
      this.hooks.isBraking() ||
      this.hooks.getBrakeHeat() > 0.01 ||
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

  private getAxleCoords(): { frontX: number; rearX: number; trackHalfZ: number } {
    const c = this.config;
    const halfWb = 1.55 * ((c.wheelbase_mm || 2700) / 2700);
    const trackHalfZ = 1.08 * ((c.track_width_mm || 1620) / 1620);
    return { frontX: -halfWb, rearX: halfWb, trackHalfZ };
  }

  private getEngineBayDims(): ChassisEngineDims {
    const { frontX, rearX } = this.getAxleCoords();
    const bayAvail = Math.max(1.35, (rearX - frontX) * 0.68);
    const ic =
      this.engineSnapshot?.mode !== 'electric'
        ? (this.engineSnapshot?.config as IceConfig | undefined)
        : null;
    // A tubular frame takes the engine at full size
    return computeChassisEngineDims(ic, this.tubular ? Infinity : bayAvail);
  }

  private getEngineX(pos: ChassisConfig['engine_position']): {
    engX: number;
    boxX: number;
    boxTailX: number;
    dims: ChassisEngineDims;
  } {
    const { frontX, rearX } = this.getAxleCoords();
    const dims = this.getEngineBayDims();
    const isEv = this.engineSnapshot?.mode === 'electric';
    const halfBlock = isEv ? 0.22 : dims.blockLenX * 0.5;
    const bellGap = 0.08;
    const halfGb = (isEv ? 0.32 : dims.gearboxLenX) * 0.5;

    if (this.tubular?.engine) {
      const d = pos === 'rear' ? -1 : 1;
      const engX = frontX + this.tubular.engineXMm / FRAME_MM;
      const boxX = engX + d * (halfBlock + bellGap + halfGb);
      return { engX, boxX, boxTailX: boxX + d * (halfGb + (d > 0 ? 0.08 : 0.06)), dims };
    }
    if (pos === 'mid') {
      const maxEngX = rearX - (halfBlock + bellGap + halfGb * 2 + 0.22);
      const engX = Math.min(-0.18, maxEngX);
      const boxX = engX + halfBlock + bellGap + halfGb;
      return { engX, boxX, boxTailX: boxX + halfGb + 0.08, dims };
    }
    if (pos === 'mid_rear') {
      const engX = rearX - (halfBlock + bellGap + halfGb * 2 + 0.22);
      const boxX = engX + halfBlock + bellGap + halfGb;
      return { engX, boxX, boxTailX: boxX + halfGb + 0.08, dims };
    }
    if (pos === 'rear') {
      const engX = rearX + halfBlock + 0.18;
      const boxX = engX - (halfBlock + bellGap + halfGb);
      return { engX, boxX, boxTailX: boxX - halfGb - 0.06, dims };
    }
    const engX = frontX + halfBlock * 0.78 + 0.12;
    const boxX = engX + halfBlock + bellGap + halfGb;
    return { engX, boxX, boxTailX: boxX + halfGb + 0.08, dims };
  }

  private getMetaMap(): Record<string, PartInspectMeta> {
    const c = this.config;
    const bodySpec = CHASSIS_BODY_TYPE_SPECS[c.chassis_type] || CHASSIS_BODY_TYPE_SPECS.unibody_coupe;
    const frameSpec = CHASSIS_FRAME_TYPE_SPECS[c.frame_type] || CHASSIS_FRAME_TYPE_SPECS.perimeter_rails;
    const bodyMatSpec = CHASSIS_MATERIAL_SPECS[c.chassis_material] || CHASSIS_MATERIAL_SPECS.mild_steel;
    const dtSpec = DRIVETRAIN_TYPE_SPECS[c.drivetrain_type];
    const dtMat = DRIVETRAIN_MATERIAL_SPECS[c.drivetrain_material];
    const brSpec = BRAKE_TYPE_SPECS[c.brake_type];
    const brMat = BRAKE_MATERIAL_SPECS[c.brake_material];
    const dfSpec = DIFF_TYPE_SPECS[c.diff_type];
    const dfMat = DIFF_MATERIAL_SPECS[c.diff_material];
    const suFrontSpec = SUSPENSION_TYPE_SPECS[c.suspension_front_type || c.suspension_type];
    const suRearSpec = SUSPENSION_TYPE_SPECS[c.suspension_rear_type || c.suspension_type];
    const suMat = SUSPENSION_MATERIAL_SPECS[c.suspension_material];
    const engSpec = ENGINE_POSITION_SPECS[c.engine_position];
    const { setup: wheels, front: frontWheel } = this.wheelSpec();
    const rimMat = WHEEL_MATERIAL_SPECS[wheels.wheel_material];
    const rimDesign = WHEEL_DESIGN_SPECS[wheels.wheel_design];
    const compound = TIRE_COMPOUND_SPECS[wheels.tire_compound];

    let engTitlePt = `Conjunto Motor · ${engSpec.labelPt}`;
    let engTitleEn = `Powertrain Unit · ${engSpec.labelEn}`;
    if (appState.isCadRealismEnabled() && this.engineSnapshot) {
      if (this.engineSnapshot.mode === 'electric') {
        const ec = this.engineSnapshot.config as EvConfig;
        engTitlePt = `Motor Elétrico (${ec.topology} · ${ec.motor_type})`;
        engTitleEn = `EV Drive Unit (${ec.topology} · ${ec.motor_type})`;
      } else {
        const ic = this.engineSnapshot.config as IceConfig;
        const fmt = ic.formato === 'WANKEL' ? `Wankel ${ic.cilindros}R` : `${ic.formato}${ic.cilindros}`;
        engTitlePt = `Motor Real CAD · ${fmt} (${ic.admissao})`;
        engTitleEn = `Real CAD Engine · ${fmt} (${ic.admissao})`;
      }
    }

    const engDx = c.engine_position === 'front' ? -0.44 : c.engine_position === 'rear' ? 0.44 : 0.0;
    const engDir = c.engine_position === 'rear' ? -1 : 1;

    return {
      frame: {
        id: 'chassis-frame',
        namePt: `${bodySpec.labelPt} · ${frameSpec.labelPt}`,
        nameEn: `${bodySpec.labelEn} · ${frameSpec.labelEn}`,
        sizePt: `Entre-eixos ${c.wheelbase_mm} mm · Bitola ${c.track_width_mm} mm`,
        sizeEn: `Wheelbase ${c.wheelbase_mm} mm · Track ${c.track_width_mm} mm`,
        matPt: bodyMatSpec.labelPt,
        matEn: bodyMatSpec.labelEn,
        explode: [0, 1.06, 0],
      },
      frontBumper: {
        id: 'chassis-frame',
        namePt: `Para-choques Dianteiro`,
        nameEn: `Front Bumper`,
        sizePt: `Largura ~${c.track_width_mm + 180} mm`,
        sizeEn: `Width ~${c.track_width_mm + 180} mm`,
        matPt: bodyMatSpec.labelPt,
        matEn: bodyMatSpec.labelEn,
        explode: [-0.88, 1.06, 0],
      },
      sideSill: {
        id: 'chassis-frame',
        namePt: `Saias / Longarinas Laterais`,
        nameEn: `Side Skirts & Sill Rails`,
        sizePt: `Entre-eixos ${c.wheelbase_mm} mm`,
        sizeEn: `Wheelbase ${c.wheelbase_mm} mm`,
        matPt: bodyMatSpec.labelPt,
        matEn: bodyMatSpec.labelEn,
        explode: [0, 0.94, 0.64],
      },
      shockTower: {
        id: 'chassis-frame',
        namePt: `Torres de Suspensão (CNC / Estampado)`,
        nameEn: `Strut & Shock Towers`,
        sizePt: `4 cantos · flange de camber`,
        sizeEn: `4 corners · camber plate flange`,
        matPt: bodyMatSpec.labelPt,
        matEn: bodyMatSpec.labelEn,
        explode: [0.34, 1.44, 0.28],
      },
      rollCage: {
        id: 'chassis-frame',
        namePt: `Gaiola Estrutural / Spaceframe`,
        nameEn: `Structural Roll Cage / Spaceframe`,
        sizePt: `${frameSpec.labelPt}`,
        sizeEn: `${frameSpec.labelEn}`,
        matPt: bodyMatSpec.labelPt,
        matEn: bodyMatSpec.labelEn,
        explode: [0, 1.76, 0],
      },
      engineUnit: {
        id: 'chassis-engine-pos',
        namePt: engTitlePt,
        nameEn: engTitleEn,
        sizePt: `Equilíbrio ${c.weight_balance_front_pct}% F / ${100 - c.weight_balance_front_pct}% T`,
        sizeEn: `Balance ${c.weight_balance_front_pct}% F / ${100 - c.weight_balance_front_pct}% R`,
        matPt: 'Bloco Alumínio + Cabeça Reforçada',
        matEn: 'Alloy Block & Reinforced Head',
        // The real engine stays in one piece and goes clear of the frame
        explode: [engDx, this.cad && !this.cad.ownDiffs ? 1.3 + this.cad.sumpDepth : 0.72, 0],
      },
      engineIntake: {
        id: 'chassis-engine-pos',
        namePt: `Admissão & Filtro Cónico`,
        nameEn: `Cold-Air Intake & Cone Filter`,
        sizePt: `Tubagem mandrilada`,
        sizeEn: `Mandrel-bent piping`,
        matPt: 'Alumínio Polido / Silicone',
        matEn: 'Polished Alloy / Silicone',
        explode: [engDx - 0.12, 1.28, 0.48],
      },
      engineBoost: {
        id: 'chassis-engine-pos',
        namePt: `Intercooler & Tubagem Boost`,
        nameEn: `Intercooler & Charge Piping`,
        sizePt: `Núcleo frontal/lateral`,
        sizeEn: `Front/side-mount core`,
        matPt: 'Alumínio Soldado TIG',
        matEn: 'TIG-Welded Aluminum',
        explode: [engDx - 0.56, 0.86, -0.58],
      },
      engineExhaust: {
        id: 'chassis-engine-pos',
        namePt: `Coletores & Linha de Escape`,
        nameEn: `Headers & Exhaust System`,
        sizePt: `Saída traseira dupla`,
        sizeEn: `Dual rear exit`,
        matPt: 'Aço Inox / Inconel',
        matEn: 'Stainless / Inconel',
        explode: [engDx + 0.48, -0.24, 0.68],
      },
      enginePulleys: {
        id: 'chassis-engine-pos',
        namePt: `Polias, Ventoinha & Volante`,
        nameEn: `Pulleys, Cooling Fan & Flywheel`,
        sizePt: `Sincronizado c/ RPM`,
        sizeEn: `RPM-synced drive`,
        matPt: 'Aço Forjado / Alumínio CNC',
        matEn: 'Forged Steel / CNC Alloy',
        explode: [engDx - 0.62, 0.72, 0],
      },
      gearbox: {
        id: 'chassis-drivetrain',
        namePt: `Caixa de Velocidades`,
        nameEn: `Transmission / Gearbox`,
        sizePt: `Perdas ${dtSpec.lossPct.toFixed(1)}% · Arranque ×${dtSpec.launchMult.toFixed(2)}`,
        sizeEn: `Loss ${dtSpec.lossPct.toFixed(1)}% · Launch ×${dtSpec.launchMult.toFixed(2)}`,
        matPt: dtMat.labelPt,
        matEn: dtMat.labelEn,
        explode: [engDx + engDir * 0.40, -0.22, 0],
      },
      drivetrain: {
        id: 'chassis-drivetrain',
        namePt: `Tração · ${dtSpec.labelPt}`,
        nameEn: `Drivetrain · ${dtSpec.labelEn}`,
        sizePt: `Perdas ${dtSpec.lossPct.toFixed(1)}% · Arranque ×${dtSpec.launchMult.toFixed(2)}`,
        sizeEn: `Loss ${dtSpec.lossPct.toFixed(1)}% · Launch ×${dtSpec.launchMult.toFixed(2)}`,
        matPt: dtMat.labelPt,
        matEn: dtMat.labelEn,
        explode: [0, -0.46, 0],
      },
      transferCase: {
        id: 'chassis-drivetrain',
        namePt: `Caixa de Transferência / Diff Central`,
        nameEn: `Transfer Case / Center Diff`,
        sizePt: `${dtSpec.labelPt}`,
        sizeEn: `${dtSpec.labelEn}`,
        matPt: dtMat.labelPt,
        matEn: dtMat.labelEn,
        explode: [0, -0.52, 0.28],
      },
      halfshaft: {
        id: 'chassis-drivetrain',
        namePt: `Semieixos & Foles CV`,
        nameEn: `CV Halfshafts & Boots`,
        sizePt: `${dtSpec.labelPt}`,
        sizeEn: `${dtSpec.labelEn}`,
        matPt: dtMat.labelPt,
        matEn: dtMat.labelEn,
        explode: [0.44, -0.22, 0.72],
      },
      diffHousing: {
        id: 'chassis-diff',
        namePt: `Diferencial · ${dfSpec.labelPt}`,
        nameEn: `Differential · ${dfSpec.labelEn}`,
        sizePt: `Tração curva ×${dfSpec.lateralMult.toFixed(2)}`,
        sizeEn: `Corner grip ×${dfSpec.lateralMult.toFixed(2)}`,
        matPt: dfMat.labelPt,
        matEn: dfMat.labelEn,
        explode: [0.72, -0.24, 0],
      },
      diffCover: {
        id: 'chassis-diff',
        namePt: `Tampa Aletada do Diferencial`,
        nameEn: `Finned Differential Cover`,
        sizePt: `Dissipação térmica`,
        sizeEn: `Thermal cooling fins`,
        matPt: dfMat.labelPt,
        matEn: dfMat.labelEn,
        explode: [1.18, -0.24, 0],
      },
      diffGears: {
        id: 'chassis-diff-gears',
        namePt: `Coroa Hipoide & Miolo (${dfSpec.labelPt})`,
        nameEn: `Hypoid Ring Gear & Carrier (${dfSpec.labelEn})`,
        sizePt: `Eficiência +${dfMat.effBonusPct.toFixed(1)}%`,
        sizeEn: `Efficiency +${dfMat.effBonusPct.toFixed(1)}%`,
        matPt: dfMat.labelPt,
        matEn: dfMat.labelEn,
        explode: [0.96, -0.34, 0.44],
      },
      brakesRotor: {
        id: 'chassis-brake-rotor',
        namePt: `Discos Ventilados · ${brSpec.labelPt}`,
        nameEn: `Vented Brake Rotors · ${brSpec.labelEn}`,
        sizePt: `F ${c.brake_front_size_mm} mm · T ${c.brake_rear_size_mm} mm`,
        sizeEn: `F ${c.brake_front_size_mm} mm · R ${c.brake_rear_size_mm} mm`,
        matPt: brMat.labelPt,
        matEn: brMat.labelEn,
        explode: [0.46, 0.04, 1.32],
      },
      brakeHat: {
        id: 'chassis-brake-rotor',
        namePt: `Campânula / Cubo Flutuante (5 Per.)`,
        nameEn: `Rotor Hat & 5-Lug Hub Bell`,
        sizePt: `Alumínio Billet / Aço`,
        sizeEn: `Billet Alloy / Steel`,
        matPt: brMat.labelPt,
        matEn: brMat.labelEn,
        explode: [0.46, 0.04, 1.56],
      },
      brakesCaliper: {
        id: 'chassis-brake-caliper',
        namePt: `Pinças Monobloco (F ${c.brake_front_pistons}P · T ${c.brake_rear_pistons}P)`,
        nameEn: `Monoblock Calipers (F ${c.brake_front_pistons}P · R ${c.brake_rear_pistons}P)`,
        sizePt: `Diant. ${c.brake_front_pistons} pistões · Tras. ${c.brake_rear_pistons} pistões`,
        sizeEn: `Front ${c.brake_front_pistons}-piston · Rear ${c.brake_rear_pistons}-piston`,
        matPt: brMat.labelPt,
        matEn: brMat.labelEn,
        explode: [0.46, 0.36, 1.72],
      },
      wheelRim: {
        id: 'chassis-wheel-rim',
        namePt: `Jante · ${rimDesign.labelPt}`,
        nameEn: `Wheel Rim · ${rimDesign.labelEn}`,
        sizePt: frontWheel.size,
        sizeEn: frontWheel.size,
        matPt: rimMat.labelPt,
        matEn: rimMat.labelEn,
        explode: [0.46, 0.04, 2.15],
      },
      wheelTire: {
        id: 'chassis-wheel-tire',
        namePt: `Pneu · ${compound.labelPt}`,
        nameEn: `Tyre · ${compound.labelEn}`,
        sizePt: frontWheel.size,
        sizeEn: frontWheel.size,
        matPt: compound.labelPt,
        matEn: compound.labelEn,
        explode: [0.46, 0.04, 2.62],
      },
      suspension: {
        id: 'chassis-suspension',
        namePt:
          suFrontSpec.id === suRearSpec.id
            ? `Suspensão · ${suFrontSpec.labelPt}`
            : `Susp. F: ${suFrontSpec.labelPt} / T: ${suRearSpec.labelPt}`,
        nameEn:
          suFrontSpec.id === suRearSpec.id
            ? `Suspension · ${suFrontSpec.labelEn}`
            : `Susp. F: ${suFrontSpec.labelEn} / R: ${suRearSpec.labelEn}`,
        sizePt: `Carga lateral ×${(suFrontSpec.lateralMult * 0.54 + suRearSpec.lateralMult * 0.46).toFixed(2)} · ${c.ride_height_mm >= 0 ? '+' : ''}${c.ride_height_mm} mm`,
        sizeEn: `Lateral G ×${(suFrontSpec.lateralMult * 0.54 + suRearSpec.lateralMult * 0.46).toFixed(2)} · ${c.ride_height_mm >= 0 ? '+' : ''}${c.ride_height_mm} mm`,
        matPt: suMat.labelPt,
        matEn: suMat.labelEn,
        explode: [0.42, 0.84, 0.64],
      },
      swayBar: {
        id: 'chassis-suspension',
        namePt: `Barra Estabilizadora`,
        nameEn: `Anti-Roll Sway Bar`,
        sizePt: `Tubular em U`,
        sizeEn: `Bent U-section bar`,
        matPt: suMat.labelPt,
        matEn: suMat.labelEn,
        explode: [0.64, -0.06, 0],
      },
      wishboneLower: {
        id: 'chassis-suspension',
        namePt: `Triângulo Inferior Forjado`,
        nameEn: `Forged Lower Wishbone`,
        sizePt: `Buchas + rótula`,
        sizeEn: `Bushing barrels + ball joint`,
        matPt: suMat.labelPt,
        matEn: suMat.labelEn,
        explode: [0.40, -0.26, 0.56],
      },
      wishboneUpper: {
        id: 'chassis-suspension',
        namePt: `Triângulo Superior Forjado`,
        nameEn: `Forged Upper Wishbone`,
        sizePt: `Geometria camber`,
        sizeEn: `Camber geometry arm`,
        matPt: suMat.labelPt,
        matEn: suMat.labelEn,
        explode: [0.40, 0.34, 0.58],
      },
      knuckle: {
        id: 'chassis-suspension',
        namePt: `Manga de Eixo CNC (Upright)`,
        nameEn: `CNC Steering Knuckle / Upright`,
        sizePt: `Suporte cubo & pinça`,
        sizeEn: `Bearing bore & caliper ears`,
        matPt: suMat.labelPt,
        matEn: suMat.labelEn,
        explode: [0.46, 0.04, 0.94],
      },
    };
  }

  private cornerMeta(meta: PartInspectMeta, signX: number, signZ: number): PartInspectMeta {
    if (!meta.explode) return meta;
    return {
      ...meta,
      explode: [meta.explode[0] * signX, meta.explode[1], meta.explode[2] * signZ],
    };
  }

  /**
   * Renders a round shaft between two 3D points spinning strictly around its own longitudinal axis (with optional stripe collar + concentric carrier bearing).
   */
  private drawSpinningShaftBetween(
    p1: Vec3,
    p2: Vec3,
    radius: number,
    spinAngle: number,
    color: Color4,
    spec: Spec2,
    meta?: PartInspectMeta,
    withCarrier = false
  ): void {
    const dx = p2[0] - p1[0];
    const dy = p2[1] - p1[1];
    const dz = p2[2] - p1[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const mx = (p1[0] + p2[0]) * 0.5;
    const my = (p1[1] + p2[1]) * 0.5;
    const mz = (p1[2] + p2[2]) * 0.5;
    const ux = dx / len;
    const uy = dy / len;
    const uz = dz / len;
    const xyLen = Math.max(1e-6, Math.hypot(ux, uy));
    const rx = Math.atan2(uz, xyLen);
    const rz = -Math.atan2(ux, uy);

    const spinRot = this.matAxisAngle(mx, my, mz, ux, uy, uz, spinAngle, 1, 1, 1);
    const baseCyl = this.matTRS(0, 0, 0, rx, 0, rz, radius, len, radius);
    this.drawDynamicItem(this.meshes.cyl, 'cyl', this.matMul(spinRot, baseCyl), color, spec, meta);

    // Contrasting hexagonal coupling yokes at 25% & 75% rotating concentrically around exact shaft axis (ux, uy, uz)
    for (const frac of [-0.28, 0.28]) {
      const cx = mx + ux * len * frac;
      const cy = my + uy * len * frac;
      const cz = mz + uz * len * frac;
      const yokeSpin = this.matAxisAngle(cx, cy, cz, ux, uy, uz, spinAngle, 1, 1, 1);
      const baseYoke = this.matTRS(0, 0, 0, rx, 0, rz, radius * 1.48, 0.085, radius * 1.48);
      this.drawDynamicItem(
        this.meshes.hex,
        'hex',
        this.matMul(yokeSpin, baseYoke),
        C_GOLD_BOBBIN,
        S_CNC,
        meta
      );
    }

    if (withCarrier) {
      // Torus hole axis defaults to +Z; Rx(PI/2) puts hole onto +Y, then rx/rz aligns +Y onto (ux, uy, uz)
      const baseTorus = this.matTRS(0, 0, 0, Math.PI * 0.5, 0, 0, radius * 1.65, radius * 1.65, radius * 1.9);
      const alignM = this.matTRS(mx, my, mz, rx, 0, rz, 1, 1, 1);
      this.drawDynamicItem(
        this.meshes.torus,
        'torus',
        this.matMul(alignM, baseTorus),
        C_FRAME_ALUM,
        S_CNC,
        meta
      );
    }
  }

  private pushTransmissionAssembly(
    pushOp: (type: any, model: Float32Array, color: Color4, spec: Spec2, meta?: PartInspectMeta) => void,
    engX: number,
    boxX: number,
    railY: number,
    dims: ChassisEngineDims,
    dtSpecColor: Color4,
    gbType: string,
    gbSpeeds: number,
    isRearPos: boolean,
    drivetrainMeta: PartInspectMeta
  ): void {
    const dir = isRearPos ? -1 : 1;
    const len = dims.gearboxLenX;
    const r = dims.gearboxRadius;
    const engBackX = engX + dir * (dims.blockLenX * 0.5);

    // Tapered bellhousing connecting engine block rear face to transmission case
    pushOp(
      'cyl',
      this.matTRS(engBackX + dir * 0.075, railY + 0.02, 0, 0, 0, Math.PI * 0.5, dims.flywheelRadius * 1.04, 0.13, dims.flywheelRadius * 1.04),
      dtSpecColor,
      S_CAST,
      drivetrainMeta
    );
    // Main stepped transmission housing
    pushOp(
      'bevelBox',
      this.matTRS(boxX - dir * len * 0.08, railY + 0.01, 0, 0, 0, 0, len * 0.68, r * 1.55, r * 1.48),
      dtSpecColor,
      S_CNC,
      drivetrainMeta
    );
    // Structural strengthening ribs along gearbox casing
    const ribCount = Math.max(3, Math.min(6, Math.round(gbSpeeds * 0.65)));
    for (let ri = 0; ri < ribCount; ri++) {
      const rx = boxX - dir * len * 0.30 + dir * (ri * len * 0.44) / Math.max(1, ribCount - 1);
      pushOp(
        'bevelBox',
        this.matTRS(rx, railY + 0.015, 0, 0, 0, 0, 0.024, r * 1.72, r * 1.64),
        C_FRAME_ALUM,
        S_CNC,
        drivetrainMeta
      );
    }
    // Deep-sump transmission oil pan
    pushOp(
      'bevelBox',
      this.matTRS(boxX - dir * len * 0.08, railY - r * 0.85, 0, 0, 0, 0, len * 0.56, 0.06, r * 1.25),
      C_FRAME_DARK,
      S_MATTE,
      drivetrainMeta
    );
    // Top shifter linkage turret / selector tower (unless E-CVT)
    if (gbType !== 'E-CVT') {
      pushOp(
        'bevelBox',
        this.matTRS(boxX - dir * len * 0.04, railY + r * 0.92, 0, 0, 0, 0, 0.11, 0.075, 0.09),
        C_GOLD_BOBBIN,
        S_CNC,
        drivetrainMeta
      );
    }
    // Rear tailshaft extension housing + output flange
    pushOp(
      'cyl',
      this.matTRS(boxX + dir * len * 0.36, railY + 0.0, 0, 0, 0, Math.PI * 0.5, r * 0.54, len * 0.34, r * 0.54),
      dtSpecColor,
      S_CNC,
      drivetrainMeta
    );
  }

  private pushEnginePlumbing(
    pushOp: (type: any, model: Float32Array, color: Color4, spec: Spec2, meta?: PartInspectMeta, explodeSignZ?: number) => void,
    engX: number,
    frontX: number,
    rearX: number,
    railY: number,
    railHalfZ: number,
    dualBank: boolean,
    hasTurbo: boolean,
    hasSc: boolean,
    dims: ChassisEngineDims,
    intakeMeta: PartInspectMeta,
    boostMeta: PartInspectMeta,
    exhaustMeta: PartInspectMeta
  ): void {
    const pos = this.config.engine_position;
    const halfLen = dims.blockLenX * 0.5;
    const topY = railY + dims.crankH * 0.32 + dims.deckH;
    const addTube = (
      p1: Vec3,
      p2: Vec3,
      r: number,
      color: Color4,
      spec: Spec2,
      meta: PartInspectMeta,
      signZ = 1
    ) => {
      const dx = p2[0] - p1[0];
      const dy = p2[1] - p1[1];
      const dz = p2[2] - p1[2];
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.01) return;
      const mx = (p1[0] + p2[0]) * 0.5;
      const my = (p1[1] + p2[1]) * 0.5;
      const mz = (p1[2] + p2[2]) * 0.5;
      const nx = dx / len;
      const ny = dy / len;
      const nz = dz / len;
      const rx = Math.atan2(nz, Math.hypot(nx, ny));
      const rz = -Math.atan2(nx, ny);
      pushOp('cyl', this.matTRS(mx, my, mz, rx, 0, rz, r, len, r), color, spec, meta, signZ);
    };

    // ================= 1. MANDREL INTAKE SYSTEM (THROTTLE BODY + COLD-AIR PIPE + CONE FILTER) =================
    const plenumFrontX = engX - halfLen * 0.92;
    const plenumZ = dualBank ? 0.0 : dims.blockWidthZ * 0.72;
    const plenumY = dualBank ? topY + 0.09 : topY + 0.02;

    // Throttle body housing + blue silicone coupler
    pushOp(
      'cyl',
      this.matTRS(plenumFrontX - 0.05, plenumY, plenumZ, 0, 0, Math.PI * 0.5, 0.054, 0.10, 0.054),
      C_TURBO_HOUSING,
      S_CNC,
      intakeMeta
    );
    pushOp(
      'cyl',
      this.matTRS(plenumFrontX - 0.12, plenumY, plenumZ, 0, 0, Math.PI * 0.5, 0.048, 0.055, 0.048),
      C_PIPE_SILICONE,
      S_PAINT,
      intakeMeta
    );

    const elbowP: Vec3 = [
      plenumFrontX - 0.24,
      railY + dims.deckH * 0.88,
      pos === 'front' ? 0.26 : Math.min(railHalfZ - 0.04, 0.34),
    ];
    const filterX =
      pos === 'front'
        ? Math.min(frontX - 0.28, plenumFrontX - 0.30)
        : pos === 'rear'
          ? plenumFrontX - 0.18
          : plenumFrontX - 0.24;
    const filterZ = pos === 'front' ? 0.24 : Math.max(railHalfZ + 0.05, 0.36);
    const filterPos: Vec3 = [filterX, railY + 0.15, filterZ];

    addTube([plenumFrontX - 0.14, plenumY, plenumZ], elbowP, 0.035, C_CHROME_PIPE, S_CHROME, intakeMeta);
    addTube(elbowP, [filterPos[0] + 0.10, filterPos[1] + 0.02, filterPos[2]], 0.035, C_CHROME_PIPE, S_CHROME, intakeMeta);
    pushOp(
      'bevelBox',
      this.matTRS(filterPos[0] - 0.02, filterPos[1] - 0.03, filterPos[2] - 0.04, 0, 0, 0, 0.22, 0.13, 0.03),
      C_FRAME_DARK,
      S_MATTE,
      intakeMeta
    );
    pushOp(
      'cyl',
      this.matTRS(filterPos[0], filterPos[1], filterPos[2], 0, 0, Math.PI * 0.5, 0.068, 0.15, 0.068),
      C_FILTER_CONE,
      S_MATTE,
      intakeMeta
    );
    pushOp(
      'cyl',
      this.matTRS(filterPos[0] - 0.075, filterPos[1], filterPos[2], 0, 0, Math.PI * 0.5, 0.056, 0.028, 0.056),
      C_CHROME_PIPE,
      S_CHROME,
      intakeMeta
    );

    // ================= 2. INTERCOOLER & BOOST CHARGE PIPING (WHEN TURBO / SUPERCOMPRESSOR / TWINCHARGE) =================
    if (hasTurbo || hasSc) {
      const icX = pos === 'front' ? frontX - 0.38 : engX - halfLen - 0.22;
      const icZ = pos === 'front' ? 0 : -(railHalfZ + 0.08);
      const icY = pos === 'front' ? railY - 0.04 : railY + 0.04;
      const icRotY = pos === 'front' ? 0 : Math.PI * 0.5;
      pushOp(
        'bevelBox',
        this.matTRS(icX, icY, icZ, 0, icRotY, 0, 0.10, 0.22, 0.58),
        C_TURBO_HOUSING,
        S_CNC,
        boostMeta
      );
      pushOp(
        'bevelBox',
        this.matTRS(icX, icY, icZ, 0, icRotY, 0, 0.11, 0.24, 0.16),
        C_FRAME_DARK,
        S_MATTE,
        boostMeta
      );
      if (hasTurbo) {
        const turboPt: Vec3 = [engX + halfLen * 0.2, railY + dims.deckH * 0.9, -(dims.blockWidthZ * 0.68)];
        const icIn: Vec3 = pos === 'front' ? [icX + 0.05, icY, -0.25] : [icX + 0.22, icY, icZ];
        const icOut: Vec3 = pos === 'front' ? [icX + 0.05, icY + 0.04, 0.25] : [icX - 0.22, icY + 0.06, icZ];
        addTube(turboPt, icIn, 0.028, C_CHROME_PIPE, S_CHROME, boostMeta);
        addTube(icOut, [plenumFrontX - 0.06, plenumY - 0.02, plenumZ], 0.028, C_CHROME_PIPE, S_CHROME, boostMeta);
        pushOp(
          'cyl',
          this.matTRS(icOut[0], icOut[1], icOut[2], 0, 0, Math.PI * 0.5, 0.036, 0.06, 0.036),
          C_PIPE_SILICONE,
          S_PAINT,
          boostMeta
        );
      }
    }

    // ================= 3. EXHAUST HEADERS, CATALYTIC CONVERTER, MIDPIPE & REAR MUFFLERS =================
    this.exhaustTips = [];
    const bankSides = dualBank ? [-1, 1] : [-1];
    const bankPorts = Math.max(2, Math.min(6, dims.perBank));
    for (const sideSgn of bankSides) {
      const [ex, ey, ez] = exhaustMeta.explode ?? [0, 0, 0];
      const tipExplode = [ex, ey, ez * sideSgn];
      const zPort = sideSgn * Math.max(0.13, dims.blockWidthZ * 0.44);
      const zColl = sideSgn * Math.max(0.26, dims.blockWidthZ * 0.68);
      const yPort = railY + dims.deckH * 0.85;

      if (pos === 'rear') {
        const collPt: Vec3 = [engX + halfLen * 0.65, railY + 0.02, zColl];
        for (let hi = 0; hi < bankPorts; hi++) {
          const px = engX - halfLen * 0.72 + (hi * dims.blockLenX * 0.72) / Math.max(1, bankPorts - 1);
          addTube([px, yPort, zPort], collPt, 0.021, C_EXHAUST_PIPE, S_CHROME, exhaustMeta, sideSgn);
        }
        const muffX = rearX + 0.62;
        const muffZ = sideSgn * 0.28;
        addTube(collPt, [muffX - 0.12, railY - 0.07, muffZ], 0.032, C_EXHAUST_PIPE, S_CHROME, exhaustMeta, sideSgn);
        pushOp(
          'cyl',
          this.matTRS(muffX, railY - 0.07, muffZ, 0, 0, Math.PI * 0.5, 0.078, 0.26, 0.078),
          C_TURBO_HOUSING,
          S_CHROME,
          exhaustMeta,
          sideSgn
        );
        for (const tipDz of [-0.045, 0.045]) {
          addTube(
            [muffX + 0.11, railY - 0.07, muffZ + tipDz],
            [muffX + 0.26, railY - 0.07, muffZ + tipDz],
            0.026,
            C_CHROME_PIPE,
            S_CHROME,
            exhaustMeta,
            sideSgn
          );
          this.exhaustTips.push({
            x: muffX + 0.27,
            y: railY - 0.07,
            z: muffZ + tipDz,
            dx: 1,
            dy: 0.04,
            dz: 0,
            r: 0.036,
            hot: true,
            explode: tipExplode,
          });
        }
      } else {
        const collX = engX + halfLen + 0.08;
        const collPt: Vec3 = [collX, railY + 0.02, zColl];
        for (let hi = 0; hi < bankPorts; hi++) {
          const px = engX - halfLen * 0.76 + (hi * dims.blockLenX * 0.76) / Math.max(1, bankPorts - 1);
          addTube([px, yPort, zPort], collPt, 0.021, C_EXHAUST_PIPE, S_CHROME, exhaustMeta, sideSgn);
        }
        pushOp(
          'cyl',
          this.matTRS(collX, railY + 0.02, zColl, 0, 0, Math.PI * 0.5, 0.044, 0.11, 0.044),
          C_EXHAUST_PIPE,
          S_CAST,
          exhaustMeta,
          sideSgn
        );

        const underZ = sideSgn * 0.22;
        const underY = railY - 0.15;
        const downPt: Vec3 = [collX + 0.20, underY, underZ];
        addTube(collPt, downPt, 0.032, C_EXHAUST_PIPE, S_CHROME, exhaustMeta, sideSgn);

        const catX = Math.min(rearX - 0.42, Math.max(collX + 0.42, (collX + rearX) * 0.52));
        addTube(downPt, [catX - 0.14, underY, underZ], 0.030, C_EXHAUST_PIPE, S_CHROME, exhaustMeta, sideSgn);
        pushOp(
          'cyl',
          this.matTRS(catX, underY, underZ, 0, 0, Math.PI * 0.5, 0.066, 0.28, 0.066),
          C_EXHAUST_PIPE,
          S_CNC,
          exhaustMeta,
          sideSgn
        );

        const bendPt: Vec3 = [rearX - 0.26, underY + 0.03, sideSgn * 0.34];
        const muffX = rearX + 0.34;
        const muffZ = sideSgn * 0.30;
        const muffY = railY - 0.07;
        addTube([catX + 0.14, underY, underZ], bendPt, 0.030, C_CHROME_PIPE, S_CHROME, exhaustMeta, sideSgn);
        addTube(bendPt, [muffX - 0.14, muffY, muffZ], 0.030, C_CHROME_PIPE, S_CHROME, exhaustMeta, sideSgn);

        pushOp(
          'cyl',
          this.matTRS(muffX, muffY, muffZ, 0, 0, Math.PI * 0.5, 0.082, 0.30, 0.082),
          C_TURBO_HOUSING,
          S_CHROME,
          exhaustMeta,
          sideSgn
        );
        for (const tipDz of dualBank ? [0] : [-0.048, 0.048]) {
          addTube(
            [muffX + 0.14, muffY, muffZ + tipDz],
            [muffX + 0.32, muffY, muffZ + tipDz],
            0.028,
            C_CHROME_PIPE,
            S_CHROME,
            exhaustMeta,
            sideSgn
          );
          this.exhaustTips.push({
            x: muffX + 0.33,
            y: muffY,
            z: muffZ + tipDz,
            dx: 1,
            dy: 0.04,
            dz: 0,
            r: 0.038,
            hot: true,
            explode: tipExplode,
          });
        }
      }
    }
  }

  private pushEngineAssembly(
    pushOp: (type: any, model: Float32Array, color: Color4, spec: Spec2, meta?: PartInspectMeta) => void,
    engX: number,
    boxX: number,
    frontX: number,
    rearX: number,
    railY: number,
    railHalfZ: number,
    dims: ChassisEngineDims,
    dtSpecColor: Color4,
    M: Record<string, PartInspectMeta>
  ): void {
    const snap = this.engineSnapshot;
    const isRearPos = this.config.engine_position === 'rear';

    if (snap?.mode === 'electric') {
      const ec = snap.config as EvConfig;
      const dScale = Math.max(0.75, Math.min(1.45, (ec.stator_diam || 250) / 250));
      const lScale = Math.max(0.75, Math.min(1.5, (ec.stack_len || 165) / 165));
      pushOp(
        'bevelBox',
        this.matTRS(0, railY - 0.11, 0, 0, 0, 0, Math.min(2.2, (rearX - frontX) * 0.62), 0.12, 0.74),
        [0.14, 0.18, 0.24, 1.0],
        S_CAST,
        M.engineUnit
      );
      pushOp(
        'cyl',
        this.matTRS(engX, railY + 0.04, 0, Math.PI * 0.5, 0, 0, 0.19 * dScale, 0.39 * lScale, 0.19 * dScale),
        C_EV_STATOR,
        S_CNC,
        M.engineUnit
      );
      for (const side of [-0.215 * lScale, 0.215 * lScale]) {
        pushOp(
          'cyl',
          this.matTRS(engX, railY + 0.04, side, Math.PI * 0.5, 0, 0, 0.205 * dScale, 0.04, 0.205 * dScale),
          C_FRAME_ALUM,
          S_CNC,
          M.engineUnit
        );
      }
      pushOp(
        'bevelBox',
        this.matTRS(engX, railY + 0.04 + 0.205 * dScale, 0, 0, 0, 0, 0.28, 0.078, 0.24),
        C_HV_ORANGE,
        S_PAINT,
        M.engineUnit
      );
      if (ec.topology === 'Dual' || ec.topology === 'Tri' || ec.topology === 'Quad') {
        const oppX =
          this.config.engine_position === 'rear' || this.config.engine_position === 'mid_rear'
            ? frontX + 0.14
            : rearX - 0.14;
        pushOp(
          'cyl',
          this.matTRS(oppX, railY + 0.02, 0, Math.PI * 0.5, 0, 0, 0.175 * dScale, 0.34 * lScale, 0.175 * dScale),
          C_EV_STATOR,
          S_CNC,
          M.engineUnit
        );
      }
      pushOp(
        'cyl',
        this.matTRS(boxX, railY + 0.02, 0, 0, 0, Math.PI * 0.5, 0.16, 0.32, 0.16),
        dtSpecColor,
        S_CNC,
        M.drivetrain
      );
      return;
    }

    const ic = (snap?.config as IceConfig | undefined) || null;
    const fmt = dims.fmt;
    const lenX = dims.blockLenX;
    const cylR = dims.cylRadius;
    const deckH = dims.deckH;
    const crankH = dims.crankH;
    const admissao = ic?.admissao || 'Atmosférico';
    const hasTurbo = admissao.includes('Turbo') || admissao === 'Twincharge';
    const hasSc = admissao.includes('Supercompressor') || admissao === 'Twincharge';
    const gbType = ic?.gearbox_type || 'Manual';
    const gbSpeeds = Math.max(4, Math.min(9, Math.round(Number(ic?.gearbox_speeds) || 6)));

    // Realistic sized multi-part schematic block matching configured layout & cylinder displacement
    pushOp(
      'bevelBox',
      this.matTRS(engX, railY + crankH * 0.22, 0, 0, 0, 0, lenX, crankH * 1.15, dims.blockWidthZ),
      C_ENGINE_BLOCK,
      S_CAST,
      M.engineUnit
    );
    pushOp(
      'bevelBox',
      this.matTRS(engX, railY - crankH * 0.45, 0, 0, 0, 0, lenX * 0.90, crankH * 0.42, dims.blockWidthZ * 0.84),
      C_FRAME_DARK,
      S_MATTE,
      M.engineUnit
    );
    pushOp(
      'bevelBox',
      this.matTRS(engX - lenX * 0.49, railY + crankH * 0.26, 0, 0, 0, 0, 0.045, crankH * 1.05, dims.blockWidthZ * 0.78),
      C_FRAME_ALUM,
      S_CNC,
      M.engineUnit
    );
    if (fmt === 'V' || fmt === 'VR' || fmt === 'W' || fmt === 'B') {
      const sgnArr = [-1, 1];
      const bankTilt = fmt === 'B' ? Math.PI * 0.46 : fmt === 'VR' ? 0.14 : 0.48;
      for (const sgn of sgnArr) {
        pushOp(
          'bevelBox',
          this.matTRS(engX, railY + crankH * 0.48 + deckH * 0.55, sgn * dims.blockWidthZ * 0.34, sgn * bankTilt, 0, 0, lenX * 0.94, 0.09, cylR * 2.2),
          C_ENGINE_VALVE,
          S_PAINT,
          M.engineUnit
        );
      }
    } else {
      pushOp(
        'bevelBox',
        this.matTRS(engX, railY + crankH * 0.32 + deckH + 0.04, 0, 0, 0, 0, lenX * 0.92, 0.085, cylR * 2.1),
        C_ENGINE_VALVE,
        S_PAINT,
        M.engineUnit
      );
    }
    pushOp(
      'cyl',
      this.matTRS(engX, railY + crankH * 0.32 + deckH - 0.02, dims.blockWidthZ * 0.62, 0, 0, Math.PI * 0.5, 0.052, lenX * 0.86, 0.052),
      C_INTAKE_PLENUM,
      S_MATTE,
      M.engineUnit
    );
    this.pushTransmissionAssembly(pushOp, engX, boxX, railY, dims, dtSpecColor, gbType, gbSpeeds, isRearPos, M.gearbox);
    const dualOut =
      fmt === 'V' ||
      fmt === 'VR' ||
      fmt === 'W' ||
      fmt === 'B' ||
      admissao.includes('Biturbo');
    this.pushEnginePlumbing(
      pushOp,
      engX,
      frontX,
      rearX,
      railY,
      railHalfZ,
      dualOut,
      hasTurbo,
      hasSc,
      dims,
      M.engineIntake,
      M.engineBoost,
      M.engineExhaust
    );
  }

  public rebuildScene(): void {
    this.fitToEngine();
    this.mountCadModel();
    // The model shares this WebGL context and has selected its own shaders
    this.gl?.useProgram(this.prog);
    this._boundMesh = null;
    this.clearOwnedMeshes();
    this.explodeGuides = [];
    this.staticOpaque = [];
    this.staticTrans = [];
    if (!this.hasEnv()) {
      this.rebuildEnv();
    }

    const c = this.config;
    const M = this.getMetaMap();
    const dtSpec = DRIVETRAIN_TYPE_SPECS[c.drivetrain_type];
    const dtMat = DRIVETRAIN_MATERIAL_SPECS[c.drivetrain_material];
    const dfSpec = DIFF_TYPE_SPECS[c.diff_type];
    const dfMat = DIFF_MATERIAL_SPECS[c.diff_material];
    const brSpec = BRAKE_TYPE_SPECS[c.brake_type];
    const suFrontSpec = SUSPENSION_TYPE_SPECS[c.suspension_front_type || c.suspension_type];
    const suRearSpec = SUSPENSION_TYPE_SPECS[c.suspension_rear_type || c.suspension_type];
    const suMat = SUSPENSION_MATERIAL_SPECS[c.suspension_material];

    const { frontX, rearX, trackHalfZ } = this.getAxleCoords();
    const wheelY = WHEEL_Y;
    // Engine and gearbox sit on the crank line, the lower rails hang below it
    const { crankY: railY, frameY } = this.heights();
    const { engX, boxX, dims } = this.getEngineX(c.engine_position);

    const layout = this.tubular;
    let railHalfZ = Math.max(0.38, trackHalfZ * 0.43);
    // The rails of a tubular frame open up to clear the engine, short of the tyres
    if (layout?.engine) {
      railHalfZ = Math.min(trackHalfZ - 0.4, Math.max(railHalfZ, (layout.engine.halfWidthMm + 35) / FRAME_MM));
    }
    const lenHalfScene = ((c.vehicle_length_mm || c.wheelbase_mm + 1920) * 0.5) * (3.1 / 2700);
    const frontNoseX = Math.min(frontX - 0.46, -lenHalfScene + 0.08);
    let rearTailX = Math.max(rearX + 0.42, lenHalfScene - 0.08);
    if (layout) rearTailX = Math.max(rearTailX, frontX + layout.tailMm / FRAME_MM);
    const railTotalLen = Math.max(rearX - frontX + 1.08, rearTailX - frontNoseX);
    const railCenterX = (frontNoseX + rearTailX) * 0.5;
    const widHalfScene = ((c.vehicle_width_mm || c.track_width_mm + 260) * 0.5) * 0.00122;
    const outerSillZ = Math.max(railHalfZ + 0.14, widHalfScene * 0.68);
    this.buildWheelMeshes();
    const wheels = this.wheelSpec();

    const pushOp = (
      type: any,
      model: Float32Array,
      color: Color4,
      spec: Spec2,
      meta?: PartInspectMeta,
      explodeSignZ = 1
    ) => {
      const resolvedMeta =
        meta && meta.explode
          ? {
              ...meta,
              explode: [
                meta.explode[0],
                meta.explode[1],
                meta.explode[2] * explodeSignZ,
              ] as Vec3,
            }
          : meta;
      this.staticOpaque.push({ type, model, color, spec, meta: resolvedMeta });
    };

    // ================= 1. CHASSIS RAILS, BODY & FRAME ARCHITECTURE (Scaled by wheelbase_mm, track_width_mm & L×W) =================
    const bodySpec = CHASSIS_BODY_TYPE_SPECS[c.chassis_type] || CHASSIS_BODY_TYPE_SPECS.unibody_coupe;
    const bodyMatSpec = CHASSIS_MATERIAL_SPECS[c.chassis_material] || CHASSIS_MATERIAL_SPECS.mild_steel;
    const frameColor = bodyMatSpec.color;
    const frameFinish = bodyMatSpec.spec;
    const accentColor = bodySpec.color;
    const isLadder = c.frame_type === 'ladder_heavy';
    const isSpaceframe = layout !== null || c.frame_type === 'spaceframe_honeycomb';
    const isMono =
      c.frame_type === 'monocoque_tub' || c.frame_type === 'spaceframe_honeycomb';
    const isBackbone = c.frame_type === 'twin_spar_backbone';

    const addStrut = (
      p1: Vec3,
      p2: Vec3,
      radius: number,
      col: Color4,
      spec: Spec2,
      signZ = 1,
      meta: PartInspectMeta = M.rollCage
    ) => {
      const dx = p2[0] - p1[0];
      const dy = p2[1] - p1[1];
      const dz = p2[2] - p1[2];
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.01) return;
      const ux = dx / len;
      const uy = dy / len;
      const uz = dz / len;
      const mx = (p1[0] + p2[0]) * 0.5;
      const my = (p1[1] + p2[1]) * 0.5;
      const mz = (p1[2] + p2[2]) * 0.5;
      const ax = uz;
      const az = -ux;
      const axisLen = Math.hypot(ax, az);
      const m =
        axisLen < 1e-4
          ? this.matTRS(mx, my, mz, uy < 0 ? Math.PI : 0, 0, 0, radius, len, radius)
          : this.matAxisAngle(
              mx,
              my,
              mz,
              ax,
              0,
              az,
              Math.acos(Math.max(-1, Math.min(1, uy))),
              radius,
              len,
              radius
            );
      pushOp('cyl', m, col, spec, meta, signZ);
    };

    const railHeight = RAIL_FRAMES[c.frame_type]?.depth ?? 0;
    const railWidth = isLadder ? 0.125 : isSpaceframe ? 0.075 : 0.105;
    const effectiveRailZ = isBackbone ? Math.max(0.18, railHalfZ * 0.36) : railHalfZ;

    // Hydroformed swept rails: low along the cabin, up and over the halfshafts at both axles
    const rise = {
      frontAxleX: frontX,
      rearAxleX: rearX,
      kickupH: Math.max(0.05, wheelY + 0.066 + railHeight * 0.5 - frameY),
      kickupSpan: 0.44,
    };
    const railYAt = (x: number) => frameY + (isSpaceframe ? 0 : railRise(x, rise));
    const pushRails = (x0: number, x1: number, halfZ: number) => {
      const mesh = this.uploadOwned(
        buildSweptFrameRailMesh({ ...rise, x0, x1, height: railHeight, width: railWidth, stations: 48 })
      );
      for (const sz of [-halfZ, halfZ]) {
        this.addSolidPart(this.staticOpaque, mesh, this.matTRS(0, frameY, sz, 0, 0, 0, 1, 1, 1), frameColor, frameFinish, M.frame);
      }
    };

    if (isBackbone) {
      // Central spine, forking out to the arms that carry each axle
      const forkF = frontX + 0.56;
      const forkR = rearX - 0.56;
      pushRails(frontX * 0.4, rearX * 0.4, effectiveRailZ);
      pushRails(frontNoseX, forkF + 0.06, railHalfZ);
      pushRails(forkR - 0.06, rearTailX, railHalfZ);
      for (const sz of [-1, 1]) {
        addStrut([frontX * 0.4 - 0.04, frameY, sz * effectiveRailZ], [forkF, frameY, sz * railHalfZ], 0.045, frameColor, frameFinish, sz, M.frame);
        addStrut([rearX * 0.4 + 0.04, frameY, sz * effectiveRailZ], [forkR, frameY, sz * railHalfZ], 0.045, frameColor, frameFinish, sz, M.frame);
      }
    } else if (!isSpaceframe) {
      pushRails(frontNoseX, rearTailX, railHalfZ);
    } else if (!layout) {
      for (const sz of [-railHalfZ, railHalfZ]) {
        pushOp(
          'cyl',
          this.matTRS(railCenterX, frameY, sz, 0, 0, Math.PI * 0.5, 0.042, railTotalLen, 0.042),
          frameColor,
          frameFinish,
          M.frame,
          sz >= 0 ? 1 : -1
        );
      }
    }
    for (const sz of [-effectiveRailZ, effectiveRailZ]) this.registerGuide([railCenterX, frameY, sz], M.frame);

    // Cabin zone dynamically clear of the active engine bay
    const cabFrontX =
      c.engine_position === 'front'
        ? Math.min(0.1, Math.max(frontX + 0.52, engX + dims.blockLenX * 0.5 + 0.16))
        : frontX + 0.38;
    const cabRearX =
      c.engine_position === 'mid' || c.engine_position === 'mid_rear'
        ? Math.max(cabFrontX + 0.88, Math.min(rearX - 0.35, engX - dims.blockLenX * 0.5 - 0.14))
        : Math.max(cabFrontX + 0.95, rearX - 0.28);
    const cabCenterX = (cabFrontX + cabRearX) * 0.5;
    const cabLen = Math.max(0.85, cabRearX - cabFrontX);

    if (isMono) {
      // True hollow sculpted CAD monocoque survival cell tub (floor pan + perimeter sills + bulkheads)
      const tubWidth = Math.max(trackHalfZ * 1.18, outerSillZ * 1.96);
      const tubMesh = this.uploadOwned(buildMonocoqueTubMesh(cabLen, tubWidth, 0.052, 0.26, 0.095));
      this.addSolidPart(
        // See-through in the cutaway, not to hide the real battery
        this.cad ? this.staticTrans : this.staticOpaque,
        tubMesh,
        this.matTRS(cabCenterX, frameY - 0.01, 0, 0, 0, 0, 1, 1, 1),
        frameColor,
        frameFinish,
        M.frame
      );
      if (c.frame_type === 'spaceframe_honeycomb') {
        for (let hi = 0; hi < 5; hi++) {
          const rx = cabFrontX + 0.08 + (hi * (cabLen - 0.16)) / 4;
          pushOp(
            'bevelBox',
            this.matTRS(rx, frameY + 0.005, 0, 0, 0, 0, 0.045, 0.075, tubWidth * 0.96),
            accentColor,
            S_CNC,
            M.frame
          );
        }
      }
    }

    const roofY = frameY + (c.chassis_type === 'hypercar_monocoque' || c.chassis_type === 'open_wheel_buggy' ? 1.064 : 1.244);
    if (layout) {
      const { tubes, nodes } = buildTubularFrame({
        layout,
        railHalfMm: railHalfZ * FRAME_MM,
        sillHalfMm: Math.max(railHalfZ + 0.08, outerSillZ) * FRAME_MM,
        maxHalfMm: (trackHalfZ - 0.05) * FRAME_MM - 45,
        roofMm: (roofY - frameY) * FRAME_MM,
        axleMm: (wheelY - railY) * FRAME_MM,
        tunnelHalfMm: this.sideShaft() ? 320 : 230,
        noseMm: (frontNoseX - frontX) * FRAME_MM,
        tailMm: (rearTailX - frontX) * FRAME_MM,
      });
      const paint: Record<'frame' | 'cage' | 'mount', [Color4, Spec2, PartInspectMeta]> = {
        frame: [frameColor, frameFinish, M.frame],
        cage: [accentColor, S_PAINT, M.rollCage],
        mount: [C_GOLD_BOBBIN, S_CNC, M.frame],
      };
      const at = ([x, y, z]: Vec3): Vec3 => [frontX + x / FRAME_MM, railY + y / FRAME_MM, z / FRAME_MM];
      for (const t of tubes) {
        const [col, spec, meta] = paint[t.part];
        addStrut(at(t.a), at(t.b), t.r / FRAME_MM, col, spec, t.a[2] + t.b[2] < 0 ? -1 : 1, meta);
      }
      for (const n of nodes) {
        const [col, spec, meta] = paint[n.part];
        const r = n.r / FRAME_MM;
        const [x, y, z] = at(n.p);
        pushOp('sphere', this.matTRS(x, y, z, 0, 0, 0, r, r, r), col, spec, meta, n.p[2] < 0 ? -1 : 1);
      }
    } else if (isSpaceframe) {
      // Full triangulated automotive Spaceframe: front bay trusses + cabin roll cage + rear subframe buttresses
      const bayUpperY = railY + 0.44;
      const sillZ = Math.max(railHalfZ + 0.08, outerSillZ);
      const roofZ = sillZ * 0.72;
      const aTopX = Math.min(cabRearX - 0.24, cabFrontX + Math.min(0.46, cabLen * 0.34));
      const bTopX = cabRearX - 0.12;

      for (const sz of [-1, 1]) {
        const rz = sz * railHalfZ;
        const oz = sz * sillZ;
        const rfz = sz * roofZ;
        const noseZ = sz * railHalfZ * 0.76;

        // 1. Front nose & shock-tower triangulated truss
        addStrut([frontNoseX + 0.08, frameY + 0.32, noseZ], [frontX, bayUpperY + 0.02, rz], 0.030, frameColor, frameFinish, sz);
        addStrut([frontX, bayUpperY + 0.02, rz], [cabFrontX, bayUpperY, oz * 0.90], 0.030, frameColor, frameFinish, sz);
        addStrut([frontNoseX, frameY, noseZ], [frontNoseX + 0.08, frameY + 0.32, noseZ], 0.028, frameColor, frameFinish, sz);
        addStrut([frontNoseX, frameY, noseZ], [frontX, bayUpperY + 0.02, rz], 0.024, frameColor, frameFinish, sz);
        // The halfshaft passes between these legs
        for (const dx of [-0.2, 0.2]) addStrut([frontX + dx, frameY, rz], [frontX, bayUpperY + 0.02, rz], 0.030, frameColor, frameFinish, sz);
        addStrut([frontX, frameY, rz], [cabFrontX, bayUpperY, oz * 0.90], 0.024, frameColor, frameFinish, sz);
        addStrut([frontX, bayUpperY + 0.02, rz], [cabFrontX, frameY, rz], 0.024, frameColor, frameFinish, sz);
        addStrut([cabFrontX, frameY, rz], [cabFrontX, bayUpperY, oz * 0.90], 0.032, frameColor, frameFinish, sz);

        // 2. Cabin lower sills, upper beltline, door X-brace & full A/B pillar roll cage
        addStrut([cabFrontX, frameY, oz], [cabRearX, frameY, oz], 0.034, frameColor, frameFinish, sz);
        addStrut([cabFrontX, bayUpperY, oz * 0.90], [cabRearX, bayUpperY, oz * 0.92], 0.032, frameColor, frameFinish, sz);
        addStrut([cabFrontX, frameY, oz], [cabRearX, bayUpperY, oz * 0.92], 0.024, accentColor, S_PAINT, sz);
        addStrut([cabFrontX, bayUpperY, oz * 0.90], [cabRearX, frameY, oz], 0.024, frameColor, frameFinish, sz);
        addStrut([cabFrontX, bayUpperY, oz * 0.90], [aTopX, roofY, rfz], 0.030, accentColor, S_PAINT, sz);
        addStrut([aTopX, roofY, rfz], [bTopX, roofY, rfz], 0.030, accentColor, S_PAINT, sz);
        addStrut([bTopX, roofY, rfz], [cabRearX, frameY, oz], 0.034, accentColor, S_PAINT, sz);

        // 3. Rear C-pillar buttresses & rear subframe triangulation
        addStrut([bTopX, roofY, rfz], [rearX, bayUpperY + 0.02, rz], 0.028, accentColor, S_PAINT, sz);
        addStrut([cabRearX, bayUpperY, oz * 0.92], [rearX, bayUpperY + 0.02, rz], 0.030, frameColor, frameFinish, sz);
        addStrut([rearX, bayUpperY + 0.02, rz], [rearTailX - 0.06, frameY + 0.32, noseZ], 0.028, frameColor, frameFinish, sz);
        // The halfshaft passes between these legs
        for (const dx of [-0.2, 0.2]) addStrut([rearX + dx, frameY, rz], [rearX, bayUpperY + 0.02, rz], 0.030, frameColor, frameFinish, sz);
        addStrut([cabRearX, frameY, rz], [rearX, bayUpperY + 0.02, rz], 0.024, frameColor, frameFinish, sz);
        addStrut([rearX, bayUpperY + 0.02, rz], [rearTailX, frameY, noseZ], 0.024, frameColor, frameFinish, sz);
        addStrut([rearTailX, frameY, noseZ], [rearTailX - 0.06, frameY + 0.32, noseZ], 0.026, frameColor, frameFinish, sz);
      }

      // Transverse cross-bars (front crash bar, cowl hoop, windshield header, main hoop, roof X, rear shock brace)
      addStrut([frontNoseX + 0.08, frameY + 0.32, -railHalfZ * 0.76], [frontNoseX + 0.08, frameY + 0.32, railHalfZ * 0.76], 0.028, frameColor, frameFinish);
      addStrut([frontX, bayUpperY + 0.04, -railHalfZ], [frontX, bayUpperY + 0.04, railHalfZ], 0.026, accentColor, S_PAINT);
      addStrut([aTopX, roofY, -roofZ], [aTopX, roofY, roofZ], 0.028, accentColor, S_PAINT);
      addStrut([bTopX, roofY, -roofZ], [bTopX, roofY, roofZ], 0.030, accentColor, S_PAINT);
      addStrut([aTopX, roofY, -roofZ], [bTopX, roofY, roofZ], 0.022, frameColor, frameFinish);
      addStrut([cabRearX, bayUpperY, -sillZ * 0.92], [cabRearX, bayUpperY, sillZ * 0.92], 0.028, frameColor, frameFinish);
      addStrut([rearX, bayUpperY + 0.02, -railHalfZ], [rearX, bayUpperY + 0.02, railHalfZ], 0.026, accentColor, S_PAINT);
    }

    // Body accents of the closed frames: pickup bed rails and bumper, side sill skirts of the road cars
    if (!layout && c.chassis_type === 'pickup_truck') {
      const bedX = rearX - 0.3; // where the rails are up
      for (const sz of [-railHalfZ, railHalfZ]) {
        pushOp(
          'bevelBox',
          this.matTRS((bedX + rearTailX) * 0.5, railYAt(rearX) + railHeight * 0.5 + 0.03, sz, 0, 0, 0, rearTailX - bedX, 0.07, 0.07),
          accentColor,
          S_CAST,
          M.sideSill,
          sz >= 0 ? 1 : -1
        );
      }
      pushOp(
        'bevelBox',
        this.matTRS(frontNoseX - 0.04, railYAt(frontNoseX), 0, 0, 0, 0, 0.16, 0.12, Math.max(trackHalfZ * 0.70, widHalfScene * 0.92) * 1.38),
        frameColor,
        frameFinish,
        M.frontBumper
      );
      this.registerGuide([frontNoseX - 0.04, railYAt(frontNoseX), 0], M.frontBumper);
    } else if (!layout && c.chassis_type !== 'open_wheel_buggy' && c.chassis_type !== 'hypercar_monocoque') {
      let sillLen = c.chassis_type === 'hatch_compact' ? railTotalLen * 0.48 : railTotalLen * 0.66;
      let sillX = railCenterX;
      // A body as wide as the wheels keeps its skirts between them
      if (outerSillZ * 1.06 + 0.033 > trackHalfZ - 0.05) {
        sillLen = Math.min(sillLen, 2 * (rearX - Math.max(wheels.front.outerR, wheels.rear.outerR) - 0.02));
        sillX = 0;
      }
      for (const sz of [-outerSillZ * 1.06, outerSillZ * 1.06]) {
        pushOp(
          'bevelBox',
          this.matTRS(sillX, frameY - 0.03, sz, 0, 0, 0, sillLen, 0.055, 0.065),
          accentColor,
          S_PAINT,
          M.sideSill,
          sz >= 0 ? 1 : -1
        );
      }
    }

    // Stamped/CNC conical shock tower domes at all 4 corners
    const towerY = isSpaceframe ? railY + 0.13 : railYAt(rearX) - 0.02;
    const shockTowerMesh = this.uploadOwned(buildShockTowerMesh(0.138, 0.084, 0.34, 20));
    for (const ax of layout ? [] : [frontX, rearX]) {
      const signX = ax < 0 ? -1 : 1;
      for (const side of [-1, 1]) {
        const innerZ = side * (railHalfZ - 0.02);
        const towerX = ax - signX * 0.1;
        const stMeta = this.cornerMeta(M.shockTower, signX, side);
        this.addSolidPart(
          this.staticOpaque,
          shockTowerMesh,
          this.matTRS(towerX, towerY, innerZ * 1.12, 0, 0, 0, 1, 1, 1),
          frameColor,
          frameFinish,
          stMeta
        );
        this.registerGuide([towerX, towerY, innerZ * 1.12], stMeta);
      }
    }

    // Crossmembers: a subframe under each axle, and the ends; a floor battery takes the place of the middle ones
    const hasPack = this.engineSnapshot?.mode === 'electric' || this.engineSnapshot?.mode === 'hybrid';
    const crossXs = [frontX - 0.19, frontX + 0.19, ...(hasPack ? [] : [frontX * 0.36, rearX * 0.36]), rearX - 0.19, rearX + 0.19];
    const ends = [frontNoseX + 0.1, rearTailX - 0.06];
    for (const cx of layout ? [] : [...crossXs, ...ends]) {
      // Only an engine behind the axle needs the tail to go under it
      const y = ends.includes(cx) && !(cx > 0 && c.engine_position === 'rear') ? railYAt(cx) : frameY;
      const hang = railYAt(cx) - y;
      for (const sz of hang > 0.03 ? [-1, 1] : []) {
        pushOp(
          'bevelBox',
          this.matTRS(cx, y + hang * 0.5, sz * railHalfZ, 0, 0, 0, 0.09, hang, 0.05),
          frameColor,
          frameFinish,
          M.frame
        );
      }
      pushOp(
        'bevelBox',
        this.matTRS(cx, y - 0.01, 0, 0, 0, 0, isLadder ? 0.15 : 0.12, isLadder ? 0.11 : 0.085, railHalfZ * 2.25),
        frameColor,
        frameFinish,
        M.frame
      );
    }

    // ================= 1B. ENGINE & GEARBOX AT CHOSEN POSITION =================
    if (!this.cad) this.pushEngineAssembly(pushOp, engX, boxX, frontX, rearX, railY, railHalfZ, dims, dtSpec.color, M);
    else this.exhaustTips = this.cadExhaustTips(M.engineUnit.explode);
    this.registerGuide([engX, railY + 0.12, 0], M.engineUnit, [0.95, 0.56, 0.22, 1.0]);
    if (!this.cad) this.registerGuide([boxX, railY, 0], M.gearbox, [0.95, 0.56, 0.22, 1.0]);

    const boxTail = this.cad?.tailX ?? this.getEngineX(c.engine_position).boxTailX;
    const hasEngine = this.engineSnapshot?.mode !== 'electric';
    this.transaxle =
      hasEngine && c.engine_position !== 'front' && c.engine_position !== 'rear' && (this.cad?.geared ?? true) &&
      c.drivetrain_type !== 'FWD' && boxTail > rearX - 0.34;

    // ================= 1C. CENTER OF GRAVITY / WEIGHT BALANCE INDICATOR =================
    const cgFrac = (50 - c.weight_balance_front_pct) / 20;
    const cgX = Math.max(frontX * 0.65, Math.min(rearX * 0.65, cgFrac * (rearX * 0.6)));
    for (const sgn of [-1, 1]) {
      pushOp(
        'bevelBox',
        this.matTRS(cgX, frameY + 0.04, sgn * (railHalfZ + 0.07), 0, 0, 0, 0.24, 0.06, 0.04),
        C_CG_GLOW,
        S_PAINT,
        M.engineUnit
      );
    }

    // 4WD Transfer case or AWD center unit
    const splitX = this.transferCaseX();
    const sideShaft = this.sideShaft();
    const splitY = sideShaft ? railY : railY - 0.18;
    if (sideShaft) {
      // Side output for the front propshaft
      const outY = railY - 0.115;
      pushOp('bevelBox', this.matTRS(splitX, outY, SHAFT_Z * 0.5, 0, 0, 0, 0.16, 0.14, SHAFT_Z), dtMat.color, dtMat.spec, M.transferCase);
      pushOp('cyl', this.matTRS(splitX, outY, SHAFT_Z, 0, 0, Math.PI * 0.5, 0.075, 0.2, 0.075), dtMat.color, dtMat.spec, M.transferCase);
      this.registerGuide([splitX, outY, SHAFT_Z], M.transferCase);
    }
    if ((this.cad && !this.cad.geared) || (hasEngine && (this.transaxle || !sideShaft))) {
      // Nothing to split: electric motors turn the axles, or the gearbox holds it all
    } else if (c.drivetrain_type === '4WD') {
      pushOp(
        'bevelBox',
        this.matTRS(splitX, splitY - 0.02, 0.08, 0, 0, 0, 0.38, 0.34, 0.38),
        [0.44, 0.32, 0.18, 1.0],
        S_CAST,
        M.transferCase
      );
      pushOp(
        'cyl',
        this.matTRS(splitX, sideShaft ? splitY - 0.115 : splitY, sideShaft ? SHAFT_Z : 0.28, 0, 0, Math.PI * 0.5, sideShaft ? 0.075 : 0.12, 0.24, sideShaft ? 0.075 : 0.12),
        dtMat.color,
        dtMat.spec,
        M.transferCase
      );
      this.registerGuide([splitX, splitY - 0.02, 0.08], M.transferCase);
    } else if (c.drivetrain_type === 'AWD') {
      pushOp(
        'cyl',
        this.matTRS(splitX, splitY + 0.03, 0, 0, 0, Math.PI * 0.5, 0.18, 0.28, 0.18),
        [0.18, 0.58, 0.56, 1.0],
        S_CNC,
        M.transferCase
      );
      this.registerGuide([splitX, splitY + 0.03, 0], M.transferCase);
    }

    // ================= 2. CAD CAST DIFFERENTIAL HOUSINGS & FINNED COVERS =================
    const { front: hasFrontDiff, rear: hasRearDiff } = this.drivenAxles();

    const frontDiffHousingMesh = hasFrontDiff ? this.uploadOwned(buildDiffHousingMesh(1)) : null;
    const frontDiffCoverMesh = hasFrontDiff ? this.uploadOwned(buildDiffCoverMesh(-1)) : null;
    const rearDiffHousingMesh = hasRearDiff ? this.uploadOwned(buildDiffHousingMesh(-1)) : null;
    const rearDiffCoverMesh = hasRearDiff ? this.uploadOwned(buildDiffCoverMesh(1)) : null;

    const buildDiffCase = (dx: number, isFront: boolean) => {
      const { y: dy, z: dz, scale: ds } = this.diffSpot(isFront);
      const signX = isFront ? -1 : 1;
      const hMesh = isFront ? frontDiffHousingMesh : rearDiffHousingMesh;
      const cMesh = isFront ? frontDiffCoverMesh : rearDiffCoverMesh;
      const hMeta = this.cornerMeta(M.diffHousing, signX, 1);
      const cMeta = this.cornerMeta(M.diffCover, signX, 1);
      if (hMesh) {
        this.addSolidPart(
          this.staticTrans,
          hMesh,
          this.matTRS(dx, dy, dz, 0, 0, 0, ds, ds, ds),
          dfMat.color,
          dfMat.spec,
          hMeta
        );
        this.registerGuide([dx, dy, dz], hMeta, dfSpec.color);
      }
      if (cMesh) {
        this.addSolidPart(
          this.staticOpaque,
          cMesh,
          this.matTRS(dx, dy, dz, 0, 0, 0, ds, ds, ds),
          dfSpec.color,
          S_CNC,
          cMeta
        );
        this.registerGuide([dx + signX * 0.24 * ds, dy, dz], cMeta, dfSpec.color);
      }
      if (c.diff_type === 'e_diff') {
        pushOp(
          'bevelBox',
          this.matTRS(dx, dy + 0.26 * ds, dz + 0.14 * ds, 0, 0, 0, 0.16 * ds, 0.12 * ds, 0.13 * ds),
          C_TEAL_EDIF,
          S_PAINT,
          hMeta
        );
      }
    };
    if (hasFrontDiff && !this.cad?.ownDiffs) buildDiffCase(frontX, true);
    if (hasRearDiff && !this.cad?.ownDiffs) buildDiffCase(rearX, false);

    // ================= 3. CAD SUSPENSION: BENT SWAY BARS, FORGED WISHBONES, CNC UPRIGHTS & HELICAL SPRINGS =================
    const frontSwayMesh = this.uploadOwned(buildSwayBarMesh(trackHalfZ * 0.72, 0.26, 0.024, 1));
    const rearSwayMesh = this.uploadOwned(buildSwayBarMesh(trackHalfZ * 0.72, 0.26, 0.024, -1));
    for (const ax of [frontX, rearX]) {
      const isFrontAx = ax === frontX;
      const barX = isFrontAx ? ax - 0.28 : ax + 0.28;
      const barSpec = isFrontAx ? suFrontSpec : suRearSpec;
      const barMeta = this.cornerMeta(M.swayBar, isFrontAx ? -1 : 1, 1);
      this.addSolidPart(
        this.staticOpaque,
        isFrontAx ? frontSwayMesh : rearSwayMesh,
        this.matTRS(barX, frameY, 0, 0, 0, 0, 1, 1, 1),
        barSpec.color,
        S_PAINT,
        barMeta
      );
      this.registerGuide([barX, frameY, 0], barMeta, barSpec.color);
    }

    const corners: Array<{ ax: number; side: number }> = [
      { ax: frontX, side: -1 },
      { ax: frontX, side: 1 },
      { ax: rearX, side: -1 },
      { ax: rearX, side: 1 },
    ];

    const reachSpan = Math.max(0.26, trackHalfZ - 0.12 - (railHalfZ - 0.02));
    const lowerWishboneMeshP = this.uploadOwned(buildWishboneArmMesh(0.18, reachSpan, 0.032, 0.044));
    const lowerWishboneMeshN = this.uploadOwned(buildWishboneArmMesh(0.18, -reachSpan, 0.032, 0.044));
    const upperWishboneMeshP = this.uploadOwned(buildWishboneArmMesh(0.135, reachSpan, 0.026, 0.036));
    const upperWishboneMeshN = this.uploadOwned(buildWishboneArmMesh(0.135, -reachSpan, 0.026, 0.036));
    const knuckleMeshP = this.uploadOwned(buildKnuckleUprightMesh(0.42, 0.19, 0.088, 0.056));
    const coilSpringMesh = this.uploadOwned(buildHelicalSpringMesh(0.068, 0.36, 0.013, 6.5, 14, 8));
    const pushrodSpringMesh = this.uploadOwned(buildHelicalSpringMesh(0.052, 0.24, 0.011, 5.5, 12, 8));
    const rockerMesh = this.uploadOwned(buildInboardRockerMesh(1.0));

    const addArm = (p1: Vec3, p2: Vec3, r: number, meta: PartInspectMeta) => {
      const dx = p2[0] - p1[0];
      const dy = p2[1] - p1[1];
      const dz = p2[2] - p1[2];
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.005) return;
      const ux = dx / len;
      const uy = dy / len;
      const uz = dz / len;
      const mx = (p1[0] + p2[0]) * 0.5;
      const my = (p1[1] + p2[1]) * 0.5;
      const mz = (p1[2] + p2[2]) * 0.5;
      const axisLen = Math.hypot(uz, -ux);
      const m =
        axisLen < 1e-4
          ? this.matTRS(mx, my, mz, uy < 0 ? Math.PI : 0, 0, 0, r, len, r)
          : this.matAxisAngle(mx, my, mz, uz, 0, -ux, Math.acos(Math.max(-1, Math.min(1, uy))), r, len, r);
      pushOp('cyl', m, suMat.color, suMat.spec, meta);
    };

    const frontDiscMm = c.brake_front_size_mm || 320;
    const rearDiscMm = c.brake_rear_size_mm || 300;
    const frontRotorR = discRadius(frontDiscMm);
    const rearRotorR = discRadius(rearDiscMm);
    const frontPistons = Math.max(1, Math.min(10, Number(c.brake_front_pistons) || 4));
    const rearPistons = Math.max(1, Math.min(10, Number(c.brake_rear_pistons) || 4));

    const frontCaliperMesh = this.uploadOwned(buildBrakeCaliperMesh(frontRotorR, frontPistons));
    const rearCaliperMesh = this.uploadOwned(buildBrakeCaliperMesh(rearRotorR, rearPistons));

    // Pre-build rotating CAD solids for renderGL()
    this.cadDyn = {
      frontRotor: this.uploadOwned(buildBrakeRotorMesh(frontRotorR, c.brake_type, 32)),
      frontHat: this.uploadOwned(buildBrakeHatMesh(frontRotorR, 24)),
      rearRotor: this.uploadOwned(buildBrakeRotorMesh(rearRotorR, c.brake_type, 32)),
      rearHat: this.uploadOwned(buildBrakeHatMesh(rearRotorR, 24)),
      diffRingGear: this.uploadOwned(buildHypoidRingGearMesh(0.20, 24)),
      cvBoot: this.uploadOwned(buildCvBootMesh(0.115, 0.036, 0.068, 4)),
    };

    for (const { ax, side } of corners) {
      const isFrontCorner = Math.abs(ax - frontX) < 0.01;
      const signX = isFrontCorner ? -1 : 1;
      const cornerSuspType = isFrontCorner
        ? c.suspension_front_type || c.suspension_type
        : c.suspension_rear_type || c.suspension_type;
      const suSpec = isFrontCorner ? suFrontSpec : suRearSpec;
      const hubZ = side * (trackHalfZ - 0.12);
      const innerZ = side * (railHalfZ - 0.02);
      const knuckleTopY = wheelY + 0.20;
      const knuckleBotY = wheelY - 0.16;
      const frameBotY = frameY;
      const frameTopY = wheelY + 130 / FRAME_MM;
      // Spring and pushrod stand on the lower wishbone, beside the halfshaft
      const legX = ax - signX * 0.1;

      const knMeta = this.cornerMeta(M.knuckle, signX, side);
      const loMeta = this.cornerMeta(M.wishboneLower, signX, side);
      const upMeta = this.cornerMeta(M.wishboneUpper, signX, side);
      const coMeta = this.cornerMeta(M.suspension, signX, side);

      // CNC Steering Knuckle / Upright with genuine central wheel-bearing bore (ears face caliper inside wheelbase)
      this.addSolidPart(
        this.staticOpaque,
        knuckleMeshP,
        this.matTRS(ax, wheelY + 0.02, hubZ, 0, isFrontCorner ? 0 : Math.PI, 0, 1, 1, 1),
        suMat.color,
        suMat.spec,
        knMeta
      );
      this.registerGuide([ax, wheelY + 0.02, hubZ], knMeta);

      // Forged Lower Wishbone A-arm spanning accurately from innerZ -> hubZ
      const loDy = knuckleBotY - frameBotY;
      const loScaleZ = Math.hypot(loDy, reachSpan) / reachSpan;
      const loTiltX = -Math.atan2(loDy, reachSpan) * side;
      this.addSolidPart(
        this.staticOpaque,
        side > 0 ? lowerWishboneMeshP : lowerWishboneMeshN,
        this.matTRS(ax, frameBotY, innerZ, loTiltX, 0, 0, 1, 1, loScaleZ),
        suMat.color,
        suMat.spec,
        loMeta
      );

      // Forged Upper Wishbone A-arm spanning accurately from innerZ -> hubZ
      const upDy = knuckleTopY - frameTopY;
      const upScaleZ = Math.hypot(upDy, reachSpan) / reachSpan;
      const upTiltX = -Math.atan2(upDy, reachSpan) * side;
      this.addSolidPart(
        this.staticOpaque,
        side > 0 ? upperWishboneMeshP : upperWishboneMeshN,
        this.matTRS(ax, frameTopY, innerZ, upTiltX, 0, 0, 1, 1, upScaleZ),
        suMat.color,
        suMat.spec,
        upMeta
      );

      if (cornerSuspType === 'pushrod_track' || cornerSuspType === 'inboard_mag_pushrod') {
        addArm([legX, knuckleBotY + 0.08, hubZ * 0.88], [ax, railY + 0.24, innerZ * 0.9], 0.020, coMeta);
        this.addSolidPart(
          this.staticOpaque,
          rockerMesh,
          this.matTRS(ax, railY + 0.24, innerZ * 0.82, 0, 0, side > 0 ? 0.2 : -0.2, 1, 1, 1),
          cornerSuspType === 'inboard_mag_pushrod' ? C_TEAL_EDIF : C_GOLD_BOBBIN,
          S_CNC,
          coMeta
        );
        pushOp(
          'cyl',
          this.matTRS(ax, railY + 0.24, side * 0.18, Math.PI * 0.5, 0, 0, 0.036, 0.30, 0.036),
          suSpec.color,
          S_CNC,
          coMeta
        );
        if (cornerSuspType === 'inboard_mag_pushrod') {
          for (const magOff of [-0.075, 0, 0.075]) {
            pushOp(
              'torus',
              this.matTRS(ax, railY + 0.24, side * 0.18 + magOff, 0, 0, 0, 0.056, 0.056, 0.018),
              suSpec.springColor,
              S_PAINT,
              coMeta
            );
          }
        } else {
          this.addSolidPart(
            this.staticOpaque,
            pushrodSpringMesh,
            this.matTRS(ax, railY + 0.24, side * 0.18, Math.PI * 0.5, 0, 0, 1, 1, 1),
            suSpec.springColor,
            S_PAINT,
            coMeta
          );
        }
      } else {
        const strutBot: Vec3 = [legX, knuckleBotY + 0.08, hubZ * 0.84];
        const strutTop: Vec3 = [legX, layout ? railY + 0.44 : towerY + 0.31, innerZ * 1.12];
        const sdx = strutTop[0] - strutBot[0];
        const sdy = strutTop[1] - strutBot[1];
        const sdz = strutTop[2] - strutBot[2];
        const slen = Math.hypot(sdx, sdy, sdz);
        const smx = (strutBot[0] + strutTop[0]) * 0.5;
        const smy = (strutBot[1] + strutTop[1]) * 0.5;
        const smz = (strutBot[2] + strutTop[2]) * 0.5;
        const srx = Math.atan2(sdz, Math.hypot(sdx, sdy));
        const srz = -Math.atan2(sdx, sdy);

        pushOp(
          'cyl',
          this.matTRS(smx, smy, smz, srx, 0, srz, 0.036, slen, 0.036),
          suMat.color,
          S_CHROME,
          coMeta
        );
        pushOp(
          'cyl',
          this.matTRS(strutTop[0], strutTop[1], strutTop[2], 0, 0, 0, 0.072, 0.038, 0.072),
          suSpec.color,
          S_CNC,
          coMeta
        );

        if (cornerSuspType === 'air_adaptive') {
          pushOp(
            'cyl',
            this.matTRS(smx, smy + 0.03, smz, srx, 0, srz, 0.098, slen * 0.58, 0.098),
            [0.14, 0.14, 0.18, 1.0],
            S_MATTE,
            coMeta
          );
          for (const k of [-0.08, 0, 0.08]) {
            pushOp(
              'torus',
              this.matTRS(smx, smy + k, smz, srx + Math.PI * 0.5, 0, srz, 0.096, 0.096, 0.022),
              suSpec.springColor,
              S_PAINT,
              coMeta
            );
          }
          pushOp(
            'cyl',
            this.matTRS(ax - 0.11, railY + 0.24, innerZ * 1.05, 0, 0, 0, 0.042, 0.24, 0.042),
            C_FRAME_ALUM,
            S_CNC,
            coMeta
          );
        } else {
          const spScaleR = cornerSuspType === 'coilover_2way' ? 0.90 : 1.05;
          const spScaleY = (slen * 0.72) / 0.36;
          this.addSolidPart(
            this.staticOpaque,
            coilSpringMesh,
            this.matTRS(smx, smy, smz, srx, 0, srz, spScaleR, spScaleY, spScaleR),
            suSpec.springColor,
            S_PAINT,
            coMeta
          );
          if (cornerSuspType === 'coilover_2way') {
            pushOp(
              'cyl',
              this.matTRS(ax + 0.11, railY + 0.22, innerZ * 1.08, 0, 0, 0, 0.042, 0.22, 0.042),
              C_GOLD_BOBBIN,
              S_CNC,
              coMeta
            );
          }
        }
      }

      // ================= 4. CURVED MONOBLOCK CAD BRAKE CALIPER (TUCKED INSIDE WHEELBASE) =================
      const calZ = side * (trackHalfZ + 0.02);
      const calRotZ = isFrontCorner ? 0.28 : Math.PI - 0.28;
      const calMeta = this.cornerMeta(M.brakesCaliper, signX, side);
      this.addSolidPart(
        this.staticOpaque,
        isFrontCorner ? frontCaliperMesh : rearCaliperMesh,
        this.matTRS(ax, wheelY, calZ, 0, 0, calRotZ, 1, 1, 1),
        brSpec.caliperColor,
        S_PAINT,
        calMeta
      );
      this.registerGuide([ax, wheelY, calZ], calMeta, brSpec.caliperColor);

      // The tyre's guide runs through the rim on its way out
      const wheel = isFrontCorner ? wheels.front : wheels.rear;
      this.registerGuide([ax, wheelY, side * (trackHalfZ + wheel.off)], this.cornerMeta(M.wheelTire, signX, side));
    }

    // ================= 5. IN-GROUND 4WD CHASSIS DYNO PIT, SAFETY CURBS & EDDY-CURRENT DRUMS =================
    const floorY = -1.35;
    const pitSpanZ = trackHalfZ * 2 + 0.84;
    const dynoTrimCol: Color4 = [0.16, 0.74, 0.86, 1.0];
    const dynoSteelCol: Color4 = [0.22, 0.25, 0.30, 1.0];
    const dynoBedCol: Color4 = [0.09, 0.11, 0.14, 1.0];

    for (const ax of [frontX, rearX]) {
      const { rollerY } = ax === frontX ? wheels.front : wheels.rear;
      // Bearing pedestals reach up from the pit bed to the roller axle
      const pedBot = floorY - 0.02;
      const pedH = rollerY + 0.065 - pedBot;
      // Recessed pit trough base flush with garage floor, deep enough to hold the rollers of big wheels
      const bedTop = floorY + 0.06;
      const bedH = Math.max(0.08, bedTop - (rollerY - 0.19));
      pushOp(
        'bevelBox',
        this.matTRS(ax, bedTop - bedH * 0.5, 0, 0, 0, 0, 0.86, bedH, pitSpanZ),
        dynoBedCol,
        S_MATTE
      );
      // Front & rear steel entry ramps / pit curb plates + hazard trim strips
      for (const sgnX of [-1, 1]) {
        pushOp(
          'bevelBox',
          this.matTRS(ax + sgnX * 0.42, floorY + 0.06, 0, 0, 0, 0, 0.14, 0.10, pitSpanZ + 0.06),
          dynoSteelCol,
          S_CAST
        );
        pushOp(
          'bevelBox',
          this.matTRS(ax + sgnX * 0.46, floorY + 0.112, 0, 0, 0, 0, 0.045, 0.016, pitSpanZ + 0.04),
          dynoTrimCol,
          S_PAINT
        );
      }
      // Side pit curb rails & central Eddy-Current power absorber housing
      for (const side of [-1, 1]) {
        pushOp(
          'bevelBox',
          this.matTRS(ax, floorY + 0.06, side * (pitSpanZ * 0.5 + 0.03), 0, 0, 0, 0.94, 0.10, 0.09),
          dynoSteelCol,
          S_CAST
        );
        // Pillow-block bearing pedestals flanking each wheel's twin dyno cylinders
        const rotCenterZ = side * (trackHalfZ + 0.10);
        for (const bz of [rotCenterZ - 0.27, rotCenterZ + 0.27]) {
          pushOp(
            'bevelBox',
            this.matTRS(ax, pedBot + pedH * 0.5, bz, 0, 0, 0, 0.56, pedH, 0.055),
            C_FRAME_ALUM,
            S_CNC
          );
        }
      }
      // Central eddy-current load brake drum between L/R rollers
      pushOp(
        'cyl',
        this.matTRS(ax, rollerY, 0, Math.PI * 0.5, 0, 0, 0.155, 0.28, 0.155),
        [0.14, 0.18, 0.24, 1.0],
        S_CNC
      );
      pushOp(
        'cyl',
        this.matTRS(ax, rollerY, 0, Math.PI * 0.5, 0, 0, 0.17, 0.06, 0.17),
        dynoTrimCol,
        S_PAINT
      );
    }

    // Center floor dyno synchronization deck plate spanning between front & rear pits
    const syncDeckLen = Math.max(0.6, rearX - frontX - 0.88);
    if (syncDeckLen > 0.2) {
      pushOp(
        'bevelBox',
        this.matTRS((frontX + rearX) * 0.5, floorY + 0.025, 0, 0, 0, 0, syncDeckLen, 0.06, 0.34),
        dynoSteelCol,
        S_CAST
      );
    }

    this._staticSorted = false;
    this._needsRender = true;
  }

  public renderGL(): void {
    const frame = this.beginGLFrame();
    if (!frame) return;
    const { gl, eye, viewProj, lowPerf } = frame;
    const M = this.getMetaMap();
    const c = this.config;
    const dtMat = DRIVETRAIN_MATERIAL_SPECS[c.drivetrain_material];
    const dfSpec = DIFF_TYPE_SPECS[c.diff_type];
    const dfMat = DIFF_MATERIAL_SPECS[c.diff_material];
    const brMat = BRAKE_MATERIAL_SPECS[c.brake_material];

    this.drawEnvAndStaticOpaque(eye);

    // +ang rolls top of wheels toward -X (Front = forward travel)
    const ang = this.wheelAngle;
    const { frontX, rearX, trackHalfZ } = this.getAxleCoords();
    const wheelY = WHEEL_Y;
    const railY = this.heights().crankY;
    const { engX, boxTailX: simpleTailX, dims } = this.getEngineX(c.engine_position);
    const boxTailX = this.cad?.tailX ?? simpleTailX;
    const geared = this.cad?.geared ?? true;
    const brakeHeat = Math.max(0, Math.min(1, this.hooks.getBrakeHeat()));

    // ================= SPINNING ENGINE PULLEYS, FAN & FLYWHEEL =================
    const engAng = this.engineAngle;
    const isEv = this.engineSnapshot?.mode === 'electric';
    if (!isEv && !this.cad) {
      const frontPulleyX = engX - dims.blockLenX * 0.5 - 0.045;
      const crankY = railY + 0.01;
      // Crankshaft harmonic damper pulley
      const crankPulleyM = this.matTRS(
        frontPulleyX,
        crankY,
        0,
        0,
        0,
        Math.PI * 0.5,
        dims.pulleyRadius,
        0.036,
        dims.pulleyRadius
      );
      this.drawDynamicItem(this.meshes.cyl, 'cyl', crankPulleyM, C_FRAME_DARK, S_CNC, M.enginePulleys);
      this.drawDynamicItem(
        this.meshes.hex,
        'hex',
        this.matAxisAngle(frontPulleyX - 0.022, crankY, 0, 1, 0, 0, engAng, dims.pulleyRadius * 0.45, 0.022, dims.pulleyRadius * 0.45),
        C_GOLD_BOBBIN,
        S_CHROME,
        M.enginePulleys
      );

      // Upper accessory pulleys (alternator + water pump)
      const accY = railY + dims.crankH * 0.55 + dims.deckH * 0.42;
      for (const accZ of [-dims.pulleyRadius * 1.15, dims.pulleyRadius * 1.15]) {
        const pM = this.matAxisAngle(frontPulleyX, accY, accZ, 1, 0, 0, engAng * 1.45, 0.044, 0.028, 0.044);
        this.drawDynamicItem(this.meshes.gear, 'gear', pM, C_FRAME_ALUM, S_CNC, M.enginePulleys);
      }

      // Multi-blade cooling fan ahead of timing cover (when front/mid mounted)
      if (c.engine_position !== 'rear') {
        for (let fi = 0; fi < 5; fi++) {
          const fa = engAng * 1.2 + (fi * Math.PI * 2) / 5;
          const bY = crankY + Math.cos(fa) * dims.pulleyRadius * 1.05;
          const bZ = Math.sin(fa) * dims.pulleyRadius * 1.05;
          const bladeM = this.matTRS(frontPulleyX - 0.048, bY, bZ, fa, 0, 0, 0.014, dims.pulleyRadius * 1.05, 0.036);
          this.drawDynamicItem(this.meshes.box, 'box', bladeM, C_FRAME_DARK, S_MATTE, M.enginePulleys);
        }
      }

      // Rear toothed flywheel spinning inside bellhousing cutaway
      const dir = c.engine_position === 'rear' ? -1 : 1;
      const fwX = engX + dir * (dims.blockLenX * 0.5 + 0.025);
      this.drawDynamicItem(
        this.meshes.gear,
        'gear',
        this.matMul(
          this.matAxisAngle(fwX, railY + 0.02, 0, 1, 0, 0, engAng, 1, 1, 1),
          this.matTRS(0, 0, 0, 0, 0, Math.PI * 0.5, dims.flywheelRadius, 0.034, dims.flywheelRadius)
        ),
        C_HUB_STEEL,
        S_CHROME,
        M.enginePulleys
      );
    }

    const { front: hasFrontDiff, rear: hasRearDiff } = this.drivenAxles();

    // ================= SPINNING DRIVETRAIN PROPSHAFTS (EXACT AXIAL SPIN WITH NO WOBBLE) =================
    if (geared && c.drivetrain_type !== 'FWD' && c.engine_position !== 'rear' && !this.transaxle) {
      const startX =
        c.drivetrain_type === 'RWD'
          ? Math.min(rearX - 0.30, boxTailX)
          : this.cad || !isEv
            ? this.transferCaseX() + 0.13
            : Math.max(-0.05, boxTailX * 0.6);
      const startY = c.drivetrain_type === 'RWD' || !isEv ? railY : railY - 0.16;
      const endX = rearX - (c.engine_position === 'mid_rear' ? 0.12 : 0.24);
      const endY = wheelY;
      if (endX - startX > 0.10) {
        this.drawSpinningShaftBetween(
          [startX, startY, 0],
          [endX, endY, 0],
          0.046,
          ang * 3.1,
          dtMat.color,
          dtMat.spec,
          M.drivetrain,
          true
        );
      }
    }

    const sideShaft = this.sideShaft();
    const frontDiff = this.diffSpot(true);
    if (sideShaft || (geared && isEv && (c.drivetrain_type === 'AWD' || c.drivetrain_type === '4WD'))) {
      this.drawSpinningShaftBetween(
        sideShaft ? [this.transferCaseX() - 0.1, railY - 0.115, SHAFT_Z] : [this.transferCaseX() - 0.14, railY - 0.18, 0.12],
        sideShaft ? [frontX + 0.17, frontDiff.y, frontDiff.z] : [frontX + 0.24, wheelY, 0.04],
        0.038,
        ang * 3.1,
        dtMat.color,
        dtMat.spec,
        M.drivetrain,
        false
      );
    }

    // ================= SPINNING HALFSHAFTS & RIBBED CV BOOTS AROUND +Z =================
    const drawAxleHalfshafts = (dx: number, isFront: boolean) => {
      const signX = isFront ? -1 : 1;
      const spot = this.diffSpot(isFront);
      for (const side of [-1, 1]) {
        const dtSideMeta = this.cornerMeta(M.halfshaft, signX, side);
        const innerZ = spot.z + side * 0.3 * spot.scale;
        const bootS = Math.min(1, spot.scale + 0.2);
        this.drawSpinningShaftBetween(
          [dx, spot.y, innerZ], [dx, wheelY, side * (trackHalfZ - 0.08)],
          0.036, ang, dtMat.color, dtMat.spec, dtSideMeta, false
        );
        if (this.cadDyn?.cvBoot) {
          this.drawDynamicItem(
            this.cadDyn.cvBoot,
            null,
            this.matTRS(dx, spot.y, innerZ, 0, side > 0 ? 0 : Math.PI, ang, bootS, bootS, 1),
            C_FRAME_DARK,
            S_MATTE,
            dtSideMeta
          );
          this.drawDynamicItem(
            this.cadDyn.cvBoot,
            null,
            this.matTRS(dx, wheelY, side * (trackHalfZ - 0.20), 0, side > 0 ? Math.PI : 0, ang, 1, 1, 1),
            C_FRAME_DARK,
            S_MATTE,
            dtSideMeta
          );
        } else {
          const cvM = this.matTRS(
            dx,
            wheelY,
            side * (trackHalfZ - 0.18),
            Math.PI * 0.5,
            0,
            ang,
            0.062,
            0.11,
            0.062
          );
          this.drawDynamicItem(this.meshes.gear, 'gear', cvM, C_FRAME_DARK, S_MATTE, dtSideMeta);
        }
      }
    };
    if (hasFrontDiff) drawAxleHalfshafts(frontX, true);
    if (hasRearDiff) drawAxleHalfshafts(rearX, false);

    // ================= SPINNING CAD HYPOID DIFFERENTIAL INTERNALS AROUND +Z =================
    const drawDiffInternals = (dx: number, isFront: boolean) => {
      const signX = isFront ? -1 : 1;
      const spot = this.diffSpot(isFront);
      const place = this.matTRS(dx, spot.y, spot.z, 0, 0, 0, spot.scale, spot.scale, spot.scale);
      const dMeta = this.cornerMeta(M.diffGears, signX, 1);
      if (this.cadDyn?.diffRingGear) {
        this.drawDynamicItem(
          this.cadDyn.diffRingGear,
          null,
          this.matMul(place, this.matTRS(0, 0, 0.06, 0, 0, ang, 1, 1, 1)),
          dfMat.color,
          dfMat.spec,
          dMeta
        );
      } else {
        const ringM = this.matMul(place, this.matTRS(0, 0, 0.07, Math.PI * 0.5, 0, ang, 0.19, 0.055, 0.19));
        this.drawDynamicItem(this.meshes.gear, 'gear', ringM, dfMat.color, dfMat.spec, dMeta);
      }

      if (c.diff_type === 'lsd_clutch' || c.diff_type === 'e_diff') {
        const packCol = c.diff_type === 'e_diff' ? C_TEAL_EDIF : C_GOLD_BOBBIN;
        for (const sz of [-0.09, 0.13]) {
          const pM = this.matMul(place, this.matTRS(0, 0, sz, Math.PI * 0.5, 0, ang, 0.125, 0.06, 0.125));
          this.drawDynamicItem(this.meshes.gear, 'gear', pM, packCol, S_CNC, dMeta);
        }
      } else if (c.diff_type === 'lsd_torsen') {
        for (const sgn of [-1, 1]) {
          const wM = this.matMul(place, this.matTRS(sgn * 0.06, 0, -0.06, 0, ang * 2, 0, 0.055, 0.14, 0.055));
          this.drawDynamicItem(this.meshes.gear, 'gear', wM, dfSpec.color, S_CHROME, dMeta);
        }
      } else if (c.diff_type === 'spool_locked') {
        const spM = this.matMul(place, this.matTRS(0, 0, -0.02, Math.PI * 0.5, 0, ang, 0.12, 0.24, 0.12));
        this.drawDynamicItem(this.meshes.gear, 'gear', spM, dfSpec.color, S_PAINT, dMeta);
      } else {
        for (const sy of [-0.075, 0.075]) {
          const sgM = this.matMul(place, this.matTRS(0, sy, -0.05, Math.PI * 0.5, 0, ang, 0.052, 0.04, 0.052));
          this.drawDynamicItem(this.meshes.gear, 'gear', sgM, C_HUB_STEEL, S_CHROME, dMeta);
        }
      }
    };
    if (hasFrontDiff && !this.cad?.ownDiffs) drawDiffInternals(frontX, true);
    if (hasRearDiff && !this.cad?.ownDiffs) drawDiffInternals(rearX, false);

    // ================= SPINNING CAD VENTILATED BRAKE ROTORS, BILLET HATS & 5-LUG HUBS =================
    const rotorColor: Color4 = [
      Math.min(1.0, brMat.color[0] + brakeHeat * 0.68),
      Math.max(0.08, brMat.color[1] * (1 - brakeHeat * 0.35) + brakeHeat * 0.18),
      Math.max(0.06, brMat.color[2] * (1 - brakeHeat * 0.65)),
      1.0,
    ];
    const rotorSpec: Spec2 = brakeHeat > 0.25 ? [0.48, 30] : brMat.spec;

    for (const ax of [frontX, rearX]) {
      const isFrontCorner = Math.abs(ax - frontX) < 0.01;
      const signX = isFrontCorner ? -1 : 1;
      const cornerDiscMm = isFrontCorner ? c.brake_front_size_mm || 320 : c.brake_rear_size_mm || 300;
      const rotorR = discRadius(cornerDiscMm);
      const rMesh = isFrontCorner ? this.cadDyn?.frontRotor : this.cadDyn?.rearRotor;
      const hMesh = isFrontCorner ? this.cadDyn?.frontHat : this.cadDyn?.rearHat;

      for (const side of [-1, 1]) {
        const rotZ = side * (trackHalfZ + 0.02);
        const rotorSideMeta = this.cornerMeta(M.brakesRotor, signX, side);
        const hatSideMeta = this.cornerMeta(M.brakeHat, signX, side);

        if (rMesh) {
          this.drawDynamicItem(
            rMesh,
            null,
            this.matTRS(ax, wheelY, rotZ, 0, side > 0 ? 0 : Math.PI, ang, 1, 1, 1),
            rotorColor,
            rotorSpec,
            rotorSideMeta
          );
        } else {
          const discM = this.matTRS(ax, wheelY, rotZ, Math.PI * 0.5, 0, ang, rotorR, 0.038, rotorR);
          this.drawDynamicItem(this.meshes.cyl, 'cyl', discM, rotorColor, rotorSpec, rotorSideMeta);
        }

        const bellColor =
          c.brake_type === 'floating_6pot' || c.brake_type === 'carbon_ceramic'
            ? C_GOLD_BOBBIN
            : C_HUB_STEEL;
        if (hMesh) {
          this.drawDynamicItem(
            hMesh,
            null,
            this.matTRS(ax, wheelY, rotZ, 0, side > 0 ? 0 : Math.PI, ang, 1, 1, 1),
            bellColor,
            S_CNC,
            hatSideMeta
          );
        } else {
          const bellM = this.matTRS(ax, wheelY, rotZ + side * 0.018, Math.PI * 0.5, 0, ang, rotorR * 0.52, 0.044, rotorR * 0.52);
          this.drawDynamicItem(this.meshes.cyl, 'cyl', bellM, bellColor, S_CNC, hatSideMeta);
        }

        for (let bi = 0; bi < 5; bi++) {
          const ba = ang + (bi * Math.PI * 2) / 5;
          const bx = ax + Math.cos(ba) * rotorR * 0.34;
          const by = wheelY + Math.sin(ba) * rotorR * 0.34;
          const lugM = this.matTRS(
            bx,
            by,
            rotZ + side * 0.056,
            Math.PI * 0.5,
            0,
            ba,
            0.018,
            0.026,
            0.018
          );
          this.drawDynamicItem(this.meshes.hex, 'hex', lugM, C_HUB_STEEL, S_CHROME, hatSideMeta);
        }

        if (lowPerf < 0.5 && c.brake_type !== 'solid_disc') {
          const slotCount = c.brake_type === 'vented_disc' ? 4 : c.brake_type === 'slotted_track' ? 8 : 6;
          for (let li = 0; li < slotCount; li++) {
            const la = ang + (li * Math.PI * 2) / slotCount;
            const lx = ax + Math.cos(la) * rotorR * 0.78;
            const ly = wheelY + Math.sin(la) * rotorR * 0.78;
            const slotM = this.matTRS(lx, ly, rotZ + side * 0.023, 0, 0, la, 0.048, 0.010, 0.008);
            this.drawDynamicItem(
              this.meshes.box,
              'box',
              slotM,
              [0.08, 0.09, 0.11, 1.0],
              S_MATTE,
              rotorSideMeta
            );
          }
        }
      }
    }

    // ================= SPINNING ROAD WHEELS: RIM & TYRE =================
    const wheels = this.wheelSpec();
    const finish = WHEEL_FINISH_SPECS[wheels.setup.wheel_finish];
    const meshes = this.wheelMeshes;
    for (const ax of meshes ? [frontX, rearX] : []) {
      const isFront = ax === frontX;
      const signX = isFront ? -1 : 1;
      const wheel = isFront ? wheels.front : wheels.rear;
      const size = { sizePt: wheel.size, sizeEn: wheel.size };
      for (const side of [-1, 1]) {
        const z = side * (trackHalfZ + wheel.off);
        const model = this.matTRS(ax, wheelY, z, 0, side > 0 ? 0 : Math.PI, ang, 1, 1, 1);
        const rimMeta = { ...this.cornerMeta(M.wheelRim, signX, side), ...size };
        const tyreMeta = { ...this.cornerMeta(M.wheelTire, signX, side), ...size };
        this.drawDynamicItem(isFront ? meshes!.frontRim : meshes!.rearRim, null, model, finish.color, finish.spec, rimMeta);
        this.drawDynamicItem(isFront ? meshes!.frontTire : meshes!.rearTire, null, model, C_TYRE, S_TYRE, tyreMeta);
        // Hover stand-ins: the rim's sticks out a little further, so it wins inside the tyre
        const proxy = (r: number, len: number) => this.matTRS(ax, wheelY, z, Math.PI * 0.5, 0, 0, r, len, r);
        this.recordHoverProxy('cyl', proxy(wheel.rimR, wheel.halfW * 2.1), rimMeta);
        this.recordHoverProxy('cyl', proxy(wheel.outerR, wheel.halfW * 2), tyreMeta);
      }
    }

    // ================= SPINNING IN-GROUND CHASSIS DYNO ROLLERS =================
    const rollerR = ROLLER_R;
    const rollerLen = 0.50;
    const rollerBodyCol: Color4 = [0.34, 0.38, 0.44, 1.0];
    const rollerRingCol: Color4 = [0.16, 0.74, 0.86, 1.0];

    for (const ax of [frontX, rearX]) {
      const { rollerY, outerR } = ax === frontX ? wheels.front : wheels.rear;
      // Same surface speed as the tyre above
      const rollerAng = -ang * (outerR / rollerR);
      for (const side of [-1, 1]) {
        const rz = side * (trackHalfZ + 0.10);
        for (const rOffX of [-ROLLER_X, ROLLER_X]) {
          const rx = ax + rOffX;
          this.drawDynamicItem(
            this.meshes.cyl,
            'cyl',
            this.matTRS(rx, rollerY, rz, Math.PI * 0.5, 0, rollerAng, rollerR, rollerLen, rollerR),
            rollerBodyCol,
            S_CNC
          );
          for (const endZ of [-rollerLen * 0.44, 0, rollerLen * 0.44]) {
            this.drawDynamicItem(
              this.meshes.gear,
              'gear',
              this.matTRS(
                rx,
                rollerY,
                rz + endZ,
                Math.PI * 0.5,
                0,
                rollerAng,
                rollerR * 1.045,
                endZ === 0 ? 0.022 : 0.036,
                rollerR * 1.045
              ),
              endZ === 0 ? rollerRingCol : C_HUB_STEEL,
              endZ === 0 ? S_PAINT : S_CHROME
            );
          }
          this.drawDynamicItem(
            this.meshes.hex,
            'hex',
            this.matTRS(
              rx,
              rollerY,
              rz + side * (rollerLen * 0.54),
              Math.PI * 0.5,
              0,
              rollerAng,
              0.048,
              0.045,
              0.048
            ),
            C_GOLD_BOBBIN,
            S_CNC
          );
        }
      }
    }

    // Center floor sync driveshaft coupling front and rear dyno pits
    if (rearX - frontX > 0.6) {
      this.drawSpinningShaftBetween(
        [frontX + 0.18, wheels.front.rollerY, 0],
        [rearX - 0.18, wheels.rear.rollerY, 0],
        0.034,
        -ang * (wheels.front.outerR / rollerR),
        C_HUB_STEEL,
        S_CHROME,
        undefined,
        false
      );
    }

    if (this.cad) {
      const { model, pos, scale, turned } = this.cad;
      const exp = this.getExplodeScale();
      const lift = M.engineUnit.explode!.map((v) => v * exp);
      model.drawAt(this, { eye, viewProj }, [pos[0] + lift[0], pos[1] + lift[1], pos[2]], scale, turned);
      gl.useProgram(this.prog);
      this._boundMesh = null;
    }

    if (this.isCutawayRender()) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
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

    // Crisp CAD blueprint alignment guide stems when exploded view is active
    this.drawExplodeGuides(this.getExplodeScale());

    // CAD Realism volumetric exhaust smoke & overrun/shift backfire particles
    if (appState.isCadRealismEnabled() && lowPerf < 0.5 && this.exhaustParticles.getActiveCount() > 0) {
      this.drawParticles(this.exhaustParticles, viewProj);
    }

    if (this.hiMeshes) this.meshes = this.hiMeshes;
  }

  public renderFallback2D(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
