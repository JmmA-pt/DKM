import { appState } from '../state/appState';
import type { AppLang } from '../types/powertrain';
import { setIcon, type IconName } from './icons';

export type Text = Record<AppLang, string>;
export interface MenuGroup {
  label?: Text;
  /** ids of controls (moved with their .campo-grupo) or of whole blocks (moved as they are) */
  items: string[];
}
export interface MenuCategory {
  id: string;
  icon: IconName;
  label: Text;
  groups: MenuGroup[];
  /** Items placed in the horizontal bottom bar alongside the engine dock while this category is open. */
  bottomItems?: string[];
  wide?: boolean;
  bottomBar?: boolean;
}
/** An existing button, moved. */
export interface MenuButton {
  id: string;
  icon: IconName;
  label: Text;
}
export interface PinnedBottomSpec {
  label: Text;
  items: string[];
}
export interface SideMenuConfig {
  categories: MenuCategory[];
  pinnedBottom?: PinnedBottomSpec;
  footer: MenuButton[];
  tools: MenuButton[];
  back: MenuButton;
}
export interface SideMenuHooks {
  /** Called after a category opens, or null when the bar closes. Not called by `open(..., true)`. */
  onSelect(categoryId: string | null): void;
  /** Pixels covered at each side, after every change and on resize. */
  onInset(inset: { left: number; bottom: number }): void;
  /** Esc with the bar already closed. */
  onEscape?(): void;
}
export interface SideMenuHandle {
  open(categoryId: string | null, silent?: boolean): void;
  current(): string | null;
  /** Closes the category if it was open. */
  setVisible(categoryId: string, visible: boolean): void;
  setLang(lang: AppLang): void;
}

const WIDTH_CLOSED = 56;
const WIDTH_OPEN = 360;
const WIDTH_WIDE = 360;
const STRIP_HEIGHT = 56;
/** A select with a longer option than this does not fit in half of the bar. */
const LONG_OPTION = 14;
const MOBILE = '(max-width: 680px)';
const CONTROLS = 'select, input, textarea';

const CLOSE_LABEL: Text = { pt: 'Fechar', en: 'Close' };
const MENU_LABEL: Text = { pt: 'Menu do motor', en: 'Engine menu' };

export function menuItemIds(config: SideMenuConfig): string[] {
  return [
    ...config.categories.flatMap((c) => [
      ...c.groups.flatMap((g) => g.items),
      ...(c.bottomItems ?? []),
    ]),
    ...(config.pinnedBottom?.items ?? []),
  ];
}

export function mountSideMenu(
  shell: HTMLElement,
  config: SideMenuConfig,
  hooks: SideMenuHooks
): SideMenuHandle {
  const layer = shell.querySelector<HTMLElement>('.ui-layer')!;
  const mobile = window.matchMedia(MOBILE);
  const relabel: Array<(lang: AppLang) => void> = [];
  let lang: AppLang = appState.appLang === 'en' ? 'en' : 'pt';
  let current: string | null = null;

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string) {
    const node = document.createElement(tag);
    node.className = className;
    return node;
  }

  function find(id: string): HTMLElement | null {
    const node = document.getElementById(id);
    if (!node) console.warn(`[sideMenu] #${id} not found`);
    return node;
  }

  /** Icon, accessible name and tooltip; data-label is the visible text where CSS shows one. */
  function dress(node: HTMLElement, icon: IconName, label: Text) {
    setIcon(node, icon);
    relabel.push((l) => {
      node.dataset.label = label[l];
      node.title = label[l];
      node.setAttribute('aria-label', label[l]);
    });
  }

  const aside = el('aside', 'side-menu');
  relabel.push((l) => aside.setAttribute('aria-label', MENU_LABEL[l]));

  const closeBtn = el('button', 'side-close');
  closeBtn.type = 'button';
  dress(closeBtn, 'close', CLOSE_LABEL);
  closeBtn.addEventListener('click', () => {
    const last = current;
    open(null);
    if (last) entries.get(last)?.button.focus();
  });

  const scroll = el('div', 'side-scroll');
  const bottomHost = el('div', 'side-bottom-host');
  bottomHost.hidden = true;
  const entries = new Map<
    string,
    {
      category: MenuCategory;
      button: HTMLButtonElement;
      panel: HTMLDivElement;
      bottomPanel: HTMLDivElement | null;
    }
  >();

  function buildBottomHeader(panel: HTMLDivElement, labelText: Text, closable = true) {
    const head = el('div', 'side-bottom-head');
    const title = el('span', 'ficha-titulo');
    relabel.push((l) => (title.textContent = labelText[l]));
    head.append(title);
    if (closable) {
      const closeBottomBtn = el('button', 'side-bottom-close');
      closeBottomBtn.type = 'button';
      dress(closeBottomBtn, 'close', CLOSE_LABEL);
      closeBottomBtn.addEventListener('click', () => {
        const last = current;
        open(null);
        if (last) entries.get(last)?.button.focus();
      });
      head.append(closeBottomBtn);
    }
    panel.append(head);
  }

  for (const category of config.categories) {
    const button = el('button', 'side-cat');
    button.type = 'button';
    const name = el('span', 'side-cat-label');
    button.append(name);
    dress(button, category.icon, category.label);
    relabel.push((l) => (name.textContent = category.label[l]));

    const panel = el('div', category.bottomBar ? 'side-bottom-bar' : 'side-panel');
    panel.id = `${shell.id}-panel-${category.id}`;
    panel.hidden = true;
    button.setAttribute('aria-controls', panel.id);
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => open(current === category.id ? null : category.id));

    if (category.bottomBar) {
      buildBottomHeader(panel, category.label);
    }

    for (const group of category.groups) {
      const label = group.label;
      if (label) {
        const heading = el('h3', 'side-group-label');
        relabel.push((l) => (heading.textContent = label[l]));
        panel.append(heading);
      }
      const grid = el('div', 'side-grid');
      for (const id of group.items) {
        const node = find(id);
        if (!node) continue;
        grid.append(node.matches(CONTROLS) ? node.closest<HTMLElement>('.campo-grupo') ?? node : node);
      }
      panel.append(grid);
    }

    let bottomPanel: HTMLDivElement | null = null;
    if (!category.bottomBar && category.bottomItems && category.bottomItems.length > 0) {
      bottomPanel = el('div', 'side-bottom-bar');
      bottomPanel.id = `${shell.id}-bottom-${category.id}`;
      bottomPanel.hidden = true;
      buildBottomHeader(bottomPanel, category.label);
      const grid = el('div', 'side-grid');
      for (const id of category.bottomItems) {
        const node = find(id);
        if (!node) continue;
        grid.append(node.matches(CONTROLS) ? node.closest<HTMLElement>('.campo-grupo') ?? node : node);
      }
      bottomPanel.append(grid);
      bottomHost.append(bottomPanel);
    }

    if (category.bottomBar) {
      scroll.append(button);
      bottomHost.append(panel);
    } else {
      scroll.append(button, panel);
    }
    entries.set(category.id, { category, button, panel, bottomPanel });
  }

  let pinnedPanel: HTMLDivElement | null = null;
  if (config.pinnedBottom && config.pinnedBottom.items.length > 0) {
    pinnedPanel = el('div', 'side-bottom-bar is-pinned');
    pinnedPanel.id = `${shell.id}-pinned-bottom`;
    buildBottomHeader(pinnedPanel, config.pinnedBottom.label, false);
    const grid = el('div', 'side-grid');
    for (const id of config.pinnedBottom.items) {
      const node = find(id);
      if (!node) continue;
      grid.append(node.matches(CONTROLS) ? node.closest<HTMLElement>('.campo-grupo') ?? node : node);
    }
    pinnedPanel.append(grid);
    bottomHost.append(pinnedPanel);
    bottomHost.hidden = false;
  }

  const footer = el('div', 'side-footer');
  const tools = el('div', 'view-tools');

  function move(target: HTMLElement, spec: MenuButton) {
    const node = find(spec.id);
    if (!node) return;
    node.classList.add('side-moved');
    dress(node, spec.icon, spec.label);
    target.append(node);
  }

  config.footer.forEach((spec) => move(footer, spec));
  config.tools.forEach((spec) => move(tools, spec));

  const back = find(config.back.id);
  if (back) {
    move(layer, config.back);
    back.classList.add('side-back');
  }

  aside.append(closeBtn, scroll, footer);
  layer.append(aside);
  if (config.tools.length > 0) layer.append(tools);
  const dashboard = shell.querySelector<HTMLElement>('.dashboard-container');
  (dashboard ?? layer).append(bottomHost);
  shell.classList.add('has-side-menu');

  function reportInset() {
    const openEntry = current ? entries.get(current) : undefined;
    const isSidePanel = openEntry !== undefined && !openEntry.category.bottomBar;
    const width = !isSidePanel ? WIDTH_CLOSED : openEntry.category.wide ? WIDTH_WIDE : WIDTH_OPEN;
    shell.style.setProperty('--side-menu-width', `${width}px`);
    if (document.body.classList.contains('clear-view-active')) {
      hooks.onInset({ left: 0, bottom: 0 });
    } else if (mobile.matches) {
      // The engine panel is a strip above the bar; an open category covers it.
      const strip = shell.querySelector<HTMLElement>('.engine-panel')?.offsetHeight ?? 0;
      const openH = Math.max(
        openEntry?.panel.offsetHeight ?? 0,
        openEntry?.bottomPanel?.offsetHeight ?? 0
      );
      hooks.onInset({ left: 0, bottom: STRIP_HEIGHT + Math.max(strip, openH) });
    } else {
      const bottom = !bottomHost.hidden ? bottomHost.offsetHeight : 0;
      hooks.onInset({ left: width, bottom });
    }
  }

  /** Lets long selects take the whole width of the bar. */
  function fitColumns(panel: HTMLElement) {
    panel.querySelectorAll('select').forEach((field) => {
      const long = Array.from(field.options).some((o) => o.text.length > LONG_OPTION);
      field.closest('.campo-grupo')?.classList.toggle('side-long', long);
    });
  }

  function hideNotApplicable() {
    [aside, bottomHost].forEach((root) => {
      root.querySelectorAll<HTMLElement>('.campo-grupo').forEach((group) => {
        const fields = Array.from(group.querySelectorAll<HTMLInputElement>(CONTROLS));
        const hide =
          !group.hasAttribute('data-keep') &&
          fields.length > 0 &&
          fields.every((f) => f.disabled);
        group.classList.toggle('side-na', hide);
      });
    });
  }

  function open(categoryId: string | null, silent = false) {
    const entry = categoryId ? entries.get(categoryId) : undefined;
    const next = entry && !entry.button.hidden ? entry.category.id : null;
    const changed = next !== current;
    current = next;
    entries.forEach(({ category, button, panel, bottomPanel }) => {
      const active = category.id === next;
      panel.hidden = !active;
      if (bottomPanel) bottomPanel.hidden = !active;
      button.classList.toggle('ativo', active);
      button.setAttribute('aria-expanded', String(active));
    });
    const isSidePanel = next !== null && entry !== undefined && !entry.category.bottomBar;
    const isCategoryBottomBar =
      next !== null &&
      entry !== undefined &&
      (Boolean(entry.category.bottomBar) || entry.bottomPanel !== null);
    if (pinnedPanel) pinnedPanel.hidden = isCategoryBottomBar;
    const isBottomBar = isCategoryBottomBar || pinnedPanel !== null;
    aside.classList.toggle('is-open', isSidePanel);
    bottomHost.hidden = !isBottomBar;
    if (next !== null && entry) {
      fitColumns(entry.panel);
      if (entry.bottomPanel) fitColumns(entry.bottomPanel);
      if (isSidePanel) {
        entry.panel.scrollIntoView({ block: 'nearest' });
      }
      entry.button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    reportInset();
    if (changed && !silent) hooks.onSelect(next);
  }

  function setVisible(categoryId: string, visible: boolean) {
    const entry = entries.get(categoryId);
    if (!entry) return;
    entry.button.hidden = !visible;
    if (!visible && current === categoryId) open(null);
  }

  function setLang(next: AppLang) {
    lang = next === 'en' ? 'en' : 'pt';
    relabel.forEach((apply) => apply(lang));
    const entry = current ? entries.get(current) : undefined;
    if (entry) fitColumns(entry.panel);
  }

  scroll.addEventListener('keydown', (e) => {
    const step =
      e.key === 'ArrowDown' || e.key === 'ArrowRight'
        ? 1
        : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
          ? -1
          : 0;
    const buttons = Array.from(entries.values(), (v) => v.button).filter((b) => !b.hidden);
    const at = buttons.indexOf(e.target as HTMLButtonElement);
    if (!step || at < 0) return;
    e.preventDefault();
    buttons[(at + step + buttons.length) % buttons.length].focus();
  });

  // A button that keeps the focus after a mouse click would take the Space key from the throttle.
  shell.addEventListener('click', (e) => {
    if (e.detail > 0) (e.target as Element).closest('button')?.blur();
  });

  // Capture: runs before the handlers that close modals and Clear View, so their state is still visible.
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || shell.hidden) return;
      if (document.body.classList.contains('clear-view-active')) return;
      const modalOpen = ['settings-backdrop', 'db-backdrop', 'guide-backdrop'].some((id) => {
        const modal = document.getElementById(id);
        return modal !== null && !modal.hidden;
      });
      if (modalOpen) return;
      if (current === null) {
        hooks.onEscape?.();
        return;
      }
      const last = current;
      const hadFocus = aside.contains(document.activeElement);
      open(null);
      if (hadFocus) entries.get(last)?.button.focus();
    },
    true
  );

  new MutationObserver((records) => {
    const relevant = records.some(
      (r) => r.type === 'attributes' || Array.from(r.addedNodes).some((n) => n.nodeType === 1)
    );
    if (relevant) hideNotApplicable();
  }).observe(aside, { subtree: true, childList: true, attributeFilter: ['disabled'] });

  // Clear View hides the bar, so nothing is covered then.
  let wasClear = document.body.classList.contains('clear-view-active');
  new MutationObserver(() => {
    const isClear = document.body.classList.contains('clear-view-active');
    if (isClear === wasClear) return;
    wasClear = isClear;
    reportInset();
  }).observe(document.body, { attributeFilter: ['class'] });

  // The height of the mobile sheet / bottom bar follows its contents.
  const sheetObserver = new ResizeObserver(() => {
    reportInset();
  });
  entries.forEach(({ panel }) => sheetObserver.observe(panel));
  sheetObserver.observe(bottomHost);
  // The menu is made while the shell is hidden: measure again when it shows.
  sheetObserver.observe(aside);
  window.addEventListener('resize', reportInset);

  setLang(lang);
  hideNotApplicable();
  open(null, true);

  return { open, current: () => current, setVisible, setLang };
}
