# Regional sky acceptance — resolved by PR #129

## Current acceptance on c4468ff

PR #129 screens images over the temporary preparation cap at native output DPI. No engine edit or source-art workaround was needed here. Legitimate manuscript calibration sets P14-15 from 0.48 / to 0.205, rampEnd 2413. Native 600 dpi / 1-bit output now measures **45.177% upper / 25.164% lower**, inside 45/25 ±3. The final matched flat regional 0.35 control measures **32.621% / 34.469%**, inside 35 ±3. Source geometry and clip assertions remain unchanged.

All 18 P14-15 whole-edge boards were opened at full native tile size: black vortex/body, paper-white eye/gloss/flecks and Moon are preserved; no belt, rectangular seam, unwanted halo, mask spill, added Moon ring or double-screen was observed. All ten current sky measurements and strict validation results are recorded in `AUDIT.md`. Native evidence: `out/finish-authoring/monster-edges/pr129-calibrated-whole.log`, `manifest-whole.json`, `pr129-flat-final.log`, `manifest-flat-0.35.json`, and `p14-1-whole-native-board-{1..18}.png`.

The prior failure below is historical, not an outstanding engine HOLD. Fresh full-book exports and print review are tracked independently in `AUDIT.md`.

## Historical PR #128 narrow calibration

**NOT FINAL.** P1-1, P13-1 and P17-1 calibration now passes the requested native 600 dpi sampling gate. P14-15 has a matched native regional-density residual, described below. No engine edits or manuscript workaround were installed.

| Assigned sky | Upper black | Lower black | Sampling gate |
|---|---:|---:|---|
| p1-1 | 44.813% | 24.524% | within ±3 points |
| p6-1 | 45.938% | 27.813% | within ±3 points |
| p8-2 | 47.049% | 27.419% | within ±3 points |
| p13-1 | 45.253% | 24.769% | within ±3 points |
| p14-1 | 50.007% | 46.399% | NOT MET |
| p16-1 | 45.045% | 27.917% | within ±3 points |
| p17-1 | 46.246% | 26.678% | within ±3 points |

Fresh native proofs in this pass: P1-1, P13-1, P14-15 and P17-1. P6-1/P8-2/P16-1 retain their earlier native measurements because their image placement and finish inputs did not change; the proof finish hashes match the current manuscript. All four freshly measured skies pass native page/image clip assertions. Current values, per-proof book/finish hashes and freshness are in `out/finish-authoring/monster-edges/calibration-narrow-result.json`.

Calibration controls in `art/finish-skies.json`: P1-1 from 0.51 / to 0.34, P13-1 from 0.49 / to 0.21, P17-1 from 0.51 / to 0.18. Existing region shapes/endpoints and black-body/burst masks are unchanged in this narrow pass. These are source-space authoring controls; acceptance is based on the measured printed black fractions above.

## P14-15: regional density not honoured in matched native control

### Current behaviour

Engine `964d96d`, local asset `p14-1`, source **5888 × 4096 px**. Native 600 dpi, 1-bit print-profile output:

| P14 source-pixel patch [x,y,w,h] | Canonical gradient | Matched flat regional density 0.35 |
|---|---:|---:|
| Upper [88,118,294,206] | 50.007% | 50.007% |
| Lower [2726,2089,118,71] | 46.399% | 50.011% |

This is **not explained by source-region membership or a ramp bounding box extending below the visible sky**:

- The spread image uses sourceRect [0,0,5888,4096], dest [-2.71875,0,369.4375,257] mm, composed transform [1,0,0,1,3,3]. The horizontal cover crop does not discard either probe. All native image/panel clip assertions pass.
- Every source-pixel centre in both patches is inside **both** authored regional polygons, not merely inside their bounding boxes. Both patches have **zero keepBeta or paper rectangle overlap**.
- The tail region bbox is [0,0,5888,3237]; the later, overriding visible-sky ramp bbox is [0,0,5888,2413]. Both patches are within the latter. Its from/to are 0.46 / 0.2601822675, so the mathematical field at their centres is approximately 44.17% / 28.41%, not 50% / 46%.
- The diagnostic changes **only regional tone values** in the resolved image filter to numeric 0.35; geometry, source, sourceRect, dest, transform, keepBeta, paper and all other options remain identical. Canonical/control book and original-filter hashes match. A flat control has no gradient extent to calibrate.

The flat control demonstrably fails to honour the requested density inside selected regions. It does change the lower result, so this is **not a claim that the entire regionTones option is ignored**, nor proof of a particular internal mask/classifier or resampling cause. That internal cause is unverified. The confirmed scope is the native renderer's regional-density output for these two matched patches.

### Desired behaviour

The selected empty-sky patches should follow the authored regional density after native preparation/composition, regardless of their black versus gray source luminance. Preserve black vortex/monster masses, paper-white highlights and the Moon; do not change source art or add manuscript overpainting.

### Acceptance

1. Same-source/crop/placement flat 0.35 control produces approximately 35% black in both selected patches (±3 percentage points; the PE's approximately 32.8% control is compatible), not 50%.
2. After legitimate manuscript ramp calibration, P14-15 upper/lower sky meets approximately 45% / 25% (±3 points) at native 600 dpi.
3. No new belt, rectangular boundary, halo, Moon ring, lost white highlight or screened intentional black mass; strict web and print-mono validation remains clean.

### Reproduction and evidence

From the repository root, Node 24:

```sh
npx tsx works/hamidashi/monster-edge-proof.ts --native --measure-only --only=p14-1
npx tsx works/hamidashi/monster-edge-proof.ts --native --measure-only --only=p14-1 --flat-control=0.35
```

These render native pages **in memory** and save only 1-bit / 600 dpi patch crops, not a full print. The control is diagnostic only and is **not installed in manga.yaml**.

Evidence under `out/finish-authoring/monster-edges/`:
- `manifest.json` / `manifest-flat-0.35.json`: source crop, placement, composed transform, per-region membership/bboxes, control density, filter and PNG hashes.
- `calibration-narrow-a.log` / `p14-flat-control-narrow.log`.
- `p14-1-part-1-roi-{01,02}-600dpi.png` and `p14-1-flat-0.35-part-1-roi-{01,02}-600dpi.png`.

No speculative region shrink, source change, flat-tone replacement or engine patch was used to hide this residual. Final print/archive/commit remain deferred.

## Historical PR #127 defect and reproduction — fixed by PR #128

## Reproduction and evidence

P1-1, `art/p1-1.png` (3072×4416). The source night fades from near-black to gray. Native `regionTones` requests a sky gradient of 0.45 → 0.25 at 180deg while `keepBeta` protects the monster and hair. The rendered upper sky lightens, but the gray part below it stays much darker, producing a conspicuous horizontal belt and density inversion.

Both measurements below are fresh **600 dpi / 1-bit**, rendered with the same engine, source rectangle, destination, composed transforms, and native filter options; only `regionTones` differs. `region-tone-residual-proof.mjs --boards` asserts those equalities. Source boxes are `[x,y,w,h]` in source pixels.

| Sample | Source box | Mean source luminance | No-region control black fraction | Regional gradient black fraction |
|---|---|---:|---:|---:|
| Upper sky | `[1850,265,270,130]` | 2.0901 | 0.688030 | 0.402139 |
| Lower sky | `[2050,1100,270,130]` | 82.0547 | 0.685932 | 0.664486 |

Thus the source becomes lighter downward, but the regional output becomes **26.2 percentage points darker**. This is materially different from the requested 45% → 25% down-lightening sky.

- Native comparison: `out/finish-authoring/p1-region-tone-residual-comparison.png`.
- Unresized native crops: `out/finish-authoring/p1-region-tone-{candidate,control}-600dpi.png`.
- Measurements: `out/finish-authoring/p1-region-tone-residual-measurements.json`.
- Full native proofs and IR: `out/finish-authoring/region-tone-{candidate,control}/`.
- Web manifestation: `out/web/manga-001.png`.

The suspected manuscript explanations were checked: both sample boxes lie well inside the sky polygon, above its clothing exclusion (y=1634) and far above the sky boundary (y=3268). Neither overlaps any `keepBeta` rectangle. The face-paper region is elsewhere. The same belt is present in web output, so this is not a print-band stitching artifact. The control removes only the regional override, rather than changing art, geometry, paper or keep masks.

## Reachable implementation limitation

`src/render/filters.ts:1867–1876` consults `regionTone.mask` and assigns its density only in the `largeTone` interior branch. The remaining midtone path at line 1897 uses `quantize(d)` without a regional override. The live IR contains the requested regional gradient and its effect is measured in the upper patch; this configuration reaches the regional filter. Its mixed-luminance sky also reaches the unchanged gray-tone behavior. No internal per-pixel classifier dump was added; exact boundary-mask values remain uninstrumented.

This differs from PR #127's uniform-black gradient fixture: dithering a graded beta mass is working, but it does not resolve the beta-to-source-midtone transition in this manuscript.

An isolated native-filter reproduction also rules out polygon holes, composition and gradient dithering: `npx tsx works/hamidashi/region-tone-gray-repro.ts` requests a **flat** 0.35 tone over the entire 256×256 image at 600 dpi. A uniform source luminance of 0 prints at 0.327544 black fraction; source luminance 82 prints at 0.672166 instead of the same regional density. There are no keep/paper regions, crops, layers or gradients in this reproduction. Output: `out/finish-authoring/region-tone-gray-repro.log`. This independently verifies that gray coverage, rather than gradient interpolation alone, is missing from the override.

## Desired behavior and acceptance

An explicitly selected sky must receive its authored density across eligible black **and gray** sky pixels, not jump back to the global 70% quantized midtone when the original luminance leaves the beta classifier. Preserve source ink, paper-white highlights, face paper, and `keepBeta` precedence.

1. P1-1 has a continuous down-lightening 45% → 25% sky at web and native 600 dpi, with no dark belt at the source-luminance/classifier boundary.
2. The lower sample must not be materially darker than the upper sample (allow at most 5 percentage points of sampling variation); neighboring empty-sky patches must not show a discontinuous density jump.
3. Keep the monster/hair black, eye/teeth/highlights white, and source character clothing separate from the sky. No duplicate art layers, baked source changes, or overpainting.
4. Recheck P6-1's source-following edge, P17-1's smooth lamp halo/wires and burst, and all other assigned monster skies; do not trade the belt for gray/black halos or rectangular region seams.
5. Keep strict unknown-region validation and existing keepBeta > paper > regionTones > betaTone precedence.

Recommendation: send this mixed-luminance coverage case to the PE before another full 20-page print. Current web output is a diagnostic draft; full print, final 69-panel approval and the final source archive remain blocked.
