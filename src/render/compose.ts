// Page composition: layout all elements and build the display list (spec 4.12).
import polygonClipping from "polygon-clipping";
import { BLACK, WHITE, parseColor } from "../core/color.js";
import { DiagnosticBag } from "../core/diagnostics.js";
import { Rng } from "../core/random.js";
import { breakFaults } from "../text/layout.js";
import { parseAngle, toMm, UnitError } from "../core/units.js";
import { type ElemCtx, type Silhouette, placeCtx, tag } from "../elements/context.js";
import { type BalloonPlan, balloonGlyphRun, hasOffscreenTail, planBalloon, prepareBalloonObstacles, renderBalloon, renderConnected } from "../elements/balloon.js";
import { renderEffect } from "../elements/effects.js";
import type { GlyphRun } from "../elements/glyphs.js";
import { layoutImage } from "../elements/image.js";
import { inksToNodes } from "../elements/inkir.js";
import { renderMark } from "../elements/marks.js";
import { resolveRegion } from "../elements/region.js";
import { renderSfx, renderText } from "../elements/textel.js";
import { textValue } from "../elements/textstyle.js";
import type { FontRegistry } from "../fonts/registry.js";
import { miterFrameEdges } from "../geom/miter.js";
import { type PathData, flattenPath, offsetPolygon, parseSvgPath, distToPolyline, pointInPolygon, polygonArea, polyPath, smoothPath, transformPath } from "../geom/path.js";
import { type Matrix, type Rect, type Vec, applyMat, boundsOf, invertMat, lerp, matMul, rectInset, rectIntersect, rectOverlapArea, rot } from "../geom/vec.js";
import { inkLine, inkShape } from "../ink/shape.js";
import type { InkPoly } from "../ink/stroke.js";
import { isObj } from "../load/normalize.js";
import { type PageGeom, type PanelGeom, bookOf, computePageGeom, layoutPagePanels } from "../layout/page.js";
import { type RefTarget, RefRegistry, anchorOf, center, place, resolvePoint, sizeValue } from "../layout/place.js";
import { type EditStore, type ElementEdit, type LayoutEdit, pathKey, withEditStore } from "../layout/edit-info.js";
import { attachedBalloonCenter } from "../layout/balloon-attach.js";
import type { RElement, RPage, ResolvedDoc } from "../model/resolve.js";
import { parsePaint, resolveHand, resolvePen, resolveStroke } from "../model/values.js";
import { BODY_GENERATORS } from "../shapes/balloon.js";
import { defaultTextStyle, layoutText, parseLayoutText } from "../text/layout.js";
import { parseMarkup } from "../text/markup.js";
import { type AssetRegistry, resolveAssetBlend } from "./assets.js";
import { cleanClippedBalloonInk } from "./balloon-clip.js";
import { autoEdgeCutFits, balloonObstacleBounds, bodyPolygon, containBalloon, containsBalloon, cutCenter, cutDepth, cutSides, cutSize, frameClearance, overlapBalloonCenter, polygonFits, textPolygon, warnBalloonInGutter } from "./balloon-contain.js";
import type { DisplayList, GroupNode, Node, PathNode } from "./ir.js";
import { FILTER_NAMES, parseFilter } from "./filters.js";

type Obj = Record<string, unknown>;

export interface ComposeOptions {
  bag: DiagnosticBag;
  fonts: FontRegistry;
  assets: AssetRegistry;
  lang: string;
  defaultLang: string;
  draft: boolean;
  print: boolean;
  /** physical page number (1-based) & nombre */
  physical: number;
  nombre: number | null;
  outputDpi: (geom: PageGeom) => number;
  /** characters (names for the transcript) */
  characters?: Record<string, Record<string, unknown>>;
  /** record the geometry the browser editor needs (`info.elements[].edit`, `info.layoutEdit`) */
  editInfo?: boolean;
}

export interface PageLayoutInfo {
  geom: PageGeom;
  panels: { id: string; polygon: Vec[]; order: number; box: Rect }[];
  elements: { id: string; type: string; bbox: Rect; panel?: string; edit?: ElementEdit }[];
  /** with `editInfo`: the layout's dividers and where each panel's slot comes from */
  layoutEdit?: LayoutEdit;
  transcript: { panel?: string; id: string; type: string; who?: string; name?: string; as?: string; text: string; raw?: string }[];
  /** typesetting results per text-bearing element (inspect --text) */
  text: { id: string; lines: string[]; fontSize: number; fonts: string[]; autoBreaks: number; missing: string[] }[];
  /** the page number(s) printed on the page */
  number?: number | null;
}

interface Item {
  el: RElement;
  nodes: Node[];
  bbox: Rect;
  z: number;
  layer: number; // 0 normal, 1 balloon, 2 text/sfx
  source: number; // 0 panel 1 page
  panelIdx: number;
  listIdx: number;
  free: boolean;
  openClip?: Node["kind"] extends never ? never : import("../geom/path.js").PathData;
  filterClips?: import("../geom/path.js").PathData[];
  stackUnder?: boolean;
  lettering?: { el: RElement; bbox: Rect }[];
  glyphRuns?: GlyphRun[];
  /** the box the safe-area check reads instead of `bbox` (the lettering of a frame-cut balloon) */
  safetyBox?: Rect;
  mask?: { path: import("../geom/path.js").PathData; rule: "nonzero" | "evenodd" };
}

function elementTexts(el: RElement, lang: string, def: string): string[] {
  const out: string[] = [];
  if (el.props.text !== undefined) out.push(textValue(el.props.text, lang, def));
  if (el.children) for (const c of el.children) out.push(...elementTexts(c, lang, def));
  return out;
}

async function prepareFonts(page: RPage, o: ComposeOptions) {
  const jobs: [string, string][] = [];
  const add = (el: RElement) => {
    const font = (el.props.font as string) ?? (el.type === "sfx" ? "sfx" : el.type === "text" ? "narration" : "dialogue");
    for (const t of elementTexts(el, o.lang, o.defaultLang)) {
      jobs.push([font, t + "﹅・…"]);
      const fonts = [...t.matchAll(/<font=([^>\s]+)>/g)].map((m) => m[1]);
      for (const f of fonts) jobs.push([f, t]);
      if (isObj(el.props.ruby) && (el.props.ruby as Obj).font) jobs.push([(el.props.ruby as Obj).font as string, t]);
      const bold = o.fonts.boldName(font);
      if (bold && /<b>/.test(t)) jobs.push([bold, t]);
    }
    if (el.children) el.children.forEach(add);
  };
  for (const pn of page.panels) pn.elements.forEach(add);
  page.layers.forEach(add);
  for (const [f, t] of jobs) await o.fonts.prepare(f, t);
}

export async function composePage(doc: ResolvedDoc, page: RPage, physicalIndex: number, o: ComposeOptions): Promise<{ list: DisplayList; info: PageLayoutInfo }> {
  if (!o.editInfo) return composePageInner(doc, page, physicalIndex, o);
  const store: EditStore = { placements: new Map() };
  return withEditStore(store, () => composePageInner(doc, page, physicalIndex, o, store));
}

async function composePageInner(doc: ResolvedDoc, page: RPage, physicalIndex: number, o: ComposeOptions, store?: EditStore): Promise<{ list: DisplayList; info: PageLayoutInfo }> {
  const bag = o.bag;
  const diagnosticStart = bag.items.length;
  const book = bookOf(doc.doc);
  const geom = computePageGeom(page, physicalIndex, book, bag);
  const u = geom.units;
  const { area, panels } = page.type === "blank" ? { area: geom.baseFrame, panels: [] } : layoutPagePanels(page, geom, bag);
  await prepareFonts(page, o);
  const refs = new RefRegistry((ch) => ((doc.characters[ch]?.anchorPriority as string[]) ?? ["mouth", "face"]));
  const items: Item[] = [];
  const panelNodes: { pg: PanelGeom; clipped: Item[] }[] = [];
  const info: PageLayoutInfo = { geom, panels: panels.map((p) => ({ id: p.panel.id, polygon: p.polygon, order: p.order, box: p.box })), elements: [], transcript: [], text: [] };
  if (store?.layout) info.layoutEdit = store.layout;
  const balloonTips = new Map<string, { tip: Vec; root: Vec }[]>();
  const baseCtx = (pg?: PanelGeom): ElemCtx => ({
    u,
    geom,
    refs,
    bag,
    fonts: o.fonts,
    assets: o.assets,
    lang: o.lang,
    defaultLang: o.defaultLang,
    draft: o.draft,
    panel: pg,
    coordsBox: pg ? pg.box : geom.trim,
    panelPoly: pg ? flattenPath(panelClip(pg, panelShapePoly(pg, geom)), 0.05)[0]?.pts : undefined,
    characters: doc.characters,
    outputDpi: o.outputDpi(geom),
    finish: page.settings.finish,
  });
  const panelPriority = (p: PanelGeom) => p.panel.props.overlay ? 2 : p.panel.props.dominant ? 1 : 0;
  const drawOrder = panels.slice().sort((a, b) => ((a.panel.props.z as number) ?? 0) - ((b.panel.props.z as number) ?? 0) || panelPriority(a) - panelPriority(b) || a.order - b.order);

  // phase A: images (refs)
  const processed = new Map<string, Item>();
  const layoutGroup = async (els: RElement[], ctx: ElemCtx, panelIdx: number, source: number) => {
    for (const [i, el] of els.entries()) {
      // scatter items and marks drawn from assets are loaded up front (rendering is synchronous)
      const preload = async (e: RElement) => {
        if (e.type === "scatter") for (const it of (e.props.items as Obj[]) ?? []) if (typeof it.asset === "string") await ctx.assets.info(it.asset, [...e.path, "items"]);
        if (e.type === "mark" && e.props.kind === "asset" && typeof e.props.asset === "string") await ctx.assets.info(e.props.asset, [...e.path, "asset"]);
        for (const c of e.children ?? []) await preload(c);
      };
      await preload(el);
      if (el.type !== "image") continue;
      const coords = coordsFor(el, ctx, geom);
      const c2 = { ...ctx, coordsBox: coords };
      const defaultBox = ctx.panel ? ctx.panel.fullBox : geom.bleedBox;
      const r = await layoutImage(el, c2, defaultBox);
      processed.set(el.id, mkItem(el, r.nodes, r.bbox, panelIdx, i, source, ctx));
    }
  };
  for (const pg of drawOrder) await layoutGroup(pg.panel.elements, baseCtx(pg), drawOrder.indexOf(pg), 0);
  await layoutGroup(page.layers, baseCtx(), 0, 1);
  const checkArtCoverage = () => {
    for (const pg of panels) {
      const shape = panelShapePoly(pg, geom);
      const poly = shape === pg.polygon ? shape : flattenPath(panelClip(pg, shape), 0.02)[0]?.pts ?? [];
      if (poly.length < 3) continue;
      const eligible = (el: RElement) => {
        if (el.props.visible === false || el.props.opacity === 0) return false;
        const clip = el.props.clip;
        return !isObj(clip) || !Array.isArray(clip.to) || clip.to.includes(pg.panel.id);
      };
      const layers = [...pg.panel.elements, ...page.layers].filter(eligible);
      const images = layers.filter((el) => {
        const target = refs.get(el.id);
        if (el.type !== "image" || !target?.imagePx) return false;
        if (pg.panel.elements.includes(el)) return true;
        const visible = target.shape ?? rectPts(target.bbox);
        const ring = (pts: Vec[]): polygonClipping.Ring => pts.map((p) => [p.x, p.y]);
        return polygonClipping.intersection([ring(visible)], [ring(poly)]).length > 0;
      });
      if (!images.length) continue;
      // Only an explicit panel background counts, not the implicit paper canvas.
      if (pg.panel.props.__explicitBackground && parsePaint(pg.panel.props.background, { u, box: pg.box, seed: pg.panel.seed })) continue;
      const shapes = images.map((el) => refs.get(el.id)!.shape!).filter((shape) => shape?.length >= 3);
      const fills = layers.flatMap((el) => {
        const p = el.props;
        if ((p.opacity !== undefined && p.opacity !== 1) || p.mask !== undefined) return [];
        let ground: unknown;
        if (el.type === "fill" && (p.edge === undefined || p.edge === "clean")) ground = p.paint ?? "black";
        if (el.type === "effect" && p.clear === undefined) {
          if (p.kind === "beta-flash") ground = p.core ?? "paper";
          else if (["focus-lines", "speed-lines", "gloom-lines", "swirl-lines"].includes(String(p.kind))) ground = p.background;
        }
        const paint = parsePaint(ground, { u, box: pg.box, seed: el.seed });
        if (!paint || (paint.type === "solid" || paint.type === "tone" ? paint.color.a < 1 : paint.stops.some((s) => s.color.a < 1))) return [];
        const ctx = { ...baseCtx(pg.panel.elements.includes(el) ? pg : undefined), bag: new DiagnosticBag() };
        ctx.coordsBox = coordsFor(el, ctx, geom);
        const reg = resolveRegion(p.region, ctx, ctx.panel ? "panel" : "page", [...el.path, "region"]);
        return ctx.bag.hasErrors || reg.feather || reg.alphaOf ? [] : [reg];
      });
      const box = boundsOf(poly);
      let interior = 0;
      let uncovered = 0;
      for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) {
        const p = { x: box.x + (x + 0.5) * box.w / 100, y: box.y + (y + 0.5) * box.h / 100 };
        if (!pointInPolygon(p, poly)) continue;
        interior++;
        if (!shapes.some((s) => pointInPolygon(p, s)) && !fills.some((reg) => reg.contains(p))) uncovered++;
      }
      if (interior && uncovered / interior > 0.05) {
        const hint = "Drop size / use fit: cover with focus so the art fills the frame.";
        bag.warn("ART_LEAVES_VOID", `panel ${pg.panel.id}: ${(100 * uncovered / interior).toFixed(1)}% uncovered. ${hint}`, { elementId: pg.panel.id, pageId: page.id, path: pg.panel.path, hint });
      }
    }
  };
  for (const el of [...page.layers, ...panels.flatMap((pg) => pg.panel.elements)]) {
    if (el.type !== "image") continue;
    const target = refs.get(el.id);
    if (!target) continue;
    const clip = el.props.clip;
    const ids = isObj(clip) && Array.isArray(clip.to) ? clip.to : undefined;
    const sil = await imageSilhouette(target, baseCtx());
    const present: string[] = [];
    for (const pg of panels) {
      if (el.props.visible === false || el.props.opacity === 0 || (ids ? !ids.includes(pg.panel.id) : target.panelId !== undefined && target.panelId !== pg.panel.id)) continue;
      const shape = panelShapePoly(pg, geom);
      const poly = shape === pg.polygon ? shape : flattenPath(panelClip(pg, shape), 0.02)[0]?.pts ?? [];
      if (poly.length < 3) continue;
      const visible = target.shape ?? rectPts(target.bbox);
      if (sil && target.imagePx) {
        let hits = 0;
        for (let y = 0; y < sil.gh && hits < 3; y++) for (let x = 0; x < sil.gw && hits < 3; x++) {
          if (sil.alpha[y * sil.gw + x] <= 128) continue;
          const p = applyMat(target.imagePx.matrix, { x: (x + 0.5) * sil.w / sil.gw, y: (y + 0.5) * sil.h / sil.gh });
          if (pointInPolygon(p, visible) && pointInPolygon(p, poly)) hits++;
        }
        if (hits >= 3) present.push(pg.panel.id);
      } else {
        const ring = (pts: Vec[]): polygonClipping.Ring => pts.map((p) => [p.x, p.y]);
        if (polygonClipping.intersection([ring(visible)], [ring(poly)]).length) present.push(pg.panel.id);
      }
    }
    refs.setPanels(el.id, present);
  }

  // phase B: balloons plans, text, sfx, effects, fills, marks, draw
  const pageBalloons: { plan: BalloonPlan; panel?: string; order: number; idx: number; frame?: Vec[] }[] = [];
  const renderOthers = async (els: RElement[], ctx: ElemCtx, panelIdx: number, source: number) => {
    const plans: { plan: BalloonPlan; idx: number; textIndex: number }[] = [];
    const balloonIds = new Set(els.filter((e) => e.type === "balloon").map((e) => e.id));
    const p0 = (v: unknown) => (typeof v === "string" ? v.split(".")[0] : undefined);
    for (const [i, el] of els.entries()) {
      if (el.type === "image") continue;
      if (el.props.visible === false) continue;
      const c2 = { ...ctx, coordsBox: coordsFor(el, ctx, geom) };
      try {
        switch (el.type) {
          case "balloon":
            const plan = planBalloon(el, c2);
            plans.push({ plan, idx: i, textIndex: info.text.length });
            info.text.push(textInfo(el.id, plan.text));
            break;
          case "text": {
            const r = renderText(el, c2);
            info.text.push(textInfo(el.id, r.layout));
            processed.set(el.id, mkItem(el, r.nodes, r.bbox, panelIdx, i, source, ctx, r.glyphRuns));
            refs.add({ id: el.id, type: "text", bbox: r.bbox, anchors: {}, regions: {}, panelId: ctx.panel?.panel.id });
            break;
          }
          case "sfx": {
            const r = renderSfx(el, c2);
            processed.set(el.id, mkItem(el, r.nodes, r.bbox, panelIdx, i, source, ctx));
            refs.add({ id: el.id, type: "sfx", bbox: r.bbox, anchors: {}, regions: {}, panelId: ctx.panel?.panel.id });
            break;
          }
          case "mark": {
            // marks tied to the art are drawn before the balloons are placed, so balloons avoid them
            const refTo = [p0(el.props.target), p0(el.props.at), p0(el.props.anchorTo)].filter(Boolean) as string[];
            if (refTo.some((r) => balloonIds.has(r))) break;
            const r = await renderMisc(el, c2);
            processed.set(el.id, mkItem(el, r.nodes, r.bbox, panelIdx, i, source, ctx));
            break;
          }
          default:
            break;
        }
      } catch (e) {
        bag.error("RENDER_FAILED", `${el.id}: ${(e as Error).message}`, { path: el.path, elementId: el.id });
      }
    }
    // place balloons
    const sils = await silhouettes(refs, ctx);
    const mouths = balloonMouthObstacles(ctx, processed, drawOrder);
    const replan = (pl: BalloonPlan, props: Obj): BalloonPlan | null => {
      try {
        return planBalloon({ ...pl.el, props }, { ...ctx, bag: new DiagnosticBag(), coordsBox: coordsFor(pl.el, ctx, geom) });
      } catch {
        return null;
      }
    };
    placeBalloons(plans.map((p) => p.plan), ctx, refs, processed, mouths, sils, replan);
    ctx = { ...ctx, silhouettes: sils };
    // consecutive auto-placed lines of one speaker that end up side by side are joined (one tail)
    const linkedIds = new Set<string>();
    for (const x of plans) if (x.plan.props.connect) {
      linkedIds.add(x.plan.el.id);
      for (const c of (Array.isArray(x.plan.props.connect) ? x.plan.props.connect : [x.plan.props.connect]) as Obj[]) linkedIds.add(String(c.to));
    }
    for (let i = 1; i < plans.length; i++) {
      const a = plans[i - 1].plan;
      const b = plans[i].plan;
      if (a.explicit || b.explicit || !a.center || !b.center || linkedIds.has(a.el.id) || linkedIds.has(b.el.id)) continue;
      if (!a.props.who || a.props.who !== b.props.who || (a.props.as ?? "say") !== (b.props.as ?? "say") || b.props.autoConnect === false) continue;
      const ra = { x: a.center.x + a.outer.x, y: a.center.y + a.outer.y, w: a.outer.w, h: a.outer.h };
      const rb = { x: b.center.x + b.outer.x, y: b.center.y + b.outer.y, w: b.outer.w, h: b.outer.h };
      const gx = Math.max(0, Math.max(ra.x, rb.x) - Math.min(ra.x + ra.w, rb.x + rb.w));
      const gy = Math.max(0, Math.max(ra.y, rb.y) - Math.min(ra.y + ra.h, rb.y + rb.h));
      if (Math.hypot(gx, gy) > 4 * u.k) continue;
      b.props = { ...b.props, connect: { to: a.el.id, style: "overlap" } };
      linkedIds.add(a.el.id);
      linkedIds.add(b.el.id);
    }
    const occupied: Rect[] = [];
    for (const { plan, textIndex } of [...plans].sort((a, b) => Number(b.plan.explicit) - Number(a.plan.explicit))) {
      containBalloon(plan, ctx, props => replan(plan, props), plan.explicit || linkedIds.has(plan.el.id) ? [] : occupied);
      if (plan.center) occupied.push(boundsOf(bodyPolygon(plan)));
      info.text[textIndex] = textInfo(plan.el.id, plan.text);
      if (plan.dialogueExceedsMaxSize) ctx.bag.warn("BALLOON_TOO_LARGE", `balloon ${plan.el.id} exceeds maxSize at the dialogue font size`, { path: plan.el.path, elementId: plan.el.id });
    }
    pageBalloons.push(...plans.map(({ plan, idx }) => ({ plan, idx, panel: ctx.panel?.panel.id, order: ctx.panel?.order ?? panels.length, frame: plan.edgeCut ? ctx.panelPoly : undefined })));
    const consumed = new Set<string>();
    const balloonPlans = plans.map(p => p.plan);
    prepareBalloonObstacles(balloonPlans);
    const byId = new Map(plans.map((x) => [x.plan.el.id, x]));
    for (const { plan, idx } of plans) {
      const cn = plan.props.connect;
      const list = Array.isArray(cn) ? cn : cn ? [cn] : [];
      for (const c of list as Obj[]) {
        const other = byId.get(String(c.to));
        if (!other) {
          bag.error("REF_NOT_FOUND", `connect target "${c.to}" not found in the same panel`, { path: [...plan.el.path, "connect"] });
          continue;
        }
        const style = (c.style as string) ?? "overlap";
        const original = plan.center;
        try {
          const c2 = { ...ctx, coordsBox: coordsFor(plan.el, ctx, geom) };
          let position = original;
          if (style === "overlap") {
            const obstacles = [...mouths, ...balloonPlans.filter(p => p !== plan && p !== other.plan).flatMap(balloonObstacleBounds)];
            position = overlapBalloonCenter(other.plan, plan, c2, obstacles, consumed.has(plan.el.id));
            if (position && position !== original) {
              plan.center = position;
              prepareBalloonObstacles(balloonPlans);
            }
          }
          const r = position ? renderConnected(other.plan, plan, style, c.width, c2) : null;
          if (!r) {
            bag.info("BALLOON_CONNECT_DISJOINT", `connected balloons ${other.plan.el.id} and ${plan.el.id} could not be merged; drawn separately`, { path: [...plan.el.path, "connect"], elementId: plan.el.id });
            continue;
          }
          processed.set(other.plan.el.id, mkItem(other.plan.el, r.nodes, r.bbox, panelIdx, Math.min(idx, other.idx), source, ctx, [balloonGlyphRun(other.plan), balloonGlyphRun(plan)]));
          refs.add({ id: plan.el.id, type: "balloon", bbox: r.bbox, anchors: {}, regions: {}, panelId: ctx.panel?.panel.id, shape: r.contour });
          refs.add({ id: other.plan.el.id, type: "balloon", bbox: r.bbox, anchors: {}, regions: {}, panelId: ctx.panel?.panel.id, shape: r.contour });
          consumed.add(plan.el.id);
          consumed.add(other.plan.el.id);
        } catch (e) {
          bag.error("RENDER_FAILED", `${plan.el.id}: ${(e as Error).message}`, { path: plan.el.path, elementId: plan.el.id });
        } finally {
          if (!consumed.has(plan.el.id) && plan.center !== original) {
            plan.center = original;
            prepareBalloonObstacles(balloonPlans);
          }
        }
      }
    }
    // after overlap connects have moved balloons to their final place
    warnBalloonsNearFaces(balloonPlans, ctx, refs);
    for (const { plan, idx } of plans) {
      if (consumed.has(plan.el.id)) continue;
      try {
        const r = renderBalloon(plan, { ...ctx, coordsBox: coordsFor(plan.el, ctx, geom) });
        if (store && r.tips) balloonTips.set(plan.el.id, r.tips);
        warnBalloonInGutter(plan.el, r.contour, ctx);
        const item = mkItem(plan.el, r.nodes, r.bbox, panelIdx, idx, source, ctx, [balloonGlyphRun(plan)]);
        if (plan.edgeCut && plan.text.plain) item.safetyBox = boundsOf(textPolygon(plan));
        processed.set(plan.el.id, item);
        refs.add({ id: plan.el.id, type: "balloon", bbox: r.bbox, anchors: {}, regions: {}, panelId: ctx.panel?.panel.id, shape: r.contour });
      } catch (e) {
        bag.error("RENDER_FAILED", `${plan.el.id}: ${(e as Error).message}`, { path: plan.el.path, elementId: plan.el.id });
      }
    }
    // effects etc (after refs exist)
    for (const [i, el] of els.entries()) {
      if (["image", "balloon", "text", "sfx"].includes(el.type) || el.props.visible === false || processed.has(el.id)) continue;
      const c2 = { ...ctx, coordsBox: coordsFor(el, ctx, geom) };
      try {
        const nodes = await renderMisc(el, c2);
        info.elements.push(...(nodes.elements ?? []).map(({ id, type, bbox, transform }) => ({ id, type, bbox: transform ? boundsOf(rectPts(bbox).map((p) => applyMat(transform, p))) : bbox, panel: ctx.panel?.panel.id })));
        const item = mkItem(el, nodes.nodes, nodes.bbox, panelIdx, i, source, ctx, nodes.glyphRuns);
        const descendants = (parent: RElement): RElement[] => (parent.children ?? []).flatMap((child) => [child, ...descendants(child)]);
        item.lettering = descendants(el).flatMap((child) => {
          const layout = nodes.elements?.find((e) => e.id === child.id);
          return layout && ["balloon", "text", "sfx"].includes(child.type) ? [{ el: child, bbox: layout.transform ? boundsOf(rectPts(layout.bbox).map((p) => applyMat(layout.transform!, p))) : layout.bbox }] : [];
        });
        processed.set(el.id, item);
      } catch (e) {
        bag.error("RENDER_FAILED", `${el.id}: ${(e as Error).message}`, { path: el.path, elementId: el.id });
      }
    }
  };
  for (const pg of drawOrder) await renderOthers(pg.panel.elements, baseCtx(pg), drawOrder.indexOf(pg), 0);
  await renderOthers(page.layers, baseCtx(), 0, 1);
  checkArtCoverage();
  const linkedBalloons = new Set<string>();
  for (const { plan } of pageBalloons) {
    const cn = plan.props.connect;
    for (const c of (Array.isArray(cn) ? cn : cn ? [cn] : []) as Obj[]) {
      linkedBalloons.add(plan.el.id);
      linkedBalloons.add(String(c.to));
    }
  }
  const bodies = pageBalloons
    .filter(({ plan }) => plan.center && !linkedBalloons.has(plan.el.id) && plan.props.as !== "aside" && plan.props.shape !== "none" && (!isObj(plan.props.shape) || plan.props.shape.kind !== "none"))
    .sort((a, b) => a.order - b.order || a.idx - b.idx)
    .map((balloon) => {
      const { plan } = balloon;
      const angle = plan.props.rotate !== undefined ? parseAngle(plan.props.rotate as string) : 0;
      const cr = Math.cos(angle);
      const sr = Math.sin(angle);
      const body = plan.body.contour.pts.map((q) => ({ x: q.x * cr - q.y * sr + plan.center!.x, y: q.x * sr + q.y * cr + plan.center!.y }));
      // a frame-cut body shows only inside its panel
      const shown = balloon.frame ? polygonClipping.intersection([body.map((q) => [q.x, q.y] as [number, number])], [balloon.frame.map((q) => [q.x, q.y] as [number, number])]).flat(2).map(([x, y]) => ({ x, y })) : [];
      const bounds = boundsOf(shown.length ? shown : body);
      return { ...balloon, bounds };
    });
  const tolerance = 1 * u.k;
  for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
    const a = bodies[i];
    const b = bodies[j];
    const ar = a.bounds;
    const br = b.bounds;
    const overlap = Math.min(ar.x + ar.w, br.x + br.w) - Math.max(ar.x, br.x) > tolerance && Math.min(ar.y + ar.h, br.y + br.h) - Math.max(ar.y, br.y) > tolerance;
    const where = (v: typeof a) => `${v.plan.el.id} (panel ${v.panel ?? "page"})`;
    const at = { path: b.plan.el.path, elementId: b.plan.el.id };
    if (overlap) bag.warn("BALLOON_OVERLAP", `balloon bodies ${where(a)} and ${where(b)} overlap`, at);
    const ac = center(ar);
    const bc = center(br);
    const ahead = geom.rtl ? bc.x - ac.x : ac.x - bc.x;
    const higher = ac.y - bc.y;
    // Separate panels already have their own reading order; compare across them only at overlaps.
    if ((overlap || a.panel === b.panel) && ((higher > tolerance && ahead >= 0) || (overlap && ahead > tolerance && higher >= 0))) {
      bag.warn("BALLOON_READING_ORDER", `balloon ${where(b)} reads before earlier balloon ${where(a)} by its position`, at);
    }
  }

  // where the editor can move, size and turn an element (spec 12.3.12)
  const editOf = (el: RElement, ctx: ElemCtx): ElementEdit | undefined => {
    const p = el.props;
    const fontSize = (() => {
      try {
        return p.fontSize !== undefined && p.fontSize !== "auto" ? toMm(p.fontSize as string, u) : undefined;
      } catch {
        return undefined;
      }
    })();
    const offsetOf = (frame: Rect): Vec => {
      if (!Array.isArray(p.offset)) return { x: 0, y: 0 };
      try {
        return { x: toMm(p.offset[0] as string, { ...u, base: frame.w }), y: toMm(p.offset[1] as string, { ...u, base: frame.h }) };
      } catch {
        return { x: 0, y: 0 };
      }
    };
    if (el.type === "balloon") {
      const plan = pageBalloons.find((b) => b.plan.el.id === el.id)?.plan;
      if (!plan?.center) return undefined;
      const frame = coordsFor(el, { ...ctx, bag: new DiagnosticBag() }, geom);
      const uv = anchorOf(p);
      const box = { x: plan.center.x + plan.outer.x, y: plan.center.y + plan.outer.y, w: plan.outer.w, h: plan.outer.h };
      const rotate = p.rotate !== undefined ? parseAngle(p.rotate as string) : 0;
      const cr = Math.cos(rotate);
      const sr = Math.sin(rotate);
      const pts = plan.body.contour.pts;
      const step = Math.max(1, Math.ceil(pts.length / 96));
      const body = pts.filter((_, i) => i % step === 0).map((q) => ({ x: q.x * cr - q.y * sr + plan.center!.x, y: q.x * sr + q.y * cr + plan.center!.y }));
      const bb = boundsOf(pts);
      return {
        frame,
        at: { x: box.x + box.w * uv[0], y: box.y + box.h * uv[1] },
        offset: offsetOf(frame),
        uv,
        box,
        rotate,
        pivot: plan.center,
        size: [bb.w, bb.h],
        fontSize: plan.text.fontSize,
        body,
        center: plan.center,
        tails: balloonTips.get(el.id),
        attached: p.attach !== undefined ? p.attach !== "none" : p.as === "narration",
      };
    }
    const rec = store!.placements.get(pathKey(el.path));
    if (!rec) return undefined;
    // a negative scale mirrors the box about the anchor: the anchor sits at the other side of it
    const w = rec.w * Math.abs(rec.scale[0]);
    const h = rec.h * Math.abs(rec.scale[1]);
    const uv: [number, number] = [rec.scale[0] < 0 ? 1 - rec.uv[0] : rec.uv[0], rec.scale[1] < 0 ? 1 - rec.uv[1] : rec.uv[1]];
    const box = { x: rec.at.x - w * uv[0], y: rec.at.y - h * uv[1], w, h };
    const text = info.text.find((x) => x.id === el.id);
    return { frame: rec.frame, at: rec.at, offset: rec.offset, uv, box, rotate: rec.rotate, pivot: rec.at, size: [w, h], scale: rec.scale, fontSize: text?.fontSize ?? fontSize };
  };

  // collect items
  for (const pg of drawOrder) {
    const clipped: Item[] = [];
    let glyphClip: polygonClipping.Polygon | undefined;
    for (const el of pg.panel.elements) {
      collectTranscript(el, pg.panel.id, info, o);
      const it = processed.get(el.id);
      if (!it) continue;
      // clip: auto — a balloon may lie over a frame line between panels, but one that runs past
      // the outer edge of the panel area is cut by the frame there, as lettering usually is
      const contained = containsBalloon(el, baseCtx(pg));
      if (it.free && contained) {
        const poly = panelShapePoly(pg, geom);
        it.openClip = panelClip(pg, poly);
      } else if (it.free && el.type === "balloon" && el.props.clip === "auto" && crossesOuterEdge(pg, it.bbox, u.k)) it.free = false;
      if (it.free) {
        if (isObj(el.props.clip) && !Array.isArray(el.props.clip.to)) it.openClip = openClipPath(pg, el.props.clip as Obj, geom, u);
        items.push(it);
      } else {
        clipped.push(it);
      }
      if ((!it.free || contained) && it.glyphRuns?.length) {
        const clip = glyphClip ??= panelGlyphClip(pg, geom);
        const mask = it.mask && pathArea(it.mask.path, it.mask.rule);
        for (const run of it.glyphRuns) {
          const glyph = run.glyphs.find((g) => glyphLeavesPanel(g.path, run.transform, clip, mask));
          if (glyph) bag.warn("TEXT_CLIPPED", `${run.el.id}: 「${glyph.char}」 is cut by the panel frame`, { path: run.el.path, elementId: run.el.id, pageId: page.id });
        }
      }
      info.elements.push({ id: el.id, type: el.type, bbox: it.bbox, panel: pg.panel.id, ...(store && { edit: editOf(el, baseCtx(pg)) }) });
    }
    clipped.sort((a, b) => a.z - b.z || a.listIdx - b.listIdx);
    panelNodes.push({ pg, clipped });
  }
  for (const el of page.layers) {
    collectTranscript(el, undefined, info, o);
    const it = processed.get(el.id);
    if (!it) continue;
    it.free = true;
    it.stackUnder = el.props.stack === "under";
    items.push(it);
    info.elements.push({ id: el.id, type: el.type, bbox: it.bbox, ...(store && { edit: editOf(el, baseCtx()) }) });
  }

  for (const it of items) {
    const clip = it.el.props.clip;
    if (!isObj(clip) || !Array.isArray(clip.to)) continue;
    const targets: PanelGeom[] = [];
    for (const id of new Set(clip.to)) {
      const pg = panels.find((p) => p.panel.id === id);
      if (pg) targets.push(pg);
      else bag.error("REF_NOT_FOUND", `unknown panel ${id}`, { path: [...it.el.path, "clip", "to"], elementId: it.el.id, pageId: page.id });
    }
    it.openClip = targets.flatMap((pg) => openClipPath(pg, clip, geom, u));
    const panelPolys = targets.map((pg) => {
      const poly = panelShapePoly(pg, geom);
      const pts = poly !== pg.polygon ? flattenPath(panelClip(pg, poly), 0.02)[0]?.pts ?? [] : poly;
      return [pts.map((p) => [p.x, p.y] as [number, number])];
    });
    const panelUnion = panelPolys.length ? polygonClipping.union(panelPolys[0], ...panelPolys.slice(1)) : [];
    const bleedPoly = [rectPts(geom.bleedBox).map((p) => [p.x, p.y] as [number, number])];
    const envelope = targets.length ? boundsOf(targets.flatMap((pg) => pg.polygon)) : geom.bleedBox;
    if ((clip.open as string[] | undefined)?.length && targets.length) {
      const envelopePoly = [rectPts(envelope).map((p) => [p.x, p.y] as [number, number])];
      const withoutGutters = multiPolyPath(polygonClipping.union(polygonClipping.difference(bleedPoly, envelopePoly), panelUnion));
      it.nodes = [{ kind: "group", clip: withoutGutters, clipRule: "nonzero", children: it.nodes }];
      (it.filterClips ??= []).push(withoutGutters);
    }
    if (it.el.props.stack !== "art") continue;
    for (const pg of targets) {
      const group = panelNodes.find((p) => p.pg === pg)!;
      group.clipped.push({ ...it, nodes: [{ kind: "group", clip: it.openClip, clipRule: "nonzero", children: it.nodes }] });
      group.clipped.sort((a, b) => a.z - b.z || a.listIdx - b.listIdx);
    }
    if ((clip.open as string[] | undefined)?.length) {
      const interiors = targets.map((pg, i) => {
        const interior = { ...envelope };
        const inset = toMm(((pg.panel.props.border as Obj)?.width as string) ?? `${0.5 * geom.k}mm`, u) / 2;
        for (const side of clip.open as string[]) {
          if (side === "top") { interior.y += inset; interior.h -= inset; }
          if (side === "bottom") interior.h -= inset;
          if (side === "left") { interior.x += inset; interior.w -= inset; }
          if (side === "right") interior.w -= inset;
        }
        return polygonClipping.intersection(panelPolys[i], [rectPts(interior).map((p) => [p.x, p.y] as [number, number])]);
      });
      const interiorUnion = interiors.length ? polygonClipping.union(interiors[0], ...interiors.slice(1)) : [];
      const outside = multiPolyPath(polygonClipping.difference(bleedPoly, interiorUnion));
      const needsBackdrop = (node: Node): boolean => node.kind === "group" && (!!node.blend && node.blend !== "normal" || node.children.some(needsBackdrop));
      it.nodes = [{ kind: "group", clip: outside, clipRule: "nonzero", children: [{ kind: "group", isolate: !it.nodes.some(needsBackdrop), children: it.nodes }] }];
      (it.filterClips ??= []).push(outside);
    } else it.nodes = [];
  }

  // build tree
  const root: GroupNode = { kind: "group", children: [] };
  const background = page.settings.background ?? "paper";
  const bgImage = isObj(background) && typeof background.image === "string" ? background : undefined;
  const bgPath = [...page.path, "background"];
  const bgPaint = parsePaint(bgImage ? "paper" : background, { u, box: geom.bleedBox, seed: page.seed, bag, path: bgPath });
  const bgTag = { elementId: page.id, elementType: "page", role: "background" as const, separation: "background" };
  const pageBackground: Node[] = bgPaint ? [{ kind: "path", path: polyPath(rectPts(geom.bleedBox), true), fillRule: "nonzero", paint: bgPaint, tag: bgTag }] : [];
  if (bgImage) {
    const box = bgImage.bleed === "all" ? geom.bleedBox : geom.trim;
    const el: RElement = {
      id: page.id, type: "page", path: bgPath, seed: page.seed,
      props: { src: bgImage.image, fit: bgImage.fit, separation: "background" },
    };
    const { nodes } = await layoutImage(el, baseCtx(), box, "background");
    pageBackground.push({ kind: "group", clip: polyPath(rectPts(box), true), children: nodes, tag: bgTag });
  }
  const gutterFill = page.settings.gutterFill ?? "paper";
  if (gutterFill !== "none" && (bgImage || gutterFill !== "paper")) {
    const path = gutterPath(area, panels, geom);
    const paint = parsePaint(gutterFill, { u, box: area, seed: page.seed, bag, path: [...page.path, "gutterFill"] });
    if (path.length && paint) pageBackground.push({ kind: "path", path, fillRule: "evenodd", paint, tag: bgTag });
  }
  if (page.settings.mood !== "flashback") {
    const flashbackPanels = panels.filter((pg) => pg.panel.props.mood === "flashback" && pg.panel.props.visible !== false && pg.polygon.length >= 3 && Math.abs(polygonArea(pg.polygon)) > 1e-8);
    const frame = [rectPts(area).map(({ x, y }) => [x, y] as [number, number])];
    const regions = flashbackPanels.flatMap((pg) => {
      const interior = polygonClipping.union(frame, ...flashbackGutters(pg, panels));
      return [...polygonClipping.intersection(flashbackRegion(pg, panels, area, page, geom), interior), ...flashbackMargins(pg, panels, geom)];
    });
    if (regions.length) {
      const interiors = panelOutlines(panels, geom);
      const surround = polygonClipping.difference(polygonClipping.union(regions[0], ...regions.slice(1)), ...interiors);
      pageBackground.push({ kind: "path", path: multiPolyPath(surround), fillRule: "nonzero", paint: { type: "solid", color: BLACK }, tag: bgTag });
    }
  }
  for (const it of items.filter((i) => i.stackUnder)) root.children.push(it.openClip ? { kind: "group", clip: it.openClip, clipRule: "nonzero", children: it.nodes } : { kind: "group", children: it.nodes });
  for (const { pg, clipped } of panelNodes) {
    if (pg.panel.props.visible === false) continue;
    root.children.push(...panelTree(pg, clipped, geom, bgPaint, !!bgImage, bag));
  }
  const free = items.filter((i) => !i.stackUnder);
  free.sort((a, b) => a.z - b.z || a.layer - b.layer || a.source - b.source || a.panelIdx - b.panelIdx || (a.layer === 1 && b.layer === 1 ? b.listIdx - a.listIdx : a.listIdx - b.listIdx));
  for (const it of free) {
    let nodes = it.nodes;
    const pg = it.source === 0 ? drawOrder[it.panelIdx] : undefined;
    if (pg) nodes = compositeNodes(nodes, pg.panel.props, bag, pg.panel.path);
    if (nodes !== it.nodes) {
      for (const clip of it.filterClips ?? []) nodes = [{ kind: "group", clip, clipRule: "nonzero", children: nodes }];
    }
    if (pg && containsBalloon(it.el, baseCtx(pg))) {
      const poly = panelShapePoly(pg, geom);
      nodes = [...nodes, ...borderNodes(pg, poly, poly !== pg.polygon, geom, bag)];
    }
    if (it.openClip) root.children.push({ kind: "group", clip: it.openClip, clipRule: "nonzero", children: it.el.type === "balloon" ? cleanClippedBalloonInk(it.openClip)(nodes) : nodes, tag: pg && containsBalloon(it.el, baseCtx(pg)) ? { elementId: pg.panel.id, elementType: "panel", role: "art", separation: "art" } : undefined });
    else root.children.push(...nodes);
  }
  const nombre = await nombreNodes(doc, page, geom, o, panels);
  const furniture = [...await hashiraNodes(page, geom, o, panels, info, nombre), ...nombre];
  const pageFiltered = page.settings.invert === true || (Array.isArray(page.settings.filters) && page.settings.filters.length > 0);
  if (!pageFiltered) root.children.push(...furniture);
  const list: DisplayList = {
    version: 1,
    page: { id: page.id, index: page.index },
    size: { width: geom.bleedBox.w, height: geom.bleedBox.h },
    boxes: { bleed: geom.bleedBox, trim: geom.trim, baseFrame: geom.baseFrame, safe: geom.safe },
    background: bgPaint,
    root: { kind: "group", transform: [1, 0, 0, 1, geom.bleed, geom.bleed], children: [...pageBackground, root] },
  };
  if (pageFiltered) list.root.children = [...compositeNodes(list.root.children, page.settings, bag, page.path), ...furniture];
  // safe area / fold checks
  checkPanelOcclusion(items, panelNodes, geom, bag, page);
  checkTextSafety(items.concat(panelNodes.flatMap((p) => p.clipped)), geom, bag, page);
  for (const d of bag.items.slice(diagnosticStart)) d.pageId ??= page.id;
  return { list, info };
}

function rectPts(r: Rect): Vec[] {
  return [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
}

function compositeNodes(nodes: Node[], props: Obj, bag: DiagnosticBag, path: (string | number)[]): Node[] {
  const filters = ((props.filters ?? []) as unknown[]).flatMap((f, i) => {
    const parsed = parseFilter(f);
    if (parsed && FILTER_NAMES.has(parsed.name)) return [parsed];
    bag.error("SCHEMA_ENUM", `unknown composite filter ${JSON.stringify(f)}`, { path: [...path, "filters", i] });
    return [];
  });
  if (props.invert === true) filters.push({ name: "invert", args: [] });
  if (!filters.length) return nodes;
  const exclude = (props.exclude ?? ["balloons", "text"]) as string[];
  const kinds: Record<string, string> = { balloon: "balloons", text: "text", sfx: "sfx", effect: "effects", image: "images" };
  const split = (ns: Node[]): [Node[], Node[]] => {
    const yes: Node[] = [], no: Node[] = [];
    for (const node of ns) {
      if (node.tag && exclude.includes(kinds[node.tag.elementType])) no.push(node);
      else if (node.kind === "group" && !node.filters?.length) {
        const [a, b] = split(node.children);
        if (a.length) yes.push({ ...node, children: a });
        if (b.length) no.push({ ...node, children: b });
      } else yes.push(node);
    }
    return [yes, no];
  };
  const [included, excluded] = split(nodes);
  return [{ kind: "group", filters, children: included }, ...excluded];
}

function multiPolyPath(polys: polygonClipping.MultiPolygon) {
  return polys.flatMap((poly) => poly.flatMap((ring) => polyPath(ring.map(([x, y]) => ({ x, y })), true)));
}
function flashbackGutters(pg: PanelGeom, panels: PanelGeom[]): polygonClipping.Polygon[] {
  const pieces: polygonClipping.Polygon[] = [];
  const sign = polygonArea(pg.polygon) > 0 ? 1 : -1;
  for (let i = 0; i < pg.polygon.length; i++) {
    const a = pg.polygon[i], b = pg.polygon[(i + 1) % pg.polygon.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-8) continue;
    const n = { x: sign * (b.y - a.y) / len, y: sign * (a.x - b.x) / len };
    const dot = (p: Vec) => p.x * n.x + p.y * n.y;
    const tangent = (p: Vec) => -n.y * p.x + n.x * p.y;
    const ta = tangent(a), tb = tangent(b), edge = dot(a);
    for (const other of panels) {
      if (other === pg || other.panel.props.visible === false || other.polygon.length < 3) continue;
      const gap = Math.min(...other.polygon.map(dot)) - edge;
      const ts = other.polygon.map(tangent);
      const lo = Math.max(Math.min(ta, tb), Math.min(...ts));
      const hi = Math.min(Math.max(ta, tb), Math.max(...ts));
      if (gap <= 0.01 || hi - lo <= 0.01) continue;
      const p = { x: a.x - n.y * (lo - ta), y: a.y + n.x * (lo - ta) };
      const q = { x: a.x - n.y * (hi - ta), y: a.y + n.x * (hi - ta) };
      pieces.push([[p, q, { x: q.x + n.x * gap, y: q.y + n.y * gap }, { x: p.x + n.x * gap, y: p.y + n.y * gap }].map(({ x, y }) => [x, y])]);
    }
  }
  return pieces;
}
function flashbackMargins(pg: PanelGeom, panels: PanelGeom[], geom: PageGeom): polygonClipping.MultiPolygon {
  const pieces: polygonClipping.MultiPolygon = [];
  const ring = (poly: Vec[]): polygonClipping.Ring => poly.map(({ x, y }) => [x, y]);
  const bleed = geom.bleedBox;
  const dominantCuts: polygonClipping.Polygon[] = [];
  for (const other of panels) {
    if (!other.panel.props.dominant || other === pg || other.panel.props.visible === false) continue;
    const sign = polygonArea(other.polygon) > 0 ? 1 : -1;
    for (let i = 0; i < other.polygon.length; i++) {
      const a = other.polygon[i], b = other.polygon[(i + 1) % other.polygon.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1e-8) continue;
      const n = { x: sign * (b.y - a.y) / len, y: sign * (a.x - b.x) / len };
      const distance = (p: Vec) => (p.x - a.x) * n.x + (p.y - a.y) * n.y;
      const gap = Math.min(...pg.polygon.map(distance));
      if (gap <= 0.01) continue;
      const tangent = (p: Vec) => (p.x - a.x) * -n.y + (p.y - a.y) * n.x;
      const ts = pg.polygon.map(tangent);
      if (Math.max(...ts) <= 0 || Math.min(...ts) >= len) continue;
      const reach = 4 * (bleed.w + bleed.h);
      const p = { x: a.x + n.x * gap / 2 + n.y * reach, y: a.y + n.y * gap / 2 - n.x * reach };
      const q = { x: p.x - 2 * n.y * reach, y: p.y + 2 * n.x * reach };
      dominantCuts.push([ring([p, q, { x: q.x + n.x * reach, y: q.y + n.y * reach }, { x: p.x + n.x * reach, y: p.y + n.y * reach }])]);
    }
  }
  const sign = polygonArea(pg.polygon) > 0 ? 1 : -1;
  for (let i = 0; i < pg.polygon.length; i++) {
    const a = pg.polygon[i], b = pg.polygon[(i + 1) % pg.polygon.length];
    const nx = sign * (b.y - a.y), ny = sign * (a.x - b.x);
    if (Math.hypot(nx, ny) < 1e-8) continue;
    if (pg.polygon.some((p) => (p.x - a.x) * nx + (p.y - a.y) * ny > 1e-8)) continue;
    const horizontal = Math.abs(nx) >= Math.abs(ny);
    const positive = (horizontal ? nx : ny) > 0;
    const target = horizontal ? bleed.x + (positive ? bleed.w : 0) : bleed.y + (positive ? bleed.h : 0);
    const project = (p: Vec): Vec => horizontal ? { x: target, y: p.y } : { x: p.x, y: target };
    const transverse = (p: Vec) => horizontal ? p.y : p.x;
    const corridor = [ring([a, b, project(b), project(a)])];
    if (Math.abs(polygonArea([a, b, project(b), project(a)])) < 1e-8) continue;
    const start = transverse(a), span = transverse(b) - start;
    if (Math.abs(span) < 1e-8) continue;
    let visible = [[0, 1]];
    const blocked: number[] = [];
    for (const other of panels) {
      if (other.panel.props.visible === false || other.polygon.length < 3 || other.panel.props.dominant) continue;
      const overlap = polygonClipping.intersection(corridor, [ring(other.polygon)]);
      for (const poly of overlap) {
        const contour = poly[0].map(([x, y]) => ({ x, y }));
        if (Math.abs(polygonArea(contour)) < 1e-8) continue;
        const ts = contour.map((p) => (transverse(p) - start) / span);
        const lo = Math.max(0, Math.min(...ts)), hi = Math.min(1, Math.max(...ts));
        blocked.push(lo, hi);
      }
    }
    if (blocked.length) visible = [[0, Math.min(...blocked)], [Math.max(...blocked), 1]].filter(([lo, hi]) => hi - lo > 1e-8);
    if (!visible.length) continue;
    const low = Math.min(start, start + span), high = Math.max(start, start + span);
    let lower = horizontal ? bleed.y : bleed.x;
    let upper = horizontal ? bleed.y + bleed.h : bleed.x + bleed.w;
    for (const other of panels) {
      if (other === pg || other.panel.props.visible === false || other.polygon.length < 3 || other.panel.props.dominant) continue;
      const outward = other.polygon.map((p) => horizontal ? p.x : p.y);
      const edge = horizontal ? [a.x, b.x] : [a.y, b.y];
      if (positive ? Math.max(...outward) < Math.min(...edge) - 0.01 : Math.min(...outward) > Math.max(...edge) + 0.01) continue;
      const ts = other.polygon.map(transverse);
      const lo = Math.min(...ts), hi = Math.max(...ts);
      if (hi <= low + 0.01) lower = Math.max(lower, (hi + low) / 2);
      if (lo >= high - 0.01) upper = Math.min(upper, (lo + high) / 2);
    }
    for (const [lo, hi] of visible) {
      const from = lo === 0 ? ((span > 0 ? lower : upper) - start) / span : lo;
      const to = hi === 1 ? ((span > 0 ? upper : lower) - start) / span : hi;
      const p = { x: a.x + (b.x - a.x) * from, y: a.y + (b.y - a.y) * from };
      const q = { x: a.x + (b.x - a.x) * to, y: a.y + (b.y - a.y) * to };
      pieces.push([ring([p, q, project(q), project(p)])]);
    }
  }
  return pieces.length ? polygonClipping.intersection(polygonClipping.union(pieces[0], ...pieces.slice(1)), [ring(rectPts(bleed))], ...dominantCuts) : [];
}
function flashbackRegion(pg: PanelGeom, panels: PanelGeom[], area: Rect, page: RPage, geom: PageGeom): polygonClipping.MultiPolygon {
  if (pg.polygon.length < 3 || Math.abs(polygonArea(pg.polygon)) < 1e-8) return [];
  const layout = isObj(page.layout) ? page.layout : {};
  const spec = layout.split ? page.settings.gutter : layout.gutter ?? page.settings.gutter;
  const col = spec === undefined ? 2.5 * geom.k : toMm((isObj(spec) ? spec.col ?? "2.5bmm" : spec) as string | number, geom.units);
  const row = spec === undefined ? 5 * geom.k : toMm((isObj(spec) ? spec.row ?? "5bmm" : spec) as string | number, geom.units);
  const widths = [col, row];
  const collectWidths = (node: unknown) => {
    if (!isObj(node)) return;
    if (typeof node.gutter === "string" || typeof node.gutter === "number") widths.push(toMm(node.gutter, geom.units));
    else if (isObj(node.gutter)) for (const value of Object.values(node.gutter)) if (typeof value === "string" || typeof value === "number") widths.push(toMm(value, geom.units));
    for (const key of ["children", "rows"]) if (Array.isArray(node[key])) for (const child of node[key]) collectWidths(child);
  };
  collectWidths(layout);
  const sign = polygonArea(pg.polygon) > 0 ? 1 : -1;
  const ring = (poly: Vec[]): polygonClipping.Ring => poly.map(({ x, y }) => [x, y]);
  const pieces: polygonClipping.Polygon[] = [[ring(pg.polygon)]];
  const edges: { a: Vec; b: Vec; offset: Vec }[] = [];
  for (let i = 0; i < pg.polygon.length; i++) {
    const a = pg.polygon[i], b = pg.polygon[(i + 1) % pg.polygon.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-8) continue;
    const n = { x: sign * (b.y - a.y) / len, y: sign * (a.x - b.x) / len };
    const dot = (p: Vec) => p.x * n.x + p.y * n.y;
    const edge = dot(a);
    const outer = [
      Math.abs(a.x - area.x) < 0.01 && Math.abs(b.x - area.x) < 0.01,
      Math.abs(a.x - area.x - area.w) < 0.01 && Math.abs(b.x - area.x - area.w) < 0.01,
      Math.abs(a.y - area.y) < 0.01 && Math.abs(b.y - area.y) < 0.01,
      Math.abs(a.y - area.y - area.h) < 0.01 && Math.abs(b.y - area.y - area.h) < 0.01,
    ].some(Boolean);
    let distance = Math.abs(n.x) >= Math.abs(n.y) ? col : row;
    const gaps = panels.filter((other) => other !== pg && other.panel.props.visible !== false).flatMap((other) => {
      const values = other.polygon.map(dot);
      const gap = Math.min(...values) - edge;
      const tangent = (p: Vec) => -n.y * p.x + n.x * p.y;
      const ts = other.polygon.map(tangent);
      const overlap = Math.min(Math.max(tangent(a), tangent(b)), Math.max(...ts)) - Math.max(Math.min(tangent(a), tangent(b)), Math.min(...ts));
      return gap > 0.01 && gap <= Math.max(...widths) + 0.1 && overlap > 0.01 ? [gap] : [];
    });
    if (gaps.length) distance = Math.min(...gaps);
    if (outer) distance = Math.max(...rectPts(geom.bleedBox).map(dot)) - edge;
    const offset = { x: n.x * distance, y: n.y * distance };
    edges.push({ a, b, offset });
    if (distance > 0) pieces.push([ring([a, b, { x: b.x + offset.x, y: b.y + offset.y }, { x: a.x + offset.x, y: a.y + offset.y }])]);
  }
  for (let i = 0; i < edges.length; i++) {
    const prev = edges[(i + edges.length - 1) % edges.length], next = edges[i];
    const t1 = { x: prev.b.x - prev.a.x, y: prev.b.y - prev.a.y };
    const t2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
    const cross = t1.x * t2.y - t1.y * t2.x;
    if (sign * cross <= 1e-8) continue;
    const p = { x: next.a.x + prev.offset.x, y: next.a.y + prev.offset.y };
    const q = { x: next.a.x + next.offset.x, y: next.a.y + next.offset.y };
    const t = ((q.x - p.x) * t2.y - (q.y - p.y) * t2.x) / cross;
    const miter = { x: p.x + t * t1.x, y: p.y + t * t1.y };
    const join = [next.a, p, miter, q];
    if (Math.abs(polygonArea(join)) > 1e-8) pieces.push([ring(join)]);
  }
  return polygonClipping.intersection(polygonClipping.union(pieces[0], ...pieces.slice(1)), [ring(rectPts(geom.bleedBox))]);
}
function panelOutlines(panels: PanelGeom[], geom: PageGeom): polygonClipping.Polygon[] {
  const ring = (poly: Vec[]): polygonClipping.Ring => poly.map(({ x, y }) => [x, y]);
  return panels.filter(({ panel }) => panel.props.visible !== false).flatMap((pg) => {
    const poly = panelShapePoly(pg, geom);
    if (poly.length < 3) return [];
    const contour = poly === pg.polygon ? poly : flattenPath(panelClip(pg, poly), 0.05)[0].pts;
    return [[ring(contour)]];
  });
}
function gutterPath(area: Rect, panels: PanelGeom[], geom: PageGeom) {
  const ring = (poly: Vec[]): polygonClipping.Ring => poly.map(({ x, y }) => [x, y]);
  const outlines = panelOutlines(panels, geom);
  if (outlines.length === 0) return [];
  const gaps = polygonClipping.difference([ring(rectPts(area))], ...outlines);
  return gaps.flatMap((poly) => poly.flatMap((r) => polyPath(r.slice(0, -1).map(([x, y]) => ({ x, y })), true)));
}
function mkItem(el: RElement, nodes: Node[], bbox: Rect, panelIdx: number, listIdx: number, source: number, ctx: ElemCtx, glyphRuns?: GlyphRun[]): Item {
  const clip = el.props.clip;
  const free = source === 1 || clip === "none" || clip === "trim" || isObj(clip) || (el.type === "balloon" && clip !== "panel" && !hasOffscreenTail(el.props));
  const layer = el.type === "balloon" ? 1 : el.type === "text" || el.type === "sfx" ? 2 : 0;
  const ownsBlend = el.type === "image" || el.type === "scatter" || (el.type === "mark" && el.props.kind === "asset");
  const op = typeof el.props.opacity === "number" && !ownsBlend && el.type !== "effect" ? el.props.opacity : undefined;
  const blend = !ownsBlend && typeof el.props.blend === "string" && el.props.blend !== "normal" ? (el.props.blend as GroupNode["blend"]) : undefined;
  let inner = nodes;
  let mask: Item["mask"];
  if (el.props.visible === false) inner = [];
  // flip for lettering: mirror about the element's box (spec 5.3.4)
  if ((el.type === "text" || el.type === "sfx") && el.props.flip && inner.length) {
    const fx = el.props.flip === "x" || el.props.flip === "xy" || el.props.flip === true;
    const fy = el.props.flip === "y" || el.props.flip === "xy";
    const cx = bbox.x + bbox.w / 2;
    const cy = bbox.y + bbox.h / 2;
    const transform: Matrix = [fx ? -1 : 1, 0, 0, fy ? -1 : 1, fx ? 2 * cx : 0, fy ? 2 * cy : 0];
    inner = [{ kind: "group", transform, children: inner }];
    glyphRuns = glyphRuns?.map((run) => ({ ...run, transform: matMul(transform, run.transform) }));
  }
  // mask: show the element only inside a region (spec 5.11); feathered masks fade out
  if (el.props.mask !== undefined && inner.length) {
    const mspec = isObj(el.props.mask) && "region" in (el.props.mask as Obj) ? (el.props.mask as Obj).region : el.props.mask;
    const reg = resolveRegion(mspec, ctx, ctx.panel ? "panel" : "page", [...el.path, "mask"]);
    const fe = isObj(el.props.mask) && (el.props.mask as Obj).feather !== undefined ? toMm((el.props.mask as Obj).feather as string, ctx.u) : reg.feather;
    if (fe === 0) mask = { path: reg.path, rule: reg.fillRule };
    inner = [fe > 0 ? { kind: "group", softClip: { path: reg.path, fillRule: reg.fillRule, feather: fe }, children: inner } : { kind: "group", clip: reg.path, clipRule: reg.fillRule, children: inner }];
  }
  const wrapped: Node[] = op !== undefined || blend ? [{ kind: "group", opacity: op, blend, children: inner }] : inner;
  return { el, nodes: wrapped, bbox, z: (el.props.z as number) ?? 0, layer, source, panelIdx, listIdx, free, mask, glyphRuns };
}

/** whether a box runs past a side of the panel that lies on the boundary of the panel area */
function crossesOuterEdge(pg: PanelGeom, b: Rect, k: number): boolean {
  const pb = pg.box;
  const tol = 0.5 * k;
  const past: Record<string, boolean> = { top: b.y < pb.y - tol, bottom: b.y + b.h > pb.y + pb.h + tol, left: b.x < pb.x - tol, right: b.x + b.w > pb.x + pb.w + tol };
  return pg.edgeSides.some((s) => s !== null && past[s]);
}

function coordsFor(el: RElement, ctx: ElemCtx, geom: PageGeom): Rect {
  const c = el.props.coords;
  if (c === "page") return geom.trim;
  if (c === "baseFrame") return geom.baseFrame;
  if (c === "panel" || c === undefined) return ctx.panel ? ctx.panel.box : geom.trim;
  if (typeof c === "string") {
    const t = ctx.refs.get(c);
    if (t) return t.bbox;
    ctx.bag.error("REF_NOT_FOUND", `coords reference "${c}" not found`, { path: [...el.path, "coords"] });
  }
  return ctx.panel ? ctx.panel.box : geom.trim;
}

function panelShapePoly(pg: PanelGeom, geom: PageGeom): Vec[] {
  const poly = uncutPanelShapePoly(pg, geom);
  if (!pg.shapeBox || poly === pg.polygon) return poly;
  const contour = flattenPath(smoothPath(poly, true), 0.02)[0]?.pts ?? [];
  if (contour.length < 3 || pg.polygon.length < 3) return [];
  const result = polygonClipping.intersection(pointPolygon(contour), pointPolygon(pg.polygon));
  return result.map((p) => p[0].slice(0, -1).map(([x, y]) => ({ x, y }))).sort((a, b) => Math.abs(polygonArea(b)) - Math.abs(polygonArea(a)))[0] ?? [];
}

function uncutPanelShapePoly(pg: PanelGeom, geom: PageGeom): Vec[] {
  const sh = pg.panel.props.shape as Obj | undefined;
  if (!isObj(sh) || sh.kind === "rect") return pg.polygon;
  const b = pg.shapeBox ?? pg.fullBox;
  if (sh.kind === "ellipse") {
    const n = 160;
    return Array.from({ length: n }, (_, i) => ({ x: b.x + b.w / 2 + Math.cos((i / n) * Math.PI * 2) * b.w / 2, y: b.y + b.h / 2 + Math.sin((i / n) * Math.PI * 2) * b.h / 2 }));
  }
  if (sh.kind === "rounded") {
    const r = sh.radius !== undefined ? toMm(sh.radius as string, geom.units) : 3 * geom.k;
    const g = BODY_GENERATORS["round-rect"](b.w, b.h, { kind: "round-rect", irregularity: 0, tilt: 0, radius: r }, 1);
    return g.contour.pts.map((p) => ({ x: p.x + b.x + b.w / 2, y: p.y + b.y + b.h / 2 }));
  }
  if (sh.kind === "cloud") {
    const g = BODY_GENERATORS.cloud(b.w * 0.86, b.h * 0.86, { kind: "cloud", irregularity: 0.5, tilt: 0 }, pg.panel.seed);
    return g.contour.pts.map((p) => ({ x: p.x + b.x + b.w / 2, y: p.y + b.y + b.h / 2 }));
  }
  return pg.polygon;
}

function panelClip(pg: PanelGeom, poly: Vec[]) {
  return poly === pg.polygon || pg.shapeBox ? polyPath(poly, true) : smoothPath(poly, true);
}

function panelGlyphClip(pg: PanelGeom, geom: PageGeom): polygonClipping.Polygon {
  const poly = panelShapePoly(pg, geom);
  const contour = poly === pg.polygon ? poly : flattenPath(panelClip(pg, poly), 0.02)[0]?.pts ?? [];
  return pointPolygon(offsetPolygon(contour, 0.3));
}

function pointPolygon(pts: Vec[]): polygonClipping.Polygon {
  return [pts.map(({ x, y }) => [x, y])];
}

function pathArea(path: PathData, rule: "nonzero" | "evenodd"): polygonClipping.MultiPolygon {
  const contours = flattenPath(path, 0.05).filter((p) => p.pts.length >= 3).map((p) => pointPolygon(p.pts));
  if (!contours.length) return [];
  if (rule === "evenodd") return polygonClipping.xor(contours[0], ...contours.slice(1));
  const signedArea = (p: polygonClipping.Polygon) => polygonArea(p[0].map(([x, y]) => ({ x, y })));
  contours.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
  const sign = Math.sign(signedArea(contours[0]));
  let area: polygonClipping.MultiPolygon = [];
  for (const poly of contours) area = Math.sign(signedArea(poly)) === sign ? polygonClipping.union(area, poly) : polygonClipping.difference(area, poly);
  return area;
}

function glyphLeavesPanel(path: PathData, transform: Matrix, clip: polygonClipping.Polygon, mask?: polygonClipping.MultiPolygon): boolean {
  const points = flattenPath(transformPath(path, transform), 0.02).flatMap((c) => c.pts);
  if (!points.length) return false;
  const outside = polygonClipping.difference(pointPolygon(rectPts(boundsOf(points))), clip);
  return outside.length > 0 && (!mask || polygonClipping.intersection(outside, mask).length > 0);
}

function panelTree(pg: PanelGeom, clipped: Item[], geom: PageGeom, pageBg: ReturnType<typeof parsePaint>, hasPageArt: boolean, bag: DiagnosticBag): Node[] {
  const u = geom.units;
  const p = pg.panel.props;
  const out: Node[] = [];
  const poly = panelShapePoly(pg, geom);
  if (poly.length < 3) return [];
  const isShaped = poly !== pg.polygon;
  const clip = panelClip(pg, poly);
  if (p.knockout !== undefined) {
    const kw = toMm(p.knockout as string, u);
    if (hasPageArt && kw > 0) {
      const ext = offsetPolygon(poly, kw);
      const outer = isShaped ? smoothPath(ext, true) : polyPath(ext, true);
      out.push({ kind: "path", path: [...outer, ...clip], fillRule: "evenodd", paint: { type: "solid", color: WHITE }, tag: { elementId: pg.panel.id, elementType: "panel", role: "background", separation: "background" } });
    } else if (!hasPageArt) {
      const ext = offsetConvex(poly, kw);
      out.push({ kind: "path", path: polyPath(ext, true), fillRule: "nonzero", paint: pageBg ?? { type: "solid", color: WHITE } });
    }
  }
  const bg = parsePaint(p.background ?? "paper", { u, box: pg.fullBox, seed: pg.panel.seed, bag, path: [...pg.panel.path, "background"] });
  const inner: Node[] = [];
  if (bg) inner.push({ kind: "path", path: polyPath(poly, true), fillRule: "nonzero", paint: bg, tag: { elementId: pg.panel.id, elementType: "panel", role: "background", separation: "background" } });
  const cleanBalloonInk = cleanClippedBalloonInk(clip);
  for (const it of clipped) inner.push(...(it.el.type === "balloon" ? cleanBalloonInk(it.nodes) : it.nodes));
  out.push({ kind: "group", clip, children: compositeNodes(inner, p, bag, pg.panel.path), tag: { elementId: pg.panel.id, elementType: "panel", role: "art", separation: "art" } });
  out.push(...borderNodes(pg, poly, isShaped, geom, bag));
  return out;
}

function offsetConvex(poly: Vec[], d: number): Vec[] {
  const c = poly.reduce((a, p) => ({ x: a.x + p.x / poly.length, y: a.y + p.y / poly.length }), { x: 0, y: 0 });
  return poly.map((p) => {
    const v = { x: p.x - c.x, y: p.y - c.y };
    const l = Math.hypot(v.x, v.y) || 1;
    return { x: p.x + (v.x / l) * d * 1.42, y: p.y + (v.y / l) * d * 1.42 };
  });
}

function borderNodes(pg: PanelGeom, poly: Vec[], shaped: boolean, geom: PageGeom, bag: DiagnosticBag): Node[] {
  const u = geom.units;
  const p = pg.panel.props;
  const b0 = (p.border ?? {}) as Obj;
  if (b0.style === "none" && !isObj(b0.sides)) return [];
  const hand0 = resolveHand(p.hand, u);
  const rng = new Rng(pg.panel.seed);
  const t = { elementId: pg.panel.id, elementType: "panel", role: "frame" as const, separation: "frame" };
  const nodes: Node[] = [];
  const resolveB = (b: Obj, path: (string | number)[]) => {
    const hand = isObj(b.hand) ? resolveHand(b.hand, u) : hand0;
    const st = resolveStroke(b, hand, u, bag, path);
    st.pen = { ...st.pen, cap: "flat" };
    return { b, hand, st, style: (b.style as string) ?? "solid" };
  };
  const main = resolveB(b0, [...pg.panel.path, "border"]);
  if (shaped) {
    if (main.style === "none" || main.st.width <= 0) return [];
    const res = inkShape({ pts: poly, closed: true, smooth: !pg.shapeBox }, { line: main.st, hand: main.hand, rng, ruler: false });
    return inksToNodes(res.inks, main.st.color, t);
  }
  const n = pg.polygon.length;
  // interior direction for each edge (inner lines of double borders, blur bands)
  const cx = pg.polygon.reduce((a, q) => a + q.x, 0) / n;
  const cy = pg.polygon.reduce((a, q) => a + q.y, 0) / n;
  const sideName = (d: Vec, nrm: Vec) => (Math.abs(d.x) >= Math.abs(d.y) ? (nrm.y > 0 ? "top" : "bottom") : nrm.x > 0 ? "left" : "right");
  const L = (v: unknown, fb: string) => toMm((v as string) ?? fb, u);
  const edges = pg.polygon.map((a, i) => {
    const c = pg.polygon[(i + 1) % n];
    const d = { x: c.x - a.x, y: c.y - a.y };
    let nrm = { x: -d.y, y: d.x };
    if (nrm.x * (cx - a.x) + nrm.y * (cy - a.y) < 0) nrm = { x: -nrm.x, y: -nrm.y };
    const sides = isObj(b0.sides) ? (b0.sides as Obj) : {};
    const sv = sides[sideName(d, nrm)];
    return sv === undefined ? main : sv === "none" ? null : resolveB({ ...b0, ...(isObj(sv) ? sv : {}), sides: undefined }, [...pg.panel.path, "border", "sides"]);
  });
  const miters = miterFrameEdges(pg.polygon, edges.map((e) => e?.st.width ?? main.st.width));
  for (let i = 0; i < n; i++) {
    const a = pg.polygon[i];
    const c = pg.polygon[(i + 1) % n];
    // skip edges lying on bled sides (outside trim)
    if (isBledEdge(a, c, geom, pg)) continue;
    const d = { x: c.x - a.x, y: c.y - a.y };
    const l = Math.hypot(d.x, d.y) || 1;
    const dir = { x: d.x / l, y: d.y / l };
    let nrm = { x: -dir.y, y: dir.x };
    if (nrm.x * (cx - a.x) + nrm.y * (cy - a.y) < 0) nrm = { x: -nrm.x, y: -nrm.y };
    // per-side overrides (spec 4.9 sides)
    const E = edges[i];
    if (!E || E.style === "none" || E.st.width <= 0) continue;
    const { st, hand, b } = E;
    const ruler = b.ruler !== false;
    const join = (b.join as string) ?? "clean";
    if (join === "clean" && E.style === "solid" && ruler) {
      const node: Node = { kind: "path", path: polyPath(miters[i], true), fillRule: "nonzero", paint: { type: "solid", color: st.color }, tag: t };
      const opacity = st.pen.opacity ?? 1;
      nodes.push(opacity >= 0.999 ? node : { kind: "group", opacity, children: [node], tag: t });
      continue;
    }
    let e0 = st.width / 2;
    let e1 = st.width / 2;
    if (join === "overshoot") {
      e0 += rng.range(hand.overshoot[0], hand.overshoot[1]);
      e1 += rng.range(hand.overshoot[0], hand.overshoot[1]);
    } else if (join === "gap") {
      e0 = -rng.range(hand.gap[0], hand.gap[1]);
      e1 = -rng.range(hand.gap[0], hand.gap[1]);
    }
    const p0 = { x: a.x - dir.x * e0, y: a.y - dir.y * e0 };
    const p1 = { x: c.x + dir.x * e1, y: c.y + dir.y * e1 };
    const line = (q0: Vec, q1: Vec, w: number, key: string, rul = ruler) => inkLine([q0, q1], { width: w, pen: st.pen, style: "solid" }, hand, rng.fork(key), { ruler: rul, taperIn: false, taperOut: false, resolution: 0.5, inkPool: false, noPull: true });
    const inks: InkPoly[] = [];
    if (E.style === "dashed") {
      const dash = Array.isArray(b.dash) ? (b.dash as unknown[]) : [];
      const on = L(dash[0], `${3 * geom.k}mm`);
      const off = L(dash[1], `${1.5 * geom.k}mm`);
      const total = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const k = Math.max(1, Math.round((total + off) / (on + off)));
      const step = (total + off) / k;
      for (let j = 0; j < k; j++) {
        const s0 = j * step;
        const s1 = Math.min(total, s0 + step - off);
        inks.push(...line({ x: p0.x + dir.x * s0, y: p0.y + dir.y * s0 }, { x: p0.x + dir.x * s1, y: p0.y + dir.y * s1 }, st.width, `d${i}-${j}`));
      }
    } else if (E.style === "wavy") {
      const wv = isObj(b.wave) ? (b.wave as Obj) : {};
      const amp = L(wv.amplitude, `${0.8 * geom.k}mm`);
      const wl = L(wv.wavelength, `${8 * geom.k}mm`);
      const total = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const waves = Math.max(1, Math.round(total / wl));
      const pts: Vec[] = [];
      const N = Math.max(8, Math.ceil(total / 0.4));
      for (let j = 0; j <= N; j++) {
        const s1 = (j / N) * total;
        const o = Math.sin((j / N) * waves * Math.PI * 2) * amp;
        pts.push({ x: p0.x + dir.x * s1 + nrm.x * o, y: p0.y + dir.y * s1 + nrm.y * o });
      }
      inks.push(...inkLine(pts, { width: st.width, pen: st.pen, style: "solid" }, hand, rng.fork(`w${i}`), { taperIn: false, taperOut: false, inkPool: false, noPull: true }));
    } else if (E.style === "blur") {
      // fade the panel edge into the ground colour (no line)
      const bl = isObj(b.blur) ? (b.blur as Obj) : {};
      const bw = L(bl.width, `${6 * geom.k}mm`);
      const col = parseColor((bl.color as string) ?? "paper") ?? WHITE;
      const q = [a, c, { x: c.x + nrm.x * bw, y: c.y + nrm.y * bw }, { x: a.x + nrm.x * bw, y: a.y + nrm.y * bw }];
      nodes.push({ kind: "path", path: polyPath(q, true), fillRule: "nonzero", paint: { type: "linear-gradient", x0: a.x, y0: a.y, x1: a.x + nrm.x * bw, y1: a.y + nrm.y * bw, stops: [{ offset: 0, color: col }, { offset: 1, color: { ...col, a: 0 } }] }, tag: t });
      continue;
    } else {
      inks.push(...line(p0, p1, st.width, `b${i}`));
      if (E.style === "double") {
        const db = isObj(b.double) ? (b.double as Obj) : {};
        const gap = L(db.gap, `${0.6 * geom.k}mm`);
        const iw = L(db.inner, `${0.25 * geom.k}mm`);
        const off = st.width / 2 + gap + iw / 2;
        // the inner line runs between the neighbouring edges' inner lines
        const q0 = { x: a.x + nrm.x * off + dir.x * (off - iw / 2), y: a.y + nrm.y * off + dir.y * (off - iw / 2) };
        const q1 = { x: c.x + nrm.x * off - dir.x * (off - iw / 2), y: c.y + nrm.y * off - dir.y * (off - iw / 2) };
        inks.push(...line(q0, q1, iw, `i${i}`));
      }
    }
    nodes.push(...inksToNodes(inks, st.color, t));
  }
  return nodes;
}

function isBledEdge(a: Vec, c: Vec, geom: PageGeom, pg: PanelGeom): boolean {
  const bb = geom.bleedBox;
  const eps = 0.01;
  for (const s of pg.bledSides) {
    if (s === "top" && Math.abs(a.y - bb.y) < eps && Math.abs(c.y - bb.y) < eps) return true;
    if (s === "bottom" && Math.abs(a.y - (bb.y + bb.h)) < eps && Math.abs(c.y - (bb.y + bb.h)) < eps) return true;
    if (s === "left" && Math.abs(a.x - bb.x) < eps && Math.abs(c.x - bb.x) < eps) return true;
    if (s === "right" && Math.abs(a.x - (bb.x + bb.w)) < eps && Math.abs(c.x - (bb.x + bb.w)) < eps) return true;
  }
  return false;
}

function openClipPath(pg: PanelGeom, clip: Obj, geom: PageGeom, u: PageGeom["units"]) {
  const open = new Set((clip.open as string[]) ?? []);
  const bw = toMm(((pg.panel.props.border as Obj)?.width as string) ?? `${0.5 * geom.k}mm`, u);
  const poly = panelShapePoly(pg, geom);
  const n = poly.length;
  if (n < 3) return [];
  const lines: { p: Vec; d: Vec }[] = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const d = { x: b.x - a.x, y: b.y - a.y };
    const l = Math.hypot(d.x, d.y) || 1;
    const nrm = { x: d.y / l, y: -d.x / l }; // outward for CW polygon (y-down)
    const side = nrm.y < -0.7 ? "top" : nrm.y > 0.7 ? "bottom" : nrm.x < -0.7 ? "left" : nrm.x > 0.7 ? "right" : "";
    const off = poly === pg.polygon && open.has(side) ? 500 : -bw / 2;
    lines.push({ p: { x: a.x + nrm.x * off, y: a.y + nrm.y * off }, d: { x: d.x / l, y: d.y / l } });
  }
  const pts: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const L1 = lines[(i - 1 + n) % n];
    const L2 = lines[i];
    const den = L1.d.x * L2.d.y - L1.d.y * L2.d.x;
    if (Math.abs(den) < 1e-9) {
      pts.push(L2.p);
      continue;
    }
    const t = ((L2.p.x - L1.p.x) * L2.d.y - (L2.p.y - L1.p.y) * L2.d.x) / den;
    pts.push({ x: L1.p.x + L1.d.x * t, y: L1.p.y + L1.d.y * t });
  }
  if (poly === pg.polygon) return polyPath(pts, true);
  const path = smoothPath(pts, true);
  if (!open.size) return path;
  let expanded = polygonClipping.union([flattenPath(path, 0.02)[0].pts.map((p) => [p.x, p.y] as [number, number])]);
  const directions: Record<string, [number, number]> = { top: [0, -500], right: [500, 0], bottom: [0, 500], left: [-500, 0] };
  for (const side of open) {
    const [dx, dy] = directions[side];
    const strips = expanded.flatMap((polygon) => polygon.flatMap((ring) => ring.slice(0, -1).map((a, i) => {
      const b = ring[i + 1];
      return [[a, b, [b[0] + dx, b[1] + dy], [a[0] + dx, a[1] + dy]]] as polygonClipping.Polygon;
    })));
    expanded = polygonClipping.union(expanded, ...strips);
  }
  return multiPolyPath(expanded);
}

// ---- misc elements ---------------------------------------------------------------

type GroupBounds = { bbox: Rect; transform?: Matrix };
type GroupElement = GroupBounds & { id: string; type: string };

async function renderMisc(el: RElement, ctx: ElemCtx): Promise<{ nodes: Node[]; bbox: Rect; bounds?: GroupBounds; elements?: GroupElement[]; glyphRuns?: GlyphRun[]; rendered?: boolean }> {
  const p = el.props;
  switch (el.type) {
    case "effect": {
      const nodes = await renderEffect(el, ctx);
      return { nodes, bbox: ctx.panel?.box ?? ctx.geom.trim };
    }
    case "fill": {
      const reg = resolveRegion(p.region, ctx, ctx.panel ? "panel" : "page", [...el.path, "region"]);
      const paint = parsePaint(p.paint ?? "black", { u: ctx.u, box: reg.bbox, seed: el.seed, bag: ctx.bag, path: [...el.path, "paint"] });
      if (!paint) return { nodes: [], bbox: reg.bbox };
      if (paint.type === "tone" && p.edge === "soft") paint.tone.softEdge = p.edgeWidth !== undefined ? toMm(p.edgeWidth as string, ctx.u) : 3 * ctx.u.k;
      let pathNode: Node = { kind: "path", path: reg.path, fillRule: reg.fillRule, paint, tag: tag(el, paint.type === "tone" ? "tone" : "fill") };
      if (p.edge === "cut") {
        const rng = new Rng(el.seed);
        const polys = reg.polys.map((pl) => inkShape({ pts: pl, closed: true, smooth: true }, { hand: { ...resolveHand(undefined, ctx.u), wobbleAmp: 0.1 * ctx.u.k, wobbleLen: 4 * ctx.u.k }, rng }).fill);
        pathNode = { ...pathNode, path: polys.flatMap((q) => polyPath(q, true)) } as Node;
      }
      // erase: scrape the tone back to paper with lines, areas and scratches (spec 8.13.6)
      if (Array.isArray(p.erase) && p.erase.length) {
        const er: Node[] = [];
        const rng = new Rng(el.seed ^ 0xe7a5);
        const hand = resolveHand(p.hand, ctx.u, ctx.draft);
        const K = { type: "solid" as const, color: BLACK };
        const rangeMm = (v: unknown, a: number, b: number) => (Array.isArray(v) ? [toMm(v[0] as string, ctx.u), toMm((v[1] ?? v[0]) as string, ctx.u)] : v !== undefined ? [toMm(v as string, ctx.u), toMm(v as string, ctx.u)] : [a * ctx.u.k, b * ctx.u.k]);
        const pcE = placeCtx(ctx, el);
        for (const [i, op] of (p.erase as Obj[]).entries()) {
          if (Array.isArray(op.points)) {
            const pts = (op.points as unknown[]).map((q) => resolvePoint(q, pcE)).filter((q): q is Vec => !!q);
            const [w0, w1] = rangeMm(op.width, 0.6, 1.4);
            const taper = (op.taper as string) ?? "both";
            if (pts.length > 1) er.push(...inksToNodes(inkLine(pts, { width: (w0 + w1) / 2, pen: { ...resolvePen(undefined, ctx.u), pressure: 0.5 }, style: "solid" }, hand, rng.fork(`e${i}`), { taperIn: taper !== "none" && taper !== "end", taperOut: taper !== "none" && taper !== "start" }), BLACK, tag(el, "fill")));
          } else if (op.region !== undefined) {
            const r2 = resolveRegion(op.region, ctx, "panel", [...el.path, "erase", i, "region"]);
            const fe2 = op.feather !== undefined ? toMm(op.feather as string, ctx.u) : r2.feather;
            const n2: Node = { kind: "path", path: r2.path, fillRule: r2.fillRule, paint: K, tag: tag(el, "fill") };
            er.push(fe2 > 0 ? { kind: "group", softClip: { path: r2.path, fillRule: r2.fillRule, feather: fe2 }, children: [n2] } : n2);
          } else if (isObj(op.scratches)) {
            const sc = op.scratches as Obj;
            const r2 = resolveRegion(sc.region ?? "panel", ctx, "panel", [...el.path, "erase", i, "scratches"]);
            const count = Number(sc.count ?? 12);
            const [l0, l1] = rangeMm(sc.length, 3, 8);
            const [w0, w1] = rangeMm(sc.width, 0.2, 0.5);
            const ang = parseAngle((sc.angle as string) ?? "30deg");
            for (let k = 0, tries = 0; k < count && tries < count * 20; tries++) {
              const c = { x: r2.bbox.x + rng.next() * r2.bbox.w, y: r2.bbox.y + rng.next() * r2.bbox.h };
              if (!r2.contains(c)) continue;
              k++;
              const L = rng.range(l0, l1);
              const a = ang + rng.range(-0.15, 0.15);
              const d = { x: (Math.cos(a) * L) / 2, y: (Math.sin(a) * L) / 2 };
              er.push(...inksToNodes(inkLine([{ x: c.x - d.x, y: c.y - d.y }, { x: c.x + d.x, y: c.y + d.y }], { width: rng.range(w0, w1), pen: resolvePen(undefined, ctx.u), style: "solid" }, hand, rng.fork(`s${k}`), { taperIn: true, taperOut: true, ruler: true }), BLACK, tag(el, "fill")));
            }
          }
        }
        if (er.length) pathNode = { kind: "group", isolate: true, children: [pathNode, { kind: "group", blend: "destination-out", children: er }], tag: tag(el, "tone") };
      }
      const fe = reg.feather > 0 ? reg.feather : p.edge === "soft" && paint.type !== "tone" ? (p.edgeWidth !== undefined ? toMm(p.edgeWidth as string, ctx.u) : 3 * ctx.u.k) : 0;
      if (fe > 0) pathNode = { kind: "group", softClip: { path: reg.path, fillRule: reg.fillRule, feather: fe }, children: [pathNode], tag: tag(el, "fill") };
      if (reg.alphaOf) {
        const t = ctx.refs.get(reg.alphaOf);
        return { nodes: [{ kind: "group", children: [pathNode], alphaMaskOf: t?.imagePx, tag: tag(el, "tone") } as Node], bbox: reg.bbox };
      }
      return { nodes: [pathNode], bbox: reg.bbox };
    }
    case "mark":
      return renderMark(el, ctx);
    case "draw":
      return renderDraw(el, ctx);
    case "scatter":
      return renderScatter(el, ctx);
    case "group": {
      // a group is a coordinate frame: with `size`, children use its box (0..size) and the
      // group's placement (at / anchor / rotate / scale) moves them all (spec 5.10)
      const pc = placeCtx(ctx, el);
      const sz = Array.isArray(p.size) ? p.size : null;
      const gw = sz ? sizeValue(sz[0], ctx.coordsBox.w, pc) : "auto";
      const gh = sz ? sizeValue(sz[1], ctx.coordsBox.h, pc) : "auto";
      const sized = gw !== "auto" && gh !== "auto";
      const cctx: ElemCtx = sized ? { ...ctx, coordsBox: { x: 0, y: 0, w: gw as number, h: gh as number }, localFrame: true } : ctx;
      const nodes: Node[] = [];
      const elements: GroupElement[] = [];
      const glyphRuns: GlyphRun[] = [];
      for (const c of el.children ?? []) {
        const r: Awaited<ReturnType<typeof renderMisc>> = c.type === "text" ? renderText(c, cctx) : c.type === "sfx" ? renderSfx(c, cctx) : await renderMisc(c, cctx);
        nodes.push(...r.nodes);
        if (!(r.rendered ?? r.nodes.length > 0)) continue;
        glyphRuns.push(...(r.glyphRuns ?? []));
        elements.push({ id: c.id, type: c.type, ...(r.bounds ?? { bbox: r.bbox }) }, ...(r.elements ?? []));
      }
      let transform: [number, number, number, number, number, number] | undefined;
      let bbox = ctx.coordsBox;
      if (sized) {
        const pl = place(p, gw as number, gh as number, pc);
        transform = pl.matrix as typeof transform;
        bbox = pl.bbox;
      } else if (p.rotate !== undefined || p.scale !== undefined) {
        const c = p.at !== undefined ? (resolvePoint(p.at, pc) ?? center(ctx.coordsBox)) : center(ctx.coordsBox);
        const pl = place({ ...p, at: undefined, anchor: [0.5, 0.5] }, 0, 0, pc, c);
        transform = pl.matrix as typeof transform;
      }
      if (transform) for (const e of elements) e.transform = e.transform ? matMul(transform, e.transform) : transform;
      const bounds = { bbox: sized ? { x: 0, y: 0, w: gw as number, h: gh as number } : ctx.coordsBox, transform };
      const matrix = transform;
      return { nodes: [{ kind: "group", transform, children: nodes, tag: tag(el, "fill") }], bbox, bounds, elements, glyphRuns: matrix ? glyphRuns.map((run) => ({ ...run, transform: matMul(matrix, run.transform) })) : glyphRuns, rendered: elements.length > 0 };
    }
  }
  return { nodes: [], bbox: ctx.coordsBox };
}

function renderDraw(el: RElement, ctx: ElemCtx): { nodes: Node[]; bbox: Rect } {
  const p = el.props;
  const u = ctx.u;
  const hand = resolveHand(p.hand, u, ctx.draft);
  const st = resolveStroke(p.stroke, hand, u, ctx.bag, [...el.path, "stroke"]);
  const rng = new Rng(el.seed);
  const kind = String(p.kind);
  const pc = { u, coordsBox: ctx.coordsBox, refs: ctx.refs, panelId: ctx.panel?.panel.id, bag: ctx.bag, path: el.path };
  let pts: Vec[] = [];
  let closed = false;
  if (kind === "rect" || kind === "ellipse") {
    const sz = (p.size as unknown[]) ?? ["10mm", "10mm"];
    const w = toMm(sz[0] as string, { ...u, base: ctx.coordsBox.w });
    const h = toMm(sz[1] as string, { ...u, base: ctx.coordsBox.h });
    // local shape in 0..w, 0..h, mapped through the placement (anchor, rotate, scale)
    const pl = place(p, w, h, pc);
    let local: Vec[];
    if (kind === "rect") {
      const rad = p.radius !== undefined ? Math.min(w / 2, h / 2, toMm(p.radius as string, u)) : 0;
      if (rad > 0) {
        local = [];
        const corners = [[w - rad, rad, -Math.PI / 2], [w - rad, h - rad, 0], [rad, h - rad, Math.PI / 2], [rad, rad, Math.PI]] as const;
        for (const [cx, cy, a0] of corners) for (let k = 0; k <= 8; k++) local.push({ x: cx + Math.cos(a0 + (k / 8) * (Math.PI / 2)) * rad, y: cy + Math.sin(a0 + (k / 8) * (Math.PI / 2)) * rad });
      } else local = rectPts({ x: 0, y: 0, w, h });
    } else local = Array.from({ length: 72 }, (_, i) => ({ x: w / 2 + (Math.cos((i / 72) * Math.PI * 2) * w) / 2, y: h / 2 + (Math.sin((i / 72) * Math.PI * 2) * h) / 2 }));
    pts = local.map((q) => applyMat(pl.matrix, q));
    closed = true;
  } else if (kind === "path") {
    const d = typeof p.d === "string" ? p.d : "";
    const flat = flattenPath(transformPath(parseSvgPath(d), [1, 0, 0, 1, ctx.coordsBox.x, ctx.coordsBox.y]), 0.05);
    pts = flat[0]?.pts ?? [];
    closed = flat[0]?.closed ?? false;
  } else {
    const raw = (p.points as unknown[]) ?? [];
    pts = raw.map((q) => (Array.isArray(q) ? { x: ctx.coordsBox.x + toMm(q[0] as string, { ...u, base: ctx.coordsBox.w }), y: ctx.coordsBox.y + toMm(q[1] as string, { ...u, base: ctx.coordsBox.h }) } : (ctx.refs.point(String(q), ctx.panel?.panel.id) ?? { x: 0, y: 0 })));
    closed = kind === "polygon" || p.closed === true;
    if (kind === "curve" && pts.length > 2) {
      const sm: Vec[] = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[Math.min(pts.length - 1, i + 2)];
        for (let k = 0; k < 10; k++) {
          const t = k / 10;
          const t2 = t * t;
          const t3 = t2 * t;
          sm.push({
            x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
            y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
          });
        }
      }
      sm.push(pts[pts.length - 1]);
      pts = sm;
    }
  }
  const nodes: Node[] = [];
  if (pts.length < 2) return { nodes, bbox: ctx.coordsBox };
  const res = inkShape({ pts, closed, smooth: kind === "ellipse" || kind === "curve" }, { line: st, hand, rng, ruler: p.ruler === true, join: "overshoot" });
  const fill = parsePaint(p.fill ?? "none", { u, box: boundsOf(pts), seed: el.seed });
  if (fill && closed) nodes.push({ kind: "path", path: smoothPath(res.fill, true), fillRule: "nonzero", paint: fill, tag: tag(el, "fill") });
  nodes.push(...inksToNodes(res.inks, st.color, tag(el, "ink")));
  if (kind === "arrow" || p.head !== undefined) {
    const head = (typeof p.head === "string" ? { end: p.head } : (p.head ?? { end: "arrow" })) as Obj;
    const size = head.size !== undefined ? toMm(head.size as string, u) : st.width * 10;
    const mk = (tip: Vec, from: Vec, style: string) => {
      if (!style || style === "none") return;
      const d = { x: tip.x - from.x, y: tip.y - from.y };
      const l = Math.hypot(d.x, d.y) || 1;
      const dir = { x: d.x / l, y: d.y / l };
      const nrm = { x: -dir.y, y: dir.x };
      const a = { x: tip.x - dir.x * size + nrm.x * size * 0.5, y: tip.y - dir.y * size + nrm.y * size * 0.5 };
      const b = { x: tip.x - dir.x * size - nrm.x * size * 0.5, y: tip.y - dir.y * size - nrm.y * size * 0.5 };
      if (style === "triangle") nodes.push({ kind: "path", path: polyPath([tip, a, b], true), fillRule: "nonzero", paint: { type: "solid", color: st.color }, tag: tag(el, "ink") });
      else if (style === "dot") nodes.push({ kind: "path", path: polyPath(Array.from({ length: 20 }, (_, i) => ({ x: tip.x + Math.cos((i / 20) * Math.PI * 2) * size * 0.3, y: tip.y + Math.sin((i / 20) * Math.PI * 2) * size * 0.3 })), true), fillRule: "nonzero", paint: { type: "solid", color: st.color }, tag: tag(el, "ink") });
      else if (style === "bar") nodes.push(...inksToNodes(inkLine([{ x: tip.x + nrm.x * size * 0.5, y: tip.y + nrm.y * size * 0.5 }, { x: tip.x - nrm.x * size * 0.5, y: tip.y - nrm.y * size * 0.5 }], st, hand, rng.fork("hbar"), { taperIn: false, taperOut: false }), st.color, tag(el, "ink")));
      else nodes.push(...inksToNodes([...inkLine([a, tip], st, hand, rng.fork("ha"), { taperIn: true, taperOut: false }), ...inkLine([b, tip], st, hand, rng.fork("hb"), { taperIn: true, taperOut: false })], st.color, tag(el, "ink")));
    };
    mk(pts[pts.length - 1], pts[Math.max(0, pts.length - 3)], (head.end as string) ?? "arrow");
    mk(pts[0], pts[Math.min(pts.length - 1, 2)], (head.start as string) ?? "none");
  }
  return { nodes, bbox: boundsOf(pts) };
}

async function renderScatter(el: RElement, ctx: ElemCtx): Promise<{ nodes: Node[]; bbox: Rect }> {
  const p = el.props;
  const u = ctx.u;
  const reg = resolveRegion(p.region, ctx, ctx.panel ? "panel" : "page", [...el.path, "region"]);
  const rng = new Rng(el.seed);
  const b = reg.bbox;
  const count = typeof p.count === "number" ? p.count : Math.round(((b.w * b.h) / 1000) * ((p.rate as number) ?? 0.3));
  const avoid = Array.isArray(p.avoid) ? (p.avoid as unknown[]).map((a, i) => resolveRegion(a, ctx, "panel", [...el.path, "avoid", i])) : [];
  const minD = p.minDistance !== undefined ? toMm(p.minDistance as string, u) : 0;
  const items = (p.items as Obj[]) ?? [];
  const weights = items.map((i) => (typeof i.weight === "number" ? i.weight : 1));
  const wsum = weights.reduce((a, c) => a + c, 0) || 1;
  const sc = (Array.isArray(p.itemScale) ? p.itemScale : [0.7, 1.3]) as number[];
  const placed: Vec[] = [];
  const nodes: Node[] = [];
  let tries = 0;
  // items stay whole inside the region (and clear of avoided areas): test a ring around the point
  const rad = Math.max(0, ...items.map((i) => (i.size !== undefined && !Array.isArray(i.size) ? toMm(i.size as string, u) : 4 * u.k) * (i.asset ? 0.75 : 0.5))) * sc[1];
  const balloonBoxes = ctx.refs.all().filter((t) => t.type === "balloon" && (!ctx.panel || t.panelId === ctx.panel.panel.id)).map((t) => rectInset(t.bbox, -1.5 * u.k));
  const ring = (q: Vec) => [q, ...Array.from({ length: 8 }, (_, k) => ({ x: q.x + Math.cos((k * Math.PI) / 4) * rad, y: q.y + Math.sin((k * Math.PI) / 4) * rad }))];
  while (placed.length < count && tries++ < count * 40) {
    const q = { x: b.x + rng.next() * b.w, y: b.y + rng.next() * b.h };
    const rq = ring(q);
    if (!rq.every((v) => reg.contains(v)) || avoid.some((a) => rq.some((v) => a.contains(v)))) continue;
    // scattered marks keep clear of the balloons
    if (p.avoidBalloons !== false && rq.some((v) => balloonBoxes.some((bb) => v.x > bb.x && v.x < bb.x + bb.w && v.y > bb.y && v.y < bb.y + bb.h))) continue;
    if (isObj(p.falloff)) {
      // density from the centre (from) to the edge (to)
      const fo = p.falloff as Obj;
      const c0 = center(b);
      const t = Math.min(1, Math.hypot(q.x - c0.x, q.y - c0.y) / (Math.hypot(b.w, b.h) / 2));
      const dens = Number(fo.from ?? 1) + (Number(fo.to ?? 0) - Number(fo.from ?? 1)) * t;
      if (rng.next() > dens) continue;
    }
    if (minD > 0 && placed.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < minD)) continue;
    placed.push(q);
    let r = rng.next() * wsum;
    let item = items[0];
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        item = items[i];
        break;
      }
    }
    if (!item) break;
    const s = rng.range(sc[0], sc[1]);
    // orientation: random within itemRotate, or along / across the line from the region centre
    const rr = (Array.isArray(p.itemRotate) ? p.itemRotate : ["-20deg", "20deg"]) as string[];
    const jitter = rng.range(parseAngle(rr[0]), parseAngle(rr[1] ?? rr[0]));
    const orient = (p.orient as string) ?? "random";
    const cc = center(b);
    const radial = Math.atan2(q.y - cc.y, q.x - cc.x);
    const ang = orient === "radial" ? radial + Math.PI / 2 + jitter * 0.3 : orient === "tangent" ? radial + Math.PI + jitter * 0.3 : jitter;
    const at = [`${q.x - ctx.coordsBox.x}mm`, `${q.y - ctx.coordsBox.y}mm`];
    const size0 = item.size !== undefined && !Array.isArray(item.size) ? toMm(item.size as string, u) : 4 * u.k;
    const deg = `${(ang * 180) / Math.PI}deg`;
    if (item.mark) {
      const sub: RElement = { id: `${el.id}-s${placed.length}`, type: "mark", path: el.path, seed: rng.nextU32(), props: { stroke: { width: `${0.2 * u.k}mm` }, ...item, kind: item.mark, at, size: `${size0 * s}mm`, rotate: deg } };
      nodes.push(...renderMark(sub, ctx).nodes);
    } else if (typeof item.asset === "string") {
      const info = ctx.assets.get(item.asset);
      if (info && !info.missing) {
        const w = size0 * s * 1.5;
        const h = (w * info.height) / info.width;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const image: Node = { kind: "image", assetKey: info.key, dest: { x: -w / 2, y: -h / 2, w, h }, sourceRect: { x: 0, y: 0, w: info.width, h: info.height }, transform: [ca, sa, -sa, ca, q.x, q.y], smoothing: "high", lineart: info.kind === "lineart", monoLpi: 60, filters: [], tag: tag(el, "art") };
        nodes.push({ kind: "group", opacity: typeof item.opacity === "number" ? item.opacity : undefined, blend: resolveAssetBlend(info, item.blend ?? (p.blend !== undefined ? "normal" : undefined)), children: [image] });
      }
    } else if (typeof item.type === "string") {
      // an inline element definition placed at the point
      const { weight: _w, ...def } = item;
      const sub: RElement = { id: `${el.id}-s${placed.length}`, type: String(item.type), path: el.path, seed: rng.nextU32(), props: { ...def, at, rotate: def.rotate ?? deg, scale: s } };
      const r = sub.type === "text" ? renderText(sub, ctx) : sub.type === "sfx" ? renderSfx(sub, ctx) : await renderMisc(sub, ctx);
      nodes.push(...r.nodes);
    }
  }
  const assetGroups = nodes.filter((node): node is GroupNode => node.kind === "group" && node.children.length === 1 && node.children[0].kind === "image");
  const commonBlend = assetGroups.length > 0 && assetGroups.length === nodes.length && assetGroups.every((node) => node.blend === assetGroups[0].blend) ? assetGroups[0].blend : undefined;
  const blend = p.blend && p.blend !== "normal" ? p.blend as GroupNode["blend"] : commonBlend;
  return { nodes: [{ kind: "group", opacity: typeof p.opacity === "number" ? p.opacity : undefined, blend, clip: reg.path, children: nodes, tag: tag(el, "ink") }], bbox: b };
}

// ---- balloon placement ------------------------------------------------------------

/** coarse alpha maps of the panel's character art: balloons prefer not to cover the figures */
async function silhouettes(refs: RefRegistry, ctx: ElemCtx): Promise<Silhouette[]> {
  const out: Silhouette[] = [];
  const pid = ctx.panel?.panel.id;
  for (const t of refs.all()) {
    if (t.type !== "image" || !t.imagePx || (pid && t.panelId !== pid) || (!t.character && !Object.keys(t.speakers ?? {}).length)) continue;
    const s = await imageSilhouette(t, ctx);
    if (s) out.push(s);
  }
  return out;
}

async function imageSilhouette(t: RefTarget, ctx: ElemCtx): Promise<Silhouette | undefined> {
  if (!t.imagePx || (!t.character && !Object.keys(t.speakers ?? {}).length)) return;
  const { w, h, matrix, assetKey } = t.imagePx;
  const gh = 64;
  const gw = Math.max(8, Math.round((gh * w) / h));
  const px = await ctx.assets.pixels(assetKey, gw, gh, { x: 0, y: 0, w, h });
  if (!px) return;
  const alpha = new Uint8Array(px.width * px.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = px.data[i * 4 + 3];
  return { id: t.id, inv: invertMat(matrix), w, h, gw: px.width, gh: px.height, alpha };
}

function silhouetteCover(r: Rect, sils: Silhouette[]): number {
  let cov = 0;
  for (const s of sils) {
    let hit = 0;
    const N = 5;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const q = applyMat(s.inv, { x: r.x + (r.w * (i + 0.5)) / N, y: r.y + (r.h * (j + 0.5)) / N });
        const gx = Math.floor((q.x / s.w) * s.gw);
        const gy = Math.floor((q.y / s.h) * s.gh);
        if (gx >= 0 && gy >= 0 && gx < s.gw && gy < s.gh && s.alpha[gy * s.gw + gx] > 128) hit++;
      }
    cov += hit / (N * N);
  }
  return Math.min(1, cov);
}

function keepFlashInsidePanel(pl: BalloonPlan): boolean {
  return pl.reactionRayLength !== undefined && (pl.props.clip === "auto" || pl.props.clip === "panel") && !hasOffscreenTail(pl.props);
}

function fitFlashPlacement(box: Rect, panel: Rect, poly: Vec[], margin: number): Rect | null {
  const area = rectInset(panel, margin);
  if (box.w > area.w || box.h > area.h) return null;
  const at = {
    x: Math.min(Math.max(box.x, area.x), area.x + area.w - box.w),
    y: Math.min(Math.max(box.y, area.y), area.y + area.h - box.h),
  };
  const fits = (p: Vec) => rectPts(rectInset({ ...box, ...p }, -margin / 2)).every(q => pointInPolygon(q, poly));
  if (fits(at)) return { ...box, ...at };
  const middle = { x: panel.x + (panel.w - box.w) / 2, y: panel.y + (panel.h - box.h) / 2 };
  if (!fits(middle)) return null;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (fits(lerp(at, middle, mid))) hi = mid;
    else lo = mid;
  }
  return { ...box, ...lerp(at, middle, hi) };
}

function balloonSpeakerImages(ctx: ElemCtx): RefTarget[] {
  const pid = ctx.panel?.panel.id;
  return ctx.refs.allSpeakers().filter(t => t.type === "image" && (!pid || t.panelId === undefined || t.panelId === pid));
}

function balloonMouthObstacles(ctx: ElemCtx, images: Map<string, Item>, drawOrder: PanelGeom[]): Rect[] {
  const panelBox = ctx.panel?.box ?? ctx.geom.baseFrame;
  const radius = 2 * ctx.u.k;
  return balloonSpeakerImages(ctx).flatMap(t => {
    const p = t.anchors.mouth;
    const item = images.get(t.id);
    const art = t.imageSilhouette;
    const image = art?.children.find(node => node.kind === "image");
    if (!p || !item?.nodes.length || item.el.props.opacity === 0 || !image) return [];
    const local = image.transform ? applyMat(invertMat(image.transform), p) : p;
    if (!pointInPolygon(local, rectPts(image.dest)) ||
      (art?.clip && !flattenPath(art.clip, 0.05).some(c => pointInPolygon(p, c.pts)))) return [];
    const owner = item.source === 0 ? drawOrder[item.panelIdx] : undefined;
    if (!item.free && owner) {
      const poly = panelShapePoly(owner, ctx.geom);
      const contour = poly === owner.polygon ? poly : flattenPath(panelClip(owner, poly), 0.05)[0]?.pts ?? [];
      if (owner.panel.props.visible === false || !pointInPolygon(p, contour)) return [];
    }
    const clip = item.el.props.clip;
    if (isObj(clip)) {
      const targets = Array.isArray(clip.to) ? drawOrder.filter(pg => (clip.to as string[]).includes(pg.panel.id)) : owner ? [owner] : [];
      if ((targets.length || Array.isArray(clip.to)) && !targets.some(pg =>
        flattenPath(openClipPath(pg, clip, ctx.geom, ctx.u), 0.05).some(c => pointInPolygon(p, c.pts)))) return [];
    }
    const box = { x: p.x - radius, y: p.y - radius, w: 2 * radius, h: 2 * radius };
    return rectIntersect(box, panelBox) ? [box] : [];
  });
}

function placeBalloons(plans: BalloonPlan[], ctx: ElemCtx, refs: RefRegistry, processed: Map<string, Item>, hard: Rect[], sils: Silhouette[] = [], replan?: (pl: BalloonPlan, props: Obj) => BalloonPlan | null) {
  plans = [...plans].sort((a, b) => Number(a.props.as === "aside") - Number(b.props.as === "aside"));
  const u = ctx.u;
  const geom = ctx.geom;
  const rtl = geom.rtl;
  const panelBox = ctx.panel ? ctx.panel.box : geom.baseFrame;
  const dialogueBounds = (pl: BalloonPlan): Rect => {
    const a = pl.props.rotate === undefined ? 0 : parseAngle(pl.props.rotate as string);
    return a ? boundsOf(pl.body.contour.pts.map(q => rot(q, a))) : pl.outer;
  };
  // the box a balloon drawn at outer-box centre c covers, rotation included
  const drawnRect = (q: BalloonPlan, c: Vec): Rect => {
    const b = dialogueBounds(q);
    return { x: b.x + c.x - q.outer.w / 2 - q.outer.x, y: b.y + c.y - q.outer.h / 2 - q.outer.y, w: b.w, h: b.h };
  };
  // only an overlap connection draws the two bodies as one, so only it may overlap its partner
  const overlapIds = (q: BalloonPlan) => (q.props.connect === undefined ? [] : (Array.isArray(q.props.connect) ? q.props.connect : [q.props.connect]) as Obj[]).filter(c => (c.style ?? "overlap") === "overlap").map(c => String(c.to));
  const linked = (a: BalloonPlan, b: BalloonPlan) => overlapIds(a).includes(b.el.id) || overlapIds(b).includes(a.el.id);
  const panelDialogueCenter = (b: Rect, c: Vec): Vec | undefined => {
    const box = rectInset(panelBox, 0.25 * u.k);
    if (b.w > box.w || b.h > box.h) return;
    return {
      x: Math.max(box.x - b.x, Math.min(c.x, box.x + box.w - b.x - b.w)),
      y: Math.max(box.y - b.y, Math.min(c.y, box.y + box.h - b.y - b.h)),
    };
  };
  const fitDialogue = (pl: BalloonPlan, c: Vec): Vec => {
    if (!pl.fitDialogueInPanel) return c;
    const fit = panelDialogueCenter(dialogueBounds(pl), c);
    if (fit) return fit;
    ctx.bag.warn("BALLOON_NO_SPACE", `balloon ${pl.el.id} cannot fit within its panel at the dialogue font size`, { path: pl.el.path, elementId: pl.el.id });
    return c;
  };
  // a cut body grows so what the frame leaves of it still holds the lines (spec 6.10.3)
  if (ctx.panel && replan) {
    for (const [i, pl] of plans.entries()) {
      const sides = cutSides(pl.props);
      if (!sides.length || pl.props.size !== undefined) continue;
      const b = dialogueBounds(pl);
      // a body cut by two facing sides is a band: across it, it only needs the lines plus a margin
      const own = {
        w: sides.includes("top") && sides.includes("bottom") ? Math.min(b.w, pl.text.width * 1.6) : b.w,
        h: sides.includes("left") && sides.includes("right") ? Math.min(b.h, pl.text.height * 1.6) : b.h,
      };
      const grow = (o: { w: number; h: number }) => {
        const g = cutSize(o, panelBox, sides, side => cutDepth(pl.props, side));
        const size = [`${pl.outer.w * g.w / b.w}mm`, `${pl.outer.h * g.h / b.h}mm`];
        return { size, vp: replan(pl, { ...pl.props, size }) };
      };
      let { size, vp } = grow(own);
      // a band too thin for the shape's padding would shrink the lettering: keep the uncut depth instead
      if (vp && vp.fontScaleApplied < pl.fontScaleApplied - 1e-6 && (own.w < b.w || own.h < b.h)) ({ size, vp } = grow(b));
      if (vp) plans[i] = Object.assign(pl, { ...vp, el: pl.el, explicit: pl.explicit, props: { ...pl.props, size } });
    }
  }
  const obstacles: { r: Rect; w: number; ellipse?: boolean }[] = [];
  for (const it of processed.values()) {
    const el = it.el;
    if (el && (el.type === "text" || el.type === "sfx") && rectIntersect(it.bbox, panelBox)) obstacles.push({ r: it.bbox, w: 50 });
    // marks the author placed (sparkles, sweat, ...) should stay visible
    else if (el && el.type === "mark" && rectIntersect(it.bbox, panelBox)) obstacles.push({ r: it.bbox, w: 30 });
  }
  const pid = ctx.panel?.panel.id;
  const faces = panelFaces(refs, pid, panelBox).map(f => f.r);
  // the body keeps a margin from every face (spec 6.12.2): closer candidates are ruled out
  const faceShortfall = (vp: BalloonPlan, c: Vec, rect: Rect): number => {
    if (!faces.length || !hasBody(vp)) return 0;
    let worst = 0;
    // the rotated body can reach past the unrotated box
    const poly = bodyPolygon(vp, { x: c.x - (vp.outer.x + rect.w / 2), y: c.y - (vp.outer.y + rect.h / 2) });
    const box = boundsOf(poly);
    for (const f of faces) {
      const m = faceMarginOf(vp, f, u);
      if (m <= 0 || !rectIntersect(rectInset(box, -m), f)) continue;
      const d = faceDistance(poly, f);
      if (d < m - 1e-6) worst = Math.max(worst, (m - d) / m);
    }
    return worst;
  };
  const speakers = balloonSpeakerImages(ctx);
  for (const t of speakers) {
    // faces are roughly elliptical: the corners of the face box are free space
    for (const [k, rg] of Object.entries(t.regions)) if ((k === "face" || k === "avoid") && rectIntersect(rg.bbox, panelBox)) obstacles.push({ r: rg.bbox, w: 60, ellipse: k === "face" });
  }
  const placedRects: Rect[] = [];
  const attachedRects: Rect[] = [];
  const placedPlans: BalloonPlan[] = [];
  const setCenter = (pl: BalloonPlan, c: Vec) => {
    pl.center = c;
    placedPlans.push(pl);
    placedRects.push({ x: c.x + pl.outer.x, y: c.y + pl.outer.y, w: pl.outer.w, h: pl.outer.h });
  };
  /** the centre that cuts `pl` by its `cut` sides, keeping `free` on an uncut axis */
  const cutAt = (pl: BalloonPlan, free: Vec): Vec => cutCenter(dialogueBounds(pl), panelBox, cutSides(pl.props), side => cutDepth(pl.props, side), free, ctx.panelPoly);
  // explicit first
  for (const pl of plans) {
    const attach = pl.props.attach as string | undefined;
    if (ctx.panel && attach !== "none" && (attach || pl.props.as === "narration")) {
      const pc = { u, coordsBox: ctx.coordsBox, refs, panelId: pid, bag: ctx.bag, path: pl.el.path };
      const at = pl.props.at !== undefined ? resolvePoint(pl.props.at, pc) ?? undefined : undefined;
      const border = (ctx.panel?.panel.props.border ?? {}) as Obj;
      const hand = resolveHand(ctx.panel?.panel.props.hand, u);
      const sides = isObj(border.sides) ? border.sides as Obj : {};
      const frame = { ...panelBox };
      for (const side of ["top", "right", "bottom", "left"]) {
        const override = sides[side];
        const b = { ...border, ...(isObj(override) ? override : {}) };
        const width = override === "none" || b.style === "none" || ctx.panel?.bledSides.includes(side) ? 0 : resolveStroke(b, hand, u).width / 2;
        if (side === "left") { frame.x += width; frame.w -= width; }
        if (side === "right") frame.w -= width;
        if (side === "top") { frame.y += width; frame.h -= width; }
        if (side === "bottom") frame.h -= width;
      }
      const stroke = resolveStroke(pl.props.stroke, pl.hand, u).width;
      const cutBy = cutSides(pl.props).length > 0;
      // a cut narration is checked for room where the cut leaves it, not at its corner
      const snap = (p: Vec | undefined) => (p && cutBy ? cutAt(pl, p) : p);
      let c = snap(attachedBalloonCenter(attach, pl.props.as === "narration", frame, pl.outer, stroke, at));
      if (!attach) {
        const free = (p: Vec) => !attachedRects.some(r => rectOverlapArea({ x: p.x + pl.outer.x, y: p.y + pl.outer.y, w: pl.outer.w, h: pl.outer.h }, r) > 0);
        if (c && !free(c)) {
          const corners = rtl ? ["top-right", "top-left", "bottom-right", "bottom-left"] : ["top-left", "top-right", "bottom-left", "bottom-right"];
          c = corners.map(side => snap(attachedBalloonCenter(side, true, frame, pl.outer, stroke))!).find(free);
        }
      }
      if (c) {
        pl.explicit = true;
        if (cutBy) pl.edgeCut = true;
        setCenter(pl, c);
        attachedRects.push(placedRects[placedRects.length - 1]);
        continue;
      }
    }
    if (!pl.explicit) continue;
    const pc = { u, coordsBox: ctx.coordsBox, refs, panelId: pid, bag: ctx.bag, path: pl.el.path, safeBox: u.units !== "px" ? geom.safe : undefined };
    // rotation is applied around the body centre when drawing, not to the placement box
    const r = place({ ...pl.props, rotate: undefined }, pl.outer.w, pl.outer.h, pc);
    const tl = { ...r.bbox };
    // a balloon must not run off the trimmed page (it may cross gutters and panel borders)
    const lim = rectInset(geom.trim, 1 * u.k);
    const offscreen = hasOffscreenTail(pl.props);
    const cut = ctx.panel ? cutSides(pl.props) : [];
    if (cut.length) {
      pl.edgeCut = true;
      setCenter(pl, cutAt(pl, { x: tl.x - pl.outer.x, y: tl.y - pl.outer.y }));
      continue;
    }
    if (ctx.panelPoly && keepFlashInsidePanel(pl)) {
      const fitted = fitFlashPlacement(tl, panelBox, ctx.panelPoly, u.k);
      if (fitted) {
        setCenter(pl, { x: fitted.x - pl.outer.x, y: fitted.y - pl.outer.y });
        continue;
      }
    }
    if (!offscreen && (tl.x < lim.x - 0.01 || tl.y < lim.y - 0.01 || tl.x + tl.w > lim.x + lim.w + 0.01 || tl.y + tl.h > lim.y + lim.h + 0.01)) {
      tl.x = Math.min(Math.max(tl.x, lim.x), Math.max(lim.x, lim.x + lim.w - tl.w));
      tl.y = Math.min(Math.max(tl.y, lim.y), Math.max(lim.y, lim.y + lim.h - tl.h));
      ctx.bag.info("BALLOON_SHIFTED", `balloon ${pl.el.id} was moved inside the page`, { path: pl.el.path, elementId: pl.el.id });
    }
    // a balloon cut by the outer frame (clip: auto) keeps its text clear of the frame line
    if (ctx.panel && pl.props.clip === "auto" && !offscreen && !containsBalloon(pl.el, ctx)) {
      const pb = ctx.panel.box;
      const m = Math.max(2.5 * u.k, pl.text.fontSize * 0.8);
      const tx = tl.x - pl.outer.x + pl.innerCenter.x + pl.textOffset.x - pl.text.width / 2;
      const ty = tl.y - pl.outer.y + pl.innerCenter.y + pl.textOffset.y - pl.text.height / 2;
      const sides = new Set(ctx.panel.edgeSides);
      let dx = 0;
      let dy = 0;
      if (sides.has("left") && tx < pb.x + m) dx = pb.x + m - tx;
      if (sides.has("right") && tx + pl.text.width > pb.x + pb.w - m) dx = Math.min(dx || Infinity, pb.x + pb.w - m - tx - pl.text.width);
      if (sides.has("top") && ty < pb.y + m) dy = pb.y + m - ty;
      if (sides.has("bottom") && ty + pl.text.height > pb.y + pb.h - m) dy = Math.min(dy || Infinity, pb.y + pb.h - m - ty - pl.text.height);
      if (isFinite(dx)) tl.x += dx;
      if (isFinite(dy)) tl.y += dy;
    }
    const c = { x: tl.x - pl.outer.x, y: tl.y - pl.outer.y };
    const clip = pl.props.clip;
    const b = dialogueBounds(pl);
    const clipped = clip === "panel" || (clip === "auto" && ctx.panel && crossesOuterEdge(ctx.panel, { ...b, x: c.x + b.x, y: c.y + b.y }, u.k));
    setCenter(pl, clipped ? fitDialogue(pl, c) : c);
  }
  const apOf = (pl: BalloonPlan) => (isObj(pl.props.autoPlace) ? (pl.props.autoPlace as Obj) : {});
  const isFlow = (pl: BalloonPlan) => (isObj(pl.props.autoPlace) ? apOf(pl).mode : pl.props.autoPlace) === "flow";
  const ap0 = plans.map(apOf).find((a) => a.inset !== undefined);
  const inset = ap0 ? toMm(ap0.inset as string, u) : 1.5 * u.k;
  let area = rectInset(panelBox, inset);
  // text must stay inside the safe area even in bled panels
  if (u.units !== "px") area = rectIntersect(area, geom.safe) ?? area;
  // reading position of a balloon from its top edge: mostly top-to-bottom, then right-to-left (rtl)
  // (a diagonal flow: 1 mm further along the line counts as 1 mm lower, normalised by the area size)
  const sOf = (c: Vec, h: number) => {
    const xr = rtl ? area.x + area.w - c.x : c.x - area.x;
    const yt = c.y - h / 2 - area.y;
    return (yt + xr) / Math.max(1, area.w + area.h);
  };
  // reading order against the previous balloon, as a reader scans rows (spec 6.12.2):
  // a balloon clearly below the previous one starts a new row (any x); one sharing its row must
  // lie further along the reading direction; one above it reads out of order
  const orderCost = (P: Rect, Rr: Rect, W0: number, Wr: number) => {
    const tolY = Math.min(P.h, Rr.h) * 0.15;
    if (Rr.y >= P.y + P.h - tolY) return 0;
    const vov = Math.min(Rr.y + Rr.h, P.y + P.h) - Math.max(Rr.y, P.y);
    if (vov <= 0) return W0 * (1 + (P.y - (Rr.y + Rr.h)) / Math.max(1, area.h));
    const along = rtl ? P.x - (Rr.x + Rr.w) : Rr.x - (P.x + P.w);
    const tolX = 1.5 * u.k;
    // rising within the row also reads ambiguously
    const rise = Math.max(0, P.y - Rr.y - area.h * 0.04) / Math.max(1, area.h);
    return (along >= -tolX ? 0 : W0 * Math.min(1, 0.15 + -along / Math.max(1, Math.min(P.w, Rr.w)))) + Wr * rise;
  };
  // the balloons are placed in list order, keeping several partial layouts (a beam): a greedy
  // choice for one balloon must not leave the later ones without a place in reading order
  interface BeamState {
    rects: Rect[];
    prevS: number | null;
    /** the previous balloon's box: the reading-order cost compares against it */
    prevRect: Rect | null;
    centers: Map<BalloonPlan, Vec>;
    costs: Map<BalloonPlan, number>;
    /** the variant (line length) chosen for each balloon */
    shapes: Map<BalloonPlan, BalloonPlan>;
    total: number;
    flowX: number;
    flowY: number;
    rowH: number;
  }
  const BEAM = 6;
  let beam: BeamState[] = [{ rects: placedRects.slice(), prevS: null, prevRect: null, centers: new Map(), costs: new Map(), shapes: new Map(), total: 0, flowX: rtl ? area.x + area.w : area.x, flowY: area.y, rowH: 0 }];
  const step = Math.max(1.5 * u.k, Math.min(area.w, area.h) / 28);
  const air = 2 * u.k;
  const edgeCandidates = new Map<BalloonPlan, Vec[]>();
  for (const pl of plans) {
    const w = pl.outer.w;
    const h = pl.outer.h;
    const next: BeamState[] = [];
    if (pl.explicit) {
      const ps = sOf({ x: pl.center!.x + pl.outer.x + w / 2, y: pl.center!.y + pl.outer.y + h / 2 }, h);
      for (const st of beam) next.push({ ...st, prevS: ps, prevRect: { x: pl.center!.x + pl.outer.x, y: pl.center!.y + pl.outer.y, w, h } });
      beam = next;
      continue;
    }
    if (isFlow(pl)) {
      for (const st0 of beam) {
        const st = { ...st0, rects: st0.rects.slice(), centers: new Map(st0.centers), costs: new Map(st0.costs) };
        let dx = 0;
        let dy = 0;
        let cx = 0;
        let cy = 0;
        const cut = ctx.panel && cutSides(pl.props).length > 0;
        const cursor = { flowX: st.flowX, flowY: st.flowY, rowH: st.rowH };
        let first: { cx: number; cy: number; dx: number; dy: number } | undefined;
        let prev: Vec | undefined;
        let fromStart = false;
        // a balloon cut at the top or bottom keeps its height whatever row it is in
        const pinned = cut && cutSides(pl.props).some(sd => sd === "top" || sd === "bottom");
        for (let attempt = 0; ; attempt++) {
          if ((rtl ? st.flowX - w < area.x : st.flowX + w > area.x + area.w) && st.rowH > 0) {
            st.flowX = rtl ? area.x + area.w : area.x;
            st.flowY += st.rowH + 1 * u.k;
            st.rowH = 0;
          }
          const x = rtl ? st.flowX - w / 2 : st.flowX + w / 2;
          for (const r of attachedRects.slice().sort((a, b) => a.y - b.y)) {
            if (rectOverlapArea({ x: x - w / 2, y: st.flowY, w, h }, r) > 0) {
              const rowBottom = st.flowY + st.rowH;
              st.flowY = r.y + r.h + 1 * u.k;
              st.rowH = Math.max(0, rowBottom - st.flowY);
            }
          }
          const y = st.flowY + h / 2;
          dx = 0;
          dy = 0;
          if (pl.fitDialogueInPanel) {
            const b = dialogueBounds(pl);
            const origin = { x: x - w / 2 - pl.outer.x, y: y - h / 2 - pl.outer.y };
            const fit = panelDialogueCenter(b, origin);
            const proposed = fit && { ...b, x: b.x + fit.x, y: b.y + fit.y };
            if (!fit || (proposed && (fit.x !== origin.x || fit.y !== origin.y) && [...st.rects, ...attachedRects].some(r => rectOverlapArea(proposed, rectInset(r, -0.99 * u.k)) > 0))) {
              st.costs.set(pl, Infinity);
              st.total += 1000;
            } else {
              dx = fit.x - origin.x;
              dy = fit.y - origin.y;
            }
          }
          cx = x + dx;
          cy = y + dy;
          if (cut) {
            // a cut balloon leaves its row for its cut sides; the row goes on from where it would have stood
            const o = cutAt(pl, { x: cx - w / 2 - pl.outer.x, y: cy - h / 2 - pl.outer.y });
            cx = o.x + pl.outer.x + w / 2;
            cy = o.y + pl.outer.y + h / 2;
          }
          // nothing may land on a cut balloon of the flow, nor a cut one on anything placed before it
          const own = drawnRect(pl, { x: cx, y: cy });
          const others = [...st.centers].filter(([q]) => !linked(pl, q) && (cut || (isFlow(q) && cutSides(q.props).length))).map(([q, c]) => drawnRect(q, c));
          const fixed = cut ? placedPlans.filter(q => !linked(pl, q)).map(q => drawnRect(q, { x: q.center!.x + q.outer.x + q.outer.w / 2, y: q.center!.y + q.outer.y + q.outer.h / 2 })) : [];
          const hit = [...others, ...fixed].filter(r => rectOverlapArea(own, r) > 0);
          if (!hit.length) break;
          const moved = !prev || Math.abs(cx - prev.x) > 1e-6 || Math.abs(cy - prev.y) > 1e-6;
          prev = { x: cx, y: cy };
          first ??= { cx, cy, dx, dy };
          // taken: a balloon pinned to the top or bottom tries the row start, then slides along its side past
          // what it runs into; any other tries the next row below the row and what it ran into
          const rowStart = rtl ? area.x + area.w : area.x;
          const toStart = pinned && !fromStart && Math.abs(st.flowX - rowStart) > 1e-6;
          const slid = st.flowX + (rtl ? Math.min(...hit.map(r => r.x)) - 1 * u.k - (own.x + own.w) : Math.max(...hit.map(r => r.x + r.w)) + 1 * u.k - own.x);
          const slides = rtl ? slid - w >= area.x : slid + w <= area.x + area.w;
          const nextY = st.flowY + Math.max(st.rowH, ...hit.map(r => r.y + r.h - own.y), 0) + 1 * u.k;
          if (!moved || (pinned ? !toStart && !slides : nextY + h > area.y + area.h) || attempt > 8) {
            ({ cx, cy, dx, dy } = first);
            Object.assign(st, cursor);
            st.costs.set(pl, Infinity);
            st.total += 1000;
            break;
          }
          if (pinned) {
            st.flowX = toStart ? rowStart : slid;
            fromStart = true;
            continue;
          }
          st.flowX = rowStart;
          st.flowY = nextY;
          st.rowH = 0;
        }
        // moved along its side, it leaves the row going on from where it first stood
        if (pinned && prev) Object.assign(st, cursor);
        st.centers.set(pl, { x: cx, y: cy });
        st.rects.push({ x: cx - w / 2, y: cy - h / 2, w, h });
        st.flowX += dx + (rtl ? -(w + 1 * u.k) : w + 1 * u.k);
        st.rowH = Math.max(st.rowH, h + dy);
        st.prevS = sOf({ x: cx, y: cy }, h);
        st.prevRect = { x: cx - w / 2, y: cy - h / 2, w, h };
        next.push(st);
      }
      beam = next;
      continue;
    }
    const who = pl.props.who as string | undefined;
    const offSide = isObj(pl.props.tail) ? ((pl.props.tail as Obj).offscreen as string | undefined) : undefined;
    const speaker = who && !offSide ? refs.point(who, pid) : null;
    const aside = pl.props.as === "aside";
    const face = aside && who ? refs.target(who, pid)?.regions.face?.bbox : undefined;
    // cost weights (spec 6.12.2), overridable per balloon with autoPlace.weights
    const W = { order: 120, rise: 30, flow: 3, start: 4, overlap: 50, avoid: 60, figure: 25, speaker: 0, tail: 4, top: 1, outside: 30, offscreen: 8, reshape: 3, ...((apOf(pl).weights as Record<string, number> | undefined) ?? {}) };
    if (aside) Object.assign(W, { order: 0, rise: 0, flow: 0, start: 0, top: 0, figure: 0, speaker: face ? 0 : 1.5, overlap: 10000, avoid: 10000, outside: 10000 });
    // the balloon may also be set with shorter or longer lines when that finds it a free place
    const variants: { vp: BalloonPlan; extra: number }[] = [{ vp: pl, extra: 0 }];
    if (!aside && !pl.fitDialogueInPanel && replan && apOf(pl).reshape !== false && pl.props.maxChars === undefined && Array.from(pl.text.plain ?? "").length > 5) {
      const base = pl.text.lines.length ? Math.max(...pl.text.lines.map((l) => Array.from(l.text ?? "").length)) : 8;
      for (const m of [Math.max(3, Math.round(base * 0.6)), Math.round(base * 1.5)]) {
        if (m === base) continue;
        const vp = replan(pl, { ...pl.props, maxChars: m });
        // a reshaped balloon must not break worse than the original (mid-phrase, one word per line)
        if (vp && (Math.abs(vp.outer.w - pl.outer.w) > 1 || Math.abs(vp.outer.h - pl.outer.h) > 1) && breakFaults(vp.text, ctx.lang) <= breakFaults(pl.text, ctx.lang)) variants.push({ vp, extra: W.reshape });
      }
    }
    // the parts of the cost that do not depend on the other balloons are computed once
    const cells: { c: Vec; rect: Rect; base: number; s: number; vp: BalloonPlan; w: number; h: number }[] = [];
    const cutCells: typeof cells = [];
    const fittingDialogue = variants.some(({ vp }) => vp.dialogueExceedsMaxSize === false);
    for (const { vp, extra } of variants) {
      if (fittingDialogue && vp.dialogueExceedsMaxSize) continue;
      const w = vp.outer.w;
      const h = vp.outer.h;
      const flashPanel = keepFlashInsidePanel(vp) ? ctx.panelPoly : undefined;
      const R = (w + h) / 4;
      const xs: number[] = [];
      const ys: number[] = [];
      for (let x = area.x + w / 2; x <= Math.max(area.x + w / 2, area.x + area.w - w / 2) + 0.01; x += step) xs.push(x);
      for (let y = area.y + h / 2; y <= Math.max(area.y + h / 2, area.y + area.h - h / 2) + 0.01; y += step) ys.push(y);
      const cut = ctx.panel ? cutSides(vp.props) : [];
      if (cut.length) {
        const c = cutCenter(dialogueBounds(vp), panelBox, cut, side => cutDepth(vp.props, side), { x: NaN, y: NaN });
        if (!isNaN(c.x)) xs.splice(0, xs.length, c.x + vp.outer.x + w / 2);
        if (!isNaN(c.y)) ys.splice(0, ys.length, c.y + vp.outer.y + h / 2);
      }
      if (face) {
        const gap = Math.max(w, h) * 0.05 + 0.4 * u.k;
        xs.push(...[face.x - gap - w / 2, face.x + face.w + gap + w / 2].filter(x => x >= area.x + w / 2 && x <= area.x + area.w - w / 2));
        ys.push(Math.min(area.y + area.h - h / 2, Math.max(area.y + h / 2, face.y + face.h * 0.6)));
      }
      for (const y of ys) {
        for (const x of xs) {
          const c = { x, y };
          const rect = { x: x - w / 2, y: y - h / 2, w, h };
          if (!cut.length && containsBalloon(pl.el, ctx) && ctx.panelPoly && !polygonFits(bodyPolygon(vp, { x: x - (vp.outer.x + w / 2), y: y - (vp.outer.y + h / 2) }), ctx.panelPoly, frameClearance(ctx))) continue;
          const A = w * h;
          let cost = extra;
          if (flashPanel && !rectPts(rectInset(rect, -u.k / 2)).every(q => pointInPolygon(q, flashPanel))) cost += 1000;
          const clearance = aside ? rectInset(rect, -Math.max(w, h) * 0.05 - 0.35 * u.k) : rect;
          if (aside) {
            for (const ob of obstacles) if (rectOverlapArea(clearance, ob.r) > 0) cost += 10000;
            if (face) {
              const gap = Math.max(w, h) * 0.05 + 0.4 * u.k;
              const left = Math.abs(rect.x + w - (face.x - gap));
              const right = Math.abs(rect.x - (face.x + face.w + gap));
              const dy = Math.abs(c.y - (face.y + face.h * 0.6));
              cost += (Math.min(left, right) + dy * 1.5) / Math.max(1, u.k);
            }
          }
          // lettering keeps a little air around it: text and SFX boxes count with a margin
          for (const ob of obstacles) if (!aside) cost += (ob.w === 60 ? W.avoid : ob.w) * (ob.ellipse ? ellipseOverlap(rect, ob.r) : rectOverlapArea(rect, rectInset(ob.r, -air)) / A);
          for (const hr of hard) if (rectOverlapArea(rect, hr) > 0) cost += 1000;
          if (!aside) {
            const short = faceShortfall(vp, c, rect);
            if (short > 0) cost += 1000 + 100 * short;
          }
          if (sils.length) cost += W.figure * silhouetteCover(rect, sils);
          if (speaker) cost += W.speaker * Math.abs(Math.hypot(x - speaker.x, y - speaker.y) / R - 1.6);
          cost += W.top * ((y - area.y) / Math.max(1, area.h));
          if (offSide) {
            const dEdge = offSide === "right" ? area.x + area.w - (x + w / 2) : offSide === "left" ? x - w / 2 - area.x : offSide === "top" ? y - h / 2 - area.y : area.y + area.h - (y + h / 2);
            cost += W.offscreen * Math.max(0, dEdge) / Math.max(1, offSide === "left" || offSide === "right" ? area.w : area.h);
          }
          const inside = rectIntersect(rect, area);
          if (!cut.length) cost += W.outside * (1 - (inside ? inside.w * inside.h : 0) / A);
          cells.push({ c, rect, base: cost, s: sOf(c, h), vp, w, h });
        }
      }
      if (containsBalloon(pl.el, ctx) && ctx.panelPoly && !aside && !cells.length) {
        const poly = ctx.panelPoly;
        const mid = center(boundsOf(poly));
        for (let i = 0; i < poly.length; i++) for (const t of [0, 0.5]) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          const edge = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
          const d = Math.hypot(mid.x - edge.x, mid.y - edge.y) || 1;
          const c = t === 0
            ? { x: edge.x + (mid.x - edge.x) / d * w * 0.6, y: edge.y + (mid.y - edge.y) / d * h * 0.6 }
            : { x: edge.x, y: edge.y };
          if (t !== 0) {
            const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            const sign = polygonArea(poly) >= 0 ? 1 : -1;
            const normal = { x: -(b.y - a.y) / length * sign, y: (b.x - a.x) / length * sign };
            const shapeCenter = { x: c.x - (vp.outer.x + w / 2), y: c.y - (vp.outer.y + h / 2) };
            const depths = bodyPolygon(vp, shapeCenter).map(p => (p.x - edge.x) * normal.x + (p.y - edge.y) * normal.y);
            const shift = -Math.min(...depths) - (Math.max(...depths) - Math.min(...depths)) * 0.15;
            c.x += normal.x * shift;
            c.y += normal.y * shift;
          }
          const rect = { x: c.x - w / 2, y: c.y - h / 2, w, h };
          const candidate = { ...vp, center: { x: c.x - (vp.outer.x + w / 2), y: c.y - (vp.outer.y + h / 2) } };
          if (!autoEdgeCutFits(candidate, ctx, t === 0)) continue;
          let cost = -0.02 + extra + W.top * ((c.y - area.y) / Math.max(1, area.h));
          for (const ob of obstacles) cost += (ob.w === 60 ? W.avoid : ob.w) * (ob.ellipse ? ellipseOverlap(rect, ob.r) : rectOverlapArea(rect, rectInset(ob.r, -air)) / (w * h));
          for (const hr of hard) if (rectOverlapArea(rect, hr) > 0) cost += 1000;
          const short = faceShortfall(vp, c, rect);
          if (short > 0) cost += 1000 + 100 * short;
          if (sils.length) cost += W.figure * silhouetteCover(rect, sils);
          if (speaker) cost += W.speaker * Math.abs(Math.hypot(c.x - speaker.x, c.y - speaker.y) / R - 1.6);
          cutCells.push({ c, rect, base: cost, s: sOf(c, h), vp, w, h });
        }
      }
    }
    if (!cells.length) {
      cells.push(...cutCells);
      edgeCandidates.set(pl, cutCells.map(cell => cell.c));
    }
    if (!cells.length) cells.push({ c: center(area), rect: { x: center(area).x - w / 2, y: center(area).y - h / 2, w, h }, base: 999, s: sOf(center(area), h), vp: pl, w, h });
    for (const st of beam) {
      const scored = cells.map((cell) => {
        let cost = cell.base;
        if (st.prevS === null) {
          const cornerX = rtl ? area.x + area.w : area.x;
          cost += W.start * Math.hypot((cell.c.x - cornerX) / area.w, (cell.c.y - area.y) / area.h);
        } else if (st.prevRect) {
          cost += orderCost(st.prevRect, cell.rect, W.order, W.rise);
          // letterers set the next balloon right after the previous one, or at the start of the next row
          const P = st.prevRect;
          const g = 1.5 * u.k;
          const nextX = rtl ? P.x - g - cell.w / 2 : P.x + P.w + g + cell.w / 2;
          const rowX = rtl ? area.x + area.w - cell.w / 2 : area.x + cell.w / 2;
          const d1 = Math.hypot(cell.c.x - nextX, cell.rect.y - P.y);
          const d2 = Math.hypot(cell.c.x - rowX, cell.rect.y - (P.y + P.h + g));
          cost += W.flow * Math.min(d1, d2) / Math.max(1, Math.hypot(area.w, area.h));
        }
        const A = cell.w * cell.h;
        // balloons that touch read as one shape: keep about 2 mm between them
        for (const pr of st.rects) cost += W.overlap * (rectOverlapArea(cell.rect, pr) / A) + W.overlap * 0.3 * (rectOverlapArea(cell.rect, rectInset(pr, -air)) / A) + (aside && rectOverlapArea(rectInset(cell.rect, -Math.max(cell.w, cell.h) * 0.05 - 0.7 * u.k), pr) > 0 ? 10000 : 0);
        // tail path crossing other balloons
        if (speaker) for (const pr of st.rects) if (segRect(cell.c, speaker, pr)) cost += W.tail;
        return { cell, cost };
      });
      scored.sort((p, q) => p.cost - q.cost);
      // a few good and mutually distinct positions per partial layout
      const picks: typeof scored = [];
      for (const sc of scored) {
        if (picks.length >= BEAM) break;
        if (picks.some((pk) => pk.cell.vp === sc.cell.vp && Math.hypot(pk.cell.c.x - sc.cell.c.x, pk.cell.c.y - sc.cell.c.y) < step * 2.5)) continue;
        picks.push(sc);
      }
      for (const pk of picks) {
        const centers = new Map(st.centers);
        centers.set(pl, pk.cell.c);
        const costs = new Map(st.costs);
        costs.set(pl, pk.cost);
        const shapes = new Map(st.shapes);
        shapes.set(pl, pk.cell.vp);
        next.push({ ...st, rects: [...st.rects, pk.cell.rect], prevS: pk.cell.s, prevRect: pk.cell.rect, centers, costs, shapes, total: st.total + pk.cost });
      }
    }
    next.sort((p, q) => p.total - q.total);
    beam = next.slice(0, BEAM);
  }
  const chosen = beam[0];
  for (const pl of plans) {
    const c = chosen?.centers.get(pl);
    if (pl.explicit || !c) continue;
    const threshold = typeof apOf(pl).threshold === "number" ? (apOf(pl).threshold as number) : 25;
    if ((chosen.costs.get(pl) ?? 0) > threshold) ctx.bag.warn("BALLOON_NO_SPACE", `no good position for balloon ${pl.el.id}`, { path: pl.el.path, elementId: pl.el.id });
    const vp = chosen.shapes.get(pl);
    if (vp && vp !== pl) Object.assign(pl, { ...vp, el: pl.el, props: pl.props });
    if ((ctx.panel && cutSides(pl.props).length) || edgeCandidates.get(pl)?.some(p => Math.hypot(p.x - c.x, p.y - c.y) < 1e-6)) pl.edgeCut = true;
    const origin = { x: c.x - (pl.outer.x + pl.outer.w / 2), y: c.y - (pl.outer.y + pl.outer.h / 2) };
    pl.center = ctx.panel && cutSides(pl.props).length ? cutAt(pl, origin) : pl.edgeCut || isFlow(pl) ? origin : fitDialogue(pl, origin);
  }
  // reading-order and overlap checks over the final positions
  const rects = plans.filter((pl) => pl.center).map((pl) => ({ pl, r: { x: pl.center!.x + pl.outer.x, y: pl.center!.y + pl.outer.y, w: pl.outer.w, h: pl.outer.h } }));
  // each balloon must read after the one before it, by the same row rule the placement uses (spec 6.12.3)
  const unlinked = rects.filter((r) => !r.pl.props.connect && r.pl.props.as !== "aside");
  for (let i = 1; i < unlinked.length; i++) {
    if (orderCost(unlinked[i - 1].r, unlinked[i].r, 1, 0) > 0.3) {
      ctx.bag.info("BALLOON_ORDER_MISMATCH", `balloon ${unlinked[i].pl.el.id} reads before ${unlinked[i - 1].pl.el.id} by its position`, { path: unlinked[i].pl.el.path, elementId: unlinked[i].pl.el.id });
      break;
    }
  }
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i].r;
      const b = rects[j].r;
      const ov = rectOverlapArea(a, b);
      // earlier balloons are drawn on top: a large overlap hides the later one's text
      if (ov > 0.2 * Math.min(a.w * a.h, b.w * b.h) && !rects[j].pl.props.connect && !rects[i].pl.props.connect) ctx.bag.warn("BALLOON_TEXT_HIDDEN", `balloon ${rects[j].pl.el.id} is largely covered by ${rects[i].pl.el.id}`, { path: rects[j].pl.el.path, elementId: rects[j].pl.el.id });
    }
}

function panelFaces(refs: RefRegistry, pid: string | undefined, panelBox: Rect): { r: Rect; id: string }[] {
  const faces: { r: Rect; id: string }[] = [];
  for (const t of refs.allSpeakers()) {
    if (t.type !== "image" || (pid && t.panelId !== undefined && t.panelId !== pid)) continue;
    const f = t.regions.face?.bbox;
    if (f && rectIntersect(f, panelBox)) faces.push({ r: f, id: t.id });
  }
  return faces;
}

/** balloons with a drawn body; `shape: none` (aside, monologue) sets bare text */
function hasBody(pl: BalloonPlan): boolean {
  return pl.params.kind !== "none" && pl.props.as !== "aside" && pl.body.contour.pts.length > 0;
}

/** clearance a balloon body keeps from a face box: `faceMargin`, by default max(3 bmm, 20 % of the face width) */
function faceMarginOf(pl: BalloonPlan, face: Rect, u: ElemCtx["u"]): number {
  const m = pl.props.faceMargin;
  if (m === "none" || m === false) return 0;
  if (typeof m === "number" || (typeof m === "string" && m !== "auto")) return toMm(m, u);
  return Math.max(3 * u.k, face.w * 0.2);
}

function segmentsCross(a: Vec, b: Vec, c: Vec, d: Vec): boolean {
  const side = (p: Vec, q: Vec, r: Vec) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/** distance from a closed contour to a rectangle; 0 when they overlap */
function faceDistance(poly: Vec[], r: Rect): number {
  const corners = rectPts(r);
  let best = Infinity;
  for (const p of poly) {
    const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
    const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
    if (dx === 0 && dy === 0) return 0;
    best = Math.min(best, Math.hypot(dx, dy));
  }
  for (const q of corners) {
    if (pointInPolygon(q, poly)) return 0;
    best = Math.min(best, distToPolyline(q, poly, true));
  }
  // a body crossing the face as a band has no vertex inside the other shape
  for (let i = 0; i < poly.length; i++)
    for (let j = 0; j < 4; j++) if (segmentsCross(poly[i], poly[(i + 1) % poly.length], corners[j], corners[(j + 1) % 4])) return 0;
  return best;
}

/** a balloon body within its face margin, set by hand or left there by containment (spec 6.12.2) */
function warnBalloonsNearFaces(plans: BalloonPlan[], ctx: ElemCtx, refs: RefRegistry): void {
  const faces = panelFaces(refs, ctx.panel?.panel.id, ctx.panel ? ctx.panel.box : ctx.geom.baseFrame);
  if (!faces.length) return;
  for (const pl of plans) {
    if (!pl.center || !hasBody(pl)) continue;
    const poly = bodyPolygon(pl);
    let worst: { id: string; d: number; m: number } | undefined;
    for (const f of faces) {
      const m = faceMarginOf(pl, f.r, ctx.u);
      if (m <= 0) continue;
      const d = faceDistance(poly, f.r);
      if (d < m - 0.05 && (!worst || m - d > worst.m - worst.d)) worst = { id: f.id, d, m };
    }
    if (worst) {
      const how = worst.d === 0 ? "overlaps the face of" : `is ${worst.d.toFixed(1)} mm from the face of`;
      ctx.bag.warn("BALLOON_NEAR_FACE", `balloon ${pl.el.id} ${how} ${worst.id}; keep at least ${worst.m.toFixed(1)} mm between them`, { path: pl.el.path, elementId: pl.el.id });
    }
  }
}

/** fraction of rect `r` covered by the ellipse inscribed in `e` (sampled) */
function ellipseOverlap(r: Rect, e: Rect): number {
  if (!rectIntersect(r, { x: e.x - e.w * 0.14, y: e.y - e.h * 0.14, w: e.w * 1.28, h: e.h * 1.28 })) return 0;
  const cx = e.x + e.w / 2;
  const cy = e.y + e.h / 2;
  // breathing room around the face, enough for a visible tail between balloon and face
  e = { x: cx - e.w * 0.64, y: cy - e.h * 0.64, w: e.w * 1.28, h: e.h * 1.28 };
  const N = 8;
  let hit = 0;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const dx = (r.x + (r.w * (i + 0.5)) / N - cx) / (e.w / 2);
      const dy = (r.y + (r.h * (j + 0.5)) / N - cy) / (e.h / 2);
      if (dx * dx + dy * dy <= 1) hit++;
    }
  return hit / (N * N);
}

function segRect(a: Vec, b: Vec, r: Rect): boolean {
  for (let t = 0.15; t <= 0.85; t += 0.1) {
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) return true;
  }
  return false;
}

// ---- page furniture ---------------------------------------------------------------

async function hashiraNodes(page: RPage, geom: PageGeom, o: ComposeOptions, panels: PanelGeom[], info: PageLayoutInfo, nombre: PathNode[]): Promise<Node[]> {
  const opts = typeof page.hashira === "string" ? { text: page.hashira } : page.hashira;
  if (!opts) return [];
  const text = textValue(opts.text, o.lang, o.defaultLang);
  if (!text.trim()) return [];

  const id = `${page.id}-hashira`;
  const where = { path: [...page.path, "hashira"], pageId: page.id, elementId: id };
  let fontSize: number;
  try {
    fontSize = toMm(opts.fontSize ?? "8pt", geom.units);
  } catch (e) {
    if (!(e instanceof UnitError)) throw e;
    o.bag.error("UNIT_INVALID", e.message, { ...where, path: [...where.path, "fontSize"] });
    return [];
  }
  if (!(fontSize > 0 && Number.isFinite(fontSize))) {
    o.bag.error("SCHEMA_RANGE", "hashira font size must be positive and finite", { ...where, path: [...where.path, "fontSize"] });
    return [];
  }
  const color = parseColor(opts.color ?? "black");
  if (!color) {
    o.bag.error("COLOR_INVALID", `invalid color "${opts.color}"`, { ...where, path: [...where.path, "color"] });
    return [];
  }

  const { safe, baseFrame } = geom;
  const left = geom.side === "left" || (geom.side === "spread" && !geom.rtl);
  const x0 = left ? safe.x : baseFrame.x + baseFrame.w;
  const x1 = left ? baseFrame.x : safe.x + safe.w;
  const noSpace = (reason = "it does not fit between the outer safe line and the base frame") => {
    o.bag.warn("HASHIRA_NO_SPACE", `hashira omitted: ${reason}; shorten it, reduce fontSize, or widen the outer margin`, where);
    return [];
  };
  if (fontSize > x1 - x0 || safe.h <= 0) return noSpace();

  const font = opts.font ?? "narration";
  const style = defaultTextStyle({ font, fontSize, writing: "vertical", wrap: "none", markup: false, lang: o.lang });
  const normalized = parseLayoutText(text, style).units.map((unit) => unit.kind === "char" ? unit.ch : "").join("");
  await o.fonts.prepare(font, text + normalized);
  const tl = layoutText(text, style, o.fonts);
  info.text.push(textInfo(id, tl));
  if (tl.missing.length) o.bag.warn("FONT_MISSING_GLYPH", `missing glyphs: ${[...new Set(tl.missing)].join("")}`, where);
  if (tl.width > x1 - x0 || tl.height > safe.h) return noSpace();
  const path = tl.glyphs.flatMap((g) => g.path);
  if (!path.length) return [];
  const ink = boundsOf(flattenPath(path, 0.02).flatMap(({ pts }) => pts));
  if (ink.w > x1 - x0 || ink.h > safe.h) return noSpace();
  const x = x0 + (x1 - x0 - ink.w) / 2;
  const preferredY = safe.y + (safe.h - ink.h) * (opts.align === "top" ? 0 : opts.align === "bottom" ? 1 : 0.5);
  const strip = { x, y: safe.y, w: ink.w, h: safe.h };
  const occupied = nombre.filter((n) => n.path.length > 0).flatMap((n) => {
    const numberInk = boundsOf(n.path.flatMap(([op, ...xy]) => {
      const points: Vec[] = [];
      for (let i = 0; i < xy.length; i += 2) points.push({ x: xy[i], y: xy[i + 1] });
      return points;
    }));
    const overlap = rectIntersect(strip, rectInset(numberInk, -(n.stroke?.width ?? 0) / 2 - 0.5));
    return overlap ? [overlap] : [];
  }).sort((a, b) => a.y - b.y);
  let y: number | undefined;
  let start = safe.y;
  const considerGap = (end: number) => {
    if (end - start < ink.h) return;
    const candidate = Math.max(start, Math.min(preferredY, end - ink.h));
    if (y === undefined || Math.abs(candidate - preferredY) < Math.abs(y - preferredY)) y = candidate;
  };
  for (const block of occupied) {
    considerGap(block.y);
    start = Math.max(start, block.y + block.h);
  }
  considerGap(safe.y + safe.h);
  if (y === undefined) return noSpace("there is not enough space clear of the page number");
  const box = { x, y, w: ink.w, h: ink.h };
  const ring = (pts: Vec[]): [number, number][] => pts.map(({ x, y }) => [x, y]);
  const overlap = panels.find((p) => p.panel.props.visible !== false && rectIntersect(p.box, box) && polygonClipping.intersection([ring(panelShapePoly(p, geom))], [ring(rectPts(box))]).length > 0);
  if (overlap) o.bag.warn("HASHIRA_PANEL_OVERLAP", `hashira overlaps panel ${overlap.panel.id}`, where);
  return [{
    kind: "path",
    path: transformPath(path, [1, 0, 0, 1, x - ink.x, y - ink.y]),
    fillRule: "nonzero",
    paint: { type: "solid", color },
    tag: { elementId: id, elementType: "hashira", role: "furniture", separation: "furniture" },
  }];
}

async function nombreNodes(doc: ResolvedDoc, page: RPage, geom: PageGeom, o: ComposeOptions, panels: PanelGeom[]): Promise<PathNode[]> {
  const book = (doc.doc.book ?? {}) as Obj;
  const pn = (book.pageNumbers ?? {}) as Obj;
  const { nombre } = o;
  if (pn.enabled === false || nombre === null) return [];
  const show = (pn.show as string) ?? "print";
  if (show === "never" || (show === "print" && !o.print)) return [];
  if (page.number === false) return [];
  if (Array.isArray(pn.skip) && (pn.skip as string[]).includes(page.id)) return [];
  const u = geom.units;
  const hidden0 = (isObj(page.number) && (page.number as Obj).hidden === true) || pn.hidden === true;
  const fmt = (pn.format as string) ?? "{n}";
  const font = (pn.font as string) ?? "ui";
  const writing = pn.writing === "vertical" ? "vertical" : "horizontal";
  const margin = (pn.margin as unknown[]) ?? ["8mm", "12mm"];
  const pos = (pn.position as string) ?? "bottom-outer";
  const color = parseColor((pn.color as string) ?? "black") ?? BLACK;
  // one number per physical page; a spread carries two (spec 4.15)
  const halves: { n: number; side: "left" | "right"; x0: number; w: number }[] =
    geom.type === "spread"
      ? [
          { n: nombre, side: geom.rtl ? "right" : "left", x0: geom.rtl ? geom.trimW / 2 : 0, w: geom.trimW / 2 },
          { n: nombre + 1, side: geom.rtl ? "left" : "right", x0: geom.rtl ? 0 : geom.trimW / 2, w: geom.trimW / 2 },
        ]
      : [{ n: nombre, side: geom.side === "left" ? "left" : "right", x0: 0, w: geom.trimW }];
  const numbers = halves.map((h) => ({ ...h, text: fmt.replaceAll("{n}", String(h.n)) }));
  await o.fonts.prepare(font, numbers.map((h) => h.text).join(""));
  // art bled to the trim covers the number: it moves into the binding margin as a small hidden number
  const bled = panels.filter((p) => p.bledSides.length > 0);
  const make = (h: (typeof numbers)[number], hidden: boolean) => {
    const size = hidden ? toMm("5pt", u) : toMm((pn.fontSize as string) ?? "8pt", u);
    const mv = toMm(margin[0] as string, u);
    const middle = !hidden && pos === "outer-middle";
    const inner = pos.includes("inner") || hidden;
    const tl = layoutText(h.text, defaultTextStyle({ font, fontSize: size, writing, markup: false, tcy: null }), o.fonts);
    const outerLeft = h.side === "left";
    const outerGap = outerLeft ? geom.baseFrame.x - h.x0 : h.x0 + h.w - (geom.baseFrame.x + geom.baseFrame.w);
    const mh = hidden ? 1.5
      : middle && pn.margin === undefined && outerGap >= tl.width + size * 0.25 ? (outerGap - tl.width) / 2
      : toMm(margin[1] as string, u);
    let x: number;
    if (pos.includes("center") && !hidden) x = h.x0 + h.w / 2 - tl.width / 2;
    else if ((outerLeft && !inner) || (!outerLeft && inner)) x = h.x0 + mh;
    else x = h.x0 + h.w - mh - tl.width;
    const y = hidden ? geom.trimH - 3 - tl.height : middle ? (geom.trimH - tl.height) / 2 : pos.startsWith("top") ? mv : geom.trimH - mv - tl.height;
    return { tl, x, y, size, rect: { x: geom.trim.x + x - 1, y: geom.trim.y + y - 1, w: tl.width + 2, h: tl.height + 2 } };
  };
  return numbers.map((h) => {
    let r = make(h, hidden0);
    if (!hidden0 && pn.autoHide !== false && bled.some((p) => rectIntersect(p.box, r.rect))) r = make(h, true);
    const { tl, x, y, size } = r;
    return {
      kind: "path" as const,
      stroke: { width: size * 0.25, paint: { type: "solid" as const, color: WHITE }, join: "round" as const },
      path: tl.glyphs.flatMap((g) => transformPath(g.path, [1, 0, 0, 1, x, y])),
      fillRule: "nonzero" as const,
      paint: { type: "solid" as const, color },
      tag: { elementId: `${page.id}-nombre`, elementType: "nombre", role: "furniture" as const, separation: "furniture" },
    };
  });
}

function textInfo(id: string, tl: import("../text/layout.js").TextLayout) {
  return { id, lines: tl.lines.map((l) => l.text ?? ""), fontSize: Math.round(tl.fontSize * 100) / 100, fonts: tl.fonts ?? [], autoBreaks: tl.autoBreaks, missing: [...new Set(tl.missing)] };
}

function collectTranscript(el: RElement, panel: string | undefined, info: PageLayoutInfo, o: ComposeOptions) {
  if (el.type === "balloon" || el.type === "text" || el.type === "sfx") {
    const raw = textValue(el.props.text, o.lang, o.defaultLang);
    // plain text without markup; ruby is kept as 東京（とうきょう）
    const parsed = parseMarkup(raw, { vertical: false, normalize: { dash: true, ellipsis: true } });
    let text = "";
    parsed.units.forEach((u, i) => {
      if (u.kind === "char") text += u.ch;
      else if (u.kind === "break") text += "\n";
      else if (u.kind === "space") text += " ";
      const next = parsed.units[i + 1];
      if (u.kind === "char" && u.ruby !== undefined && !(next?.kind === "char" && next.ruby === u.ruby)) text += `（${parsed.rubies[u.ruby]?.text ?? ""}）`;
    });
    const who = el.props.who as string | undefined;
    info.transcript.push({ panel, id: el.id, type: el.type, who, name: who ? ((o.characters?.[who]?.name as string | undefined) ?? who) : undefined, as: el.props.as as string | undefined, text, raw });
  }
}

function checkPanelOcclusion(items: Item[], panels: { pg: PanelGeom; clipped: Item[] }[], geom: PageGeom, bag: DiagnosticBag, page: RPage) {
  const contour = (pg: PanelGeom) => pointPolygon(flattenPath(panelClip(pg, panelShapePoly(pg, geom)), 0.05)[0]?.pts ?? []);
  const lettering = (item: Item) => item.lettering?.length ? item.lettering.map(({ el, bbox }) => ({ ...item, el, bbox })) : [item];
  const visibleArea = (item: Item) => {
    let area: polygonClipping.MultiPolygon = [pointPolygon(rectPts(item.bbox))];
    if (item.mask) area = polygonClipping.intersection(area, pathArea(item.mask.path, item.mask.rule));
    if (item.openClip) area = polygonClipping.intersection(area, pathArea(item.openClip, "nonzero"));
    return area;
  };
  const underneath: { item: Item; area: polygonClipping.MultiPolygon }[] = items.filter((it) => it.stackUnder).flatMap(lettering).map((item) => ({ item, area: visibleArea(item) }));
  for (const { pg, clipped } of panels) {
    if (pg.panel.props.visible === false) continue;
    const poly = contour(pg);
    const panelLettering = clipped.flatMap(lettering);
    for (const { item, area } of underneath) {
      if (!["balloon", "text", "sfx"].includes(item.el.type) || panelLettering.some((it) => it.el === item.el)) continue;
      const overlap = polygonClipping.intersection(area, poly);
      const size = overlap.reduce((sum, polygon) => sum + polygon.reduce((total, points, i) => {
        const a = Math.abs(polygonArea(points.map(([x, y]) => ({ x, y }))));
        return total + (i === 0 ? a : -a);
      }, 0), 0);
      if (size > 1) bag.warn("TEXT_OCCLUDED_BY_PANEL", `${item.el.id} is covered by panel ${pg.panel.id}`, { path: item.el.path, elementId: item.el.id, pageId: page.id });
    }
    for (const item of panelLettering) underneath.push({ item, area: polygonClipping.intersection(visibleArea(item), poly) });
  }
}

function checkTextSafety(items: Item[], geom: PageGeom, bag: DiagnosticBag, page: RPage) {
  if (geom.units.units === "px") return;
  const movement = (mm: number) => (Math.ceil(mm * 10 - 1e-9) / 10).toFixed(1);
  for (const it of items) {
    if (!["balloon", "text", "sfx"].includes(it.el.type)) continue;
    const b = it.safetyBox ?? it.bbox;
    const s = geom.safe;
    const intentionalBleed = it.el.type === "sfx" && it.el.props.bleed === true;
    const t = geom.trim;
    const edges = [
      { side: "上", crossed: b.y < s.y - 0.5, safe: s.y - b.y, trim: t.y - b.y },
      { side: "下", crossed: b.y + b.h > s.y + s.h + 0.5, safe: b.y + b.h - s.y - s.h, trim: b.y + b.h - t.y - t.h },
      { side: "左", crossed: b.x < s.x - 0.5, safe: s.x - b.x, trim: t.x - b.x },
      { side: "右", crossed: b.x + b.w > s.x + s.w + 0.5, safe: b.x + b.w - s.x - s.w, trim: b.x + b.w - t.x - t.w },
    ];
    const crossed = edges.filter((e) => e.crossed);
    if (!intentionalBleed && crossed.length) {
      const details = crossed.map((e) => {
        const vertical = e.side === "上" || e.side === "下";
        const excess = vertical ? b.h - s.h - 1 : b.w - s.w - 1;
        const overflow = `${e.side}の${e.trim > 0 ? "断裁線" : "安全線"}を ${(e.trim > 0 ? e.trim : e.safe).toFixed(1)}mm 越えています`;
        if (excess > 1e-9) return `${overflow}、移動だけでは安全領域の許容範囲に収まりません。${vertical ? "高さ" : "幅"}を ${movement(excess)}mm 以上小さくしてください`;
        const opposite = edges[edges.indexOf(e) ^ 1]!;
        const maxMove = -opposite.safe + 0.5;
        const rounded = Number(movement(e.safe));
        if (rounded <= maxMove) return `${overflow}、安全線まで ${rounded.toFixed(1)}mm 内側に入れてください`;
        const minMove = e.safe - 0.5;
        const hundredth = Math.floor(maxMove * 100) / 100;
        const distance = hundredth >= minMove ? hundredth : maxMove;
        return `${overflow}、反対側も許容範囲に収めるため ${distance}mm 内側に入れてください（安全線の許容差 0.5mm）`;
      });
      bag.warn("TEXT_OUTSIDE_SAFE_AREA", `${it.el.id}: ${details.join("；")}`, { path: it.el.path, elementId: it.el.id, pageId: page.id });
    }
    if (geom.type === "spread") {
      const fm = geom.foldMargin;
      const cx = geom.trimW / 2;
      if (b.x < cx + fm && b.x + b.w > cx - fm) {
        const relation = b.x <= cx && b.x + b.w >= cx
          ? `のどをまたいでいます（左側 ${(cx - b.x).toFixed(1)}mm、右側 ${(b.x + b.w - cx).toFixed(1)}mm）`
          : `のどまで ${Math.max(b.x - cx, cx - b.x - b.w).toFixed(1)}mm です`;
        bag.warn("TEXT_NEAR_FOLD", `${it.el.id}: ${relation}。警告帯（のどから左右 ${fm.toFixed(1)}mm）を避けるには左へ ${movement(b.x + b.w - cx + fm)}mm または右へ ${movement(cx + fm - b.x)}mm 移動してください`, { path: it.el.path, elementId: it.el.id, pageId: page.id });
      }
    }
  }
}

export type { InkPoly };
