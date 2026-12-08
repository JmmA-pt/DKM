import {
  ENGINE_EASTER_EGGS,
  type EngineEasterEgg,
  getDiscoveredEasterEggIds,
  markEasterEggDiscovered,
  matchEngineEasterEgg,
} from '../physics/easterEggs';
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
    peakPowerKw: number;
    peakTorqueNm: number;
    maxRpm: number;
    iceConfig?: IceConfig;
    evConfig?: EvConfig;
    evEffPct?: number;
    hasRedlineAlert?: boolean;
    viewer?: FineTunerAssemblyViewer | null;
  };
  switchPowertrain?: (mode: 'ice' | 'hybrid' | 'electric') => void;
  applyIceEasterEgg?: (patch: Partial<IceConfig>) => void;
  onEasterEggDiscovered?: () => void;
}

export interface FineTunerController {
  refresh(): void;
  syncLang(lang: AppLang): void;
  onModeVisibilityChange(): void;
  playIntroAnimation(): void;
  stopIntroAnimation(): void;
}

const FT_I18N = {
  pt: {
    panelTitle: 'FINE TUNER MODE',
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
    goals: {
      balanced: 'Equilibrado',
      performance: 'Potência & Pista',
      economy: 'Autonomia Máx.',
      towing: 'Binário & Carga Pesada',
    },
    promptPlaceholder: 'IA: descreve o carro (ex: drift 1.3T, camião 28T econômico...)',
    promptGo: 'Analisar',
    weightLbl: 'PESO DO VEÍCULO (1T – 30T)',
    autonomyLbl: 'AUTONOMIA & CONSUMO',
    engWeightLbl: 'PESO DO MOTOR',
    engSizeLbl: 'TAMANHO (C × L × P)',
    dynamicsLbl: 'DINÂMICA & CARGA',
    aiBadge: 'ASSISTENTE IA',
    aiRecLbl: 'O QUE AJUSTAR (RECOMENDAÇÕES):',
    rangePrefix: 'Alcance',
    withBoxPrefix: 'Conjunto c/ caixa',
    boardBtn: '💡',
    boardBtnTitle: 'Abrir pistas do quadro da oficina',
    boardTitle: 'QUADRO DE PISTAS · OFICINA',
    boardSubtitle: '2 pistas afixadas no quadro da oficina. Descobre os códigos secretos no campo de descrição da IA.',
    boardClueTag: 'PISTA',
    boardFoundTag: '🏆 DESCOBERTO',
    boardDiscTitle: 'EASTER EGGS DESCOBERTOS (CLICA PARA CARREGAR)',
  },
  en: {
    panelTitle: 'FINE TUNER MODE',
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
    goals: {
      balanced: 'Balanced',
      performance: 'Max Power & Track',
      economy: 'Max Autonomy',
      towing: 'Heavy Torque & Haulage',
    },
    promptPlaceholder: 'AI: describe your build (e.g. drift 1.3T, 28T eco semi...)',
    promptGo: 'Analyze',
    weightLbl: 'VEHICLE WEIGHT (1T – 30T)',
    autonomyLbl: 'AUTONOMY & ECONOMY',
    engWeightLbl: 'ENGINE WEIGHT',
    engSizeLbl: 'ENGINE SIZE (L × W × D)',
    dynamicsLbl: 'DYNAMICS & LOAD',
    aiBadge: 'AI TUNING ADVISOR',
    aiRecLbl: 'RECOMMENDED ADJUSTMENTS:',
    rangePrefix: 'Est. Range',
    withBoxPrefix: 'Full assembly',
    boardBtn: '💡',
    boardBtnTitle: 'Open workshop board clues',
    boardTitle: 'WORKSHOP CLUE BOARD',
    boardSubtitle: '2 clues pinned on the workshop board. Discover the secret codes in the AI description box.',
    boardClueTag: 'CLUE',
    boardFoundTag: '🏆 DISCOVERED',
    boardDiscTitle: 'DISCOVERED EASTER EGGS (CLICK TO LOAD)',
  },
} as const;

export function createFineTunerPanel(hooks: FineTunerHooks): FineTunerController {
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

  const panel = byId<HTMLElement>('fine-tuner-panel');
  const introBanner = byId<HTMLElement>('ft-intro-banner');
  const introStage = byId<HTMLElement>('ft-intro-stage');
  const introFill = byId<HTMLElement>('ft-intro-fill');
  const btnIntroSkip = byId<HTMLButtonElement>('ft-intro-skip');

  const btnBoard = byId<HTMLButtonElement>('ft-board-3d-btn');
  const boardPopover = byId<HTMLElement>('ft-board-popover');
  const boardClose = byId<HTMLButtonElement>('ft-board-close');
  const boardProgress = byId<HTMLElement>('ft-board-progress');
  const boardGrid = byId<HTMLElement>('ft-board-grid');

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

  let archetypeId: VehicleArchetypeId = 'gt';
  let goal: FineTunerGoal = 'balanced';
  let vehicleWeightTonnes = VEHICLE_ARCHETYPES.gt.defaultWeightT;
  let isIntroPlaying = false;
  let activeIntroViewer: FineTunerAssemblyViewer | null = null;
  let activeEasterEgg: EngineEasterEgg | null = null;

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

  function renderBoardUI() {
    const lang = appState.appLang === 'en' ? 'en' : 'pt';
    const t = FT_I18N[lang];
    const discovered = getDiscoveredEasterEggIds();
    const total = ENGINE_EASTER_EGGS.length;

    if (btnBoard) {
      btnBoard.textContent = `${t.boardBtn} ${discovered.length}/${total}`;
      btnBoard.title = t.boardBtnTitle;
    }
    if (boardProgress) {
      boardProgress.textContent = `${discovered.length} / ${total}`;
    }

    if (boardGrid) {
      boardGrid.innerHTML = '';
      const allFound = discovered.length >= total;
      if (allFound) {
        ENGINE_EASTER_EGGS.forEach((egg) => {
          const card = document.createElement('div');
          card.className = 'ft-clue-card is-found';

          const tag = document.createElement('div');
          tag.className = 'ft-clue-tag';
          tag.textContent = `🏆 ${egg.triggerLabel}`;

          const eng = document.createElement('div');
          eng.className = 'ft-clue-unlocked';
          eng.textContent = egg.engineCode;

          card.append(tag, eng);
          boardGrid.appendChild(card);
        });
      } else {
        const remaining = ENGINE_EASTER_EGGS.filter((e) => !discovered.includes(e.id));
        const pair = remaining.slice(0, 2);
        pair.forEach((egg, idx) => {
          const card = document.createElement('div');
          card.className = 'ft-clue-card';

          const tag = document.createElement('div');
          tag.className = 'ft-clue-tag';
          tag.textContent = `${t.boardClueTag} #${discovered.length + idx + 1}`;

          const text = document.createElement('div');
          text.className = 'ft-clue-text';
          text.textContent = `“${lang === 'en' ? egg.clueEn : egg.cluePt}”`;

          card.append(tag, text);
          boardGrid.appendChild(card);
        });
      }
    }
  }

  function render() {
    const ctx = hooks.getContext();
    const enabled = appState.isFineTunerEnabled() && ctx.mode !== 'launcher';
    if (panel) {
      panel.hidden = !enabled || isIntroPlaying;
    }
    if (!enabled) return;

    const lang = appState.appLang === 'en' ? 'en' : 'pt';
    const t = FT_I18N[lang];
    for (const mb of modeBtns) {
      const mVal = mb.getAttribute('data-ft-mode');
      mb.classList.toggle('ativo', mVal === ctx.mode);
      mb.setAttribute('aria-pressed', mVal === ctx.mode ? 'true' : 'false');
    }
    syncWeightInputs(vehicleWeightTonnes);

    const metrics = computeFineTunerMetrics({
      mode: ctx.mode as 'ice' | 'hybrid' | 'electric',
      archetypeId,
      vehicleWeightTonnes,
      peakPowerKw: ctx.peakPowerKw,
      peakTorqueNm: ctx.peakTorqueNm,
      maxRpm: ctx.maxRpm,
      iceConfig: ctx.iceConfig,
      evConfig: ctx.evConfig,
      evEffPct: ctx.evEffPct,
      lang,
    });

    if (valAutonomy) {
      valAutonomy.textContent =
        metrics.kwhPer100Km !== null
          ? `${metrics.kwhPer100Km.toFixed(1)} kWh/100km · ${metrics.mpgUs} MPGe`
          : `${metrics.lPer100Km.toFixed(1)} L/100km · ${metrics.mpgUs} MPG`;
    }
    if (subAutonomy) {
      subAutonomy.textContent = `${t.rangePrefix}: ${metrics.rangeKm} km (${metrics.rangeMi} mi) · ${metrics.tankOrBatteryLabel}`;
    }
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

    const ai = evaluateFineTunerAi({
      mode: ctx.mode as 'ice' | 'hybrid' | 'electric',
      archetypeId,
      goal,
      customPrompt: inputPrompt?.value || '',
      metrics,
      iceConfig: ctx.iceConfig,
      evConfig: ctx.evConfig,
      hasRedlineAlert: ctx.hasRedlineAlert,
      lang,
    });
    if (aiScore) aiScore.textContent = `${ai.score} / 100`;
    if (aiHeadline) {
      aiHeadline.textContent = activeEasterEgg
        ? `🏆 EASTER EGG · ${activeEasterEgg.carName}`
        : ai.headline;
    }
    if (aiRecText) {
      aiRecText.textContent = activeEasterEgg
        ? `${activeEasterEgg.triggerLabel} · ${activeEasterEgg.engineCode} — ${
            lang === 'en' ? activeEasterEgg.storyEn : activeEasterEgg.storyPt
          }`
        : ai.recommendedSummary;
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
    setTxt('ft-lbl-weight', t.weightLbl);
    setTxt('ft-lbl-autonomy', t.autonomyLbl);
    setTxt('ft-lbl-eng-weight', t.engWeightLbl);
    setTxt('ft-lbl-eng-size', t.engSizeLbl);
    setTxt('ft-lbl-dynamics', t.dynamicsLbl);
    setTxt('ft-ai-badge', t.aiBadge);
    setTxt('ft-ai-rec-lbl', t.aiRecLbl);

    if (btnReplay) {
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
    renderBoardUI();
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
    if (!appState.isFineTunerEnabled() || ctx.mode === 'launcher') {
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

    viewer.startAssemblySequence(durationMs, {
      onProgress: (p, stage) => {
        if (introFill) introFill.style.width = `${Math.round(p * 100)}%`;
        if (introStage) introStage.textContent = t.stages[stage] || t.stages[0];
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
    if (!appState.isFineTunerEnabled() || ctx.mode === 'launcher') {
      stopIntroAnimation();
      if (panel) panel.hidden = true;
      if (boardPopover) {
        delete boardPopover.dataset.open;
        boardPopover.hidden = true;
      }
      if (btnBoard) btnBoard.hidden = true;
      return;
    }
    render();
    renderBoardUI();
  }

  function applyPromptIntent(forceEasterEgg = false) {
    const rawPrompt = inputPrompt?.value || '';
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
        hooks.applyIceEasterEgg?.(egg.config);
      }
      render();
      renderBoardUI();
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

  inputPrompt?.addEventListener('input', () => applyPromptIntent(false));
  inputPrompt?.addEventListener('change', () => applyPromptIntent(false));
  inputPrompt?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyPromptIntent(true);
    }
  });
  btnPromptGo?.addEventListener('click', () => applyPromptIntent(true));

  const onWeightChange = (raw: string) => {
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed)) {
      syncWeightInputs(Math.max(MIN_VEHICLE_WEIGHT_T, Math.min(MAX_VEHICLE_WEIGHT_T, parsed)));
      render();
      renderBoardUI();
    }
  };
  rangeWeight?.addEventListener('input', () => onWeightChange(rangeWeight.value));
  inputWeight?.addEventListener('change', () => onWeightChange(inputWeight.value));

  btnCollapse?.addEventListener('click', () => {
    if (!panel || !btnCollapse) return;
    const collapsed = panel.classList.toggle('is-collapsed');
    btnCollapse.textContent = collapsed ? '▸' : '▾';
  });

  const setBoardOpen = (open: boolean) => {
    if (!boardPopover) return;
    if (open) {
      renderBoardUI();
      boardPopover.dataset.open = '1';
      if (btnBoard && btnBoard.style.left) {
        boardPopover.style.left = btnBoard.style.left;
        boardPopover.style.top = btnBoard.style.top;
      }
      boardPopover.hidden = false;
      const viewer = hooks.getContext().viewer as { _needsRender?: boolean } | null | undefined;
      if (viewer) viewer._needsRender = true;
    } else {
      delete boardPopover.dataset.open;
      boardPopover.hidden = true;
    }
  };

  btnBoard?.addEventListener('click', () => {
    const isOpen = boardPopover?.dataset.open === '1';
    setBoardOpen(!isOpen);
  });
  boardClose?.addEventListener('click', () => setBoardOpen(false));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && boardPopover?.dataset.open === '1') {
      setBoardOpen(false);
    }
  });

  btnReplay?.addEventListener('click', () => playIntroAnimation());
  btnIntroSkip?.addEventListener('click', () => stopIntroAnimation());
  btnClose?.addEventListener('click', () => {
    stopIntroAnimation();
    appState.setFineTunerEnabled(false);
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

  return {
    refresh: render,
    syncLang,
    onModeVisibilityChange,
    playIntroAnimation,
    stopIntroAnimation,
  };
}
