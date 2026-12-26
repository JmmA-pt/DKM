import { describe, expect, it } from 'vitest';
import { buildRimMesh, buildTireMesh, POLISHED_LIP, WHEEL_UNITS_PER_MM } from '../src/graphics/wheelMesh';
import type { MeshData } from '../src/graphics/webglCore';
import type { TireCompound, WheelDesign } from '../src/types/powertrain';
import { checkSolid } from './engineFixtures';

const DESIGNS: WheelDesign[] = ['multi_spoke', 'five_spoke', 'mesh', 'steel_holes', 'aero_cover', 'beadlock',
  'fuchs', 'montecarlo', 'f40', 'teledial', 'bbs_rs', 'minilite', 'te37', 'wire',
  'oz_ultraleggera', 'oz_superturismo', 'oz_rally'];
const COMPOUNDS: TireCompound[] = ['eco', 'touring', 'sport', 'semi_slick', 'slick', 'wet', 'all_terrain', 'drag'];
const DETAILS = ['hi', 'lo'] as const;

// rim inches, section width mm, aspect
const SIZES = [[13, 155, 25], [13, 155, 80], [17, 225, 45], [22, 355, 25], [22, 355, 60]].map(
  ([inch, width, aspect]) => {
    const rimR = inch * 12.7 * WHEEL_UNITS_PER_MM;
    return {
      name: `${width}/${aspect} R${inch}`,
      rimR,
      halfW: (width / 2) * WHEEL_UNITS_PER_MM,
      outerR: rimR + ((width * aspect) / 100) * WHEEL_UNITS_PER_MM,
    };
  }
);

function bounds(mesh: MeshData): { minR: number; maxR: number; maxZ: number } {
  let minR = Infinity;
  let maxR = 0;
  let maxZ = 0;
  for (let i = 0; i < mesh.pos.length; i += 3) {
    const r = Math.hypot(mesh.pos[i], mesh.pos[i + 1]);
    minR = Math.min(minR, r);
    maxR = Math.max(maxR, r);
    maxZ = Math.max(maxZ, Math.abs(mesh.pos[i + 2]));
  }
  return { minR, maxR, maxZ };
}

describe('wheel procedural solids (wheelMesh)', () => {
  it.each(SIZES)('builds closed tyres inside their section, for every compound ($name)', (size) => {
    for (const compound of COMPOUNDS) {
      for (const detail of DETAILS) {
        const label = `tyre ${compound} ${size.name} ${detail}`;
        const mesh = buildTireMesh({ ...size, compound }, detail);
        checkSolid(mesh, label);
        const b = bounds(mesh);
        expect(b.maxR, label).toBeLessThanOrEqual(size.outerR + 1e-6);
        expect(b.maxR, label).toBeGreaterThan(size.outerR - 1e-5);
        expect(b.minR, label).toBeGreaterThan(size.rimR - 1e-6);
        expect(b.maxZ, label).toBeLessThanOrEqual(size.halfW + 0.004 + 1e-6);
        expect(mesh.idx.length / 3, label).toBeLessThanOrEqual(detail === 'hi' ? 6500 : 1200);
      }
    }
  });

  it.each(SIZES)('builds closed rims that leave the caliper zone free ($name)', (size) => {
    for (const faceBackZ of [-0.01, size.halfW * 0.4, size.halfW * 0.75]) {
      for (const design of DESIGNS) {
        for (const detail of DETAILS) {
          const label = `rim ${design} ${size.name} back ${faceBackZ.toFixed(3)} ${detail}`;
          const mesh = buildRimMesh({ ...size, design, faceBackZ }, detail);
          checkSolid(mesh, label);
          const b = bounds(mesh);
          expect(b.maxR, label).toBeLessThanOrEqual(size.rimR + 0.013);
          expect(b.maxZ, label).toBeLessThanOrEqual(size.halfW + 0.004 + 1e-6);
          expect(mesh.idx.length / 3, label).toBeLessThanOrEqual(detail === 'hi' ? 7000 : 1200);
          // Triangle by triangle, so long faces cannot sneak through between vertices
          let intrusions = 0;
          for (let t = 0; t < mesh.pos.length; t += 9) {
            for (const [u, v] of [[1, 0], [0, 1], [0, 0], [0.5, 0.5], [0.5, 0], [0, 0.5], [0.33, 0.33]]) {
              const at = (k: number) =>
                mesh.pos[t + k] * (1 - u - v) + mesh.pos[t + 3 + k] * u + mesh.pos[t + 6 + k] * v;
              // The barrel's own faceted inner wall sits between these two radii
              const r = Math.hypot(at(0), at(1));
              if (at(2) < faceBackZ - 1e-6 && r < (size.rimR - 0.011) * Math.cos(Math.PI / 28)) intrusions++;
            }
          }
          expect(intrusions, label).toBe(0);
        }
      }
    }
  });

  it('splits a rim into lip and face without losing anything', () => {
    for (const design of POLISHED_LIP) {
      const input = { ...SIZES[2], design, faceBackZ: 0.02 };
      const [all, lip, face] = [undefined, 'lip', 'face'].map((p) => buildRimMesh(input, 'hi', p as 'lip' | undefined));
      checkSolid(lip, `${design} lip`);
      checkSolid(face, `${design} face`);
      expect(lip.idx.length + face.idx.length).toBe(all.idx.length);
    }
  });

  it('gives each design its own face and each compound its own tread', () => {
    const size = SIZES[2];
    const rims = DESIGNS.map((design) => buildRimMesh({ ...size, design, faceBackZ: 0.02 }, 'hi').pos.join());
    expect(new Set(rims).size).toBe(DESIGNS.length);
    const tyres = COMPOUNDS.map((compound) => buildTireMesh({ ...size, compound }, 'hi').pos.join());
    expect(new Set(tyres).size).toBe(COMPOUNDS.length);
  });
});
