import './styles/base.css';
import './styles/dashboard.css';
import './styles/launcher.css';
import './styles/modals.css';
import './styles/ev.css';
import './styles/steam.css';
import './styles/jet.css';

import { appState } from './state/appState';
import type { EngineSnapshot, SavedEngine } from './types/powertrain';
import { createEvController, type EvController } from './ui/evController';
import { createFineTunerPanel, type FineTunerController } from './ui/fineTunerPanel';
import { createGarageModal, type GarageModalController } from './ui/garageModal';
import { createIceController, type IceController } from './ui/iceController';
import { createJetController, type JetController } from './ui/jetController';
import { createLauncherController, type LauncherController } from './ui/launcher';
import { createSteamController, type SteamController } from './ui/steamController';
import { createTrackModeController, type TrackModeController } from './ui/trackModeController';

let iceCtrl!: IceController;
let evCtrl!: EvController;
let garageCtrl!: GarageModalController;
let launcherCtrl!: LauncherController;
let fineTunerCtrl!: FineTunerController;
let trackCtrl!: TrackModeController;
let steamCtrl!: SteamController;
let jetCtrl!: JetController;

launcherCtrl = createLauncherController({
  onEnterIce: (isHybrid, lang) => {
    iceCtrl.activate(isHybrid, lang);
    fineTunerCtrl?.onModeVisibilityChange();
  },
  onEnterEv: (lang) => {
    evCtrl.activate(lang);
    fineTunerCtrl?.onModeVisibilityChange();
  },
  onEnterTrack: (lang) => {
    trackCtrl.activate(lang);
    fineTunerCtrl?.onModeVisibilityChange();
  },
  onEnterSteam: (lang) => {
    steamCtrl.activate(lang);
    fineTunerCtrl?.onModeVisibilityChange();
  },
  onEnterJet: (lang) => {
    jetCtrl.activate(lang);
    fineTunerCtrl?.onModeVisibilityChange();
  },
  onDeactivateAll: () => {
    iceCtrl.deactivate();
    evCtrl.deactivate();
    trackCtrl.deactivate();
    steamCtrl.deactivate();
    jetCtrl.deactivate();
  },
  onLangChanged: (lang) => {
    iceCtrl.setLang(lang);
    evCtrl.setLang(lang);
    trackCtrl.setLang(lang);
    steamCtrl.setLang(lang);
    jetCtrl.setLang(lang);
    garageCtrl.syncLang();
    fineTunerCtrl?.syncLang(lang);
  },
  onFineTunerActivated: () => {
    if (appState.activePowertrainMode === 'launcher') {
      launcherCtrl.enterPowertrainMode('ice');
    }
    if (appState.activePowertrainMode === 'electric') {
      evCtrl.setPage(4);
    } else if (appState.activePowertrainMode === 'ice' || appState.activePowertrainMode === 'hybrid') {
      iceCtrl.setPage(4);
    }
    fineTunerCtrl?.playIntroAnimation();
  },
  onSelectDiscoveredEgg: (egg) => {
    if (!appState.isFineTunerEnabled()) {
      appState.setFineTunerEnabled(true);
    }
    if (appState.activePowertrainMode === 'electric') {
      evCtrl.setPage(4);
    } else if (appState.activePowertrainMode === 'ice' || appState.activePowertrainMode === 'hybrid') {
      iceCtrl.setPage(4);
    }
    fineTunerCtrl?.loadEasterEgg(egg);
  },
});

iceCtrl = createIceController(
  () => {
    fineTunerCtrl?.stopIntroAnimation();
    launcherCtrl.showLauncher();
    fineTunerCtrl?.onModeVisibilityChange();
  },
  () => fineTunerCtrl?.refresh()
);
evCtrl = createEvController(
  () => {
    fineTunerCtrl?.stopIntroAnimation();
    launcherCtrl.showLauncher();
    fineTunerCtrl?.onModeVisibilityChange();
  },
  () => garageCtrl.open('browse'),
  () => fineTunerCtrl?.refresh()
);
trackCtrl = createTrackModeController({
  onShowLauncher: () => {
    launcherCtrl.showLauncher();
    fineTunerCtrl?.onModeVisibilityChange();
  },
});
steamCtrl = createSteamController(() => {
  launcherCtrl.showLauncher();
  fineTunerCtrl?.onModeVisibilityChange();
});
jetCtrl = createJetController(() => {
  launcherCtrl.showLauncher();
  fineTunerCtrl?.onModeVisibilityChange();
});

fineTunerCtrl = createFineTunerPanel({
  getContext: () => {
    const mode = appState.activePowertrainMode;
    if (mode === 'electric') {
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
    if (mode === 'ice' || mode === 'hybrid') {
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
    launcherCtrl.enterPowertrainMode(mode);
    if (mode === 'electric') {
      evCtrl.setPage(4);
    } else {
      iceCtrl.setPage(4);
    }
    fineTunerCtrl.onModeVisibilityChange();
  },
  onCloseFineTunerPage: () => {
    if (appState.activePowertrainMode === 'electric') {
      if (evCtrl.getPage() === 4) evCtrl.setPage(0);
    } else if (appState.activePowertrainMode === 'ice' || appState.activePowertrainMode === 'hybrid') {
      if (iceCtrl.getPage() === 4) iceCtrl.setPage(0);
    }
  },
  applyIceEasterEgg: (patch) => {
    const targetMode = patch.hybrid_enabled ? 'hybrid' : 'ice';
    if (appState.activePowertrainMode !== targetMode) {
      launcherCtrl.enterPowertrainMode(targetMode);
    }
    iceCtrl.applyPartialConfig(patch);
    fineTunerCtrl.refresh();
  },
  onEasterEggDiscovered: () => {
    iceCtrl.refreshStudioBg();
    evCtrl.refreshStudioBg();
  },
  onTriggerSteamMode: () => {
    launcherCtrl.launchSteamMode();
  },
  onTriggerJetMode: () => {
    launcherCtrl.launchJetMode();
  },
});

garageCtrl = createGarageModal({
  captureSnapshot: (): EngineSnapshot | null => {
    const mode = appState.activePowertrainMode;
    if (mode === 'electric') return evCtrl.getSnapshot();
    if (mode === 'ice' || mode === 'hybrid') return iceCtrl.getSnapshot();
    return null;
  },
  onLoadEngine: (eng: SavedEngine) => {
    launcherCtrl.enterPowertrainMode(eng.mode);
    if (eng.mode === 'electric') {
      evCtrl.loadConfig(eng.config);
    } else {
      iceCtrl.loadConfig({ ...(eng.config || {}), hybrid_enabled: eng.mode === 'hybrid' });
    }
  },
  closeSettings: () => launcherCtrl.setSettingsOpen(false),
  onListChanged: () => {
    if (appState.activePowertrainMode === 'track') {
      void trackCtrl.refreshSavedEngines();
    }
  },
});

appState.onStudioBgChange(() => {
  iceCtrl.refreshStudioBg();
  evCtrl.refreshStudioBg();
  trackCtrl.refreshStudioBg();
  steamCtrl.refreshStudioBg();
  jetCtrl.refreshStudioBg();
});

appState.onGarageRgbChange(() => {
  iceCtrl.refreshStudioBg();
  evCtrl.refreshStudioBg();
  trackCtrl.refreshStudioBg();
  steamCtrl.refreshStudioBg();
  jetCtrl.refreshStudioBg();
});

appState.onPerfChange(() => {
  iceCtrl.refreshPerfMode();
  evCtrl.refreshPerfMode();
  trackCtrl.refreshPerfMode();
  steamCtrl.refreshPerfMode();
  jetCtrl.refreshPerfMode();
});

appState.onCadRealismChange(() => {
  iceCtrl.refreshPerfMode();
  evCtrl.refreshPerfMode();
  trackCtrl.refreshPerfMode();
  steamCtrl.refreshPerfMode();
  jetCtrl.refreshPerfMode();
});

appState.onFineTunerChange(() => {
  if (!appState.isFineTunerEnabled()) {
    if (appState.activePowertrainMode === 'electric' && evCtrl.getPage() === 4) {
      evCtrl.setPage(0);
    } else if (
      (appState.activePowertrainMode === 'ice' || appState.activePowertrainMode === 'hybrid') &&
      iceCtrl.getPage() === 4
    ) {
      iceCtrl.setPage(0);
    }
  }
  fineTunerCtrl.onModeVisibilityChange();
  iceCtrl.refreshStudioBg();
  evCtrl.refreshStudioBg();
});

launcherCtrl.setAppLang('pt');
const initialModeParam = new URLSearchParams(window.location.search).get('mode');
if (initialModeParam === 'steam') {
  launcherCtrl.enterPowertrainMode('steam');
} else if (initialModeParam === 'jet') {
  launcherCtrl.enterPowertrainMode('jet');
} else {
  launcherCtrl.showLauncher();
}
fineTunerCtrl.onModeVisibilityChange();
