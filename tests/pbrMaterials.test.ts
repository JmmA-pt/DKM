import { describe, expect, it } from 'vitest';
import {
  INSTANCE_FLOATS,
  packInstancedBatches,
  PBR_PRESETS,
  specToPbr,
} from '../src/graphics/pbrMaterials';
import type { ScenePart } from '../src/graphics/webglCore';

function identityWithPos(x: number, y: number, z: number): Float32Array {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
}

describe('PBR materials and garage GPU instancing packer', () => {
  it('maps legacy Spec2 materials into physically valid PBR metallic/roughness/clearcoat/emissive ranges', () => {
    const matte = specToPbr([0.08, 0.09, 0.11, 1], [0.22, 16]);
    expect(matte.metallic).toBe(0);
    expect(matte.roughness).toBeGreaterThan(0.7);
    expect(matte.emissive).toBe(0);

    const paint = specToPbr([0.84, 0.18, 0.14, 1], [0.64, 52]);
    expect(paint.clearcoat).toBeGreaterThan(0.7);
    expect(paint.metallic).toBeLessThan(0.3);

    const chrome = specToPbr([0.82, 0.85, 0.90, 1], [0.90, 82]);
    expect(chrome.metallic).toBeGreaterThan(0.9);
    expect(chrome.roughness).toBeLessThan(0.2);

    const led = specToPbr([0.94, 0.97, 1.0, 1], [1.45, -1.0]);
    expect(led.emissive).toBeCloseTo(1.45, 4);

    for (const preset of Object.values(PBR_PRESETS)) {
      expect(preset.metallic).toBeGreaterThanOrEqual(0);
      expect(preset.metallic).toBeLessThanOrEqual(1);
      expect(preset.roughness).toBeGreaterThanOrEqual(0.04);
      expect(preset.roughness).toBeLessThanOrEqual(1);
      expect(preset.clearcoat).toBeGreaterThanOrEqual(0);
      expect(preset.clearcoat).toBeLessThanOrEqual(1);
      expect(preset.emissive).toBeGreaterThanOrEqual(0);
    }
  });

  it('packs repeated garage primitives into instanced batches grouped by mesh type and clip plane', () => {
    const parts: ScenePart[] = [];
    // 60 wall tiles on negZ, 60 on posZ, 12 floor seams, 8 hex bolts -> should collapse to 4 batches
    for (let i = 0; i < 60; i++) {
      parts.push({
        type: 'bevelBox',
        model: identityWithPos(i, 1, -7.6),
        color: [0.2, 0.21, 0.22, 1],
        spec: [0.6, 50],
        clipSide: 'negZ',
        clipLim: -7.28,
        pbr: PBR_PRESETS.acousticTile,
      });
      parts.push({
        type: 'bevelBox',
        model: identityWithPos(i, 1, 7.6),
        color: [0.2, 0.21, 0.22, 1],
        spec: [0.6, 50],
        clipSide: 'posZ',
        clipLim: 7.28,
        pbr: PBR_PRESETS.acousticTile,
      });
    }
    for (let i = 0; i < 12; i++) {
      parts.push({
        type: 'box',
        model: identityWithPos(i, -1.62, 0),
        color: [0.03, 0.03, 0.04, 1],
        spec: [0.22, 16],
        clipSide: 'floor',
        clipLim: -1.64,
        pbr: PBR_PRESETS.grout,
      });
    }
    for (let i = 0; i < 8; i++) {
      parts.push({
        type: 'hex',
        model: identityWithPos(i * 0.5, -1.5, 0),
        color: [0.8, 0.84, 0.9, 1],
        spec: [0.88, 74],
        pbr: PBR_PRESETS.chrome,
      });
    }

    const batches = packInstancedBatches(parts);
    expect(batches).toHaveLength(4);
    const totalInstances = batches.reduce((s, b) => s + b.count, 0);
    expect(totalInstances).toBe(140);

    const boltBatch = batches.find((b) => b.type === 'hex')!;
    expect(boltBatch.count).toBe(8);
    expect(boltBatch.data.length).toBe(8 * INSTANCE_FLOATS);
    // Instance 2 translation x = 1.0, y = -1.5, z = 0; PBR metallic = 1.0 (chrome)
    const o = 2 * INSTANCE_FLOATS;
    expect(boltBatch.data[o + 3]).toBeCloseTo(1.0);
    expect(boltBatch.data[o + 7]).toBeCloseTo(-1.5);
    expect(boltBatch.data[o + 11]).toBeCloseTo(0);
    expect(boltBatch.data[o + 16]).toBeCloseTo(PBR_PRESETS.chrome.metallic);
    expect(boltBatch.data[o + 17]).toBeCloseTo(PBR_PRESETS.chrome.roughness);
  });
});
