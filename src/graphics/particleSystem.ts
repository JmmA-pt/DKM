/**
 * Real-time CPU-integrated, GPU-rendered particle simulation for CAD Realism
 * exhaust smoke, overrun/shift/rev-limiter backfire flames, glowing embers,
 * and buoyant steam plumes.
 */

import type { ExhaustMuffler } from '../physics/icePhysics';

export const PARTICLE_KIND_SMOKE = 0;
export const PARTICLE_KIND_FLAME = 1;
export const PARTICLE_KIND_SPARK = 2;

/** Interleaved floats per particle uploaded to WebGL: x,y,z, size, r,g,b,a, seed, kind */
export const PARTICLE_FLOATS = 10;
export const PARTICLE_STRIDE_BYTES = PARTICLE_FLOATS * 4;

export interface ExhaustEmitterTip {
  x: number;
  y: number;
  z: number;
  /** Normalized exhaust jet direction (world space) */
  dx: number;
  dy: number;
  dz: number;
  /** Tip radius in world units */
  r: number;
  /** True for hot/straight-pipe/race tips that backfire more aggressively */
  hot?: boolean;
  /** How far the exhaust moves away in the exploded view */
  explode?: readonly number[];
}

/** The tips where the exploded view has moved them (0 = assembled, 1 = fully apart). */
export function explodeTips(tips: readonly ExhaustEmitterTip[], scale: number): readonly ExhaustEmitterTip[] {
  if (scale < 0.001) return tips;
  return tips.map((t) => {
    const [ex, ey, ez] = t.explode ?? [0, 0, 0];
    return { ...t, x: t.x + ex * scale, y: t.y + ey * scale, z: t.z + ez * scale };
  });
}

/** How strongly the engine backfires through each muffler. */
const MUFFLER_BACKFIRE: Record<ExhaustMuffler, number> = {
  'OEM Câmara': 0.45,
  'Ressonador / Glasspack': 0.8,
  'Straight-Through': 0.95,
  'Twin-Chamber Muscle': 1.1,
  Valvetronic: 1.25,
  'Sem Silenciador': 1.45,
};

export interface ExhaustSimInput {
  dt: number;
  isOn: boolean;
  rpmRatio: number;
  throttle01: number;
  gear?: number;
  fuel: string;
  muffler?: ExhaustMuffler;
  isRotary?: boolean;
  isTurbo?: boolean;
  tips: readonly ExhaustEmitterTip[];
  /** Optional world-scale multiplier (e.g. chassis vs bench engine) */
  scale?: number;
}

export interface SteamSimInput {
  dt: number;
  isOn: boolean;
  rpmRatio: number;
  throttle01: number;
  pressureBar: number;
  condenserScale: number;
  origin: readonly number[];
}

interface Particle {
  active: boolean;
  kind: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  sizeStart: number;
  sizeEnd: number;
  drag: number;
  buoyancy: number;
  turbulence: number;
  r: number;
  g: number;
  b: number;
  a: number;
  seed: number;
}

export interface PackedParticlePasses {
  /** Alpha-blended smoke / steam vertices (PARTICLE_FLOATS per particle) */
  smokeData: Float32Array;
  smokeCount: number;
  /** Additive-blended backfire flame + spark vertices (PARTICLE_FLOATS per particle) */
  additiveData: Float32Array;
  additiveCount: number;
}

export class ExhaustParticleSystem {
  private readonly pool: Particle[];
  private readonly maxParticles: number;
  private cursor = 0;
  private rngState = 0x51a7c3d9;

  // Packed reusable GPU upload buffers (zero per-frame allocations)
  private readonly smokeBuf: Float32Array;
  private readonly additiveBuf: Float32Array;

  // Engine transient detection for realistic backfire pops & bangs
  private prevThrottle = 0;
  private prevGear = 1;
  private prevRpmRatio = 0;
  private backfireTimeLeft = 0;
  private backfireIntensity = 0;
  private popCooldown = 0;
  private smokeAccum = 0;
  private flameAccum = 0;
  private simTime = 0;

  constructor(maxParticles = 320) {
    this.maxParticles = Math.max(32, maxParticles);
    this.pool = [];
    for (let i = 0; i < this.maxParticles; i++) {
      this.pool.push({
        active: false,
        kind: PARTICLE_KIND_SMOKE,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 1,
        sizeStart: 0.08,
        sizeEnd: 0.25,
        drag: 1.5,
        buoyancy: 0.4,
        turbulence: 0.3,
        r: 0.5,
        g: 0.5,
        b: 0.5,
        a: 0.5,
        seed: 0,
      });
    }
    this.smokeBuf = new Float32Array(this.maxParticles * PARTICLE_FLOATS);
    this.additiveBuf = new Float32Array(this.maxParticles * PARTICLE_FLOATS);
  }

  /** Fast deterministic PRNG (xorshift32) in [0, 1) */
  private rand(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x;
    return ((x >>> 0) & 0xffffff) / 0x1000000;
  }

  private randSigned(): number {
    return this.rand() * 2 - 1;
  }

  public clear(): void {
    for (let i = 0; i < this.maxParticles; i++) {
      this.pool[i].active = false;
    }
    this.backfireTimeLeft = 0;
    this.backfireIntensity = 0;
    this.smokeAccum = 0;
    this.flameAccum = 0;
  }

  public getActiveCount(): number {
    let n = 0;
    for (let i = 0; i < this.maxParticles; i++) {
      if (this.pool[i].active) n++;
    }
    return n;
  }

  public isBackfiring(): boolean {
    return this.backfireTimeLeft > 0.001;
  }

  private spawn(
    kind: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
    sizeStart: number,
    sizeEnd: number,
    drag: number,
    buoyancy: number,
    turbulence: number,
    r: number,
    g: number,
    b: number,
    a: number
  ): void {
    // Prefer an inactive slot; otherwise overwrite oldest ring slot
    let slot: Particle | null = null;
    for (let i = 0; i < this.maxParticles; i++) {
      const idx = (this.cursor + i) % this.maxParticles;
      if (!this.pool[idx].active) {
        slot = this.pool[idx];
        this.cursor = (idx + 1) % this.maxParticles;
        break;
      }
    }
    if (!slot) {
      slot = this.pool[this.cursor];
      this.cursor = (this.cursor + 1) % this.maxParticles;
    }
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.maxAge = Math.max(0.04, maxAge);
    slot.sizeStart = sizeStart;
    slot.sizeEnd = sizeEnd;
    slot.drag = drag;
    slot.buoyancy = buoyancy;
    slot.turbulence = turbulence;
    slot.r = r;
    slot.g = g;
    slot.b = b;
    slot.a = a;
    slot.seed = this.rand() * 6.2831853;
  }

  /** Trigger an explicit backfire pop burst across tips */
  public triggerBackfire(
    tips: readonly ExhaustEmitterTip[],
    intensity: number,
    nitro: boolean,
    scale = 1.0
  ): void {
    const k = Math.max(0.25, Math.min(1.6, intensity));
    for (const tip of tips) {
      const tipBoost = tip.hot || nitro ? 1.18 : 0.85;
      const jetSpeed = (2.2 + 1.8 * k) * tipBoost * scale;
      const flameCount = Math.max(3, Math.round(5 * k));
      for (let i = 0; i < flameCount; i++) {
        const spread = (0.14 + 0.12 * this.rand()) * scale;
        const speed = jetSpeed * (0.68 + 0.55 * this.rand());
        const isCore = i < 2;
        const r = nitro ? 1.0 : isCore ? 0.58 : 1.0;
        const g = nitro ? 0.68 + 0.24 * this.rand() : isCore ? 0.82 : 0.44 + 0.32 * this.rand();
        const b = nitro ? 0.16 : isCore ? 1.0 : 0.10 + 0.12 * this.rand();
        this.spawn(
          PARTICLE_KIND_FLAME,
          tip.x + tip.dx * tip.r * 0.35 + this.randSigned() * tip.r * 0.25,
          tip.y + tip.dy * tip.r * 0.35 + this.randSigned() * tip.r * 0.25,
          tip.z + tip.dz * tip.r * 0.35 + this.randSigned() * tip.r * 0.25,
          tip.dx * speed + this.randSigned() * spread,
          tip.dy * speed + this.randSigned() * spread + 0.12 * scale,
          tip.dz * speed + this.randSigned() * spread,
          0.09 + 0.11 * this.rand(),
          tip.r * (isCore ? 1.15 : 1.45),
          tip.r * (isCore ? 1.9 : 3.2) * tipBoost,
          5.2,
          0.45 * scale,
          0.35 * scale,
          r,
          g,
          b,
          Math.min(1.0, (isCore ? 0.96 : 0.84) * k)
        );
      }

      // Glowing carbon/fuel ember sparks flying out from the pop
      const sparkCount = Math.max(2, Math.round(3 * k));
      for (let s = 0; s < sparkCount; s++) {
        const spSpeed = jetSpeed * (1.25 + 0.75 * this.rand());
        this.spawn(
          PARTICLE_KIND_SPARK,
          tip.x + tip.dx * tip.r * 0.4,
          tip.y + tip.dy * tip.r * 0.4,
          tip.z + tip.dz * tip.r * 0.4,
          tip.dx * spSpeed + this.randSigned() * 0.55 * scale,
          tip.dy * spSpeed + (0.15 + this.rand() * 0.45) * scale,
          tip.dz * spSpeed + this.randSigned() * 0.55 * scale,
          0.18 + 0.22 * this.rand(),
          Math.max(0.014 * scale, tip.r * 0.28),
          Math.max(0.008 * scale, tip.r * 0.14),
          1.8,
          -1.6 * scale, // slight gravity arc for hot sparks
          0.15 * scale,
          1.0,
          0.74 + 0.20 * this.rand(),
          0.26,
          0.95
        );
      }

      // Trailing unburnt-fuel dark puff right after the bang
      const smSpeed = (0.75 + 0.5 * this.rand()) * scale;
      this.spawn(
        PARTICLE_KIND_SMOKE,
        tip.x + tip.dx * tip.r * 0.5,
        tip.y + tip.dy * tip.r * 0.5,
        tip.z + tip.dz * tip.r * 0.5,
        tip.dx * smSpeed + this.randSigned() * 0.16 * scale,
        tip.dy * smSpeed + 0.22 * scale,
        tip.dz * smSpeed + this.randSigned() * 0.16 * scale,
        0.70 + 0.45 * this.rand(),
        tip.r * 1.4,
        tip.r * 4.8,
        2.4,
        0.52 * scale,
        0.48 * scale,
        0.10,
        0.11,
        0.13,
        0.46 * Math.min(1.0, k)
      );
    }
  }

  /** Step physics & emit exhaust smoke + backfire particles for ICE/Chassis */
  public updateExhaust(input: ExhaustSimInput): void {
    const dt = Math.max(0, Math.min(0.05, input.dt));
    if (dt <= 0) return;
    this.simTime += dt;
    this.integrate(dt);

    const { isOn, rpmRatio, throttle01, fuel, tips } = input;
    const scale = input.scale ?? 1.0;
    const isDiesel = fuel === 'Diesel' || fuel === 'Biodiesel';
    const isNitro = fuel === 'Nitrometano';
    const isE85 = fuel === 'Etanol (E85)' || fuel === 'Metanol';
    const mufflerBackfireMult = MUFFLER_BACKFIRE[input.muffler ?? 'OEM Câmara'];

    if (isOn && tips.length > 0) {
      // 1. Detect throttle lift-off overrun, gear shifts, and rev-limiter cut
      const dThrottle = throttle01 - this.prevThrottle;
      // The revs have already dropped when an upshift shows
      const shiftRpm = Math.max(rpmRatio, this.prevRpmRatio);
      const gearChanged =
        typeof input.gear === 'number' &&
        input.gear !== this.prevGear &&
        shiftRpm > 0.45;

      if (!isDiesel) {
        if (dThrottle < -0.18 && this.prevThrottle > 0.30 && rpmRatio > 0.34) {
          // Sharp lift-off from load -> multi-pop overrun crackle & flame
          const strength =
            (0.65 + rpmRatio * 0.75) *
            mufflerBackfireMult *
            (input.isRotary ? 1.35 : 1.0) *
            (input.isTurbo ? 1.2 : 1.0);
          this.backfireTimeLeft = Math.max(this.backfireTimeLeft, 0.22 + 0.26 * Math.min(1, strength));
          this.backfireIntensity = Math.max(this.backfireIntensity, Math.min(1.5, strength));
          this.triggerBackfire(tips, this.backfireIntensity, isNitro, scale);
          this.popCooldown = 0.065;
        } else if (gearChanged) {
          // High-RPM upshift/downshift ignition-cut bang
          const strength = (0.7 + shiftRpm * 0.65) * mufflerBackfireMult;
          this.backfireTimeLeft = Math.max(this.backfireTimeLeft, 0.16);
          this.backfireIntensity = Math.max(this.backfireIntensity, Math.min(1.4, strength));
          this.triggerBackfire(tips, this.backfireIntensity, isNitro, scale);
          this.popCooldown = 0.07;
        } else if (rpmRatio > (isNitro ? 0.58 : 0.86) && throttle01 > 0.55) {
          // Sustained high-RPM / rev-limiter flame pulses
          this.backfireTimeLeft = Math.max(this.backfireTimeLeft, 0.10);
          this.backfireIntensity = Math.max(
            this.backfireIntensity,
            (isNitro ? 1.25 : 0.85) * Math.max(0.65, mufflerBackfireMult)
          );
        }
      }

      // Decay active backfire timer and emit staggered overrun pops
      if (this.backfireTimeLeft > 0) {
        this.backfireTimeLeft = Math.max(0, this.backfireTimeLeft - dt);
        this.popCooldown -= dt;
        this.flameAccum += dt * (26 + 22 * this.backfireIntensity);
        if (this.popCooldown <= 0 && this.backfireTimeLeft > 0.03 && this.rand() < 0.45) {
          this.triggerBackfire(tips, this.backfireIntensity * (0.65 + 0.4 * this.rand()), isNitro, scale);
          this.popCooldown = 0.075 + 0.06 * this.rand();
        }
        while (this.flameAccum >= 1.0) {
          this.flameAccum -= 1.0;
          const tip = tips[Math.floor(this.rand() * tips.length)];
          const speed = (1.8 + 1.6 * this.backfireIntensity) * scale;
          const hotBlue = !isNitro && this.rand() < 0.42;
          this.spawn(
            PARTICLE_KIND_FLAME,
            tip.x + tip.dx * tip.r * 0.25 + this.randSigned() * tip.r * 0.2,
            tip.y + tip.dy * tip.r * 0.25 + this.randSigned() * tip.r * 0.2,
            tip.z + tip.dz * tip.r * 0.25 + this.randSigned() * tip.r * 0.2,
            tip.dx * speed + this.randSigned() * 0.14 * scale,
            tip.dy * speed + this.randSigned() * 0.14 * scale,
            tip.dz * speed + this.randSigned() * 0.14 * scale,
            0.07 + 0.09 * this.rand(),
            tip.r * 1.15,
            tip.r * 2.4,
            5.6,
            0.35 * scale,
            0.28 * scale,
            hotBlue ? 0.45 : 1.0,
            hotBlue ? 0.74 : 0.48 + 0.30 * this.rand(),
            hotBlue ? 1.0 : 0.12,
            0.78 * Math.min(1.2, this.backfireIntensity)
          );
        }
      } else {
        this.flameAccum = 0;
        this.backfireIntensity *= 0.85;
      }

      // 2. Continuous exhaust smoke / vapor plume
      const baseRate = isDiesel
        ? 14 + 34 * (0.25 + throttle01 * 0.75) * (0.35 + rpmRatio * 0.65)
        : 7 + 16 * (0.2 + rpmRatio * 0.55 + throttle01 * 0.25);
      this.smokeAccum += dt * baseRate;

      while (this.smokeAccum >= 1.0) {
        this.smokeAccum -= 1.0;
        const tip = tips[Math.floor(this.rand() * tips.length)];
        const jetSpeed = (0.55 + 1.55 * rpmRatio + 0.65 * throttle01) * scale;
        const spread = (0.12 + 0.16 * rpmRatio) * scale;

        let sr: number;
        let sg: number;
        let sb: number;
        let sa: number;
        if (isDiesel) {
          // Dark diesel soot ("rolling coal" under load, lighter grey at idle)
          const soot = Math.min(1, 0.25 + throttle01 * 0.75);
          sr = 0.18 - soot * 0.12;
          sg = 0.19 - soot * 0.13;
          sb = 0.21 - soot * 0.14;
          sa = 0.24 + soot * 0.46;
        } else if (isE85) {
          // Clean cool white ethanol vapor
          sr = 0.74;
          sg = 0.78;
          sb = 0.84;
          sa = 0.16 + 0.14 * (1 - rpmRatio * 0.4);
        } else if (isNitro) {
          // Thick yellow-grey nitromethane exhaust haze
          sr = 0.52;
          sg = 0.48;
          sb = 0.42;
          sa = 0.24 + 0.22 * throttle01;
        } else {
          // Subtle warm-grey petrol exhaust haze (stronger on cold idle / high load)
          sr = 0.46;
          sg = 0.49;
          sb = 0.54;
          sa = 0.13 + 0.14 * throttle01 + 0.08 * rpmRatio;
        }

        this.spawn(
          PARTICLE_KIND_SMOKE,
          tip.x + tip.dx * tip.r * 0.4 + this.randSigned() * tip.r * 0.25,
          tip.y + tip.dy * tip.r * 0.4 + this.randSigned() * tip.r * 0.25,
          tip.z + tip.dz * tip.r * 0.4 + this.randSigned() * tip.r * 0.25,
          tip.dx * jetSpeed + this.randSigned() * spread,
          tip.dy * jetSpeed + (0.10 + this.rand() * 0.14) * scale,
          tip.dz * jetSpeed + this.randSigned() * spread,
          (isDiesel ? 0.85 : 0.65) + 0.55 * this.rand(),
          tip.r * 1.15,
          tip.r * (isDiesel ? 4.8 : 3.8),
          2.1,
          (isDiesel ? 0.36 : 0.48) * scale,
          0.38 * scale,
          sr,
          sg,
          sb,
          sa
        );
      }
    }

    this.prevThrottle = throttle01;
    this.prevRpmRatio = rpmRatio;
    if (typeof input.gear === 'number') this.prevGear = input.gear;
  }

  /** Step physics & emit billowing steam puffs for the Steam Engine viewer */
  public updateSteam(input: SteamSimInput): void {
    const dt = Math.max(0, Math.min(0.05, input.dt));
    if (dt <= 0) return;
    this.simTime += dt;
    this.integrate(dt);

    if (!input.isOn) return;
    const pNorm = Math.max(0.2, Math.min(1.5, input.pressureBar / 35));
    const active = input.rpmRatio > 0.01 || input.throttle01 > 0.01;
    const rate = (active ? 18 : 7) * pNorm * Math.max(0.4, input.condenserScale);
    this.smokeAccum += dt * rate;

    while (this.smokeAccum >= 1.0) {
      this.smokeAccum -= 1.0;
      const [ox, oy, oz] = input.origin;
      const upSpeed = (0.75 + 1.15 * input.rpmRatio + 0.55 * pNorm) * (active ? 1.0 : 0.55);
      this.spawn(
        PARTICLE_KIND_SMOKE,
        ox + this.randSigned() * 0.06,
        oy + 0.04,
        oz + this.randSigned() * 0.06,
        -0.18 + this.randSigned() * 0.14,
        upSpeed,
        this.randSigned() * 0.14,
        1.15 + 0.75 * this.rand(),
        0.13 * input.condenserScale,
        0.48 * input.condenserScale,
        1.25,
        0.42,
        0.34,
        0.88,
        0.91,
        0.96,
        (active ? 0.42 : 0.22) * input.condenserScale
      );
    }
  }

  private integrate(dt: number): void {
    const t = this.simTime;
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp + p.buoyancy * dt;
      p.vz *= damp;

      // Curl-like low-frequency turbulence so plumes billow organically
      if (p.turbulence > 0) {
        const w = t * 2.8 + p.seed;
        p.vx += Math.sin(w + p.y * 3.1) * p.turbulence * dt;
        p.vz += Math.cos(w * 1.13 + p.x * 3.1) * p.turbulence * dt;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
  }

  /** Pack active particles into contiguous Float32Arrays for alpha (smoke) and additive (flame/spark) passes */
  public pack(): PackedParticlePasses {
    let sCount = 0;
    let aCount = 0;
    const sBuf = this.smokeBuf;
    const aBuf = this.additiveBuf;

    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      const u = Math.min(1, p.age / p.maxAge);
      const size = p.sizeStart + (p.sizeEnd - p.sizeStart) * Math.pow(u, 0.78);

      // Smooth fade-in then natural dissipation
      const fadeIn = Math.min(1, u / 0.14);
      const fadeOut = p.kind === PARTICLE_KIND_SMOKE ? (1 - u) * (1 - u * 0.55) : (1 - u) * (1 - u);
      const alpha = p.a * fadeIn * fadeOut;
      if (alpha <= 0.004) continue;

      let r = p.r;
      let g = p.g;
      let b = p.b;
      if (p.kind === PARTICLE_KIND_FLAME) {
        // Cool flame from hot blue-white/yellow core to orange-red tip as it ages
        g = Math.max(0.10, g * (1 - u * 0.65));
        b = Math.max(0.02, b * (1 - u * 0.92));
      }

      if (p.kind === PARTICLE_KIND_SMOKE) {
        const o = sCount * PARTICLE_FLOATS;
        sBuf[o] = p.x;
        sBuf[o + 1] = p.y;
        sBuf[o + 2] = p.z;
        sBuf[o + 3] = size;
        sBuf[o + 4] = r;
        sBuf[o + 5] = g;
        sBuf[o + 6] = b;
        sBuf[o + 7] = alpha;
        sBuf[o + 8] = p.seed + u * 1.4;
        sBuf[o + 9] = p.kind;
        sCount++;
      } else {
        const o = aCount * PARTICLE_FLOATS;
        aBuf[o] = p.x;
        aBuf[o + 1] = p.y;
        aBuf[o + 2] = p.z;
        aBuf[o + 3] = size;
        aBuf[o + 4] = r;
        aBuf[o + 5] = g;
        aBuf[o + 6] = b;
        aBuf[o + 7] = alpha;
        aBuf[o + 8] = p.seed + u * 2.6;
        aBuf[o + 9] = p.kind;
        aCount++;
      }
    }

    return {
      smokeData: sBuf,
      smokeCount: sCount,
      additiveData: aBuf,
      additiveCount: aCount,
    };
  }
}
