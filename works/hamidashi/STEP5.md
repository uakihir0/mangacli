# Step 5 — upstream feature migration

Main fast-forwarded from `71d3914` to `bfa793b`. No lockfile changed; no dependency reinstall or rebuild was needed for the TypeScript dev command. All authoring changes are under `works/hamidashi/`.

## Status: content migration reviewed; full print blocked by default budget

The final full print attempt used neither `--max-output-bytes` nor `--concurrency`. It failed preflight in **10.1 seconds** with `OUTPUT_TOO_LARGE` on all 18 ordinary pages. There are **zero fresh print files** from this attempt. The prior approved 20-page print remains in `out/print/`; it is not a Step 5 print result. Do not describe this handoff as print-complete.

## Feature migration and retained editorial choices

| Surface | Result |
|---|---|
| P3/P19 hashira | Replaced page-layer text with native `pages[].hashira`, 2.5mm, centered; reviewed in the outer margin at reading size and native pixels. |
| P2-4/P18-3 speakers | `assets.<panel>.characters.mob1/mob2` each contain source-pixel `anchors.mouth` and `regions.face`. Legacy flat measurements for these two assets are removed. Balloons use `who`, with automatic character/mouth targeting, not explicit point references. |
| On-screen tail targets | The generic generator now relies on `who` for every on-screen tail rather than hand-building flat anchor references. Offscreen and narration/thought behavior is preserved. |
| P2-2/P9-4 tails | Removed the `tail: none` exceptions and restored routing. Native panel review shows no neighboring-balloon crossings; strict diagnostics are clean. The unrelated P5-2 suppressed redundant tail remains. |
| P10-2 narration | Restored `tone(8%)`, retaining the rectangular double border. A true 600-dpi, 1-bit, native print crop reads clearly and has an opaque knockout underneath the dots. Kept tone. |
| P10-4 | Tried restoring the two consecutive speeches with automatic placement. The second produced `BALLOON_NO_SPACE` (saved in `step5-candidate-validate.txt`). Restored the clean merged speech and left portrait composition. The uncropped source is entirely Gensai's face; removing the composition would place text over it. No words were removed. |
| P13-3 | Retained the left face crop and right lettering area: the raw source fills the canvas with Souma's face, so automatic balloon fitting cannot supply unobstructed background. Removed the generator's hardcoded 76% position override by recording that actual position in `lettering.json`. The new renderer fits the spiky balloon; no overflow warning. |
| P14 SFX | Retained `[9%,45%]`; it reads fully above the inset panels and clear of the fold. The new occlusion diagnostic detects a bad location; it does not automatically relocate SFX. Moving it back over an inset would be a real occlusion, not a simplification. |
| Print flags | Removed both manual memory budget and concurrency flags from `render-print.mjs`. CLI default concurrency is one; concurrency is a throughput setting, not a remedy for this per-page memory-budget failure. Step 5 logs/status no longer overwrite the earlier quality-pass evidence. |

P11-2 framing, all approved art, original/SR provenance, catalog fonts, local font files and the author placeholder remain unchanged.

## Documentation/schema read

Read the hashira, image metadata, balloon routing/tone, CLI selection/concurrency and validation sections in `docs/04-pages-and-panels.md`, `05-elements-and-images.md`, `06-balloons.md`, `12-cli.md` and `13-validation.md`, plus the `Hashira`, `ImageCharacters`, page and balloon properties in `src/schema/schema.ts`. Searched outside dependencies/work output: this checkout has no CHANGELOG file. Read the corresponding source/tests where needed to determine scope and defaults; no implementation files were edited.

## Checks and outputs

Both profiles were validated with `--strict`:

```text
> tsx src/cli/index.ts validate works/hamidashi/manga.yaml -p web --strict
✔ no problems found
> tsx src/cli/index.ts validate works/hamidashi/manga.yaml -p print-mono --strict
✔ no problems found
```

Zero `BALLOON_OVERLAP`, `BALLOON_READING_ORDER`, `TEXT_OCCLUDED_BY_PANEL`, tail-crossing or other warnings remain. No diagnostics were suppressed or dismissed as false positives.

```text
✔ wrote 19 file(s) to works/hamidashi/out/web/ in 22.1s
Overview: 19 entries in numerical reading order, P14-15 kept together
Reading boards: 5 (19 final web entries).
Native proof boards written: 10 web boards (38 crops).
PASS: out/hamidashi.pdf: 19 pages in numerical story order; P14–15 retained as the 14th, landscape PDF page.
PASS: 79 storyboard quoted strings preserved (spacing/line breaks normalized; corrupted ellipsis repaired).
PASS: source-pixel mouth and face measurements cover all 53 on-screen speaking/thinking balloon instances; P5-4 is explicitly offscreen.
PASS: all 19 page layouts / 69 panel IDs preserved; 94 source-pixel anchor records in bounds.
PASS: 61 balloons, 11 hand-drawn SFX, 1 storyboard-supported overlay effect; no scene effects.
PASS: right-bound 20 physical pages, spread preserved; no mangacli implementation changes.
```

The two audit helpers were taught native character metadata; the structural audit permits and checks native hashira, while preserving its existing layout/source bounds checks.

### Native print tone proof

`--pages p10` exists but the full P10 selection also fails the default budget. Instead, `step5-proof.mjs --prepare-tone` writes an isolated P10-2 fixture on the original B5 page with its **exact original physical panel box**. Keeping B5 preserves the renderer's design scale. Art, font, balloon and style settings are unchanged. Other panels and page numbering are omitted only in this proof fixture.

```sh
node works/hamidashi/step5-proof.mjs --prepare-tone
npm run dev -- render works/hamidashi/step5-p10-panel.yaml -p print-mono -o works/hamidashi/out/step5-tone-panel --emit layout
node works/hamidashi/step5-proof.mjs --crop-tone
```

No DPI, memory, or concurrency overrides were used:

```text
✔ wrote 1 file(s) to works/hamidashi/out/step5-tone-panel/ in 13.5s
PASS: isolated P10-2 art and balloon geometry exactly match final page; extracted 1865x1783 native 600-dpi tone/white comparison crops (not resized).
```

Compared the new tone with the previous approved white box at native pixels. The brush/paper art stops beneath the tone; all text remains legible. The comparison includes the whole balloon and its small gutter overhang.

## Visual evidence

All web pages reviewed at reading size and 38 native crops after the tail-target changes. Changed panels, both multi-speaker assets and both hashira were additionally reviewed in targeted, unscaled crops. No tofu, misdirected speaker identity, neighboring-balloon crossings, face coverage or spread text occlusion found in the changed surfaces.

Paths under `out/lettering-review/`:

- Reading: `quality-reading-1.png` through `quality-reading-5.png`.
- Native: `web-native-1.png` through `web-native-10.png`.
- Tail/speaker panels: `step5-p2-2-native.png`, `step5-p2-4-native.png`, `step5-p9-4-native.png`, `step5-p18-3-native.png`.
- Scream: `step5-p13-3-native.png`.
- Hashira: `step5-p3-hashira-native.png`, `step5-p19-hashira-native.png`.
- Print comparison: `step5-p10-2-tone-600dpi.png`, `step5-p10-2-white-before-600dpi.png`.

`out/step5-before/` preserves pre-migration authoring files, the prior P10 print, and its completed print status. The new native tone crop is the only fresh print proof; the rest of Step 5 has web verification, not completed full-print verification.

## Remaining mangacli gap: ordinary-page default print budget

Reproduction on `bfa793b`:

```sh
npm run dev -- render works/hamidashi/manga.yaml -p print-mono -o works/hamidashi/out/print
```

The full attempt emits 18 errors before raster output; examples quoted from `out/lettering-review/step5-print-log.txt`:

```text
✖ OUTPUT_TOO_LARGE
  page p1: estimated 1909255856 bytes including node buffers exceeds maxOutputBytes (402653184); highest whole dpi that fits: 234; use --dpi 234 or raise --max-output-bytes (API: limits.maxOutputBytes) to at least 1909255856
✖ OUTPUT_TOO_LARGE
  page p10: estimated 664128496 bytes including node buffers exceeds maxOutputBytes (402653184); highest whole dpi that fits: 428; use --dpi 428 or raise --max-output-bytes (API: limits.maxOutputBytes) to at least 664128496
  18 error(s)
```

Observed chain: the actual packed mono render reaches `src/api.ts`'s node-buffer preflight (`packedMono && !options.layoutOnly`). Its limit selection gives 4 GiB only to a print **spread**; ordinary pages still use `DEFAULT_OUTPUT_BYTES` = 384 MiB (`src/render/mono.ts`). `monoNodeWorkingBytes` in `src/render/raster.ts` includes image destination pixels at 64 bytes/pixel. P1's full-bleed ordinary-page image and P10's large art panel exceed that limit at 600 dpi. This is render-geometry cost, not source-image dimensions; reducing the SR files would not change this estimate. P1 fails without tone narration, disproving the idea that P10's new tone fill alone caused the failure. P14 is the only page entry not rejected. No concurrency flag appears in this limit calculation; adding workers cannot repair it.

`validate` passes because its layout-only path skips this raster-budget preflight. It is not evidence of a successful print render. No genuine low-resolution warning remains; the blocker is `OUTPUT_TOO_LARGE`.

**Recommended next action:** have the PE fix ordinary-page print budgeting/image working buffers upstream, then rerun `node works/hamidashi/render-print.mjs`. Alternatively, explicitly authorize a budget override, which would no longer satisfy the default-flags requirement. No implementation edits, DPI reductions, art-size tricks or hidden memory overrides were made. No final full-print duration/page-success count can be claimed.

Full result/status: `out/lettering-review/step5-print-{log.txt,status.json,result.txt}`. Wrapper measured 10.1 seconds to failure, exit code 2 from CLI. No print process remains running.

## Automatic final print result (2026-11-22T19:08:18.771Z)

FAIL: Print command failed, warned, or did not export all 20 physical pages; inspect step5-print-log.txt.

## Automatic final print result (2026-11-22T20:14:15.817Z)

PASS: default-budget print-mono: 20 fresh physical pages, 600 dpi, 1-bit PNG, split spread; 0 warnings, 0 ASSET_LOW_RESOLUTION warnings; 3177.5s elapsed.

## Automatic final print result (2026-11-23T02:32:25.932Z)

PASS: default-budget print-mono: 20 fresh physical pages, 600 dpi, 1-bit PNG, split spread; 0 warnings, 0 ASSET_LOW_RESOLUTION warnings; 3948s elapsed.

## Automatic final print result (2026-12-01T11:06:20.891Z)

PASS: default-budget print-mono: 20 fresh physical pages, 600 dpi, 1-bit PNG, split spread; 0 warnings, 0 ASSET_LOW_RESOLUTION warnings; 2331.2s elapsed.

## Automatic final print result (2026-12-01T16:43:37.417Z)

PASS: default-budget print-mono: 20 fresh physical pages, 600 dpi, 1-bit PNG, split spread; 0 warnings, 0 ASSET_LOW_RESOLUTION warnings; 2090.3s elapsed.

## Automatic final print result (2026-12-01T18:39:30.402Z)

PASS: default-budget print-mono: 20 fresh physical pages, 600 dpi, 1-bit PNG, split spread; 0 warnings, 0 ASSET_LOW_RESOLUTION warnings; 2212.9s elapsed.
