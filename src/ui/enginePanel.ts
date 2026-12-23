import { appState } from '../state/appState';
import type { AppLang } from '../types/powertrain';
import { setIcon } from './icons';

export interface EnginePanelIds {
  power: string;
  powerLabel?: string;
  throttle?: string;
  slowMo?: string;
  rpmPill: string;
  gearPill?: string;
  phases?: string;
  extra?: string[];
}

export interface EnginePanelReading {
  on: boolean;
  power: number;
  torque: number;
  maxPower: number;
  maxTorque: number;
  powerUnit: string;
  torqueUnit: string;
}

export interface EnginePanelHandle {
  update(r: EnginePanelReading): void;
  setLang(lang: AppLang): void;
}

const TEXT: Record<AppLang, { results: string; max: string }> = {
  pt: { results: 'Potência e binário · abrir Resultados', max: 'máx' },
  en: { results: 'Power and torque · open Results', max: 'max' },
};

export function fillPercent(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.max(0, Math.min(100, (value / max) * 100));
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function createRow(kind: 'power' | 'torque') {
  const row = document.createElement('span');
  row.className = `engine-panel-row is-${kind}`;
  const value = document.createElement('strong');
  const unit = document.createElement('span');
  unit.className = 'engine-panel-unit';
  const max = document.createElement('small');
  const bar = document.createElement('span');
  bar.className = 'engine-panel-bar';
  const fill = document.createElement('i');
  bar.appendChild(fill);
  row.append(value, unit, max, bar);

  let lastPct = -1;
  return {
    row,
    update(on: boolean, now: number, peak: number, unitText: string, maxWord: string) {
      setText(value, String(Math.round((on ? now : peak) || 0)));
      setText(unit, unitText);
      setText(max, on ? `${maxWord} ${Math.round(peak || 0)}` : maxWord);
      const pct = on ? Math.round(fillPercent(now, peak)) : 0;
      if (pct !== lastPct) {
        lastPct = pct;
        fill.style.width = `${pct}%`;
      }
    },
  };
}

/** Moves the engine controls of a shell, by id, into one small panel. Missing ids are skipped. */
export function mountEnginePanel(
  shell: HTMLElement,
  ids: EnginePanelIds,
  onOpenResults: () => void
): EnginePanelHandle {
  const byId = (id?: string) => (id ? document.getElementById(id) : null);
  const panel = document.createElement('div');
  panel.className = 'engine-panel';

  const place = (el: HTMLElement | null, parent: HTMLElement, className: string) => {
    if (!el) return;
    el.classList.add(className);
    parent.appendChild(el);
  };

  place(byId(ids.rpmPill), panel, 'engine-panel-dial');

  const readouts = document.createElement('button');
  readouts.type = 'button';
  readouts.className = 'engine-panel-readouts';
  readouts.addEventListener('click', onOpenResults);
  const power = createRow('power');
  const torque = createRow('torque');
  readouts.append(power.row, torque.row);
  panel.appendChild(readouts);

  const phases = byId(ids.phases);
  // The side menu css hides .cyl-phase-hud, and the dock styles are not wanted here.
  phases?.classList.remove('cyl-phase-hud');
  place(phases, panel, 'engine-panel-phases');

  const controls = document.createElement('div');
  controls.className = 'engine-panel-controls';
  panel.appendChild(controls);

  const powerBtn = byId(ids.power);
  const powerLabel = byId(ids.powerLabel);
  const slowBtn = byId(ids.slowMo);
  const extras = (ids.extra ?? []).map(byId).filter((el): el is HTMLElement => el !== null);

  place(powerBtn, controls, 'engine-panel-btn');
  // The throttle id may be the range input or its wrapper.
  const throttle = byId(ids.throttle);
  place(throttle?.closest<HTMLElement>('.throttle-bar-control') ?? throttle, controls, 'engine-panel-throttle');
  place(byId(ids.gearPill), controls, 'engine-panel-gear');
  place(slowBtn, controls, 'engine-panel-btn');
  for (const el of extras) place(el, controls, 'engine-panel-btn');

  if (powerBtn) setIcon(powerBtn, 'power');
  if (slowBtn) setIcon(slowBtn, 'slow');
  for (const el of extras) setIcon(el, el.id.includes('brake') ? 'brake' : 'saved');

  // Warnings (redline, saved engine changed) show above the panel.
  const notices = document.createElement('div');
  notices.className = 'engine-panel-notices';
  notices.append(...shell.querySelectorAll('.rpm-alerta-msg, .track-notice-pill'));
  panel.appendChild(notices);

  shell.querySelector('.ui-layer')?.appendChild(panel);

  let lang: AppLang = appState.appLang;
  let last: EnginePanelReading = {
    on: false,
    power: 0,
    torque: 0,
    maxPower: 0,
    maxTorque: 0,
    powerUnit: 'kW',
    torqueUnit: 'Nm',
  };

  // The buttons show only an icon: their text, which controllers rewrite, becomes the name.
  const nameButton = (btn: HTMLElement, source: HTMLElement) => {
    const name = (source.textContent ?? '').replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').trim();
    if (name && btn.title !== name) {
      btn.title = name;
      btn.setAttribute('aria-label', name);
    }
  };

  function render() {
    const t = TEXT[lang];
    panel.classList.toggle('is-on', last.on);
    power.update(last.on, last.power, last.maxPower, last.powerUnit, t.max);
    torque.update(last.on, last.torque, last.maxTorque, last.torqueUnit, t.max);
    if (powerBtn) nameButton(powerBtn, powerLabel ?? powerBtn);
    for (const el of extras) nameButton(el, el);
    if (slowBtn) {
      const factor = slowBtn.textContent?.match(/\d+x/)?.[0] ?? '';
      if (slowBtn.dataset.factor !== factor) slowBtn.dataset.factor = factor;
    }
  }

  function setLang(next: AppLang) {
    lang = next;
    readouts.title = TEXT[lang].results;
    render();
  }

  setLang(lang);

  return {
    update(r) {
      last = r;
      render();
    },
    setLang,
  };
}
