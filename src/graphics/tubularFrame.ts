import type { TubularLayout } from '../physics/tubularChassis';

// Tube layout of the two tubular chassis, in frame mm: x from the front axle (+ rearwards),
// y from the crank line (+ up), z from the centre line. Pure geometry, no WebGL.

export type TubePart = 'frame' | 'cage' | 'mount';
export interface FrameTube { a: [number, number, number]; b: [number, number, number]; r: number; part: TubePart }
export interface FrameNode { p: [number, number, number]; r: number; part: TubePart }
export interface TubularFrameInput {
  layout: TubularLayout;
  railHalfMm: number;    // half width of the rails at both axles (the suspension hangs there)
  sillHalfMm: number;    // half width at the cabin
  maxHalfMm: number;     // never wider than this between the axles (tyres)
  roofMm: number;        // roof height over the floor, more if the engine asks for it
  noseMm: number;        // frame mm, negative
  tailMm: number;        // frame mm, >= layout.tailMm
  axleMm: number;        // height of the wheel centres: the halfshafts pass between the rails
  tunnelHalfMm: number;  // half width of the gearbox tunnel at the floor
}

type P = [number, number, number];
type Station = [x: number, lowerZ: number, upperZ: number];

const UP = 400;          // upper longerons
const ROOF_HALF = 400;
const TAIL_HALF = 300;
const SNAP = 60;         // stations closer than this merge; stays under the 70 mm zone margin
const DIFF_REACH = 200;  // crossmembers stay clear of the differentials

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

export function buildTubularFrame(i: TubularFrameInput): { tubes: FrameTube[]; nodes: FrameNode[] } {
  const { layout, railHalfMm: W, sillHalfMm: S, axleMm, noseMm: nose, tailMm: tail } = i;
  const e = layout.engine;
  const front = layout.kind === 'front';
  const turned = layout.turned && !!e;
  const wb = layout.wheelbaseMm;
  const ex = layout.engineXMm;
  const [cab0, cab1] = layout.cabinMm;
  const low = layout.floorMm;
  const noseTop = low + 290;
  const tailTop = low + 380;
  // distance behind the crank of an engine-side point (a turned engine points backwards)
  const along = (d: number) => ex + (turned ? -d : d);

  // stretches of x that need the frame wider than usual
  const zones: { from: number; to: number; half: number }[] = [];
  if (e) {
    const zone = (d0: number, d1: number, half: number) =>
      zones.push({ from: Math.min(along(d0), along(d1)) - 70, to: Math.max(along(d0), along(d1)) + 70, half: half + 55 });
    zone(-e.frontMm, e.backMm, e.halfWidthMm);
    if (e.turbo) zone(e.turbo.x0Mm, e.turbo.x1Mm, e.turbo.halfWidthMm);
  }
  const wide = (x: number, base: number) => {
    let need = 0;
    for (const z of zones) if (x >= z.from - SNAP && x <= z.to + SNAP) need = Math.max(need, z.half);
    return Math.max(base, Math.min(i.maxHalfMm, need));
  };
  const braceY = Math.max(UP + 20, (e?.upMm ?? 0) + 60);
  const roof = Math.max(braceY + 120, low + i.roofMm);

  const tubes: FrameTube[] = [];
  const t = (a: P, b: P, r: number, part: TubePart = 'frame') => tubes.push({ a, b, r, part });
  const both = (a: P, b: P, r: number, part?: TubePart) => {
    for (const s of [-1, 1]) t([a[0], a[1], a[2] * s], [b[0], b[1], b[2] * s], r, part);
  };
  const across = (x: number, y: number, z: number, r: number, part?: TubePart) => t([x, y, -z], [x, y, z], r, part);
  // a long straight tube, with a node at least every 600 mm
  const run = (a: P, b: P, r: number, part?: TubePart) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 600));
    const at = (k: number): P => [lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n), lerp(a[2], b[2], k / n)];
    for (let k = 1; k <= n; k++) both(at(k - 1), at(k), r, part);
  };

  // lower rail stretches, so the mounts can land on them
  const lower: [number, number, number, number][] = [];
  const rail = (x0: number, z0: number, x1: number, z1: number, r: number) => {
    lower.push([x0, z0, x1, z1]);
    both([x0, low, z0], [x1, low, z1], r);
  };
  const railHalfAt = (x: number) => {
    const s = lower.find(([x0, , x1]) => x >= x0 && x <= x1);
    return s ? lerp(s[1], s[3], (x - s[0]) / (s[2] - s[0])) : W;
  };

  // panels between two end stations; the end uprights belong to the caller
  const strip = (a: Station, b: Station, opts: { midHalf?: number; step?: number; floor?: boolean } = {}) => {
    const { midHalf, step = 600, floor = false } = opts;
    const cuts = [a[0]];
    for (const x of zones.flatMap((z) => [z.from, z.to]).sort((p, q) => p - q)) {
      if (x > cuts[cuts.length - 1] + SNAP && x < b[0] - SNAP) cuts.push(x);
    }
    cuts.push(b[0]);
    const st: Station[] = [a];
    for (let c = 1; c < cuts.length; c++) {
      const n = Math.max(1, Math.ceil((cuts[c] - cuts[c - 1]) / step));
      for (let k = 1; k <= n; k++) {
        const x = lerp(cuts[c - 1], cuts[c], k / n);
        const u = (x - a[0]) / (b[0] - a[0]);
        st.push(x === b[0] ? b : [x, wide(x, midHalf ?? lerp(a[1], b[1], u)), wide(x, midHalf ?? lerp(a[2], b[2], u))]);
      }
    }
    for (let k = 1; k < st.length; k++) {
      const [px, pl, pu] = st[k - 1];
      const [x, zl, zu] = st[k];
      rail(px, pl, x, zl, 22);
      both([px, UP, pu], [x, UP, zu], 19);
      if (k < st.length - 1) both([x, low, zl], [x, UP, zu], 17);
      // a panel this short would lead its diagonal across the halfshafts
      if (x - px > 160) {
        if (k % 2) both([px, low, pl], [x, UP, zu], 14);
        else both([px, UP, pu], [x, low, zl], 14);
      }
      if (floor && k < st.length - 1 && x > DIFF_REACH && x < wb - DIFF_REACH) across(x, low, zl, 18);
    }
    return st;
  };
  // the braces lean in, but never over the sides of a tall engine
  const lean = (z: number) => (e ? Math.min(z, Math.max(z * 0.8, e.halfWidthMm + 30)) : z * 0.8);
  const brace = (x: number, z: number) => {
    both([x, UP, z], [x, braceY, lean(z)], 17, 'cage');
    across(x, braceY, lean(z), 17, 'cage');
  };

  // an A-frame over each axle: the halfshaft passes between its legs, the upper wishbone hangs from its bar
  const axleFrame = (x: number, z: number) => {
    const bar = axleMm + 130;
    const u = (UP - bar) / (UP - low);
    const [h0, h1] = [-190, 190].map((s) => {
      const hip: P = [x + s * u, bar, Math.max(z, railHalfAt(x + s * u))];
      both([x, UP, z], hip, 19);
      both(hip, [x + s, low, railHalfAt(x + s)], 19);
      return hip;
    });
    both(h0, h1, 17);
  };

  // nose, with a middle station where a front engine sticks out ahead of the axle
  const nz = front && e ? Math.max(TAIL_HALF, Math.min(W, e.halfWidthMm + 45)) : TAIL_HALF;
  const z0 = wide(0, W);
  const reach = zones.length ? Math.min(...zones.map((z) => z.from)) : 0;
  const xs = reach < -SNAP ? Math.max(nose + 150, reach) : nose / 2;
  const zs = wide(xs, lerp(nz, z0, (xs - nose) / -nose));
  const ys = lerp(noseTop, UP, (xs - nose - 70) / (-nose - 70));
  rail(nose, nz, xs, zs, 21);
  rail(xs, zs, 0, z0, 21);
  both([nose + 70, noseTop, nz], [xs, ys, zs], 19);
  both([xs, ys, zs], [0, UP, z0], 19);
  both([nose, low, nz], [nose + 70, noseTop, nz], 19);
  both([xs, low, zs], [xs, ys, zs], 17);
  both([nose, low, nz], [xs, ys, zs], 15);
  both([xs, ys, zs], [0, low, z0], 14);
  across(nose, low, nz, 21, 'cage');
  across(nose + 70, noseTop, nz, 19, 'cage');
  t([nose, low, -nz], [nose + 70, noseTop, nz], 14);
  brace(0, z0);

  // ahead of the cabin: the engine bay (front) or the footwell panels (mid)
  const s0 = wide(cab0, S);
  const s1 = wide(cab1, S);
  const top0 = front ? s0 : wide(cab0, S * 0.9);
  const top1 = front ? wide(cab1, S * 0.92) : s1;
  if (front) strip([0, z0, z0], [cab0, s0, top0], { midHalf: W, step: 500, floor: true });
  else strip([0, z0, z0], [cab0, s0, top0]);
  axleFrame(0, z0);

  // cabin: firewall / front hoop, sills, door bars
  both([cab0, low, s0], [cab0, UP, top0], 20);
  across(cab0, low, s0, 18);
  across(cab1, low, s1, 18);
  if (cab1 - cab0 > 1500) {
    strip([cab0, s0, top0], [cab1, s1, top1]);
  } else {
    lower.push([cab0, s0, cab1, s1]);
    run([cab0, low, s0], [cab1, low, s1], 22);
    run([cab0, UP, top0], [cab1, UP, top1], 20);
    both([cab0, low, s0], [cab1, UP, top1], 15, 'cage');
    both([cab0, UP, top0], [cab1, low, s1], 15, 'cage');
  }

  // roll cage
  const ax = cab0 + Math.min(520, (cab1 - cab0) * 0.42);
  const hx = cab1 - (front ? 90 : 40);
  both([cab0, UP, top0], [ax, roof, ROOF_HALF], 20, 'cage');
  run([ax, roof, ROOF_HALF], [hx, roof, ROOF_HALF], 20, 'cage');
  both([hx, roof, ROOF_HALF], [cab1, UP, top1], 22, 'cage');
  both([cab1, UP, top1], [cab1, low, s1], 22, 'cage');
  across(ax, roof, ROOF_HALF, 19, 'cage');
  across(hx, roof, ROOF_HALF, 21, 'cage');
  t([ax, roof, -ROOF_HALF], [hx, roof, ROOF_HALF], 14, 'cage');
  t([ax, roof, ROOF_HALF], [hx, roof, -ROOF_HALF], 14, 'cage');
  across(cab1, UP, top1, 19, 'cage');
  t([hx, roof, -ROOF_HALF], [cab1, UP, top1], 14, 'cage');
  if (front) across(cab0, UP, top0, 19, 'cage');

  // behind the cabin, up to the rear axle
  const zw = wide(wb, W);
  if (front) strip([cab1, s1, top1], [wb, zw, zw]);
  else strip([cab1, s1, top1], [wb, zw, zw], { midHalf: W, step: 500, floor: true });
  // buttresses to the rear towers, or to the brace top when the engine stands above them
  if (!front && !turned && e && e.upMm > UP - 10) both([hx, roof, ROOF_HALF], [wb, braceY, lean(zw)], 19, 'cage');
  else both([hx, roof, ROOF_HALF], [wb, UP, zw], 19, 'cage');
  if (front) {
    across(wb, UP, zw, 17, 'cage');
    across(wb, low, zw, 18);
  } else {
    brace(wb, zw);
    both([cab1, UP, s1], [cab1, braceY, s1 * 0.8], 16, 'cage');
    across(cab1, braceY, s1 * 0.8, 17, 'cage');
    t([cab1, braceY, -s1 * 0.8], [wb, braceY, lean(zw)], 14, 'cage');
    t([cab1, braceY, s1 * 0.8], [wb, braceY, -lean(zw)], 14, 'cage');
  }

  // behind the rear axle
  if (turned && e) {
    // a second engine bay, around the engine that hangs behind the axle
    const half = Math.max(TAIL_HALF, e.halfWidthMm + 55);
    const zt = wide(tail, half);
    const st = strip([wb, zw, zw], [tail, zt, zt], { midHalf: half, step: 500 });
    both([tail, low, zt], [tail, UP, zt], 18);
    across(tail, low + 110, zt, 20, 'cage'); // over the exhaust
    across(tail, UP, zt, 18, 'cage');
    const mid = ex + (e.frontMm - e.backMm) / 2;
    const over = st.slice(1, -1).reduce((p, q) => (Math.abs(q[0] - mid) < Math.abs(p[0] - mid) ? q : p));
    brace(over[0], over[2]);
  } else {
    const n = Math.ceil((tail - wb) / 600);
    // stations as fractions of the tail, plus one where a turbo that reaches back ends
    const us = Array.from({ length: n + 1 }, (_, k) => k / n);
    for (const z of zones) {
      const u = (z.to - wb) / (tail - wb);
      if (us.every((v) => Math.abs(u - v) * (tail - wb) > SNAP) && u > 0 && u < 1) us.push(u);
    }
    us.sort((p, q) => p - q);
    const half = (u: number) => (u < 1 ? wide(lerp(wb, tail, u), lerp(zw, TAIL_HALF, u)) : TAIL_HALF);
    const base = (k: number): P => [lerp(wb, tail, us[k]), low, half(us[k])];
    const high = (k: number): P => [lerp(wb, tail - 70, us[k]), lerp(UP, tailTop, us[k]), half(us[k])];
    for (let k = 1; k < us.length; k++) {
      rail(base(k - 1)[0], base(k - 1)[2], base(k)[0], base(k)[2], 21);
      both(high(k - 1), high(k), 19);
      both(base(k), high(k), 18);
      if (k % 2) both(high(k - 1), base(k), 14);
      else both(base(k - 1), high(k), 14);
    }
    across(tail, low, TAIL_HALF, 20, 'cage');
    across(tail - 70, tailTop, TAIL_HALF, 18, 'cage');
  }

  axleFrame(wb, zw);

  if (e) {
    // gearbox tunnel of the front-engine frame
    const th = i.tunnelHalfMm;
    const tz = th * 0.72;
    let tunnel: [number, number] | null = null;
    if (front) {
      // a turbo can reach back past the firewall: the tunnel starts behind it
      const start = e.turbo ? Math.max(cab0, ex + e.turbo.x1Mm + 30) : cab0;
      const end = Math.min(ex + e.tailMm + 60, cab1);
      if (end - start > 100) {
        tunnel = [start, end];
        const m = Math.max(2, Math.round((end - start) / 330));
        for (let k = 0; k <= m; k++) {
          const x = lerp(start, end, k / m);
          both([x, low, th], [x, 190, tz], 12);
          across(x, 190, tz, 12);
          if (k === 0 || k === m) both([x, low, th], [x, low, railHalfAt(x)], 14);
          if (k) {
            const q = lerp(start, end, (k - 1) / m);
            both([q, 190, tz], [x, 190, tz], 12);
            both([q, low, th], [x, low, th], 14);
          }
        }
      }
    }
    // engine mounts from the block, gearbox mounts from the sides of the case
    const xm = along(-e.frontMm * 0.1);
    both([xm, -20, Math.min(200, e.halfWidthMm - 40)], [xm, low, railHalfAt(xm)], 16, 'mount');
    let gx = along(e.tailMm - 120);
    if (Math.abs(gx - wb) < 190) gx = wb + (gx < wb ? -190 : 190); // clear of the differential
    const onTunnel = tunnel && gx >= tunnel[0] && gx <= tunnel[1];
    both([gx, 40, 122], onTunnel ? [gx, 190, tz] : [gx, low, railHalfAt(gx)], 16, 'mount');
  }

  // one weld node per distinct tube end
  const nodes: FrameNode[] = [];
  for (const tube of tubes) {
    for (const p of [tube.a, tube.b]) {
      const r = tube.r * 1.12;
      const node = nodes.find((n) => Math.hypot(n.p[0] - p[0], n.p[1] - p[1], n.p[2] - p[2]) < 1);
      if (!node) nodes.push({ p, r, part: tube.part });
      else if (r > node.r) Object.assign(node, { r, part: tube.part });
    }
  }
  return { tubes, nodes };
}
