import { describe, expect, it } from 'vitest';
import { ICON_PATHS, setIcon, type IconName } from '../src/ui/icons';
import { menuItemIds, type SideMenuConfig } from '../src/ui/sideMenu';

const text = { pt: 'a', en: 'b' };

describe('menuItemIds', () => {
  it('lists category items in order, keeping duplicates, without footer, tools or back', () => {
    const config: SideMenuConfig = {
      categories: [
        {
          id: 'c1',
          icon: 'block',
          label: text,
          groups: [{ items: ['a', 'b'] }, { items: ['c'] }],
          bottomItems: ['d'],
        },
        { id: 'c2', icon: 'crank', label: text, groups: [{ items: ['a'] }] },
      ],
      pinnedBottom: { label: text, items: ['p'] },
      footer: [{ id: 'f', icon: 'saved', label: text }],
      tools: [{ id: 't', icon: 'cut', label: text }],
      back: { id: 'k', icon: 'back', label: text },
    };
    expect(menuItemIds(config)).toEqual(['a', 'b', 'c', 'd', 'a', 'p']);
  });
});

describe('setIcon', () => {
  it('draws every icon as a CSS mask', () => {
    const names = Object.keys(ICON_PATHS) as IconName[];
    expect(names.length).toBe(35);
    for (const name of names) {
      const props: Record<string, string> = {};
      const el = {
        dataset: {} as Record<string, string>,
        style: { setProperty: (k: string, v: string) => (props[k] = v) },
      };
      setIcon(el as unknown as HTMLElement, name);
      expect(el.dataset.icon).toBe(name);
      expect(props['--icon']).toMatch(/^url\("data:image\/svg\+xml,[^"]+"\)$/);
      expect(ICON_PATHS[name].length).toBeGreaterThan(0);
    }
  });
});
