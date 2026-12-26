import { engineAudio } from '../audio/engineAudio';
import { computeChassisMetrics } from '../physics/chassisPhysics';
import {
  type EngineEasterEgg,
  getContextualClueForEngine,
  getUndiscoveredClueEggs,
  markEasterEggDiscovered,
  matchEngineEasterEgg,
} from '../physics/easterEggs';
import { matchesAfterBurnPhrase } from '../physics/jetPhysics';
import { SECRET_CHASSIS } from '../physics/secretChassis';
import { matchesOldDaysPhrase } from '../physics/steamPhysics';
import { fitChassisToEngine } from '../physics/tubularChassis';
import {
  clampVehicleWeightTonnes,
  computeFineTunerMetrics,
  evaluateFineTunerAi,
  inferIntentFromPrompt,
  MAX_VEHICLE_WEIGHT_T,
  MIN_VEHICLE_WEIGHT_T,
  VEHICLE_ARCHETYPES,
} from '../physics/fineTunerPhysics';
import { appState } from '../state/appState';
import type {
  ChassisConfig,
  AppLang,
  EvConfig,
  FineTunerGoal,
  IceConfig,
  VehicleArchetypeId,
} from '../types/powertrain';

export interface FineTunerAssemblyViewer {
  startAssemblySequence(
    durationMs?: number,
    callbacks?: {
      onProgress?: (progress: number, stage: number) => void;
      onComplete?: () => void;
    }
  ): void;
  stopAssemblySequence(snapCamera?: boolean): void;
}

export interface FineTunerHooks {
  getContext: () => {
    mode: 'launcher' | 'ice' | 'hybrid' | 'electric';
    mountMode?: 'launcher' | 'ice' | 'hybrid' | 'electric' | 'chassis';
    peakPowerKw: number;
    peakTorqueNm: number;
    maxRpm: number;
    iceConfig?: IceConfig;
    evConfig?: EvConfig;
    evEffPct?: number;
    hasRedlineAlert?: boolean;
    isFineTunerPage?: boolean;
    viewer?: FineTunerAssemblyViewer | null;
  };
  switchPowertrain?: (mode: 'ice' | 'hybrid' | 'electric') => void;
  applyIceEasterEgg?: (egg: EngineEasterEgg) => void;
  onEasterEggDiscovered?: () => void;
  onCloseFineTunerPage?: () => void;
  onTriggerSteamMode?: () => void;
  onTriggerJetMode?: () => void;
}

export interface FineTunerController {
  refresh(): void;
  syncLang(lang: AppLang): void;
  onModeVisibilityChange(): void;
  playIntroAnimation(): void;
  stopIntroAnimation(): void;
  loadEasterEgg(egg: EngineEasterEgg): void;
}

const FT_I18N = {
  pt: {
    panelTitle: 'FINE TUNER · IA',
    replay: '▶ 3D Intro',
    replayTitle: 'Repetir animação de montagem 3D',
    skip: 'Saltar Intro',
    introBadge: 'FINE TUNER · SEQUÊNCIA DE MONTAGEM',
    stages: [
      '01 · CAMBOTA & PISTÕES',
      '02 · BLOCO & DISTRIBUIÇÃO',
      '03 · ADMISSÃO, TURBOS & ESCAPE',
      '04 · FINE TUNER CALIBRADO',
    ],
    archetype: 'TIPO DE CARRO',
    goal: 'OBJETIVO / FOCO',
    promptLbl: 'ASSISTENTE IA · PROMPT',
    goals: {
      balanced: 'Equilibrado',
      performance: 'Potência & Pista',
      economy: 'Autonomia Máx.',
      towing: 'Binário & Carga Pesada',
    },
    promptPlaceholder: 'IA: descreve o carro (ex: drift 1.3T, camião 28T econômico...)',
    promptGo: 'Analisar',
    weightLbl: 'PESO (1T–30T)',
    autonomyLbl: 'AUTONOMIA & CONSUMO',
    engWeightLbl: 'PESO DO MOTOR',
    engSizeLbl: 'TAMANHO (C × L × P)',
    dynamicsLbl: 'DINÂMICA & CARGA',
    aiBadge: 'ASSISTENTE IA',
    aiRecLbl: 'O QUE AJUSTAR (RECOMENDAÇÕES):',
    rangePrefix: 'Alcance',
    withBoxPrefix: 'Conjunto c/ caixa',
  },
  en: {
    panelTitle: 'FINE TUNER · AI',
    replay: '▶ 3D Intro',
    replayTitle: 'Replay 3D assembly animation',
    skip: 'Skip Intro',
    introBadge: 'FINE TUNER · ASSEMBLY SEQUENCE',
    stages: [
      '01 · CRANKSHAFT & PISTONS',
      '02 · BLOCK & VALVETRAIN',
      '03 · INDUCTION, TURBOS & EXHAUST',
      '04 · FINE TUNER READY',
    ],
    archetype: 'CAR TYPE',
    goal: 'TARGET GOAL',
    promptLbl: 'AI ADVISOR · PROMPT',
    goals: {
      balanced: 'Balanced',
      performance: 'Max Power & Track',
      economy: 'Max Autonomy',
      towing: 'Heavy Torque & Haulage',
    },
    promptPlaceholder: 'AI: describe your build (e.g. drift 1.3T, 28T eco semi...)',
    promptGo: 'Analyze',
    weightLbl: 'WEIGHT (1T–30T)',
    autonomyLbl: 'AUTONOMY & ECONOMY',
    engWeightLbl: 'ENGINE WEIGHT',
    engSizeLbl: 'ENGINE SIZE (L × W × D)',
    dynamicsLbl: 'DYNAMICS & LOAD',
    aiBadge: 'AI TUNING ADVISOR',
    aiRecLbl: 'RECOMMENDED ADJUSTMENTS:',
    rangePrefix: 'Est. Range',
    withBoxPrefix: 'Full assembly',
  },
} as const;

export function createFineTunerPanel(hooks: FineTunerHooks): FineTunerController {
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

  const panel = byId<HTMLElement>('fine-tuner-panel');
  const bottomContent = byId<HTMLElement>('ft-bottom-content');
  const bottomMountIce = byId<HTMLElement>('ft-bottom-mount-ice');
  const bottomMountEv = byId<HTMLElement>('ft-bottom-mount-ev');
  const bottomMountChassis = byId<HTMLElement>('ft-bottom-mount-chassis');
  const sideMountIce = byId<HTMLElement>('ft-side-mount-ice');
  const sideMountEv = byId<HTMLElement>('ft-side-mount-ev');
  const sideMountChassis = byId<HTMLElement>('ft-side-mount-chassis');
  const introBanner = byId<HTMLElement>('ft-intro-banner');
  const introStage = byId<HTMLElement>('ft-intro-stage');
  const introFill = byId<HTMLElement>('ft-intro-fill');
  const btnIntroSkip = byId<HTMLButtonElement>('ft-intro-skip');

  const btnReplay = byId<HTMLButtonElement>('ft-btn-replay');
  const btnCollapse = byId<HTMLButtonElement>('ft-btn-collapse');
  const btnClose = byId<HTMLButtonElement>('ft-btn-close');
  const modeBtns = ['ice', 'hybrid', 'electric']
    .map((m) => byId<HTMLButtonElement>(`ft-mode-${m}`))
    .filter((b): b is HTMLButtonElement => b !== null);

  const selectArchetype = byId<HTMLSelectElement>('ft-select-archetype');
  const selectGoal = byId<HTMLSelectElement>('ft-select-goal');
  const inputPrompt = byId<HTMLInputElement>('ft-input-prompt');
  const btnPromptGo = byId<HTMLButtonElement>('ft-btn-prompt-go');
  const rangeWeight = byId<HTMLInputElement>('ft-range-weight');
  const inputWeight = byId<HTMLInputElement>('ft-input-weight');
  const weightReadout = byId<HTMLElement>('ft-weight-readout');

  const valAutonomy = byId<HTMLElement>('ft-val-autonomy');
  const subAutonomy = byId<HTMLElement>('ft-sub-autonomy');
  const valEngWeight = byId<HTMLElement>('ft-val-eng-weight');
  const subEngWeight = byId<HTMLElement>('ft-sub-eng-weight');
  const valEngSize = byId<HTMLElement>('ft-val-eng-size');
  const subEngSize = byId<HTMLElement>('ft-sub-eng-size');
  const valDynamics = byId<HTMLElement>('ft-val-dynamics');
  const subDynamics = byId<HTMLElement>('ft-sub-dynamics');

  const aiScore = byId<HTMLElement>('ft-ai-score');
  const aiHeadline = byId<HTMLElement>('ft-ai-headline');
  const aiTips = byId<HTMLElement>('ft-ai-tips');
  const aiRecText = byId<HTMLElement>('ft-ai-rec-text');
  const whisperNote = byId<HTMLElement>('ft-whisper-note');

  let archetypeId: VehicleArchetypeId = 'gt';
  let goal: FineTunerGoal = 'balanced';
  let vehicleWeightTonnes = VEHICLE_ARCHETYPES.gt.defaultWeightT;
  let isIntroPlaying = false;
  let activeIntroViewer: FineTunerAssemblyViewer | null = null;
  let activeEasterEgg: EngineEasterEgg | null = null;
  let pendingSteamMode = false;
  let pendingJetMode = false;
  let promptHintIdx = 0;

  function syncWeightInputs(nextT: number) {
    vehicleWeightTonnes = clampVehicleWeightTonnes(nextT);
    const strVal = vehicleWeightTonnes.toFixed(1);
    if (rangeWeight) rangeWeight.value = strVal;
    if (inputWeight) inputWeight.value = strVal;
    if (weightReadout) {
      const kgStr = Math.round(vehicleWeightTonnes * 1000).toLocaleString();
      weightReadout.textContent = `${strVal} T · ${kgStr} kg`;
    }
  }

  function syncRotatingPromptPlaceholder() {
    if (!inputPrompt) return;
    if (document.activeElement === inputPrompt || inputPrompt.value.trim()) return;
    const lang = appState.appLang === 'en' ? 'en' : 'pt';
    const t = FT_I18N[lang];
    const remaining = getUndiscoveredClueEggs();
    if (!remaining.length || promptHintIdx % 2 === 0) {
      inputPrompt.placeholder = t.promptPlaceholder;
    } else {
      const egg = remaining[Math.floor(promptHintIdx / 2) % remaining.length];
      inputPrompt.placeholder = `“${lang === 'en' ? egg.clueEn : egg.cluePt}”`;
    }
    promptHintIdx++;
  }

  function syncMountTarget(mode: 'launcher' | 'ice' | 'hybrid' | 'electric' | 'chassis') {
    if (mode === 'launcher') return;
    const targetBottom =
      mode === 'chassis'
        ? bottomMountChassis
        : mode === 'electric'
          ? bottomMountEv
          : bottomMountIce;
    if (bottomContent && targetBottom && bottomContent.parentElement !== targetBottom) {
      targetBottom.appendChild(bottomContent);
    }
    const targetSide =
      mode === 'chassis'
        ? sideMountChassis
        : mode === 'electric'
          ? sideMountEv
          : sideMountIce;
    if (panel && targetSide && panel.parentElement !== targetSide) {
      targetSide.appendChild(panel);
    }
  }

  function render() {
    const ctx = hooks.getContext();
    const mountMode = ctx.mountMode || ctx.mode;
    const isChassisHost = mountMode === 'chassis';
    syncMountTarget(mountMode);
    if (btnReplay) {
      btnReplay.hidden = isChassisHost;
    }
    const showBottomFt =
      appState.isFineTunerEnabled() &&
      ctx.mode !== 'launcher' &&
      Boolean(ctx.isFineTunerPage);
    if (bottomContent) {
      bottomContent.hidden = !showBottomFt;
    }
    const showAiPanel =
      appState.isFineTunerEnabled() &&
      ctx.mode !== 'launcher' &&
      Boolean(ctx.isFineTunerPage) &&
      !isIntroPlaying;
    if (panel) {
      panel.hidden = !showAiPanel;
    }
    if (ctx.mode === 'launcher') return;

    const lang = appState.appLang === 'en' ? 'en' : 'pt';
    const t = FT_I18N[lang];
    for (const mb of modeBtns) {
      const mVal = mb.getAttribute('data-ft-mode');
      mb.classList.toggle('ativo', mVal === ctx.mode);
      mb.setAttribute('aria-pressed', mVal === ctx.mode ? 'true' : 'false');
    }
    syncWeightInputs(vehicleWeightTonnes);

    // A tubular chassis grows around the engine; a secret car's own chassis gets the same fit below
    const builtChassis = (cfg: ChassisConfig) =>
      fitChassisToEngine(cfg, ctx.mode === 'electric' ? null : ctx.iceConfig, ctx.mode === 'hybrid');
    const chassisCfg = isChassisHost ? builtChassis(appState.getChassisConfig()) : undefined;
    const chassisMetrics = chassisCfg ? computeChassisMetrics(chassisCfg) : null;
    const metrics = computeFineTunerMetrics({
      mode: ctx.mode as 'ice' | 'hybrid' | 'electric',
      archetypeId,
      // The weight of a secret car already counts its own chassis
      vehicleWeightTonnes:
        chassisCfg && activeEasterEgg
          ? vehicleWeightTonnes -
            computeChassisMetrics(builtChassis(SECRET_CHASSIS[activeEasterEgg.id])).totalWeightDeltaKg / 1000
          : vehicleWeightTonnes,
      peakPowerKw: ctx.peakPowerKw,
      peakTorqueNm: ctx.peakTorqueNm,
      maxRpm: ctx.maxRpm,
      iceConfig: ctx.iceConfig,
      evConfig: ctx.evConfig,
      evEffPct: ctx.evEffPct,
      chassisConfig: chassisCfg,
      lang,
    });

    const lblEngWeightEl = byId('ft-lbl-eng-weight');
    const lblEngSizeEl = byId('ft-lbl-eng-size');
    const lblDynEl = byId('ft-lbl-dynamics');
    if (isChassisHost && chassisCfg && chassisMetrics) {
      if (lblEngWeightEl) {
        lblEngWeightEl.textContent = lang === 'en' ? 'CHASSIS & ENGINE MASS' : 'PESO CHASSIS & MOTOR';
      }
      if (lblEngSizeEl) {
        lblEngSizeEl.textContent = lang === 'en' ? 'CHASSIS DIMENSIONS' : 'DIMENSÕES DO CHASSIS';
      }
      if (lblDynEl) {
        lblDynEl.textContent = lang === 'en' ? 'DYNAMICS & BRAKING' : 'DINÂMICA & TRAVAGEM';
      }
    } else {
      if (lblEngWeightEl) lblEngWeightEl.textContent = t.engWeightLbl;
      if (lblEngSizeEl) lblEngSizeEl.textContent = t.engSizeLbl;
      if (lblDynEl) lblDynEl.textContent = t.dynamicsLbl;
    }

    if (valAutonomy) {
      valAutonomy.textContent =
        metrics.kwhPer100Km !== null
          ? `${metrics.kwhPer100Km.toFixed(1)} kWh/100km · ${metrics.mpgUs} MPGe`
          : `${metrics.lPer100Km.toFixed(1)} L/100km · ${metrics.mpgUs} MPG`;
    }
    if (subAutonomy) {
      subAutonomy.textContent = `${t.rangePrefix}: ${metrics.rangeKm} km (${metrics.rangeMi} mi) · ${metrics.tankOrBatteryLabel}`;
    }
    if (isChassisHost && chassisCfg && chassisMetrics) {
      const signKg = (v: number) => `${v > 0 ? '+' : v < 0 ? '' : '±'}${v.toFixed(1)} kg`;
      if (valEngWeight) {
        valEngWeight.textContent = `${metrics.totalWeightKg} kg (${signKg(chassisMetrics.totalWeightDeltaKg)})`;
      }
      if (subEngWeight) {
        subEngWeight.textContent =
          lang === 'en'
            ? `Powertrain: ${metrics.powertrainWeightKg} kg · Unsprung ${signKg(chassisMetrics.unsprungWeightDeltaKg)}`
            : `Motor/Cx: ${metrics.powertrainWeightKg} kg · Não susp. ${signKg(chassisMetrics.unsprungWeightDeltaKg)}`;
      }
      if (valEngSize) {
        valEngSize.textContent = `${chassisCfg.wheelbase_mm} × ${chassisCfg.track_width_mm} mm`;
      }
      if (subEngSize) {
        const hStr = `${chassisCfg.ride_height_mm > 0 ? '+' : ''}${chassisCfg.ride_height_mm} mm`;
        subEngSize.textContent =
          lang === 'en'
            ? `${chassisCfg.drivetrain_type} (${chassisCfg.weight_balance_front_pct}% F) · Ride ${hStr}`
            : `${chassisCfg.drivetrain_type} (${chassisCfg.weight_balance_front_pct}% F) · Alt. ${hStr}`;
      }
      if (valDynamics) {
        valDynamics.textContent = `${metrics.powerToWeightKwPerT} kW/T · 0–100: ${metrics.zeroTo100Sec}s`;
      }
      if (subDynamics) {
        subDynamics.textContent = `100–0: ${chassisMetrics.brakeDistance100To0M}m (${chassisCfg.brake_front_pistons}/${chassisCfg.brake_rear_pistons}P) · Lat ×${chassisMetrics.lateralGripMult.toFixed(2)}G`;
      }
    } else {
      if (valEngWeight) {
        valEngWeight.textContent = `${metrics.engineCoreWeightKg} kg (${Math.round(metrics.engineCoreWeightKg * 2.20462)} lb)`;
      }
      if (subEngWeight) {
        subEngWeight.textContent = `${t.withBoxPrefix}: ${metrics.powertrainWeightKg} kg`;
      }
      if (valEngSize) {
        const d = metrics.dimensions;
        valEngSize.textContent = `${d.lengthMm} × ${d.widthMm} × ${d.depthMm} mm`;
      }
      if (subEngSize) {
        subEngSize.textContent = `${metrics.dimensions.volumeLiters} L · ${metrics.bayFitLabel}`;
      }
      if (valDynamics) {
        valDynamics.textContent = `${metrics.powerToWeightKwPerT} kW/T (${metrics.powerToWeightHpPerT} hp/T) · ${metrics.torqueToWeightNmPerT} Nm/T`;
      }
      if (subDynamics) {
        subDynamics.textContent = `0–100: ${metrics.zeroTo100Sec}s · Max: ${metrics.topSpeedKmh} km/h · ${metrics.maxGradePct}%`;
      }
    }

    const ai = evaluateFineTunerAi({
      mode: ctx.mode as 'ice' | 'hybrid' | 'electric',
      archetypeId,
      goal,
      customPrompt: inputPrompt?.value || '',
      metrics,
      iceConfig: ctx.iceConfig,
      evConfig: ctx.evConfig,
      chassisConfig: chassisCfg,
      chassisFocus: isChassisHost,
      hasRedlineAlert: ctx.hasRedlineAlert,
      lang,
    });
    if (aiScore) {
      aiScore.textContent = pendingJetMode
        ? 'MACH 3 · JET'
        : pendingSteamMode
          ? '1885 · STEAM'
          : `${ai.score} / 100`;
    }
    if (aiHeadline) {
      aiHeadline.textContent = pendingJetMode
        ? lang === 'en'
          ? '🔥 After the Burn · Jet Turbine Lab'
          : '🔥 After the Burn · Laboratório a Jato'
        : pendingSteamMode
          ? lang === 'en'
            ? '🕰️ Like the Old Days · Steam Era'
            : '🕰️ Like the Old Days · Era do Vapor'
          : activeEasterEgg
            ? `🏆 SECRET · ${activeEasterEgg.carName}`
            : ai.headline;
    }
    if (aiRecText) {
      aiRecText.textContent = pendingJetMode
        ? lang === 'en'
          ? 'Jet Turbine workspace ready — click "Analyze" to ignite the afterburner and enter.'
          : 'Motor a Jato pronto — clica em "Analisar" para acender o pós-combustor e entrar.'
        : pendingSteamMode
          ? lang === 'en'
            ? 'Steam Engine workspace ready — click "Analyze" to fire up the boilers and enter.'
            : 'Motor a Vapor pronto — clica em "Analisar" para acender a caldeira e entrar.'
          : activeEasterEgg
            ? `${activeEasterEgg.triggerLabel} · ${activeEasterEgg.engineCode} — ${
                lang === 'en' ? activeEasterEgg.storyEn : activeEasterEgg.storyPt
              }`
            : ai.recommendedSummary;
    }
    if (whisperNote) {
      if (activeEasterEgg) {
        whisperNote.hidden = true;
      } else {
        const ctxEgg = getContextualClueForEngine(ctx.iceConfig);
        if (ctxEgg) {
          whisperNote.textContent = `💭 “${lang === 'en' ? ctxEgg.clueEn : ctxEgg.cluePt}”`;
          whisperNote.hidden = false;
        } else {
          whisperNote.hidden = true;
        }
      }
    }

    if (aiTips) {
      aiTips.innerHTML = '';
      for (const tip of ai.tips) {
        const li = document.createElement('li');
        li.className = tip.severity === 'good' ? 'is-good' : tip.severity === 'warn' ? 'is-warn' : '';
        li.textContent = tip.text;
        aiTips.appendChild(li);
      }
    }
  }

  function syncLang(lang: AppLang) {
    const t = FT_I18N[lang === 'en' ? 'en' : 'pt'];
    const setTxt = (id: string, v: string) => {
      const el = byId(id);
      if (el) el.textContent = v;
    };
    setTxt('ft-panel-title', t.panelTitle);
    setTxt('ft-intro-badge', t.introBadge);
    setTxt('ft-lbl-archetype', t.archetype);
    setTxt('ft-lbl-goal', t.goal);
    setTxt('ft-lbl-prompt', t.promptLbl);
    setTxt('ft-lbl-weight', t.weightLbl);
    setTxt('ft-lbl-autonomy', t.autonomyLbl);
    setTxt('ft-lbl-eng-weight', t.engWeightLbl);
    setTxt('ft-lbl-eng-size', t.engSizeLbl);
    setTxt('ft-lbl-dynamics', t.dynamicsLbl);
    setTxt('ft-ai-badge', t.aiBadge);
    setTxt('ft-ai-rec-lbl', t.aiRecLbl);

    if (btnReplay) {
      const ctxNow = hooks.getContext();
      btnReplay.hidden = (ctxNow.mountMode || ctxNow.mode) === 'chassis';
      btnReplay.textContent = t.replay;
      btnReplay.title = t.replayTitle;
    }
    const modeLabels: Record<string, { pt: string; en: string }> = {
      ice: { pt: 'ICE', en: 'ICE' },
      hybrid: { pt: 'Híbrido', en: 'Hybrid' },
      electric: { pt: 'Elétrico', en: 'Electric' },
    };
    for (const mb of modeBtns) {
      const mVal = mb.getAttribute('data-ft-mode') || 'ice';
      const lbl = modeLabels[mVal];
      if (lbl) mb.textContent = lang === 'en' ? lbl.en : lbl.pt;
    }
    if (btnIntroSkip) btnIntroSkip.textContent = t.skip;
    if (btnPromptGo) btnPromptGo.textContent = t.promptGo;
    if (inputPrompt) inputPrompt.placeholder = t.promptPlaceholder;

    if (selectArchetype) {
      for (const opt of Array.from(selectArchetype.options)) {
        const spec = VEHICLE_ARCHETYPES[opt.value as VehicleArchetypeId];
        if (spec) opt.textContent = lang === 'en' ? spec.labelEn : spec.labelPt;
      }
    }
    if (selectGoal) {
      for (const opt of Array.from(selectGoal.options)) {
        const gLabel = t.goals[opt.value as FineTunerGoal];
        if (gLabel) opt.textContent = gLabel;
      }
    }
    render();
    syncRotatingPromptPlaceholder();
  }

  function stopIntroAnimation() {
    if (!isIntroPlaying) return;
    isIntroPlaying = false;
    activeIntroViewer?.stopAssemblySequence(true);
    activeIntroViewer = null;
    if (introBanner) introBanner.hidden = true;
    render();
  }

  function playIntroAnimation() {
    const ctx = hooks.getContext();
    if (!appState.isFineTunerEnabled() || ctx.mode === 'launcher' || ctx.mountMode === 'chassis') {
      render();
      return;
    }
    const viewer = ctx.viewer;
    if (!viewer) {
      render();
      return;
    }
    const lang = appState.appLang === 'en' ? 'en' : 'pt';
    const t = FT_I18N[lang];
    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const durationMs = reduceMotion ? 1300 : 10500;

    isIntroPlaying = true;
    activeIntroViewer = viewer;
    if (panel) panel.hidden = true;
    if (introBanner) introBanner.hidden = false;
    if (introFill) introFill.style.width = '0%';
    if (introStage) introStage.textContent = t.stages[0];

    let lastAudioStage = -1;
    engineAudio.unlock();

    viewer.startAssemblySequence(durationMs, {
      onProgress: (p, stage) => {
        if (introFill) introFill.style.width = `${Math.round(p * 100)}%`;
        if (introStage) introStage.textContent = t.stages[stage] || t.stages[0];
        if (stage !== lastAudioStage) {
          lastAudioStage = stage;
          const audioMode =
            ctx.mode === 'electric' ? 'electric' : ctx.mode === 'hybrid' ? 'hybrid' : 'ice';
          engineAudio.playAssemblyCue(stage, audioMode);
        }
      },
      onComplete: () => {
        isIntroPlaying = false;
        activeIntroViewer = null;
        if (introBanner) introBanner.hidden = true;
        render();
      },
    });
  }

  function onModeVisibilityChange() {
    const ctx = hooks.getContext();
    syncMountTarget(ctx.mountMode || ctx.mode);
    if (ctx.mode === 'launcher') {
      stopIntroAnimation();
      if (panel) panel.hidden = true;
      return;
    }
    if (!appState.isFineTunerEnabled() && isIntroPlaying) {
      stopIntroAnimation();
    }
    render();
    syncRotatingPromptPlaceholder();
  }

  function applyPromptIntent(forceEasterEgg = false, fromAnalyzeClick = false) {
    const rawPrompt = inputPrompt?.value || '';
    if (matchesAfterBurnPhrase(rawPrompt)) {
      pendingSteamMode = false;
      btnPromptGo?.classList.remove('is-steam-ready');
      if (fromAnalyzeClick) {
        pendingJetMode = false;
        btnPromptGo?.classList.remove('is-jet-ready');
        if (inputPrompt) inputPrompt.value = '';
        render();
        hooks.onTriggerJetMode?.();
      } else {
        pendingJetMode = true;
        activeEasterEgg = null;
        btnPromptGo?.classList.add('is-jet-ready');
        render();
      }
      return;
    }
    pendingJetMode = false;
    btnPromptGo?.classList.remove('is-jet-ready');
    if (matchesOldDaysPhrase(rawPrompt)) {
      if (fromAnalyzeClick) {
        pendingSteamMode = false;
        btnPromptGo?.classList.remove('is-steam-ready');
        if (inputPrompt) inputPrompt.value = '';
        render();
        hooks.onTriggerSteamMode?.();
      } else {
        pendingSteamMode = true;
        activeEasterEgg = null;
        btnPromptGo?.classList.add('is-steam-ready');
        render();
      }
      return;
    }
    pendingSteamMode = false;
    btnPromptGo?.classList.remove('is-steam-ready');
    const egg = matchEngineEasterEgg(rawPrompt);
    if (egg) {
      const shouldApply = forceEasterEgg || activeEasterEgg?.id !== egg.id;
      activeEasterEgg = egg;
      archetypeId = egg.archetypeId;
      goal = egg.goal;
      if (selectArchetype) selectArchetype.value = egg.archetypeId;
      if (selectGoal) selectGoal.value = egg.goal;
      syncWeightInputs(egg.weightT);
      const isNewDiscovery = markEasterEggDiscovered(egg.id);
      if (isNewDiscovery) {
        hooks.onEasterEggDiscovered?.();
      }
      if (shouldApply) {
        hooks.applyIceEasterEgg?.(egg);
      }
      render();
      return;
    }
    activeEasterEgg = null;

    const intent = inferIntentFromPrompt(
      rawPrompt,
      archetypeId,
      goal,
      vehicleWeightTonnes
    );
    if (intent.matchedArch) {
      archetypeId = intent.archId;
      if (selectArchetype) selectArchetype.value = intent.archId;
    }
    if (intent.matchedGoal || intent.matchedArch) {
      goal = intent.goal;
      if (selectGoal) selectGoal.value = intent.goal;
    }
    if (intent.matchedWeight || intent.matchedArch) {
      syncWeightInputs(intent.suggestedWeightT);
    }
    render();
  }

  selectArchetype?.addEventListener('change', () => {
    archetypeId = (selectArchetype.value as VehicleArchetypeId) || 'gt';
    const spec = VEHICLE_ARCHETYPES[archetypeId];
    if (spec) syncWeightInputs(spec.defaultWeightT);
    render();
  });

  selectGoal?.addEventListener('change', () => {
    goal = (selectGoal.value as FineTunerGoal) || 'balanced';
    render();
  });

  inputPrompt?.addEventListener('input', () => applyPromptIntent(false, false));
  inputPrompt?.addEventListener('change', () => applyPromptIntent(false, false));
  inputPrompt?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyPromptIntent(true, false);
    }
  });
  btnPromptGo?.addEventListener('click', () => applyPromptIntent(true, true));

  const onWeightChange = (raw: string) => {
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed)) {
      syncWeightInputs(Math.max(MIN_VEHICLE_WEIGHT_T, Math.min(MAX_VEHICLE_WEIGHT_T, parsed)));
      render();
    }
  };
  rangeWeight?.addEventListener('input', () => onWeightChange(rangeWeight.value));
  inputWeight?.addEventListener('change', () => onWeightChange(inputWeight.value));

  btnCollapse?.addEventListener('click', () => {
    if (!panel || !btnCollapse) return;
    const collapsed = panel.classList.toggle('is-collapsed');
    btnCollapse.textContent = collapsed ? '▸' : '▾';
  });

  setInterval(syncRotatingPromptPlaceholder, 11000);

  btnReplay?.addEventListener('click', () => playIntroAnimation());
  btnIntroSkip?.addEventListener('click', () => stopIntroAnimation());
  btnClose?.addEventListener('click', () => {
    stopIntroAnimation();
    appState.setFineTunerEnabled(false);
    hooks.onCloseFineTunerPage?.();
  });

  for (const mb of modeBtns) {
    mb.addEventListener('click', () => {
      const targetMode = mb.getAttribute('data-ft-mode') as 'ice' | 'hybrid' | 'electric' | null;
      if (targetMode && hooks.switchPowertrain) {
        hooks.switchPowertrain(targetMode);
      }
    });
  }

  syncWeightInputs(vehicleWeightTonnes);
  syncLang(appState.appLang);

  function loadEasterEgg(egg: EngineEasterEgg) {
    if (inputPrompt) inputPrompt.value = egg.triggerLabel;
    applyPromptIntent(true);
  }

  return {
    refresh: render,
    syncLang,
    onModeVisibilityChange,
    playIntroAnimation,
    stopIntroAnimation,
    loadEasterEgg,
  };
}
