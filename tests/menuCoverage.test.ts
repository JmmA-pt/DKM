import { describe, expect, it } from 'vitest';
import html from '../index.html?raw';
import { menuItemIds, type SideMenuConfig } from '../src/ui/sideMenu';
import { ICE_MENU } from '../src/ui/menus/iceMenu';
import { EV_MENU } from '../src/ui/menus/evMenu';
import { CHASSIS_MENU } from '../src/ui/menus/chassisMenu';
import { TRACK_MENU } from '../src/ui/menus/trackMenu';

/** The html of one engine shell, without its engine dock (those controls live in the engine panel). */
function shellHtml(id: string): string {
  const start = html.indexOf(`<div id="${id}"`);
  const next = html.indexOf('class="app-mode-shell', start + 80);
  return html.slice(start, next > 0 ? next : undefined);
}

/** Every option of a shell: selects and inputs, except the throttle and the shared Fine Tuner and settings. */
function optionIds(shell: string): string[] {
  return [...shell.matchAll(/<(?:select|input)\b[^>]*?\bid="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((id) => !id.endsWith('range-throttle') && !/^(ft|settings)-/.test(id));
}

/** The html of the block an item stands for: the control's own field, or the block with that id. */
function blockHtml(shell: string, id: string): string {
  const at = shell.indexOf(`id="${id}"`);
  if (at < 0) return '';
  const isControl = /<(?:select|input)\b[^<]*$/.test(shell.slice(0, at));
  const start = isControl ? shell.lastIndexOf('<div class="campo-grupo', at) : shell.lastIndexOf('<', at);
  let depth = 0;
  const tag = /^<([a-z]+)/.exec(shell.slice(start))?.[1] ?? 'div';
  const tags = new RegExp(`<(/?)${tag}\\b`, 'g');
  tags.lastIndex = start;
  for (let m = tags.exec(shell); m; m = tags.exec(shell)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return shell.slice(start, m.index);
  }
  return shell.slice(start);
}

const MENUS: [string, SideMenuConfig][] = [
  ['app-ice', ICE_MENU],
  ['app-ev', EV_MENU],
  ['app-chassis', CHASSIS_MENU],
  ['app-track', TRACK_MENU],
];

describe.each(MENUS)('side menu of %s', (shellId, menu) => {
  const shell = shellHtml(shellId);

  it('only names things that exist in the page', () => {
    const buttons = [...menu.footer, ...menu.tools, menu.back].map((b) => b.id);
    const made = /^(clear-view|chassis-garage)-/; // created by clearView.ts
    const missing = [...menuItemIds(menu), ...buttons].filter(
      (id) => !made.test(id) && !shell.includes(`id="${id}"`)
    );
    expect(missing).toEqual([]);
  });

  it('shows every option exactly once', () => {
    const blocks = menuItemIds(menu).map((id) => blockHtml(shell, id));
    const wrong = optionIds(shell)
      .map((id) => [id, blocks.filter((b) => b.includes(`id="${id}"`)).length] as const)
      .filter(([, n]) => n !== 1);
    expect(wrong).toEqual([]);
  });

  it('has no numbers in its names and both languages', () => {
    for (const c of menu.categories) {
      expect(c.label.pt && c.label.en).toBeTruthy();
      expect(`${c.label.pt}${c.label.en}`).not.toMatch(/\d/);
    }
  });
});
