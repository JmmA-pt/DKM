import { appState } from '../state/appState';
import type { AppLang } from '../types/powertrain';

export interface ClearViewController {
  setActive(active: boolean): void;
  isActive(): boolean;
  syncLang(lang: AppLang): void;
}

export interface ClearViewOptions {
  onOpenChassisGarage?: () => void;
}

const LABELS: Record<
  AppLang,
  {
    off: string;
    on: string;
    titleOff: string;
    titleOn: string;
    chassisBtn: string;
    chassisTitle: string;
  }
> = {
  pt: {
    off: 'Vista Limpa',
    on: 'Vista Limpa: ATIVA',
    titleOff: 'Esconder toda a UI e deixar apenas a barra inferior para capturas (Esc para sair)',
    titleOn: 'Sair da Vista Limpa e mostrar toda a interface (Esc)',
    chassisBtn: 'Garagem Chassis',
    chassisTitle: 'Ir para a Garagem de Chassis (Tração, Travões, Diferencial & Suspensão)',
  },
  en: {
    off: 'Clear View',
    on: 'Clear View: ON',
    titleOff: 'Hide all UI except the bottom bar for screenshots (Esc to exit)',
    titleOn: 'Exit Clear View and restore full UI (Esc)',
    chassisBtn: 'Chassis Garage',
    chassisTitle: 'Go to Chassis Garage (Drivetrain, Brakes, Differential & Suspension)',
  },
};

const CHASSIS_BUTTON_SHELLS = new Set(['app-ice', 'app-ev', 'app-track']);

export function initClearViewControls(opts: ClearViewOptions = {}): ClearViewController {
  const toggleBtns: HTMLButtonElement[] = [];
  const chassisBtns: HTMLButtonElement[] = [];
  let active = false;
  let currentLang: AppLang = appState.appLang || 'pt';

  const SIDE_MENU_SHELLS = new Set(['app-ice', 'app-ev', 'app-track', 'app-chassis']);
  const shells = document.querySelectorAll<HTMLElement>('.app-mode-shell');
  shells.forEach((shell) => {
    const headerRight = shell.querySelector<HTMLElement>('.config-bar-inferior .config-header-right');
    const topRight =
      shell.querySelector<HTMLElement>('.topbar-row .topbar-right') ??
      shell.querySelector<HTMLElement>('.topbar-row .topbar-controls');
    const clearHost = SIDE_MENU_SHELLS.has(shell.id) && topRight ? topRight : headerRight;
    if (clearHost && !shell.querySelector('.btn-clear-view-bottom')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-3d-ctrl btn-clear-view-bottom';
      btn.id = `clear-view-${shell.id}`;
      btn.setAttribute('aria-pressed', 'false');
      if (clearHost === headerRight) {
        const badgeLive = clearHost.querySelector('.badge-live');
        if (badgeLive) {
          clearHost.insertBefore(btn, badgeLive);
        } else {
          clearHost.appendChild(btn);
        }
      } else {
        const beforeTrigger = clearHost.querySelector('.btn-settings-trigger');
        if (beforeTrigger) {
          clearHost.insertBefore(btn, beforeTrigger);
        } else {
          clearHost.appendChild(btn);
        }
      }
      btn.addEventListener('click', () => setActive(!active));
      toggleBtns.push(btn);

      if (
        headerRight &&
        CHASSIS_BUTTON_SHELLS.has(shell.id) &&
        !headerRight.querySelector('.btn-chassis-garage-bottom')
      ) {
        const cBtn = document.createElement('button');
        cBtn.type = 'button';
        cBtn.className = 'btn-3d-ctrl btn-chassis-garage-bottom';
        cBtn.id = `chassis-garage-${shell.id}`;
        headerRight.appendChild(cBtn);
        cBtn.addEventListener('click', () => {
          opts.onOpenChassisGarage?.();
        });
        chassisBtns.push(cBtn);
      }
    }
  });

  function syncUI() {
    if (document.body) {
      document.body.classList.toggle('clear-view-active', active);
    }
    const t = LABELS[currentLang === 'en' ? 'en' : 'pt'];
    toggleBtns.forEach((btn) => {
      btn.classList.toggle('ativo', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.textContent = active ? t.on : t.off;
      // In the side menu shells the menu names the button.
      if (!btn.classList.contains('side-moved')) btn.title = active ? t.titleOn : t.titleOff;
    });
    chassisBtns.forEach((btn) => {
      btn.textContent = `🔧 ${t.chassisBtn}`;
      btn.title = t.chassisTitle;
    });
  }

  function setActive(next: boolean) {
    active = Boolean(next);
    syncUI();
  }

  function syncLang(lang: AppLang) {
    currentLang = lang === 'en' ? 'en' : 'pt';
    syncUI();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !active) return;
    const settingsModal = document.getElementById('settings-backdrop');
    const dbModal = document.getElementById('db-backdrop');
    const guideModal = document.getElementById('guide-backdrop');
    const modalOpen =
      (settingsModal && !settingsModal.hidden) ||
      (dbModal && !dbModal.hidden) ||
      (guideModal && !guideModal.hidden);
    if (!modalOpen) {
      setActive(false);
    }
  });

  syncUI();

  return {
    setActive,
    isActive: () => active,
    syncLang,
  };
}
