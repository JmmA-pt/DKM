import { sanitizeChassisConfig } from '../physics/chassisPhysics';
import type { ChassisConfig, EngineMode, SavedEngine } from '../types/powertrain';

export const GARAGE_STORAGE_KEY = 'dkm_engines_db_v1';

export type NewEnginePayload = Omit<SavedEngine, 'id' | 'created_at' | 'updated_at'>;
export type UpdateEnginePayload = Partial<NewEnginePayload>;

export interface GarageRepository {
  list(): Promise<SavedEngine[]>;
  create(payload: NewEnginePayload): Promise<SavedEngine>;
  update(id: number, payload: UpdateEnginePayload): Promise<SavedEngine | null>;
  delete(id: number): Promise<boolean>;
  importBulk(items: unknown[]): Promise<number>;
}

const VALID_MODES = new Set<EngineMode>(['ice', 'hybrid', 'electric']);

export function sanitizeSavedEngineInput(raw: unknown): NewEnginePayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = String(obj.name ?? '').trim().slice(0, 120);
  const mode = String(obj.mode ?? '').trim().toLowerCase() as EngineMode;
  if (!name || !VALID_MODES.has(mode)) return null;
  if (!obj.config || typeof obj.config !== 'object' || Array.isArray(obj.config)) return null;

  const hasChassis =
    obj.chassis_config &&
    typeof obj.chassis_config === 'object' &&
    !Array.isArray(obj.chassis_config);

  return {
    name,
    mode,
    notes: String(obj.notes ?? '').trim().slice(0, 500),
    summary: String(obj.summary ?? '').trim().slice(0, 240),
    peak_power_kw: Number(obj.peak_power_kw) || 0,
    peak_torque_nm: Number(obj.peak_torque_nm) || 0,
    max_rpm: Math.round(Number(obj.max_rpm) || 0),
    config: obj.config as Record<string, unknown>,
    ...(hasChassis
      ? { chassis_config: sanitizeChassisConfig(obj.chassis_config as Partial<ChassisConfig>) }
      : {}),
  };
}

export class LocalGarageRepository implements GarageRepository {
  private readonly storageKey: string;

  constructor(storageKey = GARAGE_STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  private readAll(): SavedEngine[] {
    try {
      const raw = localStorage.getItem(this.storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as SavedEngine[]) : [];
    } catch {
      return [];
    }
  }

  private writeAll(arr: SavedEngine[]): void {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(arr));
    } catch {
      // Ignore storage quota errors
    }
  }

  public async list(): Promise<SavedEngine[]> {
    return this.readAll();
  }

  public async create(payload: NewEnginePayload): Promise<SavedEngine> {
    const list = this.readAll();
    const now = new Date().toISOString();
    const nextId = list.reduce((mx, it) => Math.max(mx, Number(it.id) || 0), 0) + 1;
    const item: SavedEngine = {
      id: nextId,
      ...payload,
      created_at: now,
      updated_at: now,
    };
    list.unshift(item);
    this.writeAll(list);
    return item;
  }

  public async update(id: number, payload: UpdateEnginePayload): Promise<SavedEngine | null> {
    const list = this.readAll();
    const idx = list.findIndex((it) => Number(it.id) === Number(id));
    if (idx < 0) return null;
    const updated: SavedEngine = {
      ...list[idx],
      ...payload,
      updated_at: new Date().toISOString(),
    };
    list[idx] = updated;
    this.writeAll(list);
    return updated;
  }

  public async delete(id: number): Promise<boolean> {
    const prev = this.readAll();
    const next = prev.filter((it) => Number(it.id) !== Number(id));
    this.writeAll(next);
    return next.length < prev.length;
  }

  public async importBulk(items: unknown[]): Promise<number> {
    let importedCount = 0;
    for (const raw of items) {
      const clean = sanitizeSavedEngineInput(raw);
      if (clean) {
        await this.create(clean);
        importedCount += 1;
      }
    }
    return importedCount;
  }
}

export const garageRepository = new LocalGarageRepository();
