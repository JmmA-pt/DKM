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
import { appState } from '../state/appState';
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

    if (kickerEl) {
      kickerEl.textContent = isEn ? 'GARAGE TRANSFER · CHASSIS' : 'NOVA GARAGEM · CHASSIS';
    }
    if (titleEl) {
      titleEl.textContent = isEn ? 'CHASSIS & DYNAMICS GARAGE' : 'GARAGEM DE CHASSIS & DINÂMICA';
    }

    const vanMover = document.getElementById('chassis-van-mover') as HTMLElement | null;
    if (vanMover) vanMover.style.transform = 'translateX(-110px)';

    if (chassisTransferOverlay) {
      chassisTransferOverlay.hidden = false;
      chassisTransferOverlay.classList.remove('is-fading-out');
      void chassisTransferOverlay.offsetWidth;
      chassisTransferOverlay.classList.add('is-active');
    }

    const prepPromise = Promise.resolve(hooks.onPrepareMode?.('chassis'));
    const DURATION_MS = 5000;
    const startMs = performance.now();

    const tick = (now: number) => {
      const elapsed = Math.max(0, now - startMs);
      const frac = Math.min(1, elapsed / DURATION_MS);

      if (vanMover) {
        const roadW = vanMover.parentElement?.clientWidth || 500;
        const startX = -150;
        const endX = roadW + 20;
        const curX = startX + (endX - startX) * frac;
        vanMover.style.transform = `translateX(${curX.toFixed(1)}px)`;
      }

      if (elapsed < DURATION_MS) {
        chassisTransferRaf = requestAnimationFrame(tick);
      } else {
        chassisTransferRaf = null;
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
            }, 260);
          }
        });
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
