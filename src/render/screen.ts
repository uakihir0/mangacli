// Halftone screening via threshold functions (spec 8.13.2).
import { hash2 } from "../core/random.js";
import type { DotShape, ToneGradient, ToneSpec } from "./ir.js";

const T_TABLES = new Map<string, Float64Array>();

function spot(dot: DotShape, x: number, y: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  switch (dot) {
    case "square":
      return Math.max(ax, ay);
    case "line":
      return ay;
    case "cross":
      return Math.min(ax, ay);
    case "ellipse":
      return 0.6 * x * x + 1.4 * y * y;
    case "round":
    default:
      return ax + ay <= 1 ? x * x + y * y : 2 - (1 - ax) * (1 - ax) - (1 - ay) * (1 - ay);
  }
}

/** quantile table: T(d) for d in [0,1] with 1024 steps */
function table(dot: DotShape): Float64Array {
  let t = T_TABLES.get(dot);
  if (t) return t;
  const N = 256;
  const vals = new Float64Array(N * N);
  let k = 0;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) vals[k++] = spot(dot, ((i + 0.5) / N) * 2 - 1, ((j + 0.5) / N) * 2 - 1);
  vals.sort();
  t = new Float64Array(1025);
  for (let q = 0; q <= 1024; q++) {
    const d = q / 1024;
    if (d <= 0) t[q] = -Infinity;
    else if (d >= 1) t[q] = Infinity;
    else t[q] = vals[Math.min(vals.length - 1, Math.floor(d * vals.length))];
  }
  T_TABLES.set(dot, t);
  return t;
}

function ease(e: ToneGradient["easing"], t: number): number {
  if (e === "ease-in") return t * t;
  if (e === "ease-out") return 1 - (1 - t) * (1 - t);
  if (e === "ease-in-out") return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
  return t;
}

export function gradientDensity(g: ToneGradient, x: number, y: number): number {
  let t: number;
  if (g.type === "radial") {
    const c = g.center ?? g.p0;
    t = Math.hypot(x - c.x, y - c.y) / Math.max(1e-6, g.radius ?? 1);
  } else {
    const dx = g.p1.x - g.p0.x;
    const dy = g.p1.y - g.p0.y;
    const l2 = dx * dx + dy * dy || 1;
    t = ((x - g.p0.x) * dx + (y - g.p0.y) * dy) / l2;
  }
  t = Math.min(1, Math.max(0, t));
  const st = g.stops;
  if (t <= st[0][0]) return st[0][1];
  for (let i = 0; i + 1 < st.length; i++) {
    const [a, da] = st[i];
    const [b, db] = st[i + 1];
    if (t >= a && t <= b) {
      const f = b > a ? ease(g.easing, (t - a) / (b - a)) : 0;
      return da + (db - da) * f;
    }
  }
  return st[st.length - 1][1];
}

export interface ScreenTarget {
  /** device pixel -> page mm */
  toMm: (px: number, py: number) => [number, number];
  /** mm per device pixel (approx) */
  mmPerPx: number;
}

function mod(n: number, period: number): number {
  const r = n % period;
  return r < 0 ? (r + period) % period : r;
}

function checkerAt(a: number, b: number, cells: number, fx: number, fy: number) {
  const den = 4 * cells;
  const ox = Math.floor(den * (1 - fx));
  const oy = Math.floor(den * (1 - fy));
  const nearby = [0, -1, 1];
  const vertex = (s: number, t: number): [number, number] => [
    Math.floor(((a - b) * s + (a + b) * t + ox) / den),
    Math.floor(((a + b) * s + (b - a) * t + oy) / den),
  ];
  return (x: number, y: number, u: number, v: number): number => {
    const s = Math.floor(u + v + 0.5);
    const t = Math.floor(u - v + 0.5);
    const contains = (i: number, j: number) => {
      // Snap shared checker corners to pixel vertices so a crossing doesn't
      // land inside a pixel and get assigned to only one color.
      const corners = [
        vertex(2 * i - 1, 2 * j - 1), vertex(2 * i - 1, 2 * j + 1),
        vertex(2 * i + 1, 2 * j + 1), vertex(2 * i + 1, 2 * j - 1),
      ];
      return corners.every(([ax, ay], k) => {
        const [bx, by] = corners[(k + 1) % 4];
        return (bx - ax) * (y + 0.5 - ay) >= (by - ay) * (x + 0.5 - ax);
      });
    };
    for (const di of nearby) {
      for (const dj of nearby) {
        if (contains(s + di, t + dj)) return (s + di + t + dj) & 1;
      }
    }
    return (s + t) & 1;
  };
}

function balanceChecker(
  mask: Uint8Array, width: number, indexAt: (x: number, y: number) => number, candidates: number[],
): boolean {
  const count = mask.reduce((sum, ink) => sum + ink, 0);
  let remaining = Math.round(mask.length / 2) - count;
  if (remaining === 0) return true;
  const from = remaining < 0 ? 1 : 0;
  remaining = Math.abs(remaining);
  const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  for (const i of candidates) {
    if (mask[i] !== from) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    const at = (dx: number, dy: number) => mask[indexAt(x + dx, y + dy)];
    const sides = directions.map(([dx, dy]) => at(dx, dy));
    const other = sides.indexOf(1 - from);
    if (other < 0 || sides.lastIndexOf(1 - from) !== other) continue;
    const [dx, dy] = directions[(other + 2) % 4];
    // Move a pixel along a flat edge without joining or splitting either color.
    if (at(dx + dy, dy + dx) !== from || at(dx - dy, dy - dx) !== from) continue;
    mask[i] = 1 - from;
    if (--remaining === 0) return true;
  }
  return false;
}

/**
 * Calibrate a round screen against the actual printer pixels. A
 * rational supercell repeats on the device grid rather than drifting through
 * pixel phases, and each dot gets its share of the requested ink to one pixel.
 */
export function makeBinaryRoundToneSampler(
  spec: ToneSpec, cellPx: number, originX: number, originY: number, toMm: ScreenTarget["toMm"],
) {
  if (cellPx < 4 || cellPx > 64) return undefined;
  const ux = cellPx * Math.cos(spec.angle);
  const uy = cellPx * Math.sin(spec.angle);
  let a = 0, b = 0, cells = 0, best = Infinity;
  for (let n = 2; n <= 12; n++) {
    const x = Math.round(n * ux);
    const y = Math.round(n * uy);
    const error = Math.hypot(x / n - ux, y / n - uy);
    if (error < best) {
      a = x;
      b = y;
      cells = n;
      best = error;
    }
    if (error <= cellPx * 0.0125) break;
  }

  // Express the lattice generated by (a,b) and (-b,a) as a rectangular
  // lookup with a row shift at each vertical repeat.
  const area = a * a + b * b;
  const minDensity = Math.max(0.0005, Math.PI / (4 * cellPx * cellPx));
  const cutoff = (d: number) => {
    const density = spec.invert ? 1 - d : d;
    if (density < minDensity) return 0;
    if (density >= 0.9995) return area;
    return Math.round(density * area);
  };
  const constantCutoff = cutoff(spec.density);
  const gradient = spec.gradient;
  if (!gradient && (constantCutoff === 0 || constantCutoff === area)) return () => Number(constantCutoff === area);
  let g = Math.abs(a);
  let k = Math.abs(b);
  while (k) [g, k] = [k, g % k];
  const width = area / g;
  let shift = 0;
  while ((a * shift + b * g) % area !== 0 || (-b * shift + a * g) % area !== 0) shift++;

  const ox = Math.floor(originX);
  const oy = Math.floor(originY);
  const fx = originX - ox;
  const fy = originY - oy;
  const indexAt = (x: number, y: number) => mod(y, g) * width + mod(x - Math.floor(y / g) * shift, width);
  const checker = checkerAt(a, b, cells, fx, fy);
  const mask = new Uint8Array(area);
  const dots: { index: number; distance: number; rank: number }[][] = Array.from({ length: cells * cells }, () => []);
  for (let y = 0; y < g; y++) {
    for (let x = 0; x < width; x++) {
      const screenU = ((x + fx) * a + (y + fy) * b) * cells / area;
      const screenV = (-(x + fx) * b + (y + fy) * a) * cells / area;
      const u = mod(screenU, cells);
      const v = mod(screenV, cells);
      const i = Math.floor(u);
      const j = Math.floor(v);
      const index = y * width + x;
      mask[index] = checker(x, y, screenU, screenV);
      dots[j * cells + i].push({ index, distance: spot("round", 2 * (u - i) - 1, 2 * (v - j) - 1), rank: 0 });
    }
  }

  const dotArea = area / dots.length;
  const mid = Math.floor(dotArea / 2);
  for (const pixels of dots) {
    pixels.sort((p, q) => p.distance - q.distance);
    for (let i = 0; i < pixels.length; i++) {
      // Grow all dots one pixel at a time through the midtones, then
      // account for unequal cell populations as the last white gaps close.
      pixels[i].rank = i < mid ? i : mid + (i - mid) * (dotArea - mid) / (pixels.length - mid);
    }
  }
  const ordered = dots.flat().sort((p, q) => p.rank - q.rank || p.distance - q.distance);
  const tile = new Uint32Array(area);
  const center = Math.round(area / 2);
  const edges = [...ordered].sort((p, q) => Math.abs(p.distance - 1) - Math.abs(q.distance - 1)).map(p => p.index);
  if (balanceChecker(mask, width, indexAt, edges)) {
    let ink = 0;
    let paper = center;
    for (const { index } of ordered) tile[index] = mask[index] ? ink++ : paper++;
  } else {
    for (let i = 0; i < ordered.length; i++) tile[ordered[i].index] = i;
  }
  const rankAt = (px: number, py: number) => tile[indexAt(px + ox, py + oy)];
  if (!gradient) return (px: number, py: number) => Number(rankAt(px, py) < constantCutoff);
  return (px: number, py: number) => {
    const x = px + originX;
    const y = py + originY;
    const u = Math.floor((a * x + b * y) * cells / area) + 0.5;
    const v = Math.floor((-b * x + a * y) * cells / area) + 0.5;
    const [mx, my] = toMm((a * u - b * v) / cells - originX, (b * u + a * v) / cells - originY);
    return Number(rankAt(px, py) < cutoff(gradientDensity(gradient, mx, my)));
  };
}

const BAYER4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

/**
 * Compute coverage (0..1) for device pixel (px,py) of a tone.
 * densityAt overrides density (e.g. from an image luminance) — evaluated per cell center when gradient.
 */
export function makeToneSampler(
  spec: ToneSpec,
  target: ScreenTarget,
  densityOverride?: (x: number, y: number) => number,
  ditherCell?: (x: number, y: number) => boolean,
) {
  const tab = table(spec.dot);
  let c = 25.4 / Math.max(1, spec.lpi);
  // snap the cell to the device grid for 0°/90° and 45° screens: a fractional cell beats
  // against the pixel grid and shows as a coarse plaid (like a RIP's rational screening)
  const a = (((spec.angle % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2)) / (Math.PI / 2);
  const cellPx = c / target.mmPerPx;
  if (cellPx > 2) {
    if (Math.min(a, 1 - a) < 0.01) c = Math.max(2, Math.round(cellPx)) * target.mmPerPx;
    else if (Math.abs(a - 0.5) < 0.01) c = Math.max(2, Math.round(cellPx / Math.SQRT2)) * Math.SQRT2 * target.mmPerPx;
  }
  const ca = Math.cos(-spec.angle);
  const sa = Math.sin(-spec.angle);
  const [ox, oy] = spec.offset;
  const grain = Math.max(spec.grain, target.mmPerPx * 1.5);
  const dotMinPx = 2;
  return (px: number, py: number): number => {
    const [x, y] = target.toMm(px, py);
    let d: number;
    const xr = (x - ox) * ca - (y - oy) * sa;
    const yr = (x - ox) * sa + (y - oy) * ca;
    if (spec.dot === "noise") {
      const gx = Math.floor(xr / grain);
      const gy = Math.floor(yr / grain);
      d = densityOverride ? densityOverride(x, y) : spec.gradient ? gradientDensity(spec.gradient, x, y) : spec.density;
      if (spec.invert) d = 1 - d;
      const r = hash2(spec.seed, gx, gy) / 4294967296;
      return r < d ? 1 : 0;
    }
    const cx = Math.floor(xr / c);
    const cy = Math.floor(yr / c);
    const u = ((xr / c - cx) * 2 - 1);
    const v = ((yr / c - cy) * 2 - 1);
    if (densityOverride) d = densityOverride(x, y);
    else if (spec.gradient) {
      // density at cell center (inverse rotate)
      const ccx = (cx + 0.5) * c;
      const ccy = (cy + 0.5) * c;
      const wx = ccx * ca + ccy * sa + ox;
      const wy = -ccx * sa + ccy * ca + oy;
      d = gradientDensity(spec.gradient, wx, wy);
    } else d = spec.density;
    if (spec.invert) d = 1 - d;
    if (d <= 0.0005) return 0;
    if (d >= 0.9995) return 1;
    // skip unprintably small dots
    const cellNow = c / target.mmPerPx;
    if (ditherCell && ditherCell(x, y)) {
      const step = Math.min(0.2, 6 / Math.max(1, cellNow * cellNow));
      const bayer = (BAYER4[((cy & 3) << 2) | (cx & 3)] + 0.5) / 16 - 0.5;
      d = Math.min(0.9994, Math.max(0.0006, d + bayer * step));
    }
    if (spec.dot === "round" && d < 0.5 && 2 * cellNow * Math.sqrt(d / Math.PI) < dotMinPx * 0.5) return 0;
    const T = tab[Math.min(1024, Math.max(0, Math.round(d * 1024)))];
    return spot(spec.dot, u, v) < T ? 1 : 0;
  };
}
