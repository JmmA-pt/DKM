import './styles/base.css';
import './styles/dashboard.css';
import './styles/launcher.css';
import './styles/modals.css';
import './styles/ev.css';

import { appState } from './state/appState';
import type { EngineSnapshot, SavedEngine } from './types/powertrain';
import { createEvController, type EvController } from './ui/evController';
import { createGarageModal, type GarageModalController } from './ui/garageModal';
import { createIceController, type IceController } from './ui/iceController';
import { createLauncherController, type LauncherController } from './ui/launcher';

let iceCtrl!: IceController;
let evCtrl!: EvController;
let garageCtrl!: GarageModalController;
let launcherCtrl!: LauncherController;

launcherCtrl = createLauncherController({
  onEnterIce: (isHybrid, lang) => iceCtrl.activate(isHybrid, lang),
  onEnterEv: (lang) => evCtrl.activate(lang),
  onDeactivateAll: () => {
    iceCtrl.deactivate();
    evCtrl.deactivate();
  },
  onLangChanged: (lang) => {
    iceCtrl.setLang(lang);
    evCtrl.setLang(lang);
    garageCtrl.syncLang();
  },
});

iceCtrl = createIceController(() => launcherCtrl.showLauncher());
evCtrl = createEvController(
  () => launcherCtrl.showLauncher(),
  () => garageCtrl.open('browse')
);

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
});

appState.onStudioBgChange(() => {
  iceCtrl.refreshStudioBg();
  evCtrl.refreshStudioBg();
});

appState.onPerfChange(() => {
  iceCtrl.refreshPerfMode();
  evCtrl.refreshPerfMode();
});

launcherCtrl.setAppLang('pt');
launcherCtrl.showLauncher();
