/* eslint-disable @typescript-eslint/no-explicit-any */
import { canJetEngineUseAfterburner, getDefaultJetConfig } from '../physics/jetPhysics';
import { appState } from '../state/appState';
import type { JetConfig } from '../types/powertrain';
import { cutSide } from './engineBlock';
import {
  buildAxialRotorMesh,
  buildCentrifugalImpellerMesh,
  buildJetStaticMeshes,
  buildPropellerRotorMesh,
  buildSpinnerConeMesh,
  computeJetLayout,
  type JetLayout,
  type JetMeshDetail,
} from './jetEngineMesh';
import { buildStudioEnvironment } from './studioEnvironment';
import {
  BaseMotor3DViewer,
  type Color4,
  type MeshBuffer,
  type MeshData,
  type PartInspectMeta,
  type ScenePart,
  type SectionCut,
  type Spec2,
  type Vec3,
} from './webglCore';

export interface JetViewerSimHooks {
  isActiveMode: () => boolean;
  isOn: () => boolean;
  isAfterburnerActive: () => boolean;
  getCurrentRpm: () => number;
  getMaxRpm: () => number;
  getThrottlePct: () => number;
  getSlowMo: () => number;
  onTick: (dt: number, now: number) => void;
  stageId?: string;
  dashboardMainId?: string;
}

// Calibrated to the 5 physical reflection regimes in webglCore.ts fragment shader:
// - Carbon weave twill: uSpec.x < 0.28 & maxC < 0.26
// - Cast / refractory alloy: 0.28 <= uSpec.x < 0.54
// - Brushed CNC titanium / steel (latheGrain): 0.58 <= uSpec.x < 0.78, low chroma
// - Mirror chrome / polished lip / maraging shaft: uSpec.x >= 0.78
const C_CARBON_WEAVE: Color4 = [0.11, 0.13, 0.16, 1.0];
const C_TITANIUM_CNC: Color4 = [0.66, 0.70, 0.76, 1.0];
const C_DARK_TI: Color4 = [0.22, 0.25, 0.30, 1.0];
const C_NACELLE_ALLOY: Color4 = [0.28, 0.33, 0.40, 1.0];
const C_INCONEL_CASE: Color4 = [0.46, 0.41, 0.35, 1.0];
const C_INCONEL_HOT: Color4 = [0.56, 0.45, 0.34, 1.0];
const C_NOZZLE_CARBON: Color4 = [0.18, 0.20, 0.24, 1.0];
const C_CHROME_STEEL: Color4 = [0.84, 0.87, 0.92, 1.0];
const C_MARAGING: Color4 = [0.74, 0.77, 0.83, 1.0];
const C_BRASS: Color4 = [0.84, 0.65, 0.28, 1.0];
const C_COPPER_LINE: Color4 = [0.78, 0.48, 0.26, 1.0];
const C_FADEC_CASE: Color4 = [0.16, 0.20, 0.27, 1.0];
const C_CYAN_ACT: Color4 = [0.22, 0.72, 0.94, 1.0];

const S_CARBON: Spec2 = [0.22, 26];
const S_CAST: Spec2 = [0.44, 34];
const S_SATIN: Spec2 = [0.52, 42];
const S_CNC: Spec2 = [0.66, 54];
const S_BRASS: Spec2 = [0.80, 62];
const S_MIRROR: Spec2 = [0.88, 76];

const SEC_TI: Color4 = [0.82, 0.85, 0.90, 1.0];
const SEC_CARBON: Color4 = [0.28, 0.31, 0.36, 1.0];
const SEC_INCONEL: Color4 = [0.74, 0.62, 0.48, 1.0];

interface JetDynamicMeshes {
  spinner: MeshBuffer;
  fan: MeshBuffer | null;
  propFront: MeshBuffer | null;
  propRear: MeshBuffer | null;
  centrifugal: MeshBuffer | null;
  compStages: MeshBuffer[];
  turbStages: MeshBuffer[];
}

export class JetMotor3DViewer extends BaseMotor3DViewer {
  public config: JetConfig = getDefaultJetConfig('turbofan_low');
  private readonly hooks: JetViewerSimHooks;
  private exhaustPhase = 0;
  private layout: JetLayout = computeJetLayout(this.config);

  private ownedMeshes: MeshBuffer[] = [];
  private dynMeshes: JetDynamicMeshes | null = null;
  private builtDetail: JetMeshDetail = 'hi';

  private readonly shellCut: SectionCut = {
    planes: [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
  };
  private openSide: 1 | -1 = 1;
  private solidParts: ScenePart[] = [];
  private fadedParts: ScenePart[] = [];
  private cappedParts: ScenePart[] = [];
  private splitKey = '';

  constructor(canvas: HTMLCanvasElement, hooks: JetViewerSimHooks) {
    super(
      canvas,
      hooks.stageId || 'jet-motor-bg-stage',
      hooks.dashboardMainId || 'jet-dashboard-main'
    );
    this.hooks = hooks;
    this.baseDist = 6.8;
    this.defaultCam.yaw = -0.58;
    this.defaultCam.pitch = 0.27;
    this.cam = { ...this.defaultCam };
    this.targetCam = { ...this.defaultCam };
    this.initBase();
  }

  public setConfig(cfg: Partial<JetConfig>): void {
    this.config = { ...this.config, ...cfg };
    this.rebuildScene();
  }

  public rebuildEnv(): void {
    const accent: Color4 = [0.22, 0.74, 0.96, 1.0];
    this.envOpaque = buildStudioEnvironment(this, { floorY: -1.48, accent });
    this._staticSorted = false;
    this._needsRender = true;
  }

  private clearOwnedMeshes(): void {
    for (const m of this.ownedMeshes) {
      this.releaseMesh(m);
    }
    this.ownedMeshes = [];
    this.dynMeshes = null;
  }

  private uploadOwned(data: MeshData): MeshBuffer {
    const m = this.makeMesh(data);
    this.ownedMeshes.push(m);
    return m;
  }

  public loop(now: number): void {
    if (!this.hooks.isActiveMode()) {
      this._loopPaused = true;
      this.lastTime = now;
      return;
    }
    this._loopPaused = false;

    const perfOn = appState.isPerfEnabled();
    const wantDetail: JetMeshDetail = perfOn ? 'lo' : 'hi';
    if (wantDetail !== this.builtDetail && this.gl) {
      this.rebuildScene();
    }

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

    const curRpm = this.hooks.getCurrentRpm();
    const slowDiv = Math.max(1, this.hooks.getSlowMo() || 1);
    if (curRpm > 40) {
      const omega = Math.min(48, 2.5 + Math.pow(curRpm / 160, 0.56) * 3.5);
      const step = Math.min(0.56, (dt * omega) / slowDiv);
      this.crankAngle = (this.crankAngle + step) % (Math.PI * 2);
      const flowSpeed =
        0.8 + Math.min(3.5, (curRpm / Math.max(1000, this.hooks.getMaxRpm())) * 2.8);
      this.exhaustPhase = (this.exhaustPhase + (dt * flowSpeed) / slowDiv) % 1000;
    } else if (this.hooks.isOn()) {
      this.exhaustPhase = (this.exhaustPhase + dt * 0.5) % 1000;
    }

    const camMoving = this.stepCamera(dt);
    const exploding = this.stepExplode(dt);
    const shouldRender =
      this._needsRender ||
      camMoving ||
      exploding ||
      this.hooks.isOn() ||
      curRpm > 40 ||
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

  private getMetaMap(): Record<string, PartInspectMeta> {
    const c = this.config;
    return {
      stand: {
        id: 'jet-stand',
        namePt: 'Berço Dinamométrico & Célula de Carga',
        nameEn: 'Test-Cell Thrust Bed & Load Cradle',
        sizePt: 'Aço I-Beam & olhais trunnion',
        sizeEn: 'I-Beam frame & trunnion yokes',
        matPt: 'Aço Estrutural Forjado',
        matEn: 'Forged Structural Steel',
        explode: [0, -1.25, 0],
      },
      intake: {
        id: 'jet-intake',
        namePt: `Admissão Aerodinâmica (${c.intake_type})`,
        nameEn: `Aerodynamic Intake (${c.intake_type})`,
        sizePt: `Ø ${c.fan_diam_mm} mm · Lábio anti-gelo`,
        sizeEn: `Ø ${c.fan_diam_mm} mm · Heated lip`,
        matPt: 'Titânio Polido & Compósito',
        matEn: 'Polished Titanium & Composite',
        explode: [-2.45, 0.25, 0],
      },
      cone: {
        id: 'jet-spinner',
        namePt:
          c.intake_type === 'Supersonic Cone'
            ? 'Cone de Compressão Supersónica'
            : 'Cone Ogival Frontal (Spinner)',
        nameEn:
          c.intake_type === 'Supersonic Cone'
            ? 'Supersonic Compression Spike'
            : 'Ogive Nose Spinner',
        sizePt: `${c.intake_type}`,
        sizeEn: `${c.intake_type}`,
        matPt: 'Liga de Titânio Anodizada',
        matEn: 'Anodized Titanium Alloy',
        explode: [-3.2, 0.55, 0.45],
      },
      fan: {
        id: 'jet-fan',
        namePt:
          c.cycle_mode === 'Turboprop' || c.cycle_mode === 'Propfan'
            ? 'Hélice Cimitarra / Rotor Aberto'
            : `Blisk do Fan Wide-Chord (BPR ${c.bpr})`,
        nameEn:
          c.cycle_mode === 'Turboprop' || c.cycle_mode === 'Propfan'
            ? 'Scimitar Propeller / Open Rotor'
            : `Wide-Chord Swept Fan Blisk (BPR ${c.bpr})`,
        sizePt: `Ø ${c.fan_diam_mm} mm`,
        sizeEn: `Ø ${c.fan_diam_mm} mm`,
        matPt: c.blade_material,
        matEn: c.blade_material,
        explode: [-2.05, 0.85, 0.95],
      },
      bypassDuct: {
        id: 'jet-bypass',
        namePt: `Nacelle Bypass & Alhetas OGV (BPR ${c.bpr.toFixed(1)})`,
        nameEn: `Bypass Nacelle & OGV Cascade (BPR ${c.bpr.toFixed(1)})`,
        sizePt: `Razão ${c.bpr.toFixed(1)}:1`,
        sizeEn: `Ratio ${c.bpr.toFixed(1)}:1`,
        matPt: 'Fibra de Carbono Twill & Titânio',
        matEn: 'Twill Carbon Fiber & Titanium',
        explode: [-1.05, 1.45, -1.05],
      },
      compCasing: {
        id: 'jet-comp-case',
        namePt: `Cárter do Compressor & Estatores VSV (OPR ${c.opr})`,
        nameEn: `Compressor Case & VSV Stators (OPR ${c.opr})`,
        sizePt: `${c.compressor_stages} estágios · Atuação VSV`,
        sizeEn: `${c.compressor_stages} stages · VSV linkage`,
        matPt: 'Titânio Maquinado CNC',
        matEn: 'CNC-Machined Titanium',
        explode: [-0.55, 1.15, -1.25],
      },
      compRotors: {
        id: 'jet-comp-rotors',
        namePt: `Discos & Pás do Compressor ×${c.compressor_stages}`,
        nameEn: `Compressor Blisks ×${c.compressor_stages}`,
        sizePt: `OPR ${c.opr}:1 · Perfil torcido 3D`,
        sizeEn: `OPR ${c.opr}:1 · 3D twisted airfoils`,
        matPt: c.blade_material,
        matEn: c.blade_material,
        explode: [-0.55, 0.55, 1.15],
      },
      combustor: {
        id: 'jet-combustor',
        namePt: `Câmara de Combustão (${c.combustor_type})`,
        nameEn: `Combustor Chamber (${c.combustor_type})`,
        sizePt: `TIT ${c.tit_c} °C · Camisa dupla`,
        sizeEn: `TIT ${c.tit_c} °C · Double-wall liner`,
        matPt: 'Inconel 718 & Barreira Cerâmica',
        matEn: 'Inconel 718 & TBC Ceramic',
        explode: [0.35, 1.35, 0.65],
      },
      fuelManifold: {
        id: 'jet-fuel',
        namePt: `Caixa Acessórios (AGB), FADEC & Rampa (${c.fuel_type})`,
        nameEn: `Accessory Gearbox (AGB), FADEC & Fuel Rail (${c.fuel_type})`,
        sizePt: `Fluxo ${c.fuel_flow_pct}% · 12 injetores`,
        sizeEn: `Flow ${c.fuel_flow_pct}% · 12 injectors`,
        matPt: 'Inox Malha Trançada & Latão',
        matEn: 'Braided Stainless & Brass',
        explode: [0.35, -0.85, 1.35],
      },
      turbCasing: {
        id: 'jet-turb-case',
        namePt: `Cárter da Turbina, NGVs & Cone de Escape ×${c.turbine_stages}`,
        nameEn: `Turbine Case, NGV Stators & Tailcone ×${c.turbine_stages}`,
        sizePt: `${c.turbine_stages} estágios`,
        sizeEn: `${c.turbine_stages} stages`,
        matPt: 'Superliga Inconel 718',
        matEn: 'Inconel 718 Superalloy',
        explode: [1.15, 1.15, -1.15],
      },
      turbRotors: {
        id: 'jet-turb-rotors',
        namePt: `Rotores da Turbina HPT/LPT ×${c.turbine_stages}`,
        nameEn: `HPT/LPT Turbine Rotors ×${c.turbine_stages}`,
        sizePt: `${c.spools}`,
        sizeEn: `${c.spools}`,
        matPt: 'Superliga Cristal Único CMSX-4',
        matEn: 'CMSX-4 Single-Crystal Superalloy',
        explode: [1.15, 0.45, 1.25],
      },
      shafts: {
        id: 'jet-shafts',
        namePt: `Veios Concêntricos & Redutora (${c.spools})`,
        nameEn: `Concentric Spool Shafts (${c.spools})`,
        sizePt: `Até ${c.max_rpm} RPM`,
        sizeEn: `Up to ${c.max_rpm} RPM`,
        matPt: 'Aço Maraging Vascomax',
        matEn: 'Vascomax Maraging Steel',
        explode: [0.15, -1.05, 0],
      },
      afterburner: {
        id: 'jet-afterburner',
        namePt: `Pós-Combustor & Anéis V-Gutter (${c.afterburner})`,
        nameEn: `Augmenter Liner & V-Gutter Rings (${c.afterburner})`,
        sizePt: 'Camisa anti-screech corrugada',
        sizeEn: 'Corrugated screech-cooled liner',
        matPt: 'Liga Níquel-Cobalto',
        matEn: 'Ni-Co High-Temp Alloy',
        explode: [2.05, 0.75, -0.85],
      },
      reverser: {
        id: 'jet-reverser',
        namePt: 'Inversor de Empuxo Articulado',
        nameEn: 'Articulated Thrust Reverser Buckets',
        sizePt: c.reverser === 'deployed' ? 'Ativo / Defletido' : 'Recolhido',
        sizeEn: c.reverser === 'deployed' ? 'Deployed' : 'Stowed',
        matPt: 'Titânio & Atuadores Hidráulicos',
        matEn: 'Titanium & Hydraulic Rams',
        explode: [2.25, 1.45, 0.95],
      },
      nozzle: {
        id: 'jet-nozzle',
        namePt: `Bocal Propulsor (${c.nozzle_type})`,
        nameEn: `Propelling Nozzle (${c.nozzle_type})`,
        sizePt: `Ciclo ${c.cycle_mode}`,
        sizeEn: `Cycle ${c.cycle_mode}`,
        matPt: 'Compósito Carbono-Carbono & Inconel',
        matEn: 'Carbon-Carbon Matrix & Inconel',
        explode: [2.95, 0.25, 0.55],
      },
    };
  }

  private getBladeAppearance(): { col: Color4; spec: Spec2 } {
    switch (this.config.blade_material) {
      case 'Inconel 718':
        return { col: C_INCONEL_HOT, spec: S_CNC };
      case 'Compósito Carbono':
        return { col: C_CARBON_WEAVE, spec: S_CARBON };
      default:
        return { col: C_TITANIUM_CNC, spec: S_CNC };
    }
  }

  private getFlameColor(): Color4 {
    switch (this.config.fuel_type) {
      case 'Hidrogénio Líquido':
        return [0.46, 0.76, 1.0, 1.0];
      case 'SAF Biocombustível':
        return [0.96, 0.68, 0.26, 1.0];
      case 'JP-8 Militar':
        return [1.0, 0.80, 0.36, 1.0];
      default:
        return [1.0, 0.50, 0.14, 1.0];
    }
  }

  private addSolidShell(
    mesh: MeshBuffer,
    color: Color4,
    spec: Spec2,
    meta: PartInspectMeta,
    hoverBoxes: Float32Array[],
    cut: boolean,
    section?: Color4
  ): void {
    const part: ScenePart = {
      type: 'bevelBox',
      model: this.matTRS(0, 0, 0, 0, 0, 0, 1, 1, 1),
      mesh,
      hoverBoxes,
      color,
      spec,
      meta,
      cut: cut ? this.shellCut : undefined,
      section,
    };
    this.staticOpaque.push(part);
    if (cut) this.cappedParts.push(part);
  }

  public rebuildScene(): void {
    this.clearOwnedMeshes();
    this.staticOpaque = [];
    this.staticTrans = [];
    this.solidParts = [];
    this.fadedParts = [];
    this.cappedParts = [];
    this.splitKey = '';
    this.currentCut = null;
    this.sceneCenterX = 0.08;

    const c = this.config;
    const M = this.getMetaMap();
    const L = computeJetLayout(c);
    this.layout = L;
    const detail: JetMeshDetail = appState.isPerfEnabled() ? 'lo' : 'hi';
    this.builtDetail = detail;

    // 1. Heavy Test-Cell Thrust Stand (twin I-beam rails, crossbeams, trunnion yokes & load cell)
    const bedY = -1.30;
    for (const zRail of [-0.62, 0.62]) {
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(0.1, bedY, zRail, 0, 0, 0, 4.9, 0.16, 0.22),
        C_DARK_TI,
        S_CAST,
        M.stand
      );
    }
    for (const xCross of [-1.85, -0.82, 1.06, 2.15]) {
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(xCross, bedY - 0.02, 0, 0, 0, 0, 0.24, 0.12, 1.56),
        C_NACELLE_ALLOY,
        S_CAST,
        M.stand
      );
    }
    const frontR = L.hasBypassDuct ? L.fanR * 1.03 : L.coreR * 1.08;
    const rearR = L.coreR * 1.06;
    for (const [px, rClamp] of [
      [-0.92, frontR],
      [1.02, rearR],
    ] as const) {
      for (const sgn of [-1, 1]) {
        const zFoot = sgn * 0.56;
        const zYoke = sgn * Math.min(0.52, rClamp * 0.86);
        this.setInspectMeta(M.stand);
        this.addPipe(
          this.staticOpaque,
          [
            [px, bedY + 0.06, zFoot],
            [px, -rClamp * 0.55, zYoke],
          ],
          0.048,
          C_NACELLE_ALLOY,
          S_CAST,
          []
        );
        this.setInspectMeta(null);
        // Hex floor anchor bolts
        this.addPart(
          this.staticOpaque,
          'hex',
          this.matTRS(px, bedY + 0.09, zFoot, 0, 0, 0, 0.038, 0.032, 0.038),
          C_CHROME_STEEL,
          S_MIRROR,
          M.stand
        );
      }
      // Lower structural cradle arc collar
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(px, -rClamp - 0.04, 0, 0, 0, 0, 0.16, 0.09, rClamp * 1.2),
        C_DARK_TI,
        S_CNC,
        M.stand
      );
    }

    if (!this.gl) {
      this.solidParts = this.staticOpaque;
      return;
    }

    // 2. Build Closed-Manifold CAD Casings, Liners, Stator Cascades & Nozzle Solids
    const cad = buildJetStaticMeshes(L, c, detail);
    const isCompositeNacelle =
      L.type === 'turbofan_high' ||
      L.type === 'turbofan_geared' ||
      c.blade_material === 'Compósito Carbono';

    const boxAt = (x0: number, x1: number, r: number) => [
      this.matTRS((x0 + x1) * 0.5, 0, 0, 0, 0, 0, Math.max(0.1, x1 - x0), r * 2.1, r * 2.1),
    ];

    this.addSolidShell(
      this.uploadOwned(cad.intakeShell),
      isCompositeNacelle && !L.isScramjet ? C_CARBON_WEAVE : C_NACELLE_ALLOY,
      isCompositeNacelle && !L.isScramjet ? S_CARBON : S_SATIN,
      M.intake,
      boxAt(L.intakeX0, L.intakeX1, L.fanR * 1.06),
      true,
      isCompositeNacelle ? SEC_CARBON : SEC_TI
    );
    if (cad.intakeLip) {
      this.addSolidShell(
        this.uploadOwned(cad.intakeLip),
        C_CHROME_STEEL,
        S_MIRROR,
        M.intake,
        boxAt(L.intakeX0, L.intakeX0 + 0.14, L.fanR * 1.08),
        true,
        SEC_TI
      );
    }
    if (c.intake_type === 'Diverterless DSI' && !L.isAnyProp && !L.isScramjet) {
      this.addPart(
        this.staticOpaque,
        'sphere',
        this.matTRS(L.intakeX0 + 0.18, L.fanR * 0.82, 0, 0, 0, 0, 0.26, 0.14, 0.24),
        C_NACELLE_ALLOY,
        S_SATIN,
        M.intake
      );
    }

    if (L.isAnyProp) {
      // Turboprop / Propfan chin oil-cooler scoop + offset reduction gearbox housing
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(L.intakeX0 + 0.42, -L.coreR * 1.05, 0, 0, 0, 0, 0.56, 0.20, 0.34),
        C_NACELLE_ALLOY,
        S_SATIN,
        M.intake
      );
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(L.fanX + 0.22, 0, 0, 0, 0, Math.PI * 0.5, L.coreR * 0.62, 0.34, L.coreR * 0.62),
        C_DARK_TI,
        S_CAST,
        M.shafts
      );
    }

    if (L.type === 'turbofan_geared' && !L.isRamjet && !L.isScramjet) {
      // FDGS Star-Planetary Fan Drive Gear System housing behind the fan
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(L.fanX + 0.22, 0, 0, 0, 0, Math.PI * 0.5, L.coreR * 0.62, 0.22, L.coreR * 0.62),
        C_BRASS,
        S_BRASS,
        M.shafts
      );
    }

    if (cad.bypassShell) {
      this.addSolidShell(
        this.uploadOwned(cad.bypassShell),
        isCompositeNacelle ? C_CARBON_WEAVE : C_NACELLE_ALLOY,
        isCompositeNacelle ? S_CARBON : S_SATIN,
        M.bypassDuct,
        boxAt(L.bypassX0, L.bypassX1, L.fanR * 1.05),
        true,
        isCompositeNacelle ? SEC_CARBON : SEC_TI
      );
    }
    if (cad.splitterShell) {
      this.addSolidShell(
        this.uploadOwned(cad.splitterShell),
        C_TITANIUM_CNC,
        S_CNC,
        M.bypassDuct,
        boxAt(L.splitterX, L.compX0, L.coreR * 1.12),
        true,
        SEC_TI
      );
    }
    if (cad.ogvVanes) {
      this.addSolidShell(
        this.uploadOwned(cad.ogvVanes),
        C_TITANIUM_CNC,
        S_CNC,
        M.bypassDuct,
        boxAt(L.splitterX, L.splitterX + 0.24, L.fanR),
        true,
        SEC_TI
      );
    }

    // Turboramjet / J58-style external bleed-bypass pipes
    if (L.isRamjet && !L.isScramjet) {
      const tubes = L.type === 'turboramjet' ? 6 : 4;
      const tr = L.coreR * 1.28;
      this.setInspectMeta(M.bypassDuct);
      for (let t = 0; t < tubes; t++) {
        const ta = (t / tubes) * Math.PI * 2 + 0.26;
        const py = Math.cos(ta) * tr;
        const pz = Math.sin(ta) * tr;
        this.addPipe(
          this.staticOpaque,
          [
            [L.compX0 + 0.24, py * 0.84, pz * 0.84],
            [L.compX0 + 0.44, py, pz],
            [L.abX0 + 0.08, py, pz],
            [L.abX0 + 0.28, py * 0.84, pz * 0.84],
          ],
          0.044,
          C_INCONEL_CASE,
          S_CNC,
          [1, 2]
        );
      }
      this.setInspectMeta(null);
    }

    // Compressor Casing + Stationary Inter-Stage Stator Cascades + Split-Line Bolts & VSV Linkage
    this.addSolidShell(
      this.uploadOwned(cad.compShell),
      C_TITANIUM_CNC,
      S_CNC,
      M.compCasing,
      boxAt(L.compX0, L.compX1, L.coreR * (L.isCentrifugal ? 1.5 : 1.15)),
      true,
      SEC_TI
    );
    if (cad.compStators) {
      this.addSolidShell(
        this.uploadOwned(cad.compStators),
        C_DARK_TI,
        S_CNC,
        M.compCasing,
        boxAt(L.compX0, L.compX1, L.coreR),
        true,
        SEC_TI
      );
    }
    if (!L.isCentrifugal && L.compStages.length > 0) {
      // Top & bottom axial casing split-line flanges + hex bolts + VSV actuator torque bar
      for (const sgnY of [-1, 1]) {
        const fy = sgnY * (L.coreR + 0.045);
        this.addPart(
          this.staticOpaque,
          'bevelBox',
          this.matTRS((L.compX0 + L.compX1) * 0.5, fy, 0, 0, 0, 0, (L.compX1 - L.compX0) * 0.94, 0.036, 0.042),
          C_TITANIUM_CNC,
          S_CNC,
          M.compCasing
        );
        for (let b = 0; b < 6; b++) {
          const bx = L.compX0 + 0.08 + (b / 5) * (L.compX1 - L.compX0 - 0.16);
          this.addPart(
            this.staticOpaque,
            'hex',
            this.matTRS(bx, fy + sgnY * 0.02, 0.018, 0, 0, Math.PI * 0.5, 0.014, 0.026, 0.014),
            C_CHROME_STEEL,
            S_MIRROR,
            M.compCasing
          );
        }
      }
      // VSV actuator rod & bellcrank servo on upper-back compressor quadrant
      for (const sgnZ of [-1, 1]) {
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(
            (L.compX0 + L.compX1) * 0.5,
            L.coreR * 0.78,
            sgnZ * L.coreR * 0.78,
            0,
            0,
            Math.PI * 0.5,
            0.014,
            (L.compX1 - L.compX0) * 0.86,
            0.014
          ),
          C_CHROME_STEEL,
          S_MIRROR,
          M.compCasing
        );
      }
    }

    // Combustor Outer Vessel + Perforated/Canular Flame Liner + Annular Fuel Manifold & 12 Injector Nozzles
    this.addSolidShell(
      this.uploadOwned(cad.combOuterShell),
      C_INCONEL_CASE,
      S_CAST,
      M.combustor,
      boxAt(L.combX0, L.combX1, L.coreR * 1.18),
      true,
      SEC_INCONEL
    );
    this.addSolidShell(
      this.uploadOwned(cad.combInnerLiner),
      C_INCONEL_HOT,
      S_CNC,
      M.combustor,
      boxAt(L.combX0, L.combX1, L.coreR * 0.98),
      true,
      SEC_INCONEL
    );

    const fuelRingX = L.combX0 + 0.07;
    const fuelRingR = L.coreR + 0.095;
    this.addPart(
      this.staticOpaque,
      'torus',
      this.matTRS(fuelRingX, 0, 0, 0, Math.PI * 0.5, 0, fuelRingR, fuelRingR, 0.022),
      C_BRASS,
      S_BRASS,
      M.fuelManifold
    );
    const injCount = 12;
    for (let k = 0; k < injCount; k++) {
      const ka = (k / injCount) * Math.PI * 2;
      const cy = Math.cos(ka);
      const cz = Math.sin(ka);
      this.addPart(
        this.staticOpaque,
        'hex',
        this.matTRS(
          fuelRingX + 0.02,
          cy * (L.coreR + 0.068),
          cz * (L.coreR + 0.068),
          ka,
          0,
          0,
          0.024,
          0.055,
          0.024
        ),
        C_CHROME_STEEL,
        S_MIRROR,
        M.fuelManifold
      );
    }

    // Underbelly Accessory Gearbox (AGB), Finned FADEC Computer, Starter-Generator & Braided Piping
    if (!L.isRamjet && !L.isScramjet) {
      const agbY = -(L.hasBypassDuct ? L.coreR + 0.14 : L.coreR + 0.15);
      const agbX = (L.compX0 + L.compX1) * 0.5;
      // Cast magnesium/titanium AGB housing
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(agbX, agbY, 0, 0, 0, 0, 0.52, 0.14, 0.36),
        C_DARK_TI,
        S_CAST,
        M.fuelManifold
      );
      // Pneumatic air-turbine starter & IDG generator cylinders mounted fore/aft on AGB
      for (const sgnZ of [-1, 1]) {
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(agbX + 0.16, agbY + 0.02, sgnZ * 0.21, 0, 0, Math.PI * 0.5, 0.072, 0.28, 0.072),
          C_TITANIUM_CNC,
          S_CNC,
          M.fuelManifold
        );
      }
      // FADEC Dual-Channel Electronic Control Box with cooling fins (mounted on -Z side so cutaway stays clean)
      const fadecZ = -L.coreR - 0.11;
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(agbX - 0.12, -0.06, fadecZ, 0, 0, 0, 0.32, 0.19, 0.085),
        C_FADEC_CASE,
        S_SATIN,
        M.fuelManifold
      );
      for (let f = -2; f <= 2; f++) {
        this.addPart(
          this.staticOpaque,
          'box',
          this.matTRS(agbX - 0.12 + f * 0.055, -0.06, fadecZ - 0.046, 0, 0, 0, 0.014, 0.17, 0.022),
          C_TITANIUM_CNC,
          S_CNC,
          M.fuelManifold
        );
      }

      // Radial tower drive shaft housing connecting core N2 bevel gear down to AGB
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(L.compX0 + 0.18, agbY * 0.52, 0, 0, 0, 0, 0.042, Math.abs(agbY), 0.042),
        C_TITANIUM_CNC,
        S_CNC,
        M.fuelManifold
      );

      // Braided fuel & scavenge oil lines + high-pressure turbine cooling bleed pipe
      this.setInspectMeta(M.fuelManifold);
      for (const sgnZ of [-1, 1]) {
        this.addPipe(
          this.staticOpaque,
          [
            [agbX + 0.18, agbY + 0.03, sgnZ * 0.16],
            [L.combX0 - 0.08, -L.coreR * 0.85, sgnZ * (L.coreR + 0.10)],
            [fuelRingX, -0.04, sgnZ * fuelRingR],
          ],
          0.019,
          C_BRASS,
          S_BRASS,
          [1]
        );
        // Compressor 5th-stage customer/turbine cooling bleed air duct
        this.addPipe(
          this.staticOpaque,
          [
            [L.compX1 - 0.16, L.coreR * 0.72, sgnZ * L.coreR * 0.74],
            [(L.combX0 + L.combX1) * 0.5, L.coreR * 0.92, sgnZ * (L.coreR + 0.13)],
            [L.turbX0 + 0.14, L.coreR * 0.74, sgnZ * L.coreR * 0.76],
          ],
          0.024,
          C_COPPER_LINE,
          S_BRASS,
          [1]
        );
      }
      this.setInspectMeta(null);
    }

    // Turbine Casing + Stationary NGV Stators + Exhaust Frame Tailcone Plug
    this.addSolidShell(
      this.uploadOwned(cad.turbShell),
      C_INCONEL_CASE,
      S_CAST,
      M.turbCasing,
      boxAt(L.turbX0, L.turbX1, L.coreR * 1.16),
      true,
      SEC_INCONEL
    );
    if (cad.turbStators) {
      this.addSolidShell(
        this.uploadOwned(cad.turbStators),
        C_INCONEL_HOT,
        S_CNC,
        M.turbCasing,
        boxAt(L.turbX0, L.turbX1, L.coreR),
        true,
        SEC_INCONEL
      );
    }
    if (cad.tailconeMesh) {
      // Centerbody exhaust plug stays un-sliced so its aerodynamic cone silhouette reads clearly inside the cut
      this.addSolidShell(
        this.uploadOwned(cad.tailconeMesh),
        C_INCONEL_HOT,
        S_CNC,
        M.turbCasing,
        boxAt(L.tailconeX0, L.tailconeX1, L.coreR * 0.95),
        false
      );
    }

    // Turboprop / Propfan twin lateral angled exhaust stacks
    if (L.isAnyProp) {
      this.setInspectMeta(M.nozzle);
      for (const sgn of [-1, 1]) {
        this.addPipe(
          this.staticOpaque,
          [
            [L.turbX1 - 0.08, -0.02, sgn * L.coreR * 0.86],
            [L.turbX1 + 0.24, -0.08, sgn * L.coreR * 1.30],
            [L.turbX1 + 0.56, -0.13, sgn * L.coreR * 1.52],
          ],
          0.072,
          C_INCONEL_HOT,
          S_CAST,
          [1]
        );
      }
      this.setInspectMeta(null);
    }

    // Afterburner Corrugated Liner + V-Gutter Flameholder Rings & Radial Spraybars
    this.addSolidShell(
      this.uploadOwned(cad.abShell),
      C_DARK_TI,
      S_CAST,
      M.afterburner,
      boxAt(L.abX0, L.abX1, L.coreR * 1.12),
      true,
      SEC_TI
    );
    if (cad.flameholders) {
      this.addSolidShell(
        this.uploadOwned(cad.flameholders),
        C_INCONEL_HOT,
        S_CNC,
        M.afterburner,
        boxAt(L.abX0, L.abX0 + 0.26, L.coreR * 0.82),
        false
      );
      for (let sb = 0; sb < 8; sb++) {
        const sba = (sb / 8) * Math.PI * 2;
        const rMid = L.coreR * 0.62;
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(
            L.abX0 + 0.08,
            Math.cos(sba) * rMid,
            Math.sin(sba) * rMid,
            sba,
            0,
            0,
            0.011,
            L.coreR * 0.56,
            0.011
          ),
          C_BRASS,
          S_BRASS,
          M.afterburner
        );
      }
    }

    // Articulating Clamshell Thrust Reverser Buckets & Pivot Arms
    const revX = (L.abX0 + L.abX1) * 0.55;
    const revOpen = c.reverser === 'deployed' && !L.isAnyProp;
    for (const sgn of [-1, 1]) {
      const ry = revOpen ? sgn * (L.coreR * 1.24) : sgn * (L.coreR * 1.04);
      const rzTilt = revOpen ? sgn * -0.52 : 0;
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(revX, ry, 0, 0, 0, rzTilt, 0.36, 0.058, L.coreR * 1.28),
        revOpen ? C_CYAN_ACT : C_NACELLE_ALLOY,
        S_CNC,
        M.reverser
      );
      if (revOpen) {
        for (const zArm of [-L.coreR * 0.62, L.coreR * 0.62]) {
          this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(revX - 0.10, sgn * L.coreR * 0.88, zArm, 0, 0, sgn * 0.45, 0.018, 0.36, 0.018),
            C_CHROME_STEEL,
            S_MIRROR,
            M.reverser
          );
        }
      }
    }

    // Propelling Nozzle Solid + Variable C-D Hydraulic Unison Ring & 8 Actuator Rams
    this.addSolidShell(
      this.uploadOwned(cad.nozzleShell),
      C_NOZZLE_CARBON,
      c.nozzle_type === 'Convergente-Divergente' ? S_CAST : S_CNC,
      M.nozzle,
      boxAt(L.nozX0, L.nozExitX, L.coreR * 1.15),
      true,
      SEC_TI
    );
    if (c.nozzle_type === 'Convergente-Divergente') {
      const ringX = L.nozX0 + 0.05;
      const ringR = L.coreR + 0.088;
      this.addPart(
        this.staticOpaque,
        'torus',
        this.matTRS(ringX, 0, 0, 0, Math.PI * 0.5, 0, ringR, ringR, 0.026),
        C_TITANIUM_CNC,
        S_CNC,
        M.nozzle
      );
      for (let a = 0; a < 8; a++) {
        const aa = (a / 8) * Math.PI * 2;
        const ay = Math.cos(aa) * ringR;
        const az = Math.sin(aa) * ringR;
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(L.abX1 - 0.16, ay, az, 0, 0, Math.PI * 0.5, 0.024, 0.24, 0.024),
          C_DARK_TI,
          S_CNC,
          M.nozzle
        );
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(ringX - 0.06, ay, az, 0, 0, Math.PI * 0.5, 0.013, 0.22, 0.013),
          C_CHROME_STEEL,
          S_MIRROR,
          M.nozzle
        );
      }
    }

    // 3. Build Custom Twisted 3D Airfoil Dynamic Rotor Meshes
    const isSpike = c.intake_type === 'Supersonic Cone' || L.isRamjet;
    const spinBaseR = L.isAnyProp
      ? 0.20
      : isSpike
        ? L.coreR * 0.56
        : L.hasBypassDuct
          ? L.fanR * 0.28
          : L.coreR * 0.36;
    const spinLen = isSpike ? 0.88 : L.isAnyProp ? 0.42 : 0.44;
    const spinner = this.uploadOwned(buildSpinnerConeMesh(spinBaseR, spinLen, isSpike, detail));

    let fan: MeshBuffer | null = null;
    let propFront: MeshBuffer | null = null;
    let propRear: MeshBuffer | null = null;

    if (L.isPropfan) {
      propFront = this.uploadOwned(buildPropellerRotorMesh(0.19, L.fanR, 8, 1, true, detail));
      propRear = this.uploadOwned(buildPropellerRotorMesh(0.18, L.fanR * 0.94, 8, -1, true, detail));
    } else if (L.isProp) {
      propFront = this.uploadOwned(buildPropellerRotorMesh(0.19, L.fanR, 6, 1, true, detail));
    } else if (!L.isRamjet && !L.isScramjet && (L.hasBypassDuct || L.compStages.length > 0 || L.isCentrifugal)) {
      const fanTip = L.hasBypassDuct ? L.fanR * 0.935 : L.coreR * 0.93;
      const fanHub = Math.max(0.12, spinBaseR * 0.96);
      const fanBlades =
        L.type === 'turbofan_high' ? 22 : L.type === 'turbofan_geared' ? 20 : L.hasBypassDuct ? 18 : 16;
      fan = this.uploadOwned(
        buildAxialRotorMesh(
          {
            rHub: fanHub,
            rTip: fanTip,
            chord: L.hasBypassDuct ? 0.20 : 0.13,
            blades: fanBlades,
            rootAngle: 0.42,
            tipAngle: 1.02,
            camber: 0.09,
            sweptFan: L.hasBypassDuct,
          },
          detail
        )
      );
    }

    const centrifugal =
      L.isCentrifugal && c.compressor_stages > 0
        ? this.uploadOwned(
            buildCentrifugalImpellerMesh(
              L.coreR * 0.36,
              L.coreR * 1.34,
              (L.compX1 - L.compX0) * 0.72,
              detail
            )
          )
        : null;

    const compStages = L.compStages.map((st) => this.uploadOwned(buildAxialRotorMesh(st, detail)));
    const turbStages = L.turbStages.map((st) => this.uploadOwned(buildAxialRotorMesh(st, detail)));

    this.dynMeshes = {
      spinner,
      fan,
      propFront,
      propRear,
      centrifugal,
      compStages,
      turbStages,
    };

    if (this.envOpaque.length === 0) this.rebuildEnv();
    this._staticSorted = false;
    this._needsRender = true;
  }

  private updateCutaway(eye: Vec3): number {
    const exp = this.getExplodeScale();
    const open = this.isCutawayRender() && exp < 0.01;
    this.openSide = cutSide(this.openSide, eye[2], Math.hypot(eye[1], eye[2]));
    this.shellCut.planes = open
      ? [
          [0, 0, this.openSide, 0],
          [0, 0, 0, 0],
        ]
      : [
          [0, 0, 0, 0],
          [0, 0, 0, 0],
        ];

    const alpha = 0.22 + 0.78 * exp;
    const fading = open && alpha < 0.99;
    const key = `${this.openSide}|${fading}`;
    if (this.splitKey !== key) {
      this.splitKey = key;
      const inFrontAccessory = (item: ScenePart) => {
        if (!fading || item.mesh) return false;
        const id = item.meta?.id ?? '';
        if (id === 'jet-stand') return false;
        return item.model[14] * this.openSide > 0.10;
      };
      this.solidParts = this.staticOpaque.filter((item) => !inFrontAccessory(item));
      this.fadedParts = this.staticOpaque.filter(inFrontAccessory);
    }
    return alpha;
  }

  public renderGL(): void {
    const gl = this.gl;
    if (!gl) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (!w || !h) return;
    gl.viewport(0, 0, w, h);

    const studioOn = appState.isStudioBgEnabled();
    const cadRealism = appState.isCadRealismEnabled() ? 1.0 : 0.0;
    const cinematicOn = studioOn || cadRealism > 0.5 ? 1.0 : 0.65;
    if (studioOn) {
      gl.clearColor(0.012, 0.014, 0.02, 1.0);
    } else {
      gl.clearColor(0, 0, 0, 0);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

    const { eye, viewProj } = this.computeCameraFraming(w, h);
    this.syncRenderFrameHover(viewProj);
    const lowPerf = appState.isPerfEnabled() ? 1.0 : 0.0;
    this.meshes = lowPerf > 0.5 && this.loMeshes ? this.loMeshes : this.hiMeshes || this.meshes;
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

    const fadeAlpha = this.updateCutaway(eye);
    this.drawPartListWithAssembly(this.solidParts);
    if (this.isCutawayRender() && this.getExplodeScale() < 0.01 && !this.assemblyAnimActive) {
      this.capSection(this.cappedParts, this.openSide, 0);
    }

    if (this.envOpaque.length) {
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

    const c = this.config;
    const M = this.getMetaMap();
    const L = this.layout;
    const dyn = this.dynMeshes;
    const blade = this.getBladeAppearance();
    const n1Ang = this.crankAngle;
    const n2Ang = c.spools === '1 Eixo' ? n1Ang : n1Ang * 1.48;
    const n3Ang = c.spools === '3 Eixos' ? n1Ang * 1.88 : n2Ang;
    const propAng = L.type === 'turbofan_geared' ? n1Ang * 0.34 : L.isAnyProp ? n1Ang * 0.24 : n1Ang;

    const hasRotors = L.compStages.length > 0 || L.turbStages.length > 0 || L.isCentrifugal;

    // 1. Concentric Hollow Spool Shafts (LP N1 central maraging shaft + HP N2/N3 outer torque drum)
    if (hasRotors) {
      const n1Start = L.fanX - 0.05;
      const n1End = L.turbStages.length > 0 ? L.turbX1 - 0.04 : L.combX1;
      const n1M = this.matSpinX(
        (n1Start + n1End) * 0.5,
        0,
        0,
        n1Ang,
        0,
        0,
        Math.PI * 0.5,
        0.056,
        Math.max(0.4, n1End - n1Start),
        0.056
      );
      this.drawDynamicItem(this.meshes.cyl, 'cyl', n1M, C_MARAGING, S_MIRROR, M.shafts);

      if (c.spools !== '1 Eixo') {
        const hpStart = L.compX0 + (L.compX1 - L.compX0) * 0.35;
        const hpEnd = L.turbX0 + (L.turbX1 - L.turbX0) * 0.48;
        const hpM = this.matSpinX(
          (hpStart + hpEnd) * 0.5,
          0,
          0,
          n2Ang,
          0,
          0,
          Math.PI * 0.5,
          0.094,
          Math.max(0.3, hpEnd - hpStart),
          0.094
        );
        this.drawDynamicItem(this.meshes.hollowCyl, 'hollowCyl', hpM, C_BRASS, S_BRASS, M.shafts);
      }
    }

    // 2. Ogive Nose Spinner (with visual white spiral balance mark) + Front Fan Blisk / Scimitar Propellers
    if (dyn) {
      const isWedge = c.intake_type === 'Scramjet Wedge' || L.isScramjet;
      if (!isWedge) {
        const spinX = L.isPropfan ? L.fanX - 0.14 : L.fanX - 0.10;
        const spinM = this.matSpinX(spinX, 0, 0, propAng, 0, 0, 0, 1, 1, 1);
        const isSpike = c.intake_type === 'Supersonic Cone' || L.isRamjet;
        this.drawDynamicItem(
          dyn.spinner,
          null,
          spinM,
          isSpike ? C_TITANIUM_CNC : C_DARK_TI,
          isSpike ? S_CNC : S_SATIN,
          M.cone
        );
        this.recordHoverProxy(
          'cone',
          this.matTRS(spinX - 0.22, 0, 0, 0, 0, Math.PI * 0.5, 0.22, 0.44, 0.22),
          M.cone
        );
        if (!isSpike && !L.isRamjet) {
          // Off-axis white spiral spinner stripe lug so rotation reads crisply at any RPM
          const lugA = propAng;
          const lugR = L.hasBypassDuct ? L.fanR * 0.13 : 0.085;
          const lugM = this.matTRS(
            spinX - 0.15,
            Math.cos(lugA) * lugR,
            Math.sin(lugA) * lugR,
            lugA,
            0.35,
            0,
            0.12,
            0.018,
            0.028
          );
          this.drawDynamicItem(this.meshes.bevelBox, null, lugM, [0.95, 0.96, 0.98, 1.0], S_SATIN, M.cone);
        }
      }

      if (L.isPropfan && dyn.propFront && dyn.propRear) {
        const p1M = this.matSpinX(L.fanX - 0.08, 0, 0, propAng, 0, 0, 0, 1, 1, 1);
        this.drawDynamicItem(dyn.propFront, null, p1M, blade.col, blade.spec, M.fan);
        const p2M = this.matSpinX(L.fanX + 0.16, 0, 0, -propAng * 1.08, 0, 0, 0, 1, 1, 1);
        this.drawDynamicItem(dyn.propRear, null, p2M, C_TITANIUM_CNC, S_CNC, M.fan);
        this.recordHoverProxy(
          'cyl',
          this.matTRS(L.fanX + 0.04, 0, 0, 0, 0, Math.PI * 0.5, L.fanR, 0.36, L.fanR),
          M.fan
        );
      } else if (L.isProp && dyn.propFront) {
        const pM = this.matSpinX(L.fanX - 0.04, 0, 0, propAng, 0, 0, 0, 1, 1, 1);
        this.drawDynamicItem(dyn.propFront, null, pM, blade.col, blade.spec, M.fan);
        this.recordHoverProxy(
          'cyl',
          this.matTRS(L.fanX - 0.04, 0, 0, 0, 0, Math.PI * 0.5, L.fanR, 0.22, L.fanR),
          M.fan
        );
      } else if (dyn.fan) {
        const fM = this.matSpinX(L.fanX, 0, 0, propAng, 0, 0, 0, 1, 1, 1);
        this.drawDynamicItem(dyn.fan, null, fM, blade.col, blade.spec, M.fan);
        this.recordHoverProxy(
          'cyl',
          this.matTRS(L.fanX, 0, 0, 0, 0, Math.PI * 0.5, L.fanR * 0.94, 0.22, L.fanR * 0.94),
          M.fan
        );
      }

      // 3. Multi-Stage Axial Compressor Blisks (or Radial Centrifugal Impeller)
      if (dyn.centrifugal) {
        const cx = (L.compX0 + L.compX1) * 0.5;
        const cM = this.matSpinX(cx, 0, 0, n2Ang, 0, 0, 0, 1, 1, 1);
        this.drawDynamicItem(dyn.centrifugal, null, cM, blade.col, blade.spec, M.compRotors);
        this.recordHoverProxy(
          'cyl',
          this.matTRS(cx, 0, 0, 0, 0, Math.PI * 0.5, L.coreR * 1.32, 0.36, L.coreR * 1.32),
          M.compRotors
        );
      } else {
        L.compStages.forEach((st, idx) => {
          const mesh = dyn.compStages[idx];
          if (!mesh) return;
          const ang = (st.spool === 3 ? n3Ang : st.spool === 2 ? n2Ang : n1Ang) + idx * 0.37;
          const sM = this.matSpinX(st.x, 0, 0, ang, 0, 0, 0, 1, 1, 1);
          const stageCol = st.spool >= 2 ? C_TITANIUM_CNC : blade.col;
          const stageSpec = st.spool >= 2 ? S_CNC : blade.spec;
          this.drawDynamicItem(mesh, null, sM, stageCol, stageSpec, M.compRotors);
        });
        if (L.compStages.length > 0) {
          this.recordHoverProxy(
            'cyl',
            this.matTRS(
              (L.compX0 + L.compX1) * 0.5,
              0,
              0,
              0,
              0,
              Math.PI * 0.5,
              L.coreR * 0.9,
              L.compX1 - L.compX0,
              L.coreR * 0.9
            ),
            M.compRotors
          );
        }
      }

      // 4. Multi-Stage High-Temperature Turbine Rotors (HPT / IPT / LPT)
      const isRunning = this.hooks.isOn() && this.hooks.getCurrentRpm() > 80;
      const thrNorm = Math.max(0, Math.min(1, this.hooks.getThrottlePct() / 100));
      const hptGlow = isRunning ? 0.16 + 0.28 * thrNorm : 0;
      L.turbStages.forEach((st, idx) => {
        const mesh = dyn.turbStages[idx];
        if (!mesh) return;
        const ang = (st.spool === 3 ? n3Ang : st.spool === 2 ? n2Ang : n1Ang) + idx * 0.44;
        const tM = this.matSpinX(st.x, 0, 0, ang, 0, 0, 0, 1, 1, 1);
        const stageHeat = idx === 0 ? hptGlow : idx === 1 ? hptGlow * 0.5 : 0;
        const col: Color4 = [
          Math.min(1, C_INCONEL_HOT[0] + stageHeat * 0.75),
          Math.min(1, C_INCONEL_HOT[1] + stageHeat * 0.22),
          Math.max(0.2, C_INCONEL_HOT[2] - stageHeat * 0.12),
          1.0,
        ];
        this.drawDynamicItem(mesh, null, tM, col, S_CNC, M.turbRotors);
      });
      if (L.turbStages.length > 0) {
        this.recordHoverProxy(
          'cyl',
          this.matTRS(
            (L.turbX0 + L.turbX1) * 0.5,
            0,
            0,
            0,
            0,
            Math.PI * 0.5,
            L.coreR * 0.92,
            L.turbX1 - L.turbX0,
            L.coreR * 0.92
          ),
          M.turbRotors
        );
      }
    }

    // 5. Dynamic Combustor Plasma Ring, Afterburner Flame & Biconical Mach Shock Diamonds
    const isRunning = this.hooks.isOn() && this.hooks.getCurrentRpm() > 80;
    const abLit =
      isRunning &&
      canJetEngineUseAfterburner(c) &&
      this.hooks.isAfterburnerActive() &&
      !L.isAnyProp &&
      c.reverser !== 'deployed';

    if (isRunning) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);

      const flameCol = this.getFlameColor();
      const thrNorm = Math.max(0.12, this.hooks.getThrottlePct() / 100);
      const pulse = 0.92 + 0.08 * Math.sin(this.exhaustPhase * 17.0);

      // Internal combustion chamber plasma torus visible through cutaway!
      const combMidX = (L.combX0 + L.combX1) * 0.5;
      const combFlameM = this.matTRS(
        combMidX,
        0,
        0,
        0,
        Math.PI * 0.5,
        0,
        L.coreR * 0.72,
        L.coreR * 0.72,
        0.13 * pulse
      );
      this.drawItem(
        this.meshes.torus,
        combFlameM,
        [flameCol[0], flameCol[1], flameCol[2], (0.36 + 0.44 * thrNorm) * pulse],
        [1.15, -1],
        viewProj
      );

      if (!L.isAnyProp && c.reverser !== 'deployed') {
        const nozX = L.nozExitX;
        const exitR = L.nozExitR;
        const plumeLen = (abLit ? 2.15 : 0.78) * (0.45 + 0.55 * thrNorm);

        if (abLit) {
          // Augmenter duct internal flame glow behind the V-gutter flameholders
          const ductFlameM = this.matTRS(
            (L.abX0 + L.nozExitX) * 0.5 + 0.06,
            0,
            0,
            0,
            0,
            Math.PI * 0.5,
            L.coreR * 0.78,
            L.nozExitX - L.abX0 - 0.12,
            L.coreR * 0.78
          );
          this.drawItem(
            this.meshes.cyl,
            ductFlameM,
            [flameCol[0], flameCol[1], Math.min(1, flameCol[2] + 0.18), 0.38 * pulse],
            [1.2, -1],
            viewProj
          );
        }

        // Outer turbulent mixing shear plume
        const plumeM = this.matTRS(
          nozX + plumeLen * 0.46,
          0,
          0,
          0,
          0,
          -Math.PI * 0.5,
          exitR * (abLit ? 0.96 : 0.68),
          plumeLen,
          exitR * (abLit ? 0.96 : 0.68)
        );
        this.drawItem(
          this.meshes.cone,
          plumeM,
          [flameCol[0], flameCol[1], flameCol[2], (abLit ? 0.46 : 0.20) * pulse],
          [1.15, -1],
          viewProj
        );

        // Supersonic inner Mach core + biconical Mach shock diamonds
        if (abLit) {
          const innerM = this.matTRS(
            nozX + plumeLen * 0.34,
            0,
            0,
            0,
            0,
            -Math.PI * 0.5,
            exitR * 0.56,
            plumeLen * 0.74,
            exitR * 0.56
          );
          this.drawItem(
            this.meshes.cone,
            innerM,
            [0.88, 0.94, 1.0, 0.42 * pulse],
            [1.25, -1],
            viewProj
          );

          const diamonds = lowPerf > 0.5 ? 3 : 6;
          const cellSpacing = (plumeLen * 0.78) / diamonds;
          for (let d = 0; d < diamonds; d++) {
            const decay = 1 - d / (diamonds + 0.6);
            const jitter = 0.015 * Math.sin(this.exhaustPhase * 22 + d * 1.7);
            const dx = nozX + 0.14 + d * cellSpacing + jitter;
            const dr = exitR * 0.44 * decay;
            const halfCell = cellSpacing * 0.36 * decay;
            // Biconical shock cell (upstream compression cone + downstream expansion cone)
            const frontCone = this.matTRS(dx - halfCell * 0.5, 0, 0, 0, 0, Math.PI * 0.5, dr, halfCell, dr);
            const backCone = this.matTRS(dx + halfCell * 0.5, 0, 0, 0, 0, -Math.PI * 0.5, dr, halfCell, dr);
            const dCol: Color4 = [0.95, 0.92, 1.0, 0.62 * decay * pulse];
            this.drawItem(this.meshes.cone, frontCone, dCol, [1.3, -1], viewProj);
            this.drawItem(this.meshes.cone, backCone, dCol, [1.3, -1], viewProj);
          }
        }
      }

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // Faded foreground external accessories in front of the open cutaway plane
    if (this.fadedParts.length > 0 && fadeAlpha < 0.99) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      this.drawPartListWithAssembly(this.fadedParts, fadeAlpha, false);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    if (this.hiMeshes) this.meshes = this.hiMeshes;
  }

  public renderFallback2D(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
