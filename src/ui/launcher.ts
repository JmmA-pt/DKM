import { engineAudio } from '../audio/engineAudio';
import { LAUNCHER_I18N } from '../i18n/common';
import { JET_I18N } from '../i18n/jet';
import { STEAM_I18N } from '../i18n/steam';
import {
  ENGINE_EASTER_EGGS,
  type EngineEasterEgg,
  getDiscoveredEasterEggIds,
  getDiscoveredSecretModes,
  getRotatingClue,
  markSecretModeDiscovered,
  SECRET_WORKSPACES,
} from '../physics/easterEggs';
import { appState, type FpsCap } from '../state/appState';
import type { AppLang, EngineMode, TachometerMode } from '../types/powertrain';
import { createGuideModal } from './guideModal';

export type LaunchableMode = EngineMode | 'track' | 'steam' | 'jet' | 'chassis';

export interface LauncherHooks {
  onPrepareMode?: (mode: LaunchableMode) => Promise<void> | void;
  onEnterIce: (isHybrid: boolean, lang: AppLang) => void;
  onEnterEv: (lang: AppLang) => void;
  onEnterTrack: (lang: AppLang) => void;
  onEnterSteam: (lang: AppLang) => void;
  onEnterJet: (lang: AppLang) => void;
  onEnterChassis: (lang: AppLang) => void;
  onDeactivateAll: () => void;
  onLangChanged: (lang: AppLang) => void;
  onFineTunerActivated?: () => void;
  onSelectDiscoveredEgg?: (egg: EngineEasterEgg) => void;
}

export interface LauncherController {
  showLauncher(): void;
  enterPowertrainMode(mode: LaunchableMode): void;
  launchSteamMode(): void;
  launchJetMode(): void;
  launchChassisGarage(): void;
  setAppLang(lang: AppLang): void;
  setSettingsOpen(isOpen: boolean): void;
}

export function createLauncherController(hooks: LauncherHooks): LauncherController {
  const screenLauncher = document.getElementById('launcher-screen') as HTMLElement | null;
  const shellIce = document.getElementById('app-ice') as HTMLElement | null;
  const shellEv = document.getElementById('app-ev') as HTMLElement | null;
  const shellTrack = document.getElementById('app-track') as HTMLElement | null;
  const shellSteam = document.getElementById('app-steam') as HTMLElement | null;
  const shellJet = document.getElementById('app-jet') as HTMLElement | null;
  const shellChassis = document.getElementById('app-chassis') as HTMLElement | null;
  const btnIce = document.getElementById('btn-launch-ice');
  const btnHybrid = document.getElementById('btn-launch-hybrid');
  const btnElectric = document.getElementById('btn-launch-electric');
  const btnTrack = document.getElementById('btn-launch-track');
  const launchOverlay = document.getElementById('launch-transition-overlay') as HTMLElement | null;
  const launchOverlayTitle = document.getElementById('launch-overlay-title');
  const launchOverlayStatus = document.getElementById('launch-overlay-status');
  const launcherCards = [btnIce, btnHybrid, btnElectric, btnTrack].filter(
    (el): el is HTMLElement => el !== null
  );

  const settingsBackdrop = document.getElementById('settings-backdrop') as HTMLElement | null;
  const btnLauncherSettings = document.getElementById('btn-launcher-settings');
  const btnIceSettings = document.getElementById('btn-ice-settings');
  const btnEvSettings = document.getElementById('ev-btn-settings');
  const btnTrackSettings = document.getElementById('track-btn-settings');
  const btnSteamSettings = document.getElementById('btn-steam-settings');
  const btnJetSettings = document.getElementById('btn-jet-settings');
  const btnChassisSettings = document.getElementById('chassis-btn-settings');
  const btnSettingsClose = document.getElementById('btn-settings-close');
  const btnSettingsLang = document.getElementById('settings-btn-lang-toggle');
  const btnSettingsSound = document.getElementById('settings-btn-sound-toggle');
  const rangeSettingsSound = document.getElementById(
    'settings-sound-range'
  ) as HTMLInputElement | null;
  const btnSettingsBg = document.getElementById('settings-btn-bg-toggle');
  const inputGarageRgb = document.getElementById('settings-input-garage-rgb') as HTMLInputElement | null;
  const btnGaragePeek = document.getElementById('settings-btn-garage-peek') as HTMLButtonElement | null;
  const btnGarageRgbReset = document.getElementById('settings-btn-garage-rgb-reset');
  const rangeExposure = document.getElementById('settings-exposure-range') as HTMLInputElement | null;
  const btnSettingsPerf = document.getElementById('settings-btn-perf-toggle');
  const btnSettingsCad = document.getElementById('settings-btn-cad-toggle');
  const settingsCadWarning = document.getElementById('settings-cad-warning') as HTMLElement | null;
  const btnSettingsCadConfirm = document.getElementById('settings-cad-confirm');
  const btnSettingsCadCancel = document.getElementById('settings-cad-cancel');
  const settingsTriggers = [
    btnLauncherSettings,
    btnIceSettings,
    btnEvSettings,
    btnTrackSettings,
    btnSteamSettings,
    btnJetSettings,
    btnChassisSettings,
  ];
  const chassisTransferOverlay = document.getElementById('chassis-transfer-overlay') as HTMLElement | null;
  let chassisTransferRaf: number | null = null;
  let chassisTransferFadeTimer: ReturnType<typeof setTimeout> | null = null;
  const guideModal = createGuideModal({ closeSettings: () => setSettingsOpen(false) });

  let launchTransitionTimer: ReturnType<typeof setTimeout> | null = null;
  let shellEnterTimer: ReturnType<typeof setTimeout> | null = null;
  let overlayFadeTimer: ReturnType<typeof setTimeout> | null = null;
  let overlayDelayTimer: ReturnType<typeof setTimeout> | null = null;
  let launcherEnterTimer: ReturnType<typeof setTimeout> | null = null;
  let isLaunchingMode = false;
  let isPeekingGarage = false;

  function syncGaragePeekUI() {
    const canPeek = appState.activePowertrainMode !== 'launcher';
    if (!canPeek && isPeekingGarage) {
      isPeekingGarage = false;
    }
    if (settingsBackdrop) {
      settingsBackdrop.classList.toggle('is-peeking-garage', isPeekingGarage);
    }
    if (document.body) {
      document.body.classList.toggle('garage-peek-active', isPeekingGarage);
    }
    const lang: AppLang = appState.appLang === 'en' ? 'en' : 'pt';
    const t = LAUNCHER_I18N[lang] || LAUNCHER_I18N.pt;
    const sub = document.getElementById('settings-modal-subtitle');
    if (sub) {
      sub.textContent = isPeekingGarage ? t.settingsGaragePeekSubtitle : t.settingsSubtitle;
    }
    if (btnGaragePeek) {
      btnGaragePeek.hidden = !canPeek;
      btnGaragePeek.classList.toggle('ativo', isPeekingGarage);
      btnGaragePeek.setAttribute('aria-pressed', isPeekingGarage ? 'true' : 'false');
      btnGaragePeek.textContent = isPeekingGarage
        ? t.settingsGaragePeekBack
        : t.settingsGaragePeekBtn;
    }
  }

  function setGaragePeek(next: boolean) {
    const allow = Boolean(next) && appState.activePowertrainMode !== 'launcher';
    isPeekingGarage = allow;
    if (allow && !appState.isStudioBgEnabled()) {
      appState.setStudioBgEnabled(true);
    }
    syncGaragePeekUI();
  }

  function triggerLauncherEntrance() {
    if (!screenLauncher) return;
    if (launcherEnterTimer) clearTimeout(launcherEnterTimer);
    screenLauncher.classList.remove('is-entering-launcher');
    void screenLauncher.offsetWidth;
    screenLauncher.classList.add('is-entering-launcher');
    launcherEnterTimer = setTimeout(() => {
      launcherEnterTimer = null;
      screenLauncher?.classList.remove('is-entering-launcher');
    }, 650);
  }
  triggerLauncherEntrance();

  const settingsEggsRow = document.getElementById('settings-eggs-row') as HTMLElement | null;
  const settingsEggsCount = document.getElementById('settings-eggs-count');
  const settingsEggsWhisper = document.getElementById('settings-eggs-whisper');
  const settingsEggsList = document.getElementById('settings-eggs-list');

  function createSecretCardButton(opts: {
    titleText: string;
    primaryText: string;
    secondaryText: string;
    extraClass?: string;
    onClick: () => void;
  }): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = opts.extraClass ? `settings-egg-item ${opts.extraClass}` : 'settings-egg-item';

    const title = document.createElement('span');
    title.className = 'settings-egg-title';
    title.textContent = opts.titleText;

    const car = document.createElement('span');
    car.className = 'settings-egg-car';
    car.textContent = opts.primaryText;

    const eng = document.createElement('span');
    eng.className = 'settings-egg-engine';
    eng.textContent = opts.secondaryText;

    btn.append(title, car, eng);
    btn.addEventListener('click', opts.onClick);
    return btn;
  }

  function renderSettingsEasterEggs() {
    const lang: AppLang = appState.appLang === 'en' ? 'en' : 'pt';
    const t = LAUNCHER_I18N[lang] || LAUNCHER_I18N.pt;
    const discoveredIds = getDiscoveredEasterEggIds();
    const discoveredModes = getDiscoveredSecretModes();
    const total = ENGINE_EASTER_EGGS.length + SECRET_WORKSPACES.length;
    const foundEggs = ENGINE_EASTER_EGGS.filter((e) => discoveredIds.includes(e.id));
    const foundModes = SECRET_WORKSPACES.filter((m) => discoveredModes.includes(m.id));

    const launcherSub = document.getElementById('launcher-subtitle');
    if (launcherSub) {
      const subClue = getRotatingClue(1);
      launcherSub.title = subClue ? `“${lang === 'en' ? subClue.clueEn : subClue.cluePt}”` : '';
    }

    if (settingsEggsRow) {
      settingsEggsRow.hidden = foundEggs.length === 0 && foundModes.length === 0;
    }
    if (settingsEggsCount) {
      settingsEggsCount.textContent = `${foundEggs.length + foundModes.length} / ${total}`;
    }
    const remaining = ENGINE_EASTER_EGGS.filter((e) => !discoveredIds.includes(e.id));
    if (settingsEggsWhisper) {
      if (remaining.length === 0) {
        settingsEggsWhisper.textContent = t.settingsEggsAllDone;
      } else {
        const clueObj = getRotatingClue(new Date().getMinutes());
        const clue = clueObj ? (lang === 'en' ? clueObj.clueEn : clueObj.cluePt) : '';
        settingsEggsWhisper.textContent = clue ? `“${clue}”` : '';
      }
    }
    if (settingsEggsList) {
      settingsEggsList.innerHTML = '';
      for (const modeEntry of foundModes) {
        const icon = modeEntry.id === 'steam' ? '🚂' : '🔥';
        settingsEggsList.appendChild(
          createSecretCardButton({
            titleText: `${icon} ${modeEntry.triggerLabel}`,
            primaryText: lang === 'en' ? modeEntry.nameEn : modeEntry.namePt,
            secondaryText: lang === 'en' ? modeEntry.detailEn : modeEntry.detailPt,
            extraClass: `is-mode-${modeEntry.id}`,
            onClick: () => {
              if (modeEntry.id === 'steam') {
                markSecretModeDiscovered('steam');
                launchWithAnimation('steam', null);
              } else {
                markSecretModeDiscovered('jet');
                launchWithAnimation('jet', null);
              }
            },
          })
        );
      }
      for (const egg of foundEggs) {
        settingsEggsList.appendChild(
          createSecretCardButton({
            titleText: `🏆 ${egg.triggerLabel}`,
            primaryText: egg.carName,
            secondaryText: egg.engineCode,
            onClick: () => {
              setSettingsOpen(false);
              hooks.onSelectDiscoveredEgg?.(egg);
            },
          })
        );
      }
    }
  }

  function setSettingsOpen(isOpen: boolean) {
    if (isOpen) {
      renderSettingsEasterEggs();
    } else {
      if (settingsCadWarning) settingsCadWarning.hidden = true;
      setGaragePeek(false);
    }
    if (settingsBackdrop) settingsBackdrop.hidden = !isOpen;
    syncGaragePeekUI();
    settingsTriggers.forEach((btn) => {
      if (!btn) return;
      btn.classList.toggle('ativo', Boolean(isOpen));
      btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });
  }

  function applyLauncherLang(lang: AppLang) {
    const t = LAUNCHER_I18N[lang] || LAUNCHER_I18N.pt;
    const setTxt = (id: string, v: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    setTxt('launcher-title', t.title);
    setTxt('launcher-subtitle', t.subtitle);
    setTxt('launcher-ice-badge', t.iceBadge);
    setTxt('launcher-ice-title', t.iceTitle);
    setTxt('launcher-ice-desc', t.iceDesc);
    setTxt('launcher-ice-cta', t.iceCta);
    setTxt('launcher-hyb-badge', t.hybBadge);
    setTxt('launcher-hyb-title', t.hybTitle);
    setTxt('launcher-hyb-desc', t.hybDesc);
    setTxt('launcher-hyb-cta', t.hybCta);
    setTxt('launcher-ev-badge', t.evBadge);
    setTxt('launcher-ev-title', t.evTitle);
    setTxt('launcher-ev-desc', t.evDesc);
    setTxt('launcher-ev-cta', t.evCta);
    setTxt('launcher-track-badge', t.trackBadge);
    setTxt('launcher-track-title', t.trackTitle);
    setTxt('launcher-track-desc', t.trackDesc);
    setTxt('launcher-track-cta', t.trackCta);
    setTxt('bp-lbl-01', t.bp01);
    setTxt('bp-lbl-02', t.bp02);
    setTxt('bp-lbl-03', t.bp03);
    setTxt('bp-lbl-04', t.bp04);
    setTxt('bp-lbl-05', t.bp05);
    setTxt('bp-lbl-06', t.bp06);
    setTxt('bp-lbl-07', t.bp07);
    setTxt('bp-lbl-08', t.bp08);
    setTxt('bp-lbl-09', t.bp09);
    setTxt('bp-lbl-10', t.bp10);
    setTxt('bp-lbl-11', t.bp11);
    setTxt('bp-lbl-12', t.bp12);
    setTxt('bp-lbl-13', t.bp13);
    setTxt('bp-lbl-14', t.bp14);
    setTxt('bp-lbl-15', t.bp15);
    setTxt('bp-lbl-16', t.bp16);
    setTxt('bp-lbl-17', t.bp17);
    setTxt('launcher-settings-lbl', t.settingsLbl);
    setTxt('ice-settings-lbl', t.settingsLbl);
    setTxt('ev-settings-lbl', t.settingsLbl);
    setTxt('track-settings-lbl', t.settingsLbl);
    setTxt('steam-settings-lbl', t.settingsLbl);
    setTxt('jet-settings-lbl', t.settingsLbl);
    setTxt('chassis-settings-lbl', t.settingsLbl);
    setTxt('settings-modal-title', t.settingsHeading);
    setTxt('settings-modal-subtitle', t.settingsSubtitle);
    setTxt('settings-cat-general', t.settingsCatGeneral);
    setTxt('settings-cat-graphics', t.settingsCatGraphics);
    setTxt('settings-cat-extras', t.settingsCatExtras);
    setTxt('settings-lang-lbl', t.settingsLangLbl);
    setTxt('settings-lang-desc', t.settingsLangDesc);
    setTxt('settings-sound-lbl', t.settingsSoundLbl);
    setTxt('settings-sound-desc', t.settingsSoundDesc);
    setTxt('settings-tach-lbl', t.settingsTachLbl);
    setTxt('settings-tach-desc', t.settingsTachDesc);
    setTxt('settings-tach-digital', t.settingsTachDigital);
    setTxt('settings-tach-analog', t.settingsTachAnalog);
    setTxt('settings-tach-mix', t.settingsTachMix);
    setTxt('settings-bg-lbl', t.settingsBgLbl);
    setTxt('settings-bg-desc', t.settingsBgDesc);
    setTxt('settings-garage-rgb-lbl', t.settingsGarageRgbLbl);
    setTxt('settings-garage-rgb-desc', t.settingsGarageRgbDesc);
    setTxt('settings-btn-garage-rgb-reset', t.settingsGarageRgbReset);
    setTxt('settings-exposure-lbl', t.settingsExposureLbl);
    setTxt('settings-exposure-desc', t.settingsExposureDesc);
    setTxt('settings-exp-dark', t.settingsExpDark);
    setTxt('settings-exp-moody', t.settingsExpMoody);
    setTxt('settings-exp-balanced', t.settingsExpBalanced);
    setTxt('settings-exp-light', t.settingsExpLight);
    setTxt('settings-fps-lbl', t.settingsFpsLbl);
    setTxt('settings-fps-desc', t.settingsFpsDesc);
    syncGaragePeekUI();
    setTxt('settings-perf-lbl', t.settingsPerfLbl);
    setTxt('settings-perf-desc', t.settingsPerfDesc);
    setTxt('settings-cad-lbl', t.settingsCadLbl);
    setTxt('settings-cad-desc', t.settingsCadDesc);
    setTxt('settings-cad-warn-text', t.settingsCadWarn);
    setTxt('settings-cad-confirm', t.settingsCadConfirm);
    setTxt('settings-cad-cancel', t.settingsCadCancel);
    setTxt('settings-guide-lbl', t.settingsGuideLbl);
    setTxt('settings-guide-desc', t.settingsGuideDesc);
    setTxt('settings-btn-guide', t.settingsGuideBtn);
    setTxt('settings-eggs-lbl', t.settingsEggsLbl);
    renderSettingsEasterEggs();
    guideModal.syncLang();

    appState.syncStudioBgUI();
    appState.syncGarageRgbUI();
    appState.syncGarageExposureUI();
    appState.syncFpsCapUI();
    appState.syncPerfUI();
    appState.syncCadRealismUI();
    appState.syncFineTunerUI();
    appState.syncTachometerUI();

    settingsTriggers.forEach((btn) => {
      if (btn) btn.title = t.settingsTitle;
    });
    if (btnSettingsClose) {
      btnSettingsClose.title = t.settingsClose;
      btnSettingsClose.setAttribute('aria-label', t.settingsClose);
    }
    if (btnSettingsLang) {
      btnSettingsLang.textContent = t.langBtn;
      btnSettingsLang.title = t.langTitle;
      btnSettingsLang.classList.toggle('ativo', lang === 'en');
      btnSettingsLang.setAttribute('aria-pressed', lang === 'en' ? 'true' : 'false');
    }
    engineAudio.syncUI();
  }

  function setAppLang(lang: AppLang) {
    const next: AppLang = lang === 'en' ? 'en' : 'pt';
    appState.appLang = next;
    document.documentElement.lang = next;
    applyLauncherLang(next);
    hooks.onLangChanged(next);
    engineAudio.syncUI();
  }

  function resetLauncherTransition() {
    if (launchTransitionTimer) {
      clearTimeout(launchTransitionTimer);
      launchTransitionTimer = null;
    }
    if (overlayFadeTimer) {
      clearTimeout(overlayFadeTimer);
      overlayFadeTimer = null;
    }
    if (overlayDelayTimer) {
      clearTimeout(overlayDelayTimer);
      overlayDelayTimer = null;
    }
    if (launcherEnterTimer) {
      clearTimeout(launcherEnterTimer);
      launcherEnterTimer = null;
    }
    isLaunchingMode = false;
    if (chassisTransferRaf !== null) {
      cancelAnimationFrame(chassisTransferRaf);
      chassisTransferRaf = null;
    }
    if (chassisTransferFadeTimer) {
      clearTimeout(chassisTransferFadeTimer);
      chassisTransferFadeTimer = null;
    }
    if (chassisTransferOverlay) {
      chassisTransferOverlay.classList.remove('is-active', 'is-fading-out');
      chassisTransferOverlay.hidden = true;
    }
    screenLauncher?.classList.remove('is-launching', 'is-entering-launcher');
    launcherCards.forEach((card) => {
      card.classList.remove('is-selected-launch', 'is-dismissed-launch');
    });
    if (launchOverlay) {
      launchOverlay.classList.remove('is-active', 'is-fading-out');
      launchOverlay.hidden = true;
      launchOverlay.removeAttribute('data-mode');
    }
  }

  function revealShellCrossfade(mode: LaunchableMode) {
    const activeShell =
      mode === 'chassis'
        ? shellChassis
        : mode === 'jet'
          ? shellJet
          : mode === 'steam'
            ? shellSteam
            : mode === 'track'
              ? shellTrack
              : mode === 'electric'
                ? shellEv
                : shellIce;
    if (activeShell) {
      if (shellEnterTimer) clearTimeout(shellEnterTimer);
      activeShell.classList.remove('is-entering');
      void activeShell.offsetWidth;
      activeShell.classList.add('is-entering');
      shellEnterTimer = setTimeout(() => {
        activeShell.classList.remove('is-entering');
        shellEnterTimer = null;
      }, 220);
    }
  }

  function enterPowertrainMode(mode: LaunchableMode) {
    if (!['ice', 'hybrid', 'electric', 'track', 'steam', 'jet', 'chassis'].includes(mode)) return;
    setSettingsOpen(false);
    engineAudio.silence();
    hooks.onDeactivateAll();
    if (mode === 'ice' || mode === 'hybrid' || mode === 'electric' || mode === 'track') {
      appState.lastEngineOriginMode = mode;
    }
    appState.activePowertrainMode = mode;
    if (screenLauncher) screenLauncher.hidden = true;
    if (mode === 'chassis') {
      if (shellIce) shellIce.hidden = true;
      if (shellEv) shellEv.hidden = true;
      if (shellTrack) shellTrack.hidden = true;
      if (shellSteam) shellSteam.hidden = true;
      if (shellJet) shellJet.hidden = true;
      if (shellChassis) shellChassis.hidden = false;
      hooks.onEnterChassis(appState.appLang);
    } else if (mode === 'jet') {
      if (shellIce) shellIce.hidden = true;
      if (shellEv) shellEv.hidden = true;
      if (shellTrack) shellTrack.hidden = true;
      if (shellSteam) shellSteam.hidden = true;
      if (shellChassis) shellChassis.hidden = true;
      if (shellJet) shellJet.hidden = false;
      hooks.onEnterJet(appState.appLang);
    } else if (mode === 'steam') {
      if (shellIce) shellIce.hidden = true;
      if (shellEv) shellEv.hidden = true;
      if (shellTrack) shellTrack.hidden = true;
      if (shellJet) shellJet.hidden = true;
      if (shellChassis) shellChassis.hidden = true;
      if (shellSteam) shellSteam.hidden = false;
      hooks.onEnterSteam(appState.appLang);
    } else if (mode === 'track') {
      if (shellIce) shellIce.hidden = true;
      if (shellEv) shellEv.hidden = true;
      if (shellSteam) shellSteam.hidden = true;
      if (shellJet) shellJet.hidden = true;
      if (shellChassis) shellChassis.hidden = true;
      if (shellTrack) shellTrack.hidden = false;
      hooks.onEnterTrack(appState.appLang);
    } else if (mode === 'electric') {
      if (shellIce) shellIce.hidden = true;
      if (shellTrack) shellTrack.hidden = true;
      if (shellSteam) shellSteam.hidden = true;
      if (shellJet) shellJet.hidden = true;
      if (shellChassis) shellChassis.hidden = true;
      if (shellEv) shellEv.hidden = false;
      hooks.onEnterEv(appState.appLang);
    } else {
      if (shellEv) shellEv.hidden = true;
      if (shellTrack) shellTrack.hidden = true;
      if (shellSteam) shellSteam.hidden = true;
      if (shellJet) shellJet.hidden = true;
      if (shellChassis) shellChassis.hidden = true;
      if (shellIce) shellIce.hidden = false;
      hooks.onEnterIce(mode === 'hybrid', appState.appLang);
    }
    revealShellCrossfade(mode);
  }

  function launchChassisGarage() {
    if (isLaunchingMode || appState.activePowertrainMode === 'chassis') return;
    isLaunchingMode = true;
    setSettingsOpen(false);
    engineAudio.silence();

    const cur = appState.activePowertrainMode;
    if (cur === 'ice' || cur === 'hybrid' || cur === 'electric' || cur === 'track') {
      appState.lastEngineOriginMode = cur;
    }

    const isEn = appState.appLang === 'en';
    const kickerEl = document.getElementById('chassis-transfer-kicker');
    const titleEl = document.getElementById('chassis-transfer-title');
    const skipBtn = document.getElementById('chassis-transfer-skip') as HTMLButtonElement | null;
    const barFill = document.getElementById('chassis-transfer-bar-fill') as HTMLElement | null;
    const timerEl = document.getElementById('chassis-transfer-timer');
    const statusEl = document.getElementById('chassis-transfer-status');

    const statusLines = isEn
      ? [
          'Securing powertrain mounts & telemetry harness...',
          'In transit to Dyno Bay 01 — scanning chassis geometry...',
          'Braking into dyno bay — unlocking roller pit & doors...',
          'Dyno Bay 01 unlocked — entering Chassis & Dynamics Garage.',
        ]
      : [
          'A fixar apoios do motor e cablagem de telemetria...',
          'Em trânsito para a Baia 01 — a analisar geometria do chassis...',
          'A travar na entrada da baia — a abrir portão e fosso 4WD...',
          'Baia 01 pronta — a entrar na Garagem de Chassis & Dinâmica.',
        ];

    if (kickerEl) {
      kickerEl.textContent = isEn ? 'GARAGE TRANSFER · CHASSIS' : 'NOVA GARAGEM · CHASSIS';
    }
    if (titleEl) {
      titleEl.textContent = isEn ? 'CHASSIS & DYNAMICS GARAGE' : 'GARAGEM DE CHASSIS & DINÂMICA';
    }
    if (skipBtn) {
      skipBtn.textContent = isEn ? 'Skip ⏭' : 'Saltar ⏭';
    }

    const vanMover = document.getElementById('chassis-van-mover') as HTMLElement | null;
    const vanBody = document.getElementById('chassis-van-body') as SVGGElement | null;
    const brakeGlow = document.getElementById('chassis-brake-glow');
    const wheelEls = [
      document.getElementById('chassis-wheel-rear'),
      document.getElementById('chassis-wheel-front'),
    ];
    const farEl = document.getElementById('chassis-bg-far') as HTMLElement | null;
    const midEl = document.getElementById('chassis-bg-mid') as HTMLElement | null;
    const railsEl = document.getElementById('chassis-bg-rails') as HTMLElement | null;
    const dashesEl = document.getElementById('chassis-road-dashes') as HTMLElement | null;
    const speedLinesEl = document.getElementById('chassis-speed-lines') as HTMLElement | null;
    const bumpEls = [
      document.getElementById('chassis-bump-0') as HTMLElement | null,
      document.getElementById('chassis-bump-1') as HTMLElement | null,
    ];
    const portalEl = document.getElementById('chassis-garage-portal') as HTMLElement | null;
    const portalDoorEl = document.getElementById('chassis-portal-door') as HTMLElement | null;
    const fxCanvas = document.getElementById('chassis-transfer-fx') as HTMLCanvasElement | null;

    if (vanMover) vanMover.style.transform = 'translateX(-220px)';
    if (vanBody) vanBody.style.transform = '';
    if (brakeGlow) brakeGlow.classList.remove('is-braking');
    for (const bEl of bumpEls) {
      if (bEl) bEl.style.opacity = '0';
    }
    if (portalEl) {
      portalEl.classList.remove('is-arriving', 'is-open');
      portalEl.style.transform = 'translateX(36px)';
    }
    if (portalDoorEl) portalDoorEl.style.transform = 'translateY(0%)';
    if (barFill) barFill.style.width = '0%';
    if (timerEl) timerEl.textContent = '5.0s';
    if (statusEl) statusEl.textContent = statusLines[0];

    if (chassisTransferOverlay) {
      chassisTransferOverlay.hidden = false;
      chassisTransferOverlay.classList.remove('is-fading-out');
      void chassisTransferOverlay.offsetWidth;
      chassisTransferOverlay.classList.add('is-active');
    }

    // Setup lightweight 2D particle canvas for exhaust smoke, road sparks & wind mist
    let fxCtx: CanvasRenderingContext2D | null = null;
    let fxW = 580;
    let fxH = 152;
    if (fxCanvas) {
      const stageRect = fxCanvas.parentElement?.getBoundingClientRect();
      fxW = Math.max(280, Math.round(stageRect?.width || 580));
      fxH = Math.max(120, Math.round(stageRect?.height || 152));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      fxCanvas.width = Math.round(fxW * dpr);
      fxCanvas.height = Math.round(fxH * dpr);
      fxCtx = fxCanvas.getContext('2d');
      if (fxCtx) fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    interface TransferParticle {
      kind: 'smoke' | 'spark' | 'dust';
      x: number;
      y: number;
      vx: number;
      vy: number;
      age: number;
      maxAge: number;
      r0: number;
      r1: number;
      alpha: number;
    }
    const particles: TransferParticle[] = [];
    let smokeAccum = 0;
    let sparkAccum = 0;

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const DURATION_MS = reduceMotion ? 650 : 5000;

    const prepPromise = Promise.resolve(hooks.onPrepareMode?.('chassis'));
    const startMs = performance.now();
    let lastMs = startMs;
    let finished = false;
    let wheelDeg = 0;
    let bgScrollPx = 0;

    // Localized road bump events (in normalized progress frac): front axle hits, then rear axle ~0.06 later.
    // Outside these brief damped impulses, the van glides smoothly on flat asphalt.
    const bumpEvents = [
      { frontFrac: 0.29, rearFrac: 0.35, amp: 3.4 },
      { frontFrac: 0.56, rearFrac: 0.62, amp: 2.9 },
      { frontFrac: 0.81, rearFrac: 0.86, amp: 1.6 }, // subtle dyno bay entrance threshold
    ];

    const evalDampedImpulse = (elapsedFrac: number, triggerFrac: number, amp: number): number => {
      const dtS = ((elapsedFrac - triggerFrac) * DURATION_MS) / 1000;
      if (dtS < 0 || dtS > 0.42) return 0;
      return -amp * Math.exp(-8.5 * dtS) * Math.sin(24 * dtS);
    };

    const cleanupListeners = () => {
      skipBtn?.removeEventListener('click', onSkip);
      window.removeEventListener('keydown', onKeySkip);
    };

    const finishTransfer = () => {
      if (finished) return;
      finished = true;
      cleanupListeners();
      if (chassisTransferRaf !== null) {
        cancelAnimationFrame(chassisTransferRaf);
        chassisTransferRaf = null;
      }
      if (barFill) barFill.style.width = '100%';
      if (timerEl) timerEl.textContent = '0.0s';
      void prepPromise.then(() => {
        enterPowertrainMode('chassis');
        isLaunchingMode = false;
        if (chassisTransferOverlay) {
          chassisTransferOverlay.classList.remove('is-active');
          chassisTransferOverlay.classList.add('is-fading-out');
          if (chassisTransferFadeTimer) clearTimeout(chassisTransferFadeTimer);
          chassisTransferFadeTimer = setTimeout(() => {
            chassisTransferFadeTimer = null;
            if (chassisTransferOverlay) {
              chassisTransferOverlay.classList.remove('is-fading-out');
              chassisTransferOverlay.hidden = true;
            }
          }, 280);
        }
      });
    };

    const onSkip = () => finishTransfer();
    const onKeySkip = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        finishTransfer();
      }
    };
    skipBtn?.addEventListener('click', onSkip);
    window.addEventListener('keydown', onKeySkip);

    const smooth01 = (t: number) => {
      const x = Math.max(0, Math.min(1, t));
      return x * x * (3 - 2 * x);
    };

    const tick = (now: number) => {
      if (finished) return;
      const elapsed = Math.max(0, now - startMs);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) * 0.001));
      lastMs = now;
      const frac = Math.min(1, elapsed / DURATION_MS);

      // 3-phase speed profile: Launch (0-20%) -> Smooth Cruise (20-72%) -> Brake into Bay (72-100%)
      let speedKmh = 0;
      let pitchDeg = 0;
      let braking = false;
      if (frac < 0.20) {
        const u = smooth01(frac / 0.20);
        speedKmh = 86 * u;
        pitchDeg = -1.4 * Math.sin(u * Math.PI); // subtle rear squat on launch
      } else if (frac < 0.72) {
        const u = (frac - 0.20) / 0.52;
        speedKmh = 86 + Math.sin(u * Math.PI) * 5;
        pitchDeg = 0; // dead-smooth flat highway cruise
      } else {
        const u = smooth01((frac - 0.72) / 0.28);
        speedKmh = 86 * (1 - u);
        braking = speedKmh > 6;
        pitchDeg = 1.9 * Math.sin(u * Math.PI); // smooth nose-dive under braking
      }

      // Localized suspension bumps ONLY when rolling over specific road joints / bay threshold
      let bumpY = 0;
      for (const b of bumpEvents) {
        const fHit = evalDampedImpulse(frac, b.frontFrac, b.amp);
        const rHit = evalDampedImpulse(frac, b.rearFrac, b.amp * 0.85);
        bumpY += fHit + rHit;
        pitchDeg += fHit * 0.42 - rHit * 0.36;
      }

      const speedNorm = speedKmh / 92;

      // Van screen X: enters smoothly from left, cruises near center, pulls into DYNO 01 bay on right
      const roadW = vanMover?.parentElement?.clientWidth || fxW;
      const startX = -210;
      const cruiseX = Math.max(36, roadW * 0.24);
      const bayStopX = Math.max(cruiseX + 60, roadW - 216);
      let truckX: number;
      if (frac < 0.22) {
        const u = smooth01(frac / 0.22);
        truckX = startX + (cruiseX - startX) * u;
      } else if (frac < 0.70) {
        const u = (frac - 0.22) / 0.48;
        truckX = cruiseX + (bayStopX - cruiseX) * 0.26 * u;
      } else {
        const u = smooth01((frac - 0.70) / 0.30);
        const midX = cruiseX + (bayStopX - cruiseX) * 0.26;
        truckX = midX + (bayStopX - midX) * u;
      }

      if (vanMover) {
        vanMover.style.transform = `translateX(${truckX.toFixed(1)}px)`;
      }
      if (vanBody) {
        vanBody.style.transform = `translateY(${bumpY.toFixed(2)}px) rotate(${pitchDeg.toFixed(2)}deg)`;
      }
      if (brakeGlow) {
        brakeGlow.classList.toggle('is-braking', braking);
      }

      // Position the 2 visible asphalt bumps so they pass directly under the front & rear tires at trigger times
      const frontTireX = truckX + 151;
      for (let bi = 0; bi < 2; bi++) {
        const bEl = bumpEls[bi];
        if (!bEl) continue;
        const bEvt = bumpEvents[bi];
        const dtS = ((frac - bEvt.frontFrac) * DURATION_MS) / 1000;
        const bx = frontTireX - dtS * 310;
        if (bx > -30 && bx < roadW + 30) {
          bEl.style.opacity = '1';
          bEl.style.transform = `translateX(${bx.toFixed(1)}px)`;
        } else {
          bEl.style.opacity = '0';
        }
      }

      // Spin both alloy wheels proportionally to velocity
      wheelDeg = (wheelDeg + speedNorm * 980 * dt) % 360;
      for (const wEl of wheelEls) {
        if (wEl) wEl.style.transform = `rotate(${wheelDeg.toFixed(1)}deg)`;
      }

      // 3-layer parallax scenery scroll driven by actual van velocity
      bgScrollPx += speedNorm * 320 * dt;
      if (dashesEl) {
        dashesEl.style.transform = `translateX(-${(bgScrollPx % 56).toFixed(1)}px)`;
      }
      if (railsEl) {
        railsEl.style.transform = `translateX(-${((bgScrollPx * 0.92) % 48).toFixed(1)}px)`;
      }
      if (midEl) {
        midEl.style.transform = `translateX(-${((bgScrollPx * 0.52) % 560).toFixed(1)}px)`;
      }
      if (farEl) {
        farEl.style.transform = `translateX(-${((bgScrollPx * 0.14) % 480).toFixed(1)}px)`;
      }
      if (speedLinesEl) {
        speedLinesEl.style.opacity = (Math.max(0, speedNorm - 0.25) * 0.85).toFixed(2);
      }

      // Garage portal slides in & lifts segmented door during final approach
      if (portalEl) {
        const approachU = smooth01((frac - 0.56) / 0.28);
        portalEl.style.transform = `translateX(${((1 - approachU) * 38).toFixed(1)}px)`;
        portalEl.classList.toggle('is-arriving', frac > 0.62);
        portalEl.classList.toggle('is-open', frac > 0.76);
      }
      if (portalDoorEl) {
        const doorOpen = smooth01((frac - 0.66) / 0.24);
        portalDoorEl.style.transform = `translateY(-${(doorOpen * 92).toFixed(1)}%)`;
      }

      // Update 2D Canvas particles (van rear exhaust smoke + braking sparks + tire road mist)
      if (fxCtx) {
        const exhaustX = truckX + 12;
        const exhaustY = fxH - 42;
        smokeAccum += dt * (7 + speedNorm * 18);
        while (smokeAccum >= 1) {
          smokeAccum -= 1;
          particles.push({
            kind: 'smoke',
            x: exhaustX + (Math.random() - 0.5) * 3,
            y: exhaustY + (Math.random() - 0.5) * 3,
            vx: -42 - speedNorm * 95 - Math.random() * 22,
            vy: -8 - Math.random() * 14,
            age: 0,
            maxAge: 0.52 + Math.random() * 0.36,
            r0: 3.2,
            r1: 14 + Math.random() * 6,
            alpha: 0.20 + (frac < 0.22 ? 0.18 : 0.06),
          });
        }
        sparkAccum += dt * (braking ? 22 : speedNorm > 0.45 ? 8 : 0);
        while (sparkAccum >= 1) {
          sparkAccum -= 1;
          const isSpark = braking;
          particles.push({
            kind: isSpark ? 'spark' : 'dust',
            x: truckX + (braking ? 52 + Math.random() * 98 : 48 + Math.random() * 14),
            y: fxH - 25 - Math.random() * 4,
            vx: -65 - speedNorm * 150 - Math.random() * 40,
            vy: isSpark ? -16 - Math.random() * 28 : -4 - Math.random() * 8,
            age: 0,
            maxAge: isSpark ? 0.22 + Math.random() * 0.18 : 0.34 + Math.random() * 0.22,
            r0: isSpark ? 1.7 : 2.0,
            r1: isSpark ? 0.6 : 5.2,
            alpha: isSpark ? 0.88 : 0.24,
          });
        }

        fxCtx.clearRect(0, 0, fxW, fxH);
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.age += dt;
          if (p.age >= p.maxAge) {
            particles.splice(i, 1);
            continue;
          }
          const u = p.age / p.maxAge;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.kind === 'smoke') {
            p.vx *= Math.exp(-2.2 * dt);
            p.vy -= 14 * dt;
            const r = p.r0 + (p.r1 - p.r0) * Math.pow(u, 0.75);
            const a = p.alpha * Math.min(1, u / 0.18) * (1 - u);
            const grad = fxCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
            grad.addColorStop(0, `rgba(148, 163, 184, ${a.toFixed(3)})`);
            grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
            fxCtx.fillStyle = grad;
            fxCtx.beginPath();
            fxCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
            fxCtx.fill();
          } else if (p.kind === 'spark') {
            p.vy += 120 * dt;
            const a = p.alpha * (1 - u);
            fxCtx.strokeStyle = `rgba(251, 191, 36, ${a.toFixed(3)})`;
            fxCtx.lineWidth = 1.6;
            fxCtx.beginPath();
            fxCtx.moveTo(p.x, p.y);
            fxCtx.lineTo(p.x - p.vx * 0.022, p.y - p.vy * 0.022);
            fxCtx.stroke();
          } else {
            const r = p.r0 + (p.r1 - p.r0) * u;
            const a = p.alpha * (1 - u);
            fxCtx.fillStyle = `rgba(56, 189, 248, ${a.toFixed(3)})`;
            fxCtx.beginPath();
            fxCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
            fxCtx.fill();
          }
        }
      }

      // Telemetry HUD updates: progress bar, countdown timer & status line
      if (barFill) barFill.style.width = `${(frac * 100).toFixed(1)}%`;
      if (timerEl) {
        const remS = Math.max(0, (DURATION_MS - elapsed) / 1000);
        timerEl.textContent = `${remS.toFixed(1)}s`;
      }

      const activeStage = frac < 0.24 ? 0 : frac < 0.56 ? 1 : frac < 0.84 ? 2 : 3;
      if (statusEl) {
        statusEl.textContent = statusLines[activeStage];
      }

      if (elapsed < DURATION_MS) {
        chassisTransferRaf = requestAnimationFrame(tick);
      } else {
        finishTransfer();
      }
    };

    chassisTransferRaf = requestAnimationFrame(tick);
  }

  function launchWithAnimation(mode: LaunchableMode, selectedCard: HTMLElement | null) {
    if (
      isLaunchingMode ||
      (mode !== 'ice' &&
        mode !== 'hybrid' &&
        mode !== 'electric' &&
        mode !== 'track' &&
        mode !== 'steam' &&
        mode !== 'jet')
    ) {
      return;
    }
    isLaunchingMode = true;
    setSettingsOpen(false);

    const t = LAUNCHER_I18N[appState.appLang] || LAUNCHER_I18N.pt;
    const st = STEAM_I18N[appState.appLang] || STEAM_I18N.pt;
    const jt = JET_I18N[appState.appLang] || JET_I18N.pt;
    const modeMeta = {
      ice: { title: t.iceTitle, status: t.launchStatusIce },
      hybrid: { title: t.hybTitle, status: t.launchStatusHybrid },
      electric: { title: t.evTitle, status: t.launchStatusElectric },
      track: { title: t.trackTitle, status: t.launchStatusTrack },
      steam: { title: st.launchTitleSteam, status: st.launchStatusSteam },
      jet: { title: jt.launchTitleJet, status: jt.launchStatusJet },
    }[mode];

    if (mode === 'steam') {
      engineAudio.playSteamWhistle();
      screenLauncher?.classList.add('is-launching');
    } else if (mode === 'jet') {
      engineAudio.playJetIgnitionCue();
      screenLauncher?.classList.add('is-launching');
    } else {
      if (mode === 'track') {
        engineAudio.playLauncherCue(mode);
      }
      screenLauncher?.classList.add('is-launching');
      launcherCards.forEach((card) => {
        if (card === selectedCard) {
          card.classList.add('is-selected-launch');
          card.classList.remove('is-dismissed-launch');
        } else {
          card.classList.add('is-dismissed-launch');
          card.classList.remove('is-selected-launch');
        }
      });
    }

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const overlayDelayMs = reduceMotion || !selectedCard ? 0 : 145;

    if (launchOverlay) {
      launchOverlay.setAttribute('data-mode', mode);
      if (launchOverlayTitle && modeMeta) launchOverlayTitle.textContent = modeMeta.title;
      if (launchOverlayStatus && modeMeta) launchOverlayStatus.textContent = modeMeta.status;
      launchOverlay.hidden = false;
      launchOverlay.classList.remove('is-active', 'is-fading-out');
      void launchOverlay.offsetWidth;
      if (overlayDelayTimer) clearTimeout(overlayDelayTimer);
      if (overlayDelayMs > 0) {
        overlayDelayTimer = setTimeout(() => {
          overlayDelayTimer = null;
          if (launchOverlay && isLaunchingMode) launchOverlay.classList.add('is-active');
        }, overlayDelayMs);
      } else {
        requestAnimationFrame(() => {
          if (launchOverlay && isLaunchingMode) launchOverlay.classList.add('is-active');
        });
      }
    }

    const durationMs = reduceMotion ? 120 : mode === 'steam' || mode === 'jet' ? 1150 : 1140;
    const prepPromise = Promise.resolve(hooks.onPrepareMode?.(mode));

    launchTransitionTimer = setTimeout(() => {
      launchTransitionTimer = null;
      void prepPromise.then(() => {
        enterPowertrainMode(mode);
        isLaunchingMode = false;
        screenLauncher?.classList.remove('is-launching');
        launcherCards.forEach((card) => {
          card.classList.remove('is-selected-launch', 'is-dismissed-launch');
        });
        if (launchOverlay) {
          launchOverlay.classList.remove('is-active');
          launchOverlay.classList.add('is-fading-out');
          if (overlayFadeTimer) clearTimeout(overlayFadeTimer);
          overlayFadeTimer = setTimeout(() => {
            overlayFadeTimer = null;
            if (launchOverlay) {
              launchOverlay.classList.remove('is-fading-out');
              launchOverlay.hidden = true;
              launchOverlay.removeAttribute('data-mode');
            }
          }, reduceMotion ? 40 : 200);
        }
      });
    }, durationMs);
  }

  function showLauncher() {
    resetLauncherTransition();
    setSettingsOpen(false);
    engineAudio.silence();
    hooks.onDeactivateAll();
    appState.activePowertrainMode = 'launcher';
    if (shellIce) {
      shellIce.classList.remove('is-entering');
      shellIce.hidden = true;
    }
    if (shellEv) {
      shellEv.classList.remove('is-entering');
      shellEv.hidden = true;
    }
    if (shellTrack) {
      shellTrack.classList.remove('is-entering');
      shellTrack.hidden = true;
    }
    if (shellSteam) {
      shellSteam.classList.remove('is-entering');
      shellSteam.hidden = true;
    }
    if (shellJet) {
      shellJet.classList.remove('is-entering');
      shellJet.hidden = true;
    }
    if (shellChassis) {
      shellChassis.classList.remove('is-entering');
      shellChassis.hidden = true;
    }
    if (screenLauncher) {
      screenLauncher.hidden = false;
      triggerLauncherEntrance();
    }
  }

  const bindCardPrewarm = (btn: HTMLElement | null, mode: LaunchableMode) => {
    if (!btn) return;
    const prewarm = () => void hooks.onPrepareMode?.(mode);
    btn.addEventListener('pointerenter', prewarm, { once: true });
    btn.addEventListener('focus', prewarm, { once: true });
  };
  bindCardPrewarm(btnIce, 'ice');
  bindCardPrewarm(btnHybrid, 'hybrid');
  bindCardPrewarm(btnElectric, 'electric');
  bindCardPrewarm(btnTrack, 'track');

  btnIce?.addEventListener('click', () => {
    appState.setFineTunerEnabled(false);
    launchWithAnimation('ice', btnIce);
  });
  btnHybrid?.addEventListener('click', () => {
    appState.setFineTunerEnabled(false);
    launchWithAnimation('hybrid', btnHybrid);
  });
  btnElectric?.addEventListener('click', () => {
    appState.setFineTunerEnabled(false);
    launchWithAnimation('electric', btnElectric);
  });
  btnTrack?.addEventListener('click', () => {
    appState.setFineTunerEnabled(false);
    launchWithAnimation('track', btnTrack);
  });

  btnSettingsLang?.addEventListener('click', () => {
    setAppLang(appState.appLang === 'pt' ? 'en' : 'pt');
  });
  btnSettingsSound?.addEventListener('click', () => engineAudio.toggleMute());
  document.querySelectorAll<HTMLButtonElement>('[data-settings-tach]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-settings-tach') as TachometerMode | null;
      if (m === 'digital' || m === 'analog' || m === 'mix') {
        appState.setTachometerMode(m);
      }
    });
  });
  btnSettingsBg?.addEventListener('click', () => appState.toggleStudioBg());
  if (inputGarageRgb) {
    const onRgb = () => {
      if (!appState.isStudioBgEnabled()) {
        appState.setStudioBgEnabled(true);
      }
      appState.setGarageRgb(inputGarageRgb.value);
      if (appState.activePowertrainMode !== 'launcher') {
        setGaragePeek(true);
      }
    };
    inputGarageRgb.addEventListener('click', () => {
      // Wait one tick so the OS color popup opens at click coords before docking the bar
      window.setTimeout(() => {
        if (settingsBackdrop && !settingsBackdrop.hidden && appState.activePowertrainMode !== 'launcher') {
          setGaragePeek(true);
        }
      }, 90);
    });
    inputGarageRgb.addEventListener('input', onRgb);
    inputGarageRgb.addEventListener('change', onRgb);
  }
  btnGaragePeek?.addEventListener('click', () => setGaragePeek(!isPeekingGarage));
  btnGarageRgbReset?.addEventListener('click', () => appState.setGarageRgb(''));
  if (rangeExposure) {
    const onExp = () => appState.setGarageExposure(Number(rangeExposure.value));
    rangeExposure.addEventListener('input', onExp);
    rangeExposure.addEventListener('change', onExp);
  }
  document.querySelectorAll<HTMLButtonElement>('[data-settings-fps]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = Number(btn.getAttribute('data-settings-fps'));
      if (v === 30 || v === 60 || v === 120) {
        appState.setFpsCap(v as FpsCap);
      }
    });
  });
  btnSettingsPerf?.addEventListener('click', () => {
    appState.togglePerfMode();
    if (settingsCadWarning) settingsCadWarning.hidden = true;
  });
  btnSettingsCad?.addEventListener('click', () => {
    if (appState.isCadRealismEnabled()) {
      appState.setCadRealismEnabled(false);
      if (settingsCadWarning) settingsCadWarning.hidden = true;
      return;
    }
    if (settingsCadWarning) {
      settingsCadWarning.hidden = !settingsCadWarning.hidden;
    }
  });
  btnSettingsCadConfirm?.addEventListener('click', () => {
    appState.setCadRealismEnabled(true);
    if (settingsCadWarning) settingsCadWarning.hidden = true;
  });
  btnSettingsCadCancel?.addEventListener('click', () => {
    if (settingsCadWarning) settingsCadWarning.hidden = true;
  });

  if (rangeSettingsSound) {
    const onVol = () => engineAudio.setVolume(rangeSettingsSound.value);
    rangeSettingsSound.addEventListener('input', onVol);
    rangeSettingsSound.addEventListener('change', onVol);
  }

  settingsTriggers.forEach((btn) => {
    btn?.addEventListener('click', () =>
      setSettingsOpen(settingsBackdrop ? settingsBackdrop.hidden : true)
    );
  });
  btnSettingsClose?.addEventListener('click', () => setSettingsOpen(false));
  settingsBackdrop?.addEventListener('click', (e) => {
    if (e.target === settingsBackdrop) setSettingsOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !settingsBackdrop || settingsBackdrop.hidden) return;
    if (isPeekingGarage) {
      setGaragePeek(false);
    } else {
      setSettingsOpen(false);
    }
  });

  return {
    showLauncher,
    enterPowertrainMode,
    launchSteamMode: () => {
      markSecretModeDiscovered('steam');
      launchWithAnimation('steam', null);
    },
    launchJetMode: () => {
      markSecretModeDiscovered('jet');
      launchWithAnimation('jet', null);
    },
    launchChassisGarage,
    setAppLang,
    setSettingsOpen,
  };
}
