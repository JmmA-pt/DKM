import type { AppLang, PowertrainMode, TachometerMode } from '../types/powertrain';

type BoolListener = (enabled: boolean) => void;

const PERF_STORAGE_KEY = 'dkm_perf_mode';
const STUDIO_STORAGE_KEY = 'dkm_studio_bg';
const FINE_TUNER_STORAGE_KEY = 'dkm_fine_tuner_mode';
const CAD_REALISM_STORAGE_KEY = 'dkm_cad_realism';
const GARAGE_RGB_STORAGE_KEY = 'dkm_garage_rgb';
const TACH_MODE_STORAGE_KEY = 'dkm_tachometer_mode';
const DEFAULT_GARAGE_RGB = '#1e293b';

class AppStateStore {
  public activePowertrainMode: PowertrainMode = 'launcher';
  public appLang: AppLang = 'pt';
  private perfEnabled = false;
  private studioEnabled = false;
  private fineTunerEnabled = false;
  private cadRealismEnabled = false;
  private garageRgb = '';
  private tachMode: TachometerMode = 'digital';
  private perfListeners = new Set<BoolListener>();
  private studioListeners = new Set<BoolListener>();
  private fineTunerListeners = new Set<BoolListener>();
  private cadRealismListeners = new Set<BoolListener>();
  private garageRgbListeners = new Set<() => void>();
  private tachListeners = new Set<(mode: TachometerMode) => void>();

  constructor() {
    try {
      this.perfEnabled = localStorage.getItem(PERF_STORAGE_KEY) === '1';
      this.studioEnabled = localStorage.getItem(STUDIO_STORAGE_KEY) === '1';
      this.fineTunerEnabled = localStorage.getItem(FINE_TUNER_STORAGE_KEY) === '1';
      this.cadRealismEnabled = localStorage.getItem(CAD_REALISM_STORAGE_KEY) === '1' && !this.perfEnabled;
      const savedRgb = localStorage.getItem(GARAGE_RGB_STORAGE_KEY) || '';
      this.garageRgb = /^#[0-9a-fA-F]{6}$/.test(savedRgb) ? savedRgb : '';
      const savedTach = localStorage.getItem(TACH_MODE_STORAGE_KEY);
      this.tachMode =
        savedTach === 'analog' || savedTach === 'mix' || savedTach === 'digital'
          ? savedTach
          : 'digital';
    } catch {
      this.perfEnabled = false;
      this.studioEnabled = false;
      this.fineTunerEnabled = false;
      this.cadRealismEnabled = false;
      this.garageRgb = '';
      this.tachMode = 'digital';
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
    if (!/^#[0-9a-fA-F]{6}$/.test(this.garageRgb)) return null;
    const n = parseInt(this.garageRgb.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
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
    const input = document.getElementById('settings-input-garage-rgb') as HTMLInputElement | null;
    if (input) {
      input.value = this.garageRgb || DEFAULT_GARAGE_RGB;
    }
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
}

export const appState = new AppStateStore();
