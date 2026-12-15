/* eslint-disable @typescript-eslint/no-explicit-any */
import { canJetEngineUseAfterburner, getDefaultJetConfig } from '../physics/jetPhysics';
import { appState } from '../state/appState';
import type { JetConfig, JetEngineTypeId } from '../types/powertrain';
import { buildStudioEnvironment } from './studioEnvironment';
import { BaseMotor3DViewer, type Color4, type PartInspectMeta, type Spec2 } from './webglCore';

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

const C_TITANIUM: Color4 = [0.68, 0.72, 0.78, 1.0];
const C_DARK_TI: Color4 = [0.24, 0.27, 0.32, 1.0];
const C_INCONEL: Color4 = [0.56, 0.48, 0.38, 1.0];
const C_CARBON: Color4 = [0.13, 0.15, 0.19, 1.0];
const C_NACELLE: Color4 = [0.20, 0.24, 0.30, 1.0];
const C_STEEL: Color4 = [0.80, 0.84, 0.90, 1.0];
const C_BRASS: Color4 = [0.84, 0.64, 0.26, 1.0];
const C_CYAN_ACCENT: Color4 = [0.22, 0.74, 0.96, 1.0];

const S_BRASS: Spec2 = [0.80, 62];
const S_SATIN: Spec2 = [0.56, 44];
const S_TI: Spec2 = [0.78, 62];
const S_MIRROR: Spec2 = [0.86, 72];

export class JetMotor3DViewer extends BaseMotor3DViewer {
  public config: JetConfig = getDefaultJetConfig('turbofan_low');
  private readonly hooks: JetViewerSimHooks;
  private exhaustPhase = 0;
  private nozExitX = 2.25;

  constructor(canvas: HTMLCanvasElement, hooks: JetViewerSimHooks) {
    super(
      canvas,
      hooks.stageId || 'jet-motor-bg-stage',
      hooks.dashboardMainId || 'jet-dashboard-main'
    );
    this.hooks = hooks;
    this.baseDist = 7.0;
    this.defaultCam.yaw = -0.58;
    this.defaultCam.pitch = 0.28;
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

    const curRpm = this.hooks.getCurrentRpm();
    const slowDiv = Math.max(1, this.hooks.getSlowMo() || 1);
    if (curRpm > 40) {
      const omega = Math.min(48, 2.5 + Math.pow(curRpm / 160, 0.56) * 3.5);
      const step = Math.min(0.56, (dt * omega) / slowDiv);
      this.crankAngle = (this.crankAngle + step) % (Math.PI * 2);
      const flowSpeed = 0.8 + Math.min(3.5, (curRpm / Math.max(1000, this.hooks.getMaxRpm())) * 2.8);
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
        namePt: 'Berço & Pilar de Teste',
        nameEn: 'Test-Cell Thrust Stand',
        sizePt: `Suporte estrutural`,
        sizeEn: `Structural thrust mount`,
        matPt: 'Aço Estrutural',
        matEn: 'Structural Steel',
        explode: [0, -1.25, 0],
      },
      intake: {
        id: 'jet-intake',
        namePt: `Admissão (${c.intake_type})`,
        nameEn: `Intake (${c.intake_type})`,
        sizePt: `Ø ${c.fan_diam_mm} mm`,
        sizeEn: `Ø ${c.fan_diam_mm} mm`,
        matPt: 'Compósito & Titânio',
        matEn: 'Composite & Titanium',
        explode: [-2.45, 0.25, 0],
      },
      cone: {
        id: 'jet-spinner',
        namePt: c.intake_type === 'Supersonic Cone' ? 'Cone de Onda de Choque' : 'Cone / Spinner Frontal',
        nameEn: c.intake_type === 'Supersonic Cone' ? 'Supersonic Shock Cone' : 'Front Spinner Cone',
        sizePt: `${c.intake_type}`,
        sizeEn: `${c.intake_type}`,
        matPt: 'Liga de Titânio Polida',
        matEn: 'Polished Titanium Alloy',
        explode: [-3.20, 0.55, 0.45],
      },
      fan: {
        id: 'jet-fan',
        namePt:
          c.cycle_mode === 'Turboprop' || c.cycle_mode === 'Propfan'
            ? 'Hélice / Rotor Aberto'
            : `Fan / Rotor Entrada (BPR ${c.bpr})`,
        nameEn:
          c.cycle_mode === 'Turboprop' || c.cycle_mode === 'Propfan'
            ? 'Propeller / Open Rotor'
            : `Front Fan (BPR ${c.bpr})`,
        sizePt: `Ø ${c.fan_diam_mm} mm`,
        sizeEn: `Ø ${c.fan_diam_mm} mm`,
        matPt: c.blade_material,
        matEn: c.blade_material,
        explode: [-2.05, 0.85, 0.95],
      },
      bypassDuct: {
        id: 'jet-bypass',
        namePt: `Conduta Bypass (BPR ${c.bpr.toFixed(1)})`,
        nameEn: `Bypass Nacelle (BPR ${c.bpr.toFixed(1)})`,
        sizePt: `Relação ${c.bpr.toFixed(1)}:1`,
        sizeEn: `Ratio ${c.bpr.toFixed(1)}:1`,
        matPt: 'Fibra de Carbono & Kevlar',
        matEn: 'Carbon Fiber & Kevlar',
        explode: [-1.05, 1.45, -1.05],
      },
      compCasing: {
        id: 'jet-comp-case',
        namePt: `Cárter do Compressor (OPR ${c.opr})`,
        nameEn: `Compressor Casing (OPR ${c.opr})`,
        sizePt: `${c.compressor_stages} estágios`,
        sizeEn: `${c.compressor_stages} stages`,
        matPt: 'Liga de Titânio / Aço',
        matEn: 'Titanium / Steel Alloy',
        explode: [-0.55, 1.15, -1.25],
      },
      compRotors: {
        id: 'jet-comp-rotors',
        namePt: `Rotores do Compressor ×${c.compressor_stages}`,
        nameEn: `Compressor Rotors ×${c.compressor_stages}`,
        sizePt: `OPR ${c.opr}:1`,
        sizeEn: `OPR ${c.opr}:1`,
        matPt: c.blade_material,
        matEn: c.blade_material,
        explode: [-0.55, 0.55, 1.15],
      },
      combustor: {
        id: 'jet-combustor',
        namePt: `Câmara de Combustão (${c.combustor_type})`,
        nameEn: `Combustor (${c.combustor_type})`,
        sizePt: `TIT ${c.tit_c} °C`,
        sizeEn: `TIT ${c.tit_c} °C`,
        matPt: 'Superliga Inconel & Cerâmica',
        matEn: 'Inconel & Thermal Ceramic',
        explode: [0.35, 1.35, 0.65],
      },
      fuelManifold: {
        id: 'jet-fuel',
        namePt: `Injetores & Rampa (${c.fuel_type})`,
        nameEn: `Fuel Manifold (${c.fuel_type})`,
        sizePt: `Fluxo ${c.fuel_flow_pct}%`,
        sizeEn: `Flow ${c.fuel_flow_pct}%`,
        matPt: 'Aço Inox & Latão',
        matEn: 'Stainless Steel & Brass',
        explode: [0.35, -0.85, 1.35],
      },
      turbCasing: {
        id: 'jet-turb-case',
        namePt: `Cárter da Turbina ×${c.turbine_stages}`,
        nameEn: `Turbine Casing ×${c.turbine_stages}`,
        sizePt: `${c.turbine_stages} estágios`,
        sizeEn: `${c.turbine_stages} stages`,
        matPt: 'Inconel 718 Refratário',
        matEn: 'Refractory Inconel 718',
        explode: [1.15, 1.15, -1.15],
      },
      turbRotors: {
        id: 'jet-turb-rotors',
        namePt: `Discos da Turbina ×${c.turbine_stages}`,
        nameEn: `Turbine Discs ×${c.turbine_stages}`,
        sizePt: `${c.spools}`,
        sizeEn: `${c.spools}`,
        matPt: 'Cristal Único Inconel',
        matEn: 'Single-Crystal Inconel',
        explode: [1.15, 0.45, 1.25],
      },
      shafts: {
        id: 'jet-shafts',
        namePt: `Veios Concêntricos (${c.spools})`,
        nameEn: `Concentric Spools (${c.spools})`,
        sizePt: `Até ${c.max_rpm} RPM`,
        sizeEn: `Up to ${c.max_rpm} RPM`,
        matPt: 'Aço Maraging Alta Resist.',
        matEn: 'High-Strength Maraging Steel',
        explode: [0.15, -1.05, 0],
      },
      afterburner: {
        id: 'jet-afterburner',
        namePt: `Conduta Pós-Combustor (${c.afterburner})`,
        nameEn: `Afterburner Duct (${c.afterburner})`,
        sizePt: `Estabilizadores de chama`,
        sizeEn: `Flameholder ring & liner`,
        matPt: 'Liga Níquel-Cobalto',
        matEn: 'Ni-Co High-Temp Alloy',
        explode: [2.05, 0.75, -0.85],
      },
      reverser: {
        id: 'jet-reverser',
        namePt: 'Inversor de Empuxo (Reverser)',
        nameEn: 'Thrust Reverser Doors',
        sizePt: c.reverser === 'deployed' ? 'Ativo / Aberto' : 'Recolhido',
        sizeEn: c.reverser === 'deployed' ? 'Deployed' : 'Stowed',
        matPt: 'Titânio & Atuadores Hidráulicos',
        matEn: 'Titanium & Hydraulic Actuators',
        explode: [2.25, 1.45, 0.95],
      },
      nozzle: {
        id: 'jet-nozzle',
        namePt: `Bocal (${c.nozzle_type})`,
        nameEn: `Nozzle (${c.nozzle_type})`,
        sizePt: `Ciclo ${c.cycle_mode}`,
        sizeEn: `Cycle ${c.cycle_mode}`,
        matPt: 'Carbono-Carbono & Inconel',
        matEn: 'Carbon-Carbon & Inconel',
        explode: [2.95, 0.25, 0.55],
      },
    };
  }

  private getBladeAppearance(): { col: Color4; spec: Spec2 } {
    switch (this.config.blade_material) {
      case 'Inconel 718':
        return { col: C_INCONEL, spec: S_TI };
      case 'Compósito Carbono':
        return { col: C_CARBON, spec: S_SATIN };
      default:
        return { col: C_TITANIUM, spec: S_MIRROR };
    }
  }

  private getFlameColor(): Color4 {
    switch (this.config.fuel_type) {
      case 'Hidrogénio Líquido':
        return [0.48, 0.76, 1.0, 1.0];
      case 'SAF Biocombustível':
        return [0.95, 0.68, 0.26, 1.0];
      case 'JP-8 Militar':
        return [1.0, 0.82, 0.38, 1.0];
      default:
        return [1.0, 0.48, 0.14, 1.0];
    }
  }

  private getGeometryMetrics() {
    const c = this.config;
    const type: JetEngineTypeId = c.engine_type;
    const fanNorm = Math.max(0, Math.min(1, (c.fan_diam_mm - 250) / 1750));
    const coreR = 0.25 + fanNorm * 0.12;
    const bprScale = 1 + Math.min(1.15, c.bpr * 0.085);
    const isPropStyle = c.cycle_mode === 'Turboprop' || c.cycle_mode === 'Propfan';
    const fanR = isPropStyle
      ? 0.70 + fanNorm * 0.56
      : Math.max(
          coreR * 1.04,
          (0.32 + fanNorm * 0.46) *
            (type === 'turbofan_high' || type === 'turbofan_geared' ? 1.16 : bprScale * 0.78)
        );
    const compStages = Math.max(0, Math.min(6, Math.round(c.compressor_stages)));
    const turbStages = Math.max(0, Math.min(6, Math.round(c.turbine_stages)));
    return { type, coreR, fanR, compStages, turbStages };
  }

  public rebuildScene(): void {
    this.staticOpaque = [];
    this.staticTrans = [];
    this.sceneCenterX = 0;

    const c = this.config;
    const M = this.getMetaMap();
    const g = this.getGeometryMetrics();
    const flameCol = this.getFlameColor();
    const isProp = c.cycle_mode === 'Turboprop';
    const isPropfan = c.cycle_mode === 'Propfan';
    const isAnyProp = isProp || isPropfan;
    const isCentrifugal = g.type === 'turbojet_centrifugal' && c.cycle_mode === 'Turbojato';
    const isRamjet = c.cycle_mode === 'Ramjet' || g.type === 'ramjet' || g.type === 'turboramjet';
    const isScramjet = c.cycle_mode === 'Scramjet' || g.type === 'scramjet';
    const isTurbofanShroud = c.cycle_mode === 'Turbofan' || (!isAnyProp && !isRamjet && !isScramjet && c.bpr > 0.2);
    const abSupported = canJetEngineUseAfterburner(c);

    // 1. Test-Cell Mounting Stand + Structural Trunnion Clamps
    this.addPart(
      this.staticOpaque,
      'bevelBox',
      this.matTRS(0.1, -1.28, 0, 0, 0, 0, 4.8, 0.20, 1.85),
      C_DARK_TI,
      S_SATIN,
      M.stand
    );
    const frontMountX = -0.82;
    const rearMountX = 1.06;
    for (const [px, rClamp] of [
      [frontMountX, g.coreR * 1.08],
      [rearMountX, g.coreR * 1.12],
    ] as const) {
      const topY = -rClamp;
      const botY = -1.18;
      const pylonH = Math.max(0.24, topY - botY);
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(px, (topY + botY) * 0.5, 0, 0, 0, 0, 0.19, pylonH, 0.34),
        C_NACELLE,
        S_SATIN,
        M.stand
      );
      this.addPart(
        this.staticOpaque,
        'torus',
        this.matTRS(px, 0, 0, 0, Math.PI * 0.5, 0, rClamp, rClamp, 0.055),
        C_DARK_TI,
        S_TI,
        M.stand
      );
    }

    // 2. Intake Cowl, Hypersonic Wedge, or Turboprop Chin Scoop
    const intakeX = -1.78;
    if (isScramjet || c.intake_type === 'Scramjet Wedge') {
      // Faceted hypersonic wedge inlet & twin compression ramps
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(intakeX - 0.15, -0.18, 0, 0, 0, 0.24, 1.15, 0.14, g.coreR * 2.1),
        C_DARK_TI,
        S_TI,
        M.intake
      );
      this.addPart(
        this.staticTrans,
        'bevelBox',
        this.matTRS(intakeX + 0.12, 0.12, 0, 0, 0, 0, 1.10, g.coreR * 1.1, g.coreR * 2.2),
        C_NACELLE,
        S_SATIN,
        M.intake
      );
    } else if (!isAnyProp) {
      this.addPart(
        this.staticTrans,
        'cyl',
        this.matTRS(intakeX, 0, 0, 0, 0, Math.PI * 0.5, g.fanR * 1.04, 0.62, g.fanR * 1.04),
        C_NACELLE,
        S_SATIN,
        M.intake
      );
      this.addPart(
        this.staticOpaque,
        'torus',
        this.matTRS(intakeX - 0.30, 0, 0, 0, Math.PI * 0.5, 0, g.fanR * 1.02, g.fanR * 1.02, 0.08),
        C_STEEL,
        S_MIRROR,
        M.intake
      );
      if (c.intake_type === 'Diverterless DSI') {
        this.addPart(
          this.staticOpaque,
          'sphere',
          this.matTRS(intakeX - 0.18, g.fanR * 0.78, 0, 0, 0, 0, 0.24, 0.16, 0.26),
          C_NACELLE,
          S_SATIN,
          M.intake
        );
      }
    } else {
      // Turboprop / Propfan planetary nose reduction gearbox + chin oil cooler scoop
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(intakeX + 0.18, -g.coreR * 1.12, 0, 0, 0, 0, 0.60, 0.22, 0.34),
        C_NACELLE,
        S_SATIN,
        M.intake
      );
      this.addPart(
        this.staticOpaque,
        'cone',
        this.matTRS(intakeX - 0.12, 0, 0, 0, 0, -Math.PI * 0.5, g.coreR * 0.72, 0.44, g.coreR * 0.72),
        C_TITANIUM,
        S_TI,
        M.shafts
      );
      this.addPart(
        this.staticTrans,
        'cone',
        this.matTRS(intakeX + 0.16, 0, 0, 0, 0, Math.PI * 0.5, g.coreR * 0.94, 0.56, g.coreR * 0.94),
        C_NACELLE,
        S_SATIN,
        M.intake
      );
    }

    // Geared Turbofan (GTF) Planetary Reduction Gearbox Ring
    if (g.type === 'turbofan_geared' && !isRamjet && !isScramjet) {
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(intakeX + 0.28, 0, 0, 0, 0, Math.PI * 0.5, g.coreR * 0.72, 0.28, g.coreR * 0.72),
        C_BRASS,
        S_BRASS,
        M.shafts
      );
    }

    // Bypass Shroud, Core Splitter Nose & Fan Outlet Guide Vanes (OGVs) for Turbofan
    if (isTurbofanShroud && c.bpr > 0.2) {
      const bypassLen = g.type === 'turbofan_high' || g.type === 'turbofan_geared' ? 1.55 : 1.12;
      const bypassCx = -1.05;
      this.addPart(
        this.staticTrans,
        'cyl',
        this.matTRS(bypassCx, 0, 0, 0, 0, Math.PI * 0.5, g.fanR * 1.02, bypassLen, g.fanR * 1.02),
        C_NACELLE,
        S_SATIN,
        M.bypassDuct
      );
      // Rear bypass nozzle cowl collar
      this.addPart(
        this.staticOpaque,
        'torus',
        this.matTRS(bypassCx + bypassLen * 0.49, 0, 0, 0, Math.PI * 0.5, 0, g.fanR * 1.00, g.fanR * 1.00, 0.048),
        C_DARK_TI,
        S_TI,
        M.bypassDuct
      );
      // Core airflow splitter lip separating bypass stream from core compressor
      this.addPart(
        this.staticOpaque,
        'torus',
        this.matTRS(-1.32, 0, 0, 0, Math.PI * 0.5, 0, g.coreR * 1.03, g.coreR * 1.03, 0.045),
        C_STEEL,
        S_MIRROR,
        M.bypassDuct
      );
      // Radial Fan Outlet Guide Vanes (OGVs) bridging core casing to bypass nacelle
      const ogvCount = 12;
      const rIn = g.coreR * 1.02;
      const rOut = g.fanR * 0.99;
      const ogvLen = Math.max(0.06, rOut - rIn);
      const rMid = (rIn + rOut) * 0.5;
      for (let v = 0; v < ogvCount; v++) {
        const va = (v * Math.PI * 2) / ogvCount;
        this.addPart(
          this.staticOpaque,
          'box',
          this.matTRS(-1.26, Math.cos(va) * rMid, Math.sin(va) * rMid, va + 0.14, 0, 0, 0.11, ogvLen, 0.022),
          C_TITANIUM,
          S_TI,
          M.bypassDuct
        );
      }
    }

    // Turboramjet / Ramjet external bypass bleed tubes + collector rings
    if (isRamjet && !isScramjet) {
      const tubes = g.type === 'turboramjet' ? 6 : 3;
      const tr = g.coreR * 1.24;
      for (const rxRing of [-0.95, 1.32]) {
        this.addPart(
          this.staticOpaque,
          'torus',
          this.matTRS(rxRing, 0, 0, 0, Math.PI * 0.5, 0, tr, tr, 0.045),
          C_DARK_TI,
          S_TI,
          M.bypassDuct
        );
      }
      for (let t = 0; t < tubes; t++) {
        const ta = (t * Math.PI * 2) / tubes;
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(0.18, Math.cos(ta) * tr, Math.sin(ta) * tr, 0, 0, Math.PI * 0.5, 0.048, 2.35, 0.048),
          C_TITANIUM,
          S_TI,
          M.bypassDuct
        );
      }
    }

    // 3. Compressor / Ram Diffuser Casing + Inter-Stage Stator Vane Rings + Underbelly AGB/FADEC
    const compStartX = -1.15;
    const compLen = isCentrifugal ? 0.55 : 1.05;
    const compShellR = isCentrifugal ? g.coreR * 1.48 : g.coreR;
    this.addPart(
      this.staticTrans,
      'cyl',
      this.matTRS(compStartX + compLen * 0.5, 0, 0, 0, 0, Math.PI * 0.5, compShellR, compLen, compShellR),
      C_DARK_TI,
      S_TI,
      M.compCasing
    );
    // Bolted upper/lower casing split flanges
    for (const sgn of [-1, 1]) {
      this.addPart(
        this.staticOpaque,
        'box',
        this.matTRS(compStartX + compLen * 0.5, 0, sgn * compShellR * 1.02, 0, 0, 0, compLen * 0.94, 0.048, 0.045),
        C_STEEL,
        S_TI,
        M.compCasing
      );
    }
    const ribCnt = Math.min(6, Math.max(2, Math.round(Math.min(100, c.opr) / 8)));
    for (let r = 0; r < ribCnt; r++) {
      const rx = compStartX + (r / Math.max(1, ribCnt - 1)) * compLen * 0.85;
      this.addPart(
        this.staticOpaque,
        'torus',
        this.matTRS(rx, 0, 0, 0, Math.PI * 0.5, 0, compShellR * 1.03, compShellR * 1.03, 0.042),
        C_STEEL,
        S_TI,
        M.compCasing
      );
    }
    if (!isCentrifugal && g.compStages > 1) {
      for (let s = 0; s < g.compStages - 1; s++) {
        const sx = compStartX + ((s + 0.5) / Math.max(1, g.compStages - 1)) * compLen * 0.88;
        const sr = g.coreR * (0.94 - ((s + 0.5) / Math.max(1, g.compStages)) * 0.22);
        this.addPart(
          this.staticOpaque,
          'torus',
          this.matTRS(sx, 0, 0, 0, Math.PI * 0.5, 0, sr * 0.96, sr * 0.96, 0.032),
          C_NACELLE,
          S_TI,
          M.compCasing
        );
      }
    }

    // Underbelly Accessory Gearbox (AGB), FADEC & Oil Reservoir + Braided Fuel/Oil Piping
    if (!isRamjet && !isScramjet) {
      const agbY = -g.coreR - 0.16;
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(-0.56, agbY, 0, 0, 0, 0, 0.52, 0.16, 0.34),
        C_NACELLE,
        S_SATIN,
        M.fuelManifold
      );
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(-0.24, agbY + 0.02, 0.22, 0, 0, Math.PI * 0.5, 0.08, 0.30, 0.08),
        C_TITANIUM,
        S_TI,
        M.fuelManifold
      );
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(-0.84, agbY + 0.04, -0.20, 0, 0, 0, 0.28, 0.10, 0.16),
        C_DARK_TI,
        S_TI,
        M.fuelManifold
      );
      this.setInspectMeta(M.fuelManifold);
      this.addPipe(
        this.staticOpaque,
        [
          [-0.42, agbY + 0.05, 0.18],
          [-0.18, -g.coreR * 1.15, 0.26],
          [-0.05, 0, g.coreR * 1.18],
        ],
        0.022,
        C_BRASS,
        S_BRASS,
        [1]
      );
      this.addPipe(
        this.staticOpaque,
        [
          [-0.42, agbY + 0.05, -0.18],
          [-0.18, -g.coreR * 1.15, -0.26],
          [-0.05, 0, -g.coreR * 1.18],
        ],
        0.020,
        C_STEEL,
        S_TI,
        [1]
      );
      this.setInspectMeta(null);
    }

    // 4. Combustor Section (Canular cans vs Annular ring vs Can-Annular)
    const combX = 0.25;
    const combLen = 0.68;
    const flameIntensity = 0.6 + Math.min(0.6, (c.tit_c - 750) / 1400);
    const glowCol: Color4 = [
      Math.min(1, flameCol[0] * flameIntensity),
      Math.min(1, flameCol[1] * flameIntensity),
      Math.min(1, flameCol[2] * flameIntensity),
      1.0,
    ];

    this.addPart(
      this.staticTrans,
      'cyl',
      this.matTRS(combX, 0, 0, 0, 0, Math.PI * 0.5, g.coreR * 1.12, combLen, g.coreR * 1.12),
      C_INCONEL,
      S_TI,
      M.combustor
    );
    if (c.combustor_type === 'Canular' || c.combustor_type === 'Can-Anular') {
      const canCount = isCentrifugal ? 7 : 8;
      for (let k = 0; k < canCount; k++) {
        const ka = (k * Math.PI * 2) / canCount;
        const kr = g.coreR * 0.78;
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(combX, Math.cos(ka) * kr, Math.sin(ka) * kr, 0, 0, Math.PI * 0.5, 0.068, combLen * 0.82, 0.068),
          c.combustor_type === 'Canular' ? C_INCONEL : glowCol,
          c.combustor_type === 'Canular' ? S_TI : [0.0, -1],
          M.combustor
        );
      }
    } else {
      // Continuous glowing Annular chamber
      this.addPart(
        this.staticOpaque,
        'torus',
        this.matTRS(combX, 0, 0, 0, Math.PI * 0.5, 0, g.coreR * 0.72, g.coreR * 0.72, 0.16),
        glowCol,
        [0.0, -1],
        M.combustor
      );
    }

    // Fuel Manifold Ring & Injectors
    this.addPart(
      this.staticOpaque,
      'torus',
      this.matTRS(combX - 0.30, 0, 0, 0, Math.PI * 0.5, 0, g.coreR * 1.18, g.coreR * 1.18, 0.038),
      C_BRASS,
      S_BRASS,
      M.fuelManifold
    );

    // 5. Turbine Casing + Inter-stage Stator Rings + Rear Frame & Exhaust Tailcone Plug
    const turbX = 0.98;
    const turbLen = 0.68;
    this.addPart(
      this.staticTrans,
      'cyl',
      this.matTRS(turbX, 0, 0, 0, 0, Math.PI * 0.5, g.coreR * 1.06, turbLen, g.coreR * 1.06),
      C_INCONEL,
      S_TI,
      M.turbCasing
    );
    if (g.turbStages > 1) {
      for (let s = 0; s < g.turbStages - 1; s++) {
        const sx = turbX - turbLen * 0.38 + ((s + 0.5) / Math.max(1, g.turbStages - 1)) * turbLen * 0.76;
        const sr = g.coreR * (0.76 + ((s + 0.5) / Math.max(1, g.turbStages)) * 0.22);
        this.addPart(
          this.staticOpaque,
          'torus',
          this.matTRS(sx, 0, 0, 0, Math.PI * 0.5, 0, sr * 0.98, sr * 0.98, 0.032),
          C_INCONEL,
          S_TI,
          M.turbCasing
        );
      }
    }
    if (!isRamjet && !isScramjet) {
      // Aerodynamic exhaust centerbody tailcone & 6 rear frame radial struts
      const plugX = turbX + turbLen * 0.52;
      for (let st = 0; st < 6; st++) {
        const sa = (st * Math.PI * 2) / 6;
        const rMid = g.coreR * 0.70;
        this.addPart(
          this.staticOpaque,
          'box',
          this.matTRS(plugX - 0.04, Math.cos(sa) * rMid, Math.sin(sa) * rMid, sa, 0, 0, 0.09, g.coreR * 0.62, 0.024),
          C_INCONEL,
          S_TI,
          M.turbCasing
        );
      }
      this.addPart(
        this.staticOpaque,
        'cone',
        this.matTRS(plugX + 0.22, 0, 0, 0, 0, -Math.PI * 0.5, g.coreR * 0.44, 0.58, g.coreR * 0.44),
        C_INCONEL,
        S_TI,
        M.turbCasing
      );
    }

    // Turboprop / Propfan twin lateral exhaust stacks
    if (isAnyProp) {
      this.setInspectMeta(M.nozzle);
      for (const sgn of [-1, 1]) {
        this.addPipe(
          this.staticOpaque,
          [
            [turbX + turbLen * 0.35, 0, sgn * g.coreR * 0.85],
            [turbX + turbLen * 0.65, -0.08, sgn * (g.coreR * 1.32)],
            [turbX + turbLen * 0.95, -0.14, sgn * (g.coreR * 1.56)],
          ],
          0.068,
          C_INCONEL,
          S_TI,
          [1]
        );
      }
      this.setInspectMeta(null);
    }

    // 6. Afterburner Duct & Twin Flameholder Rings (only when engine/cycle supports AB or Ram/Scramjet)
    const abX = 1.72;
    const hasAbHardware = abSupported || isRamjet || isScramjet;
    const abLen = hasAbHardware && (c.afterburner !== 'Desligado' || isRamjet || isScramjet) ? 0.88 : 0.55;
    this.addPart(
      this.staticTrans,
      'cyl',
      this.matTRS(abX, 0, 0, 0, 0, Math.PI * 0.5, g.coreR * 1.02, abLen, g.coreR * 1.02),
      C_DARK_TI,
      S_TI,
      M.afterburner
    );
    if (hasAbHardware) {
      for (const rFrac of [0.46, 0.74]) {
        this.addPart(
          this.staticOpaque,
          'torus',
          this.matTRS(abX - 0.16, 0, 0, 0, Math.PI * 0.5, 0, g.coreR * rFrac, g.coreR * rFrac, 0.036),
          C_BRASS,
          S_BRASS,
          M.afterburner
        );
      }
      for (let sb = 0; sb < 6; sb++) {
        const sba = (sb * Math.PI * 2) / 6;
        const sbr = g.coreR * 0.62;
        this.addPart(
          this.staticOpaque,
          'box',
          this.matTRS(abX - 0.22, Math.cos(sba) * sbr, Math.sin(sba) * sbr, sba, 0, 0, 0.04, g.coreR * 0.62, 0.022),
          C_STEEL,
          S_TI,
          M.afterburner
        );
      }
    }

    // 7. Thrust Reverser Doors (clamshell / cascade blockers)
    const revX = abX + abLen * 0.25;
    const revOpen = c.reverser === 'deployed' && !isAnyProp;
    for (const sgn of [-1, 1]) {
      const ry = revOpen ? sgn * (g.coreR * 1.18) : sgn * (g.coreR * 0.95);
      const rzTilt = revOpen ? sgn * -0.45 : 0;
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(revX, ry, 0, 0, 0, rzTilt, 0.34, 0.075, g.coreR * 1.35),
        revOpen ? C_CYAN_ACCENT : C_NACELLE,
        S_TI,
        M.reverser
      );
    }

    // 8. Exhaust Nozzle (Fixed / C-D Variable Petals with Unison Ring / Acoustic Chevron)
    const nozX = abX + abLen * 0.5 + 0.16;
    this.nozExitX = nozX;
    const petalCount = c.nozzle_type === 'Chevron Silenciador' ? 10 : c.nozzle_type === 'Convergente Fixo' ? 1 : 12;

    if (petalCount === 1) {
      this.addPart(
        this.staticOpaque,
        'cone',
        this.matTRS(nozX, 0, 0, 0, 0, -Math.PI * 0.5, g.coreR * 0.96, 0.42, g.coreR * 0.96),
        C_DARK_TI,
        S_TI,
        M.nozzle
      );
    } else {
      const isCdNozzle = c.nozzle_type === 'Convergente-Divergente';
      const abOpen = abSupported && c.afterburner !== 'Desligado';
      if (isCdNozzle) {
        // Outer hydraulic unison ring & actuator cylinders
        this.addPart(
          this.staticOpaque,
          'torus',
          this.matTRS(nozX - 0.14, 0, 0, 0, Math.PI * 0.5, 0, g.coreR * 1.05, g.coreR * 1.05, 0.038),
          C_TITANIUM,
          S_TI,
          M.nozzle
        );
        for (let a = 0; a < 6; a++) {
          const aa = (a * Math.PI * 2) / 6;
          this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(nozX - 0.24, Math.cos(aa) * g.coreR * 1.06, Math.sin(aa) * g.coreR * 1.06, aa, 0, Math.PI * 0.5, 0.024, 0.24, 0.024),
            C_STEEL,
            S_MIRROR,
            M.nozzle
          );
        }
      }
      for (let p = 0; p < petalCount; p++) {
        const pa = (p * Math.PI * 2) / petalCount;
        const pr = g.coreR * (c.nozzle_type === 'Chevron Silenciador' ? 0.96 : abOpen ? 0.96 : 0.84);
        const py = Math.cos(pa) * pr;
        const pz = Math.sin(pa) * pr;
        const tilt = isCdNozzle ? (abOpen ? 0.10 : -0.22) : 0;
        this.addPart(
          this.staticOpaque,
          c.nozzle_type === 'Chevron Silenciador' ? 'cone' : 'bevelBox',
          this.matTRS(nozX, py, pz, pa, 0, tilt, 0.36, 0.05, 0.12),
          C_DARK_TI,
          S_TI,
          M.nozzle
        );
      }
    }

    if (this.envOpaque.length === 0) this.rebuildEnv();
    this._staticSorted = false;
    this._needsRender = true;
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
    if (studioOn) {
      gl.clearColor(0.012, 0.014, 0.02, 1.0);
    } else {
      gl.clearColor(0, 0, 0, 0);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const { eye, viewProj } = this.computeCameraFraming(w, h);
    this.syncRenderFrameHover(viewProj);
    const lowPerf = appState.isPerfEnabled() ? 1.0 : 0.0;
    this.meshes = lowPerf > 0.5 && this.loMeshes ? this.loMeshes : this.hiMeshes || this.meshes;
    gl.uniformMatrix4fv(this.loc.uViewProj, false, viewProj);
    gl.uniform1f(this.loc.uLowPerf, lowPerf);
    if (this.loc.uCinematic) gl.uniform1f(this.loc.uCinematic, 0.0);
    if (this.loc.uCadRealism) gl.uniform1f(this.loc.uCadRealism, cadRealism);
    gl.uniform3fv(this.loc.uCamPos, eye);
    this._boundMesh = null;

    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    if (!this._staticSorted && this.staticOpaque.length > 1) {
      this.staticOpaque.sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
      this._staticSorted = true;
    }
    this.drawPartListWithAssembly(this.staticOpaque);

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
    const g = this.getGeometryMetrics();
    const blade = this.getBladeAppearance();
    const n1Ang = this.crankAngle;
    const n2Ang = c.spools === '1 Eixo' ? n1Ang : n1Ang * 1.45;
    const n3Ang = c.spools === '3 Eixos' ? n1Ang * 1.85 : n2Ang;

    const isAnyProp = c.cycle_mode === 'Turboprop' || c.cycle_mode === 'Propfan';
    const isRamOrScram = c.cycle_mode === 'Ramjet' || c.cycle_mode === 'Scramjet';

    // 1. Concentric Spool Shafts (skipped if zero rotating stages in pure Ramjet/Scramjet)
    if (g.compStages > 0 || g.turbStages > 0) {
      const mainShaftM = this.matSpinX(-0.08, 0, 0, n1Ang, 0, 0, Math.PI * 0.5, 0.068, 3.05, 0.068);
      this.drawDynamicItem(this.meshes.cyl, 'cyl', mainShaftM, C_STEEL, S_MIRROR, M.shafts);
      if (c.spools !== '1 Eixo') {
        const hpShaftM = this.matSpinX(0.15, 0, 0, n2Ang, 0, 0, Math.PI * 0.5, 0.102, 1.85, 0.102);
        this.drawDynamicItem(this.meshes.cyl, 'cyl', hpShaftM, C_BRASS, S_BRASS, M.shafts);
      }
    }

    // 2. Front Intake Cone / Spinner + Fan / Turboprop / Contra-Rotating Propfan
    const fanX = -1.68;
    if (c.cycle_mode === 'Propfan') {
      const spinM = this.matSpinX(fanX - 0.18, 0, 0, n1Ang, 0, 0, Math.PI * 0.5, 0.18, 0.38, 0.18);
      this.drawDynamicItem(this.meshes.cone, 'cone', spinM, C_STEEL, S_MIRROR, M.cone);
      const bladeCount = 6;
      for (let b = 0; b < bladeCount; b++) {
        const ba = n1Ang + (b * Math.PI * 2) / bladeCount;
        const bM = this.matTRS(fanX - 0.10, Math.cos(ba) * g.fanR * 0.52, Math.sin(ba) * g.fanR * 0.52, ba, 0.34, 0.16, 0.036, g.fanR * 0.88, 0.13);
        this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', bM, blade.col, blade.spec, M.fan);
      }
      // Second contra-rotating open rotor row!
      for (let b = 0; b < bladeCount; b++) {
        const ba = -n1Ang * 1.12 + (b * Math.PI * 2) / bladeCount;
        const bM = this.matTRS(fanX + 0.16, Math.cos(ba) * g.fanR * 0.48, Math.sin(ba) * g.fanR * 0.48, ba, -0.34, -0.16, 0.036, g.fanR * 0.82, 0.13);
        this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', bM, C_TITANIUM, S_MIRROR, M.fan);
      }
    } else if (c.cycle_mode === 'Turboprop') {
      const spinM = this.matSpinX(fanX - 0.18, 0, 0, n1Ang, 0, 0, Math.PI * 0.5, 0.18, 0.36, 0.18);
      this.drawDynamicItem(this.meshes.cone, 'cone', spinM, C_STEEL, S_MIRROR, M.cone);
      const bladeCount = 5;
      for (let b = 0; b < bladeCount; b++) {
        const ba = n1Ang + (b * Math.PI * 2) / bladeCount;
        const bx = fanX - 0.08;
        const by = Math.cos(ba) * g.fanR * 0.52;
        const bz = Math.sin(ba) * g.fanR * 0.52;
        const bM = this.matTRS(bx, by, bz, ba, 0.28, 0, 0.04, g.fanR * 0.92, 0.14);
        this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', bM, blade.col, blade.spec, M.fan);
      }
    } else {
      const isSpike = c.intake_type === 'Supersonic Cone' || c.cycle_mode === 'Ramjet';
      const isWedge = c.intake_type === 'Scramjet Wedge' || c.cycle_mode === 'Scramjet';
      const coneLen = isSpike ? 0.82 : 0.34;
      const coneX = fanX - (isSpike ? 0.44 : 0.22);
      if (!isWedge) {
        const coneM = this.matSpinX(coneX, 0, 0, n1Ang, 0, 0, Math.PI * 0.5, isSpike ? 0.19 : 0.15, coneLen, isSpike ? 0.19 : 0.15);
        this.drawDynamicItem(this.meshes.cone, 'cone', coneM, isSpike ? C_TITANIUM : C_STEEL, S_MIRROR, M.cone);
      }
      if (!isRamOrScram && g.compStages > 0) {
        const fanM = this.matSpinX(fanX, 0, 0, n1Ang, 0, 0, Math.PI * 0.5, g.fanR * 0.90, 0.16, g.fanR * 0.90);
        this.drawDynamicItem(this.meshes.impeller, 'impeller', fanM, blade.col, blade.spec, M.fan);
      }
    }

    // 3. Multi-Stage Compressor Rotors (0..6 stages)
    const compStartX = -1.15;
    const compLen = g.type === 'turbojet_centrifugal' && c.cycle_mode === 'Turbojato' ? 0.55 : 1.05;
    if (g.compStages > 0) {
      if (g.type === 'turbojet_centrifugal' && c.cycle_mode === 'Turbojato') {
        const radM = this.matSpinX(compStartX + 0.26, 0, 0, n2Ang, 0, 0, Math.PI * 0.5, g.coreR * 1.38, 0.22, g.coreR * 1.38);
        this.drawDynamicItem(this.meshes.impeller, 'impeller', radM, blade.col, blade.spec, M.compRotors);
      } else {
        for (let s = 0; s < g.compStages; s++) {
          const sx = compStartX + (s / Math.max(1, g.compStages - 1)) * compLen * 0.88;
          const sr = g.coreR * (0.94 - (s / Math.max(1, g.compStages)) * 0.24);
          const rotAng = s < g.compStages * 0.4 ? n1Ang : n2Ang;
          const hubM = this.matSpinX(sx, 0, 0, rotAng + s * 0.35, 0, 0, Math.PI * 0.5, sr * 0.42, 0.075, sr * 0.42);
          this.drawDynamicItem(this.meshes.cyl, 'cyl', hubM, C_TITANIUM, S_TI, M.compRotors);
          const cM = this.matSpinX(sx, 0, 0, rotAng + s * 0.35, 0, 0, Math.PI * 0.5, sr, 0.062, sr);
          this.drawDynamicItem(this.meshes.impeller, 'impeller', cM, blade.col, blade.spec, M.compRotors);
        }
      }
    }

    // 4. Multi-Stage Turbine Rotors (0..6 stages)
    const turbX = 0.98;
    const turbLen = 0.68;
    if (g.turbStages > 0) {
      for (let s = 0; s < g.turbStages; s++) {
        const sx = turbX - turbLen * 0.38 + (s / Math.max(1, g.turbStages - 1)) * turbLen * 0.76;
        const sr = g.coreR * (0.76 + (s / Math.max(1, g.turbStages)) * 0.22);
        const rotAng = s === 0 ? n3Ang : n1Ang;
        const tHubM = this.matSpinX(sx, 0, 0, rotAng + s * 0.4, 0, 0, Math.PI * 0.5, sr * 0.46, 0.082, sr * 0.46);
        this.drawDynamicItem(this.meshes.cyl, 'cyl', tHubM, C_INCONEL, S_TI, M.turbRotors);
        const tM = this.matSpinX(sx, 0, 0, rotAng + s * 0.4, 0, 0, Math.PI * 0.5, sr, 0.072, sr);
        this.drawDynamicItem(this.meshes.impeller, 'impeller', tM, C_INCONEL, S_TI, M.turbRotors);
      }
    }

    // 5. Afterburner Flame & Mach Shock Diamonds!
    const isRunning = this.hooks.isOn() && this.hooks.getCurrentRpm() > 80;
    const abLit =
      isRunning &&
      canJetEngineUseAfterburner(c) &&
      this.hooks.isAfterburnerActive() &&
      !isAnyProp &&
      c.reverser !== 'deployed';
    if (isRunning && !isAnyProp) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);

      const nozX = this.nozExitX;
      const flameCol = this.getFlameColor();
      const thrNorm = Math.max(0.15, this.hooks.getThrottlePct() / 100);
      const plumeLen = (abLit ? 1.95 : 0.72) * (0.45 + 0.55 * thrNorm);

      // Core exhaust plume cone
      const plumeM = this.matTRS(
        nozX + plumeLen * 0.44,
        0,
        0,
        0,
        0,
        -Math.PI * 0.5,
        g.coreR * (abLit ? 0.82 : 0.52),
        plumeLen,
        g.coreR * (abLit ? 0.82 : 0.52)
      );
      this.drawItem(
        this.meshes.cone,
        plumeM,
        [flameCol[0], flameCol[1], flameCol[2], abLit ? 0.52 : 0.24],
        [0.0, -1],
        viewProj
      );

      // Bright inner core plume + Mach shock diamonds when afterburner is lit!
      if (abLit) {
        const innerPlumeM = this.matTRS(
          nozX + plumeLen * 0.34,
          0,
          0,
          0,
          0,
          -Math.PI * 0.5,
          g.coreR * 0.48,
          plumeLen * 0.72,
          g.coreR * 0.48
        );
        this.drawItem(this.meshes.cone, innerPlumeM, [0.92, 0.96, 1.0, 0.44], [0.0, -1], viewProj);
        const diamonds = lowPerf > 0.5 ? 2 : 4;
        for (let d = 0; d < diamonds; d++) {
          const offset = ((this.exhaustPhase * 0.9 + d * 0.25) % 1) * plumeLen;
          const dx = nozX + 0.12 + offset;
          const dr = g.coreR * 0.42 * (1 - offset / (plumeLen * 1.15));
          const dm = this.matTRS(dx, 0, 0, 0, 0, 0, dr * 1.55, dr, dr);
          this.drawItem(this.meshes.sphere, dm, [0.96, 0.94, 1.0, 0.80 * (1 - offset / plumeLen)], [0.0, -1], viewProj);
        }
      }

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // Cutaway outer shells
    if (this.isCutawayRender()) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      const cullFaces = lowPerf > 0.5 ? [gl.BACK] : [gl.FRONT, gl.BACK];
      for (const cullFace of cullFaces) {
        gl.cullFace(cullFace);
        this.drawPartListWithAssembly(this.staticTrans, 0.26);
      }
      gl.cullFace(gl.BACK);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    } else {
      this.drawPartListWithAssembly(this.staticTrans);
    }

    if (this.hiMeshes) this.meshes = this.hiMeshes;
  }

  public renderFallback2D(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
