import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { render } from "../src/api.js";
import { applyFilters, betaGradient, mangaOutputFilters, mangaTempScale, parseFilter } from "../src/render/filters.js";
import { Document } from "../src/schema/schema.js";
import type { ImageFilter } from "../src/render/ir.js";
import type { Node } from "../src/render/ir.js";

function sourcePixels() {
  const width = 120;
  const height = 80;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 128;
    data[i * 4 + 3] = 255;
  }
  const black = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
  };
  black(5, 10, 39, 69); // wider than betaMinSize: large beta
  black(70, 5, 73, 74); // narrow dark stroke
  return { data, width, height };
}

const mangaOpts = { betaMinSize: 1, tones: [0.2], lpi: 30, cut: 0.4, grain: 0.3, seed: 9 };
const mangaFilter: ImageFilter = { name: "manga", args: [], opts: mangaOpts };

describe("manga finish filter", () => {
  it("accepts paper region names, rectangles, polygons, and a paper cutoff in the schema", () => {
    const finish = { style: "manga", paper: ["face", [1, 2, 3, 4], [[1, 1], [5, 1], [3, 5]]], paperCutoff: 0.15 };
    const doc = { mangacli: 1, page: { finish }, pages: [{ panels: [] }] };
    expect(Document.safeParse(doc).success).toBe(true);
    expect(Document.safeParse({ ...doc, page: { finish: { style: "manga", paper: 0.15 } } }).success).toBe(false);
  });

  it.each([false, true])("preserves bright iris details with paper=%s", async (withPaper) => {
    const width = 96;
    const height = 96;
    const center = 48;
    const radius = 30;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    const set = (x: number, y: number, value: number) => {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = value;
    };
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const distance = Math.hypot(x - center, y - center);
      if (distance <= radius) set(x, y, 8);
      if (distance >= 14 && distance < 16) set(x, y, 140);
    }
    for (let y = center - 1; y <= center + 1; y++) for (let x = center - 1; x <= center + 1; x++) set(x, y, 242);
    const opts = { betaMinSize: 6, paperCutoff: 0.15, lpi: 30, seed: 9, ...(withPaper ? { paper: [[18, 18, 60, 60]] } : {}) };
    const out = await applyFilters(
      { data, width, height },
      [{ name: "manga", args: [], opts }],
      0.05,
    );
    const valueAt = (x: number, y: number) => out.data[(y * width + x) * 4];
    for (let y = center - 1; y <= center + 1; y++) for (let x = center - 1; x <= center + 1; x++) {
      expect(valueAt(x, y)).toBe(255);
    }
    let ringPixels = 0;
    let ringNotBlack = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const distance = Math.hypot(x - center, y - center);
      if (distance < 14 || distance >= 16) continue;
      ringPixels++;
      if (valueAt(x, y) !== 0) ringNotBlack++;
    }
    expect(ringNotBlack / ringPixels).toBeGreaterThanOrEqual(0.6);
    for (const [dx, dy] of [[29, 0], [-29, 0], [0, 29], [0, -29], [21, 21], [-21, 21], [21, -21], [-21, -21]]) {
      expect(valueAt(center + dx, center + dy)).toBe(0);
    }
  });

  it.each([false, true])("keeps ink-dark iris rings black with paper=%s", async (withPaper) => {
    const width = 96;
    const height = 96;
    const center = 48;
    const radius = 30;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    const set = (x: number, y: number, value: number) => {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = value;
    };
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const distance = Math.hypot(x - center, y - center);
      if (distance <= radius) set(x, y, 8);
      if (distance >= 14 && distance < 16) set(x, y, 51);
    }
    const opts = { betaMinSize: 6, paperCutoff: 0.15, lpi: 30, seed: 9, ...(withPaper ? { paper: [[18, 18, 60, 60]] } : {}) };
    const out = await applyFilters(
      { data, width, height },
      [{ name: "manga", args: [], opts }],
      0.05,
    );
    const valueAt = (x: number, y: number) => out.data[(y * width + x) * 4];
    let ringPixels = 0;
    let ringBlack = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const distance = Math.hypot(x - center, y - center);
      if (distance < 14 || distance >= 16) continue;
      ringPixels++;
      if (valueAt(x, y) === 0) ringBlack++;
    }
    expect(ringBlack / ringPixels).toBeGreaterThanOrEqual(0.9);
  });

  it("papers light shading and parallel hatches inside named, rectangular, and polygon regions only", async () => {
    const width = 64;
    const height = 64;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let y = 8; y < 56; y++) for (let x = 8; x < 56; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 180;
    }
    for (let y = 10; y < 54; y += 4) for (let x = 10; x < 54; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 128;
    }
    const source = { data, width, height };
    const context = { sourceRect: { x: 0, y: 0, w: width, h: height }, regions: { face: [8, 8, 48, 48] as [number, number, number, number] } };
    const unpapered = await applyFilters(source, [{ name: "manga", args: [], opts: { paperCutoff: 0.15, lpi: 30 } }], 0.05, context);
    for (const paper of [["face"], [[8, 8, 48, 48]], [[[8, 8], [56, 8], [56, 56], [8, 56]]]]) {
      const out = await applyFilters(source, [{ name: "manga", args: [], opts: { paper, paperCutoff: 0.15, lpi: 30 } }], 0.05, context);
      for (let y = 16; y < 48; y++) for (let x = 16; x < 48; x++) expect(out.data[(y * width + x) * 4]).toBe(255);
      for (let y = 0; y < 6; y++) for (let x = 0; x < width; x++) expect(out.data[(y * width + x) * 4]).toBe(unpapered.data[(y * width + x) * 4]);
    }
    const missing = await applyFilters(source, [{ name: "manga", args: [], opts: { paper: ["missing"], paperCutoff: 0.15, lpi: 30 } }], 0.05, context);
    expect(missing.data).toEqual(unpapered.data);
  });

  it("keeps dark shading inside paper unchanged while clearing light shading", async () => {
    const width = 96;
    const height = 64;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const value = x < 48 ? 77 : 204;
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
    const source = { data, width, height };
    const opts = { paperCutoff: 0.15, lpi: 30, tones: [0.2, 0.7], seed: 9 };
    const [unpapered, papered] = await Promise.all([
      applyFilters(source, [{ name: "manga", args: [], opts }], 0.05),
      applyFilters(source, [{ name: "manga", args: [], opts: { ...opts, paper: [[8, 8, 80, 48]] } }], 0.05),
    ]);
    for (let y = 18; y < 46; y++) {
      for (let x = 16; x < 36; x++) {
        const i = (y * width + x) * 4;
        expect(papered.data.slice(i, i + 4)).toEqual(unpapered.data.slice(i, i + 4));
      }
      for (let x = 61; x < 82; x++) expect(papered.data[(y * width + x) * 4]).toBe(255);
    }
  });

  it("keeps true ink and connected grey line growth inside paper while clearing unrelated strokes", async () => {
    const width = 80;
    const height = 48;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    const set = (x: number, y: number, value: number) => {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = value;
    };
    for (let x = 5; x < 75; x++) set(x, 12, 128);
    for (let x = 8; x < 28; x++) set(x, 28, 0);
    for (let x = 28; x < 52; x++) set(x, 28, 194);
    for (let x = 52; x < 72; x++) set(x, 28, 0);
    for (let y = 33; y <= 43; y++) for (let x = 35; x <= 45; x++) {
      if (((x - 40) / 5) ** 2 + ((y - 38) / 5) ** 2 <= 1) set(x, y, 0);
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { paper: [[0, 0, width, height]], paperCutoff: 0.15, lpi: 30 } }], 0.05);
    for (let x = 5; x < 75; x++) expect(out.data[(12 * width + x) * 4]).toBe(255);
    for (let x = 8; x < 72; x++) expect(out.data[(28 * width + x) * 4]).toBe(0);
    for (let y = 33; y <= 43; y++) for (let x = 35; x <= 45; x++) {
      if (((x - 40) / 5) ** 2 + ((y - 38) / 5) ** 2 <= 1) expect(out.data[(y * width + x) * 4]).toBe(0);
    }
  });

  it("continues paper promotion from true ink just outside the paper region", async () => {
    const width = 80;
    const height = 40;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let x = 10; x < 30; x++) {
      const i = (20 * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    for (let x = 30; x < 65; x++) {
      const i = (20 * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 165;
    }
    const out = await applyFilters(
      { data, width, height },
      [{ name: "manga", args: [], opts: { paper: [[30, 10, 40, 20]], paperCutoff: 0.15, lpi: 30 } }],
      0.05,
    );
    for (let x = 10; x < 65; x++) expect(out.data[(20 * width + x) * 4]).toBe(0);
  });

  it("keeps a grey paper line connected to a sub-beta dark bar", async () => {
    const width = 112;
    const height = 64;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let y = 27; y <= 36; y++) for (let x = 20; x < 40; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    for (let x = 40; x < 104; x++) {
      const i = (31 * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 166;
    }
    const out = await applyFilters(
      { data, width, height },
      [{ name: "manga", args: [], opts: { betaMinSize: 6, paper: [[40, 8, 64, 48]], paperCutoff: 0.15, lpi: 30 } }],
      0.05,
    );
    for (let x = 40; x < 104; x++) expect(out.data[(31 * width + x) * 4], `x=${x}`).toBe(0);
  });

  it("traverses an inactive shadow to promote a grey line on active skin", async () => {
    const width = 120;
    const height = 64;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const value = x < 75 ? 102 : 230;
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
    for (let y = 27; y <= 33; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 230;
    }
    for (let x = 8; x < 21; x++) {
      const i = (30 * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    for (let x = 21; x < 109; x++) {
      const i = (30 * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 166;
    }
    const out = await applyFilters(
      { data, width, height },
      [{ name: "manga", args: [], opts: { paper: [[0, 0, width, height]], paperCutoff: 0.15, lpi: 30 } }],
      0.05,
    );
    for (let x = 92; x < 109; x++) expect(out.data[(30 * width + x) * 4]).toBe(0);
  });

  it("clears a uniform threshold-luminance field consistently across columns", async () => {
    const width = 160;
    const height = 64;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 153;
      data[i * 4 + 3] = 255;
    }
    const out = await applyFilters(
      { data, width, height },
      [{ name: "manga", args: [], opts: { paper: [[0, 0, width, height]], paperCutoff: 0.15, lpi: 30 } }],
      0.05,
    );
    for (let i = 0; i < width * height; i++) expect(out.data[i * 4]).toBe(255);
  });

  it("lets keepBeta regions preserve ink where they overlap paper regions", async () => {
    const width = 48;
    const height = 48;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let y = 10; y < 38; y++) for (let x = 10; x < 38; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    const out = await applyFilters(
      { data, width, height },
      [{ name: "manga", args: [], opts: { paper: [[8, 8, 32, 32]], keepBeta: [[8, 8, 32, 32]], betaMinSize: 1, lpi: 30 } }],
      0.05,
    );
    expect(out.data[(24 * width + 24) * 4]).toBe(0);
  });

  it("papers isolated small true-ink dots in grey shade but keeps larger connected ink", async () => {
    const width = 48;
    const height = 36;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 180;
      data[i * 4 + 3] = 255;
    }
    const setBlack = (x: number, y: number) => {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    };
    setBlack(20, 12);
    for (let x = 4; x < 44; x++) setBlack(x, 26);
    setBlack(4, 25);
    const out = await applyFilters(
      { data, width, height },
      [{ name: "manga", args: [], opts: { paper: [[0, 0, width, height]], paperCutoff: 0.15, lpi: 30 } }],
      0.05,
    );
    expect(out.data[(12 * width + 20) * 4]).toBe(255);
    expect(out.data[(25 * width + 4) * 4]).toBe(0);
    for (let x = 4; x < 44; x++) expect(out.data[(26 * width + x) * 4]).toBe(0);
  });

  it("keeps a 10 mm dark mass tonal inside paper as it is without paper", async () => {
    const width = 160;
    const height = 160;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let y = 30; y < 130; y++) for (let x = 30; x < 130; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    const source = { data, width, height };
    const opts = { betaMinSize: 6, paperCutoff: 0.15, lpi: 30, tones: [0.3], seed: 9 };
    const [unpapered, papered] = await Promise.all([
      applyFilters(source, [{ name: "manga", args: [], opts }], 0.1),
      applyFilters(source, [{ name: "manga", args: [], opts: { ...opts, paper: [[20, 20, 120, 120]] } }], 0.1),
    ]);
    let black = 0;
    let white = 0;
    for (let y = 50; y < 110; y++) for (let x = 50; x < 110; x++) {
      const i = (y * width + x) * 4;
      expect(papered.data[i]).toBe(unpapered.data[i]);
      if (papered.data[i] === 0) black++;
      else if (papered.data[i] === 255) white++;
    }
    expect(black).toBeGreaterThan(0);
    expect(white).toBeGreaterThan(0);
  });

  it("parses string and object filter forms", () => {
    expect(parseFilter("manga")).toEqual({ name: "manga", args: [] });
    expect(parseFilter({ manga: { tones: [0.1, 0.2, 0.3], lpi: 60 } })).toEqual({ name: "manga", args: [], opts: { tones: [0.1, 0.2, 0.3], lpi: 60 } });
  });

  it("outputs only black and white, tones large beta, and keeps a small dark stroke black", async () => {
    const out = await applyFilters(sourcePixels(), [mangaFilter], 0.05);
    for (let i = 0; i < out.data.length; i += 4) expect(out.data[i] === 0 || out.data[i] === 255).toBe(true);
    let black = 0;
    let white = 0;
    for (let y = 20; y <= 50; y++) for (let x = 10; x <= 30; x++) {
      const v = out.data[(y * out.width + x) * 4];
      if (v === 0) black++;
      else white++;
    }
    expect(black).toBeGreaterThan(0);
    expect(white).toBeGreaterThan(0);
    for (let y = 20; y <= 50; y++) for (const x of [71, 72]) expect(out.data[(y * out.width + x) * 4]).toBe(0);
  });

  it("tones a whole accepted beta shape rather than only its deep core", async () => {
    const out = await applyFilters(sourcePixels(), [mangaFilter], 0.05);
    // betaMinSize is 20 px here and the black rectangle starts at x=5. With only
    // the opened deep core toned, x=12–13 is still solid black; whole-shape
    // replacement leaves only the thinner ink rim black and uses tone there.
    let paper = false;
    for (let y = 30; y <= 50; y++) for (const x of [12, 13]) if (out.data[(y * out.width + x) * 4] === 255) paper = true;
    expect(paper).toBe(true);
  });

  it("keeps a small black pupil inside a white disc in a larger beta mass", async () => {
    const width = 400;
    const height = 320;
    const cx = 200;
    const cy = 160;
    const rx = 20;
    const ry = 30;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const whiteDisc = Math.hypot(x - cx, y - cy) < 100;
      const ex = (x - cx) / rx;
      const ey = (y - cy) / ry;
      const pupil = ex * ex + ey * ey <= 1;
      const shade = pupil ? 0 : whiteDisc ? 255 : 0;
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = shade;
      data[i + 3] = 255;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { lpi: 30, tones: [0.7] } }], 0.127);
    for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++) {
      const ex = (x - cx) / rx;
      const ey = (y - cy) / ry;
      if (ex * ex + ey * ey <= 1) expect(out.data[(y * width + x) * 4]).toBe(0);
    }
  });

  it("keeps large beta solid black inside keepBeta regions and rects", async () => {
    const context = { sourceRect: { x: 0, y: 0, w: 120, h: 80 }, regions: { hair: [5, 10, 35, 60] as [number, number, number, number] } };
    for (const keepBeta of ["hair", ["hair"], [[5, 10, 35, 60]]]) {
      const out = await applyFilters(sourcePixels(), [{ ...mangaFilter, opts: { ...mangaOpts, keepBeta } }], 0.05, context);
      for (let y = 20; y <= 50; y++) for (let x = 10; x <= 30; x++) expect(out.data[(y * out.width + x) * 4]).toBe(0);
    }
  });

  it("keeps a triangular beta region black and tones pixels outside it", async () => {
    const px = sourcePixels();
    for (let y = 5; y < 75; y++) for (let x = 5; x < 115; x++) {
      const i = (y * px.width + x) * 4;
      px.data[i] = px.data[i + 1] = px.data[i + 2] = 0;
    }
    const opts = { betaMinSize: 1, lpi: 30, keepBeta: [[[5, 10], [20, 10], [5, 35]]] };
    const context = { sourceRect: { x: 0, y: 0, w: 60, h: 40 } };
    const kept = await applyFilters(px, [{ name: "manga", args: [], opts }], 0.05, context);
    expect(kept.data[(30 * px.width + 15) * 4]).toBe(0);
    let outsidePaper = 0;
    for (let y = 20; y < 60; y++) for (let x = 70; x < 110; x++) if (kept.data[(y * px.width + x) * 4] === 255) outsidePaper++;
    expect(outsidePaper).toBeGreaterThan(0);
  });

  it("keeps the dark-grey part of a beta mass solid without inking the rest of the keep rectangle", async () => {
    const px = sourcePixels();
    for (let y = 10; y < 70; y++) for (let x = 25; x < 50; x++) {
      const i = (y * px.width + x) * 4;
      px.data[i] = px.data[i + 1] = px.data[i + 2] = 60;
    }
    const opts = { betaMinSize: 1, lpi: 30 };
    const filter: ImageFilter = { name: "manga", args: [], opts };
    const screened = await applyFilters(px, [filter], 0.05);
    const kept = await applyFilters(px, [{ ...filter, opts: { ...opts, keepBeta: [[10, 15, 55, 50]] } }], 0.05);
    const strip = (out: typeof kept, x: number) => new Set(Array.from({ length: 40 }, (_, y) => out.data[((y + 20) * px.width + x) * 4]));
    expect(strip(screened, 35)).toEqual(new Set([0, 255]));
    expect(strip(kept, 35)).toEqual(new Set([0]));
    expect(strip(kept, 58)).toEqual(new Set([0, 255]));
  });

  it("lowers the effective lpi instead of producing unresolvable dots at low output resolution", () => {
    const filter: ImageFilter = { name: "manga", args: [], opts: { lpi: 60 } };
    const adapted = mangaOutputFilters([filter], 25.4 / 96);
    expect(adapted[0]).not.toBe(filter);
    expect(adapted[0].opts?.lpi).toBeCloseTo((25.4 / (25.4 / 96)) / 4, 6);
    expect(filter.opts?.lpi).toBe(60);
    expect(mangaOutputFilters([filter], 0.01)[0]).toBe(filter);
    expect(mangaOutputFilters([filter], 25.4 / 360)[0]).toBe(filter);
    const outputMm = 25.4 / 600;
    const output = mangaOutputFilters([{ ...filter, opts: { lpi: 150 } }], outputMm);
    expect(output[0].opts?.lpi).toBe(150);
    const constrained = mangaOutputFilters(output, outputMm / 0.5);
    expect(constrained[0].opts?.lpi).toBeCloseTo(150 / 2, 6);
  });

  it("caps the temporary manga image within the shared pixel budget", () => {
    expect(mangaTempScale(1000, 1000, 2, 200_000_000)).toBe(2);
    const scale = mangaTempScale(1000, 1000, 10, 200_000_000);
    expect(scale).toBeCloseTo(2.5, 6);
    expect(1000 * 1000 * scale * scale).toBeLessThanOrEqual(6_250_000);
    expect(mangaTempScale(1000, 1000, 100, Number.MAX_SAFE_INTEGER)).toBeCloseTo(4, 6);
  });

  it("classifies beta by thickness rather than image-edge contact", async () => {
    const opts = { betaMinSize: 1, tones: [0.2], lpi: 30, seed: 9 };
    const filter: ImageFilter = { name: "manga", args: [], opts };
    const interior = await applyFilters(sourcePixels(), [filter], 0.05);
    let paper = false;
    for (let y = 30; y <= 50; y++) for (let x = 15; x <= 30; x++) if (interior.data[(y * interior.width + x) * 4] === 255) paper = true;
    expect(paper).toBe(true);

    const edged = sourcePixels();
    for (let y = 0; y <= 9; y++) for (let x = 5; x <= 39; x++) {
      const i = (y * edged.width + x) * 4;
      edged.data[i] = edged.data[i + 1] = edged.data[i + 2] = 0;
    }
    const touching = await applyFilters(edged, [filter], 0.05);
    paper = false;
    for (let y = 30; y <= 50; y++) for (let x = 15; x <= 30; x++) if (touching.data[(y * touching.width + x) * 4] === 255) paper = true;
    expect(paper).toBe(true);
  });

  it("keeps thin-connected hair-like black masses solid", async () => {
    const px = sourcePixels();
    for (let i = 0; i < px.data.length; i += 4) px.data[i] = px.data[i + 1] = px.data[i + 2] = 255;
    const black = (x: number, y: number) => {
      const j = (y * px.width + x) * 4;
      px.data[j] = px.data[j + 1] = px.data[j + 2] = 0;
    };
    for (let y = 0; y < 4; y++) for (let x = 20; x < 100; x++) black(x, y);
    for (const cx of [22, 38, 54, 70, 86]) for (let y = 4; y < 34; y++) for (let dx = -1; dx <= 1; dx++) black(cx + dx, y);
    const out = await applyFilters(px, [{ name: "manga", args: [], opts: { betaMinSize: 1, tones: [0.2], lpi: 30, seed: 9 } }], 0.05);
    for (const cx of [22, 38, 54, 70, 86]) for (const y of [2, 12, 24]) expect(out.data[(y * out.width + cx) * 4]).toBe(0);
  });

  it("keeps spiky black hair solid when it touches a large dark-grey mass", async () => {
    const width = 300;
    const height = 240;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let y = 80; y < 210; y++) for (let x = 50; x < 250; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 60;
    }
    for (let y = 75; y < 80; y++) for (let x = 80; x < 220; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    const centers = [90, 115, 140, 165, 190, 215];
    for (const cx of centers) for (let y = 45; y < 75; y++) for (let dx = -2; dx <= 2; dx++) {
      const i = (y * width + cx + dx) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { beta: 0.25, betaMinSize: 1, betaTone: 0.7, lpi: 30, seed: 9 } }], 0.05);
    for (const cx of centers) for (let y = 45; y < 80; y++) for (let dx = -2; dx <= 2; dx++) {
      expect(out.data[(y * width + cx + dx) * 4]).toBe(0);
    }
    let black = 0;
    let count = 0;
    for (let y = 110; y < 180; y++) for (let x = 90; x < 210; x++) {
      if (out.data[(y * width + x) * 4] === 0) black++;
      count++;
    }
    expect(black / count).toBeGreaterThan(0.4);
    expect(black / count).toBeLessThan(0.95);
  });

  it("keeps narrow spiky hair black when it touches a large dark-grey mass", async () => {
    const width = 120;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    const fill = (x0: number, y0: number, x1: number, y1: number, shade: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = shade;
      }
    };
    fill(50, 10, 110, 70, 20);
    fill(65, 25, 95, 55, 0);
    const hair = new Uint8Array(width * height);
    const markHair = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) hair[y * width + x] = 1;
    };
    markHair(10, 20, 50, 22);
    for (const x of [10, 18, 26, 34, 42]) markHair(x, 22, x + 2, 48);
    markHair(10, 48, 50, 50);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (hair[i]) {
        fill(x, y, x + 1, y + 1, 0);
        continue;
      }
      let distance = Infinity;
      for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= width || yy >= height || !hair[yy * width + xx]) continue;
        distance = Math.min(distance, Math.hypot(dx, dy));
      }
      const shade = Math.ceil(distance * 20);
      if (distance <= 12 && shade < data[i * 4]) fill(x, y, x + 1, y + 1, shade);
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { line: 0.1, betaMinSize: 1, betaTone: 0.7, lpi: 30, seed: 9 } }], 0.1);
    let hairPixels = 0;
    let blackHairPixels = 0;
    for (let y = 20; y < 50; y++) for (let x = 10; x < 50; x++) {
      const i = (y * width + x) * 4;
      if (data[i] !== 0) continue;
      hairPixels++;
      if (out.data[i] === 0) blackHairPixels++;
    }
    expect(blackHairPixels / hairPixels).toBeGreaterThanOrEqual(0.9);
    let blackMass = 0;
    let massPixels = 0;
    for (let y = 30; y < 50; y++) for (let x = 70; x < 90; x++) {
      if (out.data[(y * width + x) * 4] === 0) blackMass++;
      massPixels++;
    }
    expect(blackMass / massPixels).toBeGreaterThan(0.5);
    expect(blackMass / massPixels).toBeLessThan(0.85);
  });

  it("keeps thin strokes attached to a toned beta mass fully black", async () => {
    const px = sourcePixels();
    for (let y = 30; y <= 32; y++) for (let x = 40; x < 90; x++) {
      const i = (y * px.width + x) * 4;
      px.data[i] = px.data[i + 1] = px.data[i + 2] = 0;
    }
    const out = await applyFilters(px, [{ name: "manga", args: [], opts: { betaMinSize: 1, tones: [0.2], lpi: 30, seed: 9 } }], 0.05);
    for (let x = 45; x < 88; x++) expect(out.data[(31 * out.width + x) * 4]).toBe(0);
  });

  it("keeps a black stroke extending from a beta mass black over grey", async () => {
    const width = 400;
    const height = 240;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 150;
      data[i * 4 + 3] = 255;
    }
    for (let y = 20; y < 220; y++) for (let x = 20; x < 240; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    for (let y = 118; y <= 122; y++) for (let x = 180; x < 340; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { betaMinSize: 6, lpi: 30, seed: 9 } }], 0.05);
    for (let x = 250; x < 330; x++) expect(out.data[(120 * width + x) * 4]).toBe(0);
  });

  it("keeps a one-pixel black stroke leaving a beta mass black over grey", async () => {
    const width = 160;
    const height = 100;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 179;
      data[i * 4 + 3] = 255;
    }
    for (let y = 25; y < 75; y++) for (let x = 20; x < 70; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    for (let x = 60; x < 145; x++) {
      const i = (50 * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { betaMinSize: 1, lpi: 30, seed: 9 } }], 0.05);
    for (let x = 85; x < 140; x++) expect(out.data[(50 * width + x) * 4]).toBe(0);
  });

  it("preserves the full width of an ink fold inside dark grey tone", async () => {
    const px = sourcePixels();
    for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) {
      const j = (y * px.width + x) * 4;
      const shade = x < 25 || (x >= 58 && x < 62) ? 0 : 58;
      px.data[j] = px.data[j + 1] = px.data[j + 2] = shade;
    }
    const out = await applyFilters(px, [{ name: "manga", args: [], opts: { betaMinSize: 1, lpi: 30 } }], 0.05);
    const stripe = (x0: number, x1: number) => new Set(Array.from({ length: 60 * (x1 - x0) }, (_, i) =>
      out.data[((10 + Math.floor(i / (x1 - x0))) * out.width + x0 + i % (x1 - x0)) * 4]));
    expect(stripe(58, 62)).toEqual(new Set([0]));
    expect(stripe(70, 105)).toEqual(new Set([0, 255]));
  });

  it.each([
    ["anti-aliased", (x: number, _y: number) => Math.abs(x - 59.5), (d: number) => d < 1 ? 0 : d < 2 ? 11 : d < 3 ? 22 : 58],
    ["45-degree", (x: number, y: number) => Math.abs(x - y - 20) / Math.SQRT2, (d: number) => d < 1 ? 0 : d < 2 ? 11 : d < 3 ? 22 : 58],
  ] as const)("keeps the %s stroke core solid in a dark mass", async (_name, distance, shadeAt) => {
    const px = sourcePixels();
    for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) {
      const j = (y * px.width + x) * 4;
      const shade = x < 15 ? 0 : shadeAt(distance(x, y));
      px.data[j] = px.data[j + 1] = px.data[j + 2] = shade;
    }
    const out = await applyFilters(px, [{ name: "manga", args: [], opts: { betaMinSize: 1, lpi: 30 } }], 0.05);
    for (let y = 20; y < 65; y++) for (let x = 20; x < 105; x++) {
      if (distance(x, y) < 1) expect(out.data[(y * px.width + x) * 4]).toBe(0);
    }
    const fill = new Set(Array.from({ length: 45 }, (_, y) => out.data[((y + 20) * px.width + 100) * 4]));
    expect(fill).toEqual(new Set([0, 255]));
  });

  it("keeps dense one-pixel hatching black in a dark mass", async () => {
    const px = sourcePixels();
    for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) {
      const j = (y * px.width + x) * 4;
      const shade = x < 15 || x % 3 === 0 ? 0 : 58;
      px.data[j] = px.data[j + 1] = px.data[j + 2] = shade;
    }
    const out = await applyFilters(px, [{ name: "manga", args: [], opts: { betaMinSize: 1, lpi: 30 } }], 0.05);
    for (const x of [30, 33, 36, 39, 42]) for (let y = 20; y < 65; y++) expect(out.data[(y * px.width + x) * 4]).toBe(0);
    for (const x of [31, 32, 34, 35]) {
      const gap = new Set(Array.from({ length: 45 }, (_, y) => out.data[((y + 20) * px.width + x) * 4]));
      expect(gap).toEqual(new Set([0, 255]));
    }
  });

  it.each([
    ["a weak step before a strong edge", (d: number) => d < 2 ? 0 : d < 3 ? 5 : 58],
    ["a sharp edge followed by a gentle gradient", (d: number) => d < 2 ? 0 : Math.min(58, 20 + 5 * (d - 2))],
  ] as const)("keeps a stroke with %s black", async (_name, shadeAt) => {
    const px = sourcePixels();
    const distance = (x: number) => Math.abs(x - 59.5);
    for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) {
      const j = (y * px.width + x) * 4;
      const shade = x < 15 ? 0 : shadeAt(distance(x));
      px.data[j] = px.data[j + 1] = px.data[j + 2] = shade;
    }
    const out = await applyFilters(px, [{ name: "manga", args: [], opts: { betaMinSize: 1, lpi: 30 } }], 0.05);
    for (let y = 20; y < 65; y++) for (let x = 20; x < 105; x++) {
      if (distance(x) < 1) expect(out.data[(y * px.width + x) * 4]).toBe(0);
    }
  });

  it("keeps a 0.3mm stroke black inside dark fill at 600dpi", async () => {
    const px = sourcePixels();
    for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) {
      const j = (y * px.width + x) * 4;
      const shade = x < 15 || (x >= 58 && x <= 64) ? 0 : 58;
      px.data[j] = px.data[j + 1] = px.data[j + 2] = shade;
    }
    const out = await applyFilters(px, [{ name: "manga", args: [], opts: { betaMinSize: 1, lpi: 30 } }], 25.4 / 600);
    for (let y = 20; y < 65; y++) for (let x = 58; x <= 64; x++) expect(out.data[(y * px.width + x) * 4]).toBe(0);
  });

  it("screens a smooth dark valley instead of extracting a false ink stroke", async () => {
    const px = sourcePixels();
    for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) {
      const j = (y * px.width + x) * 4;
      const shade = x < 25 ? 0 : Math.min(58, 28 + 0.5 * (x - 60) ** 2);
      px.data[j] = px.data[j + 1] = px.data[j + 2] = shade;
    }
    for (const dpi of [0.05, 25.4 / 600]) {
      const out = await applyFilters(px, [{ name: "manga", args: [], opts: { betaMinSize: 1, lpi: 30 } }], dpi);
      let black = 0;
      let count = 0;
      for (let y = 10; y < 70; y++) for (let x = 57; x <= 63; x++) {
        if (out.data[(y * px.width + x) * 4] === 0) black++;
        count++;
      }
      expect(black / count).toBeLessThan(0.95);
      expect(black / count).toBeGreaterThan(0.2);
    }
  });

  it.each([
    ["white", 255],
    ["grey", 179],
  ] as const)("promotes a sharp grey line on %s to black ink", async (_name, background) => {
    const width = 100;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = background;
      data[i * 4 + 3] = 255;
    }
    for (let x = 20; x < 80; x++) {
      const i = (40 * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 115;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { line: 0.15, lpi: 30, seed: 9 } }], 0.05);
    for (let x = 22; x < 78; x++) expect(out.data[(40 * width + x) * 4]).toBe(0);
  });

  it("keeps a thin grey line black without promoting its broad grey neighbour", async () => {
    const width = 100;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let y = 20; y < 60; y++) for (let x = 30; x < 70; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 115;
    }
    for (let x = 10; x < 30; x++) {
      const i = (40 * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 115;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { line: 0.3, beta: 0.15, paperCutoff: 0.15, lpi: 30, seed: 9 } }], 0.05);
    for (let x = 12; x < 30; x++) expect(out.data[(40 * width + x) * 4]).toBe(0);
    let black = 0;
    for (let y = 28; y < 52; y++) for (let x = 38; x < 62; x++) if (out.data[(y * width + x) * 4] === 0) black++;
    expect(black / (24 * 24)).toBeGreaterThan(0.1);
    expect(black / (24 * 24)).toBeLessThan(0.85);
  });

  it("tones a soft lighter cone inside a dark field below the surrounding coverage", async () => {
    const width = 120;
    const height = 100;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const progress = Math.max(0, Math.min(1, (y - 12) / 72));
      const halfWidth = 3 + progress * 42;
      const edge = Math.max(0, Math.min(1, (halfWidth - Math.abs(x - width / 2) + 5) / 10));
      const along = Math.max(0, Math.min(1, (y - 8) / 10)) * Math.max(0, Math.min(1, (92 - y) / 10));
      const lum = 0.06 + edge * along * (0.35 + 0.08 * (1 - progress));
      const value = Math.round(lum * 255);
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { line: 0.3, beta: 0.15, paperCutoff: 0.15, lpi: 30, seed: 9 } }], 0.05);
    const blackFraction = (x0: number, y0: number, x1: number, y1: number) => {
      let black = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (out.data[(y * width + x) * 4] === 0) black++;
      return black / ((x1 - x0) * (y1 - y0));
    };
    const cone = blackFraction(55, 48, 65, 58);
    const field = blackFraction(8, 48, 18, 58);
    expect(cone).toBeLessThan(0.85);
    expect(cone).toBeLessThan(field - 0.1);
  });

  it("leaves low-contrast soft hatching on white as paper", async () => {
    const width = 100;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (const x of [30, 35, 40, 45, 50, 55]) for (let y = 30; y < 50; y++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 204;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { paperCutoff: 0.15, line: 0.15, lpi: 30, seed: 9 } }], 0.05);
    for (let y = 25; y < 55; y++) for (let x = 25; x < 61; x++) expect(out.data[(y * width + x) * 4]).toBe(255);
  });

  it("fills a weak segment of a sharp grey line from its strong neighbors", async () => {
    const width = 100;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 179;
      data[i * 4 + 3] = 255;
    }
    for (let x = 20; x < 80; x++) {
      const i = (40 * width + x) * 4;
      const value = x >= 45 && x < 50 ? 138 : 115;
      data[i] = data[i + 1] = data[i + 2] = value;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { line: 0.3, paperCutoff: 0.15, lpi: 30, seed: 9 } }], 0.05);
    for (let x = 20; x < 80; x++) expect(out.data[(40 * width + x) * 4]).toBe(0);
  });

  it.each([0.1, 3])("keeps a thin grey line in continuous ink across a smooth gradient (slope %s)", async (slope) => {
    const width = 120;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const background = Math.min(255, Math.round(155 + (x - 60) * 0.4 + (y - 40) * slope));
      const value = y === 40 && x >= 30 && x <= 95 ? (x >= 50 && x <= 75 ? background - 12 : 86) : background;
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { paperCutoff: 0.15, lpi: 30 } }], 0.05);
    for (let x = 35; x <= 90; x++) expect(out.data[(40 * width + x) * 4]).toBe(0);
    for (const y of [39, 41]) {
      let white = 0;
      for (let x = 56; x <= 69; x++) if (out.data[(y * width + x) * 4] === 255) white++;
      expect(white, `screened background at y=${y}`).toBeGreaterThan(0);
    }
  });

  it("leaves a cluster of sharp grey parallel hatches on paper", async () => {
    const width = 100;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (const x of [40, 44, 48, 52]) for (let y = 30; y < 50; y++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 115;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { line: 0.3, paperCutoff: 0.15, lpi: 30, seed: 9 } }], 0.05);
    for (let y = 25; y < 55; y++) for (let x = 35; x < 58; x++) expect(out.data[(y * width + x) * 4]).toBe(255);
  });

  it("does not clear a grey contour across a paper gap from a light hatch", async () => {
    const width = 100;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (const x of [30, 35, 40, 45, 50]) for (let y = 30; y < 50; y++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 204;
    }
    for (let y = 30; y < 50; y++) {
      const i = (y * width + 53) * 4;
      data[i] = data[i + 1] = data[i + 2] = 115;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { line: 0.3, paperCutoff: 0.15, lpi: 30, seed: 9 } }], 0.05);
    for (let y = 32; y < 48; y++) expect(out.data[(y * width + 53) * 4]).toBe(0);
    for (const x of [30, 35, 40, 45, 50]) for (let y = 32; y < 48; y++) expect(out.data[(y * width + x) * 4]).toBe(255);
  });

  it("clears a short hatch stroke linked to two removable hatch groups", async () => {
    const width = 120;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (const x of [30, 35, 40, 60, 65, 70]) for (let y = 30; y < 52; y++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 204;
    }
    for (let x = 48; x < 53; x++) {
      const i = (41 * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 204;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { line: 0.3, paperCutoff: 0.15, lpi: 30, seed: 9 } }], 0.05);
    for (const x of [30, 35, 40, 60, 65, 70]) for (let y = 32; y < 50; y++) expect(out.data[(y * width + x) * 4]).toBe(255);
    for (let x = 48; x < 53; x++) expect(out.data[(41 * width + x) * 4]).toBe(255);
  });

  it("merges hatch groups linked by a short stroke before deciding what to paper", async () => {
    const width = 160;
    const height = 150;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (const x of [30, 40, 50, 60, 70, 80, 90, 100]) for (let y = 10; y < 131; y++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 128;
    }
    for (const x of [120, 124, 128]) for (let y = 55; y < 86; y++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 128;
    }
    for (let y = 68; y < 73; y++) for (let x = 108; x < 113; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 128;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { line: 0.3, paperCutoff: 0.15, lpi: 30, seed: 9 } }], 0.05);
    for (const x of [30, 40, 50, 60, 70, 80, 90, 100]) expect(out.data[(70 * width + x) * 4]).toBe(0);
    for (const x of [120, 124, 128]) expect(out.data[(70 * width + x) * 4]).toBe(0);
    for (let x = 108; x < 113; x++) expect(out.data[(70 * width + x) * 4]).toBe(0);
  });

  it("papers low-contrast parallel hatches inside a light blush patch", async () => {
    const width = 200;
    const height = 160;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let y = 20; y < 130; y++) for (let x = 20; x < 180; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 199;
    }
    const flat = Uint8Array.from(data);
    for (let x = 25; x < 175; x += 6) for (let y = 25; y < 125; y++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 174;
    }
    const filter: ImageFilter = { name: "manga", args: [], opts: { line: 0.3, paperCutoff: 0.15, lpi: 30, seed: 9 } };
    const [out, baseline] = await Promise.all([
      applyFilters({ data, width, height }, [filter], 0.1),
      applyFilters({ data: flat, width, height }, [filter], 0.1),
    ]);
    for (let x = 25; x < 175; x += 6) for (let y = 30; y < 120; y++) expect(out.data[(y * width + x) * 4]).toBe(255);
    for (let y = 40; y < 110; y += 10) expect(out.data[(y * width + 28) * 4]).toBe(baseline.data[(y * width + 28) * 4]);
  });

  it("keeps a black stroke between two parallel light-hatch groups", async () => {
    const width = 100;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (const x of [20, 24, 28, 41, 45, 49]) for (let y = 30; y < 52; y++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 204;
    }
    for (let y = 36; y < 47; y++) {
      const i = (y * width + 34) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { line: 0.3, paperCutoff: 0.15, lpi: 30, seed: 9 } }], 0.05);
    for (let y = 36; y < 47; y++) expect(out.data[(y * width + 34) * 4]).toBe(0);
  });

  it("papers a light hatch cluster with mixed stroke angles", async () => {
    const width = 100;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let y = 20; y < 60; y++) for (let x = 20; x < 80; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 199;
    }
    for (let y = 32; y <= 48; y++) {
      const i = (y * width + 44) * 4;
      data[i] = data[i + 1] = data[i + 2] = 174;
    }
    for (let offset = 0; offset <= 8; offset++) {
      const up = (31 + offset) * width + 48 + offset;
      const down = (52 - offset) * width + 48 + offset;
      for (const i of [up, down]) data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 174;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { line: 0.3, paperCutoff: 0.15, lpi: 30, seed: 9 } }], 0.05);
    for (let y = 32; y <= 48; y++) expect(out.data[(y * width + 44) * 4]).toBe(255);
    for (let offset = 0; offset <= 8; offset++) {
      const up = (31 + offset) * width + 48 + offset;
      const down = (52 - offset) * width + 48 + offset;
      for (const i of [up, down]) expect(out.data[i * 4]).toBe(255);
    }
  });

  it("keeps a smooth dark-to-light ramp out of solid black", async () => {
    const width = 180;
    const height = 60;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const v = Math.round((x / (width - 1)) * 255);
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { betaMinSize: 10, lpi: 30, seed: 9 } }], 0.05);
    const blackFraction = (x0: number, x1: number) => {
      let black = 0;
      let count = 0;
      for (let y = 10; y < 50; y++) for (let x = x0; x <= x1; x++) {
        if (out.data[(y * width + x) * 4] === 0) black++;
        count++;
      }
      return black / count;
    };
    expect(blackFraction(7, 12)).toBeGreaterThan(0.95);
    const ramp = blackFraction(42, 48);
    expect(ramp).toBeGreaterThan(0.4);
    expect(ramp).toBeLessThan(0.9);
  });

  it("screens a smooth dark glow without a black or white ring", async () => {
    const width = 120;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const radius = Math.hypot(x - 60, y - 40);
      const shade = Math.max(0, 255 * (1 - radius / 40));
      data[i] = data[i + 1] = data[i + 2] = shade;
      data[i + 3] = 255;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { betaMinSize: 1, lpi: 30, seed: 9 } }], 0.05);
    const blackRatio = (from: number, to: number) => {
      let black = 0;
      let count = 0;
      for (let y = 2; y < height - 2; y++) for (let x = 15; x < width - 15; x++) {
        const radius = Math.hypot(x - 60, y - 40);
        if (radius < from || radius >= to) continue;
        if (out.data[(y * width + x) * 4] === 0) black++;
        count++;
      }
      return black / count;
    };
    expect(blackRatio(5, 15)).toBeLessThan(0.7);
    expect(blackRatio(15, 25)).toBeGreaterThan(0.2);
  });

  it.each([0.07056, 25.4 / 600])("does not grow a lamp outline into its soft glow at %s mm/px", async (mmPerPx) => {
    const width = 192;
    const height = 176;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const radius = Math.hypot(x - 96, y - 80);
      const shade = y === 46 && x >= 80 && x <= 112 ? 94 : Math.max(10, 245 - 2.5 * radius);
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = shade;
      data[i + 3] = 255;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { paperCutoff: 0.15 } }], mmPerPx);
    const isBlack = (x: number, y: number) => out.data[(y * width + x) * 4] === 0;
    for (let x = 84; x <= 108; x++) expect(isBlack(x, 46)).toBe(true);
    let black = 0;
    let count = 0;
    for (let y = 94; y < height; y++) for (let x = 0; x < width; x++) {
      const radius = Math.hypot(x - 96, y - 80);
      if (radius < 37 || radius >= 40) continue;
      black += Number(isBlack(x, y));
      count++;
    }
    expect(black / count).toBeLessThan(0.7);
  });

  it("does not extend outline ink along the edge of a soft tone band", async () => {
    const width = 110;
    const height = 90;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const offset = y - 45 - Math.sin(0.55 * (x - 55));
      const shade = Math.floor(151 + 0.35 * offset + (offset > 0 ? 15 : 0));
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = shade;
      data[i + 3] = 255;
    }
    const filter: ImageFilter = { name: "manga", args: [], opts: { paperCutoff: 0.15, lpi: 60 } };
    const tone = await applyFilters({ data, width, height }, [filter], 0.05);
    for (let y = 31; y <= 59; y++) {
      const i = (y * width + 19) * 4;
      data[i] = data[i + 1] = data[i + 2] = 85;
    }
    const withOutline = await applyFilters({ data, width, height }, [filter], 0.05);
    for (let y = 44; y <= 46; y++) for (let x = 25; x <= 27; x++) {
      const i = (y * width + x) * 4;
      expect(withOutline.data[i], `tone band at (${x}, ${y})`).toBe(tone.data[i]);
    }
  });

  it("uses one monotonic beta gradient across interiors split by a one-pixel rim", async () => {
    const width = 160;
    const height = 200;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    const black = (x: number, y: number) => {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    };
    for (let y = 20; y < 100; y++) for (let x = 20; x < 140; x++) black(x, y);
    for (let y = 101; y < 181; y++) for (let x = 20; x < 140; x++) black(x, y);
    black(80, 100);
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { betaMinSize: 1, betaTone: "gradient", lpi: 30, seed: 9 } }], 0.05);
    const blackFraction = (y0: number, y1: number) => {
      let black = 0;
      let count = 0;
      for (let y = y0; y < y1; y++) for (let x = 25; x < 135; x++) {
        if (out.data[(y * width + x) * 4] === 0) black++;
        count++;
      }
      return black / count;
    };
    expect(blackFraction(85, 95)).toBeGreaterThan(blackFraction(106, 116) + 0.05);
  });

  it("gives beta masses joined by a thin ink line independent full-height gradients", async () => {
    const width = 160;
    const height = 200;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    const black = (x: number, y: number) => {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    };
    for (let y = 20; y < 80; y++) for (let x = 20; x < 140; x++) black(x, y);
    for (let y = 120; y < 180; y++) for (let x = 20; x < 140; x++) black(x, y);
    for (let y = 80; y < 120; y++) black(80, y);
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { betaMinSize: 1, betaTone: "gradient", lpi: 30, seed: 9 } }], 0.05);
    const blackFraction = (y0: number, y1: number) => {
      let black = 0;
      let count = 0;
      for (let y = y0; y < y1; y++) for (let x = 25; x < 135; x++) {
        if (out.data[(y * width + x) * 4] === 0) black++;
        count++;
      }
      return black / count;
    };
    expect(blackFraction(25, 35)).toBeGreaterThan(0.62);
    expect(blackFraction(65, 75)).toBeLessThan(0.58);
    expect(blackFraction(125, 135)).toBeGreaterThan(0.62);
    expect(blackFraction(165, 175)).toBeLessThan(0.58);
  });

  it("tones the black band between thin highlights inside a beta mass", async () => {
    const width = 160;
    const height = 180;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let y = 20; y < 160; y++) for (let x = 20; x < 140; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    for (const y of [70, 90]) for (let x = 50; x < 110; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 220;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { betaMinSize: 1, betaTone: "gradient", lpi: 30, seed: 9 } }], 0.05);
    let black = 0;
    let count = 0;
    for (let y = 74; y < 87; y++) for (let x = 55; x < 105; x++) {
      if (out.data[(y * width + x) * 4] === 0) black++;
      count++;
    }
    expect(black / count).toBeGreaterThan(0.2);
    expect(black / count).toBeLessThan(0.85);
  });

  it("assigns a nearest gradient to the toned band omitted between highlights", () => {
    const width = 30;
    const height = 40;
    const region = new Uint8Array(width * height);
    for (let y = 2; y < 38; y++) for (let x = 5; x < 25; x++) region[y * width + x] = 1;
    const interior = Uint8Array.from(region);
    const mask = Uint8Array.from(region);
    for (let y = 18; y <= 20; y++) for (let x = 5; x < 25; x++) mask[y * width + x] = 0;
    const gradient = betaGradient(mask, interior, region, width, height);
    for (let y = 18; y <= 20; y++) for (let x = 10; x < 20; x++) {
      expect(gradient[y * width + x]).toBeGreaterThan(0);
    }
  });

  it("ignores transparent grey RGB when detecting ink around an opaque white disc", async () => {
    const width = 100;
    const height = 100;
    const makeImage = (transparentShade: number) => {
      const data = new Uint8Array(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      }
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const radius = Math.hypot(x - 50, y - 50);
        const i = (y * width + x) * 4;
        if (radius <= 15) data[i + 3] = 255;
        else if (radius > 15 && radius <= 18) {
          data[i] = data[i + 1] = data[i + 2] = 225;
          data[i + 3] = 255;
        } else if (radius > 18 && radius <= 26) {
          data[i] = data[i + 1] = data[i + 2] = transparentShade;
        }
      }
      return data;
    };
    const filter: ImageFilter = { name: "manga", args: [], opts: { line: 0.3, paperCutoff: 0.15, lpi: 30, betaMinSize: 1, seed: 9 } };
    const [greyRing, whiteRing] = await Promise.all([
      applyFilters({ data: makeImage(128), width, height }, [filter], 0.05),
      applyFilters({ data: makeImage(255), width, height }, [filter], 0.05),
    ]);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const radius = Math.hypot(x - 50, y - 50);
      if (radius > 15 && radius <= 18) {
        const i = (y * width + x) * 4;
        expect(greyRing.data[i]).toBe(whiteRing.data[i]);
        expect(greyRing.data[i]).not.toBe(0);
      }
    }
  });

  it("clears isolated dots from a small soft blush patch", async () => {
    const width = 120;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 220;
      data[i * 4 + 3] = 255;
    }
    for (let y = 34; y < 46; y++) for (let x = 54; x < 66; x++) {
      const radius = Math.hypot(x - 60, y - 40);
      let shade = Math.round(220 - 80 * Math.max(0, 1 - radius / 5));
      if (radius < 5 && (x - 54) % 4 === 0) shade = Math.min(shade, 180);
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = shade;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { paperCutoff: 0.15, lpi: 30, seed: 9 } }], 0.05);
    let black = 0;
    for (let y = 34; y < 46; y++) for (let x = 54; x < 66; x++) if (out.data[(y * width + x) * 4] === 0) black++;
    expect(black).toBe(0);
  });

  it("preserves nearby near-black marks with different orientations", async () => {
    const width = 120;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let x = 40; x < 45; x++) {
      const i = (40 * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 30;
    }
    for (let y = 45; y < 50; y++) {
      const i = (y * width + 50) * 4;
      data[i] = data[i + 1] = data[i + 2] = 30;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { betaMinSize: 1, line: 0.3, lpi: 30, seed: 9 } }], 0.05);
    for (let x = 40; x < 45; x++) {
      expect(out.data[(40 * width + x) * 4]).toBe(0);
    }
    for (let y = 45; y < 50; y++) expect(out.data[(y * width + 50) * 4]).toBe(0);
  });

  it("keeps near-black mouth lines and their light edge from becoming paper", async () => {
    const width = 120;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let x = 40; x < 68; x++) {
      const core = (40 * width + x) * 4;
      data[core] = data[core + 1] = data[core + 2] = 0;
      for (const y of [39, 41]) {
        const edge = (y * width + x) * 4;
        data[edge] = data[edge + 1] = data[edge + 2] = 78;
      }
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { betaMinSize: 1, lpi: 30, seed: 9 } }], 0.05);
    for (let y = 39; y <= 41; y++) for (let x = 42; x < 66; x++) expect(out.data[(y * width + x) * 4]).toBe(0);
  });

  it("keeps soft mouth edges connected to a near-black mark solid", async () => {
    const width = 120;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let y = 39; y <= 41; y++) for (let x = 34; x < 60; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 110;
    }
    for (let y = 38; y <= 42; y++) for (let x = 60; x <= 64; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { betaMinSize: 1, line: 0.3, lpi: 30, seed: 9 } }], 0.05);
    for (let y = 39; y <= 41; y++) for (let x = 36; x < 59; x++) {
      expect(out.data[(y * width + x) * 4]).toBe(0);
    }
  });

  it("clears soft parallel hatching with near-black cores to paper", async () => {
    const width = 100;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (const x of [32, 38, 44, 50, 56]) for (let y = 30; y <= 50; y++) {
      for (let dx = -1; dx <= 1; dx++) {
        const i = (y * width + x + dx) * 4;
        const value = dx === 0 ? 35 : 100;
        data[i] = data[i + 1] = data[i + 2] = value;
      }
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { line: 0.3, lpi: 30, seed: 9 } }], 0.05);
    let black = 0;
    for (let y = 25; y < 56; y++) for (let x = 25; x < 64; x++) if (out.data[(y * width + x) * 4] < 128) black++;
    expect(black).toBe(0);
  });

  it("preserves a small tone island containing a source mark darker than the line threshold", async () => {
    const width = 120;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 240;
      data[i * 4 + 3] = 255;
    }
    for (let y = 37; y < 42; y++) for (let x = 57; x < 62; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 55;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { paperCutoff: 0.15, line: 0.3, lpi: 30 } }], 0.05);
    for (let y = 37; y < 42; y++) for (let x = 57; x < 62; x++) {
      expect(out.data[(y * width + x) * 4]).toBe(0);
    }
  });

  it("clears soft fringes with their short hatch cores", async () => {
    const width = 100;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (const [x0, y] of [[30, 34], [30, 42]]) for (let x = x0; x < x0 + 12; x++) {
      const core = (y * width + x) * 4;
      data[core] = data[core + 1] = data[core + 2] = 20;
      for (const dy of [-1, 1]) {
        const edge = ((y + dy) * width + x) * 4;
        data[edge] = data[edge + 1] = data[edge + 2] = 115;
      }
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { paperCutoff: 0.15, line: 0.15, lpi: 30, seed: 9 } }], 0.05);
    for (let y = 30; y < 47; y++) for (let x = 27; x < 45; x++) {
      expect(out.data[(y * width + x) * 4]).toBe(255);
    }
  });

  it("absorbs a small light tone island into its grey surround instead of making a white hole", async () => {
    const width = 120;
    const height = 80;
    const image = (withIsland: boolean) => {
      const data = new Uint8Array(width * height * 4);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const shade = withIsland && x >= 54 && x < 66 && y >= 34 && y < 46 ? 180 : 100;
        const i = (y * width + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = shade;
        data[i + 3] = 255;
      }
      return { data, width, height };
    };
    const filter: ImageFilter = { name: "manga", args: [], opts: { lpi: 30, seed: 9 } };
    const [island, flat] = await Promise.all([
      applyFilters(image(true), [filter], 0.05),
      applyFilters(image(false), [filter], 0.05),
    ]);
    for (let y = 38; y < 42; y++) for (let x = 58; x < 62; x++) {
      expect(island.data[(y * width + x) * 4]).toBe(flat.data[(y * width + x) * 4]);
    }
  });

  it("clears small soft hatch strokes while keeping compact black marks", async () => {
    const width = 120;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 240;
      data[i * 4 + 3] = 255;
    }
    for (let x = 25; x <= 60; x += 5) for (let y = 25; y < 55; y++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    for (let y = 35; y <= 45; y++) for (let x = 86; x <= 94; x++) {
      const ex = (x - 90) / 4;
      const ey = (y - 40) / 5;
      if (ex * ex + ey * ey <= 1) {
        const i = (y * width + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { paperCutoff: 0.15, lpi: 30 } }], 0.05);
    for (let x = 25; x <= 60; x += 5) for (let y = 25; y < 55; y++) {
      expect(out.data[(y * width + x) * 4]).toBe(255);
    }
    for (let y = 35; y <= 45; y++) for (let x = 86; x <= 94; x++) {
      const ex = (x - 90) / 4;
      const ey = (y - 40) / 5;
      if (ex * ex + ey * ey <= 1) expect(out.data[(y * width + x) * 4]).toBe(0);
    }
  });

  it.each(["vertical", "45-degree"] as const)("clears parallel %s soft marks of the same width", async (orientation) => {
    const width = 120;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 240;
      data[i * 4 + 3] = 255;
    }
    const mark = (x: number, y: number) => {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    };
    if (orientation === "vertical") {
      for (let y = 32; y <= 44; y++) for (const x of [28, 29, 38, 39]) mark(x, y);
    } else {
      for (let step = 0; step <= 12; step++) for (let dx = 0; dx <= 1; dx++) {
        mark(34 + step + dx, 32 + step);
        mark(43 + step + dx, 32 + step);
      }
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { paperCutoff: 0.15, lpi: 30 } }], 0.05);
    if (orientation === "vertical") {
      for (let y = 32; y <= 44; y++) for (const x of [28, 29, 38, 39]) expect(out.data[(y * width + x) * 4]).toBe(255);
    } else {
      for (let step = 0; step <= 12; step++) for (let dx = 0; dx <= 1; dx++) {
        expect(out.data[((32 + step) * width + 34 + step + dx) * 4]).toBe(255);
        expect(out.data[((32 + step) * width + 43 + step + dx) * 4]).toBe(255);
      }
    }
  });

  it("keeps light paper and skin-tone shading free of dots by default", async () => {
    const width = 20;
    const height = 20;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 224;
      data[i * 4 + 3] = 255;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [] }], 0.05);
    for (let i = 0; i < out.data.length; i += 4) expect(out.data[i]).toBe(255);
  });

  it.each([225, 252])("clears light-grey highlights against a bright field of %i without lifting midtones", async (field) => {
    const px = sourcePixels();
    const shades = [field, 208, 128, 0];
    for (let i = 0; i < px.data.length; i += 4) {
      const x = (i / 4) % px.width;
      const shade = shades[x < 60 ? 0 : x < 85 ? 1 : x < 110 ? 2 : 3];
      px.data[i] = px.data[i + 1] = px.data[i + 2] = shade;
    }
    const filter: ImageFilter = { name: "manga", args: [], opts: { lpi: 60 } };
    const auto = await applyFilters(px, [filter], 0.08);
    const fixed = await applyFilters(px, [{ ...filter, opts: { ...filter.opts, paperCutoff: 0.15 } }], 0.08);
    const shadesAt = (out: typeof auto, start: number, end: number) => new Set(Array.from({ length: (end - start) * 60 }, (_, i) => {
      const x = start + i % (end - start);
      const y = 10 + Math.floor(i / (end - start));
      return out.data[(y * out.width + x) * 4];
    }));
    expect(shadesAt(auto, 64, 81)).toEqual(new Set([255]));
    expect(shadesAt(fixed, 64, 81)).toEqual(new Set([0, 255]));
    expect(shadesAt(auto, 90, 105)).toEqual(new Set([0, 255]));
    expect(shadesAt(auto, 114, 118)).toEqual(new Set([0]));
  });

  it("caps the automatic paper cutoff at 0.25", async () => {
    const width = 120;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let y = 0; y < height; y++) for (let x = 0; x < 24; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 80;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { lpi: 30, seed: 9 } }], 0.05);
    let black = 0;
    for (let y = 10; y < 70; y++) for (let x = 4; x < 20; x++) if (out.data[(y * width + x) * 4] === 0) black++;
    expect(black).toBeGreaterThan(0);
  });

  it("keeps a small grey patch tonal across a two-pixel paper gap from a contour", async () => {
    const width = 100;
    const height = 80;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    for (let y = 20; y < 60; y++) {
      const i = (y * width + 40) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    for (let y = 32; y < 44; y++) for (let x = 43; x < 55; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 180;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { betaMinSize: 1, line: 0.15, lpi: 30, seed: 9 } }], 0.05);
    let black = 0;
    for (let y = 32; y < 44; y++) for (let x = 43; x < 55; x++) {
      if (out.data[(y * width + x) * 4] === 0) black++;
    }
    expect(black / (12 * 12)).toBeLessThan(0.95);
  });

  it("keeps a dark image's white cutoff when it only has a small highlight", async () => {
    const px = sourcePixels();
    for (let i = 0; i < px.data.length; i += 4) {
      const x = (i / 4) % px.width;
      const shade = x < 90 ? 100 : x < 110 ? 208 : 255;
      px.data[i] = px.data[i + 1] = px.data[i + 2] = shade;
    }
    const f: ImageFilter = { name: "manga", args: [], opts: { lpi: 60 } };
    const auto = await applyFilters(px, [f], 0.08);
    const fixed = await applyFilters(px, [{ ...f, opts: { ...f.opts, paperCutoff: 0.15 } }], 0.08);
    expect(auto.data).toEqual(fixed.data);
  });

  it("does not flood gaps between thin bright lines inside a beta mass", async () => {
    const px = sourcePixels();
    for (let y = 15; y < 62; y++) for (const x of [20, 21, 27, 28]) {
      const j = (y * px.width + x) * 4;
      px.data[j] = px.data[j + 1] = px.data[j + 2] = 255;
    }
    const out = await applyFilters(px, [{ name: "manga", args: [], opts: { betaMinSize: 1, lpi: 30 } }], 0.05);
    let black = 0;
    let count = 0;
    for (let y = 20; y < 55; y++) for (let x = 16; x < 33; x++) {
      if (out.data[(y * px.width + x) * 4] === 0) black++;
      count++;
    }
    expect(black / count).toBeLessThan(0.85);
    let gapBlack = 0;
    let gapCount = 0;
    for (let y = 20; y < 55; y++) for (let x = 23; x <= 26; x++) {
      if (out.data[(y * px.width + x) * 4] === 0) gapBlack++;
      gapCount++;
    }
    expect(gapBlack).toBeGreaterThan(0);
    expect(gapBlack / gapCount).toBeLessThan(0.75);
  });

  it("screens a soft background edge without an ink rim but keeps a hard edge inked", async () => {
    const px = sourcePixels();
    for (let i = 0; i < px.data.length; i += 4) {
      const x = (i / 4) % px.width;
      const y = Math.floor(i / 4 / px.width);
      const shade = x < 65 ? Math.min(255, Math.max(0, (y - 20) * 12)) : y < 27 ? 0 : 255;
      px.data[i] = px.data[i + 1] = px.data[i + 2] = shade;
    }
    const out = await applyFilters(px, [{ name: "manga", args: [], opts: { lpi: 60 } }], 0.08);
    const row = (y: number, start: number, end: number) => [...out.data.slice((y * out.width + start) * 4, (y * out.width + end) * 4)].filter((_, i) => i % 4 === 0);
    expect(new Set(row(26, 5, 55))).toEqual(new Set([0, 255]));
    expect(new Set(row(26, 75, 115))).toEqual(new Set([0]));
    expect(new Set(row(65, 5, 115))).toEqual(new Set([255]));
  });

  it("preserves the full quarter-millimetre rim of a hard black-to-white background edge", async () => {
    const width = 240;
    const height = 240;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const shade = y < 200 ? 0 : 255;
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = shade;
      data[i + 3] = 255;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { lpi: 60 } }], 0.05);
    const rimStart = 195 * width;
    const rimEnd = 200 * width;
    const ink = out.data.filter((_, i) => i % 4 === 0);
    expect(ink.slice(rimStart, rimEnd).every((v) => v === 0)).toBe(true);
    expect(ink.slice(190 * width, rimStart)).toContain(255);
    expect(ink.slice(rimEnd).every((v) => v === 255)).toBe(true);
  });

  it("keeps a hard ink rim where a beta mass meets broad grey", async () => {
    const width = 240;
    const height = 240;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const inside = x >= 20 && x < 120 && y >= 20 && y < 220;
      const shade = inside ? 0 : 128;
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = shade;
      data[i + 3] = 255;
    }
    const out = await applyFilters({ data, width, height }, [{ name: "manga", args: [], opts: { betaMinSize: 1, lpi: 30 } }], 0.05);
    for (let x = 115; x < 120; x++) expect(out.data[(120 * width + x) * 4]).toBe(0);
    let black = 0;
    let count = 0;
    for (let y = 100; y < 140; y++) for (let x = 90; x < 110; x++) {
      if (out.data[(y * width + x) * 4] === 0) black++;
      count++;
    }
    expect(black / count).toBeGreaterThan(0.3);
    expect(black / count).toBeLessThan(0.95);
  });

  it("ignores RGB values under fully transparent pixels", async () => {
    const width = 120;
    const height = 80;
    const image = (hidden: number) => {
      const data = new Uint8Array(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 240;
        data[i * 4 + 3] = 255;
      }
      for (let y = 10; y < 70; y++) for (let x = 5; x < 55; x++) {
        const i = (y * width + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
      for (let y = 12; y < 68; y++) for (let x = 55; x < 85; x++) {
        const i = (y * width + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = hidden;
        data[i + 3] = 0;
      }
      return { data, width, height };
    };
    const filter: ImageFilter = { name: "manga", args: [], opts: { betaMinSize: 1, lpi: 30, seed: 9 } };
    const [darkHidden, lightHidden] = await Promise.all([
      applyFilters(image(0), [filter], 0.05),
      applyFilters(image(255), [filter], 0.05),
    ]);
    const input = image(0).data;
    for (let i = 0; i < input.length; i += 4) {
      expect(darkHidden.data[i + 3]).toBe(lightHidden.data[i + 3]);
      if (input[i + 3]) expect(darkHidden.data.slice(i, i + 3)).toEqual(lightHidden.data.slice(i, i + 3));
    }
  });

  it("makes non-zero grain visibly roughen existing ink edges", async () => {
    const base = { ...mangaOpts, cut: 0, grain: 0 };
    const zero = await applyFilters(sourcePixels(), [{ ...mangaFilter, opts: base }], 0.05);
    const rough = await applyFilters(sourcePixels(), [{ ...mangaFilter, opts: { ...base, grain: 1 } }], 0.05);
    let changed = 0;
    for (let i = 0; i < zero.data.length; i += 4) if (zero.data[i] !== rough.data[i]) changed++;
    expect(changed).toBeGreaterThan(0);
  });

  it("is deterministic for the same input and seed", async () => {
    const a = await applyFilters(sourcePixels(), [mangaFilter], 0.05);
    const b = await applyFilters(sourcePixels(), [mangaFilter], 0.05);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
  });
});

function doc(pageFinish = "", assetFinish = "", elementFinish = "", localFinish = "") {
  return `mangacli: 1
page:
  size: [40mm, 40mm]
  bleed: 0
  baseFrame: trim
  color: color
${pageFinish ? `  finish: ${pageFinish}\n` : ""}assets:
  art:
    src: art.png
    filters: [invert]
${assetFinish ? `    finish: ${assetFinish}\n` : ""}pages:
  - number: false
${localFinish ? `    finish: ${localFinish}\n` : ""}    panels:
      - border: { style: none }
        layers:
          - type: image
            src: art
            size: [40mm, 40mm]
            fit: fill
            filters: [grayscale]
${elementFinish ? `            finish: ${elementFinish}\n` : ""}`;
}

function images(node: Node, out: Extract<Node, { kind: "image" }>[] = []) {
  if (node.kind === "image") out.push(node);
  if (node.kind === "group") for (const c of node.children) images(c, out);
  return out;
}

async function filterNames(pageFinish = "", assetFinish = "", elementFinish = "", localFinish = "") {
  const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#888888" } }).png().toBuffer();
  const r = await render({ yaml: doc(pageFinish, assetFinish, elementFinish, localFinish) }, { profile: "preview", layoutOnly: true, keepLists: true, assets: { art: png } });
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return images(r.lists![0].root)[0].filters;
}

describe("finish sugar", () => {
  const obj = (lpi: number) => `{ style: manga, lpi: ${lpi}, tones: [0.2, 0.3, 0.4] }`;

  it("uses page settings and appends manga after asset and element filters", async () => {
    const filters = await filterNames("manga");
    expect(filters.map((f) => f.name)).toEqual(["invert", "grayscale", "manga"]);
  });

  it("accepts finish on an individual page", async () => {
    expect((await filterNames("", "", "", "manga")).map((f) => f.name)).toContain("manga");
  });

  it("resolves precedence as element > asset > page, with none disabling it", async () => {
    expect((await filterNames("manga", "none")).some((f) => f.name === "manga")).toBe(false);
    expect((await filterNames("manga", "manga", "none")).some((f) => f.name === "manga")).toBe(false);
    const asset = await filterNames("none", obj(62));
    expect(asset.find((f) => f.name === "manga")?.opts?.lpi).toBe(62);
    const element = await filterNames("none", "none", obj(63));
    expect(element.find((f) => f.name === "manga")?.opts?.lpi).toBe(63);
  });
});

describe("manga finish regionTones", () => {
  it("validates regionTones schema strictly", () => {
    const base = { mangacli: 1, pages: [{ panels: [] }] };
    const valid = {
      style: "manga",
      regionTones: [
        { region: "sky", tone: 0.35 },
        { region: [0, 0, 100, 80], tone: "gradient" },
        { region: [[0, 0], [100, 0], [50, 80]], tone: { from: 0.5, to: 0.25, angle: "180deg" } },
      ],
    };
    expect(Document.safeParse({ ...base, page: { finish: valid } }).success).toBe(true);
    const invalids = [
      [{ region: "sky", tone: 1.2 }],
      [{ region: "sky", tone: -0.1 }],
      [{ region: "sky", tone: "bogus" }],
      [{ region: "sky", tone: { from: 0.5 } }],
      [{ region: "sky", tone: { from: 0.5, to: 1.5 } }],
      [{ region: "sky", tone: { from: 0.5, to: 0.2, extra: true } }],
      [{ region: "", tone: 0.4 }],
      [{ region: [0, 0, 0, 10], tone: 0.4 }],
      [{ region: [0, 0, 10, -5], tone: 0.4 }],
      [{ region: [[0, 0], [10, 10]], tone: 0.4 }],
      [{ region: "sky", tone: 0.4, unknown: 1 }],
    ];
    for (const regionTones of invalids) {
      expect(Document.safeParse({ ...base, page: { finish: { style: "manga", regionTones } } }).success).toBe(false);
    }
  });

  it("reports unknown named regionTones in strict validation instead of ignoring them", async () => {
    const png = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#000000" } }).png().toBuffer();
    const yaml = `mangacli: 1
page:
  size: [40mm, 40mm]
  bleed: 0
  color: mono
assets:
  art:
    src: art.png
    regions:
      sky: [0, 0, 200, 100]
pages:
  - number: false
    panels:
      - border: { style: none }
        layers:
          - type: image
            src: art
            fit: fill
            finish:
              style: manga
              regionTones:
                - region: missing-region
                  tone: 0.35
`;
    const r = await render({ yaml }, { profile: "preview", layoutOnly: true, strict: true, throwOnError: false, assets: { art: png } });
    expect(r.diagnostics.some((d) => d.code === "FINISH_UNKNOWN_REGION" && d.severity === "error")).toBe(true);

    const okYaml = yaml.replace("missing-region", "sky");
    const ok = await render({ yaml: okYaml }, { profile: "preview", layoutOnly: true, strict: true, throwOnError: false, assets: { art: png } });
    expect(ok.diagnostics.filter((d) => d.code === "FINISH_UNKNOWN_REGION")).toEqual([]);
  });

  it("gives two non-kept masses distinct tones while keepBeta stays black and highlights stay white", async () => {
    const width = 240;
    const height = 160;
    const data = new Uint8Array(width * height * 4);
    data.fill(255);
    const paint = (x0: number, y0: number, x1: number, y1: number, v: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = v;
      }
    };
    // Left mass (sky), middle mass (monster), right mass (shadow)
    paint(10, 20, 80, 140, 0);
    paint(90, 20, 150, 140, 0);
    paint(160, 20, 230, 140, 0);
    // White highlight inside monster
    paint(110, 50, 130, 70, 255);

    const out = await applyFilters(
      { data, width, height },
      [{
        name: "manga",
        args: [],
        opts: {
          betaMinSize: 1,
          lpi: 30,
          seed: 9,
          keepBeta: ["monster"],
          regionTones: [
            { region: "sky", tone: 0.35 },
            { region: [155, 15, 80, 130], tone: 0.65 },
          ],
        },
      }],
      0.05,
      {
        sourceRect: { x: 0, y: 0, w: width, h: height },
        regions: {
          sky: [5, 15, 80, 130],
          monster: [85, 15, 70, 130],
        },
      },
    );

    const blackFrac = (x0: number, y0: number, x1: number, y1: number) => {
      let b = 0, c = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (out.data[(y * width + x) * 4] === 0) b++;
        c++;
      }
      return b / c;
    };
    const skyFrac = blackFrac(20, 35, 70, 125);
    const monsterFrac = blackFrac(98, 80, 142, 125);
    const highlightFrac = blackFrac(114, 54, 126, 66);
    const shadowFrac = blackFrac(170, 35, 220, 125);
    expect(skyFrac).toBeGreaterThan(0.25);
    expect(skyFrac).toBeLessThan(0.45);
    expect(shadowFrac).toBeGreaterThan(0.55);
    expect(shadowFrac).toBeLessThan(0.75);
    expect(shadowFrac).toBeGreaterThan(skyFrac + 0.15);
    expect(monsterFrac).toBe(1);
    expect(highlightFrac).toBe(0);
  });

  it("enforces keepBeta > paper > regionTones precedence and last-wins among overlapping regionTones", async () => {
    const width = 160;
    const height = 160;
    const data = new Uint8Array(width * height * 4);
    data.fill(255);
    // Large black mass on top half, light-gray face patch on bottom half
    for (let y = 10; y < 80; y++) for (let x = 10; x < 150; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    for (let y = 95; y < 145; y++) for (let x = 20; x < 140; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 200;
    }
    const out = await applyFilters(
      { data, width, height },
      [{
        name: "manga",
        args: [],
        opts: {
          betaMinSize: 1,
          lpi: 30,
          seed: 9,
          keepBeta: [[10, 10, 45, 70]],
          paper: [[20, 95, 120, 50]],
          regionTones: [
            { region: [0, 0, 160, 160], tone: 0.7 },
            { region: [60, 0, 100, 160], tone: 0.3 },
          ],
        },
      }],
      0.05,
    );
    const blackFrac = (x0: number, y0: number, x1: number, y1: number) => {
      let b = 0, c = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (out.data[(y * width + x) * 4] === 0) b++;
        c++;
      }
      return b / c;
    };
    // Left part of black mass: keepBeta overrides regionTones -> pure black
    expect(blackFrac(18, 22, 48, 68)).toBe(1);
    // Right part of black mass: second regionTones (0.3) overrides first (0.7)
    expect(blackFrac(75, 22, 138, 68)).toBeLessThan(0.42);
    expect(blackFrac(75, 22, 138, 68)).toBeGreaterThan(0.2);
    // Bottom bright area: paper keeps it white despite overlapping regionTones
    expect(blackFrac(30, 105, 130, 135)).toBe(0);
  });

  it("evaluates directional region gradients in source coordinates across crops without horizontal banding", async () => {
    const width = 200;
    const height = 240;
    const makeBlack = (w: number, h: number) => {
      const d = new Uint8Array(w * h * 4);
      d.fill(255);
      for (let y = 10; y < h - 10; y++) for (let x = 10; x < w - 10; x++) {
        const i = (y * w + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = 0;
      }
      return d;
    };
    // Test smooth vertical gradient at web-like cell size (~6 px/cell at 60 lpi, mmPerPx=0.0706)
    const full = await applyFilters(
      { data: makeBlack(width, height), width, height },
      [{
        name: "manga",
        args: [],
        opts: {
          betaMinSize: 1,
          lpi: 60,
          seed: 9,
          regionTones: [{ region: [10, 10, 180, 220], tone: { from: 0.75, to: 0.3, angle: "180deg" } }],
        },
      }],
      0.0706,
      { sourceRect: { x: 0, y: 0, w: width, h: height } },
    );
    const bandFrac = (y0: number, y1: number) => {
      let b = 0, c = 0;
      for (let y = y0; y < y1; y++) for (let x = 30; x < 170; x++) {
        if (full.data[(y * width + x) * 4] === 0) b++;
        c++;
      }
      return b / c;
    };
    const bands: number[] = [];
    for (let y = 24; y <= 200; y += 22) bands.push(bandFrac(y, y + 22));
    expect(bands[0]).toBeGreaterThan(0.6);
    expect(bands[bands.length - 1]).toBeLessThan(0.42);
    // No abrupt horizontal cliff between adjacent 22px bands
    for (let i = 1; i < bands.length; i++) {
      expect(Math.abs(bands[i] - bands[i - 1])).toBeLessThan(0.11);
    }

    // Cropped right half of a horizontal gradient stays in the [0.5, 1.0] portion of [0.2, 0.8]
    const cropped = await applyFilters(
      { data: makeBlack(100, 120), width: 100, height: 120 },
      [{
        name: "manga",
        args: [],
        opts: {
          betaMinSize: 1,
          lpi: 30,
          seed: 9,
          regionTones: [{ region: [0, 0, 200, 120], tone: { from: 0.2, to: 0.8, angle: "90deg" } }],
        },
      }],
      0.05,
      { sourceRect: { x: 100, y: 0, w: 100, h: 120 } },
    );
    let leftB = 0, leftC = 0, rightB = 0, rightC = 0;
    for (let y = 25; y < 95; y++) {
      for (let x = 20; x < 45; x++) { if (cropped.data[(y * 100 + x) * 4] === 0) leftB++; leftC++; }
      for (let x = 60; x < 85; x++) { if (cropped.data[(y * 100 + x) * 4] === 0) rightB++; rightC++; }
    }
    expect(leftB / leftC).toBeGreaterThan(0.45);
    expect(rightB / rightC).toBeGreaterThan(leftB / leftC + 0.08);
  });

  it("supports px-suffixed named regions and aligns regionTones when crop is clamped at asset edge", async () => {
    const png = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#000000" } }).png().toBuffer();
    const yaml = `mangacli: 1
page:
  size: [40mm, 40mm]
  bleed: 0
  color: mono
assets:
  art:
    src: art.png
    regions:
      all: ["0px", "0px", "200px", "200px"]
pages:
  - number: false
    panels:
      - border: { style: none }
        layers:
          - type: image
            src: art
            fit: fill
            crop: [100, 0, 200, 200]
            finish:
              style: manga
              betaMinSize: 1mm
              regionTones:
                - region: all
                  tone: 0.3
`;
    const res = await render({ yaml }, { profile: "web", format: "png", assets: { art: png } });
    const raw = await sharp(res.pages[0]!.data).grayscale().raw().toBuffer({ resolveWithObject: true });
    const { data, info } = raw;
    // Measure right-edge band inside the image: if crop clamping was missed, right half would fall outside [0..200] and stay at default 0.7
    let b = 0, c = 0;
    for (let y = Math.round(info.height * 0.25); y < Math.round(info.height * 0.75); y++) {
      for (let x = Math.round(info.width * 0.7); x < Math.round(info.width * 0.85); x++) {
        if (data[y * info.width + x]! < 128) b++;
        c++;
      }
    }
    expect(b / c).toBeGreaterThan(0.2);
    expect(b / c).toBeLessThan(0.45);
  });

  it("applies regionTones across black beta, softRamp, and gray midtone while preserving strokes, highlights, and keepBeta", async () => {
    const w = 256;
    const h = 256;
    const mmPerPx = 25.4 / 600;
    const flatRepro = async (lum: number) => {
      const data = new Uint8Array(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        data[i * 4] = lum;
        data[i * 4 + 1] = lum;
        data[i * 4 + 2] = lum;
        data[i * 4 + 3] = 255;
      }
      const out = await applyFilters(
        { data, width: w, height: h },
        [{ name: "manga", args: [], opts: { regionTones: [{ region: [0, 0, w, h], tone: 0.35 }] } }],
        mmPerPx,
        { sourceRect: { x: 0, y: 0, w, h } },
      );
      let b = 0, c = 0;
      for (let y = 32; y < h - 32; y++) for (let x = 32; x < w - 32; x++) {
        if (out.data[(y * w + x) * 4] === 0) b++;
        c++;
      }
      return b / c;
    };
    const lum0 = await flatRepro(0);
    const lum82 = await flatRepro(82);
    expect(Math.abs(lum0 - 0.35)).toBeLessThan(0.05);
    expect(Math.abs(lum82 - 0.35)).toBeLessThan(0.05);
    expect(Math.abs(lum0 - lum82)).toBeLessThan(0.04);

    // Mixed black-to-gray sky (lum 2 at top -> lum 82 at bottom) with a white circle highlight and black ink line
    const skyData = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const lum = Math.round(2 + (80 * y) / (h - 1));
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        let v = lum;
        // White highlight circle at (50, 180), radius 16
        if ((x - 50) * (x - 50) + (y - 180) * (y - 180) <= 16 * 16) v = 255;
        // Thin black ink stroke across the lower gray region at y=200..202
        if (x >= 120 && x <= 220 && y >= 200 && y <= 202) v = 0;
        skyData[i] = skyData[i + 1] = skyData[i + 2] = v;
        skyData[i + 3] = 255;
      }
    }
    const skyOut = await applyFilters(
      { data: skyData, width: w, height: h },
      [{
        name: "manga",
        args: [],
        opts: {
          regionTones: [{ region: [0, 0, w, h], tone: { from: 0.45, to: 0.25, angle: "180deg" } }],
        },
      }],
      mmPerPx,
      { sourceRect: { x: 0, y: 0, w, h } },
    );
    const frac = (x0: number, y0: number, x1: number, y1: number) => {
      let b = 0, c = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (skyOut.data[(y * w + x) * 4] === 0) b++;
        c++;
      }
      return b / c;
    };
    const upper = frac(100, 20, 220, 70);
    const mid = frac(100, 100, 220, 150);
    const lower = frac(100, 160, 220, 192);
    // Continuously lightens downward with no dark belt at the black->gray transition
    expect(upper).toBeGreaterThan(0.36);
    expect(lower).toBeLessThan(upper - 0.05);
    expect(mid).toBeLessThanOrEqual(upper + 0.03);
    expect(mid).toBeGreaterThanOrEqual(lower - 0.03);
    // White highlight stays white; thin black ink line stays black
    expect(frac(42, 172, 58, 188)).toBe(0);
    expect(frac(130, 200, 210, 203)).toBeGreaterThan(0.9);
  });

  it("preserves diagonal regionTones gradients and small regionTones rectangles over uniform midtones without island absorption", async () => {
    const w = 256;
    const h = 256;
    const mmPerPx = 25.4 / 600;
    const gray = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      gray[i * 4] = 82;
      gray[i * 4 + 1] = 82;
      gray[i * 4 + 2] = 82;
      gray[i * 4 + 3] = 255;
    }

    // Diagonal gradient over the entire uniform gray image must not be wiped to paper white by removeToneIslands
    const diagOut = await applyFilters(
      { data: gray, width: w, height: h },
      [{
        name: "manga",
        args: [],
        opts: {
          regionTones: [{ region: [0, 0, w, h], tone: { from: 0.55, to: 0.2, angle: "135deg" } }],
        },
      }],
      mmPerPx,
      { sourceRect: { x: 0, y: 0, w, h } },
    );
    const diagFrac = (x0: number, y0: number, x1: number, y1: number) => {
      let b = 0, c = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (diagOut.data[(y * w + x) * 4] === 0) b++;
        c++;
      }
      return b / c;
    };
    const topLeft = diagFrac(16, 16, 96, 96);
    const bottomRight = diagFrac(160, 160, 240, 240);
    expect(topLeft).toBeGreaterThan(0.35);
    expect(bottomRight).toBeGreaterThan(0.12);
    expect(bottomRight).toBeLessThan(topLeft - 0.12);

    // Small rectangle (< 0.5 mm^2 = ~279 px at 600 dpi) over uniform gray must keep its requested tone
    const smallOut = await applyFilters(
      { data: gray, width: w, height: h },
      [{
        name: "manga",
        args: [],
        opts: {
          regionTones: [{ region: [120, 120, 16, 16], tone: 0.1 }],
        },
      }],
      mmPerPx,
      { sourceRect: { x: 0, y: 0, w, h } },
    );
    const smallFrac = (x0: number, y0: number, x1: number, y1: number) => {
      let b = 0, c = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (smallOut.data[(y * w + x) * 4] === 0) b++;
        c++;
      }
      return b / c;
    };
    const insideRect = smallFrac(121, 121, 135, 135);
    const outsideRect = smallFrac(20, 20, 80, 80);
    expect(outsideRect).toBeGreaterThan(0.5);
    expect(insideRect).toBeLessThan(0.25);
  });

  it("preserves regionTones density at native 600 dpi when mangaTempScale downscales a large image", async () => {
    // 50mm x 34mm at 600 dpi is ~1181x803 (~948k px). With maxOutputPixels=3_200_000,
    // mangaTempScale caps the working raster at 100k px (boost ~0.325, matching a 600 dpi spread
    // hitting the 16M cap). Halftone screening must still run at native 600 dpi rather than
    // aliasing into a ~50% checkerboard at the downscaled temp resolution.
    expect(mangaTempScale(1181, 803, 1, 3_200_000)).toBeLessThan(0.4);
    expect(mangaTempScale(8740, 6213, 1, 200_000_000)).toBeLessThan(0.6);

    const w = 600;
    const h = 408;
    const raw = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) {
      // Top half near-black (lum 4), bottom half mid-gray (lum 82)
      const lum = y < h / 2 ? 4 : 82;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        raw[i] = raw[i + 1] = raw[i + 2] = lum;
        raw[i + 3] = 255;
      }
    }
    // White highlight patch in bottom-right, solid keepBeta patch in top-right
    for (let y = 300; y < 380; y++) for (let x = 460; x < 560; x++) {
      const i = (y * w + x) * 4;
      raw[i] = raw[i + 1] = raw[i + 2] = 255;
    }
    const png = await sharp(raw, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
    const dataUri = `data:image/png;base64,${png.toString("base64")}`;

    const run = async (toneYaml: string) => {
      const doc = {
        mangacli: 1 as const,
        page: { size: ["50mm", "34mm"] as [string, string], bleed: "0mm" },
        assets: { img: { src: dataUri } },
        pages: [{
          id: "p1",
          layout: { rows: [{ height: 1, cols: [1] }] },
          panels: [{
            id: "a",
            bleed: ["top", "bottom", "left", "right"] as ("top" | "bottom" | "left" | "right")[],
            border: "none" as const,
            layers: [{
              image: "img",
              at: ["50%", "50%"] as [string, string],
              size: ["100%", "100%"] as [string, string],
              fit: "fill" as const,
              finish: {
                style: "manga" as const,
                keepBeta: [[460, 20, 100, 100]] as [number, number, number, number][],
                regionTones: [{ region: [0, 0, w, h] as [number, number, number, number], tone: JSON.parse(toneYaml) }],
              },
            }],
          }],
        }],
      };
      const res = await render(doc, {
        dpi: 600,
        colorMode: "mono",
        format: "png",
        crop: "trim",
        limits: { maxOutputPixels: 3_200_000 },
      });
      const { data, info } = await sharp(res.pages[0]!.data).raw().toBuffer({ resolveWithObject: true });
      const frac = (sx: number, sy: number, sw: number, sh: number) => {
        const x0 = Math.round((sx / w) * info.width);
        const y0 = Math.round((sy / h) * info.height);
        const x1 = Math.round(((sx + sw) / w) * info.width);
        const y1 = Math.round(((sy + sh) / h) * info.height);
        let b = 0, c = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          if (data[(y * info.width + x) * info.channels] === 0) b++;
          c++;
        }
        return b / c;
      };
      return { frac };
    };

    const flat = await run("0.35");
    expect(flat.frac(40, 40, 200, 100)).toBeGreaterThan(0.32);
    expect(flat.frac(40, 40, 200, 100)).toBeLessThan(0.38);
    expect(flat.frac(40, 240, 200, 100)).toBeGreaterThan(0.32);
    expect(flat.frac(40, 240, 200, 100)).toBeLessThan(0.38);
    // keepBeta stays solid black, white highlight stays white
    expect(flat.frac(480, 40, 60, 60)).toBeGreaterThan(0.99);
    expect(flat.frac(480, 320, 60, 60)).toBeLessThan(0.01);

    const grad = await run('{"from":0.46,"to":0.26,"angle":"180deg"}');
    const upper = grad.frac(40, 20, 200, 60);
    const lower = grad.frac(40, 330, 200, 60);
    expect(upper).toBeGreaterThan(0.41);
    expect(upper).toBeLessThan(0.48);
    expect(lower).toBeGreaterThan(0.23);
    expect(lower).toBeLessThan(0.31);
  });
});
