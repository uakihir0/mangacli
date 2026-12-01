// Raster backend (Skia via @napi-rs/canvas) with tone screening and mono pipeline (spec 2.6, 10.2, 10.3).
import { type Canvas, type SKRSContext2D, Path2D, StrokeCap, StrokeJoin, createCanvas } from "@napi-rs/canvas";
import { type RGBA, cssColor, luminanceLinear, srgbToLinear, linearToSrgb } from "../core/color.js";
import { type PathData, pathBounds } from "../geom/path.js";
import { type Matrix, type Rect, applyMat, matMul } from "../geom/vec.js";
import type { AssetRegistry } from "./assets.js";
import type { DisplayList, GroupNode, ImageNode, Node, Paint, PathNode, ToneSpec } from "./ir.js";
import { makeBinaryRoundToneSampler, makeToneSampler } from "./screen.js";
import { distanceSquared } from "./edt.js";
import { applyFilters, computeMangaDensityField, type MangaDensityField, mangaOutputFilters, mangaResolutionBoost, mangaTempScale } from "./filters.js";
import { MONO_BAND_PIXELS, packBand, type MonoRaster } from "./mono.js";
import { setImmediate } from "node:timers/promises";
import { imageInkMask } from "./image-ink.js";
import { cropMarkLines } from "./marks.js";

export type ColorMode = "color" | "gray" | "mono";
export type ToneRendering = "dots" | "flat" | "auto";

export interface RasterOptions {
  dpi: number;
  crop: "trim" | "bleed" | "marks";
  marks?: { margin?: number; length?: number; width?: number };
  drawMarks?: boolean;
  maxPixels?: number;
  /** 1-bit: screen ruling for images (overrides the element's) and dither mode */
  imageLpi?: number;
  monoImages?: "screen" | "dither";
  colorMode: ColorMode;
  toneRendering: ToneRendering;
  monoLpi: number;
  toneCurve: "linear" | "perceptual";
  transparent?: boolean;
  /** filter nodes by separation */
  separations?: string[];
  assets: AssetRegistry;
}

export interface RasterResult {
  width: number;
  height: number;
  data: Uint8ClampedArray; // RGBA
  dpi: number;
}

interface Dev {
  ctx: SKRSContext2D;
  /** mm (display-list space) -> device px */
  base: Matrix;
  opts: RasterOptions;
  scale: number; // px per mm
  W: number;
  H: number;
  /** Logical device frame; only the destination canvas is offset. */
  offsetX: number;
  offsetY: number;
  clipBounds?: Rect;
}

function buildPath(pd: PathData): Path2D {
  const p = new Path2D();
  for (const c of pd) {
    switch (c[0]) {
      case "M":
        p.moveTo(c[1], c[2]);
        break;
      case "L":
        p.lineTo(c[1], c[2]);
        break;
      case "Q":
        p.quadraticCurveTo(c[1], c[2], c[3], c[4]);
        break;
      case "C":
        p.bezierCurveTo(c[1], c[2], c[3], c[4], c[5], c[6]);
        break;
      case "Z":
        p.closePath();
        break;
    }
  }
  return p;
}

function union(a: Rect | null, b: Rect | null): Rect | null {
  if (!a) return b;
  if (!b) return a;
  const x0 = Math.min(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  return { x: x0, y: y0, w: Math.max(a.x + a.w, b.x + b.w) - x0, h: Math.max(a.y + a.h, b.y + b.h) - y0 };
}

/** device-space bounds of a node */
function nodeBounds(n: Node, m: Matrix): Rect | null {
  if (n.kind === "path") {
    const b = pathBounds(n.path, m);
    if (b && n.backdrop) {
      const sx = Math.hypot(m[0], m[2]), sy = Math.hypot(m[1], m[3]);
      const blurReach = 4 * backdropSigma(n.backdrop.feather, m);
      const dx = n.backdrop.padding * sx + blurReach;
      const dy = n.backdrop.padding * sy + blurReach;
      return { x: b.x - dx, y: b.y - dy, w: b.w + 2 * dx, h: b.h + 2 * dy };
    }
    if (b && n.stroke) {
      const s = n.stroke.width * Math.hypot(m[0], m[1]);
      return { x: b.x - s, y: b.y - s, w: b.w + 2 * s, h: b.h + 2 * s };
    }
    return b;
  }
  if (n.kind === "image") {
    const mm = matMul(m, n.transform ?? [1, 0, 0, 1, 0, 0]);
    const d = n.dest;
    const ext = n.outline?.length ? n.outline[0].w : 0;
    const b = pathBounds([["M", d.x - ext, d.y - ext], ["L", d.x + d.w + ext, d.y - ext], ["L", d.x + d.w + ext, d.y + d.h + ext], ["L", d.x - ext, d.y + d.h + ext]], mm);
    return b;
  }
  const mm = n.transform ? matMul(m, n.transform) : m;
  if (n.clip) return pathBounds(n.clip, mm);
  let r: Rect | null = null;
  for (const c of n.children) r = union(r, nodeBounds(c, mm));
  return r;
}

function backdropSigma(feather: number, m: Matrix): number {
  return feather * Math.max(Math.hypot(m[0], m[2]), Math.hypot(m[1], m[3])) / 2;
}

function clampRect(r: Rect, W: number, H: number, halo = 0): { x: number; y: number; w: number; h: number } | null {
  const x0 = Math.max(-halo, Math.floor(r.x) - 1);
  const y0 = Math.max(-halo, Math.floor(r.y) - 1);
  const x1 = Math.min(W + halo, Math.ceil(r.x + r.w) + 1);
  const y1 = Math.min(H + halo, Math.ceil(r.y + r.h) + 1);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function monoNodeWorkingBytes(list: DisplayList, dpi: number, crop: "trim" | "bleed" | "marks", margin = 10, maxPixels?: number): number {
  const s = dpi / 25.4, bleed = -list.boxes.bleed.x;
  const w = Math.round(list.boxes.trim.w * s + 1e-6), h = Math.round(list.boxes.trim.h * s + 1e-6);
  const edge = (crop === "trim" ? 0 : Math.round(bleed * s + 1e-6)) + (crop === "marks" ? Math.round(margin * s + 1e-6) : 0);
  const base: Matrix = [w / list.boxes.trim.w, 0, 0, h / list.boxes.trim.h, edge - bleed * w / list.boxes.trim.w, edge - bleed * h / list.boxes.trim.h];
  const visit = (n: Node, m: Matrix): number => {
    let bounds = nodeBounds(n, m);
    if (bounds && n.kind === "image" && n.shadow) {
      const pad = Math.ceil((Math.abs(n.shadow.dx) + Math.abs(n.shadow.dy) + n.shadow.blur * 2) * s) + 4;
      bounds = { x: bounds.x - pad, y: bounds.y - pad, w: bounds.w + 2 * pad, h: bounds.h + 2 * pad };
    }
    const halo = n.kind === "path" && n.backdrop ? Math.ceil(4 * backdropSigma(n.backdrop.feather, m)) : 0;
    const r = bounds && clampRect(bounds, w + 2 * edge, h + 2 * edge, halo);
    if (!r) return 0;
    const pixels = r.w * r.h;
    if (n.kind === "image") {
      let cost = pixels * 64;
      if (n.filters.some((f) => f.name === "manga")) {
        const mm = matMul(m, n.transform ?? [1, 0, 0, 1, 0, 0]);
        const scX = Math.hypot(mm[0], mm[1]);
        const scY = Math.hypot(mm[2], mm[3]);
        const outW = n.dest.w * scX;
        const outH = n.dest.h * scY;
        const mmPerPx = 1 / Math.max(1e-9, Math.min(scX, scY));
        const outputFilters = mangaOutputFilters(n.filters, mmPerPx);
        const boost = mangaResolutionBoost(outputFilters, mmPerPx);
        const scale = mangaTempScale(outW, outH, boost, maxPixels);
        cost = Math.max(cost, Math.ceil(outW * scale) * Math.ceil(outH * scale) * 64);
      }
      return cost;
    }
    if (n.kind === "path") {
      if (n.backdrop) return pixels * 32;
      if (n.stroke && n.tag?.elementType === "sfx") return pixels * 8;
      const p = n.paint;
      const gray = p?.type === "solid" ? linearToSrgb(luminanceLinear(p.color)) : 0;
      if (p && ((p.type === "tone" && p.tone.softEdge) || (p.type !== "tone" && p.type !== "solid") || (gray > 0.05 && gray < 0.95))) return pixels * 32;
      return n.path.some((c) => c[0] === "C" || c[0] === "Q") ? pixels * 8 : 0;
    }
    const mm = n.transform ? matMul(m, n.transform) : m;
    const own = (n.opacity !== undefined && n.opacity < 0.999) || (n.blend && n.blend !== "normal") || n.alphaMaskOf || n.softClip || n.isolate ? pixels * 32 : 0;
    return own + Math.max(0, ...n.children.map((c) => visit(c, mm)));
  };
  return visit(list.root, base);
}

function setDeviceM(dev: Dev, m: Matrix = [1, 0, 0, 1, 0, 0]) {
  dev.ctx.setTransform(m[0], m[1], m[2], m[3], m[4] - dev.offsetX, m[5] - dev.offsetY);
}

function clipPath(dev: Dev, pd: PathData, m: Matrix, rule: "nonzero" | "evenodd"): Rect {
  const b = pathBounds(pd, m);
  const parent = dev.clipBounds ?? { x: 0, y: 0, w: dev.W, h: dev.H };
  const x = Math.max(parent.x, Math.floor(b?.x ?? 0));
  const y = Math.max(parent.y, Math.floor(b?.y ?? 0));
  const right = Math.min(parent.x + parent.w, Math.ceil(b ? b.x + b.w : 0));
  const bottom = Math.min(parent.y + parent.h, Math.ceil(b ? b.y + b.h : 0));
  const bounds = { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) };
  const ctx = dev.ctx;
  // Skia's supersampled clip falls back to binary at device coordinate 8192.
  if (!(dev.offsetX || dev.offsetY) || (right < 8192 && bottom < 8192)) {
    setDeviceM(dev, m);
    ctx.clip(buildPath(pd), rule);
    return bounds;
  }
  const hard = new Path2D();
  const points = pd.length === 5 && pd[4][0] === "Z" && pd.slice(0, 4).every((c, i) => c[0] === (i ? "L" : "M"))
    ? pd.slice(0, 4).map((c) => applyMat(m, { x: c[1]!, y: c[2]! })) : [];
  if (new Set(points.map((p) => `${p.x},${p.y}`)).size === 4 && points.every((p, i) => p.x === points[(i + 1) % 4].x || p.y === points[(i + 1) % 4].y)) {
    const left = Math.round(b!.x), top = Math.round(b!.y);
    hard.rect(left, top, Math.round(b!.x + b!.w) - left, Math.round(b!.y + b!.h) - top);
  } else {
    const left = Math.max(x, dev.offsetX), top = Math.max(y, dev.offsetY);
    const endX = Math.min(right, dev.offsetX + ctx.canvas.width), endY = Math.min(bottom, dev.offsetY + ctx.canvas.height);
    if (endX <= left || endY <= top) {
      setDeviceM(dev);
      ctx.clip(hard);
      return bounds;
    }
    const vertical = bottom >= 8192;
    const strip = Math.max(1, Math.min(128, Math.floor(MONO_BAND_PIXELS / (vertical ? dev.H : dev.W))));
    const mask = createCanvas(vertical ? strip : dev.W, vertical ? dev.H : strip);
    const mc = mask.getContext("2d");
    for (let start = vertical ? left : top; start < (vertical ? endX : endY); start += strip) {
      const tx = vertical ? start : left, ty = vertical ? top : start;
      const w = Math.min(vertical ? strip : endX - left, endX - tx), h = Math.min(vertical ? endY - top : strip, endY - ty);
      mc.reset();
      setM(mc, [m[0], m[1], m[2], m[3], m[4] - (vertical ? tx : 0), m[5] - (vertical ? 0 : ty)]);
      mc.clip(buildPath(pd), rule);
      mc.setTransform(1, 0, 0, 1, 0, 0);
      mc.fillStyle = "#fff";
      mc.fillRect(0, 0, mask.width, mask.height);
      const data = mc.getImageData(vertical ? 0 : left, vertical ? top : 0, w, h).data;
      for (let row = 0; row < h; row++) for (let col = 0; col < w;) {
        if (!data[(row * w + col) * 4 + 3]) { col++; continue; }
        const start = col++;
        while (col < w && data[(row * w + col) * 4 + 3]) col++;
        hard.rect(tx + start, ty + row, col - start, 1);
      }
    }
    mask.width = mask.height = 1;
  }
  setDeviceM(dev);
  ctx.clip(hard);
  return bounds;
}

function blit(dev: Dev, canvas: Canvas, x: number, y: number) {
  const left = Math.max(0, dev.offsetX - x);
  const right = Math.min(canvas.width, dev.offsetX + dev.ctx.canvas.width - x);
  const top = Math.max(0, dev.offsetY - y);
  const bottom = Math.min(canvas.height, dev.offsetY + dev.ctx.canvas.height - y);
  if (right > left && bottom > top) dev.ctx.drawImage(canvas, left, top, right - left, bottom - top, x + left, y + top, right - left, bottom - top);
}

function intersectsViewport(dev: Dev, r: Rect): boolean {
  return r.x + r.w >= dev.offsetX && r.y + r.h >= dev.offsetY && r.x <= dev.offsetX + dev.ctx.canvas.width && r.y <= dev.offsetY + dev.ctx.canvas.height;
}

function setM(ctx: SKRSContext2D, m: Matrix) {
  ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
}

function grayize(c: RGBA, mode: ColorMode): RGBA {
  if (mode === "color") return c;
  const y = linearToSrgb(luminanceLinear(c));
  return { r: y, g: y, b: y, a: c.a };
}

function toneFlatColor(spec: ToneSpec, color: RGBA, mode: ColorMode): string {
  const d = spec.gradient ? spec.gradient.stops.reduce((a, s) => a + s[1], 0) / spec.gradient.stops.length : spec.density;
  const dd = spec.invert ? 1 - d : d;
  // linear-light average of tone color over white
  const c = grayize(color, mode);
  const mix = (v: number) => linearToSrgb(dd * srgbToLinear(v) + (1 - dd));
  return cssColor({ r: mix(c.r), g: mix(c.g), b: mix(c.b), a: 1 });
}

/** Japanese-style crop marks (トンボ): double corner marks on the trim and bleed lines, center crosses (spec 10.6) */
function drawCropMarks(ctx: SKRSContext2D, trim: { x: number; y: number; w: number; h: number }, bleedPx: number, s: number, m?: { length?: number; width?: number }) {
  const L = (m?.length ?? 9) * s;
  const lw = Math.max(1, (m?.width ?? 0.1) * s);
  ctx.save();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = lw;
  ctx.lineCap = "butt";
  for (const [x0, y0, x1, y1] of cropMarkLines(trim, bleedPx, L)) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

export class RasterBackend {
  private mangaFieldCache = new WeakMap<ImageNode, { key: string; field: MangaDensityField }>();
  constructor(private opts: RasterOptions) {}

  async render(list: DisplayList, viewport?: { x: number; y?: number; width: number; height?: number }): Promise<RasterResult> {
    const o = this.opts;
    const s = o.dpi / 25.4;
    const trimW = list.boxes.trim.w;
    const trimH = list.boxes.trim.h;
    const bleed = -list.boxes.bleed.x;
    const trimPxW = Math.round(trimW * s + 1e-6);
    const trimPxH = Math.round(trimH * s + 1e-6);
    const bleedOnly = o.crop === "bleed" || o.crop === "marks" ? Math.round(bleed * s + 1e-6) : 0;
    const markMm = o.marks?.margin ?? 10;
    const markPx = o.crop === "marks" ? Math.round(markMm * s + 1e-6) : 0;
    const bleedPx = bleedOnly + markPx;
    const W = viewport?.width ?? trimPxW + 2 * bleedPx;
    const H = viewport?.height ?? trimPxH + 2 * bleedPx;
    if (W * H > (o.maxPixels ?? 200_000_000)) throw new Error(`OUTPUT_TOO_LARGE: ${W}x${H} exceeds maxOutputPixels`);
    const sx = trimPxW / trimW;
    const sy = trimPxH / trimH;
    // display list coords are bleed-origin mm: px = (x - bleed) * sx + bleedPx
    const base: Matrix = [sx, 0, 0, sy, bleedPx - bleed * sx, bleedPx - bleed * sy];
    // Keep vector antialiasing independent of the canvas edge at the fold.
    const halo = viewport ? 1 : 0;
    const topHalo = viewport?.y ? 1 : 0;
    const bottomHalo = viewport && (viewport.y ?? 0) + H < trimPxH + 2 * bleedPx ? 1 : 0;
    const canvas = createCanvas(W + 2 * halo, H + topHalo + bottomHalo);
    const ctx = canvas.getContext("2d");
    if (!o.transparent) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const dev: Dev = { ctx, base, offsetX: (viewport?.x ?? 0) - halo, offsetY: (viewport?.y ?? 0) - topHalo, opts: o, scale: (sx + sy) / 2, W: trimPxW + 2 * bleedPx, H: trimPxH + 2 * bleedPx };
    if (markPx) {
      // artwork stops at the bleed line; the margin holds the crop marks
      ctx.save();
      ctx.beginPath();
      setDeviceM(dev);
      ctx.rect(markPx, markPx, dev.W - 2 * markPx, dev.H - 2 * markPx);
      ctx.clip();
      await this.drawNode(dev, list.root, base, canvas);
      ctx.restore();
      ctx.save();
      setDeviceM(dev);
      if (o.drawMarks !== false) drawCropMarks(ctx, { x: bleedPx, y: bleedPx, w: trimPxW, h: trimPxH }, bleedOnly, s, o.marks);
      ctx.restore();
    } else await this.drawNode(dev, list.root, base, canvas);
    const result = this.result(canvas, halo, W, topHalo, H);
    canvas.width = canvas.height = 1;
    return result;
  }

  async renderMono(list: DisplayList, viewport: { x: number; y: number; width: number; height: number }, bandPixels = MONO_BAND_PIXELS, onBand?: (done: number, total: number) => void): Promise<MonoRaster> {
    const { width, height } = viewport;
    const packed = new Uint8Array(Math.ceil(width / 8) * height);
    const rows = Math.max(1, Math.floor(bandPixels / width));
    const total = Math.ceil(height / rows);
    onBand?.(0, total);
    for (let y = 0, done = 0; y < height; y += rows) {
      const h = Math.min(rows, height - y);
      const band = await this.render(list, { ...viewport, y: viewport.y + y, height: h });
      packBand(packed, width, band.data, h, y);
      onBand?.(++done, total);
      await setImmediate();
    }
    return { data: new Uint8ClampedArray(0), packed, width, height };
  }

  async addMonoMarks(raster: MonoRaster, bleed: number): Promise<MonoRaster> {
    const s = this.opts.dpi / 25.4;
    const margin = Math.round((this.opts.marks?.margin ?? 10) * s + 1e-6);
    const b = Math.round(bleed * s + 1e-6);
    const width = raster.width + 2 * margin, height = raster.height + 2 * margin;
    const packed = new Uint8Array(Math.ceil(width / 8) * height);
    const rows = Math.max(1, Math.floor(MONO_BAND_PIXELS / width));
    for (let y = 0; y < height; y += rows) {
      const h = Math.min(rows, height - y);
      const canvas = createCanvas(width, h);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, h);
      ctx.translate(0, -y);
      if (margin && this.opts.drawMarks !== false) drawCropMarks(ctx, { x: margin + b, y: margin + b, w: raster.width - 2 * b, h: raster.height - 2 * b }, b, s, this.opts.marks);
      packBand(packed, width, this.result(canvas).data, h, y);
      canvas.width = canvas.height = 1;
      await setImmediate();
    }
    const srcStride = Math.ceil(raster.width / 8), stride = Math.ceil(width / 8);
    for (let y = 0; y < raster.height; y++) for (let x = 0; x < raster.width; x++) {
      const dst = (y + margin) * stride + ((x + margin) >> 3), bit = 0x80 >> ((x + margin) & 7);
      if (raster.packed[y * srcStride + (x >> 3)] & (0x80 >> (x & 7))) packed[dst] |= bit;
      else packed[dst] &= ~bit;
    }
    return { data: new Uint8ClampedArray(0), packed, width, height };
  }

  addMarks(raster: { data: Uint8ClampedArray; width: number; height: number }, bleed: number): RasterResult {
    const o = this.opts;
    const s = o.dpi / 25.4;
    const margin = Math.round((o.marks?.margin ?? 10) * s + 1e-6);
    const b = Math.round(bleed * s + 1e-6);
    const W = raster.width + 2 * margin;
    const H = raster.height + 2 * margin;
    if (W * H > (o.maxPixels ?? 200_000_000)) throw new Error(`OUTPUT_TOO_LARGE: ${W}x${H} exceeds maxOutputPixels`);
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");
    if (!o.transparent) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);
    }
    if (margin && o.drawMarks !== false) drawCropMarks(ctx, { x: margin + b, y: margin + b, w: raster.width - 2 * b, h: raster.height - 2 * b }, b, s, o.marks);
    const result = this.result(canvas);
    for (let y = 0; y < raster.height; y++) {
      result.data.set(raster.data.subarray(y * raster.width * 4, (y + 1) * raster.width * 4), ((y + margin) * W + margin) * 4);
    }
    return result;
  }

  private result(canvas: Canvas, x = 0, width = canvas.width, y = 0, height = canvas.height): RasterResult {
    const o = this.opts;
    const W = width;
    const H = height;
    const img = canvas.getContext("2d").getImageData(x, y, W, H);
    const data = img.data;
    if (o.colorMode === "mono") {
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3] / 255;
        const lum = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
        const v = lum * a + (o.transparent ? 0 : 1 - a);
        const bw = v < 0.5 ? 0 : 255;
        data[i] = data[i + 1] = data[i + 2] = bw;
        if (!o.transparent) data[i + 3] = 255;
        else data[i + 3] = a > 0.5 ? 255 : 0;
      }
    } else if (o.colorMode === "gray") {
      for (let i = 0; i < data.length; i += 4) {
        const y = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        data[i] = data[i + 1] = data[i + 2] = y;
      }
    }
    return { width: W, height: H, data, dpi: o.dpi };
  }

  private visible(n: Node): boolean {
    const seps = this.opts.separations;
    if (!seps || !n.tag) return true;
    if (n.kind === "group" && !n.tag) return true;
    return seps.includes(n.tag.separation);
  }

  private async drawNode(dev: Dev, n: Node, m: Matrix, canvas: Canvas): Promise<void> {
    const ctx = dev.ctx;
    if (n.kind === "group") return this.drawGroup(dev, n, m, canvas);
    if (this.opts.separations && n.tag && !this.opts.separations.includes(n.tag.separation)) return;
    if (n.kind === "path") return this.drawPath(dev, n, m);
    if (n.kind === "image") return this.drawImage(dev, n, m);
    void ctx;
  }

  private async drawGroup(dev: Dev, g: GroupNode, m: Matrix, canvas: Canvas): Promise<void> {
    const ctx = dev.ctx;
    const mm = g.transform ? matMul(m, g.transform) : m;
    if (this.opts.separations && g.tag && g.tag.role === "background" && !this.opts.separations.includes("background")) return;
    const needOff = !!g.filters?.length || (g.opacity !== undefined && g.opacity < 0.999) || (g.blend && g.blend !== "normal") || !!g.alphaMaskOf || !!g.softClip || !!g.isolate;
    if (!needOff) {
      if (g.clip) {
        ctx.save();
        const clipBounds = clipPath(dev, g.clip, mm, g.clipRule ?? "nonzero");
        for (const c of g.children) await this.drawNode({ ...dev, clipBounds }, c, mm, canvas);
        ctx.restore();
      } else for (const c of g.children) await this.drawNode(dev, c, mm, canvas);
      return;
    }
    const b = nodeBounds(g, m);
    const r = b ? clampRect(b, dev.W, dev.H) : null;
    if (!r) return;
    const off = createCanvas(r.w, r.h);
    const octx = off.getContext("2d");
    const shift: Matrix = [1, 0, 0, 1, -r.x, -r.y];
    const sub: Dev = { ...dev, ctx: octx, W: r.w, H: r.h, offsetX: 0, offsetY: 0, clipBounds: undefined, base: matMul(shift, dev.base) };
    const subM = matMul(shift, mm);
    if (g.clip) {
      octx.save();
      setM(octx, subM);
      octx.clip(buildPath(g.clip), g.clipRule ?? "nonzero");
    }
    for (const c of g.children) await this.drawNode(sub, c, subM, off);
    if (g.clip) octx.restore();
    if (g.alphaMaskOf) await this.applyAlphaMask(sub, g.alphaMaskOf, matMul(shift, m), off);
    let maskData: Uint8ClampedArray | null = null;
    if (g.softClip) {
      const mc = createCanvas(r.w, r.h);
      const mctx = mc.getContext("2d");
      const blurPx = Math.max(0.5, g.softClip.feather * dev.scale);
      mctx.filter = `blur(${blurPx / 2}px)`;
      setM(mctx, matMul(shift, m));
      mctx.fillStyle = "#fff";
      mctx.fill(buildPath(g.softClip.path), g.softClip.fillRule);
      if (dev.opts.colorMode === "mono") maskData = mctx.getImageData(0, 0, r.w, r.h).data;
      else {
        octx.save();
        octx.setTransform(1, 0, 0, 1, 0, 0);
        octx.globalCompositeOperation = "destination-in";
        octx.drawImage(mc, 0, 0);
        octx.restore();
      }
    }
    if (g.filters?.length) {
      const pixels = octx.getImageData(0, 0, r.w, r.h);
      const filtered = await applyFilters({ data: pixels.data, width: r.w, height: r.h }, g.filters, 1 / dev.scale);
      pixels.data.set(filtered.data);
      octx.putImageData(pixels, 0, 0);
    }
    let op = g.opacity ?? 1;
    if (dev.opts.colorMode === "mono" && (op < 0.999 || g.softClip)) {
      // screen the (partial) coverage into dots instead of grey edges
      const id = octx.getImageData(0, 0, r.w, r.h);
      const data = id.data;
      const fwd = matMul(shift, dev.base);
      // coverage to screen: the soft mask (× opacity); line art inside stays solid
      const alphaAt = (xmm: number, ymm: number) => {
        const q = applyMat(fwd, { x: xmm, y: ymm });
        const px = Math.min(r.w - 1, Math.max(0, Math.floor(q.x)));
        const py = Math.min(r.h - 1, Math.max(0, Math.floor(q.y)));
        const i = (py * r.w + px) * 4 + 3;
        return (maskData ? maskData[i] / 255 : 1) * op;
      };
      const sampler = makeToneSampler({ density: op, lpi: dev.opts.monoLpi, angle: Math.PI / 4, dot: "round", grain: 0.08, invert: false, offset: [0, 0], seed: 7 }, this.target(dev, r), alphaAt);
      for (let y = 0; y < r.h; y++)
        for (let x = 0; x < r.w; x++) {
          const i = (y * r.w + x) * 4;
          if (data[i + 3] === 0) continue;
          const full = maskData ? maskData[i + 3] >= 250 && op >= 0.999 : false;
          data[i + 3] = data[i + 3] >= 96 && (full || sampler(x, y)) ? 255 : 0;
        }
      octx.putImageData(id, 0, 0);
      op = 1;
    }
    ctx.save();
    if (g.clip && g.filters?.length) {
      setDeviceM(dev, mm);
      ctx.clip(buildPath(g.clip), g.clipRule ?? "nonzero");
    }
    setDeviceM(dev);
    ctx.globalAlpha = op;
    ctx.globalCompositeOperation = (g.blend && g.blend !== "normal" ? g.blend : "source-over") as never;
    blit(dev, off, r.x, r.y);
    ctx.restore();
  }

  private target(dev: Dev, r: { x: number; y: number }) {
    // device px (within offscreen at offset r) -> page mm (display-list coords minus bleed origin shift handled by base)
    const inv = invert(dev.base);
    return {
      toMm: (px: number, py: number): [number, number] => {
        const q = applyMat(inv, { x: px + r.x + 0.5, y: py + r.y + 0.5 });
        return [q.x, q.y];
      },
      mmPerPx: 1 / dev.scale,
    };
  }

  private async applyAlphaMask(dev: Dev, mask: NonNullable<GroupNode["alphaMaskOf"]>, m: Matrix, off: Canvas) {
    const info = this.opts.assets.get(mask.assetKey);
    if (!info) return;
    const mm = matMul(m, mask.matrix);
    const sc = Math.hypot(mm[0], mm[1]);
    const pix = await this.opts.assets.pixels(mask.assetKey, mask.w * sc, mask.h * Math.hypot(mm[2], mm[3]), { x: 0, y: 0, w: mask.w, h: mask.h });
    if (!pix) return;
    const tmp = createCanvas(pix.width, pix.height);
    const tctx = tmp.getContext("2d");
    const id = tctx.createImageData(pix.width, pix.height);
    id.data.set(pix.data);
    tctx.putImageData(id, 0, 0);
    const octx = off.getContext("2d");
    octx.save();
    // invert: keep everything except the silhouette (effects cleared around a figure)
    octx.globalCompositeOperation = mask.invert ? "destination-out" : "destination-in";
    const k: Matrix = matMul(mm, [mask.w / pix.width, 0, 0, mask.h / pix.height, 0, 0]);
    setM(octx, k);
    if (mask.dilate && mask.dilate > 0) octx.filter = `blur(${Math.max(0.5, (mask.dilate * dev.scale) / 2)}px)`;
    octx.drawImage(tmp, 0, 0);
    if (mask.dilate && mask.dilate > 0) {
      // a second pass hardens the blurred silhouette into a slightly grown one
      octx.filter = "none";
      octx.drawImage(tmp, 0, 0);
    }
    octx.restore();
  }

  private paintStyle(dev: Dev, p: Paint): unknown {
    const mode = dev.opts.colorMode;
    if (p.type === "solid") return cssColor(grayize(p.color, mode));
    if (p.type === "linear-gradient" || p.type === "radial-gradient") {
      const ctx = dev.ctx;
      const g = p.type === "linear-gradient" ? ctx.createLinearGradient(p.x0, p.y0, p.x1, p.y1) : ctx.createRadialGradient(p.cx, p.cy, 0, p.cx, p.cy, p.r);
      for (const st of p.stops) g.addColorStop(Math.min(1, Math.max(0, st.offset)), cssColor(grayize(st.color, mode)));
      return g;
    }
    return null;
  }

  private needsScreen(dev: Dev, p: Paint): boolean {
    if (dev.opts.colorMode !== "mono") return false;
    if (p.type === "solid") {
      const y = linearToSrgb(luminanceLinear(p.color));
      return y > 0.05 && y < 0.95 && p.color.a > 0.01;
    }
    return p.type !== "tone";
  }

  private async drawPath(dev: Dev, n: PathNode, m: Matrix): Promise<void> {
    const ctx = dev.ctx;
    const bounds = nodeBounds(n, m);
    if (!bounds || !intersectsViewport(dev, { x: bounds.x - 2, y: bounds.y - 2, w: bounds.w + 4, h: bounds.h + 4 })) return;
    if (n.backdrop) {
      this.drawBackdrop(dev, n.path, n.fillRule, n.backdrop, m, bounds);
      return;
    }
    if (n.stroke) {
      if (n.tag?.elementType === "sfx") {
        // Keep outline antialiasing in logical page pixels across folds and bands.
        const r = clampRect(bounds, dev.W, dev.H);
        if (!r) return;
        const off = createCanvas(r.w, r.h);
        const octx = off.getContext("2d");
        const path = buildPath(n.path).stroke({ width: n.stroke.width, miterLimit: n.stroke.miterLimit ?? 10, cap: StrokeCap.Round, join: n.stroke.join === "round" ? StrokeJoin.Round : StrokeJoin.Miter }).transform({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] });
        setM(octx, [m[0], m[1], m[2], m[3], m[4] - r.x, m[5] - r.y]);
        octx.fillStyle = this.paintStyle({ ...dev, ctx: octx }, n.stroke.paint) as string;
        octx.setTransform(1, 0, 0, 1, -r.x, -r.y);
        octx.fill(path);
        ctx.save();
        setDeviceM(dev);
        blit(dev, off, r.x, r.y);
        ctx.restore();
        off.width = off.height = 1;
      } else {
        ctx.save();
        setDeviceM(dev, m);
        const st = this.paintStyle(dev, n.stroke.paint);
        if (st) ctx.strokeStyle = st as string;
        ctx.lineWidth = n.stroke.width;
        ctx.lineJoin = n.stroke.join;
        ctx.miterLimit = n.stroke.miterLimit ?? 10;
        ctx.lineCap = "round";
        ctx.stroke(buildPath(n.path));
        ctx.restore();
      }
    }
    const p = n.paint;
    if (!p) return;
    if (p.type === "tone" || this.needsScreen(dev, p)) return this.drawTone(dev, n, m, p);
    if (dev.offsetX || dev.offsetY) {
      // Skia's antialiasing depends on the absolute device position, so on a split viewport
      // every fill is drawn offscreen in logical page pixels to match the joined page.
      const b = pathBounds(n.path, m);
      const r = b && clampRect(b, dev.W, dev.H);
      if (!r) return;
      const off = createCanvas(r.w, r.h);
      const octx = off.getContext("2d");
      const path = buildPath(n.path).transform({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] });
      setM(octx, [m[0], m[1], m[2], m[3], m[4] - r.x, m[5] - r.y]);
      octx.fillStyle = this.paintStyle({ ...dev, ctx: octx }, p) as string;
      octx.setTransform(1, 0, 0, 1, -r.x, -r.y);
      octx.fill(path, n.fillRule);
      ctx.save();
      setDeviceM(dev);
      blit(dev, off, r.x, r.y);
      ctx.restore();
      off.width = off.height = 1;
      return;
    }
    ctx.save();
    setDeviceM(dev, m);
    const st = this.paintStyle(dev, p);
    if (st) ctx.fillStyle = st as string;
    ctx.fill(buildPath(n.path), n.fillRule);
    ctx.restore();
  }

  private drawBackdrop(dev: Dev, pd: PathData, rule: PathNode["fillRule"], b: NonNullable<PathNode["backdrop"]>, m: Matrix, bounds: Rect) {
    const sigma = backdropSigma(b.feather, m);
    const r = clampRect(bounds, dev.W, dev.H, Math.ceil(4 * sigma));
    if (!r) return;
    const color = grayize(b.color, dev.opts.colorMode);
    const silhouette = createCanvas(r.w, r.h);
    const sctx = silhouette.getContext("2d");
    setM(sctx, [m[0], m[1], m[2], m[3], m[4] - r.x, m[5] - r.y]);
    const path = buildPath(pd);
    const solid = cssColor({ ...color, a: 1 });
    if (b.padding > 0) {
      sctx.strokeStyle = solid;
      sctx.lineWidth = b.padding * 2;
      sctx.lineJoin = sctx.lineCap = "round";
      sctx.stroke(path);
    }
    sctx.fillStyle = solid;
    sctx.fill(path, rule);
    const off = b.feather > 0 ? createCanvas(r.w, r.h) : silhouette;
    const octx = off.getContext("2d");
    if (off !== silhouette) {
      octx.filter = `blur(${sigma}px)`;
      octx.drawImage(silhouette, 0, 0);
    }
    const mono = dev.opts.colorMode === "mono";
    if (mono) {
      const id = octx.getImageData(0, 0, r.w, r.h);
      const data = id.data;
      const core = off === silhouette ? data : sctx.getImageData(0, 0, r.w, r.h).data;
      const alpha = new Uint8Array(r.w * r.h);
      for (let i = 0; i < alpha.length; i++) alpha[i] = data[4 * i + 3];
      const fwd = matMul([1, 0, 0, 1, -r.x, -r.y], dev.base);
      const alphaAt = (x: number, y: number) => {
        const q = applyMat(fwd, { x, y });
        const px = Math.min(r.w - 1, Math.max(0, Math.floor(q.x)));
        const py = Math.min(r.h - 1, Math.max(0, Math.floor(q.y)));
        return Math.min(1, 2 * alpha[py * r.w + px] / 255) * color.a;
      };
      // Remove the crop offset in device pixels before converting to screen coordinates.
      const [sx, shy, shx, sy, tx, ty] = dev.base;
      const screenOrigin = { x: r.x - tx, y: r.y - ty };
      const target = this.target({ ...dev, base: [sx, shy, shx, sy, 0, 0] }, screenOrigin);
      const spec = { density: 0, lpi: dev.opts.monoLpi, angle: Math.PI / 4, dot: "round" as const, grain: 0.08, invert: false, offset: [0, 0] as [number, number], seed: 7 };
      const coverage = makeToneSampler(spec, target, alphaAt);
      const luminance = dev.opts.toneCurve === "perceptual" ? color.r : luminanceLinear(b.color);
      const inkSpec = { ...spec, density: 1 - luminance, angle: 0 };
      const ink = luminance > 0 && luminance < 1
        ? makeBinaryRoundToneSampler(inkSpec, 25.4 / Math.max(1, inkSpec.lpi) * dev.scale, screenOrigin.x + 0.5, screenOrigin.y + 0.5, target.toMm)
          ?? makeToneSampler(inkSpec, target)
        : null;
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
        const i = y * r.w + x, j = 4 * i;
        const inside = core[j + 3] >= 128;
        data[j + 3] = inside || (off !== silhouette && alpha[i] > 0 && coverage(x, y)) ? 255 : 0;
        data[j] = data[j + 1] = data[j + 2] = (ink ? !ink(x, y) : luminance >= 0.5) ? 255 : 0;
      }
      octx.putImageData(id, 0, 0);
    }
    if (off !== silhouette) silhouette.width = silhouette.height = 1;
    const ctx = dev.ctx;
    ctx.save();
    setDeviceM(dev);
    ctx.globalAlpha = mono ? 1 : color.a;
    blit(dev, off, r.x, r.y);
    ctx.restore();
    off.width = off.height = 1;
  }

  private async drawTone(dev: Dev, n: PathNode, m: Matrix, p: Paint, tile?: Rect): Promise<void> {
    const ctx = dev.ctx;
    const mode = dev.opts.colorMode;
    const b = pathBounds(n.path, m);
    if (!b) return;
    const r = tile ?? clampRect(b, dev.W, dev.H);
    if (!r) return;
    if (!tile && p.type === "tone" && !p.tone.softEdge && r.w * r.h > 1_000_000) {
      // Pointwise screens need no neighboring pixels; retain logical coordinates.
      const x = Math.max(r.x, dev.offsetX);
      const end = Math.min(r.x + r.w, dev.offsetX + ctx.canvas.width);
      if (end <= x) return;
      const top = Math.max(r.y, dev.offsetY), bottom = Math.min(r.y + r.h, dev.offsetY + ctx.canvas.height);
      for (let y = top; y < bottom; y += 128)
        await this.drawTone(dev, n, m, p, { x, y, w: end - x, h: Math.min(128, bottom - y) });
      return;
    }
    let spec: ToneSpec;
    let color: RGBA = { r: 0, g: 0, b: 0, a: 1 };
    let densityFn: ((x: number, y: number) => number) | undefined;
    let alphaFn: ((x: number, y: number) => number) | undefined;
    if (p.type === "tone") {
      spec = p.tone;
      color = p.color;
    } else {
      // mono conversion of gray/gradient fills: screen luminance
      // spatter: irregular white-ink specks instead of a regular dot screen
      const spatter = (p.type === "linear-gradient" || p.type === "radial-gradient") && p.screen === "spatter";
      spec = { density: 0, lpi: dev.opts.monoLpi, angle: Math.PI / 4, dot: spatter ? "noise" : "round", grain: spatter ? 0.18 : 0.08, invert: false, offset: [0, 0], seed: 3 };
      const off0 = createCanvas(r.w, r.h);
      const o0 = off0.getContext("2d");
      setM(o0, matMul([1, 0, 0, 1, -r.x, -r.y], m));
      const st = this.paintStyle({ ...dev, ctx: o0, opts: { ...dev.opts, colorMode: "color" } }, p);
      if (st) o0.fillStyle = st as string;
      o0.fill(buildPath(n.path), n.fillRule);
      const lumData = o0.getImageData(0, 0, r.w, r.h).data;
      const inv = invert(dev.base);
      const fwd = dev.base;
      densityFn = (x, y) => {
        const q = applyMat(fwd, { x, y });
        const px = Math.min(r.w - 1, Math.max(0, Math.floor(q.x - r.x)));
        const py = Math.min(r.h - 1, Math.max(0, Math.floor(q.y - r.y)));
        const i = (py * r.w + px) * 4;
        const lin = 0.2126 * srgbToLinear(lumData[i] / 255) + 0.7152 * srgbToLinear(lumData[i + 1] / 255) + 0.0722 * srgbToLinear(lumData[i + 2] / 255);
        const y2 = dev.opts.toneCurve === "perceptual" ? linearToSrgb(lin) : lin;
        return 1 - y2;
      };
      // translucent fills (gradients fading to transparent): coverage is screened separately
      let translucent = false;
      for (let i = 3; i < lumData.length; i += 4 * 7) if (lumData[i] < 250) {
        translucent = true;
        break;
      }
      if (translucent)
        alphaFn = (x, y) => {
          const q = applyMat(fwd, { x, y });
          const px = Math.min(r.w - 1, Math.max(0, Math.floor(q.x - r.x)));
          const py = Math.min(r.h - 1, Math.max(0, Math.floor(q.y - r.y)));
          return lumData[(py * r.w + px) * 4 + 3] / 255;
        };
      void inv;
    }
    const cellPx = (25.4 / Math.max(1, spec.lpi)) * dev.scale;
    const flat = mode !== "mono" && (dev.opts.toneRendering === "flat" || (dev.opts.toneRendering === "auto" && cellPx < 6));
    ctx.save();
    clipPath(dev, n.path, m, n.fillRule);
    if (flat && p.type === "tone" && !spec.gradient && !spec.softEdge) {
      ctx.fillStyle = toneFlatColor(spec, color, mode);
      setDeviceM(dev);
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.restore();
      return;
    }
    // soft edge mask
    let soft: Uint8ClampedArray | null = null;
    if (spec.softEdge && spec.softEdge > 0) {
      const mc = createCanvas(r.w, r.h);
      const mctx = mc.getContext("2d");
      const blurPx = Math.max(1, spec.softEdge * dev.scale);
      mctx.filter = `blur(${blurPx / 2}px)`;
      setM(mctx, matMul([1, 0, 0, 1, -r.x, -r.y], m));
      // shrink path by drawing it and eroding via blur: draw solid, then blur
      mctx.fillStyle = "#fff";
      mctx.fill(buildPath(n.path), n.fillRule);
      soft = mctx.getImageData(0, 0, r.w, r.h).data;
    }
    const target = this.target(dev, r);
    const gradDensity = flat && spec.gradient ? true : false;
    const origin = applyMat(dev.base, { x: spec.offset[0], y: spec.offset[1] });
    const binaryRound = mode === "mono" && p.type === "tone" && spec.dot === "round"
      ? makeBinaryRoundToneSampler(spec, cellPx, 0.5 - origin.x, 0.5 - origin.y, (x, y) => target.toMm(x - r.x, y - r.y))
      : undefined;
    const sampler = binaryRound ? (x: number, y: number) => binaryRound(x + r.x, y + r.y) : makeToneSampler(spec, target, densityFn);
    const alphaSampler = alphaFn ? makeToneSampler({ ...spec, angle: 0, seed: 11, grain: 0.15 }, target, alphaFn) : null;
    const ss = mode === "mono" ? 1 : 2;
    const tc = grayize(color, mode);
    const off = createCanvas(r.w, r.h);
    const octx = off.getContext("2d");
    const id = octx.createImageData(r.w, r.h);
    const d = id.data;
    const R8 = Math.round(tc.r * 255);
    const G8 = Math.round(tc.g * 255);
    const B8 = Math.round(tc.b * 255);
    const isScreenFill = p.type !== "tone";
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < r.w; x++) {
        let cov = 0;
        if (gradDensity) {
          const [mx, my] = target.toMm(x, y);
          const dd = spec.gradient ? gradientDensityAt(spec, mx, my) : spec.density;
          cov = dd;
        } else if (ss === 1) cov = sampler(x, y);
        else {
          for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) cov += sampler(x + (sx + 0.5) / ss - 0.5, y + (sy + 0.5) / ss - 0.5);
          cov /= ss * ss;
        }
        if (soft) cov *= Math.max(0, Math.min(1, (soft[(y * r.w + x) * 4 + 3] / 255 - 0.5) * 2.2 + 0.5));
        const i = (y * r.w + x) * 4;
        if (isScreenFill) {
          // opaque: ink where covered, paper otherwise (translucent areas keep what is below)
          d[i] = d[i + 1] = d[i + 2] = cov > 0.5 ? 0 : 255;
          d[i + 3] = alphaSampler && alphaSampler(x, y) <= 0.5 ? 0 : 255;
        } else {
          d[i] = R8;
          d[i + 1] = G8;
          d[i + 2] = B8;
          d[i + 3] = Math.round(cov * 255 * tc.a);
        }
      }
    }
    octx.putImageData(id, 0, 0);
    setDeviceM(dev);
    blit(dev, off, r.x, r.y);
    ctx.restore();
    off.width = off.height = 1;
  }

  private async drawImage(dev: Dev, n: ImageNode, m: Matrix): Promise<void> {
    const ctx = dev.ctx;
    const bounds = nodeBounds(n, m);
    const pad = n.shadow ? Math.ceil((Math.abs(n.shadow.dx) + Math.abs(n.shadow.dy) + n.shadow.blur * 2) * dev.scale) + 4 : 2;
    if (!bounds || !intersectsViewport(dev, { x: bounds.x - pad, y: bounds.y - pad, w: bounds.w + 2 * pad, h: bounds.h + 2 * pad })) return;
    const mm = matMul(m, n.transform ?? [1, 0, 0, 1, 0, 0]);
    const scX = Math.hypot(mm[0], mm[1]);
    const scY = Math.hypot(mm[2], mm[3]);
    const outW = n.dest.w * scX;
    const outH = n.dest.h * scY;
    if (outW < 1 || outH < 1) return;
    const manga = n.filters.some((f) => f.name === "manga");
    const outputMmPerPx = 1 / Math.max(1e-9, Math.min(scX, scY));
    const outputFilters = manga ? mangaOutputFilters(n.filters, outputMmPerPx) : n.filters;
    const boostWanted = manga ? mangaResolutionBoost(outputFilters, outputMmPerPx) : 1;
    const boost = manga ? mangaTempScale(outW, outH, boostWanted, dev.opts.maxPixels) : 1;
    const pix0 = await dev.opts.assets.pixels(
      n.assetKey,
      manga ? outW * boost : Math.min(outW, n.sourceRect.w * 4),
      manga ? outH * boost : Math.min(outH, n.sourceRect.h * 4),
      n.sourceRect,
    );
    if (!pix0) return;
    const assetInfo = dev.opts.assets.get(n.assetKey);
    const sr = n.sourceRect;
    const extractedRect = assetInfo
      ? (() => {
          const left = Math.max(0, Math.round(sr.x));
          const top = Math.max(0, Math.round(sr.y));
          return {
            x: left,
            y: top,
            w: Math.max(1, Math.min(Math.max(1, Math.round(sr.w)), assetInfo.width - left)),
            h: Math.max(1, Math.min(Math.max(1, Math.round(sr.h)), assetInfo.height - top)),
          };
        })()
      : sr;
    const filterImage = { sourceRect: extractedRect, regions: n.regions ?? assetInfo?.regions };
    const filterMmPerPx = n.dest.w / pix0.width;
    const mono = dev.opts.colorMode === "mono";
    const lastFilter = outputFilters[outputFilters.length - 1];
    const hasMangaGrain = lastFilter?.name === "manga" && Number(lastFilter.opts?.grain ?? lastFilter.args[7] ?? 0) > 0;
    const deferMangaScreen =
      manga &&
      boost < 1 &&
      lastFilter?.name === "manga" &&
      !hasMangaGrain &&
      !n.shadow &&
      !n.outline?.length;
    if (deferMangaScreen) {
      const b = nodeBounds({ ...n, outline: undefined }, m);
      const r = b ? clampRect(b, dev.W, dev.H) : null;
      if (!r) return;
      const bx0 = Math.max(r.x, dev.offsetX);
      const by0 = Math.max(r.y, dev.offsetY);
      const bx1 = Math.min(r.x + r.w, dev.offsetX + ctx.canvas.width);
      const by1 = Math.min(r.y + r.h, dev.offsetY + ctx.canvas.height);
      if (bx1 <= bx0 || by1 <= by0) return;
      const bandR = { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 };
      const cacheKey = `${pix0.width}x${pix0.height}|${filterMmPerPx}|${outputMmPerPx}|${extractedRect.x},${extractedRect.y},${extractedRect.w},${extractedRect.h}`;
      let field = this.mangaFieldCache.get(n)?.key === cacheKey ? this.mangaFieldCache.get(n)!.field : undefined;
      if (!field) {
        const pre = outputFilters.length > 1
          ? await applyFilters(pix0, mangaOutputFilters(outputFilters.slice(0, -1), filterMmPerPx), filterMmPerPx, filterImage)
          : pix0;
        field = computeMangaDensityField(pre, outputFilters[outputFilters.length - 1], filterMmPerPx, filterImage);
        this.mangaFieldCache.set(n, { key: cacheKey, field });
      }
      const k: Matrix = matMul(mm, [n.dest.w / field.width, 0, 0, n.dest.h / field.height, n.dest.x, n.dest.y]);
      const invK = invert(k);
      const off = createCanvas(bandR.w, bandR.h);
      const octx = off.getContext("2d");
      const od = octx.createImageData(bandR.w, bandR.h);
      const dd = od.data;
      let curDensity = 0;
      let curGradient = false;
      const screenLpi = (25.4 / field.lpi) / outputMmPerPx < 4 ? Math.min(field.lpi, 25.4 / (outputMmPerPx * 4)) : field.lpi;
      const sampler = makeToneSampler(
        { density: 0, lpi: screenLpi, angle: field.angle, dot: "round", grain: 0.08, invert: false, offset: [0, 0], seed: field.seed },
        this.target(dev, bandR),
        () => curDensity,
        field.gradientPixels ? () => curGradient : undefined,
      );
      for (let y = 0; y < bandR.h; y++) {
        const py = bandR.y + y + 0.5;
        for (let x = 0; x < bandR.w; x++) {
          const px = bandR.x + x + 0.5;
          const fx = invK[0] * px + invK[2] * py + invK[4];
          const fy = invK[1] * px + invK[3] * py + invK[5];
          if (fx < 0 || fy < 0 || fx >= field.width || fy >= field.height) continue;
          const idx = Math.floor(fy) * field.width + Math.floor(fx);
          const a = field.alpha[idx];
          if (a === 0) continue;
          const d = field.density[idx];
          let ink: boolean;
          if (d <= 0) ink = false;
          else if (d >= 1) ink = true;
          else {
            curDensity = d;
            curGradient = field.gradientPixels ? field.gradientPixels[idx] === 1 : false;
            ink = sampler(x, y) > 0.5;
          }
          const j = (y * bandR.w + x) * 4;
          const v = ink ? 0 : 255;
          dd[j] = dd[j + 1] = dd[j + 2] = v;
          dd[j + 3] = mono ? (a > 127 ? 255 : 0) : a;
        }
      }
      octx.putImageData(od, 0, 0);
      ctx.save();
      setDeviceM(dev);
      blit(dev, off, bandR.x, bandR.y);
      ctx.restore();
      off.width = off.height = 1;
      return;
    }
    const renderFilters = manga ? mangaOutputFilters(outputFilters, filterMmPerPx) : outputFilters;
    const pix = renderFilters.length ? await applyFilters(pix0, renderFilters, filterMmPerPx, filterImage) : pix0;
    const tmp = createCanvas(pix.width, pix.height);
    const tctx = tmp.getContext("2d");
    const id = tctx.createImageData(pix.width, pix.height);
    id.data.set(pix.data);
    tctx.putImageData(id, 0, 0);
    const k: Matrix = matMul(mm, [n.dest.w / pix.width, 0, 0, n.dest.h / pix.height, n.dest.x, n.dest.y]);
    const lineartLike = n.lineart || (n.filters.length > 0 && n.filters[n.filters.length - 1].name === "manga");
    const b = nodeBounds({ ...n, outline: undefined }, m);
    const r = b ? clampRect(b, dev.W, dev.H) : null;
    if (!r) return;
    // outlines: exact dilation of the alpha silhouette (distance transform)
    if (n.shadow) {
      // the silhouette in the shadow colour, offset and blurred; screened in 1-bit output
      const sh = n.shadow;
      const pad = Math.ceil((Math.abs(sh.dx) + Math.abs(sh.dy) + sh.blur * 2) * dev.scale) + 4;
      const rr = clampRect({ x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad }, dev.W, dev.H);
      if (rr) {
        const sc = createCanvas(rr.w, rr.h);
        const sctx = sc.getContext("2d");
        if (sh.blur > 0) sctx.filter = `blur(${(sh.blur * dev.scale) / 2}px)`;
        const offPx = applyMat(dev.base, { x: sh.dx, y: sh.dy });
        const o0 = applyMat(dev.base, { x: 0, y: 0 });
        setM(sctx, matMul([1, 0, 0, 1, -rr.x + offPx.x - o0.x, -rr.y + offPx.y - o0.y], k));
        sctx.drawImage(tmp, 0, 0);
        sctx.filter = "none";
        sctx.setTransform(1, 0, 0, 1, 0, 0);
        sctx.globalCompositeOperation = "source-in";
        const c = grayize(sh.color, dev.opts.colorMode);
        sctx.fillStyle = cssColor({ ...c, a: 1 });
        sctx.fillRect(0, 0, rr.w, rr.h);
        if (mono) {
          const id = sctx.getImageData(0, 0, rr.w, rr.h);
          const dd = id.data;
          const dens = (1 - (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b)) * c.a;
          const sampler = makeToneSampler({ density: 0, lpi: dev.opts.monoLpi, angle: Math.PI / 4, dot: "round", grain: 0.08, invert: false, offset: [0, 0], seed: 9 }, this.target(dev, rr), (xm, ym) => {
            const q = applyMat(matMul([1, 0, 0, 1, -rr.x, -rr.y], dev.base), { x: xm, y: ym });
            const i = (Math.min(rr.h - 1, Math.max(0, Math.floor(q.y))) * rr.w + Math.min(rr.w - 1, Math.max(0, Math.floor(q.x)))) * 4 + 3;
            return (dd[i] / 255) * dens;
          });
          for (let y = 0; y < rr.h; y++) for (let x = 0; x < rr.w; x++) {
            const i = (y * rr.w + x) * 4;
            dd[i] = dd[i + 1] = dd[i + 2] = 0;
            dd[i + 3] = dd[i + 3] > 0 && sampler(x, y) ? 255 : 0;
          }
          sctx.putImageData(id, 0, 0);
        }
        ctx.save();
        setDeviceM(dev);
        ctx.globalAlpha = mono ? 1 : c.a;
        blit(dev, sc, rr.x, rr.y);
        ctx.restore();
      }
    }
    if (n.outline?.length) {
      const maxR = Math.max(...n.outline.map((o) => o.w)) * dev.scale;
      const pad = Math.ceil(maxR) + 2;
      const rr = clampRect({ x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad }, dev.W, dev.H)!;
      const mc = createCanvas(rr.w, rr.h);
      const mctx = mc.getContext("2d");
      setM(mctx, matMul([1, 0, 0, 1, -rr.x, -rr.y], k));
      mctx.drawImage(tmp, 0, 0);
      const md = mctx.getImageData(0, 0, rr.w, rr.h).data;
      const mask = new Uint8Array(rr.w * rr.h);
      const thr = Math.round((n.outline[0].threshold ?? 0.5) * 255);
      for (let i = 0; i < mask.length; i++) mask[i] = md[i * 4 + 3] > thr ? 1 : 0;
      const dist = distanceSquared(mask, rr.w, rr.h);
      // miter: square corners by measuring the Chebyshev distance instead of the Euclidean one
      const cheb = n.outline.some((o) => o.join === "miter") ? chebyshev(mask, rr.w, rr.h) : null;
      for (const o of n.outline) {
        const rad = o.w * dev.scale;
        const oc = createCanvas(rr.w, rr.h);
        const octx2 = oc.getContext("2d");
        const od = octx2.createImageData(rr.w, rr.h);
        const c = grayize(o.color, dev.opts.colorMode);
        const R8 = Math.round(c.r * 255);
        const G8 = Math.round(c.g * 255);
        const B8 = Math.round(c.b * 255);
        for (let i = 0; i < mask.length; i++) {
          const dd = o.join === "miter" && cheb ? cheb[i] : Math.sqrt(dist[i]);
          const a = mono ? (dd <= rad ? 1 : 0) : Math.max(0, Math.min(1, rad + 0.5 - dd));
          if (a <= 0) continue;
          od.data[i * 4] = R8;
          od.data[i * 4 + 1] = G8;
          od.data[i * 4 + 2] = B8;
          od.data[i * 4 + 3] = Math.round(a * 255 * c.a);
        }
        octx2.putImageData(od, 0, 0);
        ctx.save();
        setDeviceM(dev);
        blit(dev, oc, rr.x, rr.y);
        ctx.restore();
      }
    }
    if (!mono && dev.opts.colorMode !== "gray") {
      ctx.save();
      setDeviceM(dev, k);
      ctx.imageSmoothingEnabled = n.smoothing !== "none";
      ctx.imageSmoothingQuality = n.smoothing === "high" ? "high" : "medium";
      ctx.drawImage(tmp, 0, 0);
      ctx.restore();
      return;
    }
    // gray/mono: draw into device-aligned offscreen, then convert
    const off = createCanvas(r.w, r.h);
    const octx = off.getContext("2d");
    setM(octx, matMul([1, 0, 0, 1, -r.x, -r.y], k));
    octx.imageSmoothingEnabled = n.smoothing !== "none";
    octx.imageSmoothingQuality = "high";
    octx.drawImage(tmp, 0, 0);
    const od = octx.getImageData(0, 0, r.w, r.h);
    const dd = od.data;
    const inkMask = mono && !lineartLike && dev.opts.monoImages !== "dither" ? imageInkMask(dd, r.w, r.h, dev.opts.dpi, dev.opts.toneCurve) : null;
    let curDensity = 0;
    // density map for edge-aware screening
    const dens = new Float32Array(r.w * r.h);
    for (let i = 0; i < r.w * r.h; i++) {
      const lin0 = 0.2126 * srgbToLinear(dd[i * 4] / 255) + 0.7152 * srgbToLinear(dd[i * 4 + 1] / 255) + 0.0722 * srgbToLinear(dd[i * 4 + 2] / 255);
      dens[i] = 1 - (dev.opts.toneCurve === "perceptual" ? linearToSrgb(lin0) : lin0);
    }
    // error diffusion instead of a dot screen (output.mono.images: dither)
    const dither = mono && dev.opts.monoImages === "dither" && !lineartLike ? new Float32Array(r.w * r.h) : null;
    if (dither) for (let i = 0; i < r.w * r.h; i++) dither[i] = dens[i];
    const sampler = mono ? makeToneSampler({ density: 0, lpi: dev.opts.imageLpi ?? (n.monoLpi || dev.opts.monoLpi), angle: Math.PI / 4, dot: "round", grain: 0.08, invert: false, offset: [0, 0], seed: 11 }, this.target(dev, r), () => curDensity) : null;
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < r.w; x++) {
        const i = (y * r.w + x) * 4;
        const a = dd[i + 3];
        if (a === 0) continue;
        const lin = 0.2126 * srgbToLinear(dd[i] / 255) + 0.7152 * srgbToLinear(dd[i + 1] / 255) + 0.0722 * srgbToLinear(dd[i + 2] / 255);
        if (!mono) {
          const g = Math.round(linearToSrgb(lin) * 255);
          dd[i] = dd[i + 1] = dd[i + 2] = g;
          continue;
        }
        let ink: boolean;
        if (dither) {
          const i0 = y * r.w + x;
          const v = dither[i0];
          ink = v >= 0.5;
          const e = v - (ink ? 1 : 0);
          if (x + 1 < r.w) dither[i0 + 1] += (e * 7) / 16;
          if (y + 1 < r.h) {
            if (x > 0) dither[i0 + r.w - 1] += (e * 3) / 16;
            dither[i0 + r.w] += (e * 5) / 16;
            if (x + 1 < r.w) dither[i0 + r.w + 1] += e / 16;
          }
        } else if (lineartLike) ink = linearToSrgb(lin) < 0.5;
        else {
          const de = dens[y * r.w + x];
          let lo = de;
          let hi = de;
          for (let oy = -2; oy <= 2; oy += 2)
            for (let ox = -2; ox <= 2; ox += 2) {
              const xx = Math.min(r.w - 1, Math.max(0, x + ox));
              const yy = Math.min(r.h - 1, Math.max(0, y + oy));
              const v = dens[yy * r.w + xx];
              if (v < lo) lo = v;
              if (v > hi) hi = v;
            }
          curDensity = de;
          const ridge = inkMask![y * r.w + x];
          if (hi - lo > 0.55) ink = linearToSrgb(lin) < 0.5;
          else ink = de > 0.88 ? true : de < 0.08 ? false : ridge === 1 ? true : ridge === 2 ? false : sampler!(x, y) === 1;
        }
        dd[i] = dd[i + 1] = dd[i + 2] = ink ? 0 : 255;
        dd[i + 3] = a > 127 ? 255 : 0;
      }
    }
    octx.putImageData(od, 0, 0);
    ctx.save();
    setDeviceM(dev);
    blit(dev, off, r.x, r.y);
    ctx.restore();
  }
}

function gradientDensityAt(spec: ToneSpec, x: number, y: number): number {
  return spec.gradient ? gradientDensityImport(spec.gradient, x, y) : spec.density;
}

import { gradientDensity as gradientDensityImport } from "./screen.js";

function invert(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-12;
  const a = m[3] / det;
  const b = -m[1] / det;
  const c = -m[2] / det;
  const d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}


/** chessboard distance to the nearest set pixel (two-pass), for square outline corners */
function chebyshev(mask: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e9;
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 0 : INF;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + 1);
      if (y > 0) {
        v = Math.min(v, d[i - w] + 1);
        if (x > 0) v = Math.min(v, d[i - w - 1] + 1);
        if (x + 1 < w) v = Math.min(v, d[i - w + 1] + 1);
      }
      d[i] = v;
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      let v = d[i];
      if (x + 1 < w) v = Math.min(v, d[i + 1] + 1);
      if (y + 1 < h) {
        v = Math.min(v, d[i + w] + 1);
        if (x + 1 < w) v = Math.min(v, d[i + w + 1] + 1);
        if (x > 0) v = Math.min(v, d[i + w - 1] + 1);
      }
      d[i] = v;
    }
  return d;
}
