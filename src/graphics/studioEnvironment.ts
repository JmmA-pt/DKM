import { ENGINE_EASTER_EGGS, getDiscoveredEasterEggIds } from '../physics/easterEggs';
import { appState, computeGaragePalette } from '../state/appState';
import { PBR_PRESETS, type PbrMaterial } from './pbrMaterials';
import type { BaseMotor3DViewer, Color4, MeshType, ScenePart, Spec2 } from './webglCore';

export function buildStudioEnvironment(
  viewer: BaseMotor3DViewer,
  opts: {
    floorY?: number;
    accent?: Color4;
    halfW?: number;
    halfZ?: number;
    garageDoors?: 1 | 2;
    envScale?: number;
  } = {}
): ScenePart[] {
  const list: ScenePart[] = [];
  if (!appState.isStudioBgEnabled() || !viewer) return list;

  const lowPerf = appState.isPerfEnabled();
  const cadOn = appState.isCadRealismEnabled() && !lowPerf;
  const cx = viewer.sceneCenterX || 0;
  const floorY = typeof opts.floorY === 'number' ? opts.floorY : -1.62;
  const customRgb = appState.getGarageRgbVec3();
  const fallbackAccent = opts.accent;
  const pal = computeGaragePalette(
    customRgb,
    fallbackAccent
      ? [fallbackAccent[0], fallbackAccent[1], fallbackAccent[2], fallbackAccent[3] ?? 1.0]
      : [0.95, 0.42, 0.16, 1.0]
  );
  const accent: Color4 = pal.accent;

  const halfW = typeof opts.halfW === 'number' ? opts.halfW : 9.6;
  const halfZ = typeof opts.halfZ === 'number' ? opts.halfZ : 7.6;
  const ceilY = 6.25;
  const wallH = ceilY - floorY;
  const wallMidY = (floorY + ceilY) * 0.5;
  const scaleW = halfW / 9.6;
  const scaleZ = halfZ / 7.6;

  const pushPart = (
    type: MeshType,
    model: Float32Array,
    color: Color4,
    spec: Spec2,
    clipSide?: string,
    clipLim?: number,
    pbr?: PbrMaterial
  ) => {
    list.push({
      type,
      model,
      color,
      spec,
      clipSide: clipSide || null,
      clipLim: clipLim || 0,
      pbr: cadOn ? pbr : undefined,
    });
  };

  // Deterministic per-tile micro-roughness variation for instanced CAD Realism walls
  const tilePbr = (c: number, r: number, side: number): PbrMaterial => {
    const h = Math.sin((c * 12.9898 + r * 78.233 + side * 37.719) * 43.17) * 0.5 + 0.5;
    return {
      metallic: PBR_PRESETS.acousticTile.metallic,
      roughness: 0.40 + h * 0.16,
      clearcoat: 0.14 + h * 0.10,
      emissive: 0,
    };
  };

  const C_FLOOR: Color4 = pal.floor;
  const C_FLOOR_SEAM: Color4 = pal.floorSeam;
  const C_GROUT: Color4 = pal.grout;
  const C_TILE_A: Color4 = pal.tileA;
  const C_TILE_B: Color4 = pal.tileB;
  const C_TILE_C: Color4 = pal.tileC;
  const C_WALL_STRIP: Color4 = pal.wallStrip;
  const C_CEIL: Color4 = pal.ceil;
  const C_STEEL: Color4 = [0.21, 0.22, 0.24, 1.0];
  const C_STEEL_DARK: Color4 = [0.11, 0.115, 0.128, 1.0];
  const C_STEEL_BRUSH: Color4 = [0.46, 0.5, 0.56, 1.0];
  const C_CHROME: Color4 = [0.76, 0.8, 0.86, 1.0];
  const C_LED: Color4 = [0.94, 0.97, 1.0, 1.0];
  const C_RED: Color4 = [0.64, 0.11, 0.12, 1.0];
  const C_RUBBER: Color4 = [0.08, 0.09, 0.11, 1.0];
  const C_BRASS: Color4 = [0.78, 0.6, 0.26, 1.0];

  // 1. Piso preto + juntas + plataforma de dinamómetro
  pushPart('box', viewer.matTRS(cx, floorY - 0.09, 0, 0, 0, 0, halfW * 2.1, 0.18, halfZ * 2.12), C_FLOOR, [0.76, 68], 'floor', floorY - 0.02, PBR_PRESETS.epoxyFloor);
  if (!lowPerf) {
    const seamStepX = cadOn ? 1.6 : 3.2;
    const seamStepZ = cadOn ? 1.5 : 3.0;
    const seamSpanX = Math.floor((halfW - 1.6) / seamStepX) * seamStepX;
    const seamSpanZ = Math.floor((halfZ - 1.5) / seamStepZ) * seamStepZ;
    for (let gx = -seamSpanX; gx <= seamSpanX + 0.01; gx += seamStepX) {
      pushPart('box', viewer.matTRS(cx + gx, floorY + 0.002, 0, 0, 0, 0, 0.028, 0.006, halfZ * 2.02), C_FLOOR_SEAM, [0.22, 16], 'floor', floorY - 0.02, PBR_PRESETS.grout);
    }
    for (let gz = -seamSpanZ; gz <= seamSpanZ + 0.01; gz += seamStepZ) {
      pushPart('box', viewer.matTRS(cx, floorY + 0.002, gz, 0, 0, 0, halfW * 2.02, 0.006, 0.028), C_FLOOR_SEAM, [0.22, 16], 'floor', floorY - 0.02, PBR_PRESETS.grout);
    }
  }

  const plinthW = opts.garageDoors === 2 ? 5.2 : 3.8;
  const plinthD = opts.garageDoors === 2 ? 3.55 : 2.35;
  const plinthH = opts.garageDoors === 2 ? 0.056 : 0.064;
  pushPart('bevelBox', viewer.matTRS(cx, floorY + plinthH * 0.5, 0, 0, 0, 0, plinthW, plinthH, plinthD), C_STEEL_DARK, [0.62, 46], undefined, undefined, PBR_PRESETS.castIron);
  for (const rz of opts.garageDoors === 2 ? [-1.18, 1.18] : [-0.72, 0.72]) {
    pushPart('bevelBox', viewer.matTRS(cx, floorY + plinthH + 0.008, rz, 0, 0, 0, plinthW * 0.94, 0.022, 0.11), C_STEEL_BRUSH, [0.76, 58], undefined, undefined, PBR_PRESETS.cncBillet);
  }
  if (!lowPerf && opts.garageDoors === 2) {
    // Painted yellow/black safety hazard border & tie-down anchor lugs around the 4WD dyno plinth
    const hazY = floorY + 0.005;
    const hzOutX = plinthW * 0.5 + 0.22;
    const hzOutZ = plinthD * 0.5 + 0.22;
    const segLen = 0.42;
    const nX = Math.max(4, Math.floor((hzOutX * 2) / segLen));
    for (let i = 0; i < nX; i++) {
      const hx = cx - hzOutX + (i + 0.5) * ((hzOutX * 2) / nX);
      const col: Color4 = i % 2 === 0 ? [0.88, 0.66, 0.14, 1.0] : [0.05, 0.055, 0.065, 1.0];
      for (const sz of [-hzOutZ, hzOutZ]) {
        pushPart('box', viewer.matTRS(hx, hazY, sz, 0, 0, 0, segLen * 0.92, 0.006, 0.12), col, [0.35, 22], 'floor', floorY - 0.02, PBR_PRESETS.hazardPaint);
      }
    }
    const nZ = Math.max(4, Math.floor((hzOutZ * 2) / segLen));
    for (let i = 0; i < nZ; i++) {
      const hz = -hzOutZ + (i + 0.5) * ((hzOutZ * 2) / nZ);
      const col: Color4 = i % 2 === 0 ? [0.88, 0.66, 0.14, 1.0] : [0.05, 0.055, 0.065, 1.0];
      for (const sx of [-hzOutX, hzOutX]) {
        pushPart('box', viewer.matTRS(cx + sx, hazY, hz, 0, 0, 0, 0.12, 0.006, segLen * 0.92), col, [0.35, 22], 'floor', floorY - 0.02, PBR_PRESETS.hazardPaint);
      }
    }
  }
  if (!lowPerf) {
    for (let bx = -1.4; bx <= 1.41; bx += 0.4) {
      pushPart('box', viewer.matTRS(cx + bx, floorY + 0.066, 0, 0, 0, 0, 0.06, 0.012, 1.16), C_STEEL, [0.66, 48], undefined, undefined, PBR_PRESETS.forgedSteel);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        pushPart('box', viewer.matTRS(cx + sx * (plinthW * 0.46), floorY + 0.068, sz * (plinthD * 0.46), 0, 0, 0, 0.28, 0.014, 0.035), accent, [1.18, -1.0], undefined, undefined, PBR_PRESETS.accentEmissive);
        pushPart('bevelBox', viewer.matTRS(cx + sx * (plinthW * 0.47), floorY + 0.085, sz * (plinthD * 0.47), 0, 0, 0, 0.14, 0.06, 0.14), C_STEEL, [0.66, 50], undefined, undefined, PBR_PRESETS.forgedSteel);
        if (cadOn) {
          // Procedural instanced hex anchor bolts around each dyno plinth corner bracket
          for (const ox of [-0.045, 0.045]) {
            for (const oz of [-0.045, 0.045]) {
              pushPart(
                'hex',
                viewer.matTRS(cx + sx * (plinthW * 0.47) + ox, floorY + 0.12, sz * (plinthD * 0.47) + oz, 0, 0, 0, 0.014, 0.018, 0.014),
                C_CHROME,
                [0.88, 74],
                undefined,
                undefined,
                PBR_PRESETS.chrome
              );
            }
          }
        }
      }
    }
  }

  // 2. Paredes laterais (-Z e +Z)
  const cols = Math.max(12, Math.round((halfW * 2.0) / 1.6));
  const rows = 5;
  const tileW = (halfW * 2.0 - 0.36) / cols;
  const tileH = (wallH - 0.62) / rows;
  const tileCols = [C_TILE_A, C_TILE_B, C_TILE_C];
  for (const side of [-1, 1]) {
    const clipSide = side > 0 ? 'posZ' : 'negZ';
    const clipLim = side * (halfZ - 0.32);
    const wallZ = side * (halfZ + 0.1);
    pushPart('box', viewer.matTRS(cx, wallMidY, wallZ, 0, 0, 0, halfW * 2.04, wallH + 0.4, 0.14), C_GROUT, [0.18, 12], clipSide, clipLim);
    pushPart('bevelBox', viewer.matTRS(cx, floorY + 0.14, side * (halfZ - 0.02), 0, 0, 0, halfW * 2.02, 0.28, 0.1), C_STEEL_DARK, [0.66, 48], clipSide, clipLim);
    pushPart('bevelBox', viewer.matTRS(cx, ceilY - 0.16, side * (halfZ - 0.02), 0, 0, 0, halfW * 2.02, 0.14, 0.12), C_STEEL, [0.7, 52], clipSide, clipLim);
    pushPart('box', viewer.matTRS(cx, floorY + 2.38, side * (halfZ - 0.055), 0, 0, 0, halfW * 1.94, 0.032, 0.03), C_WALL_STRIP, [1.05, -1.0], clipSide, clipLim);

    if (!lowPerf) {
      for (let r = 0; r < rows; r++) {
        const ty = floorY + 0.34 + (r + 0.5) * tileH;
        for (let c = 0; c < cols; c++) {
          const tx = cx - halfW + 0.18 + (c + 0.5) * tileW;
          const col = tileCols[(c + r * 2) % tileCols.length];
          pushPart('bevelBox', viewer.matTRS(tx, ty, side * (halfZ - 0.015), 0, 0, 0, tileW * 0.945, tileH * 0.935, 0.065), col, [0.6, 50], clipSide, clipLim, tilePbr(c, r, side));
        }
      }
    } else {
      pushPart('box', viewer.matTRS(cx, wallMidY, side * (halfZ - 0.02), 0, 0, 0, halfW * 1.96, wallH - 0.62, 0.04), C_TILE_A, [0.48, 36], clipSide, clipLim);
    }
  }

  // 2b. Paredes de topo (-X e +X com porta de garagem)
  const endXClipPad = 0.35;
  const endCols = Math.max(10, Math.round((halfZ * 2.0) / 1.52));
  const endTileZ = (halfZ * 2.0 - 0.36) / endCols;
  {
    const negXLim = cx - halfW + endXClipPad;
    const wallX = cx - halfW - 0.1;
    pushPart('box', viewer.matTRS(wallX, wallMidY, 0, 0, 0, 0, 0.14, wallH + 0.4, halfZ * 2.06), C_GROUT, [0.18, 12], 'negX', negXLim);
    pushPart('bevelBox', viewer.matTRS(cx - halfW + 0.02, floorY + 0.14, 0, 0, 0, 0, 0.1, 0.28, halfZ * 2.04), C_STEEL_DARK, [0.66, 48], 'negX', negXLim);
    pushPart('bevelBox', viewer.matTRS(cx - halfW + 0.02, ceilY - 0.16, 0, 0, 0, 0, 0.12, 0.14, halfZ * 2.04), C_STEEL, [0.7, 52], 'negX', negXLim);
    pushPart('box', viewer.matTRS(cx - halfW + 0.055, floorY + 2.38, 0, 0, 0, 0, 0.03, 0.032, halfZ * 1.94), C_WALL_STRIP, [1.05, -1.0], 'negX', negXLim);
    if (!lowPerf) {
      for (let r = 0; r < rows; r++) {
        const ty = floorY + 0.34 + (r + 0.5) * tileH;
        for (let c = 0; c < endCols; c++) {
          const tz = -halfZ + 0.18 + (c + 0.5) * endTileZ;
          const col = tileCols[(c + r * 2) % tileCols.length];
          pushPart('bevelBox', viewer.matTRS(cx - halfW + 0.015, ty, tz, 0, 0, 0, 0.065, tileH * 0.935, endTileZ * 0.945), col, [0.6, 50], 'negX', negXLim, tilePbr(c, r, -2));
        }
      }
    } else {
      pushPart('box', viewer.matTRS(cx - halfW + 0.02, wallMidY, 0, 0, 0, 0, 0.04, wallH - 0.62, halfZ * 1.96), C_TILE_A, [0.48, 36], 'negX', negXLim);
    }
    pushPart('bevelBox', viewer.matTRS(cx - halfW + 0.18, floorY + 1.85, -3.2, 0, 0, 0, 0.24, 1.15, 0.88), C_STEEL, [0.62, 46], 'negX', negXLim);
    pushPart('box', viewer.matTRS(cx - halfW + 0.305, floorY + 2.22, -3.42, 0, 0, 0, 0.02, 0.04, 0.14), accent, [1.28, -1.0], 'negX', negXLim);
    pushPart('cyl', viewer.matTRS(cx - halfW + 0.24, wallMidY + 0.2, 3.1, 0, 0, 0, 0.18, wallH - 0.5, 0.18), C_STEEL_BRUSH, [0.74, 56], 'negX', negXLim);
    pushPart('bevelBox', viewer.matTRS(cx - halfW + 0.24, floorY + 1.1, 3.1, 0, 0, 0, 0.34, 0.42, 0.44), C_STEEL_DARK, [0.6, 44], 'negX', negXLim);

    // Engineering & telemetry board mounted on -X wall (opposite garage door), always visible in the garage
    {
      const brdX = cx - halfW + 0.085;
      const brdY = floorY + 2.55;
      const brdW = 4.25;
      const brdH = 1.88;
      // Outer aluminum frame + satin glass telemetry panel
      pushPart('bevelBox', viewer.matTRS(brdX, brdY, 0, 0, 0, 0, 0.06, brdH + 0.12, brdW + 0.12), C_STEEL_DARK, [0.66, 52], 'negX', negXLim);
      pushPart('box', viewer.matTRS(brdX + 0.022, brdY, 0, 0, 0, 0, 0.028, brdH, brdW), [0.055, 0.072, 0.095, 1.0], [0.72, 60], 'negX', negXLim);
      // Top LED light hood illuminating the board
      pushPart('bevelBox', viewer.matTRS(brdX + 0.10, brdY + brdH * 0.5 + 0.12, 0, 0, 0, 0, 0.22, 0.055, brdW * 0.92), C_STEEL, [0.70, 54], 'negX', negXLim);
      pushPart('box', viewer.matTRS(brdX + 0.13, brdY + brdH * 0.5 + 0.088, 0, 0, 0, 0, 0.06, 0.022, brdW * 0.88), C_LED, [1.25, -1.0], 'negX', negXLim);
      // Bottom marker/tool tray + 4 corner chrome standoffs
      pushPart('bevelBox', viewer.matTRS(brdX + 0.085, brdY - brdH * 0.5 - 0.04, 0, 0, 0, 0, 0.14, 0.042, brdW * 0.86), C_STEEL_BRUSH, [0.76, 58], 'negX', negXLim);
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          pushPart('cyl', viewer.matTRS(brdX + 0.036, brdY + sy * (brdH * 0.46), sz * (brdW * 0.47), 0, 0, Math.PI * 0.5, 0.032, 0.045, 0.032), C_CHROME, [0.85, 68], 'negX', negXLim);
        }
      }
      // Seen from inside the garage, the left of the board is +Z
      // Header bar + dyno telemetry grid & curve bars on the board
      pushPart('box', viewer.matTRS(brdX + 0.038, brdY + brdH * 0.39, 0, 0, 0, 0, 0.014, 0.075, brdW * 0.92), [0.09, 0.16, 0.24, 1.0], [0.5, 36], 'negX', negXLim);
      pushPart('box', viewer.matTRS(brdX + 0.042, brdY + brdH * 0.39, brdW * 0.30, 0, 0, 0, 0.016, 0.032, 0.92), accent, [1.22, -1.0], 'negX', negXLim);
      pushPart('box', viewer.matTRS(brdX + 0.042, brdY + brdH * 0.39, -brdW * 0.24, 0, 0, 0, 0.016, 0.026, 0.76), [0.22, 0.86, 0.98, 1.0], [1.18, -1.0], 'negX', negXLim);
      if (!lowPerf) {
        // Subtle graph grid lines + dual dyno traces (Power red/amber & Torque cyan)
        for (let gy = -2; gy <= 1; gy++) {
          pushPart('box', viewer.matTRS(brdX + 0.038, brdY + gy * 0.22, 0.58, 0, 0, 0, 0.008, 0.012, 2.35), [0.16, 0.22, 0.30, 1.0], [0.35, 24], 'negX', negXLim);
        }
        const tqHeights = [0.24, 0.48, 0.62, 0.68, 0.66, 0.60, 0.50];
        const hpHeights = [0.10, 0.24, 0.40, 0.56, 0.72, 0.84, 0.80];
        for (let i = 0; i < 6; i++) {
          const z0 = 1.62 - i * 0.34;
          const z1 = z0 - 0.34;
          const yTq0 = brdY - 0.54 + tqHeights[i];
          const yTq1 = brdY - 0.54 + tqHeights[i + 1];
          const angTq = -Math.atan2(yTq1 - yTq0, z1 - z0);
          const lenTq = Math.hypot(z1 - z0, yTq1 - yTq0);
          pushPart('box', viewer.matTRS(brdX + 0.044, (yTq0 + yTq1) * 0.5, (z0 + z1) * 0.5, angTq, 0, 0, 0.014, 0.028, lenTq + 0.02), [0.22, 0.86, 0.98, 1.0], [1.18, -1.0], 'negX', negXLim);

          const yHp0 = brdY - 0.58 + hpHeights[i];
          const yHp1 = brdY - 0.58 + hpHeights[i + 1];
          const angHp = -Math.atan2(yHp1 - yHp0, z1 - z0);
          const lenHp = Math.hypot(z1 - z0, yHp1 - yHp0);
          pushPart('box', viewer.matTRS(brdX + 0.046, (yHp0 + yHp1) * 0.5, (z0 + z1) * 0.5, angHp, 0, 0, 0.014, 0.030, lenHp + 0.02), [0.96, 0.36, 0.22, 1.0], [1.20, -1.0], 'negX', negXLim);
        }
        // Easter Egg discovery progress bars on the right half of the board (light up as secrets are found)
        const discoveredCnt = getDiscoveredEasterEggIds().length;
        const totalEggs = Math.max(1, ENGINE_EASTER_EGGS.length);
        const litBars = Math.round((discoveredCnt / totalEggs) * 5);
        for (let si = 0; si < 5; si++) {
          const sy = brdY + 0.24 - si * 0.19;
          const isLit = si < litBars;
          const sw = isLit ? 0.96 : 0.34 + ((si * 37) % 4) * 0.10;
          pushPart('box', viewer.matTRS(brdX + 0.040, sy, -1.32, 0, 0, 0, 0.012, 0.045, 1.10), [0.11, 0.15, 0.21, 1.0], [0.45, 32], 'negX', negXLim);
          const barCol: Color4 = isLit
            ? (si % 2 === 0 ? accent : [0.24, 0.88, 0.72, 1.0])
            : [0.18, 0.24, 0.32, 1.0];
          const barSpec: Spec2 = isLit ? [1.22, -1.0] : [0.42, 28];
          pushPart('box', viewer.matTRS(brdX + 0.044, sy, -1.32 + (1.10 - sw) * 0.5, 0, 0, 0, 0.014, 0.026, sw), barCol, barSpec, 'negX', negXLim);
        }
      }
    }
  }

  {
    const posXLim = cx + halfW - endXClipPad;
    const wallX = cx + halfW + 0.1;
    const doorCount = opts.garageDoors === 2 ? 2 : 1;
    const doorHalfW = doorCount === 2 ? 2.95 : 3.15;
    const doorH = 3.85;
    const doorTopY = floorY + doorH;
    const doorCenters = doorCount === 2 ? [-3.85, 3.85] : [0];

    pushPart('box', viewer.matTRS(wallX, wallMidY, 0, 0, 0, 0, 0.14, wallH + 0.4, halfZ * 2.06), C_GROUT, [0.18, 12], 'posX', posXLim);
    pushPart('bevelBox', viewer.matTRS(cx + halfW - 0.02, ceilY - 0.16, 0, 0, 0, 0, 0.12, 0.14, halfZ * 2.04), C_STEEL, [0.7, 52], 'posX', posXLim);

    // Build wall segments between doors and outer corners for baseboards, LED strips & lowPerf walls
    const wallSpans: Array<[number, number]> = [];
    let curZ = -halfZ;
    for (const dc of doorCenters) {
      const zEnd = dc - doorHalfW - 0.12;
      if (zEnd > curZ + 0.1) wallSpans.push([curZ, zEnd]);
      curZ = dc + doorHalfW + 0.12;
    }
    if (halfZ > curZ + 0.1) wallSpans.push([curZ, halfZ]);

    for (const [z0, z1] of wallSpans) {
      const spanW = z1 - z0;
      const midZ = (z0 + z1) * 0.5;
      pushPart('bevelBox', viewer.matTRS(cx + halfW - 0.02, floorY + 0.14, midZ, 0, 0, 0, 0.1, 0.28, spanW), C_STEEL_DARK, [0.66, 48], 'posX', posXLim);
      pushPart('box', viewer.matTRS(cx + halfW - 0.055, floorY + 2.38, midZ, 0, 0, 0, 0.03, 0.032, spanW * 0.94), C_WALL_STRIP, [1.05, -1.0], 'posX', posXLim);
    }

    if (!lowPerf) {
      for (let r = 0; r < rows; r++) {
        const ty = floorY + 0.34 + (r + 0.5) * tileH;
        for (let c = 0; c < endCols; c++) {
          const tz = -halfZ + 0.18 + (c + 0.5) * endTileZ;
          const inDoorSpan =
            ty - tileH * 0.45 < doorTopY + 0.1 &&
            doorCenters.some((dc) => Math.abs(tz - dc) < doorHalfW + 0.08);
          if (inDoorSpan) continue;
          const col = tileCols[(c + r * 2) % tileCols.length];
          pushPart('bevelBox', viewer.matTRS(cx + halfW - 0.015, ty, tz, 0, 0, 0, 0.065, tileH * 0.935, endTileZ * 0.945), col, [0.6, 50], 'posX', posXLim, tilePbr(c, r, 2));
        }
      }
    } else {
      for (const [z0, z1] of wallSpans) {
        const spanW = z1 - z0;
        const midZ = (z0 + z1) * 0.5;
        pushPart('box', viewer.matTRS(cx + halfW - 0.02, wallMidY, midZ, 0, 0, 0, 0.04, wallH - 0.62, spanW), C_TILE_A, [0.48, 36], 'posX', posXLim);
      }
    }

    const C_DOOR_BLACK: Color4 = [0.024, 0.027, 0.033, 1.0];
    const C_DOOR_RIB: Color4 = [0.016, 0.018, 0.023, 1.0];
    const C_DOOR_GLASS: Color4 = [0.075, 0.115, 0.165, 1.0];
    const nSections = 5;
    const secH = (doorH - 0.06) / nSections;
    const doorW = doorHalfW * 2.0 - 0.04;
    const doorX = cx + halfW - 0.04;
    const shaftY = doorTopY + 0.26;

    for (const dc of doorCenters) {
      for (const side of [-1, 1]) {
        pushPart('bevelBox', viewer.matTRS(cx + halfW - 0.07, floorY + doorH * 0.5, dc + side * (doorHalfW + 0.08), 0, 0, 0, 0.16, doorH + 0.12, 0.18), C_STEEL_DARK, [0.66, 48], 'posX', posXLim, PBR_PRESETS.forgedSteel);
        pushPart('box', viewer.matTRS(cx + halfW - 0.14, floorY + doorH * 0.5, dc + side * (doorHalfW - 0.03), 0, 0, 0, 0.06, doorH, 0.06), C_STEEL_BRUSH, [0.76, 58], 'posX', posXLim, PBR_PRESETS.cncBillet);
      }
      pushPart('bevelBox', viewer.matTRS(cx + halfW - 0.07, doorTopY + 0.09, dc, 0, 0, 0, 0.18, 0.18, doorHalfW * 2.0 + 0.34), C_STEEL_DARK, [0.68, 50], 'posX', posXLim, PBR_PRESETS.forgedSteel);

      pushPart('box', viewer.matTRS(doorX - 0.02, floorY + 0.02, dc, 0, 0, 0, 0.07, 0.04, doorW), C_RUBBER, [0.2, 14], 'posX', posXLim, PBR_PRESETS.rubber);
      const winScale = doorHalfW / 3.15;
      for (let si = 0; si < nSections; si++) {
        const sy = floorY + 0.04 + (si + 0.5) * secH;
        pushPart('bevelBox', viewer.matTRS(doorX, sy, dc, 0, 0, 0, 0.075, secH * 0.94, doorW), C_DOOR_BLACK, [0.58, 46], 'posX', posXLim, PBR_PRESETS.garageDoorSteel);
        pushPart('box', viewer.matTRS(doorX - 0.042, sy, dc, 0, 0, 0, 0.018, 0.028, doorW * 0.98), C_DOOR_RIB, [0.46, 36], 'posX', posXLim, PBR_PRESETS.garageDoorSteel);
        pushPart('box', viewer.matTRS(doorX - 0.044, sy + secH * 0.47, dc, 0, 0, 0, 0.02, 0.016, doorW), C_STEEL_DARK, [0.52, 40], 'posX', posXLim, PBR_PRESETS.forgedSteel);

        if (si === 3) {
          for (const wz of [-2.1 * winScale, -0.7 * winScale, 0.7 * winScale, 2.1 * winScale]) {
            pushPart('bevelBox', viewer.matTRS(doorX - 0.038, sy, dc + wz, 0, 0, 0, 0.032, secH * 0.52, 1.04 * winScale), C_STEEL_DARK, [0.64, 48], 'posX', posXLim, PBR_PRESETS.forgedSteel);
            pushPart('box', viewer.matTRS(doorX - 0.048, sy, dc + wz, 0, 0, 0, 0.02, secH * 0.39, 0.92 * winScale), C_DOOR_GLASS, [0.88, 74], 'posX', posXLim, PBR_PRESETS.temperedGlass);
          }
        }
      }
      pushPart('bevelBox', viewer.matTRS(doorX - 0.065, floorY + 0.92, dc, 0, 0, 0, 0.045, 0.045, 0.42), C_STEEL_BRUSH, [0.8, 62], 'posX', posXLim, PBR_PRESETS.cncBillet);

      pushPart('cyl', viewer.matTRS(cx + halfW - 0.16, shaftY, dc, Math.PI * 0.5, 0, 0, 0.032, doorW + 0.45, 0.032), C_STEEL_BRUSH, [0.78, 60], 'posX', posXLim, PBR_PRESETS.cncBillet);
      for (const dz of [-doorHalfW + 0.04, doorHalfW - 0.04]) {
        pushPart('cyl', viewer.matTRS(cx + halfW - 0.16, shaftY, dc + dz, Math.PI * 0.5, 0, 0, 0.085, 0.1, 0.085), C_STEEL, [0.68, 50], 'posX', posXLim, PBR_PRESETS.forgedSteel);
        pushPart('box', viewer.matTRS(cx + halfW - 1.55, doorTopY + 0.06, dc + dz, 0, 0, 0, 2.85, 0.055, 0.055), C_STEEL, [0.66, 48], 'ceil', ceilY - 0.48, PBR_PRESETS.forgedSteel);
      }
      pushPart('box', viewer.matTRS(cx + halfW - 1.65, doorTopY + 0.24, dc, 0, 0, 0, 3.15, 0.05, 0.08), C_STEEL_DARK, [0.62, 46], 'ceil', ceilY - 0.48, PBR_PRESETS.forgedSteel);
      pushPart('bevelBox', viewer.matTRS(cx + halfW - 3.25, doorTopY + 0.22, dc, 0, 0, 0, 0.44, 0.18, 0.28), C_STEEL_DARK, [0.64, 48], 'ceil', ceilY - 0.48, PBR_PRESETS.castIron);

      const ctrlZ = dc + doorHalfW + 0.48;
      pushPart('bevelBox', viewer.matTRS(cx + halfW - 0.1, floorY + 1.48, ctrlZ, 0, 0, 0, 0.1, 0.28, 0.18), C_STEEL, [0.62, 46], 'posX', posXLim, PBR_PRESETS.forgedSteel);
      pushPart('box', viewer.matTRS(cx + halfW - 0.155, floorY + 1.54, ctrlZ, 0, 0, 0, 0.018, 0.035, 0.045), [0.18, 0.92, 0.52, 1.0], [1.3, -1.0], 'posX', posXLim, PBR_PRESETS.accentEmissive);
    }

    // Center pier status beacon housing between twin garage doors (live LED drawn dynamically in chassisViewer)
    if (doorCount === 2) {
      pushPart('bevelBox', viewer.matTRS(cx + halfW - 0.08, floorY + 2.85, 0, 0, 0, 0, 0.14, 0.64, 0.28), C_STEEL_DARK, [0.62, 46], 'posX', posXLim, PBR_PRESETS.forgedSteel);
      pushPart('bevelBox', viewer.matTRS(cx + halfW - 0.13, floorY + 2.85, 0, 0, 0, 0, 0.06, 0.52, 0.20), [0.06, 0.07, 0.09, 1.0], [0.55, 42], 'posX', posXLim, PBR_PRESETS.temperedGlass);
    }
  }

  for (const sx of [-1, 1]) {
    const cxCorner = cx + sx * (halfW - 0.14);
    const cSide = sx > 0 ? 'posX' : 'negX';
    const cLim = cx + sx * (halfW - endXClipPad);
    for (const sz of [-1, 1]) {
      pushPart('box', viewer.matTRS(cxCorner, wallMidY, sz * (halfZ - 0.14), 0, 0, 0, 0.26, wallH, 0.26), C_STEEL_DARK, [0.64, 46], cSide, cLim);
    }
  }

  const addIBeamX = (x0: number, x1: number, y: number, z: number, h: number, w: number, clipSide: string, clipLim: number) => {
    const len = Math.abs(x1 - x0);
    const mx = (x0 + x1) * 0.5;
    pushPart('box', viewer.matTRS(mx, y + h * 0.42, z, 0, 0, 0, len, h * 0.16, w), C_STEEL, [0.72, 54], clipSide, clipLim);
    pushPart('box', viewer.matTRS(mx, y, z, 0, 0, 0, len, h * 0.68, w * 0.24), C_STEEL_DARK, [0.64, 46], clipSide, clipLim);
    pushPart('box', viewer.matTRS(mx, y - h * 0.42, z, 0, 0, 0, len, h * 0.16, w), C_STEEL, [0.74, 56], clipSide, clipLim);
  };
  const addIBeamZ = (x: number, y: number, z0: number, z1: number, h: number, w: number, clipSide: string, clipLim: number) => {
    const len = Math.abs(z1 - z0);
    const mz = (z0 + z1) * 0.5;
    pushPart('box', viewer.matTRS(x, y + h * 0.42, mz, 0, 0, 0, w, h * 0.16, len), C_STEEL, [0.72, 54], clipSide, clipLim);
    pushPart('box', viewer.matTRS(x, y, mz, 0, 0, 0, w * 0.24, h * 0.68, len), C_STEEL_DARK, [0.64, 46], clipSide, clipLim);
    pushPart('box', viewer.matTRS(x, y - h * 0.42, mz, 0, 0, 0, w, h * 0.16, len), C_STEEL, [0.74, 56], clipSide, clipLim);
  };

  const ceilClipLim = ceilY - 0.48;
  pushPart('box', viewer.matTRS(cx, ceilY + 0.34, 0, 0, 0, 0, halfW * 2.08, 0.14, halfZ * 2.08), C_CEIL, [0.22, 14], 'ceil', ceilClipLim);

  for (const lz of [-4.2 * scaleZ, 4.2 * scaleZ]) {
    addIBeamX(cx - halfW, cx + halfW, ceilY - 0.12, lz, 0.3, 0.2, 'ceil', ceilClipLim);
  }
  for (const side of [-1, 1]) {
    addIBeamX(cx - halfW, cx + halfW, ceilY - 0.06, side * (halfZ - 0.16), 0.28, 0.2, side > 0 ? 'posZ' : 'negZ', side * (halfZ - 0.32));
  }

  const beamCountHalf = Math.max(2, Math.round((halfW - 1.8) / 3.6));
  const beamXs: number[] = [];
  for (let i = -beamCountHalf; i <= beamCountHalf; i++) {
    beamXs.push((i / beamCountHalf) * (halfW - 2.4));
  }
  for (let bi = 0; bi < beamXs.length; bi++) {
    const bx = cx + beamXs[bi];
    addIBeamZ(bx, ceilY, -halfZ, halfZ, 0.36, 0.24, 'ceil', ceilClipLim);
    if (bi % 2 === 0) {
      for (const side of [-1, 1]) {
        const clipSide = side > 0 ? 'posZ' : 'negZ';
        const clipLim = side * (halfZ - 0.32);
        const colZ = side * (halfZ - 0.2);
        pushPart('box', viewer.matTRS(bx, wallMidY, colZ, 0, 0, 0, 0.24, wallH, 0.06), C_STEEL, [0.7, 52], clipSide, clipLim);
        pushPart('box', viewer.matTRS(bx, wallMidY, colZ - side * 0.08, 0, 0, 0, 0.1, wallH, 0.18), C_STEEL_DARK, [0.62, 44], clipSide, clipLim);
        pushPart('bevelBox', viewer.matTRS(bx, floorY + 0.03, colZ - side * 0.05, 0, 0, 0, 0.36, 0.06, 0.32), C_STEEL_BRUSH, [0.74, 56], clipSide, clipLim, PBR_PRESETS.cncBillet);
        pushPart('bevelBox', viewer.matTRS(bx, ceilY - 0.28, colZ - side * 0.14, 0, 0, 0, 0.16, 0.34, 0.26), C_STEEL, [0.68, 50], clipSide, clipLim, PBR_PRESETS.forgedSteel);
        if (cadOn) {
          // Procedural instanced structural anchor bolts on column baseplates & upper truss gussets
          for (const ox of [-0.12, 0.12]) {
            for (const oz of [-0.10, 0.10]) {
              pushPart(
                'hex',
                viewer.matTRS(bx + ox, floorY + 0.072, colZ - side * 0.05 + oz, 0, 0, 0, 0.018, 0.024, 0.018),
                C_CHROME,
                [0.88, 74],
                clipSide,
                clipLim,
                PBR_PRESETS.chrome
              );
            }
          }
          for (const gy of [-0.09, 0.09]) {
            pushPart(
              'hex',
              viewer.matTRS(bx + 0.09, ceilY - 0.28 + gy, colZ - side * 0.14, 0, 0, Math.PI * 0.5, 0.016, 0.022, 0.016),
              C_CHROME,
              [0.88, 74],
              clipSide,
              clipLim,
              PBR_PRESETS.chrome
            );
          }
        }
      }
    }
  }

  const ledDropY = ceilY - 0.28;
  const ledLenX = 14.8 * scaleW;
  const ledLenZ = 11.4 * scaleZ;
  const ledHangerXs = [-5.4 * scaleW, -1.8 * scaleW, 1.8 * scaleW, 5.4 * scaleW];
  for (const lz of [-2.4 * scaleZ, 0.0, 2.4 * scaleZ]) {
    pushPart('box', viewer.matTRS(cx, ledDropY + 0.035, lz, 0, 0, 0, ledLenX, 0.045, 0.13), C_STEEL_DARK, [0.6, 46], 'ceil', ceilClipLim);
    pushPart('box', viewer.matTRS(cx, ledDropY, lz, 0, 0, 0, ledLenX - 0.2, 0.034, 0.085), C_LED, [1.45, -1.0], 'ceil', ceilClipLim);
    if (!lowPerf) {
      for (const hx of ledHangerXs) {
        pushPart('cyl', viewer.matTRS(cx + hx, ledDropY + 0.18, lz, 0, 0, 0, 0.014, 0.28, 0.014), C_CHROME, [0.8, 64], 'ceil', ceilClipLim);
      }
    }
  }
  for (const bx of ledHangerXs) {
    if (!lowPerf) {
      pushPart('box', viewer.matTRS(cx + bx, ledDropY + 0.04, 0, 0, 0, 0, 0.11, 0.04, ledLenZ), C_STEEL_DARK, [0.6, 46], 'ceil', ceilClipLim);
    }
    pushPart('box', viewer.matTRS(cx + bx, ledDropY + 0.01, 0, 0, 0, 0, 0.075, 0.03, ledLenZ - 0.2), C_LED, [1.35, -1.0], 'ceil', ceilClipLim);
  }

  // 4. Objetos e detalhes de oficina
  const tcX = cx - halfW + 4.8;
  const tcZ = -halfZ + 2.05;
  pushPart('bevelBox', viewer.matTRS(tcX, floorY + 0.64, tcZ, 0, 0, 0, 1.48, 1.06, 0.68), C_RED, [0.58, 46]);
  pushPart('bevelBox', viewer.matTRS(tcX, floorY + 1.24, tcZ - 0.04, 0, 0, 0, 1.4, 0.22, 0.58), C_STEEL_DARK, [0.62, 48]);
  if (!lowPerf) {
    pushPart('box', viewer.matTRS(tcX, floorY + 1.18, tcZ, 0, 0, 0, 1.5, 0.03, 0.7), C_RUBBER, [0.22, 14]);
    for (let di = 0; di < 5; di++) {
      const dy = floorY + 0.26 + di * 0.185;
      pushPart('bevelBox', viewer.matTRS(tcX, dy, tcZ + 0.345, 0, 0, 0, 1.32, 0.14, 0.03), [0.52, 0.09, 0.1, 1.0], [0.55, 42]);
      pushPart('box', viewer.matTRS(tcX, dy + 0.035, tcZ + 0.365, 0, 0, 0, 1.18, 0.022, 0.02), C_CHROME, [0.85, 68]);
    }
    pushPart('cyl', viewer.matTRS(tcX - 0.8, floorY + 1.02, tcZ, Math.PI * 0.5, 0, 0, 0.022, 0.54, 0.022), C_CHROME, [0.84, 66]);
    for (const wx of [-0.62, 0.62]) {
      for (const wz of [-0.26, 0.26]) {
        pushPart('cyl', viewer.matTRS(tcX + wx, floorY + 0.06, tcZ + wz, 0, 0, Math.PI * 0.5, 0.06, 0.05, 0.06), C_RUBBER, [0.26, 18]);
      }
    }
    pushPart('box', viewer.matTRS(tcX - 0.26, floorY + 1.365, tcZ + 0.06, 0, 0.28, 0, 0.36, 0.018, 0.04), C_CHROME, [0.88, 72]);
    pushPart('box', viewer.matTRS(tcX + 0.18, floorY + 1.365, tcZ - 0.02, 0, -0.18, 0, 0.28, 0.016, 0.035), C_CHROME, [0.88, 72]);
  }

  const dcX = cx + halfW - 5.2;
  const dcZ = -halfZ + 2.4;
  pushPart('bevelBox', viewer.matTRS(dcX, floorY + 0.42, dcZ, 0, -0.35, 0, 0.64, 0.62, 0.52), C_STEEL, [0.62, 46]);
  pushPart('cyl', viewer.matTRS(dcX, floorY + 1.15, dcZ - 0.06, 0, 0, 0, 0.045, 0.88, 0.045), C_STEEL_BRUSH, [0.76, 58]);
  pushPart('bevelBox', viewer.matTRS(dcX - 0.05, floorY + 1.5, dcZ - 0.04, -0.1, -0.35, 0, 1.12, 0.56, 0.06), C_STEEL_DARK, [0.52, 40]);
  pushPart('box', viewer.matTRS(dcX - 0.03, floorY + 1.5, dcZ - 0.005, -0.1, -0.35, 0, 1.02, 0.46, 0.02), [0.04, 0.1, 0.16, 1.0], [0.95, -1.0]);
  if (!lowPerf) {
    pushPart('bevelBox', viewer.matTRS(dcX, floorY + 0.07, dcZ, 0, -0.35, 0, 0.92, 0.06, 0.72), C_STEEL_DARK, [0.58, 44]);
    for (const wx of [-0.36, 0.36]) {
      for (const wz of [-0.26, 0.26]) {
        pushPart('cyl', viewer.matTRS(dcX + wx * 0.9, floorY + 0.03, dcZ + wz * 0.9, 0, 0, Math.PI * 0.5, 0.038, 0.04, 0.038), C_RUBBER, [0.24, 16]);
      }
    }
    pushPart('box', viewer.matTRS(dcX - 0.12, floorY + 0.64, dcZ + 0.24, 0, -0.35, 0, 0.12, 0.022, 0.02), accent, [1.3, -1.0]);
    pushPart('bevelBox', viewer.matTRS(dcX + 0.05, floorY + 0.92, dcZ + 0.14, 0, -0.35, 0, 0.84, 0.04, 0.42), C_STEEL_DARK, [0.56, 42]);
    pushPart('box', viewer.matTRS(dcX - 0.2, floorY + 1.56, dcZ + 0.01, -0.1, -0.35, 0.18, 0.52, 0.026, 0.022), [0.22, 0.86, 0.98, 1.0], [1.28, -1.0]);
    pushPart('box', viewer.matTRS(dcX - 0.16, floorY + 1.46, dcZ + 0.01, -0.1, -0.35, -0.12, 0.48, 0.022, 0.022), [0.96, 0.48, 0.18, 1.0], [1.25, -1.0]);
    viewer.addPipe(list, [[dcX - 0.2, floorY + 0.12, dcZ + 0.2], [dcX - 1.2, floorY + 0.022, dcZ + 1.6], [cx + 1.6, floorY + 0.022, -0.9]], 0.024, C_RUBBER, [0.22, 16], [], true);
  }

  const wbX = cx + 0.2;
  const wbZ = -halfZ + 1.15;
  pushPart('bevelBox', viewer.matTRS(wbX, floorY + 1.02, wbZ, 0, 0, 0, 2.65, 0.09, 0.92), C_STEEL_BRUSH, [0.68, 52]);
  pushPart('bevelBox', viewer.matTRS(wbX, floorY + 1.26, wbZ - 0.42, 0, 0, 0, 2.65, 0.42, 0.05), C_STEEL_DARK, [0.54, 40]);
  for (const lx of [-1.22, 1.22]) {
    for (const lz of [-0.38, 0.38]) {
      pushPart('box', viewer.matTRS(wbX + lx, floorY + 0.5, wbZ + lz, 0, 0, 0, 0.08, 1.0, 0.08), C_STEEL, [0.66, 48]);
    }
  }
  if (!lowPerf) {
    pushPart('bevelBox', viewer.matTRS(wbX, floorY + 0.32, wbZ, 0, 0, 0, 2.42, 0.04, 0.78), C_STEEL_DARK, [0.58, 42]);
    pushPart('bevelBox', viewer.matTRS(wbX - 0.95, floorY + 1.16, wbZ + 0.26, 0, 0, 0, 0.22, 0.2, 0.3), [0.18, 0.34, 0.54, 1.0], [0.56, 42]);
    pushPart('cyl', viewer.matTRS(wbX - 0.95, floorY + 1.18, wbZ + 0.44, Math.PI * 0.5, 0, 0, 0.018, 0.22, 0.018), C_CHROME, [0.85, 68]);
    pushPart('cyl', viewer.matTRS(wbX + 0.25, floorY + 1.09, wbZ + 0.05, 0, 0, 0, 0.24, 0.045, 0.24), C_STEEL_BRUSH, [0.82, 66]);
    pushPart('bevelBox', viewer.matTRS(wbX + 0.44, floorY + 1.12, wbZ + 0.14, 0, 0.4, 0, 0.14, 0.1, 0.18), C_RED, [0.64, 50]);
    pushPart('cyl', viewer.matTRS(wbX + 0.92, floorY + 1.19, wbZ - 0.05, 0, 0, 0, 0.075, 0.24, 0.075), [0.82, 0.62, 0.2, 1.0], [0.62, 48]);
  }

  const gdX = cx - halfW + 3.0;
  const gdZ = halfZ - 2.2;
  pushPart('cyl', viewer.matTRS(gdX - 0.22, floorY + 0.88, gdZ, 0, 0, 0, 0.17, 1.55, 0.17), [0.12, 0.36, 0.42, 1.0], [0.56, 44]);
  pushPart('cyl', viewer.matTRS(gdX + 0.22, floorY + 0.82, gdZ, 0, 0, 0, 0.16, 1.44, 0.16), C_STEEL, [0.6, 48]);
  const drX = gdX + 1.25;
  const drZ = gdZ + 0.25;
  pushPart('cyl', viewer.matTRS(drX, floorY + 0.58, drZ, 0, 0, 0, 0.36, 1.16, 0.36), C_STEEL_DARK, [0.52, 38]);
  if (!lowPerf) {
    pushPart('bevelBox', viewer.matTRS(gdX, floorY + 0.04, gdZ, 0, 0, 0, 0.96, 0.08, 0.52), C_STEEL_DARK, [0.58, 42]);
    pushPart('sphere', viewer.matTRS(gdX - 0.22, floorY + 1.65, gdZ, 0, 0, 0, 0.17, 0.18, 0.17), [0.12, 0.36, 0.42, 1.0], [0.56, 44]);
    pushPart('cyl', viewer.matTRS(gdX - 0.22, floorY + 1.87, gdZ, 0, 0, 0, 0.045, 0.12, 0.045), C_BRASS, [0.8, 64]);
    pushPart('sphere', viewer.matTRS(gdX + 0.22, floorY + 1.54, gdZ, 0, 0, 0, 0.16, 0.16, 0.16), C_STEEL, [0.6, 48]);
    pushPart('cyl', viewer.matTRS(gdX + 0.22, floorY + 1.74, gdZ, 0, 0, 0, 0.042, 0.11, 0.042), C_BRASS, [0.8, 64]);
    for (const ry of [0.36, 0.78, 1.14]) {
      pushPart('torus', viewer.matTRS(drX, floorY + ry, drZ, Math.PI * 0.5, 0, 0, 0.37, 0.37, 0.08), C_STEEL_BRUSH, [0.68, 50]);
    }
    pushPart('cyl', viewer.matTRS(cx - halfW + 2.4, floorY + 0.95, halfZ - 0.42, 0, 0, 0, 0.11, 0.62, 0.11), C_RED, [0.64, 52], 'posZ', halfZ - 0.32);
    pushPart('cyl', viewer.matTRS(cx - halfW + 2.4, floorY + 1.32, halfZ - 0.42, 0, 0, 0, 0.04, 0.12, 0.04), C_BRASS, [0.8, 62], 'posZ', halfZ - 0.32);

    const trX = cx + halfW - 4.0;
    const trZ = halfZ - 2.3;
    for (let ti = 0; ti < 3; ti++) {
      const ty = floorY + 0.18 + ti * 0.36;
      const offX = ti === 2 ? 0.06 : 0;
      pushPart('torus', viewer.matTRS(trX + offX, ty, trZ, Math.PI * 0.5, 0, 0, 0.46, 0.46, 0.32), C_RUBBER, [0.22, 16]);
      pushPart('cyl', viewer.matTRS(trX + offX, ty, trZ, 0, 0, 0, 0.33, 0.3, 0.33), [0.36, 0.32, 0.24, 1.0], [0.78, 60]);
      pushPart('cyl', viewer.matTRS(trX + offX, ty + 0.13, trZ, 0, 0, 0, 0.12, 0.06, 0.12), C_STEEL_DARK, [0.66, 52]);
    }

    const jkX = cx + halfW - 6.4;
    const jkZ = halfZ - 1.85;
    pushPart('bevelBox', viewer.matTRS(jkX, floorY + 0.09, jkZ, 0, 0.42, 0, 0.96, 0.12, 0.38), C_RED, [0.62, 48]);
    pushPart('cyl', viewer.matTRS(jkX - 0.24, floorY + 0.17, jkZ - 0.1, 0, 0, 0, 0.09, 0.04, 0.09), C_STEEL_BRUSH, [0.76, 58]);
    pushPart('cyl', viewer.matTRS(jkX + 0.45, floorY + 0.56, jkZ + 0.2, 0, 0.42, -0.78, 0.022, 1.15, 0.022), C_CHROME, [0.86, 68]);
    for (const rx of [-0.36, 0.36]) {
      for (const rz of [-0.2, 0.2]) {
        pushPart('cyl', viewer.matTRS(jkX + rx, floorY + 0.045, jkZ + rz, Math.PI * 0.5, 0.42, 0, 0.045, 0.04, 0.045), C_STEEL_DARK, [0.6, 44]);
      }
    }

    pushPart('cyl', viewer.matTRS(cx, floorY + 1.85, -halfZ + 0.34, 0, 0, Math.PI * 0.5, 0.24, 0.26, 0.24), C_STEEL, [0.62, 46], 'negZ', -(halfZ - 0.32));
    pushPart('torus', viewer.matTRS(cx, floorY + 1.85, -halfZ + 0.34, 0, Math.PI * 0.5, 0, 0.19, 0.19, 0.18), [0.16, 0.42, 0.72, 1.0], [0.4, 28], 'negZ', -(halfZ - 0.32));
    pushPart('bevelBox', viewer.matTRS(cx - 2.9 * scaleW, floorY + 0.03, halfZ - 1.7, 0, 0.15, 0, 1.45, 0.06, 0.38), C_RUBBER, [0.24, 16]);
    pushPart('box', viewer.matTRS(cx - 2.9 * scaleW, floorY + 0.062, halfZ - 1.7, 0, 0.15, 0, 1.32, 0.012, 0.14), [0.85, 0.62, 0.14, 1.0], [0.42, 28]);

    // 5. Extra twin-bay motorsport workshop equipment for the expanded Chassis & Dynamics garage
    if (opts.garageDoors === 2) {
      const C_LIFT_BLUE: Color4 = [0.10, 0.36, 0.56, 1.0];
      const C_SAFETY_YEL: Color4 = [0.88, 0.66, 0.14, 1.0];
      const C_SHADOW: Color4 = [0.008, 0.009, 0.012, 1.0];
      const addContactPad = (px: number, pz: number, w: number, d: number, rotY = 0) => {
        pushPart('box', viewer.matTRS(px, floorY + 0.003, pz, 0, rotY, 0, w, 0.004, d), C_SHADOW, [0.02, 10], 'floor', floorY - 0.02, PBR_PRESETS.grout);
      };

      // Contact shadows beneath main workshop furniture & equipment (zero shadow-map cost)
      addContactPad(tcX, tcZ, 1.72, 0.92);
      addContactPad(dcX, dcZ, 1.15, 0.95, -0.35);
      addContactPad(wbX, wbZ, 2.95, 1.18);
      addContactPad(gdX + 0.45, gdZ + 0.08, 2.15, 1.15);
      addContactPad(trX, trZ, 1.25, 1.25);

      // 5a. Two-post hydraulic car lift along the -Z back bay
      const liftX = cx - 4.2;
      const liftZ = -halfZ + 2.8;
      const liftSpanX = 3.15;
      const liftH = 3.65;
      for (const sx of [-1, 1]) {
        const px = liftX + sx * (liftSpanX * 0.5);
        addContactPad(px, liftZ, 0.86, 0.92);
        pushPart('bevelBox', viewer.matTRS(px, floorY + 0.035, liftZ, 0, 0, 0, 0.56, 0.07, 0.64), C_STEEL_DARK, [0.62, 46], undefined, undefined, PBR_PRESETS.castIron);
        pushPart('bevelBox', viewer.matTRS(px, floorY + liftH * 0.5, liftZ, 0, 0, 0, 0.24, liftH, 0.32), C_LIFT_BLUE, [0.64, 50], undefined, undefined, PBR_PRESETS.clearcoatPaint);
        // Lifting carriage & twin articulated swing arms with rubber lift pads
        pushPart('bevelBox', viewer.matTRS(px - sx * 0.12, floorY + 0.82, liftZ, 0, 0, 0, 0.22, 0.52, 0.36), C_STEEL_DARK, [0.64, 48], undefined, undefined, PBR_PRESETS.forgedSteel);
        for (const az of [-0.52, 0.52]) {
          const armAngle = az > 0 ? -sx * 0.42 : sx * 0.42;
          pushPart('box', viewer.matTRS(px - sx * 0.56, floorY + 0.64, liftZ + az * 0.55, 0, armAngle, 0, 0.96, 0.08, 0.11), C_STEEL, [0.68, 52], undefined, undefined, PBR_PRESETS.forgedSteel);
          pushPart('cyl', viewer.matTRS(px - sx * 0.95, floorY + 0.72, liftZ + az * 0.85, 0, 0, 0, 0.09, 0.05, 0.09), C_RUBBER, [0.22, 14], undefined, undefined, PBR_PRESETS.rubber);
        }
      }
      // Overhead equalizer crossbeam + hydraulic power unit on right post
      pushPart('bevelBox', viewer.matTRS(liftX, floorY + liftH - 0.08, liftZ, 0, 0, 0, liftSpanX + 0.28, 0.18, 0.24), C_LIFT_BLUE, [0.64, 50], undefined, undefined, PBR_PRESETS.clearcoatPaint);
      pushPart('cyl', viewer.matTRS(liftX + liftSpanX * 0.5 + 0.22, floorY + 1.48, liftZ, 0, 0, 0, 0.11, 0.48, 0.11), C_STEEL_DARK, [0.58, 44], undefined, undefined, PBR_PRESETS.forgedSteel);
      pushPart('cyl', viewer.matTRS(liftX + liftSpanX * 0.5 + 0.22, floorY + 1.88, liftZ, 0, 0, 0, 0.10, 0.32, 0.10), C_STEEL_BRUSH, [0.76, 58], undefined, undefined, PBR_PRESETS.cncBillet);

      // 5b. Mobile hydraulic engine hoist / shop crane near the +X/-Z bay
      const crX = cx + 6.9;
      const crZ = -halfZ + 2.8;
      addContactPad(crX - 0.52, crZ, 1.85, 1.25);
      for (const lz of [-0.46, 0.46]) {
        pushPart('box', viewer.matTRS(crX - 0.55, floorY + 0.09, crZ + lz, 0, 0, 0, 1.55, 0.08, 0.09), C_RED, [0.62, 48], undefined, undefined, PBR_PRESETS.clearcoatPaint);
        pushPart('cyl', viewer.matTRS(crX - 1.25, floorY + 0.045, crZ + lz, Math.PI * 0.5, 0, 0, 0.045, 0.05, 0.045), C_RUBBER, [0.24, 16], undefined, undefined, PBR_PRESETS.rubber);
      }
      pushPart('box', viewer.matTRS(crX + 0.18, floorY + 0.09, crZ, 0, 0, 0, 0.12, 0.09, 1.02), C_RED, [0.62, 48], undefined, undefined, PBR_PRESETS.clearcoatPaint);
      pushPart('bevelBox', viewer.matTRS(crX + 0.16, floorY + 0.96, crZ, 0, 0, 0.08, 0.11, 1.72, 0.11), C_RED, [0.62, 48], undefined, undefined, PBR_PRESETS.clearcoatPaint);
      pushPart('bevelBox', viewer.matTRS(crX - 0.58, floorY + 1.98, crZ, 0, 0, -0.22, 1.75, 0.10, 0.10), C_RED, [0.62, 48], undefined, undefined, PBR_PRESETS.clearcoatPaint);
      // Hydraulic ram cylinder + chrome piston rod + hanging hook & suspended spare V8 engine!
      pushPart('cyl', viewer.matTRS(crX - 0.16, floorY + 1.38, crZ, 0, 0, 0.52, 0.048, 0.72, 0.048), C_STEEL_DARK, [0.62, 46], undefined, undefined, PBR_PRESETS.forgedSteel);
      pushPart('cyl', viewer.matTRS(crX - 0.42, floorY + 1.66, crZ, 0, 0, 0.52, 0.024, 0.48, 0.024), C_CHROME, [0.88, 74], undefined, undefined, PBR_PRESETS.chrome);
      pushPart('cyl', viewer.matTRS(crX - 1.36, floorY + 1.98, crZ, 0, 0, 0, 0.015, 0.28, 0.015), C_CHROME, [0.84, 68], undefined, undefined, PBR_PRESETS.chrome);
      pushPart('torus', viewer.matTRS(crX - 1.36, floorY + 1.82, crZ, 0, 0, 0, 0.055, 0.055, 0.025), C_STEEL_BRUSH, [0.76, 60], undefined, undefined, PBR_PRESETS.cncBillet);

      // Suspended spare V8 engine hanging from the engine hoist chains
      const engX = crX - 1.36;
      const engY = floorY + 1.24;
      const engZ = crZ;
      pushPart('box', viewer.matTRS(engX, engY + 0.44, engZ, 0, 0, 0, 0.58, 0.035, 0.04), C_SAFETY_YEL, [0.58, 42], undefined, undefined, PBR_PRESETS.hazardPaint);
      for (const sx of [-0.24, 0.24]) {
        pushPart('cyl', viewer.matTRS(engX + sx, engY + 0.30, engZ, 0, 0, 0, 0.012, 0.28, 0.012), C_CHROME, [0.86, 70], undefined, undefined, PBR_PRESETS.chrome);
      }
      pushPart('bevelBox', viewer.matTRS(engX, engY, engZ, 0, 0, 0, 0.64, 0.32, 0.38), C_STEEL_BRUSH, [0.68, 52], undefined, undefined, PBR_PRESETS.castAluminum);
      pushPart('bevelBox', viewer.matTRS(engX, engY - 0.22, engZ, 0, 0, 0, 0.56, 0.14, 0.30), C_STEEL_DARK, [0.58, 44], undefined, undefined, PBR_PRESETS.castIron);
      pushPart('cyl', viewer.matTRS(engX + 0.35, engY - 0.04, engZ, 0, 0, Math.PI * 0.5, 0.11, 0.06, 0.11), C_STEEL_DARK, [0.64, 48], undefined, undefined, PBR_PRESETS.forgedSteel);
      pushPart('cyl', viewer.matTRS(engX - 0.36, engY - 0.02, engZ, 0, 0, Math.PI * 0.5, 0.19, 0.045, 0.19), C_STEEL, [0.72, 56], undefined, undefined, PBR_PRESETS.cncBillet);
      for (const sz of [-1, 1]) {
        pushPart('bevelBox', viewer.matTRS(engX, engY + 0.18, engZ + sz * 0.20, sz * 0.55, 0, 0, 0.60, 0.14, 0.20), C_STEEL_BRUSH, [0.70, 54], undefined, undefined, PBR_PRESETS.castAluminum);
        pushPart('bevelBox', viewer.matTRS(engX, engY + 0.26, engZ + sz * 0.25, sz * 0.55, 0, 0, 0.58, 0.075, 0.17), C_RED, [0.66, 54], undefined, undefined, PBR_PRESETS.clearcoatPaint);
        for (let hi = 0; hi < 4; hi++) {
          const hx = engX - 0.20 + hi * 0.135;
          pushPart('cyl', viewer.matTRS(hx, engY + 0.08, engZ + sz * 0.34, sz * 0.9, 0, 0, 0.024, 0.18, 0.024), C_BRASS, [0.80, 64], undefined, undefined, PBR_PRESETS.brass);
        }
      }
      pushPart('bevelBox', viewer.matTRS(engX, engY + 0.30, engZ, 0, 0, 0, 0.52, 0.10, 0.22), C_STEEL_DARK, [0.60, 46], undefined, undefined, PBR_PRESETS.castAluminum);
      for (const sz of [-0.055, 0.055]) {
        for (let vi = 0; vi < 4; vi++) {
          const vx = engX - 0.18 + vi * 0.12;
          pushPart('cyl', viewer.matTRS(vx, engY + 0.38, engZ + sz, 0, 0, 0, 0.024, 0.09, 0.024), C_CHROME, [0.88, 76], undefined, undefined, PBR_PRESETS.chrome);
        }
      }

      // 5f. Rolling engine assembly stand with a second spare inline-6 / race block near the -X/+Z bay
      const stX = cx - 7.8;
      const stZ = halfZ - 3.6;
      addContactPad(stX + 0.05, stZ, 1.25, 1.05, 0.35);
      pushPart('box', viewer.matTRS(stX, floorY + 0.08, stZ, 0, 0.35, 0, 0.92, 0.07, 0.08), C_LIFT_BLUE, [0.62, 48], undefined, undefined, PBR_PRESETS.clearcoatPaint);
      pushPart('box', viewer.matTRS(stX + 0.36, floorY + 0.08, stZ - 0.12, 0, 0.35, 0, 0.08, 0.07, 0.78), C_LIFT_BLUE, [0.62, 48], undefined, undefined, PBR_PRESETS.clearcoatPaint);
      pushPart('box', viewer.matTRS(stX - 0.38, floorY + 0.56, stZ + 0.14, 0, 0.35, -0.10, 0.09, 0.96, 0.09), C_LIFT_BLUE, [0.62, 48], undefined, undefined, PBR_PRESETS.clearcoatPaint);
      pushPart('cyl', viewer.matTRS(stX - 0.24, floorY + 0.98, stZ + 0.09, 0, 0.35, Math.PI * 0.5, 0.045, 0.24, 0.045), C_STEEL_BRUSH, [0.76, 60], undefined, undefined, PBR_PRESETS.cncBillet);
      pushPart('bevelBox', viewer.matTRS(stX + 0.10, floorY + 1.00, stZ - 0.04, 0, 0.35, 0, 0.62, 0.32, 0.24), C_STEEL_BRUSH, [0.68, 52], undefined, undefined, PBR_PRESETS.castAluminum);
      pushPart('bevelBox', viewer.matTRS(stX + 0.10, floorY + 1.22, stZ - 0.04, 0, 0.35, 0, 0.60, 0.12, 0.22), accent, [0.66, 54], undefined, undefined, PBR_PRESETS.clearcoatPaint);
      pushPart('cyl', viewer.matTRS(stX + 0.42, floorY + 0.94, stZ - 0.15, 0, 0.35, Math.PI * 0.5, 0.09, 0.05, 0.09), C_STEEL_DARK, [0.64, 48], undefined, undefined, PBR_PRESETS.forgedSteel);

      // Low-profile scissor jack lift pad tucked beside the two-post lift
      const scX = liftX;
      const scZ = liftZ + 1.55;
      addContactPad(scX, scZ, 1.72, 0.78);
      pushPart('bevelBox', viewer.matTRS(scX, floorY + 0.05, scZ, 0, 0, 0, 1.45, 0.06, 0.52), C_STEEL_DARK, [0.60, 44], undefined, undefined, PBR_PRESETS.forgedSteel);
      pushPart('box', viewer.matTRS(scX, floorY + 0.22, scZ, 0, 0, 0.32, 1.15, 0.06, 0.36), C_SAFETY_YEL, [0.58, 44], undefined, undefined, PBR_PRESETS.hazardPaint);
      pushPart('box', viewer.matTRS(scX, floorY + 0.22, scZ, 0, 0, -0.32, 1.15, 0.06, 0.36), C_SAFETY_YEL, [0.58, 44], undefined, undefined, PBR_PRESETS.hazardPaint);
      pushPart('bevelBox', viewer.matTRS(scX, floorY + 0.40, scZ, 0, 0, 0, 1.52, 0.07, 0.56), C_STEEL, [0.66, 50], undefined, undefined, PBR_PRESETS.forgedSteel);

      // 5c. Two-tier racing tire & spare wheel rack along the +Z wall
      const rkX = cx - 1.6;
      const rkZ = halfZ - 1.35;
      const rkW = 2.65;
      addContactPad(rkX, rkZ, rkW + 0.35, 1.05);
      for (const sx of [-1, 1]) {
        for (const sz of [-0.34, 0.34]) {
          pushPart('box', viewer.matTRS(rkX + sx * (rkW * 0.5), floorY + 1.05, rkZ + sz, 0, 0, 0, 0.06, 2.1, 0.06), C_STEEL_DARK, [0.60, 44], undefined, undefined, PBR_PRESETS.forgedSteel);
        }
      }
      for (const ry of [0.36, 1.32]) {
        for (const sz of [-0.32, 0.32]) {
          pushPart('box', viewer.matTRS(rkX, floorY + ry, rkZ + sz, 0, 0, 0, rkW, 0.055, 0.05), C_STEEL, [0.66, 48], undefined, undefined, PBR_PRESETS.forgedSteel);
        }
        for (let wi = 0; wi < 4; wi++) {
          const wx = rkX - 0.94 + wi * 0.62;
          pushPart('torus', viewer.matTRS(wx, floorY + ry + 0.36, rkZ, 0, Math.PI * 0.5, 0, 0.38, 0.38, 0.28), C_RUBBER, [0.22, 16], undefined, undefined, PBR_PRESETS.rubber);
          pushPart('cyl', viewer.matTRS(wx, floorY + ry + 0.36, rkZ, 0, 0, Math.PI * 0.5, 0.26, 0.24, 0.26), wi % 2 === 0 ? C_STEEL_BRUSH : [0.46, 0.38, 0.24, 1.0], [0.80, 64], undefined, undefined, PBR_PRESETS.cncBillet);
        }
      }

      // 5d. Industrial dyno exhaust extraction blower unit near +X/+Z corner (spinning fan drawn in chassisViewer)
      const exX = cx + halfW - 4.2;
      const exZ = halfZ - 2.2;
      addContactPad(exX, exZ, 1.25, 1.08, -0.35);
      pushPart('bevelBox', viewer.matTRS(exX, floorY + 0.52, exZ, 0, -0.35, 0, 0.95, 0.92, 0.78), C_STEEL_DARK, [0.58, 44], undefined, undefined, PBR_PRESETS.castIron);
      pushPart('cyl', viewer.matTRS(exX - 0.14, floorY + 0.64, exZ - 0.32, Math.PI * 0.5, 0, -0.35, 0.34, 0.22, 0.34), C_SAFETY_YEL, [0.56, 42], undefined, undefined, PBR_PRESETS.hazardPaint);
      pushPart('cyl', viewer.matTRS(exX - 0.14, floorY + 0.64, exZ - 0.38, Math.PI * 0.5, 0, -0.35, 0.26, 0.16, 0.26), C_STEEL, [0.68, 52], undefined, undefined, PBR_PRESETS.forgedSteel);
      pushPart('cyl', viewer.matTRS(exX + 0.15, floorY + 2.35, exZ + 0.10, 0, 0, 0, 0.18, 3.1, 0.18), C_STEEL_BRUSH, [0.76, 58], undefined, undefined, PBR_PRESETS.cncBillet);

      // 5e. Horizontal shop air compressor tank near the -X/-Z workbench corner + wall air line to lift
      const cpX = cx - 7.8;
      const cpZ = -halfZ + 1.55;
      addContactPad(cpX, cpZ, 1.65, 0.78);
      pushPart('cyl', viewer.matTRS(cpX, floorY + 0.44, cpZ, 0, 0, Math.PI * 0.5, 0.26, 1.18, 0.26), C_RED, [0.64, 50], undefined, undefined, PBR_PRESETS.clearcoatPaint);
      for (const sx of [-0.59, 0.59]) {
        pushPart('sphere', viewer.matTRS(cpX + sx, floorY + 0.44, cpZ, 0, 0, 0, 0.25, 0.26, 0.26), C_RED, [0.64, 50], undefined, undefined, PBR_PRESETS.clearcoatPaint);
      }
      for (const sx of [-0.42, 0.42]) {
        pushPart('box', viewer.matTRS(cpX + sx, floorY + 0.12, cpZ, 0, 0, 0, 0.10, 0.24, 0.42), C_STEEL_DARK, [0.58, 44], undefined, undefined, PBR_PRESETS.forgedSteel);
      }
      pushPart('bevelBox', viewer.matTRS(cpX, floorY + 0.72, cpZ, 0, 0, 0, 0.78, 0.05, 0.32), C_STEEL_DARK, [0.60, 46], undefined, undefined, PBR_PRESETS.forgedSteel);
      pushPart('cyl', viewer.matTRS(cpX - 0.22, floorY + 0.88, cpZ, 0, 0, Math.PI * 0.5, 0.13, 0.34, 0.13), C_LIFT_BLUE, [0.62, 48], undefined, undefined, PBR_PRESETS.clearcoatPaint);
      pushPart('bevelBox', viewer.matTRS(cpX + 0.20, floorY + 0.90, cpZ, 0, 0, 0, 0.22, 0.28, 0.22), C_STEEL, [0.66, 50], undefined, undefined, PBR_PRESETS.castAluminum);
      pushPart('cyl', viewer.matTRS(cpX + 0.02, floorY + 0.84, cpZ + 0.16, Math.PI * 0.5, 0, 0, 0.055, 0.03, 0.055), C_BRASS, [0.82, 66], undefined, undefined, PBR_PRESETS.brass);

      // Wall-mounted blue compressed-air conduit linking compressor -> workbench -> two-post lift
      const airY = floorY + 2.92;
      const airZ = -halfZ + 0.12;
      pushPart('cyl', viewer.matTRS(cx - 7.8, floorY + 1.92, airZ, 0, 0, 0, 0.024, 2.02, 0.024), C_LIFT_BLUE, [0.68, 52], 'negZ', -(halfZ - 0.32), PBR_PRESETS.clearcoatPaint);
      pushPart('cyl', viewer.matTRS((cpX + liftX) * 0.5, airY, airZ, 0, 0, Math.PI * 0.5, 0.024, Math.abs(liftX - cpX) + 0.4, 0.024), C_LIFT_BLUE, [0.68, 52], 'negZ', -(halfZ - 0.32), PBR_PRESETS.clearcoatPaint);
      pushPart('cyl', viewer.matTRS(liftX + liftSpanX * 0.5, floorY + 2.40, airZ, 0, 0, 0, 0.024, 1.05, 0.024), C_LIFT_BLUE, [0.68, 52], 'negZ', -(halfZ - 0.32), PBR_PRESETS.clearcoatPaint);
    } else {
      // 5b. Scattered loose engine parts around the engine garage (zero extra draw calls via instancing)
      const C_WOOD: Color4 = [0.32, 0.23, 0.14, 1.0];
      const C_OIL: Color4 = [0.02, 0.018, 0.015, 1.0];
      const C_SHADOW: Color4 = [0.008, 0.009, 0.012, 1.0];
      const addPad = (px: number, pz: number, w: number, d: number, rotY = 0) => {
        pushPart('box', viewer.matTRS(px, floorY + 0.003, pz, 0, rotY, 0, w, 0.004, d), C_SHADOW, [0.02, 10], 'floor', floorY - 0.02, PBR_PRESETS.grout);
      };

      // (a) Bare inline-4 cylinder block on a timber skid pallet beside the red drawer (left)
      const blkX = cx - 6.95;
      const blkZ = -5.15;
      const blkYaw = 0.42;
      addPad(blkX, blkZ, 1.25, 0.86, blkYaw);
      for (const sz of [-0.24, 0, 0.24]) {
        pushPart('box', viewer.matTRS(blkX, floorY + 0.045, blkZ + sz, 0, blkYaw, 0, 0.96, 0.035, 0.14), C_WOOD, [0.16, 12], undefined, undefined, PBR_PRESETS.grout);
      }
      for (const sx of [-0.36, 0.36]) {
        pushPart('box', viewer.matTRS(blkX + sx, floorY + 0.018, blkZ, 0, blkYaw, 0, 0.10, 0.036, 0.68), C_WOOD, [0.16, 12], undefined, undefined, PBR_PRESETS.grout);
      }
      pushPart('bevelBox', viewer.matTRS(blkX, floorY + 0.28, blkZ, 0, blkYaw, 0, 0.72, 0.42, 0.38), C_STEEL_BRUSH, [0.58, 42], undefined, undefined, PBR_PRESETS.castAluminum);
      pushPart('bevelBox', viewer.matTRS(blkX, floorY + 0.09, blkZ, 0, blkYaw, 0, 0.78, 0.055, 0.44), C_STEEL_DARK, [0.56, 40], undefined, undefined, PBR_PRESETS.castIron);
      for (let bi = 0; bi < 4; bi++) {
        const off = -0.24 + bi * 0.16;
        const bx = blkX + off * Math.cos(-blkYaw);
        const bz = blkZ + off * Math.sin(-blkYaw);
        pushPart('hollowCyl', viewer.matTRS(bx, floorY + 0.495, bz, 0, 0, 0, 0.072, 0.03, 0.072), C_STEEL_DARK, [0.76, 60], undefined, undefined, PBR_PRESETS.forgedSteel);
        pushPart('cyl', viewer.matTRS(bx, floorY + 0.486, bz, 0, 0, 0, 0.056, 0.02, 0.056), C_SHADOW, [0.05, 10], undefined, undefined, PBR_PRESETS.grout);
        pushPart('cyl', viewer.matTRS(bx - 0.08 * Math.sin(blkYaw), floorY + 0.28, bz + 0.195 * Math.cos(blkYaw), Math.PI * 0.5, blkYaw, 0, 0.032, 0.022, 0.032), C_BRASS, [0.82, 66], undefined, undefined, PBR_PRESETS.brass);
      }

      // (b) Forged crankshaft on rubber V-blocks angled between the red drawer & desk
      const ckX = cx - 2.85;
      const ckZ = -5.45;
      const ckYaw = -0.52;
      addPad(ckX, ckZ, 1.18, 0.46, ckYaw);
      for (const sx of [-0.34, 0.34]) {
        pushPart('bevelBox', viewer.matTRS(ckX + sx * Math.cos(-ckYaw), floorY + 0.07, ckZ + sx * Math.sin(-ckYaw), 0, ckYaw, 0, 0.14, 0.14, 0.24), C_RUBBER, [0.22, 14], undefined, undefined, PBR_PRESETS.rubber);
      }
      pushPart('cyl', viewer.matTRS(ckX, floorY + 0.18, ckZ, 0, ckYaw, Math.PI * 0.5, 0.036, 0.92, 0.036), C_CHROME, [0.86, 72], undefined, undefined, PBR_PRESETS.chrome);
      for (let wi = 0; wi < 4; wi++) {
        const off = -0.27 + wi * 0.18;
        const wx = ckX + off * Math.cos(-ckYaw);
        const wz = ckZ + off * Math.sin(-ckYaw);
        pushPart('crankWeb', viewer.matTRS(wx, floorY + 0.18, wz, wi * Math.PI * 0.5 + 0.7, ckYaw, Math.PI * 0.5, 0.10, 0.036, 0.14), C_STEEL, [0.68, 52], undefined, undefined, PBR_PRESETS.forgedSteel);
      }
      pushPart('gear', viewer.matTRS(ckX - 0.45 * Math.cos(-ckYaw), floorY + 0.18, ckZ - 0.45 * Math.sin(-ckYaw), 0, ckYaw, Math.PI * 0.5, 0.095, 0.04, 0.095), C_STEEL_DARK, [0.74, 58], undefined, undefined, PBR_PRESETS.forgedSteel);
      pushPart('cyl', viewer.matTRS(ckX + 0.46 * Math.cos(-ckYaw), floorY + 0.18, ckZ + 0.46 * Math.sin(-ckYaw), 0, ckYaw, Math.PI * 0.5, 0.125, 0.03, 0.125), C_STEEL_BRUSH, [0.78, 62], undefined, undefined, PBR_PRESETS.cncBillet);

      // (c) Loose pistons, forged connecting rod & wrist pin right beside the desk (right)
      const piX = cx + 2.28;
      const piZ = -6.02;
      addPad(piX, piZ, 0.98, 0.68, -0.34);
      pushPart('cyl', viewer.matTRS(piX - 0.24, floorY + 0.095, piZ - 0.14, 0, 0.15, 0, 0.11, 0.19, 0.11), C_STEEL_BRUSH, [0.80, 64], undefined, undefined, PBR_PRESETS.cncBillet);
      for (const ry of [0.135, 0.158, 0.176]) {
        pushPart('torus', viewer.matTRS(piX - 0.24, floorY + ry, piZ - 0.14, Math.PI * 0.5, 0, 0, 0.112, 0.112, 0.012), C_STEEL_DARK, [0.70, 56], undefined, undefined, PBR_PRESETS.forgedSteel);
      }
      pushPart('cyl', viewer.matTRS(piX + 0.22, floorY + 0.105, piZ + 0.16, 0, 1.12, Math.PI * 0.5, 0.105, 0.18, 0.105), C_STEEL_BRUSH, [0.80, 64], undefined, undefined, PBR_PRESETS.cncBillet);
      pushPart('box', viewer.matTRS(piX - 0.02, floorY + 0.026, piZ + 0.24, 0, 0.58, 0, 0.34, 0.036, 0.055), C_STEEL, [0.72, 56], undefined, undefined, PBR_PRESETS.forgedSteel);
      pushPart('hollowCyl', viewer.matTRS(piX - 0.15, floorY + 0.032, piZ + 0.14, 0, 0, 0, 0.064, 0.048, 0.064), C_STEEL, [0.74, 58], undefined, undefined, PBR_PRESETS.forgedSteel);
      pushPart('cyl', viewer.matTRS(piX + 0.14, floorY + 0.025, piZ - 0.24, 0, -0.84, Math.PI * 0.5, 0.026, 0.16, 0.026), C_CHROME, [0.88, 74], undefined, undefined, PBR_PRESETS.chrome);

      // (d) Camshaft & coiled valve springs casually dropped in front of the red drawer
      const cmX = cx - 4.15;
      const cmZ = -4.22;
      const cmYaw = 0.68;
      addPad(cmX, cmZ, 1.05, 0.58, cmYaw);
      pushPart('cyl', viewer.matTRS(cmX, floorY + 0.06, cmZ, 0, cmYaw, Math.PI * 0.5, 0.026, 0.78, 0.026), C_CHROME, [0.86, 72], undefined, undefined, PBR_PRESETS.chrome);
      for (let li = 0; li < 4; li++) {
        const off = -0.24 + li * 0.16;
        pushPart('camLobe', viewer.matTRS(cmX + off * Math.cos(-cmYaw), floorY + 0.06, cmZ + off * Math.sin(-cmYaw), li * 1.65 + 0.3, cmYaw, Math.PI * 0.5, 0.062, 0.03, 0.062), C_STEEL, [0.76, 62], undefined, undefined, PBR_PRESETS.forgedSteel);
      }
      pushPart('gear', viewer.matTRS(cmX + 0.38 * Math.cos(-cmYaw), floorY + 0.095, cmZ + 0.38 * Math.sin(-cmYaw), 0, cmYaw, Math.PI * 0.5, 0.095, 0.032, 0.095), C_BRASS, [0.82, 66], undefined, undefined, PBR_PRESETS.brass);
      for (const [ox, oz, rot] of [[-0.22, -0.24, 0.4], [-0.04, -0.32, 1.1], [0.18, -0.14, 0.8]]) {
        pushPart('spring', viewer.matTRS(cmX + ox, floorY + 0.085, cmZ + oz, 0, rot, 0, 0.052, 0.17, 0.052), C_STEEL_DARK, [0.72, 58], undefined, undefined, PBR_PRESETS.forgedSteel);
        pushPart('cyl', viewer.matTRS(cmX + ox, floorY + 0.175, cmZ + oz, 0, 0, 0, 0.056, 0.022, 0.056), C_BRASS, [0.80, 64], undefined, undefined, PBR_PRESETS.brass);
      }

      // (e) Loose turbocharger snail & exhaust manifold stubs between the desk & dyno cart
      const tbX = cx + 2.75;
      const tbZ = -4.78;
      const tbYaw = -0.74;
      addPad(tbX, tbZ, 0.92, 0.85, tbYaw);
      pushPart('torus', viewer.matTRS(tbX, floorY + 0.16, tbZ, 0, 0.95, 0, 0.17, 0.17, 0.10), C_STEEL_BRUSH, [0.78, 62], undefined, undefined, PBR_PRESETS.castAluminum);
      pushPart('cyl', viewer.matTRS(tbX + 0.08, floorY + 0.16, tbZ - 0.10, Math.PI * 0.5, 0.95, 0, 0.09, 0.18, 0.09), C_STEEL_DARK, [0.58, 42], undefined, undefined, PBR_PRESETS.castIron);
      pushPart('torus', viewer.matTRS(tbX + 0.15, floorY + 0.16, tbZ - 0.19, 0, 0.95, 0, 0.15, 0.15, 0.09), [0.36, 0.24, 0.18, 1.0], [0.50, 36], undefined, undefined, PBR_PRESETS.castIron);
      pushPart('cyl', viewer.matTRS(tbX - 0.16, floorY + 0.26, tbZ + 0.06, 0, 0.95, Math.PI * 0.5, 0.042, 0.12, 0.042), C_BRASS, [0.82, 66], undefined, undefined, PBR_PRESETS.brass);
      pushPart('box', viewer.matTRS(tbX - 0.28, floorY + 0.025, tbZ - 0.20, 0, 0.34, 0, 0.52, 0.028, 0.10), C_STEEL_DARK, [0.62, 46], undefined, undefined, PBR_PRESETS.forgedSteel);
      for (let ei = 0; ei < 4; ei++) {
        const off = -0.18 + ei * 0.12;
        pushPart('cyl', viewer.matTRS(tbX - 0.28 + off * Math.cos(-0.34), floorY + 0.08, tbZ - 0.20 + off * Math.sin(-0.34), -0.35, 0.34, 0, 0.028, 0.16, 0.028), [0.46, 0.34, 0.26, 1.0], [0.58, 44], undefined, undefined, PBR_PRESETS.forgedSteel);
      }

      // (f) Billet flywheel, clutch disc & scattered hex bolts near the front-left of the red drawer
      const fwX = cx - 6.02;
      const fwZ = -3.85;
      addPad(fwX, fwZ, 0.92, 0.82, 0.38);
      pushPart('cyl', viewer.matTRS(fwX, floorY + 0.028, fwZ, 0, 0, 0, 0.28, 0.056, 0.28), C_STEEL_BRUSH, [0.82, 66], undefined, undefined, PBR_PRESETS.cncBillet);
      pushPart('gear', viewer.matTRS(fwX, floorY + 0.024, fwZ, 0, 0, 0, 0.30, 0.03, 0.30), C_STEEL_DARK, [0.72, 54], undefined, undefined, PBR_PRESETS.forgedSteel);
      pushPart('cyl', viewer.matTRS(fwX + 0.24, floorY + 0.068, fwZ + 0.26, 0.22, -0.45, 0.10, 0.22, 0.024, 0.22), C_BRASS, [0.68, 52], undefined, undefined, PBR_PRESETS.brass);
      const bolts = [
        [-0.41, 0.18], [-0.24, 0.36], [-0.35, -0.14], [0.44, -0.22],
        [0.52, -0.06], [0.33, 0.04], [-0.11, 0.42], [0.12, -0.34],
        [0.62, 0.19], [-0.48, 0.31],
      ];
      for (const [ox, oz] of bolts) {
        pushPart('hex', viewer.matTRS(fwX + ox, floorY + 0.015, fwZ + oz, ox > 0 ? Math.PI * 0.5 : 0, ox * 5.2, oz * 4.1, 0.022, 0.03, 0.022), C_CHROME, [0.88, 76], undefined, undefined, PBR_PRESETS.chrome);
      }

      // (g) Rubber mat with spare red painted valve cover & timing pulley right in front of the desk
      const vcX = cx + 0.85;
      const vcZ = -5.12;
      const vcYaw = -0.27;
      pushPart('bevelBox', viewer.matTRS(vcX, floorY + 0.012, vcZ, 0, vcYaw, 0, 0.92, 0.024, 0.56), C_RUBBER, [0.18, 12], undefined, undefined, PBR_PRESETS.rubber);
      pushPart('bevelBox', viewer.matTRS(vcX - 0.10, floorY + 0.09, vcZ + 0.04, 0, vcYaw + 0.12, 0, 0.62, 0.13, 0.24), C_RED, [0.66, 54], undefined, undefined, PBR_PRESETS.clearcoatPaint);
      pushPart('cyl', viewer.matTRS(vcX - 0.30, floorY + 0.175, vcZ - 0.02, 0, 0, 0, 0.042, 0.04, 0.042), C_BRASS, [0.82, 66], undefined, undefined, PBR_PRESETS.brass);
      pushPart('gear', viewer.matTRS(vcX + 0.31, floorY + 0.045, vcZ - 0.08, 0, 0.38, 0, 0.11, 0.036, 0.11), C_STEEL_BRUSH, [0.82, 66], undefined, undefined, PBR_PRESETS.cncBillet);

      // (h) Oil drain pan tucked near the front-left corner of the desk
      const opX = cx - 1.38;
      const opZ = -5.72;
      addPad(opX, opZ, 0.72, 0.72);
      pushPart('cyl', viewer.matTRS(opX, floorY + 0.042, opZ, 0, 0, 0, 0.29, 0.084, 0.29), C_STEEL_DARK, [0.45, 30], undefined, undefined, PBR_PRESETS.rubber);
      pushPart('cyl', viewer.matTRS(opX, floorY + 0.082, opZ, 0, 0, 0, 0.25, 0.012, 0.25), C_OIL, [0.92, 82], undefined, undefined, PBR_PRESETS.temperedGlass);
    }
  }

  // Optional uniform scale of the garage around (cx, floorY, 0) so the vehicle fills more of the room
  const envScale = typeof opts.envScale === 'number' && opts.envScale > 0.2 ? opts.envScale : 1.0;
  if (Math.abs(envScale - 1.0) > 1e-4) {
    for (const item of list) {
      const m = item.model;
      for (let i = 0; i < 12; i++) {
        m[i] *= envScale;
      }
      m[12] = cx + (m[12] - cx) * envScale;
      m[13] = floorY + (m[13] - floorY) * envScale;
      m[14] = m[14] * envScale;
      if (item.clipSide && typeof item.clipLim === 'number') {
        if (item.clipSide === 'posX' || item.clipSide === 'negX') {
          item.clipLim = cx + (item.clipLim - cx) * envScale;
        } else if (item.clipSide === 'posZ' || item.clipSide === 'negZ') {
          item.clipLim = item.clipLim * envScale;
        } else if (item.clipSide === 'ceil' || item.clipSide === 'floor') {
          item.clipLim = floorY + (item.clipLim - floorY) * envScale;
        }
      }
    }
  }

  list.sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
  return list;
}
