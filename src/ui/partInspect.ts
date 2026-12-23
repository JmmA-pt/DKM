import type { BaseMotor3DViewer, PartInspectMeta } from '../graphics/webglCore';
import { getClueForPartId } from '../physics/easterEggs';
import type { AppLang } from '../types/powertrain';

export interface ExplodedInspectHandle {
  syncUI(): void;
  clear(): void;
}

export interface ExplodedInspectOptions {
  viewer: BaseMotor3DViewer;
  btnExploded: HTMLButtonElement | null;
  shellRootId: string;
  getLang: () => AppLang;
  getLabels: () => { on: string; off: string; title: string };
}

function renderPartTooltip(
  meta: PartInspectMeta | null,
  clientX: number,
  clientY: number,
  lang: AppLang
): void {
  const el = document.getElementById('part-inspect-tooltip');
  if (!el) return;
  if (!meta) {
    el.hidden = true;
    return;
  }

  const isEn = lang === 'en';
  const titleText = isEn ? meta.nameEn : meta.namePt;
  const sizeText = isEn ? meta.sizeEn : meta.sizePt;
  const matText = isEn ? meta.matEn : meta.matPt;

  el.textContent = '';

  const nameDiv = document.createElement('div');
  nameDiv.className = 'part-inspect-name';
  nameDiv.textContent = titleText;

  const sizeDiv = document.createElement('div');
  sizeDiv.className = 'part-inspect-meta';
  const sizeStrong = document.createElement('strong');
  sizeStrong.textContent = isEn ? 'Size: ' : 'Tamanho: ';
  sizeDiv.append(sizeStrong, sizeText);

  const matDiv = document.createElement('div');
  matDiv.className = 'part-inspect-meta';
  const matStrong = document.createElement('strong');
  matStrong.textContent = isEn ? 'Material: ' : 'Material: ';
  matDiv.append(matStrong, matText);

  el.append(nameDiv, sizeDiv, matDiv);
  const whisperEgg = getClueForPartId(meta.id);
  if (whisperEgg) {
    const wDiv = document.createElement('div');
    wDiv.className = 'part-inspect-whisper';
    wDiv.textContent = `“${isEn ? whisperEgg.clueEn : whisperEgg.cluePt}”`;
    el.append(wDiv);
  }
  el.hidden = false;

  const maxX = Math.max(12, window.innerWidth - 265);
  const maxY = Math.max(12, window.innerHeight - 92);
  const left = Math.min(maxX, Math.max(10, clientX));
  const top = Math.min(maxY, Math.max(10, clientY));
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

function applyReadonlyLock(enabled: boolean, shellRootId: string): void {
  document.body.classList.toggle('exploded-view-locked', enabled);
  const selector =
    `#${shellRootId} .config-bar-inferior select, #${shellRootId} .config-bar-inferior input, #${shellRootId} .config-bar-inferior textarea, ` +
    `#${shellRootId} .subsystem-popover select, #${shellRootId} .subsystem-popover input, ` +
    `#${shellRootId} .side-menu select, #${shellRootId} .side-menu input, #${shellRootId} .side-menu textarea, ` +
    `#${shellRootId} .side-bottom-host select, #${shellRootId} .side-bottom-host input, #${shellRootId} .side-bottom-host textarea, ` +
    `#${shellRootId} .steam-window select, #${shellRootId} .steam-window input, ` +
    `#fine-tuner-panel .ft-body select, #fine-tuner-panel .ft-body input, #fine-tuner-panel .ft-body textarea`;
  // inert and not disabled: disabled also says that an option does not apply to this engine.
  document.querySelectorAll<HTMLElement>(selector).forEach((field) => (field.inert = enabled));
}

export function bindExplodedAndHoverControls(
  opts: ExplodedInspectOptions
): ExplodedInspectHandle {
  const { viewer, btnExploded, shellRootId, getLang, getLabels } = opts;

  viewer.setHoverInspectHandler((meta, x, y) => {
    renderPartTooltip(meta, x, y, getLang());
  });

  // Each shell releases only the lock it made.
  let locked = false;
  const setLock = (next: boolean) => {
    if (next === locked) return;
    locked = next;
    applyReadonlyLock(next, shellRootId);
  };

  const syncUI = () => {
    const active = viewer.explodedView;
    const labels = getLabels();
    if (btnExploded) {
      btnExploded.classList.toggle('ativo', active);
      btnExploded.setAttribute('aria-pressed', active ? 'true' : 'false');
      btnExploded.textContent = active ? labels.on : labels.off;
      btnExploded.title = labels.title;
    }
  };

  const setExploded = (enabled: boolean) => {
    viewer.setExplodedView(enabled);
    setLock(enabled);
    syncUI();
  };

  btnExploded?.addEventListener('click', () => {
    setExploded(!viewer.explodedView);
  });

  syncUI();

  return {
    syncUI,
    clear() {
      setExploded(false);
      renderPartTooltip(null, 0, 0, getLang());
    },
  };
}
