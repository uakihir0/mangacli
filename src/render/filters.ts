// Image filters (spec 5.6), applied to the pixels after resampling to the output resolution.
import sharp from "sharp";
import { parseColor } from "../core/color.js";
import { parseAngle, toMm } from "../core/units.js";
import { hash2, noise2 } from "../core/random.js";
import type { ImageFilter } from "./ir.js";
import { makeToneSampler } from "./screen.js";
import { distanceSquared } from "./edt.js";

type Obj = Record<string, unknown>;

/** "levels(0.05, 0.95)" | "grayscale" | { halftone: { lpi: 60 } } -> ImageFilter */
export function parseFilter(f: unknown): ImageFilter | null {
  if (typeof f === "string") {
    const m = f.trim().match(/^([a-z-]+)(?:\((.*)\))?$/);
    if (!m) return null;
    const args = m[2] ? m[2].split(",").map((a) => a.trim()).filter(Boolean).map((a) => (/^-?[\d.]+$/.test(a) ? Number(a) : a)) : [];
    return { name: m[1], args };
  }
  if (f && typeof f === "object") {
    const [name, v] = Object.entries(f as Obj)[0] ?? [];
    if (!name) return null;
    if (v && typeof v === "object" && !Array.isArray(v)) return { name, args: [], opts: v as Obj };
    return { name, args: Array.isArray(v) ? (v as (number | string)[]) : v === undefined || v === null || v === true ? [] : [v as number | string] };
  }
  return null;
}

export const FILTER_NAMES = new Set(["grayscale", "threshold", "levels", "brightness", "contrast", "saturate", "hue", "tint", "sepia", "invert", "blur", "motion-blur", "sharpen", "posterize", "halftone", "manga", "dither", "white-to-alpha"]);

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

export interface MangaFilterContext {
  /** crop in source-asset pixels corresponding to the buffer passed to the filter */
  sourceRect?: { x: number; y: number; w: number; h: number };
  /** named regions in source-asset pixels */
  regions?: Record<string, [number, number, number, number]>;
}

export interface MangaDensityField {
  width: number;
  height: number;
  /** resolved per-pixel ink density in [0, 1] (0 = white, 1 = solid black, (0, 1) = halftone) */
  density: Float32Array;
  gradientPixels: Uint8Array | null;
  alpha: Uint8Array;
  lpi: number;
  angle: number;
  seed: number;
  grain: number;
}

/** resolution multiplier needed for a clean 60-ish lpi AM screen (six device px per cell) */
export function mangaResolutionBoost(filters: ImageFilter[], mmPerPx: number): number {
  let boost = 1;
  for (const f of filters) {
    if (f.name !== "manga") continue;
    const raw = f.opts?.lpi ?? f.args[0];
    const n = typeof raw === "string" ? parseFloat(raw) : Number(raw);
    const lpi = Number.isFinite(n) && n > 0 ? n : 60;
    const clean = (25.4 / Math.max(1, lpi)) / 6;
    boost = Math.max(boost, mmPerPx / clean);
  }
  return boost;
}

/** scale a manga filter's temporary image within the shared memory budget */
export function mangaTempScale(outW: number, outH: number, boost: number, maxPixels?: number): number {
  const budget = Math.max(1, Math.floor((maxPixels ?? 200_000_000) / 32));
  // Packed mono deliberately leaves maxPixels unbounded; keep an absolute ceiling
  // for temporary RGBA/filter buffers regardless of that output-only exemption.
  const cap = Math.min(16_000_000, budget);
  const wanted = boost * boost * outW * outH;
  return wanted <= cap ? boost : Math.sqrt(cap / Math.max(1e-9, outW * outH));
}

/** lower the effective screen ruling when the final output cannot resolve a 60-ish lpi dot cell */
export function mangaOutputFilters(filters: ImageFilter[], mmPerPx: number): ImageFilter[] {
  let changed = false;
  const out = filters.map((f) => {
    if (f.name !== "manga") return f;
    const raw = f.opts?.lpi ?? f.args[0];
    const n = typeof raw === "string" ? parseFloat(raw) : Number(raw);
    const lpi = Number.isFinite(n) && n > 0 ? n : 60;
    const cellPx = (25.4 / lpi) / mmPerPx;
    if (cellPx >= 3) return f;
    const adjusted = 25.4 / (mmPerPx * 4);
    if (adjusted >= lpi) return f;
    changed = true;
    return { ...f, opts: { ...(f.opts ?? {}), lpi: adjusted } };
  });
  return changed ? out : filters;
}

export async function applyFilters(px: { data: Uint8Array | Uint8ClampedArray; width: number; height: number }, filters: ImageFilter[], mmPerPx: number, image?: MangaFilterContext): Promise<{ data: Uint8Array; width: number; height: number }> {
  let data = new Uint8Array(px.data);
  const { width: w, height: h } = px;
  const len = (v: unknown, fb: number) => (v === undefined ? fb : typeof v === "number" ? v : toMm(String(v), { units: "mm", dpi: 96, k: 1 })) / mmPerPx;
  for (const f of filters) {
    const o = (f.opts ?? {}) as Obj;
    const a = (i: number, key: string, fb: number) => {
      const v = o[key] ?? f.args[i];
      return v === undefined ? fb : Number(v);
    };
    switch (f.name) {
      case "grayscale":
        for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = lum(data[i], data[i + 1], data[i + 2]);
        break;
      case "threshold": {
        const t = a(0, "level", 0.5) * 255;
        for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = lum(data[i], data[i + 1], data[i + 2]) < t ? 0 : 255;
        break;
      }
      case "levels": {
        const b0 = a(0, "black", 0) * 255;
        const w0 = a(1, "white", 1) * 255;
        const gm = a(2, "gamma", 1);
        for (let i = 0; i < data.length; i += 4)
          for (let c = 0; c < 3; c++) data[i + c] = clamp(255 * Math.pow(Math.max(0, Math.min(1, (data[i + c] - b0) / Math.max(1, w0 - b0))), 1 / gm));
        break;
      }
      case "brightness": {
        const k = a(0, "amount", 1);
        for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = clamp(data[i + c] * k);
        break;
      }
      case "contrast": {
        const k = a(0, "amount", 1);
        for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = clamp((data[i + c] - 128) * k + 128);
        break;
      }
      case "saturate": {
        const k = a(0, "amount", 1);
        for (let i = 0; i < data.length; i += 4) {
          const y = lum(data[i], data[i + 1], data[i + 2]);
          for (let c = 0; c < 3; c++) data[i + c] = clamp(y + (data[i + c] - y) * k);
        }
        break;
      }
      case "hue": {
        const ang = parseAngle((o.angle ?? f.args[0] ?? 0) as string);
        const cs = Math.cos(ang);
        const sn = Math.sin(ang);
        // rotation about the grey axis
        const m = [
          0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928,
          0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.14, 0.072 - cs * 0.072 - sn * 0.283,
          0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072,
        ];
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          data[i] = clamp(m[0] * r + m[1] * g + m[2] * b);
          data[i + 1] = clamp(m[3] * r + m[4] * g + m[5] * b);
          data[i + 2] = clamp(m[6] * r + m[7] * g + m[8] * b);
        }
        break;
      }
      case "tint":
      case "sepia": {
        const col = f.name === "sepia" ? { r: 0.44, g: 0.26, b: 0.08 } : (parseColor(String(o.color ?? f.args[0] ?? "#704214")) ?? { r: 0.44, g: 0.26, b: 0.08 });
        const amt = f.name === "sepia" ? a(0, "amount", 1) : a(1, "amount", 1);
        for (let i = 0; i < data.length; i += 4) {
          const y = lum(data[i], data[i + 1], data[i + 2]) / 255;
          // duotone: dark tones take the tint colour, light tones stay paper
          const tr = 255 * cc(col.r, y);
          const tg = 255 * cc(col.g, y);
          const tb = 255 * cc(col.b, y);
          data[i] = clamp(data[i] + (tr - data[i]) * amt);
          data[i + 1] = clamp(data[i + 1] + (tg - data[i + 1]) * amt);
          data[i + 2] = clamp(data[i + 2] + (tb - data[i + 2]) * amt);
        }
        break;
      }
      case "invert":
        for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = 255 - data[i + c];
        break;
      case "blur":
      case "sharpen":
      case "motion-blur": {
        let img = sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width: w, height: h, channels: 4 } });
        if (f.name === "blur") img = img.blur(Math.max(0.3, len(o.radius ?? f.args[0], 1) / 2));
        else if (f.name === "sharpen") img = img.sharpen({ sigma: Math.max(0.5, a(0, "amount", 1)) });
        else {
          const L = Math.max(3, Math.round(len(o.length ?? f.args[1], 3)) | 1);
          const ang = parseAngle((o.angle ?? f.args[0] ?? 0) as string);
          const k = new Array(L * L).fill(0);
          const c = (L - 1) / 2;
          for (let t = -c; t <= c; t++) {
            const x = Math.round(c + Math.cos(ang) * t);
            const y = Math.round(c + Math.sin(ang) * t);
            k[y * L + x] = 1;
          }
          img = img.convolve({ width: L, height: L, kernel: k, scale: k.reduce((p, q) => p + q, 0) });
        }
        const out = await img.raw().toBuffer();
        data = new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
        break;
      }
      case "posterize": {
        const n = Math.max(2, Math.round(a(0, "levels", 4)));
        for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = Math.round(Math.round((data[i + c] / 255) * (n - 1)) * (255 / (n - 1)));
        break;
      }
      case "halftone": {
        const lpi = a(0, "lpi", 60);
        const angle = parseAngle((o.angle ?? f.args[1] ?? "45deg") as string);
        const dens = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) dens[i] = 1 - lum(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) / 255;
        const target = { mmPerPx, toMm: (x: number, y: number): [number, number] => [(x + 0.5) * mmPerPx, (y + 0.5) * mmPerPx] };
        const sampler = makeToneSampler({ density: 0, lpi, angle, dot: ((o.dot as string) ?? "round") as never, grain: 0.08, invert: false, offset: [0, 0], seed: 5 }, target, (x, y) => dens[Math.min(h - 1, Math.floor(y / mmPerPx)) * w + Math.min(w - 1, Math.floor(x / mmPerPx))]);
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            data[i] = data[i + 1] = data[i + 2] = sampler(x, y) > 0.5 ? 0 : 255;
          }
        break;
      }
      case "manga":
        mangaFilter(data, w, h, mmPerPx, f, len, image);
        break;
      case "dither": {
        const method = String(o.method ?? f.args[0] ?? "floyd-steinberg");
        const g = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) g[i] = lum(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
        const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const i = y * w + x;
            let v: number;
            if (method === "ordered") v = g[i] > ((BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16) * 255 ? 255 : 0;
            else {
              v = g[i] < 128 ? 0 : 255;
              const e = g[i] - v;
              if (x + 1 < w) g[i + 1] += (e * 7) / 16;
              if (y + 1 < h) {
                if (x > 0) g[i + w - 1] += (e * 3) / 16;
                g[i + w] += (e * 5) / 16;
                if (x + 1 < w) g[i + w + 1] += e / 16;
              }
            }
            data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
          }
        break;
      }
      case "white-to-alpha": {
        const t = a(0, "threshold", 0.92) * 255;
        for (let i = 0; i < data.length; i += 4) {
          const y = lum(data[i], data[i + 1], data[i + 2]);
          if (y >= t) data[i + 3] = 0;
          else data[i + 3] = Math.min(data[i + 3], clamp(((t - y) / Math.max(1, t)) * 255 * 4));
        }
        break;
      }
    }
  }
  return { data, width: w, height: h };
}

function cc(c: number, y: number): number {
  // black -> tint colour (mid grey) -> paper
  return y < 0.5 ? c * (y / 0.5) : c + (1 - c) * ((y - 0.5) / 0.5);
}

type LenFn = (v: unknown, fallback: number) => number;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function convexHullArea(points: number[], stride: number): number {
  if (points.length < 3) return 1;
  points.sort((a, b) => a - b);
  const px = (p: number) => Math.floor(p / stride);
  const py = (p: number) => p % stride;
  const cross = (o: number, a: number, b: number) => (px(a) - px(o)) * (py(b) - py(o)) - (py(a) - py(o)) * (px(b) - px(o));
  const lower: number[] = [];
  for (const p of points) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: number[] = [];
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  if (hull.length < 3) return 1;
  let twice = 0;
  for (let i = 0; i < hull.length; i++) {
    const j = (i + 1) % hull.length;
    twice += px(hull[i]) * py(hull[j]) - px(hull[j]) * py(hull[i]);
  }
  return Math.max(1, Math.abs(twice) / 2);
}

/** classify connected dark shapes as beta, so each accepted shape is toned as a whole */
function largeBetaMask(core: Uint8Array, lines: Uint8Array, w: number, h: number, size: number, cutRadius: number): { mask: Uint8Array; toneMask: Uint8Array; clearance: Float64Array } {
  const n = w * h;
  const outside = new Uint8Array(n);
  for (let i = 0; i < n; i++) outside[i] = lines[i] ? 0 : 1;
  const clearance = distanceSquared(outside, w, h);
  const radius = size / 2;
  const rr = radius * radius;
  // Seed thick cores by erosion, grow their labels through the candidate mask,
  // and keep only pixels that still meet the local-width threshold.
  const cutSq = cutRadius * cutRadius;
  const owner = new Int32Array(n).fill(-1);
  const queue = new Int32Array(n);
  const areas: number[] = [];
  const solid: number[] = [];
  const ink: number[] = [];
  for (let start = 0; start < n; start++) {
    if (!lines[start] || clearance[start] < cutSq || owner[start] >= 0) continue;
    const label = areas.length;
    areas.push(0);
    solid.push(0);
    ink.push(0);
    let top = 0;
    owner[start] = label;
    queue[top++] = start;
    while (top) {
      const cur = queue[--top];
      const cx = cur % w;
      const cy = Math.floor(cur / w);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const ni = y * w + x;
        if (!lines[ni] || clearance[ni] < cutSq || owner[ni] >= 0) continue;
        owner[ni] = label;
        queue[top++] = ni;
      }
    }
  }
  let tail = 0;
  for (let i = 0; i < n; i++) if (owner[i] >= 0) queue[tail++] = i;
  for (let head = 0; head < tail; head++) {
    const cur = queue[head];
    const label = owner[cur];
    const cx = cur % w;
    const cy = Math.floor(cur / w);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const ni = y * w + x;
      if (!lines[ni] || owner[ni] >= 0) continue;
      owner[ni] = label;
      queue[tail++] = ni;
    }
  }
  const boundary: number[][] = areas.map(() => []);
  const stride = h + 1;
  for (let i = 0; i < n; i++) {
    const label = owner[i];
    if (label < 0) continue;
    areas[label]++;
    if (clearance[i] >= rr) solid[label]++;
    if (core[i]) ink[label]++;
    const x = i % w;
    const y = Math.floor(i / w);
    let edge = x === 0 || y === 0 || x + 1 === w || y + 1 === h;
    if (!edge) {
      if (owner[i - 1] !== label || owner[i + 1] !== label || owner[i - w] !== label || owner[i + w] !== label) edge = true;
    }
    if (edge) boundary[label].push(x * stride + y);
  }
  const minArea = Math.PI * rr * 0.5;
  const convexities = areas.map((area, i) => area / convexHullArea(boundary[i], stride));
  const coreNeed = minArea * 0.5;
  const accepted = areas.map((area, i) => area >= minArea && solid[i] >= coreNeed && ink[i] / area >= 0.05 && convexities[i] >= 0.38);
  const out = new Uint8Array(n);
  const toneMask = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (owner[i] >= 0 && accepted[owner[i]]) {
    out[i] = 1;
    if (clearance[i] >= cutSq) toneMask[i] = 1;
  }

  return { mask: out, toneMask, clearance };
}

/** edge-preserving local mean of midtone density, suppressing raster/texture noise before quantization */
function smoothDensity(lum01: Float32Array, data: Uint8Array, w: number, h: number): Float32Array {
  const n = w * h;
  const out = new Float32Array(n);
  const radius = 2;
  const tolerance = 0.1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!data[i * 4 + 3]) continue;
    const center = lum01[i];
    let sum = 0;
    let count = 0;
    const ya = Math.max(0, y - radius);
    const yb = Math.min(h - 1, y + radius);
    const xa = Math.max(0, x - radius);
    const xb = Math.min(w - 1, x + radius);
    for (let yy = ya; yy <= yb; yy++) for (let xx = xa; xx <= xb; xx++) {
      const j = yy * w + xx;
      if (!data[j * 4 + 3]) continue;
      const ly = lum01[j];
      if (Math.abs(ly - center) > tolerance) continue;
      sum += 1 - ly;
      count++;
    }
    out[i] = count ? sum / count : 1 - center;
  }
  return out;
}

/** separable opaque-pixel mean used to measure broad luminance ramps without texture noise */
function boxMean(src: Float32Array, opaque: Uint8Array, w: number, h: number, radius: number): Float32Array {
  const tmpSum = new Float32Array(w * h);
  const tmpCount = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    let count = 0;
    for (let x = 0; x <= Math.min(w - 1, radius); x++) {
      const i = row + x;
      if (opaque[i]) {
        sum += src[i];
        count++;
      }
    }
    for (let x = 0; x < w; x++) {
      if (x) {
        const add = x + radius;
        const addIndex = row + add;
        if (add < w && opaque[addIndex]) {
          sum += src[addIndex];
          count++;
        }
        const remove = x - radius - 1;
        const removeIndex = row + remove;
        if (remove >= 0 && opaque[removeIndex]) {
          sum -= src[removeIndex];
          count--;
        }
      }
      tmpSum[row + x] = sum;
      tmpCount[row + x] = count;
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    let count = 0;
    for (let y = 0; y <= Math.min(h - 1, radius); y++) {
      const i = y * w + x;
      sum += tmpSum[i];
      count += tmpCount[i];
    }
    for (let y = 0; y < h; y++) {
      if (y) {
        const add = y + radius;
        if (add < h) {
          const i = add * w + x;
          sum += tmpSum[i];
          count += tmpCount[i];
        }
        const remove = y - radius - 1;
        if (remove >= 0) {
          const i = remove * w + x;
          sum -= tmpSum[i];
          count -= tmpCount[i];
        }
      }
      out[y * w + x] = count ? sum / count : 1;
    }
  }
  return out;
}

/** absorb tiny tone islands into their dominant stable neighbour */
function removeToneIslands(density: Float32Array, midtone: Uint8Array, large: Uint8Array, strokes: Uint8Array, brightDetail: Uint8Array, sourceLum: Float32Array, line: number, softInk: Uint8Array, w: number, h: number, mmPerPx: number) {
  const n = w * h;
  const minPixels = Math.max(4, Math.ceil(0.5 / (mmPerPx * mmPerPx)));
  const comp = new Int32Array(n).fill(-1);
  const stack = new Int32Array(n);
  const areas: number[] = [];
  const brightCounts: number[] = [];
  const values: number[] = [];
  const sourceMinima: number[] = [];
  const touchesContour: boolean[] = [];
  const adjacent: Map<number, number>[] = [];
  const external: Map<number, number>[] = [];
  for (let start = 0; start < n; start++) {
    if (!midtone[start] || comp[start] >= 0) continue;
    const label = areas.length;
    const dv = density[start];
    areas.push(0);
    brightCounts.push(0);
    values.push(dv);
    sourceMinima.push(sourceLum[start]);
    touchesContour.push(false);
    adjacent.push(new Map());
    external.push(new Map());
    let top = 0;
    comp[start] = label;
    stack[top++] = start;
    while (top) {
      const cur = stack[--top];
      const cx = cur % w;
      const cy = Math.floor(cur / w);
      areas[label]++;
      brightCounts[label] += brightDetail[cur];
      sourceMinima[label] = Math.min(sourceMinima[label], sourceLum[cur]);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const ni = y * w + x;
        if (midtone[ni] && density[ni] === dv) {
          if (comp[ni] < 0) {
            comp[ni] = label;
            stack[top++] = ni;
          }
        } else if (large[ni] || (strokes[ni] && !softInk[ni])) {
          touchesContour[label] = true;
        }
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const label = comp[i];
    if (label < 0) continue;
    const x = i % w;
    const y = Math.floor(i / w);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const xx = x + dx;
      const yy = y + dy;
      const vote = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : density[yy * w + xx];
      const neighbor = xx < 0 || yy < 0 || xx >= w || yy >= h ? -1 : comp[yy * w + xx];
      if (neighbor >= 0 && neighbor !== label) adjacent[label].set(neighbor, (adjacent[label].get(neighbor) ?? 0) + 1);
      else if (neighbor < 0) external[label].set(vote, (external[label].get(vote) ?? 0) + 1);
    }
  }
  const replace = new Float32Array(areas.length).fill(-1);
  const eligible = areas.map((area, label) => {
    if (!values[label] || area >= minPixels) return false;
    if (brightCounts[label] * 2 >= area) {
      replace[label] = 0;
      return false;
    }
    if (touchesContour[label]) return false;
    if (sourceMinima[label] < line) {
      replace[label] = 1;
      return false;
    }
    return true;
  });
  const visited = new Uint8Array(areas.length);
  for (let start = 0; start < areas.length; start++) {
    if (!eligible[start] || visited[start]) continue;
    const cluster: number[] = [];
    let top = 0;
    visited[start] = 1;
    stack[top++] = start;
    while (top) {
      const label = stack[--top];
      cluster.push(label);
      for (const neighbor of adjacent[label].keys()) if (eligible[neighbor] && !visited[neighbor]) {
        visited[neighbor] = 1;
        stack[top++] = neighbor;
      }
    }
    const members = new Set(cluster);
    const votes = new Map<number, number>();
    const addVote = (value: number, count: number) => votes.set(value, (votes.get(value) ?? 0) + count);
    for (const label of cluster) {
      for (const [neighbor, count] of adjacent[label]) if (!members.has(neighbor)) {
        addVote(replace[neighbor] >= 0 ? replace[neighbor] : values[neighbor], count);
      }
      for (const [value, count] of external[label]) addVote(value, count);
    }
    let best = 0;
    let bestCount = -1;
    for (const [value, count] of votes) if (count > bestCount || (count === bestCount && value < best)) {
      best = value;
      bestCount = count;
    }
    for (const label of cluster) replace[label] = best;
  }
  for (let i = 0; i < n; i++) {
    const label = comp[i];
    if (label >= 0 && replace[label] >= 0) density[i] = replace[label];
  }
}

function paperSmallSoftShadeIslands(density: Float32Array, sourceLum: Float32Array, closing: Float32Array, gradientLocal: Float32Array, large: Uint8Array, strokes: Uint8Array, softInk: Uint8Array, w: number, h: number, mmPerPx: number) {
  const n = w * h;
  const candidates = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const topHat = closing[i] - sourceLum[i];
    if (!large[i] && !softInk[i] && sourceLum[i] >= 0.52 && sourceLum[i] < 0.9 && topHat >= 0.02 && topHat <= 0.4) candidates[i] = 1;
  }
  const maxPixels = 0.5 / (mmPerPx * mmPerPx);
  const comp = new Int32Array(n).fill(-1);
  const stack = new Int32Array(n);
  for (let start = 0; start < n; start++) {
    if (!candidates[start] || comp[start] >= 0) continue;
    let top = 0;
    let area = 0;
    let sumLum = 0;
    let sumX = 0;
    let sumY = 0;
    let sumXX = 0;
    let sumYY = 0;
    let sumXY = 0;
    let sumGradient = 0;
    let minLum = 1;
    let maxLum = 0;
    let touchesInk = false;
    const members: number[] = [];
    const label = start;
    comp[start] = label;
    stack[top++] = start;
    while (top) {
      const cur = stack[--top];
      const x = cur % w;
      const y = Math.floor(cur / w);
      const lum = sourceLum[cur];
      members.push(cur);
      area++;
      sumLum += lum;
      sumX += x;
      sumY += y;
      sumXX += x * x;
      sumYY += y * y;
      sumXY += x * y;
      sumGradient += gradientLocal[cur];
      minLum = Math.min(minLum, lum);
      maxLum = Math.max(maxLum, lum);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const ni = yy * w + xx;
        if (large[ni]) touchesInk = true;
        if (!candidates[ni] || comp[ni] >= 0) continue;
        comp[ni] = label;
        stack[top++] = ni;
      }
    }
    const meanX = sumX / area;
    const meanY = sumY / area;
    const varianceX = sumXX / area - meanX * meanX;
    const varianceY = sumYY / area - meanY * meanY;
    const covariance = sumXY / area - meanX * meanY;
    const trace = varianceX + varianceY;
    const spread = Math.sqrt(Math.max(0, (varianceX - varianceY) ** 2 + 4 * covariance * covariance));
    const major = (trace + spread) / 2;
    const minor = Math.max(0.25, (trace - spread) / 2);
    if (area > maxPixels || touchesInk || sumLum / area < 0.55 || maxLum - minLum > 0.35 || sumGradient / area >= 0.18 || Math.sqrt(major / minor) >= 2.5) continue;
    for (const i of members) {
      density[i] = 0;
      strokes[i] = 0;
    }
  }
}

function softInkIslands(lines: Uint8Array, large: Uint8Array, sourceSoft: Float32Array, sourceLum: Float32Array, line: number, w: number, h: number, mmPerPx: number, isKept: (x: number, y: number) => boolean, out: Uint8Array) {
  const n = w * h;
  out.fill(0);
  const comp = new Int32Array(n).fill(-1);
  const stack = new Int32Array(n);
  const areas: number[] = [];
  const sourceSums: number[] = [];
  const sourceMinima: number[] = [];
  const sumX: number[] = [];
  const sumY: number[] = [];
  const sumXX: number[] = [];
  const sumYY: number[] = [];
  const sumXY: number[] = [];
  const protectedComp: boolean[] = [];
  const candidate: boolean[] = [];
  const centerX: number[] = [];
  const centerY: number[] = [];
  const angles: number[] = [];
  for (let start = 0; start < n; start++) {
    if (!lines[start] || comp[start] >= 0) continue;
    const label = areas.length;
    areas.push(0);
    sourceSums.push(0);
    sourceMinima.push(sourceLum[start]);
    sumX.push(0);
    sumY.push(0);
    sumXX.push(0);
    sumYY.push(0);
    sumXY.push(0);
    protectedComp.push(false);
    candidate.push(false);
    centerX.push(0);
    centerY.push(0);
    angles.push(0);
    let top = 0;
    comp[start] = label;
    stack[top++] = start;
    while (top) {
      const cur = stack[--top];
      const x = cur % w;
      const y = Math.floor(cur / w);
      areas[label]++;
      sourceSums[label] += sourceSoft[cur];
      sourceMinima[label] = Math.min(sourceMinima[label], sourceLum[cur]);
      sumX[label] += x;
      sumY[label] += y;
      sumXX[label] += x * x;
      sumYY[label] += y * y;
      sumXY[label] += x * y;
      if (large[cur] || isKept(x, y)) protectedComp[label] = true;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const ni = yy * w + xx;
        if (!lines[ni] || comp[ni] >= 0) continue;
        comp[ni] = label;
        stack[top++] = ni;
      }
    }
  }
  const remove = new Uint8Array(areas.length);
  const maxArea = 0.5;
  for (let label = 0; label < areas.length; label++) {
    if (protectedComp[label] || areas[label] * mmPerPx * mmPerPx >= maxArea) continue;
    const area = areas[label];
    const meanX = sumX[label] / area;
    const meanY = sumY[label] / area;
    const varianceX = sumXX[label] / area - meanX * meanX;
    const varianceY = sumYY[label] / area - meanY * meanY;
    const covariance = sumXY[label] / area - meanX * meanY;
    const trace = varianceX + varianceY;
    const spread = Math.sqrt(Math.max(0, (varianceX - varianceY) ** 2 + 4 * covariance * covariance));
    const major = (trace + spread) / 2;
    const minor = Math.max(0.25, (trace - spread) / 2);
    if (Math.sqrt(major / minor) < 2.5 || sourceSums[label] / area < 0.68) continue;
    candidate[label] = true;
    centerX[label] = meanX;
    centerY[label] = meanY;
    angles[label] = Math.atan2(2 * covariance, varianceX - varianceY) / 2;
  }
  const parent = new Int32Array(areas.length).fill(-1);
  const cells = new Map<string, number[]>();
  const clusterRadius = Math.max(3, Math.round(0.6 / mmPerPx));
  for (let i = 0; i < candidate.length; i++) if (candidate[i]) {
    parent[i] = i;
    const key = `${Math.floor(centerX[i] / clusterRadius)},${Math.floor(centerY[i] / clusterRadius)}`;
    const cell = cells.get(key) ?? [];
    cell.push(i);
    cells.set(key, cell);
  }
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const radiusSquared = clusterRadius * clusterRadius;
  for (let i = 0; i < candidate.length; i++) if (candidate[i]) {
    const cx = Math.floor(centerX[i] / clusterRadius);
    const cy = Math.floor(centerY[i] / clusterRadius);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const j of cells.get(`${cx + dx},${cy + dy}`) ?? []) {
        if (j <= i) continue;
        const ddx = centerX[i] - centerX[j];
        const ddy = centerY[i] - centerY[j];
        if (ddx * ddx + ddy * ddy > radiusSquared) continue;
        if (sourceMinima[i] < line || sourceMinima[j] < line) {
          let angleDifference = Math.abs(angles[i] - angles[j]) % Math.PI;
          angleDifference = Math.min(angleDifference, Math.PI - angleDifference);
          if (angleDifference > Math.PI / 12) continue;
        }
        const a = find(i);
        const b = find(j);
        if (a !== b) parent[b] = a;
      }
    }
  }
  const sizes = new Int32Array(areas.length);
  for (let i = 0; i < candidate.length; i++) if (candidate[i]) sizes[find(i)]++;
  for (let i = 0; i < candidate.length; i++) if (candidate[i] && sizes[find(i)] >= 2) remove[i] = 1;
  for (let i = 0; i < n; i++) if (comp[i] >= 0 && remove[comp[i]]) out[i] = 1;
}

function promoteThinFeatures(lum: Float32Array, closing: Float32Array, large: Uint8Array, seeds: Uint8Array, brightDetail: Uint8Array, softRamp: Uint8Array, w: number, h: number, mmPerPx: number, line: number, radius: number): Uint8Array {
  const n = w * h;
  const eligible = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (!large[i] && !brightDetail[i] && lum[i] >= line && lum[i] < 0.6) eligible[i] = 1;
  const outside = new Uint8Array(n);
  for (let i = 0; i < n; i++) outside[i] = eligible[i] ? 0 : 1;
  for (let x = 0; x < w; x++) {
    outside[x] = 1;
    outside[(h - 1) * w + x] = 1;
  }
  for (let y = 0; y < h; y++) {
    outside[y * w] = 1;
    outside[y * w + w - 1] = 1;
  }
  const distance = distanceSquared(outside, w, h);
  const maxLineWidth = Math.ceil(0.22 / mmPerPx) + 2;
  const maxRadiusSquared = ((maxLineWidth + 1) / 2) ** 2;
  const minContrast = 0.025;
  const reachesShoulder = (x: number, y: number, dx: number, dy: number, shoulder: number) => {
    for (let step = 1; step <= radius; step++) {
      x += dx;
      y += dy;
      if (x < 0 || x >= w || y < 0 || y >= h) return false;
      if (lum[y * w + x] >= shoulder) return true;
    }
    return false;
  };
  const hasDarkTrough = (i: number, x: number, y: number) => {
    const shoulder = lum[i] + minContrast;
    return (reachesShoulder(x, y, -1, 0, shoulder) && reachesShoulder(x, y, 1, 0, shoulder)) ||
      (reachesShoulder(x, y, 0, -1, shoulder) && reachesShoulder(x, y, 0, 1, shoulder)) ||
      (reachesShoulder(x, y, -1, -1, shoulder) && reachesShoulder(x, y, 1, 1, shoulder)) ||
      (reachesShoulder(x, y, 1, -1, shoulder) && reachesShoulder(x, y, -1, 1, shoulder));
  };
  const visited = new Uint8Array(n);
  const stack = new Int32Array(n);
  const promoted = new Uint8Array(n);
  for (let start = 0; start < n; start++) {
    if (!eligible[start] || !seeds[start] || softRamp[start] || visited[start] || distance[start] > maxRadiusSquared) continue;
    let top = 0;
    visited[start] = 1;
    promoted[start] = 1;
    stack[top++] = start;
    while (top) {
      const cur = stack[--top];
      const x = cur % w;
      const y = Math.floor(cur / w);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const ni = yy * w + xx;
        if (!eligible[ni] || visited[ni] || distance[ni] > maxRadiusSquared) continue;
        if (softRamp[ni] && (closing[ni] - lum[ni] < minContrast || !hasDarkTrough(ni, xx, yy))) continue;
        visited[ni] = 1;
        promoted[ni] = 1;
        stack[top++] = ni;
      }
    }
  }
  return promoted;
}

function toPxCoord(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const s = v.trim();
    const m = /^(-?\d+(?:\.\d+)?)(?:px)?$/i.exec(s);
    if (m) return Number(m[1]);
  }
  return NaN;
}

function regionMask(entries: unknown, image: MangaFilterContext | undefined, w: number, h: number): Uint8Array {
  const mask = new Uint8Array(w * h);
  const list = entries == null ? [] : Array.isArray(entries) ? entries : [entries];
  if (!list.length) return mask;
  const source = image?.sourceRect;
  const sx = source ? w / Math.max(1e-9, source.w) : 1;
  const sy = source ? h / Math.max(1e-9, source.h) : 1;
  const ox = source?.x ?? 0;
  const oy = source?.y ?? 0;
  for (const entry of list) {
    const rect = typeof entry === "string" ? image?.regions?.[entry] : entry;
    if (!Array.isArray(rect)) continue;
    if (rect.length >= 4 && !Array.isArray(rect[0])) {
      const [x, y, width, height] = rect.slice(0, 4).map(toPxCoord);
      if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) continue;
      const x0 = (x - ox) * sx;
      const y0 = (y - oy) * sy;
      const x1 = x0 + width * sx;
      const y1 = y0 + height * sy;
      const xa = Math.max(0, Math.ceil(x0 - 0.5));
      const ya = Math.max(0, Math.ceil(y0 - 0.5));
      const xb = Math.min(w, Math.ceil(x1 - 0.5));
      const yb = Math.min(h, Math.ceil(y1 - 0.5));
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) mask[y * w + x] = 1;
      continue;
    }
    if (rect.length < 3) continue;
    const polygon: [number, number][] = [];
    let valid = true;
    for (const point of rect) {
      if (!Array.isArray(point) || point.length !== 2) {
        valid = false;
        break;
      }
      const [x, y] = point.map(toPxCoord);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        valid = false;
        break;
      }
      polygon.push([(x - ox) * sx, (y - oy) * sy]);
    }
    if (!valid) continue;
    const minX = Math.min(...polygon.map(([x]) => x));
    const maxX = Math.max(...polygon.map(([x]) => x));
    const minY = Math.min(...polygon.map(([, y]) => y));
    const maxY = Math.max(...polygon.map(([, y]) => y));
    const xa = Math.max(0, Math.ceil(minX - 0.5));
    const xb = Math.min(w, Math.floor(maxX - 0.5) + 1);
    const ya = Math.max(0, Math.ceil(minY - 0.5));
    const yb = Math.min(h, Math.floor(maxY - 0.5) + 1);
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      let inside = false;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const [xi, yi] = polygon[i];
        const [xj, yj] = polygon[j];
        if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) mask[y * w + x] = 1;
    }
  }
  return mask;
}

interface RegionToneMap {
  mask: Uint8Array;
  density: Float32Array;
  isGradient: Uint8Array;
  hasGradient: boolean;
}

function regionToneMap(entries: unknown, image: MangaFilterContext | undefined, w: number, h: number): RegionToneMap | null {
  if (!Array.isArray(entries) || !entries.length) return null;
  const n = w * h;
  const mask = new Uint8Array(n);
  const density = new Float32Array(n);
  const isGradient = new Uint8Array(n);
  let hasAny = false;
  let hasGradient = false;
  const source = image?.sourceRect;
  const sx = source ? w / Math.max(1e-9, source.w) : 1;
  const sy = source ? h / Math.max(1e-9, source.h) : 1;
  const ox = source?.x ?? 0;
  const oy = source?.y ?? 0;
  for (const item of entries) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const rawTone = rec.tone;
    let flat = true;
    let from = 0;
    let to = 0;
    let dx = 0;
    let dy = 1;
    if (typeof rawTone === "number") {
      if (!Number.isFinite(rawTone)) continue;
      from = to = clamp01(rawTone);
    } else if (rawTone === "gradient") {
      flat = false;
      from = 0.8;
      to = 0.4;
      dx = 0;
      dy = 1;
    } else if (rawTone && typeof rawTone === "object") {
      const g = rawTone as Record<string, unknown>;
      const f = Number(g.from);
      const t = Number(g.to);
      if (!Number.isFinite(f) || !Number.isFinite(t)) continue;
      from = clamp01(f);
      to = clamp01(t);
      const rad = parseAngle((g.angle ?? "180deg") as string | number);
      if (!Number.isFinite(rad)) continue;
      dx = Math.sin(rad);
      dy = -Math.cos(rad);
      flat = Math.abs(from - to) < 1e-6;
    } else {
      continue;
    }
    const rawRegion = rec.region;
    const geom = typeof rawRegion === "string" ? image?.regions?.[rawRegion] : rawRegion;
    if (!Array.isArray(geom)) continue;
    const assign = (px: number, py: number, minProj: number, spanProj: number) => {
      const i = py * w + px;
      mask[i] = 1;
      hasAny = true;
      if (flat) {
        density[i] = from;
        isGradient[i] = 0;
      } else {
        const srcX = ox + (px + 0.5) / sx;
        const srcY = oy + (py + 0.5) / sy;
        const t = spanProj > 1e-9 ? clamp01((srcX * dx + srcY * dy - minProj) / spanProj) : 0.5;
        density[i] = from + (to - from) * t;
        isGradient[i] = 1;
        hasGradient = true;
      }
    };
    if (geom.length >= 4 && !Array.isArray(geom[0])) {
      const [x, y, width, height] = geom.slice(0, 4).map(toPxCoord);
      if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) continue;
      const corners: [number, number][] = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
      let minProj = Infinity;
      let maxProj = -Infinity;
      for (const [cx, cy] of corners) {
        const p = cx * dx + cy * dy;
        if (p < minProj) minProj = p;
        if (p > maxProj) maxProj = p;
      }
      const spanProj = maxProj - minProj;
      const x0 = (x - ox) * sx;
      const y0 = (y - oy) * sy;
      const x1 = x0 + width * sx;
      const y1 = y0 + height * sy;
      const xa = Math.max(0, Math.ceil(x0 - 0.5));
      const ya = Math.max(0, Math.ceil(y0 - 0.5));
      const xb = Math.min(w, Math.ceil(x1 - 0.5));
      const yb = Math.min(h, Math.ceil(y1 - 0.5));
      for (let py = ya; py < yb; py++) for (let px = xa; px < xb; px++) assign(px, py, minProj, spanProj);
      continue;
    }
    if (geom.length < 3) continue;
    const polygon: [number, number][] = [];
    let minProj = Infinity;
    let maxProj = -Infinity;
    let valid = true;
    for (const point of geom) {
      if (!Array.isArray(point) || point.length !== 2) {
        valid = false;
        break;
      }
      const [x, y] = point.map(toPxCoord);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        valid = false;
        break;
      }
      const p = x * dx + y * dy;
      if (p < minProj) minProj = p;
      if (p > maxProj) maxProj = p;
      polygon.push([(x - ox) * sx, (y - oy) * sy]);
    }
    if (!valid) continue;
    const spanProj = maxProj - minProj;
    const minX = Math.min(...polygon.map(([x]) => x));
    const maxX = Math.max(...polygon.map(([x]) => x));
    const minY = Math.min(...polygon.map(([, y]) => y));
    const maxY = Math.max(...polygon.map(([, y]) => y));
    const xa = Math.max(0, Math.ceil(minX - 0.5));
    const xb = Math.min(w, Math.floor(maxX - 0.5) + 1);
    const ya = Math.max(0, Math.ceil(minY - 0.5));
    const yb = Math.min(h, Math.floor(maxY - 0.5) + 1);
    for (let py = ya; py < yb; py++) for (let px = xa; px < xb; px++) {
      const cx = px + 0.5;
      const cy = py + 0.5;
      let inside = false;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const [xi, yi] = polygon[i];
        const [xj, yj] = polygon[j];
        if ((yi > cy) !== (yj > cy) && cx < ((xj - xi) * (cy - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) assign(px, py, minProj, spanProj);
    }
  }
  return hasAny ? { mask, density, isGradient, hasGradient } : null;
}

function paperPromotionMask(lum: Float32Array, opaque: Uint8Array, brightDetail: Uint8Array, paper: Uint8Array, large: Uint8Array, closing: Float32Array, mmPerPx: number, line: number, w: number, h: number): { promoted: Uint8Array; paperInk: Uint8Array; paperActive: Uint8Array } {
  const n = w * h;
  const stride = w + 1;
  const visiblePrefix = new Uint32Array(stride * h);
  const greyPrefix = new Uint32Array(stride * h);
  const luminancePrefix = new Float64Array(stride * h);
  for (let y = 0; y < h; y++) {
    const row = y * stride;
    let visible = 0;
    let grey = 0;
    let luminance = 0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (opaque[i]) {
        visible++;
        if (lum[i] >= line && lum[i] < 0.85) grey++;
        luminance += lum[i];
      }
      visiblePrefix[row + x + 1] = visible;
      greyPrefix[row + x + 1] = grey;
      luminancePrefix[row + x + 1] = luminance;
    }
  }
  const radius = Math.ceil(0.6 / mmPerPx);
  const offsets: [number, number][] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    const halfWidth = Math.floor(Math.sqrt(radius * radius - dy * dy));
    offsets.push([dy, halfWidth]);
  }
  const coverage = new Float32Array(n);
  const paperActive = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let visible = 0;
    let grey = 0;
    let luminance = 0;
    for (const [dy, halfWidth] of offsets) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      const x0 = Math.max(0, x - halfWidth);
      const x1 = Math.min(w, x + halfWidth + 1);
      const row = yy * stride;
      visible += visiblePrefix[row + x1] - visiblePrefix[row + x0];
      grey += greyPrefix[row + x1] - greyPrefix[row + x0];
      luminance += luminancePrefix[row + x1] - luminancePrefix[row + x0];
    }
    const i = y * w + x;
    coverage[i] = visible ? grey / visible : 0;
    if (paper[i] && visible && luminance / visible >= 0.6) paperActive[i] = 1;
  }
  const eligible = new Uint8Array(n);
  const seeds = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!opaque[i] || large[i] || brightDetail[i]) continue;
    if (lum[i] < line) {
      seeds[i] = 1;
      eligible[i] = 1;
    } else if (paper[i] && lum[i] < 0.8 && closing[i] - lum[i] >= 0.2) {
      eligible[i] = 1;
    }
  }
  const outside = new Uint8Array(n);
  for (let i = 0; i < n; i++) outside[i] = eligible[i] && paperActive[i] ? 0 : 1;
  for (let x = 0; x < w; x++) {
    outside[x] = 1;
    outside[(h - 1) * w + x] = 1;
  }
  for (let y = 0; y < h; y++) {
    outside[y * w] = 1;
    outside[y * w + w - 1] = 1;
  }
  const widthDistance = distanceSquared(outside, w, h);
  const maxLineWidth = Math.ceil(0.22 / mmPerPx) + 2;
  const maxRadiusSquared = ((maxLineWidth + 1) / 2) ** 2;
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  const promoted = new Uint8Array(n);
  for (let start = 0; start < n; start++) {
    if (!seeds[start] || visited[start] || widthDistance[start] > maxRadiusSquared) continue;
    let head = 0;
    let tail = 0;
    visited[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const i = queue[head++];
      if (paperActive[i]) promoted[i] = 1;
      const x = i % w;
      const y = Math.floor(i / w);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (!eligible[j] || visited[j] || widthDistance[j] > maxRadiusSquared) continue;
        visited[j] = 1;
        queue[tail++] = j;
      }
    }
  }
  const allowed = new Uint8Array(n);
  visited.fill(0);
  for (let start = 0; start < n; start++) {
    if (!promoted[start] || visited[start]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;
    const component: number[] = [];
    while (head < tail) {
      const i = queue[head++];
      component.push(i);
      const x = i % w;
      const y = Math.floor(i / w);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (!promoted[j] || visited[j]) continue;
        visited[j] = 1;
        queue[tail++] = j;
      }
    }
    const values = component.map((i) => coverage[i]).sort((a, b) => a - b);
    const median = values[Math.floor((values.length - 1) / 2)];
    if (median < 0.25) for (const i of component) allowed[i] = 1;
  }
  const trueInk = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (opaque[i] && lum[i] < line) trueInk[i] = 1;
  const paperInk = new Uint8Array(n);
  visited.fill(0);
  for (let start = 0; start < n; start++) {
    if (!trueInk[start] || visited[start]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;
    const component: number[] = [];
    let minX = w;
    let maxX = -1;
    let minY = h;
    let maxY = -1;
    while (head < tail) {
      const i = queue[head++];
      component.push(i);
      const x = i % w;
      const y = Math.floor(i / w);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (!trueInk[j] || visited[j]) continue;
        visited[j] = 1;
        queue[tail++] = j;
      }
    }
    if (Math.hypot(maxX - minX + 1, maxY - minY + 1) * mmPerPx > 1.5) continue;
    const values = component.map((i) => coverage[i]).sort((a, b) => a - b);
    if (values[Math.floor((values.length - 1) / 2)] < 0.25) continue;
    for (const i of component) if (paperActive[i]) paperInk[i] = 1;
  }
  return { promoted: allowed, paperInk, paperActive };
}

function parallelSoftHatches(candidates: Uint8Array, large: Uint8Array, lum: Float32Array, w: number, h: number, mmPerPx: number, maxPatchAreaMm2 = 16, maxAngleDifference = Math.PI / 12): Uint8Array {
  const n = w * h;
  const comp = new Int32Array(n).fill(-1);
  const stack = new Int32Array(n);
  const areas: number[] = [];
  const centersX: number[] = [];
  const centersY: number[] = [];
  const angles: number[] = [];
  const minXs: number[] = [];
  const maxXs: number[] = [];
  const minYs: number[] = [];
  const maxYs: number[] = [];
  const eligible: boolean[] = [];
  for (let start = 0; start < n; start++) {
    if (!candidates[start] || large[start] || comp[start] >= 0) continue;
    const label = areas.length;
    let top = 0;
    let area = 0;
    let sumX = 0;
    let sumY = 0;
    let sumXX = 0;
    let sumYY = 0;
    let sumXY = 0;
    let minX = w;
    let maxX = -1;
    let minY = h;
    let maxY = -1;
    comp[start] = label;
    stack[top++] = start;
    while (top) {
      const cur = stack[--top];
      const x = cur % w;
      const y = Math.floor(cur / w);
      area++;
      sumX += x;
      sumY += y;
      sumXX += x * x;
      sumYY += y * y;
      sumXY += x * y;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const ni = yy * w + xx;
        if (!candidates[ni] || large[ni] || comp[ni] >= 0) continue;
        comp[ni] = label;
        stack[top++] = ni;
      }
    }
    const meanX = sumX / area;
    const meanY = sumY / area;
    const varianceX = sumXX / area - meanX * meanX;
    const varianceY = sumYY / area - meanY * meanY;
    const covariance = sumXY / area - meanX * meanY;
    const trace = varianceX + varianceY;
    const spread = Math.sqrt(Math.max(0, (varianceX - varianceY) ** 2 + 4 * covariance * covariance));
    const major = (trace + spread) / 2;
    const minor = Math.max(0.25, (trace - spread) / 2);
    areas.push(area);
    centersX.push(meanX);
    centersY.push(meanY);
    angles.push(Math.atan2(2 * covariance, varianceX - varianceY) / 2);
    minXs.push(minX);
    maxXs.push(maxX);
    minYs.push(minY);
    maxYs.push(maxY);
    const length = Math.sqrt(12 * major + 1);
    const thickness = Math.sqrt(12 * minor + 1);
    eligible.push(area * mmPerPx * mmPerPx <= 2 && length >= 6 && thickness <= 3.5 && length / thickness >= 2.5);
  }
  const parent = new Int32Array(areas.length);
  for (let i = 0; i < areas.length; i++) parent[i] = i;
  const cells = new Map<string, number[]>();
  const clusterRadius = Math.max(3, Math.round(0.6 / mmPerPx));
  for (let i = 0; i < eligible.length; i++) if (eligible[i]) {
    const key = `${Math.floor(centersX[i] / clusterRadius)},${Math.floor(centersY[i] / clusterRadius)}`;
    const cell = cells.get(key) ?? [];
    cell.push(i);
    cells.set(key, cell);
  }
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const sizes = new Int32Array(areas.length);
  for (let i = 0; i < eligible.length; i++) if (eligible[i]) {
    const cx = Math.floor(centersX[i] / clusterRadius);
    const cy = Math.floor(centersY[i] / clusterRadius);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const j of cells.get(`${cx + dx},${cy + dy}`) ?? []) {
        if (j <= i) continue;
        const ddx = centersX[i] - centersX[j];
        const ddy = centersY[i] - centersY[j];
        if (ddx * ddx + ddy * ddy > clusterRadius * clusterRadius) continue;
        let da = Math.abs(angles[i] - angles[j]) % Math.PI;
        if (da > Math.PI / 2) da = Math.PI - da;
        if (da <= maxAngleDifference) {
          let a = find(i);
          let b = find(j);
          if (a !== b) parent[b] = a;
        }
      }
    }
  }
  for (let i = 0; i < eligible.length; i++) if (eligible[i]) sizes[find(i)]++;
  const componentCluster = new Int32Array(areas.length).fill(-1);
  for (let i = 0; i < eligible.length; i++) if (eligible[i] && sizes[find(i)] >= 3) {
    componentCluster[i] = find(i);
  }
  const union = (a: number, b: number) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[rootB] = rootA;
  };
  const radiusSquared = clusterRadius * clusterRadius;
  for (let i = 0; i < eligible.length; i++) if (!eligible[i] && areas[i] * mmPerPx * mmPerPx <= 2) {
    const cx = Math.floor(centersX[i] / clusterRadius);
    const cy = Math.floor(centersY[i] / clusterRadius);
    const linkedRoots = new Set<number>();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const j of cells.get(`${cx + dx},${cy + dy}`) ?? []) {
        const cluster = componentCluster[j];
        if (cluster < 0) continue;
        const ddx = centersX[i] - centersX[j];
        const ddy = centersY[i] - centersY[j];
        if (ddx * ddx + ddy * ddy > radiusSquared) continue;
        linkedRoots.add(find(cluster));
      }
    }
    if (!linkedRoots.size) continue;
    componentCluster[i] = i;
    for (const root of linkedRoots) union(i, root);
  }
  const clusters = new Map<number, { minX: number; maxX: number; minY: number; maxY: number }>();
  for (let i = 0; i < componentCluster.length; i++) if (componentCluster[i] >= 0) {
    const root = find(componentCluster[i]);
    const bounds = clusters.get(root) ?? { minX: w, maxX: -1, minY: h, maxY: -1 };
    bounds.minX = Math.min(bounds.minX, minXs[i]);
    bounds.maxX = Math.max(bounds.maxX, maxXs[i]);
    bounds.minY = Math.min(bounds.minY, minYs[i]);
    bounds.maxY = Math.max(bounds.maxY, maxYs[i]);
    clusters.set(root, bounds);
  }
  const out = new Uint8Array(n);
  const maxPatchArea = maxPatchAreaMm2 / (mmPerPx * mmPerPx);
  const accepted = new Set<number>();
  for (const [root, bounds] of clusters) {
    const patchArea = (bounds.maxX - bounds.minX + 1) * (bounds.maxY - bounds.minY + 1);
    if (patchArea > maxPatchArea) continue;
    let sumLum = 0;
    for (let y = bounds.minY; y <= bounds.maxY; y++) for (let x = bounds.minX; x <= bounds.maxX; x++) sumLum += lum[y * w + x];
    if (sumLum / patchArea < 0.68) continue;
    accepted.add(root);
  }
  for (let i = 0; i < n; i++) {
    const label = comp[i];
    if (label >= 0 && componentCluster[label] >= 0 && accepted.has(find(componentCluster[label]))) out[i] = 1;
  }
  return out;
}

/** per-component vertical gradient density (0.8 at the top to 0.4 at the bottom) */
export function betaGradient(mask: Uint8Array, interior: Uint8Array, region: Uint8Array, w: number, h: number): Float32Array {
  const n = w * h;
  const comp = new Int32Array(n).fill(-1);
  const out = new Float32Array(n);
  const stack = new Int32Array(n);
  const boxes: { minY: number; maxY: number }[] = [];
  for (let start = 0; start < n; start++) {
    if (!mask[start] || comp[start] >= 0) continue;
    const label = boxes.length;
    let top = 0;
    let minY = Infinity;
    let maxY = -Infinity;
    comp[start] = label;
    stack[top++] = start;
    while (top) {
      const cur = stack[--top];
      const cx = cur % w;
      const cy = Math.floor(cur / w);
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const ni = y * w + x;
        if (!mask[ni] || comp[ni] >= 0) continue;
        comp[ni] = label;
        stack[top++] = ni;
      }
    }
    boxes.push({ minY, maxY });
  }
  const nearest = new Int32Array(n).fill(-1);
  const queue = new Int32Array(n);
  let tail = 0;
  for (let i = 0; i < n; i++) if (mask[i] && region[i]) {
    nearest[i] = comp[i];
    queue[tail++] = i;
  }
  for (let head = 0; head < tail; head++) {
    const cur = queue[head];
    const cx = cur % w;
    const cy = Math.floor(cur / w);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const ni = y * w + x;
      if (!region[ni] || nearest[ni] >= 0) continue;
      nearest[ni] = nearest[cur];
      queue[tail++] = ni;
    }
  }
  for (let i = 0; i < n; i++) {
    if (!interior[i]) continue;
    const label = comp[i] >= 0 ? comp[i] : nearest[i];
    if (label < 0) continue;
    const b = boxes[label];
    const y = Math.floor(i / w);
    const t = b.maxY <= b.minY ? 0.5 : (y - b.minY) / (b.maxY - b.minY);
    out[i] = 0.8 + (0.4 - 0.8) * t;
  }
  return out;
}

function betaGradientMask(large: Uint8Array, sharpInk: Uint8Array, w: number, h: number): Uint8Array {
  const n = w * h;
  const regions = new Int32Array(n).fill(-1);
  const stack = new Int32Array(n);
  const bounds: { minX: number; maxX: number; minY: number; maxY: number }[] = [];
  for (let start = 0; start < n; start++) {
    if (!large[start] || regions[start] >= 0) continue;
    const label = bounds.length;
    let top = 0;
    let minX = w;
    let maxX = -1;
    let minY = h;
    let maxY = -1;
    regions[start] = label;
    stack[top++] = start;
    while (top) {
      const cur = stack[--top];
      const x = cur % w;
      const y = Math.floor(cur / w);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const ni = yy * w + xx;
        if (!large[ni] || regions[ni] >= 0) continue;
        regions[ni] = label;
        stack[top++] = ni;
      }
    }
    bounds.push({ minX, maxX, minY, maxY });
  }
  const mask = Uint8Array.from(large);
  const visited = new Uint8Array(n);
  for (let start = 0; start < n; start++) {
    if (!sharpInk[start] || !large[start] || visited[start]) continue;
    const region = regions[start];
    let top = 0;
    let minX = w;
    let maxX = -1;
    let minY = h;
    let maxY = -1;
    stack[top++] = start;
    visited[start] = 1;
    const component: number[] = [];
    while (top) {
      const cur = stack[--top];
      const x = cur % w;
      const y = Math.floor(cur / w);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      component.push(cur);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const ni = yy * w + xx;
        if (!sharpInk[ni] || !large[ni] || regions[ni] !== region || visited[ni]) continue;
        visited[ni] = 1;
        stack[top++] = ni;
      }
    }
    const boundsForRegion = bounds[region];
    const regionWidth = boundsForRegion.maxX - boundsForRegion.minX + 1;
    const regionHeight = boundsForRegion.maxY - boundsForRegion.minY + 1;
    const componentWidth = maxX - minX + 1;
    const componentHeight = maxY - minY + 1;
    if (component.length > 1 && componentWidth < regionWidth * 0.7 && componentHeight < regionHeight * 0.7) {
      for (const i of component) mask[i] = 0;
    }
  }
  return mask;
}

function slidingExtrema(src: Float32Array, w: number, h: number, radius: number, horizontal: boolean, maximum: boolean, out: Float32Array) {
  const lineLen = horizontal ? w : h;
  const paddedLen = lineLen + radius * 2;
  const queue = new Int32Array(paddedLen);
  const values = new Float32Array(paddedLen);
  const span = radius * 2;
  for (let line = 0; line < (horizontal ? h : w); line++) {
    let head = 0;
    let tail = -1;
    for (let pos = 0; pos < paddedLen; pos++) {
      const coord = Math.max(0, Math.min(lineLen - 1, pos - radius));
      const index = horizontal ? line * w + coord : coord * w + line;
      const value = src[index];
      while (tail >= head && (maximum ? values[tail] <= value : values[tail] >= value)) tail--;
      tail++;
      queue[tail] = pos;
      values[tail] = value;
      while (head <= tail && queue[head] < pos - span) head++;
      if (pos >= span) {
        const center = pos - span;
        out[horizontal ? line * w + center : center * w + line] = values[head];
      }
    }
  }
}

function grayClosing(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const n = w * h;
  const a = new Float32Array(n);
  const b = new Float32Array(n);
  slidingExtrema(src, w, h, radius, true, true, a);
  slidingExtrema(a, w, h, radius, false, true, b);
  slidingExtrema(b, w, h, radius, true, false, a);
  slidingExtrema(a, w, h, radius, false, false, b);
  return b;
}

function mangaPaperCutoff(histogram: Uint32Array, visible: number): number {
  const baseline = 0.15;
  if (!visible) return baseline;
  let highlights = 0;
  let white = 0;
  let whitePoint = 255;
  for (let i = 255; i >= 192; i--) {
    if (highlights < visible * 0.1) whitePoint = i;
    highlights += histogram[i];
    if (i >= 243) white += histogram[i];
  }
  if (highlights < visible * 0.45) return baseline;
  const highKey = clamp01((white / visible - 0.4) / 0.08);
  const cast = clamp01((250 - whitePoint) / 30);
  return Math.min(0.25, baseline + 0.2 * Math.max(highKey, cast));
}

function computeMangaState(data: Uint8Array, w: number, h: number, mmPerPx: number, f: ImageFilter, len: LenFn, image?: MangaFilterContext) {
  const o = (f.opts ?? {}) as Obj;
  const numberOpt = (key: string, index: number, fallback: number) => {
    const v = o[key] ?? f.args[index];
    if (v === undefined) return fallback;
    const n = typeof v === "string" ? parseFloat(v) : Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const defaults = [0.2, 0.3, 0.5, 0.7];
  const rawTones = Array.isArray(o.tones) ? o.tones : defaults;
  const tones = [...new Set(rawTones.map((v) => clamp01(Number(v))).filter((v) => Number.isFinite(v)).sort((a, b) => a - b))];
  if (!tones.length) tones.push(...defaults);
  const lpi = Math.max(0.1, numberOpt("lpi", 0, 60));
  const angle = parseAngle((o.angle ?? f.args[1] ?? "45deg") as string | number);
  const line = clamp01(numberOpt("line", 2, 0.3));
  const beta = clamp01(numberOpt("beta", 3, 0.15));
  const betaSize = Math.max(1, Math.round(len(o.betaMinSize ?? f.args[4], 6)));
  const rawBetaTone = o.betaTone ?? f.args[5] ?? 0.7;
  const betaTone = rawBetaTone === "gradient" ? "gradient" : Math.max(0.6, Math.min(0.8, numberOpt("betaTone", 5, 0.7)));
  const autoPaper = o.paperCutoff == null && f.args[9] == null;
  const cut = clamp01(numberOpt("cut", 6, 0));
  const grain = clamp01(numberOpt("grain", 7, 0));
  const seed = Math.floor(numberOpt("seed", 8, 1)) >>> 0;

  const n = w * h;
  const lum01 = new Float32Array(n);
  const opaque = new Uint8Array(n);
  const dark = new Uint8Array(n);
  const histogram = autoPaper ? new Uint32Array(256) : undefined;
  let visible = 0;
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    const brightness = lum(data[j], data[j + 1], data[j + 2]);
    const y = brightness / 255;
    lum01[i] = y;
    opaque[i] = data[j + 3] ? 1 : 0;
    dark[i] = data[j + 3] && y < beta ? 1 : 0;
    if (histogram && data[j + 3]) {
      histogram[Math.round(brightness)]++;
      visible++;
    }
  }
  const paperCutoff = histogram ? mangaPaperCutoff(histogram, visible) : clamp01(numberOpt("paperCutoff", 9, 0.15));
  const keepMask = regionMask(o.keepBeta, image, w, h);
  const paperMask = regionMask(o.paper, image, w, h);
  const regionTone = regionToneMap(o.regionTones, image, w, h);
  const lines = new Uint8Array(n);
  for (let i = 0; i < n; i++) lines[i] = data[i * 4 + 3] && lum01[i] < line ? 1 : 0;
  const tophatDiameter = Math.ceil(0.22 / mmPerPx) + 2;
  const tophatRadius = Math.min(12, Math.max(1, Math.ceil((tophatDiameter - 1) / 2)));
  // Fine bright ridges such as overhead wires punch holes through a dark
  // background. Close only those narrow gaps before measuring solidity, then
  // intersect the accepted shape with the original mask so the ridges
  // themselves are not swallowed by the beta shape. Hair gaps are wider than
  // this radius and remain open, so spiky hair is still rejected as a mass.
  const closeRadius = Math.max(1, tophatRadius - 1);
  const closeInput = new Float32Array(n);
  for (let i = 0; i < n; i++) closeInput[i] = lines[i];
  const closedGray = grayClosing(closeInput, w, h, closeRadius);
  const closedLines = new Uint8Array(n);
  for (let i = 0; i < n; i++) closedLines[i] = closedGray[i] >= 0.5 ? 1 : 0;
  const betaMask = largeBetaMask(dark, closedLines, w, h, betaSize, Math.max(2.1, 0.25 / mmPerPx));
  const large = betaMask.mask;
  const largeTone = betaMask.toneMask;
  for (let i = 0; i < n; i++) if (!lines[i]) {
    large[i] = 0;
    largeTone[i] = 0;
  }
  const paperCandidates = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (paperMask[i] && !keepMask[i] && !large[i]) paperCandidates[i] = 1;
  // Thin strokes inside a dark mass are detail, not the silhouette of a broad
  // non-dark region. Only broad regions with a sharp boundary seed the rim.
  const broad = new Uint8Array(n);
  const notBroad = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    broad[i] = data[i * 4 + 3] && lum01[i] >= beta ? 1 : 0;
    notBroad[i] = broad[i] ? 0 : 1;
  }
  const broadClearance = distanceSquared(notBroad, w, h);
  const rimFeatureSq = tophatRadius * tophatRadius;
  const broadCore = new Uint8Array(n);
  for (let i = 0; i < n; i++) broadCore[i] = broad[i] && broadClearance[i] >= rimFeatureSq ? 1 : 0;
  const broadOpenDistance = distanceSquared(broadCore, w, h);
  const rimOutside = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!large[i]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || xx >= w || yy < 0 || yy >= h) continue;
      const j = yy * w + xx;
      if (!large[j] && (!data[j * 4 + 3] || (broad[j] && broadOpenDistance[j] <= rimFeatureSq && lum01[j] - lum01[i] > 0.12))) rimOutside[j] = 1;
    }
  }
  const rimDistance = distanceSquared(rimOutside, w, h);
  const rimPx = Math.max(1, Math.round(0.25 / mmPerPx));
  const rimSq = rimPx * rimPx;
  // Black top-hat closing isolates narrow dark strokes from the surrounding
  // fill. No dilation is applied: dense hatching keeps the gaps drawn by the
  // source art, while broad smooth gradients have too little local contrast
  // to become ink.
  const closingInput = new Float32Array(n);
  for (let i = 0; i < n; i++) closingInput[i] = data[i * 4 + 3] ? lum01[i] : 1;
  const closing = grayClosing(closingInput, w, h, tophatRadius);
  const invertedClosingInput = new Float32Array(n);
  for (let i = 0; i < n; i++) invertedClosingInput[i] = 1 - closingInput[i];
  const invertedOpening = grayClosing(invertedClosingInput, w, h, tophatRadius);
  const brightDetail = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (opaque[i] && lum01[i] >= line && lum01[i] - (1 - invertedOpening[i]) >= 0.2) brightDetail[i] = 1;
  const gradient = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const gx = Math.abs(closingInput[y * w + Math.min(w - 1, x + 1)] - closingInput[i]);
    const gy = Math.abs(closingInput[Math.min(h - 1, y + 1) * w + x] - closingInput[i]);
    gradient[i] = Math.max(gx, gy);
  }
  const gradientWide = new Float32Array(n);
  const gradientLocal = new Float32Array(n);
  slidingExtrema(gradient, w, h, tophatRadius, true, true, gradientWide);
  slidingExtrema(gradientWide, w, h, tophatRadius, false, true, gradientLocal);
  const softLum = boxMean(lum01, opaque, w, h, tophatRadius);
  const softRamp = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const xa = Math.max(0, x - tophatRadius);
    const xb = Math.min(w - 1, x + tophatRadius);
    const ya = Math.max(0, y - tophatRadius);
    const yb = Math.min(h - 1, y + tophatRadius);
    const gx = xb > xa ? Math.abs(softLum[y * w + xb] - softLum[y * w + xa]) / ((xb - xa) * mmPerPx) : 0;
    const gy = yb > ya ? Math.abs(softLum[yb * w + x] - softLum[ya * w + x]) / ((yb - ya) * mmPerPx) : 0;
    if (softLum[i] >= 0.1 && Math.max(gx, gy) >= 0.015 && gradientLocal[i] < 0.08) softRamp[i] = 1;
  }
  const strokes = new Uint8Array(n);
  const sharpInk = new Uint8Array(n);
  const promotedInk = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const local = closing[i];
    const topHat = local - lum01[i];
    const sharp = gradientLocal[i] >= 0.08;
    if (opaque[i] && !brightDetail[i] && lum01[i] >= line && lum01[i] < 0.6 && topHat >= 0.2 && sharp) {
      promotedInk[i] = 1;
      sharpInk[i] = 1;
      strokes[i] = 1;
    }
    if (opaque[i] && dark[i] && lines[i] && topHat >= 0.045 && lum01[i] <= local * 0.55 && sharp) {
      sharpInk[i] = 1;
      if (local <= line + 0.15) strokes[i] = 1;
    }
  }
  const sharpSeeds = Uint8Array.from(promotedInk);
  const thinPromotion = promoteThinFeatures(lum01, closing, large, sharpSeeds, brightDetail, softRamp, w, h, mmPerPx, line, tophatRadius);
  for (let i = 0; i < n; i++) if (thinPromotion[i]) {
    promotedInk[i] = 1;
    if (!softRamp[i]) sharpSeeds[i] = 1;
    sharpInk[i] = 1;
    strokes[i] = 1;
  }
  const hatchInk = parallelSoftHatches(promotedInk, large, lum01, w, h, mmPerPx);
  const softHatchCandidates = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const topHat = closing[i] - lum01[i];
    if (opaque[i] && !large[i] && lum01[i] >= 0.6 && lum01[i] < 0.98 && topHat >= 0.02 && topHat <= 0.45 && gradientLocal[i] >= 0.02) softHatchCandidates[i] = 1;
  }
  const softHatchInk = parallelSoftHatches(softHatchCandidates, large, lum01, w, h, mmPerPx, 256, Math.PI / 2);
  for (let i = 0; i < n; i++) if (softHatchInk[i]) hatchInk[i] = 1;
  const sharpDistance = distanceSquared(sharpSeeds, w, h);
  for (let i = 0; i < n; i++) {
    if (!sharpSeeds[i] || hatchInk[i] || sharpDistance[i] > 4) continue;
    const x = i % w;
    const y = Math.floor(i / w);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = yy * w + xx;
      if (hatchInk[j] || large[j] || brightDetail[j] || lum01[j] >= 0.9 || gradientLocal[j] < 0.04) continue;
      promotedInk[j] = 1;
      sharpInk[j] = 1;
      strokes[j] = 1;
    }
  }
  const gradientMask = betaGradientMask(large, sharpInk, w, h);
  const grad = betaTone === "gradient" ? betaGradient(gradientMask, largeTone, large, w, h) : null;
  const inKeep = (x: number, y: number) => keepMask[y * w + x] === 1;
  const paperInk = paperCandidates.some(Boolean)
    ? paperPromotionMask(lum01, opaque, brightDetail, paperCandidates, large, closing, mmPerPx, line, w, h)
    : { promoted: new Uint8Array(n), paperInk: new Uint8Array(n), paperActive: new Uint8Array(n) };
  const paperActive = paperInk.paperActive;
  const softInk = closedLines;
  softInkIslands(lines, large, softLum, lum01, line, w, h, mmPerPx, inKeep, softInk);
  const maxFringeDistance = tophatRadius * 2;
  const nonPaperLuminance = 1 - paperCutoff;
  let hasFringeSeed = false;
  for (let i = 0; i < n; i++) if ((hatchInk[i] || softInk[i]) && opaque[i] && lum01[i] <= nonPaperLuminance) {
    hasFringeSeed = true;
    break;
  }
  const fringeDistance = hasFringeSeed ? new Uint8Array(n) : null;
  if (fringeDistance) {
    const queue = new Int32Array(n);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < n; i++) if ((hatchInk[i] || softInk[i]) && opaque[i] && lum01[i] <= nonPaperLuminance) {
      fringeDistance[i] = 1;
      queue[tail++] = i;
    }
    const enqueue = (i: number, depth: number) => {
      if (fringeDistance[i] || !opaque[i] || lum01[i] > nonPaperLuminance) return;
      fringeDistance[i] = depth + 2;
      queue[tail++] = i;
    };
    while (head < tail) {
      const current = queue[head++];
      const depth = fringeDistance[current] - 1;
      if (depth >= maxFringeDistance) continue;
      const x = current % w;
      const y = Math.floor(current / w);
      if (x > 0) enqueue(current - 1, depth);
      if (x + 1 < w) enqueue(current + 1, depth);
      if (y > 0) enqueue(current - w, depth);
      if (y + 1 < h) enqueue(current + w, depth);
    }
  }
  for (let i = 0; i < n; i++) {
    if (large[i] || inKeep(i % w, Math.floor(i / w))) continue;
    const distance = fringeDistance?.[i] ? fringeDistance[i] - 1 : Infinity;
    if (hatchInk[i] || (distance <= tophatRadius && lum01[i] >= line && !strokes[i]) || (distance <= maxFringeDistance && lum01[i] >= line && strokes[i])) softInk[i] = 1;
  }
  const protectedSoftInk = Uint8Array.from(softInk);
  for (let i = 0; i < n; i++) if (promotedInk[i] && !protectedSoftInk[i]) softInk[i] = 0;
  const toneSteps = [...new Set([0, ...tones])].sort((a, b) => a - b);
  const boundaries: number[] = [];
  for (let i = 0; i + 1 < toneSteps.length; i++) boundaries.push((toneSteps[i] + toneSteps[i + 1]) / 2);
  const quantize = (d: number) => {
    let best = 0;
    let bd = Math.abs(d);
    for (const t of tones) {
      const dd = Math.abs(d - t);
      if (dd < bd) {
        best = t;
        bd = dd;
      }
    }
    return best;
  };

  const smooth = smoothDensity(lum01, data, w, h);
  const midtone = new Uint8Array(n);
  const density = new Float32Array(n);
  const gradientPixels = betaTone === "gradient" || regionTone?.hasGradient ? new Uint8Array(n) : null;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const alpha = data[i * 4 + 3];
    if (!alpha) continue;
    if (large[i] && inKeep(x, y)) {
      density[i] = 1;
      continue;
    }
    if (softInk[i]) {
      density[i] = 0;
      continue;
    }
    if (largeTone[i] && rimDistance[i] > rimSq && !strokes[i]) {
      if (regionTone && regionTone.mask[i]) {
        density[i] = regionTone.density[i];
        if (gradientPixels && regionTone.isGradient[i]) gradientPixels[i] = 1;
      } else {
        density[i] = grad ? grad[i] : (betaTone as number);
        if (gradientPixels && grad) gradientPixels[i] = 1;
      }
      continue;
    }
    if (dark[i] || strokes[i]) {
      if (!strokes[i] && softRamp[i] && rimDistance[i] > rimSq) {
        if (regionTone && regionTone.mask[i] && !inKeep(x, y)) {
          density[i] = regionTone.density[i];
          if (gradientPixels && regionTone.isGradient[i]) gradientPixels[i] = 1;
        } else {
          density[i] = Math.min(betaTone === "gradient" ? 0.8 : betaTone, quantize(1 - softLum[i]));
        }
      } else {
        density[i] = 1;
      }
      continue;
    }
    let d = smooth[i];
    if (cut > 0 && boundaries.length) {
      let nearest = Infinity;
      for (const b of boundaries) nearest = Math.min(nearest, Math.abs(d - b));
      const width = 0.06;
      if (nearest < width) {
        const xmm = (x + 0.5) * mmPerPx;
        const ymm = (y + 0.5) * mmPerPx;
        const rough = noise2((seed + 17) >>> 0, xmm / 2.8, ymm / 2.8) / 1.414;
        d += rough * cut * 0.05 * (1 - nearest / width);
      }
    }
    if (d < paperCutoff) {
      density[i] = 0;
      midtone[i] = 1;
    } else if (regionTone && regionTone.mask[i] && !inKeep(x, y) && !brightDetail[i]) {
      density[i] = regionTone.density[i];
      if (gradientPixels && regionTone.isGradient[i]) gradientPixels[i] = 1;
    } else {
      density[i] = quantize(d);
      midtone[i] = 1;
    }
  }
  removeToneIslands(density, midtone, large, strokes, brightDetail, lum01, line, softInk, w, h, mmPerPx);
  paperSmallSoftShadeIslands(density, lum01, closing, gradientLocal, large, strokes, softInk, w, h, mmPerPx);
  for (let i = 0; i < n; i++) if (paperActive[i]) {
    density[i] = 0;
    midtone[i] = 0;
  }

  return {
    density,
    gradientPixels,
    strokes,
    softInk,
    large,
    paperActive,
    paperInk,
    opaque,
    lum01,
    inKeep,
    lpi,
    angle,
    line,
    grain,
    seed,
  };
}

/**
 * Compute the resolved manga ink-density field at the filter's working resolution
 * without burning in the halftone screen. Used by the rasterizer when `mangaTempScale`
 * downscales a large image (e.g. a 600 dpi spread) so the halftone screen can run at
 * native output resolution instead of upscaling a coarse downscaled dot pattern.
 */
export function computeMangaDensityField(
  px: { data: Uint8Array | Uint8ClampedArray; width: number; height: number },
  f: ImageFilter,
  mmPerPx: number,
  image?: MangaFilterContext,
): MangaDensityField {
  const data = px.data instanceof Uint8Array ? px.data : new Uint8Array(px.data);
  const { width: w, height: h } = px;
  const len: LenFn = (v, fb) => (v === undefined ? fb : typeof v === "number" ? v : toMm(String(v), { units: "mm", dpi: 96, k: 1 })) / mmPerPx;
  const st = computeMangaState(data, w, h, mmPerPx, f, len, image);
  const n = w * h;
  const { density, gradientPixels, strokes, softInk, paperActive, paperInk, opaque, lum01, line } = st;
  const alpha = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    alpha[i] = data[i * 4 + 3];
    if (paperActive[i] === 1) {
      const preservePaperInk = opaque[i] && ((lum01[i] < line && !paperInk.paperInk[i]) || paperInk.promoted[i]);
      density[i] = preservePaperInk ? 1 : 0;
      if (gradientPixels) gradientPixels[i] = 0;
    } else if (softInk[i]) {
      density[i] = 0;
      if (gradientPixels) gradientPixels[i] = 0;
    } else if (strokes[i]) {
      density[i] = 1;
      if (gradientPixels) gradientPixels[i] = 0;
    }
  }
  return {
    width: w,
    height: h,
    density,
    gradientPixels,
    alpha,
    lpi: st.lpi,
    angle: st.angle,
    seed: st.seed,
    grain: st.grain,
  };
}

function mangaFilter(data: Uint8Array, w: number, h: number, mmPerPx: number, f: ImageFilter, len: LenFn, image?: MangaFilterContext) {
  const n = w * h;
  const {
    density,
    gradientPixels,
    strokes,
    softInk,
    large,
    paperActive,
    paperInk,
    opaque,
    lum01,
    inKeep,
    lpi,
    angle,
    line,
    grain,
    seed,
  } = computeMangaState(data, w, h, mmPerPx, f, len, image);

  const target = { mmPerPx, toMm: (x: number, y: number): [number, number] => [(x + 0.5) * mmPerPx, (y + 0.5) * mmPerPx] };
  const sampler = makeToneSampler(
    { density: 0, lpi, angle, dot: "round", grain: 0.08, invert: false, offset: [0, 0], seed },
    target,
    (xm, ym) => {
      const x = Math.min(w - 1, Math.max(0, Math.floor(xm / mmPerPx)));
      const y = Math.min(h - 1, Math.max(0, Math.floor(ym / mmPerPx)));
      return density[y * w + x];
    },
    gradientPixels
      ? (xm, ym) => {
          const x = Math.min(w - 1, Math.max(0, Math.floor(xm / mmPerPx)));
          const y = Math.min(h - 1, Math.max(0, Math.floor(ym / mmPerPx)));
          return gradientPixels[y * w + x] === 1;
        }
      : undefined,
  );
  const ink = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ink[y * w + x] = sampler(x, y) > 0.5 ? 1 : 0;

  if (grain > 0) {
    const before = Uint8Array.from(ink);
    const threshold = 1 - grain * 0.7;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (softInk[i]) continue;
      if (large[i] && inKeep(x, y)) continue;
      const v0 = before[i];
      let edge = false;
      for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        if (before[yy * w + xx] !== v0) {
          edge = true;
          break;
        }
      }
      if (!edge) continue;
      const xmm = (x + 0.5) * mmPerPx;
      const ymm = (y + 0.5) * mmPerPx;
      const smooth = noise2((seed + 101) >>> 0, xmm / 0.16, ymm / 0.16) / 1.414;
      const speck = (hash2((seed + 211) >>> 0, x, y) / 4294967296) * 2 - 1;
      const v = (smooth * 0.75 + speck * 0.25) / 0.78;
      if (v0 && v > threshold) ink[i] = 0;
      else if (!v0 && v < -threshold) ink[i] = 1;
    }
  }

  for (let i = 0; i < n; i++) {
    const inPaper = paperActive[i] === 1;
    const preservePaperInk = opaque[i] && ((lum01[i] < line && !paperInk.paperInk[i]) || paperInk.promoted[i]);
    const v = inPaper ? (preservePaperInk ? 0 : 255) : (!softInk[i] && (strokes[i] || ink[i]) ? 0 : 255);
    const j = i * 4;
    data[j] = data[j + 1] = data[j + 2] = v;
  }
}
