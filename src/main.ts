import './styles/base.css';
import './styles/dashboard.css';
import './styles/launcher.css';
import './styles/modals.css';
import './styles/ev.css';
import './styles/steam.css';
import './styles/jet.css';

import { appState } from './state/appState';
import type { EngineSnapshot, SavedEngine } from './types/powertrain';
import type { EvController } from './ui/evController';
import type { FineTunerController } from './ui/fineTunerPanel';
import type { GarageModalController } from './ui/garageModal';
import type { IceController } from './ui/iceController';
import type { JetController } from './ui/jetController';
import { initClearViewControls } from './ui/clearView';
import { createLauncherController, type LaunchableMode, type LauncherController } from './ui/launcher';
import type { SteamController } from './ui/steamController';
import type { TrackModeController } from './ui/trackModeController';

let iceCtrl: IceController | null = null;
let evCtrl: EvController | null = null;
let garageCtrl: GarageModalController | null = null;
let launcherCtrl!: LauncherController;
let fineTunerCtrl: FineTunerController | null = null;
let trackCtrl: TrackModeController | null = null;
let steamCtrl: SteamController | null = null;
let jetCtrl: JetController | null = null;

let icePromise: Promise<IceController> | null = null;
let evPromise: Promise<EvController> | null = null;
let trackPromise: Promise<TrackModeController> | null = null;
let steamPromise: Promise<SteamController> | null = null;
let jetPromise: Promise<JetController> | null = null;
let fineTunerPromise: Promise<FineTunerController> | null = null;
let garagePromise: Promise<GarageModalController> | null = null;

function ensureFineTunerCtrl(): Promise<FineTunerController> {
  if (fineTunerCtrl) return Promise.resolve(fineTunerCtrl);
  if (!fineTunerPromise) {
    fineTunerPromise = import('./ui/fineTunerPanel').then(({ createFineTunerPanel }) => {
      fineTunerCtrl = createFineTunerPanel({
        getContext: () => {
          const mode = appState.activePowertrainMode;
          if (mode === 'electric' && evCtrl) {
            const d = evCtrl.getFineTunerData();
            return {
              mode: 'electric',
              peakPowerKw: d.peakPowerKw,
              peakTorqueNm: d.peakTorqueNm,
              maxRpm: d.maxRpm,
              evConfig: d.config,
              evEffPct: d.effPct,
              hasRedlineAlert: d.hasAlert,
              isFineTunerPage: evCtrl.getPage() === 4,
              viewer: d.viewer,
            };
          }
          if ((mode === 'ice' || mode === 'hybrid') && iceCtrl) {
            const d = iceCtrl.getFineTunerData();
            return {
              mode,
              peakPowerKw: d.peakPowerKw,
              peakTorqueNm: d.peakTorqueNm,
              maxRpm: d.maxRpm,
              iceConfig: d.config,
              hasRedlineAlert: d.hasAlert,
              isFineTunerPage: iceCtrl.getPage() === 4,
              viewer: d.viewer,
            };
          }
          return {
            mode: 'launcher',
            peakPowerKw: 0,
            peakTorqueNm: 0,
            maxRpm: 0,
            isFineTunerPage: false,
            viewer: null,
          };
        },
        switchPowertrain: (mode) => {
          const loader = mode === 'electric' ? ensureEvCtrl() : ensureIceCtrl();
          void loader.then(() => {
            launcherCtrl.enterPowertrainMode(mode);
            if (mode === 'electric') {
              evCtrl?.setPage(4);
            } else {
              iceCtrl?.setPage(4);
            }
            fineTunerCtrl?.onModeVisibilityChange();
          });
        },
        onCloseFineTunerPage: () => {
          if (appState.activePowertrainMode === 'electric') {
            if (evCtrl?.getPage() === 4) evCtrl.setPage(0);
          } else if (
            appState.activePowertrainMode === 'ice' ||
            appState.activePowertrainMode === 'hybrid'
          ) {
            if (iceCtrl?.getPage() === 4) iceCtrl.setPage(0);
          }
        },
        applyIceEasterEgg: (patch) => {
          const targetMode = patch.hybrid_enabled ? 'hybrid' : 'ice';
          void ensureIceCtrl().then((ctrl) => {
            if (appState.activePowertrainMode !== targetMode) {
              launcherCtrl.enterPowertrainMode(targetMode);
            }
            ctrl.applyPartialConfig(patch);
            fineTunerCtrl?.refresh();
          });
        },
        onEasterEggDiscovered: () => {
          iceCtrl?.refreshStudioBg();
          evCtrl?.refreshStudioBg();
        },
        onTriggerSteamMode: () => {
          launcherCtrl.launchSteamMode();
        },
        onTriggerJetMode: () => {
          launcherCtrl.launchJetMode();
        },
      });
      fineTunerCtrl.syncLang(appState.appLang);
      fineTunerCtrl.onModeVisibilityChange();
      return fineTunerCtrl;
    });
  }
  return fineTunerPromise;
}

function ensureGarageCtrl(): Promise<GarageModalController> {
  if (garageCtrl) return Promise.resolve(garageCtrl);
  if (!garagePromise) {
    garagePromise = import('./ui/garageModal').then(({ createGarageModal }) => {
      garageCtrl = createGarageModal({
        captureSnapshot: (): EngineSnapshot | null => {
          const mode = appState.activePowertrainMode;
          if (mode === 'electric') return evCtrl ? evCtrl.getSnapshot() : null;
          if (mode === 'ice' || mode === 'hybrid') return iceCtrl ? iceCtrl.getSnapshot() : null;
          return null;
        },
        onLoadEngine: (eng: SavedEngine) => {
          const loader = eng.mode === 'electric' ? ensureEvCtrl() : ensureIceCtrl();
          void loader.then(() => {
            launcherCtrl.enterPowertrainMode(eng.mode);
            if (eng.mode === 'electric') {
              evCtrl?.loadConfig(eng.config);
            } else {
              iceCtrl?.loadConfig({ ...(eng.config || {}), hybrid_enabled: eng.mode === 'hybrid' });
            }
          });
        },
        closeSettings: () => launcherCtrl.setSettingsOpen(false),
        onListChanged: () => {
          if (appState.activePowertrainMode === 'track') {
            void trackCtrl?.refreshSavedEngines();
          }
        },
      });
      return garageCtrl;
    });
  }
  return garagePromise;
}

function ensureIceCtrl(): Promise<IceController> {
  if (iceCtrl) return Promise.resolve(iceCtrl);
  if (!icePromise) {
    icePromise = import('./ui/iceController').then(({ createIceController }) => {
      iceCtrl = createIceController(
        () => {
          fineTunerCtrl?.stopIntroAnimation();
          launcherCtrl.showLauncher();
          fineTunerCtrl?.onModeVisibilityChange();
        },
        () => fineTunerCtrl?.refresh()
      );
      iceCtrl.setLang(appState.appLang);
      return iceCtrl;
    });
  }
  return icePromise;
}

function ensureEvCtrl(): Promise<EvController> {
  if (evCtrl) return Promise.resolve(evCtrl);
  if (!evPromise) {
    evPromise = import('./ui/evController').then(({ createEvController }) => {
      evCtrl = createEvController(
        () => {
          fineTunerCtrl?.stopIntroAnimation();
          launcherCtrl.showLauncher();
          fineTunerCtrl?.onModeVisibilityChange();
        },
        () => {
          void ensureGarageCtrl().then((g) => g.open('browse'));
        },
        () => fineTunerCtrl?.refresh()
      );
      evCtrl.setLang(appState.appLang);
      return evCtrl;
    });
  }
  return evPromise;
}

function ensureTrackCtrl(): Promise<TrackModeController> {
  if (trackCtrl) return Promise.resolve(trackCtrl);
  if (!trackPromise) {
    trackPromise = import('./ui/trackModeController').then(({ createTrackModeController }) => {
      trackCtrl = createTrackModeController({
        onShowLauncher: () => {
          launcherCtrl.showLauncher();
          fineTunerCtrl?.onModeVisibilityChange();
        },
      });
      trackCtrl.setLang(appState.appLang);
      return trackCtrl;
    });
  }
  return trackPromise;
}

function ensureSteamCtrl(): Promise<SteamController> {
  if (steamCtrl) return Promise.resolve(steamCtrl);
  if (!steamPromise) {
    steamPromise = import('./ui/steamController').then(({ createSteamController }) => {
      steamCtrl = createSteamController(() => {
        launcherCtrl.showLauncher();
        fineTunerCtrl?.onModeVisibilityChange();
      });
      steamCtrl.setLang(appState.appLang);
      return steamCtrl;
    });
  }
  return steamPromise;
}

function ensureJetCtrl(): Promise<JetController> {
  if (jetCtrl) return Promise.resolve(jetCtrl);
  if (!jetPromise) {
    jetPromise = import('./ui/jetController').then(({ createJetController }) => {
      jetCtrl = createJetController(() => {
        launcherCtrl.showLauncher();
        fineTunerCtrl?.onModeVisibilityChange();
      });
      jetCtrl.setLang(appState.appLang);
      return jetCtrl;
    });
  }
  return jetPromise;
}

function prepareMode(mode: LaunchableMode): Promise<void> {
  const ft = ensureFineTunerCtrl();
  const gar = ensureGarageCtrl();
  let modeLoader: Promise<unknown>;
  if (mode === 'electric') modeLoader = ensureEvCtrl();
  else if (mode === 'track') modeLoader = ensureTrackCtrl();
  else if (mode === 'steam') modeLoader = ensureSteamCtrl();
  else if (mode === 'jet') modeLoader = ensureJetCtrl();
  else modeLoader = ensureIceCtrl();
  return Promise.all([modeLoader, ft, gar]).then(() => undefined);
}

const clearViewCtrl = initClearViewControls();

launcherCtrl = createLauncherController({
  onPrepareMode: prepareMode,
  onEnterIce: (isHybrid, lang) => {
    void ensureIceCtrl().then((ctrl) => {
      ctrl.activate(isHybrid, lang);
      fineTunerCtrl?.onModeVisibilityChange();
    });
  },
  onEnterEv: (lang) => {
    void ensureEvCtrl().then((ctrl) => {
      ctrl.activate(lang);
      fineTunerCtrl?.onModeVisibilityChange();
    });
  },
  onEnterTrack: (lang) => {
    void ensureTrackCtrl().then((ctrl) => {
      ctrl.activate(lang);
      fineTunerCtrl?.onModeVisibilityChange();
    });
  },
  onEnterSteam: (lang) => {
    void ensureSteamCtrl().then((ctrl) => {
      ctrl.activate(lang);
      fineTunerCtrl?.onModeVisibilityChange();
    });
  },
  onEnterJet: (lang) => {
    void ensureJetCtrl().then((ctrl) => {
      ctrl.activate(lang);
      fineTunerCtrl?.onModeVisibilityChange();
    });
  },
  onDeactivateAll: () => {
    clearViewCtrl.setActive(false);
    iceCtrl?.deactivate();
    evCtrl?.deactivate();
    trackCtrl?.deactivate();
    steamCtrl?.deactivate();
    jetCtrl?.deactivate();
  },
  onLangChanged: (lang) => {
    clearViewCtrl.syncLang(lang);
    iceCtrl?.setLang(lang);
    evCtrl?.setLang(lang);
    trackCtrl?.setLang(lang);
    steamCtrl?.setLang(lang);
    jetCtrl?.setLang(lang);
    garageCtrl?.syncLang();
    fineTunerCtrl?.syncLang(lang);
  },
  onFineTunerActivated: () => {
    const mode = appState.activePowertrainMode;
    const ensureTarget =
      mode === 'electric' ? ensureEvCtrl() : ensureIceCtrl();
    void Promise.all([ensureTarget, ensureFineTunerCtrl()]).then(([, ft]) => {
      if (appState.activePowertrainMode === 'launcher') {
        launcherCtrl.enterPowertrainMode('ice');
      }
      if (appState.activePowertrainMode === 'electric') {
        evCtrl?.setPage(4);
      } else if (
        appState.activePowertrainMode === 'ice' ||
        appState.activePowertrainMode === 'hybrid'
      ) {
        iceCtrl?.setPage(4);
      }
      ft.playIntroAnimation();
    });
  },
  onSelectDiscoveredEgg: (egg) => {
    if (!appState.isFineTunerEnabled()) {
      appState.setFineTunerEnabled(true);
    }
    const mode = appState.activePowertrainMode;
    const ensureTarget =
      mode === 'electric'
        ? ensureEvCtrl()
        : mode === 'ice' || mode === 'hybrid'
          ? ensureIceCtrl()
          : Promise.resolve(null);
    void Promise.all([ensureTarget, ensureFineTunerCtrl()]).then(([, ft]) => {
      if (appState.activePowertrainMode === 'electric') {
        evCtrl?.setPage(4);
      } else if (
        appState.activePowertrainMode === 'ice' ||
        appState.activePowertrainMode === 'hybrid'
      ) {
        iceCtrl?.setPage(4);
      }
      ft.loadEasterEgg(egg);
    });
  },
});

const bindEarlyGarageButton = (id: string) => {
  document.getElementById(id)?.addEventListener('click', () => {
    if (garageCtrl) return;
    void ensureGarageCtrl().then((g) => g.open('browse'));
  });
};
bindEarlyGarageButton('btn-launcher-garage');
bindEarlyGarageButton('btn-ice-garage');

appState.onStudioBgChange(() => {
  iceCtrl?.refreshStudioBg();
  evCtrl?.refreshStudioBg();
  trackCtrl?.refreshStudioBg();
  steamCtrl?.refreshStudioBg();
  jetCtrl?.refreshStudioBg();
});

appState.onGarageRgbChange(() => {
  iceCtrl?.refreshStudioBg();
  evCtrl?.refreshStudioBg();
  trackCtrl?.refreshStudioBg();
  steamCtrl?.refreshStudioBg();
  jetCtrl?.refreshStudioBg();
});

appState.onPerfChange(() => {
  iceCtrl?.refreshPerfMode();
  evCtrl?.refreshPerfMode();
  trackCtrl?.refreshPerfMode();
  steamCtrl?.refreshPerfMode();
  jetCtrl?.refreshPerfMode();
});

appState.onCadRealismChange(() => {
  iceCtrl?.refreshPerfMode();
  evCtrl?.refreshPerfMode();
  trackCtrl?.refreshPerfMode();
  steamCtrl?.refreshPerfMode();
  jetCtrl?.refreshPerfMode();
});

appState.onFineTunerChange(() => {
  if (!appState.isFineTunerEnabled()) {
    if (appState.activePowertrainMode === 'electric' && evCtrl?.getPage() === 4) {
      evCtrl.setPage(0);
    } else if (
      (appState.activePowertrainMode === 'ice' || appState.activePowertrainMode === 'hybrid') &&
      iceCtrl?.getPage() === 4
    ) {
      iceCtrl.setPage(0);
    }
  }
  fineTunerCtrl?.onModeVisibilityChange();
  iceCtrl?.refreshStudioBg();
  evCtrl?.refreshStudioBg();
});

launcherCtrl.setAppLang('pt');
const initialModeParam = new URLSearchParams(window.location.search).get('mode');
if (initialModeParam === 'steam') {
  document.getElementById('screen-launcher')?.setAttribute('hidden', '');
  void prepareMode('steam').then(() => {
    launcherCtrl.enterPowertrainMode('steam');
    fineTunerCtrl?.onModeVisibilityChange();
  });
} else if (initialModeParam === 'jet') {
  document.getElementById('screen-launcher')?.setAttribute('hidden', '');
  void prepareMode('jet').then(() => {
    launcherCtrl.enterPowertrainMode('jet');
    fineTunerCtrl?.onModeVisibilityChange();
  });
} else {
  launcherCtrl.showLauncher();
  const scheduleIdle =
    window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 150));
  scheduleIdle(() => {
    void ensureGarageCtrl();
    void ensureFineTunerCtrl();
  });
}
