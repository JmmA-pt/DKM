import {
  clampGearRatio,
  MAX_GEAR_RATIO,
  MIN_GEAR_RATIO,
  resolveGearRatios,
} from '../physics/gearboxSim';

export interface GearRatioControlsOptions {
  sectionEl: HTMLElement | null;
  listEl: HTMLElement | null;
  isEv?: boolean;
  onChange: (nextRatios: number[]) => void;
}

export interface GearRatioControlsHandle {
  sync(maxGears: number, ratios: number[], isContinuous: boolean): number[];
}

/**
 * Renders and synchronizes per-gear ratio sliders & numeric inputs (1.00..5.00)
 * inside a gearbox popover based on the active gear count.
 */
export function createGearRatioControls(
  opts: GearRatioControlsOptions
): GearRatioControlsHandle {
  const { sectionEl, listEl, isEv = false, onChange } = opts;
  let renderedCount = -1;
  let activeRatios: number[] = [];

  const getRowInputs = (idx: number) => {
    if (!listEl) return { range: null, num: null };
    const range = listEl.querySelector<HTMLInputElement>(`input[type="range"][data-gear-idx="${idx}"]`);
    const num = listEl.querySelector<HTMLInputElement>(`input[type="number"][data-gear-idx="${idx}"]`);
    return { range, num };
  };

  function buildRows(count: number) {
    if (!listEl) return;
    listEl.innerHTML = '';
    const isLocked = document.body.classList.contains('exploded-view-locked');

    for (let i = 0; i < count; i++) {
      const row = document.createElement('div');
      row.className = 'gear-ratio-row';

      const tag = document.createElement('span');
      tag.className = 'gear-ratio-tag';
      tag.textContent = `${i + 1}ª`;

      const range = document.createElement('input');
      range.type = 'range';
      range.min = MIN_GEAR_RATIO.toFixed(2);
      range.max = MAX_GEAR_RATIO.toFixed(2);
      range.step = '0.01';
      range.dataset.gearIdx = String(i);
      range.setAttribute('aria-label', `${i + 1}ª (1 - 5)`);
      range.disabled = isLocked;

      const num = document.createElement('input');
      num.type = 'number';
      num.className = 'input-cyber';
      num.min = MIN_GEAR_RATIO.toFixed(2);
      num.max = MAX_GEAR_RATIO.toFixed(2);
      num.step = '0.01';
      num.dataset.gearIdx = String(i);
      num.setAttribute('aria-label', `${i + 1}ª (1 - 5)`);
      num.disabled = isLocked;

      range.addEventListener('input', () => {
        const val = clampGearRatio(parseFloat(range.value), activeRatios[i] ?? 1.0);
        activeRatios[i] = val;
        num.value = val.toFixed(2);
        onChange([...activeRatios]);
      });

      num.addEventListener('input', () => {
        const raw = parseFloat(num.value);
        if (Number.isFinite(raw)) {
          if (raw > MAX_GEAR_RATIO) num.value = MAX_GEAR_RATIO.toFixed(2);
          const clamped = clampGearRatio(raw, activeRatios[i] ?? 1.0);
          activeRatios[i] = clamped;
          range.value = clamped.toFixed(2);
          onChange([...activeRatios]);
        }
      });

      num.addEventListener('change', () => {
        const val = clampGearRatio(parseFloat(num.value), activeRatios[i] ?? 1.0);
        activeRatios[i] = val;
        const formatted = val.toFixed(2);
        num.value = formatted;
        range.value = formatted;
        onChange([...activeRatios]);
      });

      row.appendChild(tag);
      row.appendChild(range);
      row.appendChild(num);
      listEl.appendChild(row);
    }
    renderedCount = count;
  }

  return {
    sync(maxGears: number, ratios: number[], isContinuous: boolean): number[] {
      const count = Math.max(1, Math.round(maxGears));
      const resolved = resolveGearRatios(count, ratios, isEv);
      activeRatios = resolved;

      if (sectionEl) {
        sectionEl.hidden = isContinuous;
      }
      if (!listEl || isContinuous) {
        return resolved;
      }

      if (renderedCount !== count) {
        buildRows(count);
      }

      for (let i = 0; i < count; i++) {
        const { range, num } = getRowInputs(i);
        const formatted = resolved[i].toFixed(2);
        if (range && document.activeElement !== range) {
          range.value = formatted;
        }
        if (num && document.activeElement !== num) {
          num.value = formatted;
        }
      }

      return resolved;
    },
  };
}
