import { describe, expect, it } from "vitest";
import polygonClipping from "polygon-clipping";
import sharp from "sharp";
import { createRenderer } from "../src/api.js";
import { DiagnosticBag } from "../src/core/diagnostics.js";
import { distToPolyline, flattenPath, polygonArea } from "../src/geom/path.js";
import { resolveDocument } from "../src/model/resolve.js";
import type { Node, PathNode } from "../src/render/ir.js";

const renderer = createRenderer({ profile: "preview" });
function paths(node: Node, id: string): PathNode[] {
  if (node.kind === "group") return node.children.flatMap(n => paths(n, id));
  return node.kind === "path" && node.tag?.elementId === id ? [node] : [];
}
async function scene(tail = "to: [90mm, 35mm]", obstacle = "52.5mm, 35mm", as = "say", first = false, pageLayer = false, neighborSize = "4mm, 4mm", sourceProps = "", mouth?: [number, number], sourceSize = "20mm, 20mm", face?: [number, number, number, number], sourceAt = "40mm, 35mm") {
  const source = `- { balloon: "", id: source, as: ${as}, hand: clean, ${sourceProps} size: [${sourceSize}], at: [${sourceAt}]${mouth ? ", who: hero" : ""}${tail ? `, tail: { ${tail} }` : ""} }`;
  const neighbor = `- { balloon: "", id: neighbor, hand: clean, size: [${neighborSize}], minSize: [0mm, 0mm], padding: 0mm, at: [${obstacle}], tail: none }`;
  const figure = '- { image: art, at: [0mm, 0mm], anchor: top-left, size: [160mm, 80mm], fit: fill }';
  const layers = [...(mouth ? [figure] : []), ...(first ? [neighbor, source] : [source, neighbor])].map(s => `${pageLayer ? "      " : "          "}${s}`).join("\n");
  const yaml = `mangacli: 1
page: { size: [160mm, 80mm], bleed: 0mm }
${mouth ? `assets: { art: { src: art.png, character: hero, anchors: { mouth: [${mouth.join(", ")}] }${face ? `, regions: { face: [${face.join(", ")}] }` : ""} } }` : ""}
pages:
  - ${pageLayer ? "layers:" : "panels:\n      - layers:"}
${layers}
`;
  const art = mouth ? await sharp({ create: { width: 160, height: 80, channels: 3, background: "white" } }).png().toBuffer() : undefined;
  const result = await renderer.render({ yaml, filename: "/v/tail-avoid.yaml" }, { layoutOnly: true, keepLists: true, ...(art && { assets: { art }, editInfo: true }) });
  expect(result.diagnostics.filter(d => d.severity === "error")).toEqual([]);
  const root = result.lists![0].root;
  const edit = result.layout[0].elements.find(e => e.id === "source")?.edit;
  return { source: paths(root, "source"), neighbor: paths(root, "neighbor"), edit, warnings: result.diagnostics.filter(d => d.code === "BALLOON_TAIL_CROSSES" || d.code === "BALLOON_TAIL_NO_SPEAKER_ROUTE") };
}
function overlap(source: PathNode[], neighbor: PathNode[]): number {
  const fills = (nodes: PathNode[]) => nodes.filter(n => n.tag?.role === "fill").flatMap(n => flattenPath(n.path).filter(p => p.closed).map(p => [p.pts.map(q => [q.x, q.y] as [number, number])]));
  let area = 0;
  for (const a of fills(source)) for (const b of fills(neighbor)) {
    for (const polygon of polygonClipping.intersection(a, b)) for (const [i, ring] of polygon.entries()) area += (i ? -1 : 1) * Math.abs(polygonArea(ring.map(([x, y]) => ({ x, y }))));
  }
  return area;
}

describe("tail avoidance", () => {
  it("moves a grazing default speaker wedge to a root with legible protrusion", async () => {
    const render = (tail: string) => scene(tail, "32mm, 5mm", "say", false, false, "8mm, 8mm", "", [28, 5], "16mm, 30mm");
    const body = await render("kind: none");
    const grazing = await render("root: -130deg");
    const routed = await render("");
    const outline = flattenPath(body.source.find(n => n.tag?.role === "fill")!.path)[0].pts;
    const { frame, tails } = routed.edit!;
    const { root, tip } = tails![0];
    const axis = { x: tip.x - root.x, y: tip.y - root.y };
    const toMouth = { x: frame.x + 28 - root.x, y: frame.y + 5 - root.y };
    const k = 80 / 182;
    expect(distToPolyline(grazing.edit!.tails![0].tip, outline)).toBeLessThan(2.5 * k);
    expect(distToPolyline(tip, outline)).toBeGreaterThan(2.9 * k);
    expect(Math.hypot(axis.x, axis.y)).toBeLessThan(3.6 * k);
    expect((axis.x * toMouth.x + axis.y * toMouth.y) / (Math.hypot(axis.x, axis.y) * Math.hypot(toMouth.x, toMouth.y))).toBeGreaterThan(0.99);
    expect(overlap(routed.source, routed.neighbor)).toBeLessThan(1e-6);
    expect(routed.warnings).toEqual([]);
  });

  it("warns rather than switching to an unobstructed tail that points away from its speaker", async () => {
    const original = await scene("", "100mm, 65mm", "say", false, false, "10mm, 13mm", "", [51, 35]);
    const blocked = await scene("", "54mm, 35mm", "say", false, false, "10mm, 13mm", "", [51, 35]);
    expect(overlap(original.source, blocked.neighbor)).toBeGreaterThan(0.1);
    expect(blocked.source).toEqual(original.source);
    expect(blocked.warnings).toContainEqual(expect.objectContaining({ severity: "warning", elementId: "source" }));
  });

  it("retries an away-facing default root and omits the tail with a warning if no route fits", async () => {
    const none = await scene("kind: none", "100mm, 65mm", "say", false, false, "40mm, 40mm", "", [40, 24]);
    const routed = await scene("", "100mm, 65mm", "say", false, false, "40mm, 40mm", "", [40, 24]);
    const blocked = await scene("", "40mm, 35mm", "say", false, false, "40mm, 40mm", "", [40, 24]);
    const { frame, tails } = routed.edit!;
    const { root, tip } = tails![0];
    const mouth = { x: frame.x + 40, y: frame.y + 24 };
    expect((tip.x - root.x) * (mouth.x - root.x) + (tip.y - root.y) * (mouth.y - root.y)).toBeGreaterThan(0);
    expect(routed.warnings).toEqual([]);
    expect(blocked.source).toEqual(none.source);
    expect(blocked.warnings).toContainEqual(expect.objectContaining({ code: "BALLOON_TAIL_NO_SPEAKER_ROUTE", severity: "warning", elementId: "source" }));
  });

  it("omits a backward wedge when redirecting it would cover the speaker's face", async () => {
    const render = (tail: string) => scene(tail, "100mm, 65mm", "say", false, false, "4mm, 4mm", "", [40, 24], "20mm, 20mm", [35, 17, 10, 8]);
    const none = await render("kind: none");
    const routed = await render("");
    expect(routed.source).toEqual(none.source);
    expect(routed.warnings).toContainEqual(expect.objectContaining({ code: "BALLOON_TAIL_NO_SPEAKER_ROUTE", severity: "warning", elementId: "source" }));
  });

  it("keeps a speaker-facing retry at the panel edge when clip is none", async () => {
    const routed = await scene("", "100mm, 65mm", "say", false, false, "4mm, 4mm", "clip: none,", [40, 0.05], "20mm, 20mm", undefined, "40mm, 10.1mm");
    const { frame, tails } = routed.edit!;
    const { root, tip } = tails![0];
    expect(tip.y).toBeLessThan(frame.y + 0.05);
    expect((tip.x - root.x) * (frame.x + 40 - root.x) + (tip.y - root.y) * (frame.y + 0.05 - root.y)).toBeGreaterThan(0);
    expect(routed.warnings).toEqual([]);
  });

  it("routes a negative direction whose alternative root rounds to zero", async () => {
    const original = await scene("direction: -15deg", "100mm, 65mm");
    const routed = await scene("direction: -15deg", "52mm, 32mm");
    expect(overlap(original.source, routed.neighbor)).toBeGreaterThan(0.1);
    expect(routed.source.length).toBeGreaterThan(0);
    expect(overlap(routed.source, routed.neighbor)).toBeLessThan(1e-6);
    expect(routed.warnings).toEqual([]);
  });

  it.each(["say", "think", "electronic"])("preserves unobstructed %s output byte for byte", async as => {
    const a = await scene(undefined, "100mm, 65mm", as);
    const b = await scene(undefined, "110mm, 65mm", as);
    expect(JSON.stringify(a.source)).toBe(JSON.stringify(b.source));
    expect(a.warnings).toEqual([]);
  });

  it.each([false, true])("reroutes an explicit to without who, including later obstacles (first=%s)", async first => {
    const unobstructed = await scene(undefined, "100mm, 65mm");
    const routed = await scene(undefined, undefined, "say", first);
    expect(overlap(unobstructed.source, routed.neighbor)).toBeGreaterThan(0.1);
    expect(overlap(routed.source, routed.neighbor)).toBeLessThan(1e-6);
    expect(routed.source).not.toEqual(unobstructed.source);
    expect(routed.warnings).toEqual([]);
  });

  it("avoids neighboring bodies with thought bubbles", async () => {
    const original = await scene(undefined, "100mm, 65mm", "think");
    const routed = await scene(undefined, "53mm, 35mm", "think");
    expect(overlap(original.source, routed.neighbor)).toBeGreaterThan(0.1);
    expect(overlap(routed.source, routed.neighbor)).toBeLessThan(1e-6);
    expect(routed.warnings).toEqual([]);
  });

  it("respects explicit root, length and bend and names unavoidable obstacles", async () => {
    const tail = "to: [90mm, 35mm], root: 0deg, length: 8mm, bend: 0, curl: false";
    const original = await scene(tail, "100mm, 65mm");
    const blocked = await scene(tail);
    expect(blocked.source).toEqual(original.source);
    expect(overlap(blocked.source, blocked.neighbor)).toBeGreaterThan(0.1);
    expect(blocked.warnings).toHaveLength(1);
    expect(blocked.warnings[0]).toMatchObject({ elementId: "source", severity: "warning" });
    expect(blocked.warnings[0].message).toContain("neighbor");
  });

  it("can vary the root while preserving an explicit length and bend", async () => {
    const routed = await scene("to: [90mm, 35mm], length: 8mm, bend: 0, curl: false");
    expect(overlap(routed.source, routed.neighbor)).toBeLessThan(1e-6);
    expect(routed.warnings).toEqual([]);
  });

  it.each([false, true])("keeps the default tail exactly and warns when balloons are piled up (first=%s)", async first => {
    const original = await scene(undefined, "100mm, 65mm", "say", first, false, "40mm, 40mm");
    const blocked = await scene(undefined, "40mm, 35mm", "say", first, false, "40mm, 40mm");
    expect(blocked.source).toEqual(original.source);
    expect(overlap(blocked.source, blocked.neighbor)).toBeGreaterThan(0.1);
    expect(blocked.warnings).toHaveLength(1);
    expect(blocked.warnings[0]).toMatchObject({ elementId: "source", severity: "warning" });
    expect(blocked.warnings[0].message).toContain("neighbor");
  });

  it("routes balloons in page layers too", async () => {
    const routed = await scene(undefined, undefined, "say", false, true);
    expect(overlap(routed.source, routed.neighbor)).toBeLessThan(1e-6);
    expect(routed.warnings).toEqual([]);
  });

  it("does not curl automatic collision avoidance unless curl is explicit", async () => {
    const tail = "to: [40mm, 65mm], bend: 0";
    const props = "stroke: { width: 0.01mm },";
    const automatic = await scene(tail, "31.5mm, 44.5mm", "say", false, false, "4mm, 4mm", props);
    const straight = await scene(`${tail}, curl: false`, "31.5mm, 44.5mm", "say", false, false, "4mm, 4mm", props);
    expect(automatic.source).toEqual(straight.source);
    expect(overlap(automatic.source, automatic.neighbor)).toBeGreaterThan(0);
    expect(automatic.warnings).toEqual(straight.warnings);
  });

  it("shortens automatic length when the root and bend are fixed", async () => {
    const original = await scene("to: [90mm, 35mm], root: 0deg, bend: 0, curl: false", "100mm, 65mm");
    const routed = await scene("to: [90mm, 35mm], root: 0deg, bend: 0, curl: false", "53.5mm, 35mm");
    expect(routed.source).not.toEqual(original.source);
    expect(overlap(routed.source, routed.neighbor)).toBeLessThan(1e-6);
    expect(routed.warnings).toEqual([]);
  });

  it("reports an inside target without producing a crossing warning", async () => {
    const inside = await scene("to: [40mm, 35mm]");
    const none = await scene("kind: none");
    expect(inside.source).toEqual(none.source);
    expect(inside.warnings).toEqual([]);
  });

  it("does not invent tails or warnings for none", async () => {
    const a = await scene("kind: none");
    const b = await scene("kind: none", "100mm, 65mm");
    expect(a.source).toEqual(b.source);
    expect(a.warnings).toEqual([]);
  });

  it("tracks author parameters from defaults and inherited styles without locking builtin bends", () => {
    const resolved = resolveDocument({
      defaults: { balloon: { tail: { length: "8mm" } } },
      styles: { parent: { tail: { root: "0deg" } }, child: { extends: "parent", tail: { bend: 0 } } },
      pages: [{ layers: [{ type: "balloon", style: "child" }, { type: "balloon", as: "shout" }] }],
    }, new DiagnosticBag());
    expect(resolved.pages[0].layers[0].tailExplicit).toEqual({ tail: { root: "0deg", length: "8mm", bend: 0 } });
    expect(resolved.pages[0].layers[1].tailExplicit).toEqual({ tail: { length: "8mm" } });
  });

  it("retains the later branch's explicit length in diamond style inheritance", () => {
    const resolved = resolveDocument({
      styles: {
        ancestor: { tail: { length: "8mm" } },
        left: { extends: "ancestor", tail: { length: null } },
        right: { extends: "ancestor" },
        diamond: { extends: ["left", "right"] },
      },
      pages: [{ layers: [{ type: "balloon", style: "diamond" }] }],
    }, new DiagnosticBag());
    const el = resolved.pages[0].layers[0];
    expect(el.props.tail).toMatchObject({ length: "8mm" });
    expect(el.tailExplicit).toEqual({ tail: { length: "8mm" } });
  });

  it.each([false, true])("unlocks an inherited explicit length after a style null reset (defaults=%s)", defaults => {
    const resolved = resolveDocument({
      ...(defaults ? { defaults: { balloon: { tail: { length: "8mm" } } } } : {}),
      styles: {
        parent: { tail: { length: "8mm" } },
        reset: { extends: "parent", tail: { length: null } },
      },
      pages: [{ layers: [{ type: "balloon", style: defaults ? "reset" : ["parent", "reset"] }] }],
    }, new DiagnosticBag());
    const el = resolved.pages[0].layers[0];
    expect(el.props.tail).not.toHaveProperty("length");
    expect(el.tailExplicit).toEqual({ tail: {} });
  });
});
