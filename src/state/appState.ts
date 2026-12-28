import { START_CHASSIS_CONFIG, sanitizeChassisConfig } from '../physics/chassisPhysics';
import type { AppLang, ChassisConfig, EnginePhysicsMode, PowertrainMode, SimPhysicsMode, TachometerMode } from '../types/powertrain';

type BoolListener = (enabled: boolean) => void;

const PERF_STORAGE_KEY = 'dkm_perf_mode';
const STUDIO_STORAGE_KEY = 'dkm_studio_bg';
const FINE_TUNER_STORAGE_KEY = 'dkm_fine_tuner_mode';
const CAD_REALISM_STORAGE_KEY = 'dkm_cad_realism';
const GARAGE_RGB_STORAGE_KEY = 'dkm_garage_rgb';
const GARAGE_EXPOSURE_STORAGE_KEY = 'dkm_garage_exposure';
const FPS_CAP_STORAGE_KEY = 'dkm_fps_cap';
const TACH_MODE_STORAGE_KEY = 'dkm_tachometer_mode';
const SIM_PHYSICS_MODE_STORAGE_KEY = 'dkm_sim_physics_mode';
const ENGINE_PHYSICS_MODE_STORAGE_KEY = 'dkm_engine_physics_mode';
export const DEFAULT_GARAGE_RGB = '#73777d';
export const DEFAULT_GARAGE_EXPOSURE = 25;
export type FpsCap = 30 | 60 | 120;
export const DEFAULT_FPS_CAP: FpsCap = 60;

/**
 * Converts the 0..100 Garage Exposure slider to a shader lighting gain:
 * 0 = Dark (0.48), 25 = Moody (1.00), 58 = Balanced (1.55), 100 = Light (2.35).
 */
export function exposureSliderToGain(slider: number): number {
  const v = Math.max(0, Math.min(100, Number.isFinite(slider) ? slider : DEFAULT_GARAGE_EXPOSURE));
  if (v <= 25) return 0.48 + (v / 25) * (1.0 - 0.48);
  if (v <= 58) return 1.0 + ((v - 25) / 33) * (1.55 - 1.0);
  return 1.55 + ((v - 58) / 42) * (2.35 - 1.55);
}

/** Label key for the current exposure slider position. */
export function exposureSliderPreset(slider: number): 'dark' | 'moody' | 'balanced' | 'light' {
  const v = Math.max(0, Math.min(100, slider));
  if (v < 14) return 'dark';
  if (v < 42) return 'moody';
  if (v < 78) return 'balanced';
  return 'light';
}

export interface GaragePalette {
  tileA: [number, number, number, number];
  tileB: [number, number, number, number];
  tileC: [number, number, number, number];
  floor: [number, number, number, number];
  floorSeam: [number, number, number, number];
  grout: [number, number, number, number];
  ceil: [number, number, number, number];
  wallStrip: [number, number, number, number];
  accent: [number, number, number, number];
}

export function hexToRgbVec3(hex: string): [number, number, number] | null {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function computeGaragePalette(
  customRgb: [number, number, number] | null,
  fallbackAccent: [number, number, number, number] = [0.95, 0.42, 0.16, 1.0]
): GaragePalette {
  if (!customRgb) {
    return {
      tileA: [0.184, 0.189, 0.197, 1.0],
      tileB: [0.224, 0.23, 0.24, 1.0],
      tileC: [0.204, 0.21, 0.219, 1.0],
      floor: [0.036, 0.038, 0.042, 1.0],
      floorSeam: [0.018, 0.019, 0.022, 1.0],
      grout: [0.056, 0.059, 0.065, 1.0],
      ceil: [0.038, 0.04, 0.045, 1.0],
      wallStrip: [0.88, 0.9, 0.94, 1.0],
      accent: [fallbackAccent[0], fallbackAccent[1], fallbackAccent[2], 1.0],
    };
  }
  const [r, g, b] = customRgb;
  const tintTile = (gain: number): [number, number, number, number] => [
    0.03 + r * gain,
    0.031 + g * gain,
    0.033 + b * gain,
    1.0,
  ];
  return {
    tileA: tintTile(0.34),
    tileB: tintTile(0.43),
    tileC: tintTile(0.38),
    floor: [0.022 + r * 0.055, 0.023 + g * 0.055, 0.025 + b * 0.055, 1.0],
    floorSeam: [0.014 + r * 0.018, 0.015 + g * 0.018, 0.017 + b * 0.018, 1.0],
    grout: [0.026 + r * 0.065, 0.028 + g * 0.065, 0.031 + b * 0.065, 1.0],
    ceil: [0.02 + r * 0.042, 0.021 + g * 0.042, 0.024 + b * 0.042, 1.0],
    wallStrip: [0.28 + r * 0.72, 0.28 + g * 0.72, 0.28 + b * 0.72, 1.0],
    accent: [r, g, b, 1.0],
  };
}

class AppStateStore {
  public activePowertrainMode: PowertrainMode = 'launcher';
  public lastEngineOriginMode: 'ice' | 'hybrid' | 'electric' | 'track' = 'ice';
  public appLang: AppLang = 'pt';
  private perfEnabled = false;
  private studioEnabled = false;
  private fineTunerEnabled = false;
  private cadRealismEnabled = false;
  private garageRgb = '';
  private garageExposure = DEFAULT_GARAGE_EXPOSURE;
  private fpsCap: FpsCap = DEFAULT_FPS_CAP;
  private tachMode: TachometerMode = 'digital';
  private simPhysicsMode: SimPhysicsMode = 'realistic';
  private enginePhysicsMode: EnginePhysicsMode = 'free_dyno';
  private chassisConfig: ChassisConfig = { ...START_CHASSIS_CONFIG };
  private perfListeners = new Set<BoolListener>();
  private studioListeners = new Set<BoolListener>();
  private fineTunerListeners = new Set<BoolListener>();
  private cadRealismListeners = new Set<BoolListener>();
  private garageRgbListeners = new Set<() => void>();
  private garageExposureListeners = new Set<(val: number) => void>();
  private fpsCapListeners = new Set<(cap: FpsCap) => void>();
  private tachListeners = new Set<(mode: TachometerMode) => void>();
  private simPhysicsListeners = new Set<(mode: SimPhysicsMode) => void>();
  private chassisListeners = new Set<(cfg: ChassisConfig) => void>();

  constructor() {
    try {
      this.perfEnabled = localStorage.getItem(PERF_STORAGE_KEY) === '1';
      this.studioEnabled = localStorage.getItem(STUDIO_STORAGE_KEY) === '1';
      this.fineTunerEnabled = localStorage.getItem(FINE_TUNER_STORAGE_KEY) === '1';
      this.cadRealismEnabled = localStorage.getItem(CAD_REALISM_STORAGE_KEY) === '1' && !this.perfEnabled;
      const savedRgb = localStorage.getItem(GARAGE_RGB_STORAGE_KEY) || '';
      this.garageRgb = /^#[0-9a-fA-F]{6}$/.test(savedRgb) ? savedRgb : '';
      const rawExp = localStorage.getItem(GARAGE_EXPOSURE_STORAGE_KEY);
      if (rawExp !== null && rawExp !== '') {
        const parsedExp = Number(rawExp);
        if (Number.isFinite(parsedExp)) {
          this.garageExposure = Math.max(0, Math.min(100, Math.round(parsedExp)));
        }
      }
      const rawFps = Number(localStorage.getItem(FPS_CAP_STORAGE_KEY));
      this.fpsCap = rawFps === 30 || rawFps === 60 || rawFps === 120 ? rawFps : DEFAULT_FPS_CAP;
      const savedTach = localStorage.getItem(TACH_MODE_STORAGE_KEY);
      this.tachMode =
        savedTach === 'analog' || savedTach === 'mix' || savedTach === 'digital'
          ? savedTach
          : 'digital';
      const savedSimPhysics = localStorage.getItem(SIM_PHYSICS_MODE_STORAGE_KEY);
      this.simPhysicsMode =
        savedSimPhysics === 'realistic' ||
        savedSimPhysics === 'free_dyno' ||
        savedSimPhysics === 'vacuum'
          ? savedSimPhysics
          : 'realistic';
      this.enginePhysicsMode =
        localStorage.getItem(ENGINE_PHYSICS_MODE_STORAGE_KEY) === 'vacuum' ? 'vacuum' : 'free_dyno';
    } catch {
      this.perfEnabled = false;
      this.studioEnabled = false;
      this.fineTunerEnabled = false;
      this.cadRealismEnabled = false;
      this.garageRgb = '';
      this.garageExposure = DEFAULT_GARAGE_EXPOSURE;
      this.fpsCap = DEFAULT_FPS_CAP;
      this.tachMode = 'digital';
      this.simPhysicsMode = 'realistic';
      this.enginePhysicsMode = 'free_dyno';
    }
  }

  public isPerfEnabled(): boolean {
    return this.perfEnabled;
  }

  public setPerfEnabled(next: boolean): void {
    this.perfEnabled = Boolean(next);
    if (this.perfEnabled && this.cadRealismEnabled) {
      this.setCadRealismEnabled(false);
    }
    try {
      localStorage.setItem(PERF_STORAGE_KEY, this.perfEnabled ? '1' : '0');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    this.syncPerfUI();
    for (const cb of this.perfListeners) cb(this.perfEnabled);
  }

  public togglePerfMode(): void {
    this.setPerfEnabled(!this.perfEnabled);
  }

  public onPerfChange(cb: BoolListener): () => void {
    this.perfListeners.add(cb);
    return () => this.perfListeners.delete(cb);
  }

  public syncPerfUI(): void {
    if (document.body) {
      document.body.classList.toggle('perf-mode-active', this.perfEnabled);
    }
    const lang = this.appLang === 'en' ? 'en' : 'pt';
    const btn = document.getElementById('settings-btn-perf-toggle');
    if (btn) {
      btn.classList.toggle('ativo', this.perfEnabled);
      btn.setAttribute('aria-pressed', this.perfEnabled ? 'true' : 'false');
      btn.textContent = this.perfEnabled
        ? lang === 'en'
          ? 'On'
          : 'Ativo'
        : lang === 'en'
          ? 'Off'
          : 'Desativado';
    }
  }

  public isStudioBgEnabled(): boolean {
    return this.studioEnabled;
  }

  public setStudioBgEnabled(next: boolean): void {
    this.studioEnabled = Boolean(next);
    try {
      localStorage.setItem(STUDIO_STORAGE_KEY, this.studioEnabled ? '1' : '0');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    this.syncStudioBgUI();
    for (const cb of this.studioListeners) cb(this.studioEnabled);
  }

  public toggleStudioBg(): void {
    this.setStudioBgEnabled(!this.studioEnabled);
  }

  public onStudioBgChange(cb: BoolListener): () => void {
    this.studioListeners.add(cb);
    return () => this.studioListeners.delete(cb);
  }

  public syncStudioBgUI(): void {
    if (document.body) {
      document.body.classList.toggle('studio-bg-active', this.studioEnabled);
    }
    const lang = this.appLang === 'en' ? 'en' : 'pt';
    const btn = document.getElementById('settings-btn-bg-toggle');
    if (btn) {
      btn.classList.toggle('ativo', this.studioEnabled);
      btn.setAttribute('aria-pressed', this.studioEnabled ? 'true' : 'false');
      btn.textContent = this.studioEnabled
        ? lang === 'en'
          ? 'On'
          : 'Ativo'
        : lang === 'en'
          ? 'Off'
          : 'Desativado';
    }
  }

  public isFineTunerEnabled(): boolean {
    return this.fineTunerEnabled;
  }

  public setFineTunerEnabled(next: boolean): void {
    this.fineTunerEnabled = Boolean(next);
    try {
      localStorage.setItem(FINE_TUNER_STORAGE_KEY, this.fineTunerEnabled ? '1' : '0');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    this.syncFineTunerUI();
    for (const cb of this.fineTunerListeners) cb(this.fineTunerEnabled);
  }

  public toggleFineTunerMode(): void {
    this.setFineTunerEnabled(!this.fineTunerEnabled);
  }

  public onFineTunerChange(cb: BoolListener): () => void {
    this.fineTunerListeners.add(cb);
    return () => this.fineTunerListeners.delete(cb);
  }

  public syncFineTunerUI(): void {
    if (document.body) {
      document.body.classList.toggle('fine-tuner-active', this.fineTunerEnabled);
    }
  }

  public isCadRealismEnabled(): boolean {
    return this.cadRealismEnabled;
  }

  public setCadRealismEnabled(next: boolean): void {
    this.cadRealismEnabled = Boolean(next);
    if (this.cadRealismEnabled && this.perfEnabled) {
      this.perfEnabled = false;
      try {
        localStorage.setItem(PERF_STORAGE_KEY, '0');
      } catch {
        // Ignore storage quota / privacy mode errors
      }
      this.syncPerfUI();
      for (const cb of this.perfListeners) cb(false);
    }
    try {
      localStorage.setItem(CAD_REALISM_STORAGE_KEY, this.cadRealismEnabled ? '1' : '0');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    this.syncCadRealismUI();
    for (const cb of this.cadRealismListeners) cb(this.cadRealismEnabled);
  }

  public onCadRealismChange(cb: BoolListener): () => void {
    this.cadRealismListeners.add(cb);
    return () => this.cadRealismListeners.delete(cb);
  }

  public syncCadRealismUI(): void {
    if (document.body) {
      document.body.classList.toggle('cad-realism-active', this.cadRealismEnabled);
    }
    const lang = this.appLang === 'en' ? 'en' : 'pt';
    const btn = document.getElementById('settings-btn-cad-toggle');
    if (btn) {
      btn.classList.toggle('ativo', this.cadRealismEnabled);
      btn.setAttribute('aria-pressed', this.cadRealismEnabled ? 'true' : 'false');
      btn.textContent = this.cadRealismEnabled
        ? lang === 'en'
          ? 'On'
          : 'Ativo'
        : lang === 'en'
          ? 'Off'
          : 'Desativado';
    }
  }

  public getGarageRgb(): string {
    return this.garageRgb;
  }

  public getGarageRgbVec3(): [number, number, number] | null {
    return hexToRgbVec3(this.garageRgb);
  }

  public getEffectiveGarageHex(): string {
    return this.garageRgb || DEFAULT_GARAGE_RGB;
  }

  public setGarageRgb(hex: string): void {
    const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toLowerCase() : '';
    this.garageRgb = clean;
    try {
      if (clean) localStorage.setItem(GARAGE_RGB_STORAGE_KEY, clean);
      else localStorage.removeItem(GARAGE_RGB_STORAGE_KEY);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    this.syncGarageRgbUI();
    for (const cb of this.garageRgbListeners) cb();
  }

  public onGarageRgbChange(cb: () => void): () => void {
    this.garageRgbListeners.add(cb);
    return () => this.garageRgbListeners.delete(cb);
  }

  public syncGarageRgbUI(): void {
    const effectiveHex = this.getEffectiveGarageHex();
    const input = document.getElementById('settings-input-garage-rgb') as HTMLInputElement | null;
    if (input) {
      input.value = effectiveHex;
    }
    const hexPill = document.getElementById('settings-garage-hex');
    if (hexPill) {
      hexPill.textContent = effectiveHex.toUpperCase();
    }
  }

  public getGarageExposure(): number {
    return this.garageExposure;
  }

  public getGarageExposureGain(): number {
    return exposureSliderToGain(this.garageExposure);
  }

  public setGarageExposure(next: number): void {
    const clean = Math.max(0, Math.min(100, Math.round(Number.isFinite(next) ? next : DEFAULT_GARAGE_EXPOSURE)));
    this.garageExposure = clean;
    try {
      localStorage.setItem(GARAGE_EXPOSURE_STORAGE_KEY, String(clean));
    } catch {
      // Ignore storage errors
    }
    this.syncGarageExposureUI();
    for (const cb of this.garageExposureListeners) cb(clean);
  }

  public onGarageExposureChange(cb: (val: number) => void): () => void {
    this.garageExposureListeners.add(cb);
    return () => this.garageExposureListeners.delete(cb);
  }

  public syncGarageExposureUI(): void {
    const input = document.getElementById('settings-exposure-range') as HTMLInputElement | null;
    if (input) input.value = String(this.garageExposure);
    const valEl = document.getElementById('settings-exposure-val');
    if (valEl) {
      const preset = exposureSliderPreset(this.garageExposure);
      const isEn = this.appLang === 'en';
      const labels: Record<typeof preset, string> = isEn
        ? { dark: 'Dark', moody: 'Moody', balanced: 'Balanced', light: 'Light' }
        : { dark: 'Escuro', moody: 'Moody', balanced: 'Equilibrado', light: 'Claro' };
      valEl.textContent = labels[preset];
    }
  }

  public getFpsCap(): FpsCap {
    return this.fpsCap;
  }

  public setFpsCap(next: FpsCap): void {
    const clean: FpsCap = next === 30 || next === 120 ? next : 60;
    this.fpsCap = clean;
    try {
      localStorage.setItem(FPS_CAP_STORAGE_KEY, String(clean));
    } catch {
      // Ignore storage errors
    }
    this.syncFpsCapUI();
    for (const cb of this.fpsCapListeners) cb(clean);
  }

  public onFpsCapChange(cb: (cap: FpsCap) => void): () => void {
    this.fpsCapListeners.add(cb);
    return () => this.fpsCapListeners.delete(cb);
  }

  public syncFpsCapUI(): void {
    const btns = document.querySelectorAll<HTMLButtonElement>('[data-settings-fps]');
    btns.forEach((btn) => {
      const v = Number(btn.getAttribute('data-settings-fps'));
      const active = v === this.fpsCap;
      btn.classList.toggle('ativo', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  public getTachometerMode(): TachometerMode {
    return this.tachMode;
  }

  public setTachometerMode(next: TachometerMode): void {
    const clean: TachometerMode =
      next === 'analog' || next === 'mix' || next === 'digital' ? next : 'digital';
    this.tachMode = clean;
    try {
      localStorage.setItem(TACH_MODE_STORAGE_KEY, clean);
    } catch {
      // Ignore storage errors
    }
    this.syncTachometerUI();
    for (const cb of this.tachListeners) cb(clean);
  }

  public onTachometerModeChange(cb: (mode: TachometerMode) => void): () => void {
    this.tachListeners.add(cb);
    return () => this.tachListeners.delete(cb);
  }

  public syncTachometerUI(): void {
    if (document.body) {
      document.body.dataset.tachMode = this.tachMode;
    }
    const btns = document.querySelectorAll<HTMLButtonElement>('[data-settings-tach]');
    btns.forEach((btn) => {
      const m = btn.getAttribute('data-settings-tach');
      const active = m === this.tachMode;
      btn.classList.toggle('ativo', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  public getChassisConfig(): ChassisConfig {
    return { ...this.chassisConfig };
  }

  public setChassisConfig(patch: Partial<ChassisConfig>): ChassisConfig {
    this.chassisConfig = sanitizeChassisConfig({ ...this.chassisConfig, ...patch });
    const snap = this.getChassisConfig();
    for (const cb of this.chassisListeners) cb(snap);
    return snap;
  }

  public resetChassisConfig(): ChassisConfig {
    return this.setChassisConfig({ ...START_CHASSIS_CONFIG });
  }

  public onChassisConfigChange(cb: (cfg: ChassisConfig) => void): () => void {
    this.chassisListeners.add(cb);
    return () => this.chassisListeners.delete(cb);
  }

  /** The engine garage keeps its own choice, apart from the chassis page. */
  public getEnginePhysicsMode(): EnginePhysicsMode {
    return this.enginePhysicsMode;
  }

  public setEnginePhysicsMode(next: string): void {
    this.enginePhysicsMode = next === 'vacuum' ? 'vacuum' : 'free_dyno';
    try {
      localStorage.setItem(ENGINE_PHYSICS_MODE_STORAGE_KEY, this.enginePhysicsMode);
    } catch {
      // Ignore storage errors
    }
  }

  /** Physics mode of the chassis page. */
  public getSimPhysicsMode(): SimPhysicsMode {
    return this.simPhysicsMode;
  }

  public setSimPhysicsMode(next: SimPhysicsMode): void {
    const clean: SimPhysicsMode =
      next === 'realistic' || next === 'free_dyno' || next === 'vacuum' ? next : 'realistic';
    this.simPhysicsMode = clean;
    try {
      localStorage.setItem(SIM_PHYSICS_MODE_STORAGE_KEY, clean);
    } catch {
      // Ignore storage errors
    }
    for (const cb of this.simPhysicsListeners) cb(clean);
  }

  public onSimPhysicsModeChange(cb: (mode: SimPhysicsMode) => void): () => void {
    this.simPhysicsListeners.add(cb);
    return () => this.simPhysicsListeners.delete(cb);
  }
}

export const appState = new AppStateStore();
