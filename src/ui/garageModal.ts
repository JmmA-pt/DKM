import { DB_I18N } from '../i18n/common';
import { getRotatingClue } from '../physics/easterEggs';
import { appState } from '../state/appState';
import { garageRepository } from '../storage/garageStorage';
import { fitChassisToEngine } from '../physics/tubularChassis';
import type { ChassisConfig, EngineMode, EngineSnapshot, IceConfig, SavedEngine } from '../types/powertrain';

export interface GarageModalHooks {
  captureSnapshot: () => EngineSnapshot | null;
  captureChassisConfig?: () => ChassisConfig;
  onLoadEngine: (eng: SavedEngine) => void;
  closeSettings: () => void;
  onListChanged?: () => void;
}

export interface GarageModalController {
  open(tabMode?: 'browse' | 'save', includeChassis?: boolean): void;
  close(): void;
  refresh(): Promise<void>;
  syncLang(): void;
}

function escHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** A tubular chassis saved with an engine is built around it: show that wheelbase. */
function builtWheelbaseMm(chassis: ChassisConfig, engine: { mode: EngineMode; config: object }): number {
  const ice = engine.mode === 'electric' ? null : (engine.config as Partial<IceConfig>);
  return fitChassisToEngine(chassis, ice, engine.mode === 'hybrid').wheelbase_mm;
}

function formatDateShort(isoStr: string | undefined): string {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 10);
    return d.toLocaleDateString(appState.appLang === 'en' ? 'en-US' : 'pt-PT', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(isoStr).slice(0, 10);
  }
}

export function createGarageModal(hooks: GarageModalHooks): GarageModalController {
  const backdrop = document.getElementById('db-backdrop') as HTMLElement | null;
  const btnClose = document.getElementById('btn-db-close');
  const storagePill = document.getElementById('db-storage-pill');
  const saveCard = document.getElementById('db-save-card') as HTMLElement | null;
  const savePreview = document.getElementById('db-save-preview');
  const inputName = document.getElementById('db-input-name') as HTMLInputElement | null;
  const inputNotes = document.getElementById('db-input-notes') as HTMLInputElement | null;
  const btnSaveNew = document.getElementById('db-btn-save-new');
  const btnUpdate = document.getElementById('db-btn-update') as HTMLButtonElement | null;
  const checkIncludeChassis = document.getElementById('db-check-include-chassis') as HTMLInputElement | null;
  const lblIncludeChassis = document.getElementById('db-lbl-include-chassis');
  const saveTitleEl = document.getElementById('db-save-title');
  const inputSearch = document.getElementById('db-input-search') as HTMLInputElement | null;
  const listEl = document.getElementById('db-engine-list');
  const btnExport = document.getElementById('db-btn-export');
  const btnImport = document.getElementById('db-btn-import');
  const inputImportFile = document.getElementById('db-import-file') as HTMLInputElement | null;
  const toastEl = document.getElementById('db-toast');
  const filterBtns = Array.from(document.querySelectorAll<HTMLElement>('[data-db-filter]'));

  let engines: SavedEngine[] = [];
  let currentFilter: 'all' | EngineMode = 'all';
  let searchQuery = '';
  let activeLoaded: { id: number; name: string; mode: EngineMode } | null = null;
  let pendingDeleteId: number | null = null;
  let editingId: number | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  const tDict = () => DB_I18N[appState.appLang === 'en' ? 'en' : 'pt'] || DB_I18N.pt;

  function showToast(msg: string, isError = false) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.toggle('is-error', Boolean(isError));
    toastEl.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, 2600);
  }

  function updateCountBadges() {
    const n = String(engines.length);
    ['launcher-garage-count', 'ice-garage-count', 'ev-garage-count', 'chassis-garage-count'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = n;
    });
  }

  function syncStoragePill() {
    if (storagePill) {
      storagePill.textContent = 'LocalStorage · Browser';
      const clue = getRotatingClue(3);
      storagePill.title = clue ? `“${appState.appLang === 'en' ? clue.clueEn : clue.cluePt}”` : '';
    }
    if (inputSearch) {
      const sClue = getRotatingClue(7);
      inputSearch.title = sClue ? `“${appState.appLang === 'en' ? sClue.clueEn : sClue.cluePt}”` : '';
    }
  }

  function syncSaveCard() {
    const snap = hooks.captureSnapshot();
    const t = tDict();
    if (!saveCard) return;
    if (!snap) {
      saveCard.hidden = true;
      return;
    }
    saveCard.hidden = false;
    const includeChassis = Boolean(checkIncludeChassis?.checked && hooks.captureChassisConfig);
    const chCfg = includeChassis ? hooks.captureChassisConfig?.() : undefined;
    if (saveTitleEl) {
      saveTitleEl.textContent = includeChassis ? t.saveSectionWithChassisTitle : t.saveSectionTitle;
    }
    if (lblIncludeChassis) {
      lblIncludeChassis.textContent = t.includeChassisLabel;
    }
    if (savePreview) {
      const kw = Math.round(snap.peak_power_kw || 0);
      const nm = Math.round(snap.peak_torque_nm || 0);
      const chassisTxt = chCfg
        ? ` · ${t.chassisBadgePrefix} (${chCfg.drivetrain_type} · ${builtWheelbaseMm(chCfg, snap)}mm)`
        : '';
      savePreview.textContent = `${snap.summary} · ${kw} kW · ${nm} Nm${chassisTxt}`;
    }
    if (inputName && !inputName.value.trim()) {
      inputName.placeholder = snap.summary || t.namePlaceholder;
    }
    if (btnUpdate) {
      const canUpdate =
        Boolean(activeLoaded) &&
        activeLoaded?.mode === snap.mode &&
        engines.some((e) => Number(e.id) === Number(activeLoaded?.id));
      btnUpdate.hidden = !canUpdate;
      if (canUpdate && activeLoaded) {
        btnUpdate.textContent = `${t.updateBtn} "${activeLoaded.name}"`;
      }
    }
  }

  function renderList() {
    if (!listEl) return;
    const t = tDict();
    syncStoragePill();
    updateCountBadges();

    const q = searchQuery.trim().toLowerCase();
    const filtered = engines.filter((eng) => {
      if (currentFilter !== 'all' && eng.mode !== currentFilter) return false;
      if (!q) return true;
      const hay = `${eng.name} ${eng.summary} ${eng.notes} ${eng.mode}`.toLowerCase();
      return hay.includes(q);
    });

    const counts = {
      all: engines.length,
      ice: engines.filter((e) => e.mode === 'ice').length,
      hybrid: engines.filter((e) => e.mode === 'hybrid').length,
      electric: engines.filter((e) => e.mode === 'electric').length,
    };
    const fMap: Record<string, string> = {
      all: `${t.filterAll} (${counts.all})`,
      ice: `${t.filterIce} (${counts.ice})`,
      hybrid: `${t.filterHybrid} (${counts.hybrid})`,
      electric: `${t.filterElectric} (${counts.electric})`,
    };
    filterBtns.forEach((btn) => {
      const key = btn.getAttribute('data-db-filter') || '';
      btn.classList.toggle('ativo', key === currentFilter);
      if (fMap[key]) btn.textContent = fMap[key];
    });

    if (!filtered.length) {
      const isEmptyAll = engines.length === 0;
      listEl.innerHTML = `
        <div class="db-empty-state">
          <strong>${escHtml(isEmptyAll ? t.emptyTitle : t.emptyFilteredTitle)}</strong>
          <small>${escHtml(isEmptyAll ? t.emptyDesc : t.emptyFilteredDesc)}</small>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered
      .map((eng) => {
        const modeCls =
          eng.mode === 'electric'
            ? 'db-mode-electric'
            : eng.mode === 'hybrid'
              ? 'db-mode-hybrid'
              : 'db-mode-ice';
        const modeTxt = (t.modeLabels as Record<string, string>)[eng.mode] || eng.mode;
        const isLoaded = Boolean(activeLoaded && Number(activeLoaded.id) === Number(eng.id));
        const isConfirmDel = Number(pendingDeleteId) === Number(eng.id);
        const isEditing = Number(editingId) === Number(eng.id);
        const kwVal = Math.round(Number(eng.peak_power_kw) || 0);
        const nmVal = Math.round(Number(eng.peak_torque_nm) || 0);
        const rpmVal = Math.round(Number(eng.max_rpm) || 0);

        const editHtml = isEditing
          ? `
            <div class="db-edit-box">
              <input type="text" class="db-input db-edit-name" data-edit-name="${eng.id}" value="${escHtml(eng.name)}" maxlength="120">
              <input type="text" class="db-input db-edit-notes" data-edit-notes="${eng.id}" value="${escHtml(eng.notes)}" maxlength="500" placeholder="${escHtml(t.notesPlaceholder)}">
              <div class="db-save-btns">
                <button type="button" class="btn-3d-ctrl db-btn-primary" data-db-action="save-edit" data-id="${eng.id}">${escHtml(t.saveEditBtn)}</button>
                <button type="button" class="btn-3d-ctrl" data-db-action="cancel-edit" data-id="${eng.id}">${escHtml(t.cancelBtn)}</button>
              </div>
            </div>
          `
          : '';

        const chBadge = eng.chassis_config
          ? `<span class="db-chassis-pill">${escHtml(t.chassisBadgePrefix)} · ${escHtml(eng.chassis_config.drivetrain_type)} ${Math.round(builtWheelbaseMm(eng.chassis_config, eng))}mm</span>`
          : '';

        return `
          <article class="db-card${isLoaded ? ' is-loaded' : ''}" data-engine-id="${eng.id}">
            <div class="db-card-head">
              <div class="db-card-title">${escHtml(eng.name)}</div>
              <span class="db-mode-badge ${modeCls}">${escHtml(modeTxt)}</span>
            </div>
            <div class="db-card-summary">${escHtml(eng.summary || '')} ${chBadge}</div>
            <div class="db-card-metrics">
              <div class="db-metric-box"><span>${escHtml(t.powerLbl)}</span><strong>${kwVal} kW</strong></div>
              <div class="db-metric-box"><span>${escHtml(t.torqueLbl)}</span><strong>${nmVal} Nm</strong></div>
              <div class="db-metric-box"><span>${escHtml(t.rpmLbl)}</span><strong>${rpmVal}</strong></div>
            </div>
            ${eng.notes ? `<div class="db-card-notes">${escHtml(eng.notes)}</div>` : ''}
            ${editHtml}
            <div class="db-card-meta">${escHtml(t.updatedPrefix)} · ${escHtml(formatDateShort(eng.updated_at || eng.created_at))}${isLoaded ? ` · <strong>${escHtml(t.loadedBadge)}</strong>` : ''}</div>
            <div class="db-card-actions">
              <button type="button" class="btn-3d-ctrl db-btn-primary" data-db-action="load" data-id="${eng.id}">${escHtml(t.loadBtn)}</button>
              <button type="button" class="btn-3d-ctrl" data-db-action="clone" data-id="${eng.id}">${escHtml(t.cloneBtn)}</button>
              <button type="button" class="btn-3d-ctrl" data-db-action="edit" data-id="${eng.id}">${escHtml(t.editBtn)}</button>
              <button type="button" class="btn-3d-ctrl db-btn-danger${isConfirmDel ? ' confirming' : ''}" data-db-action="delete" data-id="${eng.id}">${escHtml(isConfirmDel ? t.confirmDeleteBtn : t.deleteBtn)}</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  async function refresh() {
    engines = await garageRepository.list();
    renderList();
    syncSaveCard();
    hooks.onListChanged?.();
  }

  function setOpen(isOpen: boolean, focusSave = false, includeChassis?: boolean) {
    if (!backdrop) return;
    backdrop.hidden = !isOpen;
    ['btn-launcher-garage', 'btn-ice-garage', 'ev-btn-garage', 'chassis-btn-garage'].forEach((id) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.classList.toggle('ativo', Boolean(isOpen));
      btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });
    if (isOpen) {
      if (checkIncludeChassis && includeChassis !== undefined) {
        checkIncludeChassis.checked = Boolean(includeChassis);
      }
      pendingDeleteId = null;
      editingId = null;
      hooks.closeSettings();
      void refresh().then(() => {
        syncSaveCard();
        if (focusSave && inputName && saveCard && !saveCard.hidden) {
          if (!inputName.value.trim()) {
            const snap = hooks.captureSnapshot();
            if (snap?.summary) inputName.value = snap.summary;
          }
          inputName.focus();
          inputName.select();
        }
      });
    }
  }

  async function saveCurrentAsNew() {
    const snap = hooks.captureSnapshot();
    const t = tDict();
    if (!snap) return;
    const rawName = (inputName ? inputName.value : '').trim() || snap.summary || '';
    if (!rawName) {
      showToast(t.toastNeedName, true);
      inputName?.focus();
      return;
    }
    const notes = inputNotes ? inputNotes.value.trim() : '';
    const chCfg =
      checkIncludeChassis?.checked && hooks.captureChassisConfig
        ? hooks.captureChassisConfig()
        : undefined;
    try {
      const created = await garageRepository.create({
        name: rawName,
        mode: snap.mode,
        notes,
        summary: snap.summary,
        peak_power_kw: snap.peak_power_kw,
        peak_torque_nm: snap.peak_torque_nm,
        max_rpm: snap.max_rpm,
        config: snap.config as unknown as Record<string, unknown>,
        ...(chCfg ? { chassis_config: chCfg } : {}),
      });
      activeLoaded = { id: created.id, name: created.name, mode: created.mode };
      if (inputName) inputName.value = '';
      if (inputNotes) inputNotes.value = '';
      await refresh();
      showToast(t.toastSaved);
    } catch {
      showToast(t.toastErr, true);
    }
  }

  async function updateLoadedEngine() {
    if (!activeLoaded) return;
    const snap = hooks.captureSnapshot();
    const t = tDict();
    if (!snap || snap.mode !== activeLoaded.mode) return;
    const nextName =
      inputName && inputName.value.trim() ? inputName.value.trim() : activeLoaded.name;
    const existing = engines.find((e) => Number(e.id) === Number(activeLoaded?.id));
    const nextNotes =
      inputNotes && inputNotes.value.trim()
        ? inputNotes.value.trim()
        : existing
          ? existing.notes
          : '';
    const chCfg =
      checkIncludeChassis?.checked && hooks.captureChassisConfig
        ? hooks.captureChassisConfig()
        : undefined;
    try {
      const updated = await garageRepository.update(activeLoaded.id, {
        name: nextName,
        mode: snap.mode,
        notes: nextNotes,
        summary: snap.summary,
        peak_power_kw: snap.peak_power_kw,
        peak_torque_nm: snap.peak_torque_nm,
        max_rpm: snap.max_rpm,
        config: snap.config as unknown as Record<string, unknown>,
        ...(chCfg ? { chassis_config: chCfg } : {}),
      });
      if (updated) {
        activeLoaded = { id: updated.id, name: updated.name, mode: updated.mode };
      }
      if (inputName) inputName.value = '';
      if (inputNotes) inputNotes.value = '';
      await refresh();
      showToast(t.toastUpdated);
    } catch {
      showToast(t.toastErr, true);
    }
  }

  function loadEngineById(id: number) {
    const eng = engines.find((e) => Number(e.id) === Number(id));
    if (!eng) return;
    const t = tDict();
    activeLoaded = { id: eng.id, name: eng.name, mode: eng.mode };
    setOpen(false);
    hooks.onLoadEngine(eng);
    showToast(t.toastLoaded(eng.name));
  }

  function syncLang() {
    const t = tDict();
    const setTxt = (id: string, v: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    const setTitle = (id: string, v: string) => {
      const el = document.getElementById(id);
      if (el) el.title = v;
    };
    setTxt('db-modal-title', t.modalTitle);
    setTxt('launcher-garage-lbl', t.garageBtn);
    setTitle('btn-launcher-garage', t.garageBtnTitle);
    setTxt('ice-garage-lbl', t.garageBtn);
    setTitle('btn-ice-garage', t.garageBtnTitle);
    setTxt('ev-garage-lbl', t.garageBtn);
    setTitle('ev-btn-garage', t.garageBtnTitle);
    setTxt('chassis-garage-lbl', t.garageBtn);
    setTitle('chassis-btn-garage', t.garageBtnTitle);
    setTxt('db-btn-export', t.exportBtn);
    setTxt('db-btn-import', t.importBtn);
    setTitle('btn-db-close', t.closeTitle);
    setTxt('db-save-title', t.saveSectionTitle);
    if (inputName) inputName.placeholder = t.namePlaceholder;
    if (inputNotes) inputNotes.placeholder = t.notesPlaceholder;
    setTxt('db-btn-save-new', t.saveNewBtn);
    if (inputSearch) inputSearch.placeholder = t.searchPlaceholder;
    renderList();
    syncSaveCard();
  }

  btnClose?.addEventListener('click', () => setOpen(false));
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) setOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && backdrop && !backdrop.hidden) setOpen(false);
  });

  document.getElementById('btn-launcher-garage')?.addEventListener('click', () => setOpen(true, false));
  document.getElementById('btn-ice-garage')?.addEventListener('click', () => setOpen(true, false, false));
  document.getElementById('ev-btn-garage')?.addEventListener('click', () => setOpen(true, false, false));
  document.getElementById('chassis-btn-garage')?.addEventListener('click', () => setOpen(true, false, false));
  checkIncludeChassis?.addEventListener('change', () => syncSaveCard());

  btnSaveNew?.addEventListener('click', () => void saveCurrentAsNew());
  btnUpdate?.addEventListener('click', () => void updateLoadedEngine());
  inputName?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void saveCurrentAsNew();
    }
  });

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = btn.getAttribute('data-db-filter');
      currentFilter = f === 'ice' || f === 'hybrid' || f === 'electric' ? f : 'all';
      pendingDeleteId = null;
      renderList();
    });
  });

  inputSearch?.addEventListener('input', () => {
    searchQuery = inputSearch.value || '';
    renderList();
  });

  listEl?.addEventListener('click', async (e) => {
    const target = e.target as HTMLElement | null;
    const btn = target?.closest<HTMLElement>('[data-db-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-db-action');
    const id = Number(btn.getAttribute('data-id'));
    const eng = engines.find((item) => Number(item.id) === id);
    if (!eng) return;
    const t = tDict();

    if (action === 'load') {
      loadEngineById(id);
    } else if (action === 'clone') {
      try {
        await garageRepository.create({
          name: `${eng.name} (Copy)`,
          mode: eng.mode,
          notes: eng.notes || '',
          summary: eng.summary || '',
          peak_power_kw: eng.peak_power_kw || 0,
          peak_torque_nm: eng.peak_torque_nm || 0,
          max_rpm: eng.max_rpm || 0,
          config: eng.config || {},
        });
        await refresh();
        showToast(t.toastCloned);
      } catch {
        showToast(t.toastErr, true);
      }
    } else if (action === 'edit') {
      pendingDeleteId = null;
      editingId = Number(editingId) === id ? null : id;
      renderList();
    } else if (action === 'cancel-edit') {
      editingId = null;
      renderList();
    } else if (action === 'save-edit') {
      const nameInput = listEl.querySelector<HTMLInputElement>(`[data-edit-name="${id}"]`);
      const notesInput = listEl.querySelector<HTMLInputElement>(`[data-edit-notes="${id}"]`);
      const nextName = nameInput ? nameInput.value.trim() : eng.name;
      const nextNotes = notesInput ? notesInput.value.trim() : eng.notes;
      if (!nextName) {
        showToast(t.toastNeedName, true);
        return;
      }
      try {
        await garageRepository.update(id, { name: nextName, notes: nextNotes });
        if (activeLoaded && Number(activeLoaded.id) === id) activeLoaded.name = nextName;
        editingId = null;
        await refresh();
        showToast(t.toastUpdated);
      } catch {
        showToast(t.toastErr, true);
      }
    } else if (action === 'delete') {
      if (Number(pendingDeleteId) !== id) {
        pendingDeleteId = id;
        renderList();
        return;
      }
      pendingDeleteId = null;
      try {
        await garageRepository.delete(id);
        if (activeLoaded && Number(activeLoaded.id) === id) activeLoaded = null;
        await refresh();
        showToast(t.toastDeleted);
      } catch {
        showToast(t.toastErr, true);
      }
    }
  });

  btnExport?.addEventListener('click', () => {
    const t = tDict();
    const blob = new Blob(
      [JSON.stringify({ exported_at: new Date().toISOString(), engines }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dkm-engines-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(t.toastExported);
  });

  if (btnImport && inputImportFile) {
    btnImport.addEventListener('click', () => inputImportFile.click());
    inputImportFile.addEventListener('change', async () => {
      const file = inputImportFile.files?.[0];
      inputImportFile.value = '';
      if (!file) return;
      const t = tDict();
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as unknown;
        const arr = Array.isArray(parsed)
          ? parsed
          : parsed && typeof parsed === 'object' && Array.isArray((parsed as { engines?: unknown[] }).engines)
            ? (parsed as { engines: unknown[] }).engines
            : [];
        const importedCount = await garageRepository.importBulk(arr);
        await refresh();
        showToast(t.toastImported(importedCount));
      } catch {
        showToast(t.toastErr, true);
      }
    });
  }

  void refresh();

  return {
    open(tabMode = 'browse', includeChassis?: boolean) {
      setOpen(true, tabMode === 'save', includeChassis);
    },
    close() {
      setOpen(false);
    },
    refresh,
    syncLang,
  };
}
