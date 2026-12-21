import { beforeEach, describe, expect, it } from 'vitest';
import {
  LocalGarageRepository,
  sanitizeSavedEngineInput,
} from '../src/storage/garageStorage';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string): void {
      store.set(key, String(value));
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    clear(): void {
      store.clear();
    },
  };
}

describe('garageStorage', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it('sanitizes valid and invalid engine payloads', () => {
    expect(sanitizeSavedEngineInput(null)).toBeNull();
    expect(sanitizeSavedEngineInput({ name: 'Test', mode: 'invalid', config: {} })).toBeNull();
    expect(sanitizeSavedEngineInput({ name: 'Test', mode: 'ice', config: [] })).toBeNull();

    const clean = sanitizeSavedEngineInput({
      name: '  RB26DETT  ',
      mode: 'ICE',
      notes: '  Twin turbo  ',
      summary: 'I6 2.6L',
      peak_power_kw: '206',
      peak_torque_nm: 353,
      max_rpm: 8000.4,
      config: { cilindros: 6, formato: 'I' },
    });

    expect(clean).toEqual({
      name: 'RB26DETT',
      mode: 'ice',
      notes: 'Twin turbo',
      summary: 'I6 2.6L',
      peak_power_kw: 206,
      peak_torque_nm: 353,
      max_rpm: 8000,
      config: { cilindros: 6, formato: 'I' },
    });

    const withChassis = sanitizeSavedEngineInput({
      name: 'GT3 Pack',
      mode: 'ice',
      config: { cilindros: 6, formato: 'B' },
      chassis_config: {
        engine_position: 'rear',
        drivetrain_type: 'RWD',
        track_width_mm: 1680,
      },
    });
    expect(withChassis?.chassis_config?.engine_position).toBe('rear');
    expect(withChassis?.chassis_config?.drivetrain_type).toBe('RWD');
    expect(withChassis?.chassis_config?.track_width_mm).toBe(1680);
  });

  it('performs create, list, update, delete, and bulk import in LocalGarageRepository', async () => {
    const repo = new LocalGarageRepository('test_dkm_garage');
    expect(await repo.list()).toEqual([]);

    const first = await repo.create({
      name: 'B18C Type R',
      mode: 'ice',
      notes: 'High-revving NA',
      summary: 'I4 1.8L DOHC',
      peak_power_kw: 147,
      peak_torque_nm: 181,
      max_rpm: 8400,
      config: { cilindros: 4 },
    });
    expect(first.id).toBe(1);

    const second = await repo.create({
      name: 'Taycan EV Unit',
      mode: 'electric',
      notes: '800V 2-speed',
      summary: 'Dual PMSM',
      peak_power_kw: 500,
      peak_torque_nm: 850,
      max_rpm: 16000,
      config: { topology: 'Dual' },
    });
    expect(second.id).toBe(2);

    const listAfterCreate = await repo.list();
    expect(listAfterCreate.map((e) => e.id)).toEqual([2, 1]);

    const updated = await repo.update(first.id, { notes: 'Updated build' });
    expect(updated?.notes).toBe('Updated build');
    expect(await repo.update(999, { notes: 'Missing' })).toBeNull();

    const imported = await repo.importBulk([
      {
        name: 'Hyper Hybrid V6',
        mode: 'hybrid',
        peak_power_kw: 610,
        peak_torque_nm: 740,
        max_rpm: 8500,
        config: { hybrid_enabled: true },
      },
      { name: '', mode: 'ice', config: {} },
    ]);
    expect(imported).toBe(1);
    expect(await repo.list()).toHaveLength(3);

    expect(await repo.delete(first.id)).toBe(true);
    expect(await repo.delete(first.id)).toBe(false);
    expect((await repo.list()).map((e) => e.name)).toEqual(['Hyper Hybrid V6', 'Taycan EV Unit']);
  });

  it('recovers gracefully from malformed localStorage JSON', async () => {
    localStorage.setItem('broken_key', '{not-json');
    const repo = new LocalGarageRepository('broken_key');
    expect(await repo.list()).toEqual([]);
  });
});
