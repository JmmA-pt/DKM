/* eslint-disable @typescript-eslint/no-explicit-any */
import { getDefaultSteamConfig } from '../physics/steamPhysics';
import { appState } from '../state/appState';
import type { SteamConfig, SteamEngineTypeId } from '../types/powertrain';
import { buildStudioEnvironment } from './studioEnvironment';
import { ExhaustParticleSystem } from './particleSystem';
import { BaseMotor3DViewer, type Color4, type PartInspectMeta, type Spec2, type Vec3 } from './webglCore';

export interface SteamViewerSimHooks {
  isActiveMode: () => boolean;
  isOn: () => boolean;
  getCurrentRpm: () => number;
  getMaxRpm: () => number;
  getThrottlePct: () => number;
  getSlowMo: () => number;
  onTick: (dt: number, now: number) => void;
  stageId?: string;
  dashboardMainId?: string;
}

const C_CAST_IRON: Color4 = [0.17, 0.19, 0.23, 1.0];
const C_DARK_IRON: Color4 = [0.10, 0.12, 0.15, 1.0];
const C_BRICK: Color4 = [0.42, 0.18, 0.14, 1.0];
const C_GREEN_PAINT: Color4 = [0.14, 0.32, 0.25, 1.0];
const C_CRIMSON_PAINT: Color4 = [0.48, 0.14, 0.14, 1.0];
const C_BRASS: Color4 = [0.85, 0.64, 0.24, 1.0];
const C_COPPER: Color4 = [0.87, 0.49, 0.21, 1.0];
const C_STEEL: Color4 = [0.78, 0.82, 0.88, 1.0];
const C_HOT_PIPE: Color4 = [0.92, 0.42, 0.20, 1.0];
const C_CYL_JACKET: Color4 = [0.24, 0.28, 0.34, 1.0];
const C_WHITE_DIAL: Color4 = [0.92, 0.91, 0.86, 1.0];

const S_CAST: Spec2 = [0.36, 26];
const S_MATTE: Spec2 = [0.22, 16];
const S_PAINT: Spec2 = [0.56, 44];
const S_BRASS: Spec2 = [0.86, 70];
const S_STEEL: Spec2 = [0.82, 66];

export class SteamMotor3DViewer extends BaseMotor3DViewer {
  public config: SteamConfig = getDefaultSteamConfig('locomotive');
  private readonly hooks: SteamViewerSimHooks;
  private steamFlowPhase = 0;
  private steamPaths: Array<{ pts: Vec3[]; r: number; phaseOff: number }> = [];
  private exhaustOrigin: Vec3 = [-1.4, 1.65, 0];
  private steamParticles = new ExhaustParticleSystem(220);

  constructor(canvas: HTMLCanvasElement, hooks: SteamViewerSimHooks) {
    super(
      canvas,
      hooks.stageId || 'steam-motor-bg-stage',
      hooks.dashboardMainId || 'steam-dashboard-main'
    );
    this.hooks = hooks;
    this.baseDist = 7.2;
    this.defaultCam.yaw = -0.58;
    this.defaultCam.pitch = 0.32;
    this.cam = { ...this.defaultCam };
    this.targetCam = { ...this.defaultCam };
    this.initBase();
  }

  public setConfig(cfg: Partial<SteamConfig>): void {
    this.config = { ...this.config, ...cfg };
    this.rebuildScene();
  }

  public rebuildEnv(): void {
    const accent: Color4 = [0.84, 0.62, 0.24, 1.0];
    this.setEnvParts(buildStudioEnvironment(this, { floorY: -1.52, accent }));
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

    const curRpm = this.hooks.getCurrentRpm();
    const slowDiv = Math.max(1, this.hooks.getSlowMo() || 1);
    const dir = this.config.reverser === 'reverse' ? -1 : 1;

    if (curRpm > 0.5) {
      const isTurbine = this.config.engine_type === 'turbine';
      const omega = isTurbine
        ? Math.min(48, 2.5 + Math.pow(curRpm / 80, 0.55) * 3.4)
        : Math.min(28, (curRpm * Math.PI) / 30);
      const step = Math.min(0.56, (dt * omega) / slowDiv) * dir;
      this.crankAngle = (this.crankAngle + step + Math.PI * 4) % (Math.PI * 2);
      const flowSpeed = 0.45 + Math.min(2.2, (curRpm / Math.max(20, this.hooks.getMaxRpm())) * 1.9);
      this.steamFlowPhase = (this.steamFlowPhase + (dt * flowSpeed) / slowDiv) % 1000;
    } else if (this.hooks.isOn()) {
      this.steamFlowPhase = (this.steamFlowPhase + dt * 0.35) % 1000;
    }

    const camMoving = this.stepCamera(dt);
    const exploding = this.stepExplode(dt);
    const cadParticlesOn = appState.isCadRealismEnabled() && !perfOn;
    if (cadParticlesOn) {
      const maxR = Math.max(20, this.hooks.getMaxRpm());
      this.steamParticles.updateSteam({
        dt: dt / slowDiv,
        isOn: this.hooks.isOn(),
        rpmRatio: Math.max(0, curRpm / maxR),
        throttle01: Math.max(0, Math.min(1, (this.hooks.getThrottlePct() || 0) / 100)),
        pressureBar: this.config.boiler_pressure_bar,
        condenserScale: this.config.condenser === 'Atmosférico' ? 1.0 : 0.45,
        origin: this.exhaustOrigin,
      });
    } else if (this.steamParticles.getActiveCount() > 0) {
      this.steamParticles.clear();
    }
    const shouldRender =
      this._needsRender ||
      camMoving ||
      exploding ||
      this.hooks.isOn() ||
      curRpm > 0.5 ||
      this.steamParticles.getActiveCount() > 0 ||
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
      baseplate: {
        id: 'steam-base',
        namePt: 'Bancada / Chassi de Ferro Fundido',
        nameEn: 'Cast-Iron Bedplate & Frame',
        sizePt: `${c.cylinders} cil. · Base estrutural`,
        sizeEn: `${c.cylinders} cyl. · Structural bed`,
        matPt: 'Ferro Fundido Cinzento',
        matEn: 'Grey Cast Iron',
        explode: [0, -1.25, 0],
      },
      boilerDrum: {
        id: 'steam-boiler',
        namePt: `Caldeira ${c.boiler_type}`,
        nameEn: `${c.boiler_type} Boiler Shell`,
        sizePt: `${c.boiler_pressure_bar.toFixed(1)} bar`,
        sizeEn: `${c.boiler_pressure_bar.toFixed(1)} bar`,
        matPt: 'Chapa de Aço Rebitada',
        matEn: 'Riveted Boiler Steel',
        explode: [-2.15, 0.15, 0],
      },
      firebox: {
        id: 'steam-firebox',
        namePt: `Fornalha & Combustível (${c.fuel_type})`,
        nameEn: `Firebox & Fuel (${c.fuel_type})`,
        sizePt: `Queima contínua`,
        sizeEn: `Continuous combustion`,
        matPt: 'Ferro Refratário & Grelha',
        matEn: 'Refractory Iron & Grate',
        explode: [-2.85, -0.65, 0.75],
      },
      tubes: {
        id: 'steam-tubes',
        namePt: `Feixe Tubular (${c.boiler_type})`,
        nameEn: `Tube Bundle (${c.boiler_type})`,
        sizePt: `Troca térmica interna`,
        sizeEn: `Internal heat exchange`,
        matPt: 'Cobre & Latão Sem Costura',
        matEn: 'Seamless Copper & Brass',
        explode: [-2.05, 1.05, -0.55],
      },
      bands: {
        id: 'steam-bands',
        namePt: `Cintas de Latão & Reforço`,
        nameEn: `Brass Bands & Stay Rings`,
        sizePt: `Classe ${c.boiler_pressure_bar.toFixed(0)} bar`,
        sizeEn: `${c.boiler_pressure_bar.toFixed(0)} bar rating`,
        matPt: 'Latão Polido / Aço',
        matEn: 'Polished Brass / Steel',
        explode: [-2.15, 0.15, -1.35],
      },
      dome: {
        id: 'steam-dome',
        namePt: `Domo de Vapor, Segurança & Manómetro`,
        nameEn: `Steam Dome, Safety Valve & Gauge`,
        sizePt: `${c.boiler_pressure_bar.toFixed(1)} bar`,
        sizeEn: `${c.boiler_pressure_bar.toFixed(1)} bar`,
        matPt: 'Latão Naval Polido',
        matEn: 'Polished Naval Brass',
        explode: [-1.65, 1.95, 0],
      },
      chimney: {
        id: 'steam-chimney',
        namePt: `Chaminé & Caixa de Fumo`,
        nameEn: `Smokestack & Smokebox`,
        sizePt: `Tiragem ${c.condenser === 'Atmosférico' ? 'Blastpipe' : 'Natural'}`,
        sizeEn: `${c.condenser === 'Atmosférico' ? 'Blastpipe' : 'Natural'} draft`,
        matPt: 'Aço Forjado & Aro Latão',
        matEn: 'Wrought Iron & Brass Cap',
        explode: [-2.65, 2.15, 0],
      },
      superheater: {
        id: 'steam-superheater',
        namePt: `Sobreaquecedor (${c.superheat})`,
        nameEn: `Superheater (${c.superheat})`,
        sizePt: `Serpentina de alta temp.`,
        sizeEn: `High-temp hairpin coils`,
        matPt: 'Aço Liga Cr-Mo & Cobre',
        matEn: 'Cr-Mo Alloy & Copper',
        explode: [-1.35, 1.45, 1.15],
      },
      steamPipe: {
        id: 'steam-pipe',
        namePt: 'Tubo Principal de Vapor',
        nameEn: 'Main Copper Steam Pipe',
        sizePt: `${c.superheat}`,
        sizeEn: `${c.superheat}`,
        matPt: 'Cobre Recozido',
        matEn: 'Annealed Copper',
        explode: [-0.65, 1.55, 0.95],
      },
      condenser: {
        id: 'steam-condenser',
        namePt: `Condensador (${c.condenser})`,
        nameEn: `Condenser (${c.condenser})`,
        sizePt: c.condenser === 'Atmosférico' ? 'Escape aberto' : 'Recuperação & Vácuo',
        sizeEn: c.condenser === 'Atmosférico' ? 'Open exhaust' : 'Vacuum recovery',
        matPt: 'Cobre & Ferro Fundido',
        matEn: 'Copper & Cast Iron',
        explode: [-0.25, -0.75, -2.05],
      },
      cylinder: {
        id: 'steam-cylinder',
        namePt: `Bloco de Cilindro(s) ×${c.cylinders}`,
        nameEn: `Cylinder Block ×${c.cylinders}`,
        sizePt: `Ø ${c.bore_mm} × ${c.stroke_mm} mm (${c.acting})`,
        sizeEn: `Ø ${c.bore_mm} × ${c.stroke_mm} mm (${c.acting})`,
        matPt: 'Ferro Fundido Encamisado',
        matEn: 'Lagged Cast Iron',
        explode: [0.0, 0.45, -1.05],
      },
      cylHead: {
        id: 'steam-cyl-heads',
        namePt: `Tampas & Bucins (${c.acting})`,
        nameEn: `Cylinder Covers & Glands (${c.acting})`,
        sizePt: `Ø ${c.bore_mm} mm`,
        sizeEn: `Ø ${c.bore_mm} mm`,
        matPt: 'Latão & Bronze Fosforoso',
        matEn: 'Brass & Phosphor Bronze',
        explode: [-0.85, 0.45, 0.85],
      },
      steamChest: {
        id: 'steam-chest',
        namePt: `Caixa de Vapor & Admissão`,
        nameEn: `Steam Chest & Admission Ports`,
        sizePt: `Cut-off ${c.cutoff_pct}%`,
        sizeEn: `Cut-off ${c.cutoff_pct}%`,
        matPt: 'Ferro Fundido & Bronze',
        matEn: 'Cast Iron & Bronze',
        explode: [0.05, 1.65, 0.35],
      },
      piston: {
        id: 'steam-piston',
        namePt: `Pistão(ões) & Hastes ×${c.cylinders}`,
        nameEn: `Piston(s) & Rods ×${c.cylinders}`,
        sizePt: `Ø ${c.bore_mm} mm`,
        sizeEn: `Ø ${c.bore_mm} mm`,
        matPt: 'Aço Forjado & Anéis Bronze',
        matEn: 'Forged Steel & Bronze Rings',
        explode: [0.25, 0.45, 1.45],
      },
      crosshead: {
        id: 'steam-crosshead',
        namePt: 'Cruzetas & Guias Deslizantes',
        nameEn: 'Crossheads & Slidebars',
        sizePt: `Curso ${c.stroke_mm} mm`,
        sizeEn: `Stroke ${c.stroke_mm} mm`,
        matPt: 'Aço Temperado & Bronze',
        matEn: 'Hardened Steel & Bronze',
        explode: [1.15, 0.20, 1.35],
      },
      conrod: {
        id: 'steam-conrod',
        namePt: 'Bielas & Manivelas',
        nameEn: 'Connecting Rods & Big Ends',
        sizePt: `×${c.cylinders} ligadas`,
        sizeEn: `×${c.cylinders} linked`,
        matPt: 'Aço Forjado Polido',
        matEn: 'Polished Forged Steel',
        explode: [1.65, 1.05, 1.05],
      },
      valveGear: {
        id: 'steam-valvegear',
        namePt: `Distribuição ${c.valve_gear}`,
        nameEn: `${c.valve_gear} Valve Gear`,
        sizePt: `Cut-off ${c.cutoff_pct}% · ${c.reverser === 'reverse' ? 'Retaguarda' : 'Avante'}`,
        sizeEn: `Cut-off ${c.cutoff_pct}% · ${c.reverser}`,
        matPt: 'Aço Forjado & Latão',
        matEn: 'Forged Steel & Brass',
        explode: [0.75, 1.35, 1.75],
      },
      crankshaft: {
        id: 'steam-crankshaft',
        namePt: 'Cambota & Mancais Principais',
        nameEn: 'Crankshaft & Main Bearings',
        sizePt: `Até ${c.max_rpm} RPM`,
        sizeEn: `Up to ${c.max_rpm} RPM`,
        matPt: 'Aço Cromo-Níquel',
        matEn: 'Cr-Ni Steel',
        explode: [2.25, -0.35, -0.45],
      },
      flywheel: {
        id: 'steam-flywheel',
        namePt: `Volante (${c.flywheel})`,
        nameEn: `Flywheel (${c.flywheel})`,
        sizePt: `Inércia ${c.flywheel}`,
        sizeEn: `${c.flywheel} inertia`,
        matPt: 'Ferro Fundido Torneado',
        matEn: 'Turned Cast Iron',
        explode: [2.95, 0.35, 1.15],
      },
      governor: {
        id: 'steam-governor',
        namePt: `Regulador (${c.governor})`,
        nameEn: `Governor (${c.governor})`,
        sizePt: `Controlo automático/manual`,
        sizeEn: `Speed regulation`,
        matPt: 'Latão Polido & Aço',
        matEn: 'Polished Brass & Steel',
        explode: [0.85, 2.35, -0.45],
      },
      auxTurbine: {
        id: 'steam-aux-turbine',
        namePt: 'Turbina de Vapor Auxiliar (Bocais)',
        nameEn: 'Exhaust Steam Turbine (Nozzles)',
        sizePt: `Rotor multi-pás · ${c.max_rpm} RPM`,
        sizeEn: `Multi-blade rotor · ${c.max_rpm} RPM`,
        matPt: 'Bronze & Aço Inox',
        matEn: 'Bronze & Stainless Steel',
        explode: [1.35, 1.95, -1.65],
      },
    };
  }

  private getGeometryMetrics() {
    const c = this.config;
    const type: SteamEngineTypeId = c.engine_type;
    const cylCount = Math.max(1, Math.min(6, Math.round(c.cylinders) || 1));

    // Scale cylinder diameter & stroke length visibly from bore_mm (60..1000) and stroke_mm (80..1000)
    const boreNorm = Math.max(0, Math.min(1, (c.bore_mm - 60) / 940));
    const strokeNorm = Math.max(0, Math.min(1, (c.stroke_mm - 80) / 920));
    const cylR = 0.14 + boreNorm * 0.22;
    const cylLen = 0.56 + strokeNorm * 0.68;
    const crankR = 0.15 + strokeNorm * 0.18;

    const spanZ = cylCount === 1 ? 0 : Math.min(1.68, 0.42 + (cylCount - 2) * 0.28);
    const zOffsets: number[] = [];
    if (cylCount === 1) {
      zOffsets.push(0);
    } else {
      for (let i = 0; i < cylCount; i++) {
        zOffsets.push(-spanZ * 0.5 + (spanZ * i) / (cylCount - 1));
      }
    }

    return { type, cylCount, cylR, cylLen, crankR, spanZ, zOffsets };
  }

  private getFuelColors(): { glow: Color4; body: Color4; style: 'coal' | 'wood' | 'oil' | 'coke' } {
    switch (this.config.fuel_type) {
      case 'Lenha / Biomassa':
        return { glow: [0.98, 0.62, 0.14, 1.0], body: [0.36, 0.22, 0.12, 1.0], style: 'wood' };
      case 'Fuelóleo Pesado':
        return { glow: [0.76, 0.90, 1.0, 1.0], body: [0.18, 0.22, 0.28, 1.0], style: 'oil' };
      case 'Coque / Turfa':
        return { glow: [0.88, 0.18, 0.12, 1.0], body: [0.18, 0.15, 0.16, 1.0], style: 'coke' };
      default:
        return { glow: [0.98, 0.42, 0.12, 1.0], body: [0.12, 0.13, 0.16, 1.0], style: 'coal' };
    }
  }

  public rebuildScene(): void {
    this.staticOpaque = [];
    this.staticTrans = [];
    this.steamPaths = [];
    this.sceneCenterX = 0;

    const c = this.config;
    const M = this.getMetaMap();
    const g = this.getGeometryMetrics();
    const isLoco = g.type === 'locomotive';
    const fuelStyle = this.getFuelColors();

    // Widened bedplate when many cylinders are selected
    const bedDepth = Math.max(2.05, g.spanZ + 1.15);
    this.addPart(
      this.staticOpaque,
      'bevelBox',
      this.matTRS(0.15, -1.26, 0, 0, 0, 0, 5.4, 0.24, bedDepth),
      C_DARK_IRON,
      S_CAST,
      M.baseplate
    );

    // ================= 1. BOILER ASSEMBLY (depends on boiler_type, fuel_type, pressure, superheat) =================
    const boilerX = isLoco ? -1.15 : -1.78;
    const isFlash = c.boiler_type === 'Flash Steam';
    const isWaterTube = c.boiler_type === 'Water-Tube';
    const isCornish = c.boiler_type === 'Cornish';
    const boilerR = isCornish ? 0.62 : isFlash ? 0.44 : isWaterTube ? 0.34 : 0.54;
    const boilerLen = isCornish ? 1.95 : isLoco ? 2.10 : isFlash ? 1.05 : 1.55;
    const boilerY = isFlash ? 0.05 : isLoco ? 0.28 : -0.08;

    // Cradle supports / Brick setting
    const cradleCol = isCornish || isWaterTube ? C_BRICK : C_CAST_IRON;
    for (const sx of [boilerX - boilerLen * 0.33, boilerX + boilerLen * 0.33]) {
      this.addPart(
        this.staticOpaque,
        'box',
        this.matTRS(sx, -0.78, 0, 0, 0, 0, 0.18, 0.72, boilerR * 1.45),
        cradleCol,
        S_CAST,
        M.boilerDrum
      );
    }

    if (isFlash) {
      // Flash Steam: Vertical cylindrical drum with glowing helical copper monotube coil inside
      this.addPart(
        this.staticTrans,
        'cyl',
        this.matTRS(boilerX, boilerY, 0, 0, 0, 0, boilerR, boilerLen * 1.05, boilerR),
        C_CAST_IRON,
        S_PAINT,
        M.boilerDrum
      );
      this.addPart(
        this.staticOpaque,
        'spring',
        this.matTRS(boilerX, boilerY + 0.05, 0, 0, 0, 0, boilerR * 0.72, boilerLen * 0.85, boilerR * 0.72),
        C_COPPER,
        S_BRASS,
        M.tubes
      );
      // Burner ring underneath
      this.addPart(
        this.staticOpaque,
        'torus',
        this.matTRS(boilerX, boilerY - boilerLen * 0.48, 0, Math.PI * 0.5, 0, 0, boilerR * 0.68, boilerR * 0.68, 0.09),
        fuelStyle.glow,
        [0.0, -1],
        M.firebox
      );
    } else if (isWaterTube) {
      // Water-Tube: Twin upper steam drums + angled water-tube bank + lower mud drum
      for (const dz of [-0.28, 0.28]) {
        this.addPart(
          this.staticTrans,
          'cyl',
          this.matTRS(boilerX, boilerY + 0.44, dz, 0, 0, Math.PI * 0.5, 0.22, boilerLen, 0.22),
          C_CAST_IRON,
          S_PAINT,
          M.boilerDrum
        );
      }
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(boilerX + boilerLen * 0.22, boilerY - 0.36, 0, 0, 0, Math.PI * 0.5, 0.20, boilerLen * 0.65, 0.20),
        C_DARK_IRON,
        S_CAST,
        M.boilerDrum
      );
      // Side casing walls (cutaway)
      this.addPart(
        this.staticTrans,
        'bevelBox',
        this.matTRS(boilerX, boilerY - 0.05, 0, 0, 0, 0, boilerLen * 0.92, 0.85, 0.92),
        C_BRICK,
        S_MATTE,
        M.boilerDrum
      );
      // Steep inclined water tubes
      for (let row = -1; row <= 1; row++) {
        for (let col = -1; col <= 1; col++) {
          this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(boilerX + col * 0.14, boilerY + 0.04, row * 0.22, 0, 0, 1.12, 0.032, boilerLen * 0.86, 0.032),
            C_COPPER,
            S_BRASS,
            M.tubes
          );
        }
      }
    } else {
      // Fire-Tube or Cornish: Horizontal riveted barrel
      const drumCol = isLoco ? C_GREEN_PAINT : C_CAST_IRON;
      this.addPart(
        this.staticTrans,
        'cyl',
        this.matTRS(boilerX, boilerY, 0, 0, 0, Math.PI * 0.5, boilerR, boilerLen, boilerR),
        drumCol,
        S_PAINT,
        M.boilerDrum
      );
      if (isCornish) {
        // Twin large corrugated internal Cornish/Lancashire flues
        for (const fz of [-0.22, 0.22]) {
          this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(boilerX, boilerY - 0.08, fz, 0, 0, Math.PI * 0.5, 0.15, boilerLen * 0.94, 0.15),
            C_COPPER,
            S_BRASS,
            M.tubes
          );
        }
      } else {
        // Fire-Tube dense horizontal copper tube bundle
        for (let t = -2; t <= 2; t++) {
          for (let r = -1; r <= 1; r++) {
            this.addPart(
              this.staticOpaque,
              'cyl',
              this.matTRS(boilerX + boilerLen * 0.08, boilerY + r * 0.13, t * 0.10, 0, 0, Math.PI * 0.5, 0.025, boilerLen * 0.78, 0.025),
              C_COPPER,
              S_BRASS,
              M.tubes
            );
          }
        }
        // Front Smokebox Door with hinged brass wheel latch
        const sbX = boilerX + boilerLen * 0.52;
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(sbX, boilerY, 0, 0, 0, Math.PI * 0.5, boilerR * 0.96, 0.08, boilerR * 0.96),
          C_DARK_IRON,
          S_CAST,
          M.chimney
        );
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(sbX + 0.06, boilerY, 0, 0, 0, Math.PI * 0.5, 0.10, 0.05, 0.10),
          C_BRASS,
          S_BRASS,
          M.chimney
        );
      }
    }

    // Firebox & Fuel-Specific Visual Equipment
    const fbX = boilerX - boilerLen * 0.32;
    this.addPart(
      this.staticOpaque,
      'box',
      this.matTRS(fbX, boilerY - boilerR * 0.35, 0, 0, 0, 0, 0.42, 0.34, boilerR * 0.85),
      fuelStyle.glow,
      [0.0, -1],
      M.firebox
    );
    if (fuelStyle.style === 'oil') {
      // Heavy Fuel Oil cylindrical brass supply tank + twin burner injector lines
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(boilerX - boilerLen * 0.62, -0.78, 0.48, 0, 0, 0, 0.20, 0.52, 0.20),
        C_BRASS,
        S_BRASS,
        M.firebox
      );
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(fbX - 0.22, -0.68, 0.26, 0.2, 0, 0.8, 0.025, 0.45, 0.025),
        C_COPPER,
        S_BRASS,
        M.firebox
      );
    } else if (fuelStyle.style === 'wood') {
      // Stacked timber logs in cradle rack
      for (let l = 0; l < 3; l++) {
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(boilerX - boilerLen * 0.60, -0.96 + l * 0.10, 0.46, Math.PI * 0.5, 0, 0, 0.05, 0.42, 0.05),
          fuelStyle.body,
          S_MATTE,
          M.firebox
        );
      }
    } else {
      // Coal / Coke hopper chute
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(boilerX - boilerLen * 0.58, -0.82, 0.44, 0, 0, -0.22, 0.34, 0.40, 0.38),
        fuelStyle.body,
        S_MATTE,
        M.firebox
      );
    }

    // Pressure-driven Boiler Reinforcement Rings & Brass Bands
    const bandCount = c.boiler_pressure_bar > 32 ? 7 : c.boiler_pressure_bar > 16 ? 5 : 3;
    const bandThick = 0.028 + Math.min(0.032, (c.boiler_pressure_bar / 60) * 0.032);
    for (let b = 0; b < bandCount; b++) {
      const frac = (b / (bandCount - 1) - 0.5) * 0.84;
      if (isFlash) {
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(boilerX, boilerY + frac * boilerLen, 0, 0, 0, 0, boilerR * 1.04, bandThick, boilerR * 1.04),
          c.boiler_pressure_bar > 28 ? C_STEEL : C_BRASS,
          S_BRASS,
          M.bands
        );
      } else {
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(boilerX + frac * boilerLen, boilerY + (isWaterTube ? 0.44 : 0), isWaterTube ? -0.28 : 0, 0, 0, Math.PI * 0.5, (isWaterTube ? 0.23 : boilerR) * 1.03, bandThick, (isWaterTube ? 0.23 : boilerR) * 1.03),
          c.boiler_pressure_bar > 28 ? C_STEEL : C_BRASS,
          S_BRASS,
          M.bands
        );
      }
    }

    // Brass Steam Dome + Safety Valve + Live Pressure Gauge Dial
    const domeX = boilerX + (isFlash ? 0 : boilerLen * 0.14);
    const domeBaseY = isFlash ? boilerY + boilerLen * 0.52 : isWaterTube ? boilerY + 0.66 : boilerY + boilerR;
    this.addPart(
      this.staticOpaque,
      'cyl',
      this.matTRS(domeX, domeBaseY + 0.14, 0, 0, 0, 0, 0.20, 0.30, 0.20),
      C_BRASS,
      S_BRASS,
      M.dome
    );
    this.addPart(
      this.staticOpaque,
      'sphere',
      this.matTRS(domeX, domeBaseY + 0.29, 0, 0, 0, 0, 0.20, 0.15, 0.20),
      C_BRASS,
      S_BRASS,
      M.dome
    );
    // Safety valve spring tower (scales with boiler_pressure_bar)
    const svH = 0.18 + (c.boiler_pressure_bar / 60) * 0.18;
    this.addPart(
      this.staticOpaque,
      'spring',
      this.matTRS(domeX - 0.24, domeBaseY + svH * 0.5, 0.10, 0, 0, 0, 0.045, svH, 0.045),
      C_BRASS,
      S_BRASS,
      M.dome
    );
    // Pressure gauge housing + white dial + rotating needle
    const gaugeZ = 0.23;
    const gaugeY = domeBaseY + 0.22;
    this.addPart(
      this.staticOpaque,
      'cyl',
      this.matTRS(domeX + 0.16, gaugeY, gaugeZ, Math.PI * 0.5, 0, 0, 0.11, 0.05, 0.11),
      C_BRASS,
      S_BRASS,
      M.dome
    );
    this.addPart(
      this.staticOpaque,
      'cyl',
      this.matTRS(domeX + 0.16, gaugeY, gaugeZ + 0.025, Math.PI * 0.5, 0, 0, 0.088, 0.02, 0.088),
      C_WHITE_DIAL,
      S_MATTE,
      M.dome
    );
    const gaugeAng = 2.1 - (c.boiler_pressure_bar / 60) * 4.2;
    this.addPart(
      this.staticOpaque,
      'box',
      this.matTRS(domeX + 0.16 + Math.cos(gaugeAng) * 0.03, gaugeY + Math.sin(gaugeAng) * 0.03, gaugeZ + 0.04, 0, 0, gaugeAng, 0.065, 0.012, 0.01),
      C_CRIMSON_PAINT,
      S_MATTE,
      M.dome
    );

    // Smokestack / Chimney
    const stackX = isFlash ? boilerX - 0.18 : isLoco ? boilerX + boilerLen * 0.42 : boilerX - boilerLen * 0.36;
    const stackY = domeBaseY + 0.38;
    this.addPart(
      this.staticOpaque,
      'cyl',
      this.matTRS(stackX, stackY, 0, 0, 0, 0, 0.14, 0.85, 0.14),
      C_DARK_IRON,
      S_CAST,
      M.chimney
    );
    this.addPart(
      this.staticOpaque,
      'torus',
      this.matTRS(stackX, stackY + 0.42, 0, Math.PI * 0.5, 0, 0, 0.18, 0.18, 0.18),
      C_BRASS,
      S_BRASS,
      M.chimney
    );
    this.exhaustOrigin = [stackX, stackY + 0.56, 0];

    // ================= 2. SUPERHEATER COILS & MAIN STEAM PIPE =================
    const steamDest: Vec3 =
      g.type === 'watt_beam'
        ? [0.15, 0.25, 0]
        : g.type === 'compound_marine'
          ? [0.55, 0.52, 0]
          : g.type === 'turbine'
            ? [0.52, 0.15, 0]
            : [0.30, -0.35 + g.cylR, 0];

    if (c.superheat !== 'Saturado') {
      const loops = c.superheat === 'Alto (+150°C)' ? 4 : 2;
      const shCol = c.superheat === 'Alto (+150°C)' ? C_HOT_PIPE : C_COPPER;
      for (let i = 0; i < loops; i++) {
        this.addPart(
          this.staticOpaque,
          'torus',
          this.matTRS(domeX + 0.38 + i * 0.09, domeBaseY + 0.16, 0.24, 0, 0, 0, 0.13, 0.13, 0.06),
          shCol,
          S_BRASS,
          M.superheater
        );
      }
    }

    const pipePts: Vec3[] = [
      [domeX, domeBaseY + 0.24, 0],
      [domeX + 0.50, domeBaseY + 0.24, 0.30],
      [steamDest[0] - 0.18, steamDest[1] + 0.32, 0.28],
      steamDest,
    ];
    this.currentInspectMeta = M.steamPipe;
    this.addPipe(
      this.staticOpaque,
      pipePts,
      c.superheat === 'Alto (+150°C)' ? 0.056 : 0.044,
      c.superheat === 'Alto (+150°C)' ? C_HOT_PIPE : C_COPPER,
      S_BRASS,
      [],
      true
    );
    this.currentInspectMeta = null;
    this.steamPaths.push({ pts: pipePts, r: 0.068, phaseOff: 0 });

    // ================= 3. CONDENSER ASSEMBLY (all engine types!) =================
    if (c.condenser === 'Jato de Água') {
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(-0.15, -0.58, -0.92, 0, 0, 0, 0.22, 0.96, 0.22),
        C_CYL_JACKET,
        S_CAST,
        M.condenser
      );
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(-0.15, -0.10, -0.92, 0, 0, 0, 0.25, 0.08, 0.25),
        C_BRASS,
        S_BRASS,
        M.condenser
      );
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(-0.42, -0.40, -0.92, 0, 0, Math.PI * 0.5, 0.038, 0.42, 0.038),
        C_COPPER,
        S_BRASS,
        M.condenser
      );
    } else if (c.condenser === 'Superfície (Vácuo)') {
      this.addPart(
        this.staticTrans,
        'cyl',
        this.matTRS(0.45, -0.78, -0.96, 0, 0, Math.PI * 0.5, 0.25, 1.32, 0.25),
        C_CYL_JACKET,
        S_CAST,
        M.condenser
      );
      // Internal brass cooling tube bundle visible inside surface condenser!
      for (let t = -1; t <= 1; t++) {
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(0.45, -0.78 + t * 0.08, -0.96, 0, 0, Math.PI * 0.5, 0.035, 1.24, 0.035),
          C_BRASS,
          S_BRASS,
          M.condenser
        );
      }
      for (const endS of [-1, 1]) {
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(0.45 + endS * 0.68, -0.78, -0.96, 0, 0, Math.PI * 0.5, 0.27, 0.07, 0.27),
          C_BRASS,
          S_BRASS,
          M.condenser
        );
      }
      // Vacuum air pump cylinder
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(1.26, -0.68, -0.96, 0, 0, 0, 0.11, 0.52, 0.11),
        C_COPPER,
        S_BRASS,
        M.condenser
      );
    }

    // ================= 4. ENGINE CYLINDERS & CASING PER TYPE =================
    const isDoubleActing = c.acting === 'Duplo Efeito';
    if (g.type === 'watt_beam') {
      const beamCyls = Math.min(3, g.cylCount);
      for (let i = 0; i < beamCyls; i++) {
        const cz = beamCyls === 1 ? 0 : (i - (beamCyls - 1) * 0.5) * (g.cylR * 2.2);
        this.addPart(
          this.staticTrans,
          'cyl',
          this.matTRS(0.15, -0.22, cz, 0, 0, 0, g.cylR, g.cylLen * 1.15, g.cylR),
          C_CYL_JACKET,
          S_CAST,
          M.cylinder
        );
        // Bottom head + top head (only if double acting)
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(0.15, -0.22 - g.cylLen * 0.58, cz, 0, 0, 0, g.cylR * 1.09, 0.08, g.cylR * 1.09),
          C_BRASS,
          S_BRASS,
          M.cylHead
        );
        if (isDoubleActing) {
          this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(0.15, -0.22 + g.cylLen * 0.58, cz, 0, 0, 0, g.cylR * 1.09, 0.08, g.cylR * 1.09),
            C_BRASS,
            S_BRASS,
            M.cylHead
          );
        }
      }
      // A-frame beam support column
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(1.02, 0.12, 0, 0, 0, 0, 0.26, 2.38, 0.48),
        C_GREEN_PAINT,
        S_PAINT,
        M.baseplate
      );
    } else if (g.type === 'compound_marine') {
      for (let i = 0; i < g.cylCount; i++) {
        const cx = 0.12 + i * (2.15 / Math.max(1, g.cylCount));
        const rScale = g.cylR * (0.72 + (i / Math.max(1, g.cylCount - 1)) * 0.56);
        this.addPart(
          this.staticTrans,
          'cyl',
          this.matTRS(cx, 0.34, 0, 0, 0, 0, rScale, g.cylLen * 0.85, rScale),
          C_CYL_JACKET,
          S_CAST,
          M.cylinder
        );
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(cx, 0.34 + g.cylLen * 0.44, 0, 0, 0, 0, rScale * 1.08, 0.075, rScale * 1.08),
          C_BRASS,
          S_BRASS,
          M.cylHead
        );
        if (isDoubleActing) {
          this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(cx, 0.34 - g.cylLen * 0.44, 0, 0, 0, 0, rScale * 1.08, 0.075, rScale * 1.08),
            C_BRASS,
            S_BRASS,
            M.cylHead
          );
        }
        // A-frame columns
        for (const zSgn of [-1, 1]) {
          this.addPart(
            this.staticOpaque,
            'box',
            this.matTRS(cx, -0.45, zSgn * 0.28, zSgn * -0.18, 0, 0, 0.095, 1.15, 0.11),
            C_GREEN_PAINT,
            S_PAINT,
            M.baseplate
          );
        }
      }
    } else if (g.type === 'turbine') {
      const stages = Math.max(2, g.cylCount + 1);
      const stageLen = 1.65 / stages;
      for (let s = 0; s < stages; s++) {
        const sx = 0.38 + s * stageLen;
        const sr = g.cylR * (0.9 + s * 0.22);
        this.addPart(
          this.staticTrans,
          'cyl',
          this.matTRS(sx, -0.18, 0, 0, 0, Math.PI * 0.5, sr, stageLen * 0.94, sr),
          C_CYL_JACKET,
          S_CAST,
          M.cylinder
        );
      }
      // Nozzle admission ring
      for (let n = 0; n < 4; n++) {
        const na = (n * Math.PI) / 2;
        this.addPart(
          this.staticOpaque,
          'cone',
          this.matTRS(0.24, -0.18 + Math.cos(na) * g.cylR * 0.8, Math.sin(na) * g.cylR * 0.8, 0, 0, -Math.PI * 0.5, 0.07, 0.18, 0.07),
          C_BRASS,
          S_BRASS,
          M.valveGear
        );
      }
      for (const px of [0.16, 0.42 + stages * stageLen]) {
        this.addPart(
          this.staticOpaque,
          'bevelBox',
          this.matTRS(px, -0.66, 0, 0, 0, 0, 0.22, 0.85, 0.44),
          C_CAST_IRON,
          S_CAST,
          M.crankshaft
        );
      }
    } else {
      // Horizontal Reciprocating (Locomotive, Corliss, Uniflow) — ALL cylinder counts (1, 2, 3, 4, 6)!
      const cylCol = g.type === 'locomotive' ? C_CRIMSON_PAINT : C_GREEN_PAINT;
      const cylCenterX = 0.28;
      const cylY = -0.45;

      for (const cz of g.zOffsets) {
        this.addPart(
          this.staticTrans,
          'cyl',
          this.matTRS(cylCenterX, cylY, cz, 0, 0, Math.PI * 0.5, g.cylR, g.cylLen, g.cylR),
          cylCol,
          S_PAINT,
          M.cylinder
        );
        // Rear cylinder cover (always present)
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(cylCenterX - g.cylLen * 0.51, cylY, cz, 0, 0, Math.PI * 0.5, g.cylR * 1.08, 0.055, g.cylR * 1.08),
          C_BRASS,
          S_BRASS,
          M.cylHead
        );
        // Front cylinder cover & stuffing box ONLY for Double-Acting!
        if (isDoubleActing) {
          this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(cylCenterX + g.cylLen * 0.51, cylY, cz, 0, 0, Math.PI * 0.5, g.cylR * 1.08, 0.055, g.cylR * 1.08),
            C_BRASS,
            S_BRASS,
            M.cylHead
          );
          this.addPart(
            this.staticOpaque,
            'hex',
            this.matTRS(cylCenterX + g.cylLen * 0.57, cylY, cz, 0, 0, Math.PI * 0.5, 0.07, 0.08, 0.07),
            C_BRASS,
            S_BRASS,
            M.cylHead
          );
        }

        // Steam Chest on top + Admission port pipes (1 for single-acting, 2 for double-acting)
        this.addPart(
          this.staticOpaque,
          'bevelBox',
          this.matTRS(cylCenterX, cylY + g.cylR + 0.08, cz, 0, 0, 0, g.cylLen * 0.62, 0.14, g.cylR * 0.95),
          C_CAST_IRON,
          S_CAST,
          M.steamChest
        );
        this.addPart(
          this.staticOpaque,
          'cyl',
          this.matTRS(cylCenterX - g.cylLen * 0.25, cylY + g.cylR + 0.02, cz, 0, 0, 0, 0.04, 0.14, 0.04),
          C_COPPER,
          S_BRASS,
          M.steamChest
        );
        if (isDoubleActing) {
          this.addPart(
            this.staticOpaque,
            'cyl',
            this.matTRS(cylCenterX + g.cylLen * 0.25, cylY + g.cylR + 0.02, cz, 0, 0, 0, 0.04, 0.14, 0.04),
            C_COPPER,
            S_BRASS,
            M.steamChest
          );
        }

        // Valve-gear static hardware per valve_gear selection!
        if (c.valve_gear === 'Corliss Rotativa') {
          for (const endX of [-0.30, 0.30]) {
            for (const endY of [-0.14, 0.14]) {
              this.addPart(
                this.staticOpaque,
                'cyl',
                this.matTRS(cylCenterX + endX * g.cylLen, cylY + endY * g.cylR * 3.0, cz + g.cylR * 0.95, Math.PI * 0.5, 0, 0, 0.055, 0.12, 0.055),
                C_BRASS,
                S_BRASS,
                M.valveGear
              );
            }
          }
        } else if (c.valve_gear === 'Poppet Uniflow' || g.type === 'uniflow') {
          // Central exhaust belt torus + twin spring-loaded poppet valve domes
          this.addPart(
            this.staticOpaque,
            'torus',
            this.matTRS(cylCenterX, cylY, cz, 0, Math.PI * 0.5, 0, g.cylR * 1.12, g.cylR * 1.12, 0.08),
            C_BRASS,
            S_BRASS,
            M.cylinder
          );
          for (const endX of [-0.28, 0.28]) {
            this.addPart(
              this.staticOpaque,
              'spring',
              this.matTRS(cylCenterX + endX * g.cylLen, cylY + g.cylR + 0.24, cz, 0, 0, 0, 0.042, 0.18, 0.042),
              C_STEEL,
              S_STEEL,
              M.valveGear
            );
          }
        } else if (c.valve_gear === 'Bocal Fixo') {
          for (let n = -1; n <= 1; n++) {
            this.addPart(
              this.staticOpaque,
              'cone',
              this.matTRS(cylCenterX - 0.12, cylY + g.cylR + 0.16, cz + n * 0.07, 0, 0, 0.3, 0.036, 0.12, 0.036),
              C_BRASS,
              S_BRASS,
              M.valveGear
            );
          }
        }

        // Crosshead Slidebars
        for (const barY of [cylY + 0.10, cylY - 0.10]) {
          this.addPart(
            this.staticOpaque,
            'box',
            this.matTRS(1.12, barY, cz, 0, 0, 0, 0.65, 0.030, 0.042),
            C_STEEL,
            S_STEEL,
            M.crosshead
          );
        }
      }

      // Main crank bearing pedestal
      this.addPart(
        this.staticOpaque,
        'bevelBox',
        this.matTRS(2.02, -0.82, 0, 0, 0, 0, 0.34, 0.66, Math.max(1.15, g.spanZ + 0.45)),
        C_CAST_IRON,
        S_CAST,
        M.crankshaft
      );
    }

    // Auxiliary / Exhaust Steam Turbine mounted when 'Bocal Fixo' (Bocais Convergentes / Turbina) is chosen on reciprocating engines
    if (g.type !== 'turbine' && c.valve_gear === 'Bocal Fixo') {
      const tx = 1.08;
      const ty = 0.24;
      const tz = -0.68;
      // Cutaway turbine casing + brass inlet ring + pedestal
      for (let st = 0; st < 2; st++) {
        const sx = tx + st * 0.28;
        const sr = 0.26 + st * 0.08;
        this.addPart(
          this.staticTrans,
          'cyl',
          this.matTRS(sx, ty, tz, 0, 0, Math.PI * 0.5, sr, 0.27, sr),
          C_CYL_JACKET,
          S_CAST,
          M.auxTurbine
        );
      }
      this.addPart(
        this.staticOpaque,
        'cyl',
        this.matTRS(tx - 0.15, ty, tz, 0, 0, Math.PI * 0.5, 0.27, 0.06, 0.27),
        C_BRASS,
        S_BRASS,
        M.auxTurbine
      );
      this.addPart(
        this.staticOpaque,
        'box',
        this.matTRS(tx + 0.14, -0.45, tz, 0, 0, 0, 0.38, 1.15, 0.24),
        C_CAST_IRON,
        S_CAST,
        M.auxTurbine
      );
      // Copper feed pipe from cylinders/steam chest to auxiliary turbine
      this.currentInspectMeta = M.auxTurbine;
      this.addPipe(
        this.staticOpaque,
        [
          [0.35, -0.15, 0],
          [0.62, 0.24, tz * 0.55],
          [tx - 0.18, ty, tz],
        ],
        0.04,
        C_COPPER,
        S_BRASS,
        [],
        true
      );
      this.currentInspectMeta = null;
    }

    if (!this.hasEnv()) this.rebuildEnv();
    this._staticSorted = false;
    this._needsRender = true;
  }

  private drawSpokedWheel(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    thickness: number,
    spokes: number,
    angle: number,
    col: Color4,
    meta: PartInspectMeta,
    withGearTeeth = false
  ): void {
    const rimM = this.matTRS(cx, cy, cz, 0, 0, angle, radius, radius, thickness);
    this.drawDynamicItem(this.meshes.torus, 'torus', rimM, col, S_CAST, meta);
    if (withGearTeeth) {
      const teethM = this.matTRS(cx, cy, cz, Math.PI * 0.5, 0, angle, radius * 1.05, thickness * 0.72, radius * 1.05);
      this.drawDynamicItem(this.meshes.gear, 'gear', teethM, C_DARK_IRON, S_CAST, meta);
    }
    const hubM = this.matTRS(cx, cy, cz, Math.PI * 0.5, 0, angle, radius * 0.22, thickness * 1.45, radius * 0.22);
    this.drawDynamicItem(this.meshes.cyl, 'cyl', hubM, C_BRASS, S_BRASS, meta);

    if (spokes <= 0) {
      // Solid webbed flywheel disc ('Leve')
      const webM = this.matTRS(cx, cy, cz, Math.PI * 0.5, 0, angle, radius * 0.90, thickness * 0.42, radius * 0.90);
      this.drawDynamicItem(this.meshes.cyl, 'cyl', webM, col, S_CAST, meta);
    } else {
      for (let i = 0; i < spokes; i++) {
        const a = angle + (i * Math.PI * 2) / spokes;
        const sx = cx + Math.cos(a) * radius * 0.48;
        const sy = cy + Math.sin(a) * radius * 0.48;
        const spokeM = this.matTRS(sx, sy, cz, 0, 0, a, radius * 0.88, thickness * 0.34, thickness * 0.42);
        this.drawDynamicItem(this.meshes.box, 'box', spokeM, col, S_CAST, meta);
      }
    }
  }

  private drawRodBetween(
    p1: Vec3,
    p2: Vec3,
    thickness: number,
    col: Color4,
    spec: Spec2,
    meta: PartInspectMeta
  ): void {
    const dx = p2[0] - p1[0];
    const dy = p2[1] - p1[1];
    const dz = p2[2] - p1[2];
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
    const mx = (p1[0] + p2[0]) * 0.5;
    const my = (p1[1] + p2[1]) * 0.5;
    const mz = (p1[2] + p2[2]) * 0.5;
    const rz = Math.atan2(dy, dx);
    const m = this.matTRS(mx, my, mz, 0, 0, rz, len, thickness, thickness);
    this.drawDynamicItem(this.meshes.box, 'box', m, col, spec, meta);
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
    if (this.loc.uExposure) gl.uniform1f(this.loc.uExposure, appState.getGarageExposureGain());
    gl.uniform3fv(this.loc.uCamPos, eye);
    this.resetUniformCache();

    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    if (!this._staticSorted && this.staticOpaque.length > 1) {
      this.staticOpaque.sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
      this._staticSorted = true;
    }
    this.drawPartListWithAssembly(this.staticOpaque);

    this.drawEnv(eye, viewProj);

    const c = this.config;
    const M = this.getMetaMap();
    const g = this.getGeometryMetrics();
    const ang = this.crankAngle;

    const fwRadius =
      c.flywheel === 'Colossal Beam'
        ? 1.18
        : c.flywheel === 'Volante Industrial'
          ? 0.98
          : c.flywheel === 'Padrão'
            ? 0.78
            : 0.56;
    const fwSpokes =
      c.flywheel === 'Colossal Beam'
        ? 10
        : c.flywheel === 'Volante Industrial'
          ? 8
          : c.flywheel === 'Padrão'
            ? 6
            : 0;

    if (g.type === 'watt_beam') {
      const crankX = 1.88;
      const crankY = -0.35;
      const pinX = crankX + Math.cos(ang) * g.crankR;
      const pinY = crankY + Math.sin(ang) * g.crankR;

      const beamTilt = Math.sin(ang) * (0.16 + (g.crankR - 0.15) * 0.48);
      const beamM = this.matTRS(1.02, 1.34, 0, 0, 0, beamTilt, 1.95, 0.16, 0.22);
      this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', beamM, C_GREEN_PAINT, S_PAINT, M.valveGear);

      const leftTipX = 1.02 - Math.cos(beamTilt) * 0.87;
      const leftTipY = 1.34 - Math.sin(beamTilt) * 0.87;
      const pistonY = leftTipY - 1.38;
      const beamCyls = Math.min(3, g.cylCount);
      for (let i = 0; i < beamCyls; i++) {
        const cz = beamCyls === 1 ? 0 : (i - (beamCyls - 1) * 0.5) * (g.cylR * 2.2);
        const pisM = this.matTRS(0.15, pistonY, cz, 0, 0, 0, g.cylR * 0.84, 0.14, g.cylR * 0.84);
        this.drawDynamicItem(this.meshes.cyl, 'cyl', pisM, C_STEEL, S_STEEL, M.piston);
        this.drawRodBetween([0.15, pistonY, cz], [leftTipX, leftTipY, cz], 0.042, C_STEEL, S_STEEL, M.piston);
      }

      const rightTipX = 1.02 + Math.cos(beamTilt) * 0.88;
      const rightTipY = 1.34 + Math.sin(beamTilt) * 0.88;
      this.drawRodBetween([rightTipX, rightTipY, 0], [pinX, pinY, 0], 0.055, C_BRASS, S_BRASS, M.conrod);

      const shaftM = this.matTRS(crankX, crankY, 0, Math.PI * 0.5, 0, ang, 0.075, 0.55, 0.075);
      this.drawDynamicItem(this.meshes.cyl, 'cyl', shaftM, C_STEEL, S_STEEL, M.crankshaft);
      this.drawSpokedWheel(crankX, crankY, -0.22, fwRadius, 0.14, fwSpokes, ang, C_CAST_IRON, M.flywheel, c.flywheel === 'Volante Industrial');
    } else if (g.type === 'compound_marine') {
      for (let i = 0; i < g.cylCount; i++) {
        const cx = 0.12 + i * (2.15 / Math.max(1, g.cylCount));
        const phase = ang + (i * Math.PI * 2) / g.cylCount;
        const rScale = g.cylR * (0.64 + (i / Math.max(1, g.cylCount - 1)) * 0.48);
        const pinY = -0.82 + Math.sin(phase) * g.crankR;
        const pinZ = Math.cos(phase) * g.crankR;
        const pistonY = 0.34 + Math.sin(phase) * g.crankR;

        const pisM = this.matTRS(cx, pistonY, 0, 0, 0, 0, rScale, 0.13, rScale);
        this.drawDynamicItem(this.meshes.cyl, 'cyl', pisM, C_STEEL, S_STEEL, M.piston);
        this.drawRodBetween([cx, pistonY, 0], [cx, pinY, pinZ], 0.04, C_STEEL, S_STEEL, M.conrod);
        const webM = this.matTRS(cx, -0.82, 0, phase, 0, 0, 0.08, g.crankR * 1.6, 0.12);
        this.drawDynamicItem(this.meshes.crankWeb, 'crankWeb', webM, C_DARK_IRON, S_CAST, M.crankshaft);
      }
      const shaftM = this.matSpinX(1.15, -0.82, 0, ang, 0, 0, Math.PI * 0.5, 0.075, 2.5, 0.075);
      this.drawDynamicItem(this.meshes.cyl, 'cyl', shaftM, C_STEEL, S_STEEL, M.crankshaft);
      this.drawSpokedWheel(2.38, -0.82, 0, fwRadius * 0.85, 0.14, fwSpokes, ang, C_CAST_IRON, M.flywheel, c.flywheel === 'Volante Industrial');
    } else if (g.type === 'turbine') {
      const stages = Math.max(2, g.cylCount + 1);
      const stageLen = 1.65 / stages;
      const shaftLen = stages * stageLen + 0.72;
      const shaftM = this.matSpinX(0.24 + shaftLen * 0.5, -0.18, 0, ang, 0, 0, Math.PI * 0.5, 0.08, shaftLen, 0.08);
      this.drawDynamicItem(this.meshes.cyl, 'cyl', shaftM, C_STEEL, S_STEEL, M.crankshaft);
      for (let s = 0; s < stages; s++) {
        const sx = 0.38 + s * stageLen;
        const sr = g.cylR * (0.86 + s * 0.20);
        const rotorM = this.matSpinX(sx, -0.18, 0, ang + s * 0.35, 0, 0, Math.PI * 0.5, sr, stageLen * 0.56, sr);
        this.drawDynamicItem(this.meshes.impeller, 'impeller', rotorM, C_BRASS, S_BRASS, M.piston);
        const hubM = this.matSpinX(sx, -0.18, 0, ang + s * 0.35, 0, 0, Math.PI * 0.5, sr * 0.35, stageLen * 0.66, sr * 0.35);
        this.drawDynamicItem(this.meshes.cyl, 'cyl', hubM, C_COPPER, S_BRASS, M.piston);
      }
      this.drawSpokedWheel(0.32 + shaftLen, -0.18, 0, fwRadius * 0.65, 0.10, fwSpokes, ang, C_BRASS, M.flywheel);
    } else {
      // Horizontal Reciprocating (Locomotive, Corliss, Uniflow) with full 1..6 cylinders & valve gears!
      const crankX = 2.02;
      const crankY = -0.45;
      const revSign = c.reverser === 'reverse' ? -1 : 1;
      const cutoffRatio = (c.cutoff_pct - 12) / 73; // 0..1
      const linkAngle = revSign * (0.14 + cutoffRatio * 0.32);

      g.zOffsets.forEach((cz, idx) => {
        const phase = ang + (idx * Math.PI * 2) / Math.max(2, g.cylCount);
        const pinX = crankX + Math.cos(phase) * g.crankR;
        const pinY = crankY + Math.sin(phase) * g.crankR;
        const pistonX = 0.28 + Math.cos(phase) * g.crankR * 0.85;

        // Piston
        const pisM = this.matTRS(pistonX, crankY, cz, 0, 0, Math.PI * 0.5, g.cylR * 0.84, 0.15, g.cylR * 0.84);
        this.drawDynamicItem(this.meshes.cyl, 'cyl', pisM, C_STEEL, S_STEEL, M.piston);
        const crossheadX = pistonX + g.cylLen * 0.58 + 0.36;
        this.drawRodBetween([pistonX, crankY, cz], [crossheadX, crankY, cz], 0.04, C_STEEL, S_STEEL, M.piston);

        // Crosshead block
        const chM = this.matTRS(crossheadX, crankY, cz, 0, 0, 0, 0.15, 0.13, 0.11);
        this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', chM, C_BRASS, S_BRASS, M.crosshead);

        // Connecting rod
        this.drawRodBetween([crossheadX, crankY, cz], [pinX, pinY, cz], 0.048, C_STEEL, S_STEEL, M.conrod);

        // Valve gear moving linkage (visibly unique per valve_gear!)
        const valveTravel = (0.06 + cutoffRatio * 0.08) * Math.sin(phase);
        const chestY = crankY + g.cylR + 0.08;
        if (c.valve_gear === 'Walschaerts') {
          const linkX = 1.15;
          const linkY = crankY + 0.24;
          // Oscillating expansion link
          const expM = this.matTRS(linkX, linkY, cz + 0.12, 0, 0, linkAngle + Math.sin(phase) * 0.18, 0.04, 0.34, 0.04);
          this.drawDynamicItem(this.meshes.box, 'box', expM, C_BRASS, S_BRASS, M.valveGear);
          // Eccentric rod + radius rod + combination lever
          this.drawRodBetween([linkX, linkY - 0.14, cz + 0.12], [pinX - 0.08, pinY - 0.06, cz + 0.12], 0.024, C_STEEL, S_STEEL, M.valveGear);
          this.drawRodBetween([0.34 + valveTravel, chestY, cz], [linkX, linkY + revSign * 0.09, cz + 0.12], 0.024, C_BRASS, S_BRASS, M.valveGear);
          this.drawRodBetween([0.34 + valveTravel, chestY, cz], [crossheadX, crankY, cz], 0.02, C_STEEL, S_STEEL, M.valveGear);
        } else if (c.valve_gear === 'Stephenson') {
          const linkX = 1.18;
          const linkY = chestY - 0.08;
          const quadM = this.matTRS(linkX, linkY + revSign * 0.06, cz + 0.10, 0, 0, linkAngle, 0.05, 0.30, 0.05);
          this.drawDynamicItem(this.meshes.bevelBox, 'bevelBox', quadM, C_BRASS, S_BRASS, M.valveGear);
          this.drawRodBetween([linkX, linkY + 0.10, cz + 0.10], [pinX, pinY + 0.06, cz + 0.10], 0.022, C_STEEL, S_STEEL, M.valveGear);
          this.drawRodBetween([linkX, linkY - 0.10, cz + 0.10], [pinX, pinY - 0.06, cz + 0.10], 0.022, C_STEEL, S_STEEL, M.valveGear);
          this.drawRodBetween([0.28 + valveTravel, chestY, cz], [linkX, linkY, cz + 0.10], 0.026, C_BRASS, S_BRASS, M.valveGear);
        } else if (c.valve_gear === 'Corliss Rotativa') {
          const wpX = 0.28;
          const wpY = crankY;
          const wpZ = cz + g.cylR * 0.98;
          const wristM = this.matTRS(wpX, wpY, wpZ, Math.PI * 0.5, 0, Math.sin(phase) * 0.45, 0.14, 0.04, 0.14);
          this.drawDynamicItem(this.meshes.gear, 'gear', wristM, C_BRASS, S_BRASS, M.valveGear);
          for (const ex of [-0.28, 0.28]) {
            for (const ey of [-0.14, 0.14]) {
              this.drawRodBetween(
                [wpX + Math.sin(phase) * 0.06, wpY + ey * 0.3, wpZ],
                [wpX + ex * g.cylLen, crankY + ey * g.cylR * 3.0, wpZ],
                0.018,
                C_STEEL,
                S_STEEL,
                M.valveGear
              );
            }
          }
        } else {
          this.drawRodBetween([0.28 + valveTravel, chestY, cz], [pinX - 0.12, crankY + 0.12, cz], 0.026, C_BRASS, S_BRASS, M.valveGear);
        }
      });

      const shaftLen = Math.max(1.35, g.spanZ + 0.65);
      const shaftM = this.matTRS(crankX, crankY, 0, Math.PI * 0.5, 0, ang, 0.08, shaftLen, 0.08);
      this.drawDynamicItem(this.meshes.cyl, 'cyl', shaftM, C_STEEL, S_STEEL, M.crankshaft);
      this.drawSpokedWheel(
        crankX,
        crankY,
        0,
        fwRadius,
        0.13,
        g.type === 'locomotive' ? Math.max(8, fwSpokes) : fwSpokes,
        ang,
        g.type === 'locomotive' ? C_CRIMSON_PAINT : C_CAST_IRON,
        M.flywheel,
        c.flywheel === 'Volante Industrial'
      );
    }

    // Auxiliary / Exhaust Steam Turbine spinning rotors when 'Bocal Fixo' is selected on reciprocating engines
    if (g.type !== 'turbine' && c.valve_gear === 'Bocal Fixo') {
      const tx = 1.08;
      const ty = 0.24;
      const tz = -0.68;
      const turbAng = ang * 3.2;
      const tShaftM = this.matSpinX(tx + 0.14, ty, tz, turbAng, 0, 0, Math.PI * 0.5, 0.045, 0.68, 0.045);
      this.drawDynamicItem(this.meshes.cyl, 'cyl', tShaftM, C_STEEL, S_STEEL, M.auxTurbine);
      for (let st = 0; st < 2; st++) {
        const sx = tx + st * 0.28;
        const sr = 0.22 + st * 0.07;
        const rM = this.matSpinX(sx, ty, tz, turbAng + st * 0.4, 0, 0, Math.PI * 0.5, sr, 0.14, sr);
        this.drawDynamicItem(this.meshes.impeller, 'impeller', rM, C_BRASS, S_BRASS, M.auxTurbine);
      }
    }

    // ================= 5. GOVERNOR / MANUAL REGULATOR HANDWHEEL =================
    const gx = 0.72;
    const gy = 0.24;
    if (c.governor === 'Manual') {
      // Brass manual regulator handwheel & quadrant lever
      const whAngle = (this.hooks.getThrottlePct() / 100) * Math.PI * 1.8;
      this.drawSpokedWheel(gx, gy + 0.14, 0.32, 0.22, 0.04, 5, whAngle, C_BRASS, M.governor);
      const postM = this.matTRS(gx, gy - 0.06, 0.32, 0, 0, 0, 0.032, 0.40, 0.032);
      this.drawDynamicItem(this.meshes.cyl, 'cyl', postM, C_DARK_IRON, S_CAST, M.governor);
    } else {
      const govSpin = ang * 2.4;
      const rpmNorm = Math.min(1, this.hooks.getCurrentRpm() / Math.max(20, this.hooks.getMaxRpm()));
      const spread = 0.13 + rpmNorm * 0.24;
      const liftY = gy + 0.18 + rpmNorm * 0.18;

      const spindleM = this.matTRS(gx, gy + 0.14, 0.36, 0, govSpin, 0, 0.025, 0.68, 0.025);
      this.drawDynamicItem(this.meshes.cyl, 'cyl', spindleM, C_BRASS, S_BRASS, M.governor);

      if (c.governor === 'Porter Alta Vel.') {
        // Heavy central sliding brass deadweight
        const wM = this.matTRS(gx, liftY - 0.06, 0.36, 0, govSpin, 0, 0.095, 0.18, 0.095);
        this.drawDynamicItem(this.meshes.cyl, 'cyl', wM, C_BRASS, S_BRASS, M.governor);
      } else if (c.governor === 'Hartnell Mola') {
        // Exposed helical compression spring around spindle
        const spM = this.matTRS(gx, liftY + 0.04, 0.36, 0, govSpin, 0, 0.075, 0.24 - rpmNorm * 0.06, 0.075);
        this.drawDynamicItem(this.meshes.spring, 'spring', spM, C_STEEL, S_STEEL, M.governor);
      }

      for (const sgn of [-1, 1]) {
        const bx = gx + Math.cos(govSpin) * spread * sgn;
        const bz = 0.36 + Math.sin(govSpin) * spread * sgn;
        this.drawRodBetween([gx, gy + 0.45, 0.36], [bx, liftY, bz], 0.018, C_STEEL, S_STEEL, M.governor);
        const ballM = this.matTRS(bx, liftY, bz, 0, 0, 0, 0.078, 0.078, 0.078);
        this.drawDynamicItem(this.meshes.sphere, 'sphere', ballM, C_BRASS, S_BRASS, M.governor);
      }
    }

    // ================= 6. LIVE STEAM FLOW & EXHAUST PUFFS =================
    const activeSteam = this.hooks.isOn() && (this.hooks.getCurrentRpm() > 1 || this.hooks.getThrottlePct() > 0);
    if (activeSteam || this.hooks.isOn()) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);

      for (const sp of this.steamPaths) {
        for (let k = 0; k < 2; k++) {
          const s = (this.steamFlowPhase * 0.75 + k * 0.5) % 1;
          const sample = this.samplePolyline(sp.pts, s);
          if (!sample) continue;
          const pt = sample.pos;
          const pm = this.matTRS(pt[0], pt[1], pt[2], 0, 0, 0, sp.r, sp.r, sp.r);
          this.drawItem(this.meshes.sphere, pm, [0.94, 0.97, 1.0, 0.78], [0.0, -1], viewProj);
        }
      }

      if (!(cadRealism > 0.5 && lowPerf < 0.5)) {
        const condMult = c.condenser === 'Atmosférico' ? 1.0 : 0.42;
        const puffCount = lowPerf > 0.5 ? 2 : 4;
        for (let i = 0; i < puffCount; i++) {
          const t = (this.steamFlowPhase * (0.45 + (c.boiler_pressure_bar / 60) * 0.45) + i / puffCount) % 1;
          const py = this.exhaustOrigin[1] + t * 1.48;
          const px = this.exhaustOrigin[0] - t * 0.35;
          const pr = (0.11 + t * 0.28) * condMult;
          const alpha = (1 - t) * (activeSteam ? 0.50 : 0.22) * condMult;
          const puffM = this.matTRS(px, py, this.exhaustOrigin[2], 0, 0, 0, pr, pr * 0.82, pr);
          this.drawItem(this.meshes.sphere, puffM, [0.88, 0.91, 0.96, alpha], [0.0, -1], viewProj);
        }
      }

      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    if (cadRealism > 0.5 && lowPerf < 0.5 && this.steamParticles.getActiveCount() > 0) {
      this.drawParticles(this.steamParticles, viewProj);
    }

    // Cutaway outer shells
    if (this.isCutawayRender()) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      const cullFaces = lowPerf > 0.5 ? [gl.BACK] : [gl.FRONT, gl.BACK];
      for (const cullFace of cullFaces) {
        gl.cullFace(cullFace);
        this.drawPartListWithAssembly(this.staticTrans, 0.28);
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
