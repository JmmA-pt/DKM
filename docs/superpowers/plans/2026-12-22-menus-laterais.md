# Menus laterais Implementation Plan

**Goal:** Replace numbered bottom menus, top tabs and the engine dock with an icon side bar and one small engine panel, so the 3D engine is visible.

**Architecture:** Existing form controls keep their ids and listeners and are *moved* in the DOM at start-up into the side bar (`mountSideMenu`) and into the panel (`mountEnginePanel`). Controllers keep their "page" API because `main.ts` and the Fine Tuner use it. The camera is told how many pixels are covered (`setViewInset`).

**Tech Stack:** TypeScript, Vite 6, Vitest 3 (node environment, no DOM), plain CSS. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-menus-laterais-design.md`

## Global Constraints

- Shells in scope: `app-ice` (combustion and hybrid), `app-ev`, `app-chassis`, `app-track`. `app-steam` and `app-jet` must look and behave exactly as before.
- No option may disappear; every control keeps its id, its value and its listeners. Never clone a control: move it.
- No numbers in menu titles, no page arrows, no page dots.
- UI text in European Portuguese and English. Sentence case. Plain words.
- Side bar 56 px closed, 300 px open (360 px for a `wide` category). Only one category open at a time.
- Engine panel at most 240 × 112 px on desktop, in the bottom right corner, with controls at least 30 px high (40 px under 680 px width).
- Source files in `src/` and `index.html` use CRLF. Keep it. New files use CRLF too.
- No new dependencies. No commits. Touch only the files your task owns.
- Colours and fonts come from the existing CSS variables in `src/styles/base.css`.
- Respect `prefers-reduced-motion`. Everything reachable by keyboard, icon-only buttons have `aria-label` and `title`.

## Review Focus

- A control disabled because it does not apply is hidden; a control disabled by the exploded-view read-only lock must stay visible.
- Opening Fine Tuner from `main.ts` through `setPage(4)` / `setPage(6)` must open that category; closing it must not leave `fine-tuner-page-open` on the body.
- Switching language with the bar open updates category names and tooltips.
- Combustion ↔ hybrid switches show and hide "Parte elétrica", also when it is the open category.
- Steam and jet keep the old dock, tachometer setting and Clear View.

## Shared interfaces (exact)

```ts
// src/ui/icons.ts
export type IconName =
  | 'block' | 'crank' | 'valve' | 'intake' | 'fuel' | 'exhaust' | 'gearbox' | 'electric' | 'chart' | 'tuner'
  | 'stator' | 'rotor' | 'inverter' | 'battery'
  | 'car' | 'weight' | 'drivetrain' | 'brake' | 'suspension'
  | 'track' | 'lap'
  | 'garage' | 'saved' | 'settings' | 'back' | 'close'
  | 'cut' | 'explode' | 'rotate' | 'reset' | 'all' | 'eye'
  | 'power' | 'slow' | 'horn';
/** Draws the icon as a CSS mask, so that code which rewrites the element's text does not remove it. */
export function setIcon(el: HTMLElement, name: IconName): void; // sets data-icon and --icon: url("data:image/svg+xml,...")

// src/ui/sideMenu.ts
export type Text = Record<AppLang, string>;
export interface MenuGroup { label?: Text; /** ids of controls (moved with their .campo-grupo) or of whole blocks (moved as they are) */ items: string[] }
export interface MenuCategory { id: string; icon: IconName; label: Text; groups: MenuGroup[]; wide?: boolean }
export interface MenuButton { id: string; icon: IconName; label: Text } // an existing button, moved
export interface SideMenuConfig { categories: MenuCategory[]; footer: MenuButton[]; tools: MenuButton[]; back: MenuButton }
export interface SideMenuHooks {
  /** Called after a category opens, or null when the bar closes. Not called by `open(..., true)`. */
  onSelect(categoryId: string | null): void;
  /** Pixels covered at each side, after every change and on resize. */
  onInset(inset: { left: number; bottom: number }): void;
}
export interface SideMenuHandle {
  open(categoryId: string | null, silent?: boolean): void;
  current(): string | null;
  setVisible(categoryId: string, visible: boolean): void; // closes it if it was open
  setLang(lang: AppLang): void;
}
export function mountSideMenu(shell: HTMLElement, config: SideMenuConfig, hooks: SideMenuHooks): SideMenuHandle;
export function menuItemIds(config: SideMenuConfig): string[]; // pure, for tests

// src/ui/enginePanel.ts
export interface EnginePanelIds { power: string; powerLabel?: string; throttle?: string; slowMo?: string; rpmPill: string; gearPill?: string; phases?: string; extra?: string[] }
export interface EnginePanelReading { on: boolean; power: number; torque: number; maxPower: number; maxTorque: number; powerUnit: string; torqueUnit: string }
export interface EnginePanelHandle { update(r: EnginePanelReading): void; setLang(lang: AppLang): void }
export function mountEnginePanel(shell: HTMLElement, ids: EnginePanelIds, onOpenResults: () => void): EnginePanelHandle;
export function fillPercent(value: number, max: number): number; // pure: 0..100, 0 for bad input

// src/ui/tachometerGauge.ts
createTachometerGauge(pillEl, { analogOnly?: boolean }) // analogOnly: 'digital' counts as 'mix'; never touches the dock

// src/graphics/webglCore.ts
public setViewInset(inset: { left?: number; right?: number; bottom?: number }): void; // CSS px, eased; default 0
```

DOM the two mounts create inside `.ui-layer` of the shell: `aside.side-menu` (left), `div.view-tools` (top right), the back button (`.side-back`, top left, beside the bar), `div.engine-panel` (bottom right). The shell gets the class `has-side-menu`. Old containers (`.topbar-row`, `.config-bar-inferior`, `.engine-action-dock`, `.cyl-phase-hud`, `.panels-right-col`) stay in the document, hidden by CSS under `.has-side-menu`, because code still reads elements in them.

## Task 1: side bar

**Files:** create `src/ui/icons.ts`, `src/ui/sideMenu.ts`, `tests/sideMenu.test.ts`; write `src/styles/sideMenu.css`; modify `src/ui/clearView.ts`, `src/ui/partInspect.ts` (selector for the read-only lock only).

- [x] Icons, menu, footer, tools, back button, language, keyboard (arrows between categories, Enter/Space, Esc closes the bar unless a modal is open or Clear View is active), remembered open category for the visit (module variable per shell).
- [x] A category's groups are laid out in two columns; items that are not a `.campo-grupo` control span both. Range + number controls and wide selects still readable at 300 px.
- [x] Hide the `.campo-grupo` of a control that is disabled for not applying: `disabled && !(body.exploded-view-locked && dataset.preExplodeDisabled !== '1')`. Follow changes with one MutationObserver on `disabled`. Exception: a control whose `.campo-grupo` has `data-keep` stays visible.
- [x] Clear View: in `has-side-menu` shells the toggle lives in `.view-tools` and the chassis garage button in the footer (found by the classes `btn-clear-view-bottom` / `btn-chassis-garage-bottom`; give both buttons an id per shell: `clear-view-<shell id>`, `chassis-garage-<shell id>`). While Clear View is on only that toggle stays visible in these shells.
- [x] Mobile (`max-width: 680px`): the bar is a horizontal strip at the bottom, 56 px high, scrollable; the open category is a sheet above it, at most 45vh, scrollable. `onInset` reports `bottom` instead of `left`.
- [x] Test the pure helpers (`menuItemIds`, the hide rule as a pure function `isNotApplicable(disabled, locked, preExplodeDisabled)`), and that every icon used exists.

## Task 2: engine panel

**Files:** create `src/ui/enginePanel.ts`, `tests/enginePanel.test.ts`; write `src/styles/enginePanel.css`; modify `src/ui/tachometerGauge.ts`, `src/state/appState.ts`, `src/ui/launcher.ts`, `src/i18n/common.ts`, `index.html` (settings row `settings-tach-row` only).

- [x] Layout, at most 240 × 112 px: dial of 80 px at the left with the rpm number inside; at its right two rows (power, torque), each with the present value, unit, small maximum and a 3 px bar; below, one 30 px row: power button (icon, green when on), throttle slider, gear with − and +, slow motion (icon). The two rows are one button that opens Results.
- [x] With the engine off the rows show the maxima and the bars are empty.
- [x] Cylinder phases as 7 px dots in one line across the top of the panel, only with the engine on; up to 16 fit. Existing pills are restyled, names in the tooltip.
- [x] Settings: the digital choice goes away; the two choices are analogue with number (`mix`) and analogue without (`analog`). A stored `digital` stays stored, so steam and jet do not change, and shows as "with number".
- [x] Mobile: one strip above the side bar's strip, dial 56 px, controls 40 px high.

## Task 3: camera

**Files:** `src/graphics/webglCore.ts`, `src/graphics/viewInset.ts`, `tests/viewInset.test.ts`.

- [x] Off-axis projection moves the picture to the centre of the free area, the distance grows so the engine fits; eased; hover picking keeps working; nothing changes with an inset of 0.

## Task 4: combustion and hybrid

**Files:** create `src/ui/menus/iceMenu.ts`; modify `src/ui/iceController.ts`, `src/i18n/ice.ts`.

## Task 5: electric

**Files:** create `src/ui/menus/evMenu.ts`; modify `src/ui/evController.ts`, `src/i18n/ev.ts`, `src/styles/ev.css`.

## Task 6: chassis

**Files:** create `src/ui/menus/chassisMenu.ts`; modify `src/ui/chassisController.ts`, `src/styles/chassis.css`.

## Task 7: track

**Files:** create `src/ui/menus/trackMenu.ts`; modify `src/ui/trackModeController.ts`.

## Task 8: Fine Tuner in the bar

**Files:** modify `src/ui/fineTunerPanel.ts`, `src/styles/modals.css`.

- [x] The AI panel goes under the Fine Tuner controls, in the same mount, for the three shells. Everything readable in 336 px.

Tasks 4 to 7 each:

- [x] Menu data exactly as the categories table in the spec.
- [x] Selecting a category maps to the old page number (Results → results page, Fine Tuner → its page, any other → 0) and to the matching 3D view (gearbox, exhaust, electric, battery, otherwise engine). `setPage(n)` opens the matching category; `getPage()` keeps its meaning.
- [x] The charts redraw when Results opens, at the size of the bar.
- [x] `setRightPanelVisible(false)`; `onInset` → `viewer.setViewInset`.
- [x] `enginePanel.update` from the function that already refreshes the rpm, in the present unit mode.
- [x] Remove code that only served the page arrows, the dots and the popovers' open state.

## Task 9: coverage test and verification (controller)

- [x] `tests/menuCoverage.test.ts`: for every shell, each `select`/`input` that was in the old pages and popovers is in exactly one category.
- [x] Visual check, coverage of the screen, tests, types, build.
