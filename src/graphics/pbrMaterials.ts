import type { Color4, MeshType, ScenePart, Spec2 } from './webglCore';

/**
 * Physically-Based Rendering (PBR) material definitions and GPU instancing
 * buffer packer for CAD Realism mode. Pure TypeScript (no WebGL/DOM).
 */
export interface PbrMaterial {
  /** 0 = dielectric (paint, rubber, glass), 1 = conductor (steel, billet, chrome). */
  metallic: number;
  /** Surface micro-roughness in [0.04, 1.0]. */
  roughness: number;
  /** Secondary dielectric clearcoat intensity in [0, 1] (paint, carbon resin, epoxy). */
  clearcoat: number;
  /** Linear HDR emissive multiplier (0 = non-emissive, >0 = self-lit LED/glow). */
  emissive: number;
}

export const PBR_PRESETS = {
  castIron: { metallic: 0.78, roughness: 0.56, clearcoat: 0.0, emissive: 0.0 },
  castAluminum: { metallic: 0.86, roughness: 0.42, clearcoat: 0.0, emissive: 0.0 },
  cncBillet: { metallic: 0.94, roughness: 0.24, clearcoat: 0.0, emissive: 0.0 },
  forgedSteel: { metallic: 0.90, roughness: 0.30, clearcoat: 0.0, emissive: 0.0 },
  chrome: { metallic: 1.0, roughness: 0.07, clearcoat: 0.0, emissive: 0.0 },
  brass: { metallic: 0.95, roughness: 0.22, clearcoat: 0.0, emissive: 0.0 },
  carbonTwill: { metallic: 0.08, roughness: 0.38, clearcoat: 0.75, emissive: 0.0 },
  clearcoatPaint: { metallic: 0.12, roughness: 0.28, clearcoat: 0.85, emissive: 0.0 },
  rubber: { metallic: 0.0, roughness: 0.86, clearcoat: 0.0, emissive: 0.0 },
  epoxyFloor: { metallic: 0.04, roughness: 0.22, clearcoat: 0.78, emissive: 0.0 },
  garageDoorSteel: { metallic: 0.62, roughness: 0.44, clearcoat: 0.22, emissive: 0.0 },
  acousticTile: { metallic: 0.06, roughness: 0.48, clearcoat: 0.18, emissive: 0.0 },
  hazardPaint: { metallic: 0.0, roughness: 0.62, clearcoat: 0.12, emissive: 0.0 },
  grout: { metallic: 0.0, roughness: 0.92, clearcoat: 0.0, emissive: 0.0 },
  temperedGlass: { metallic: 0.05, roughness: 0.06, clearcoat: 1.0, emissive: 0.0 },
  ledEmissive: { metallic: 0.0, roughness: 0.2, clearcoat: 0.0, emissive: 1.45 },
  accentEmissive: { metallic: 0.0, roughness: 0.25, clearcoat: 0.0, emissive: 1.25 },
} as const satisfies Record<string, PbrMaterial>;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/**
 * Maps legacy `[reflectivity, shininess]` + sRGB color to calibrated PBR parameters.
 * Parts with `spec[1] < 0` are treated as HDR emissive surfaces.
 */
export function specToPbr(color: Color4, spec: Spec2): PbrMaterial {
  const refl = Number(spec[0]) || 0;
  const shin = Number(spec[1]) || 0;
  if (shin < 0) {
    return { metallic: 0, roughness: 0.25, clearcoat: 0, emissive: Math.max(0.5, refl) };
  }
  const r = color[0] ?? 0.5;
  const g = color[1] ?? 0.5;
  const b = color[2] ?? 0.5;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC - minC;

  const isMatte = refl < 0.28;
  const isMirror = refl >= 0.78;
  const isClearcoat = !isMirror && refl >= 0.48 && sat > 0.16;

  if (isMatte) {
    return {
      metallic: 0.0,
      roughness: Math.max(0.72, Math.min(0.95, 1.0 - shin / 65)),
      clearcoat: 0.0,
      emissive: 0.0,
    };
  }
  if (isClearcoat) {
    return {
      metallic: 0.14,
      roughness: Math.max(0.16, Math.min(0.45, 0.55 - shin / 160)),
      clearcoat: 0.82,
      emissive: 0.0,
    };
  }
  const metallic = clamp01((refl - 0.30) / 0.52);
  const roughness = Math.max(0.06, Math.min(0.88, 1.0 - (shin - 8) / 76));
  return {
    metallic,
    roughness: isMirror ? Math.min(roughness, 0.16) : roughness,
    clearcoat: 0.0,
    emissive: 0.0,
  };
}

/** Interleaved floats per GPU instance: 3×4 affine matrix (12) + RGBA (4) + PBR (4). */
export const INSTANCE_FLOATS = 20;
export const INSTANCE_STRIDE_BYTES = INSTANCE_FLOATS * 4;

export interface PackedInstancedBatch {
  type: MeshType;
  clipSide: string | null;
  clipLim: number;
  count: number;
  data: Float32Array;
}

/**
 * Groups static environment parts by `(meshType, clipSide, clipLim)` and packs
 * each group into a tightly interleaved Float32Array for `ANGLE_instanced_arrays`.
 */
export function packInstancedBatches(parts: ScenePart[]): PackedInstancedBatch[] {
  const groups = new Map<
    string,
    { type: MeshType; clipSide: string | null; clipLim: number; items: ScenePart[] }
  >();

  for (const part of parts) {
    if (part.mesh) continue; // custom non-primitive meshes stay outside primitive instancing
    const clipSide = part.clipSide || null;
    const clipLim = clipSide ? Math.round((part.clipLim ?? 0) * 1000) / 1000 : 0;
    const key = `${part.type}|${clipSide ?? ''}|${clipLim}`;
    let grp = groups.get(key);
    if (!grp) {
      grp = { type: part.type, clipSide, clipLim, items: [] };
      groups.set(key, grp);
    }
    grp.items.push(part);
  }

  const batches: PackedInstancedBatch[] = [];
  for (const grp of groups.values()) {
    const count = grp.items.length;
    const data = new Float32Array(count * INSTANCE_FLOATS);
    for (let i = 0; i < count; i++) {
      const it = grp.items[i];
      const m = it.model;
      const pbr = it.pbr ?? specToPbr(it.color, it.spec);
      const o = i * INSTANCE_FLOATS;
      // Column-major 4x4 -> 3 row vec4s (each dot(row, vec4(pos, 1)) = world coord)
      data[o + 0] = m[0];
      data[o + 1] = m[4];
      data[o + 2] = m[8];
      data[o + 3] = m[12];
      data[o + 4] = m[1];
      data[o + 5] = m[5];
      data[o + 6] = m[9];
      data[o + 7] = m[13];
      data[o + 8] = m[2];
      data[o + 9] = m[6];
      data[o + 10] = m[10];
      data[o + 11] = m[14];
      // Color RGBA
      data[o + 12] = it.color[0] ?? 1;
      data[o + 13] = it.color[1] ?? 1;
      data[o + 14] = it.color[2] ?? 1;
      data[o + 15] = it.color[3] ?? 1;
      // PBR (metallic, roughness, clearcoat, emissive)
      data[o + 16] = pbr.metallic;
      data[o + 17] = pbr.roughness;
      data[o + 18] = pbr.clearcoat;
      data[o + 19] = pbr.emissive;
    }
    batches.push({
      type: grp.type,
      clipSide: grp.clipSide,
      clipLim: grp.clipLim,
      count,
      data,
    });
  }
  return batches;
}
