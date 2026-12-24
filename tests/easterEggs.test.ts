import { afterEach, describe, expect, it } from 'vitest';
import {
  ENGINE_EASTER_EGGS,
  getDiscoveredEasterEggIds,
  getDiscoveredSecretModes,
  markSecretModeDiscovered,
} from '../src/physics/easterEggs';
import { EXHAUST_MUFFLERS } from '../src/physics/icePhysics';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

describe('getDiscoveredEasterEggIds and secret modes', () => {
  const origWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

  afterEach(() => {
    if (origWindow) {
      Object.defineProperty(globalThis, 'window', origWindow);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  });

  it('unlocks all secret engines and Steam/Jet modes on localhost', () => {
    const storage = createMemoryStorage({
      dkm_discovered_secrets_v2: JSON.stringify(['freedom_v8']),
    });
    Object.defineProperty(globalThis, 'window', {
      value: { location: { hostname: 'localhost' }, localStorage: storage },
      configurable: true,
    });

    const ids = getDiscoveredEasterEggIds();
    expect(ids).toEqual(ENGINE_EASTER_EGGS.map((e) => e.id));
    expect(JSON.parse(storage.getItem('dkm_discovered_secrets_v2')!)).toEqual(ids);
    expect(getDiscoveredSecretModes()).toEqual(['steam', 'jet']);
    expect(JSON.parse(storage.getItem('dkm_discovered_secret_modes_v1')!)).toEqual(['steam', 'jet']);
  });

  it('preserves stored discovery lists on non-localhost hosts until unlocked', () => {
    const storage = createMemoryStorage({
      dkm_discovered_secrets_v2: JSON.stringify(['freedom_v8']),
    });
    Object.defineProperty(globalThis, 'window', {
      value: { location: { hostname: 'dkm.example.com' }, localStorage: storage },
      configurable: true,
    });

    expect(getDiscoveredEasterEggIds()).toEqual(['freedom_v8']);
    expect(getDiscoveredSecretModes()).toEqual([]);
    expect(markSecretModeDiscovered('steam')).toBe(true);
    expect(getDiscoveredSecretModes()).toEqual(['steam']);
  });

  it('assigns an explicit valid exhaust_muffler to every secret engine', () => {
    const valid = new Set<string>(EXHAUST_MUFFLERS);
    for (const egg of ENGINE_EASTER_EGGS) {
      expect(egg.config.exhaust_muffler, egg.id).toBeTruthy();
      expect(valid.has(egg.config.exhaust_muffler!), `${egg.id}: ${egg.config.exhaust_muffler}`).toBe(
        true
      );
    }
  });
});
