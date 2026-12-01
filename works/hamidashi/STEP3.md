# ハミダシ — Lettering / finishing handoff

## Current proof status

Lettering/finishing proofs are complete. Validation is warning-free; all 19 web entries and all 20 physical print pages were reviewed at reading size, plus 38 native web crops and 20 native print crops. The P10-2 tone-fill problem found in print was fixed, rerendered, published and visually rechecked. The final output audit verifies the corrected P10 is retained. **This is not press-ready art approval:** 17 genuine source-resolution warnings remain; no layout/lettering warnings or claimed diagnostic false positives remain.

## Changes

- `manga.yaml`: all storyboard dialogue, vertical Japanese composition, explicit right-to-left sequencing, speech/shouts/screams/thoughts/whispers/inverted monster voice, narration boxes, and an opaque white double-rule flashback narration style. 61 balloons total, 11 hand-drawn SFX elements and one speed-line overlay (P7-3, the storyboard's speed-line beat). No scene effects added.
- `manga.yaml` assets: source-pixel mouth anchors and face rectangles from manual gridded-source measurements. Composite images use character-named mouth anchors / face rectangles as well as the primary `mouth` and `face` fields; tails reference their named target explicitly. P5-4 only shows Hiyori's legs: its voice is explicitly offscreen, rather than inventing a visible mouth/face.
- P6-3: an inverted black voice balloon absorbs the white source rectangle. No source repaint or further generation needed.
- P17-2: one finishing rework round, two successful candidates. Selected candidate 1: both arms cradle Hiyori, shoulders clear, one brush on the ground. Canonical `art/p17-2.png`, `art/selections.json` and `art/prompts.json` updated. Candidates retained in `art/cand/finishing/`.
- P7-2: tighter cover crop removes the large upper-right white region while retaining the face, hands and flying wrapping.
- P10-4: Gensai's portrait is contained on the left with dialogue on the right; both consecutive speeches merged into one balloon without removing words. P13-3 uses a dramatic left-side face crop and right-side scream. Other white areas carry the specified lettering rather than further art reworks.
- Brush typography uses `fonts: { brush: { src: ./fonts/YujiBoku-Regular.ttf } }`: P1 title, P3-3 signature, P14–15 giant `守` wholly on the right half, P16-3 `白石陽和` with ruby, P17-4 fading `筆坂颯真`, and P19-4 the angled `ソウマ` clue. The P8-1 small `斬` uses the narration/mincho role beside the floating stroke, not over the hands, as explicitly specified by the storyboard's `明朝、小さく` direction.
- P1: title, lead copy, special-one-shot slug and small provisional production credit `ハミダシ制作室` (not a supplied real author name). P20: `ハミダシ〈完〉` ending box. P3 and P19: hashira in page layers.
- `lettering.json`, `letter.mjs`: reproducible text/placement data and YAML generation. `art/measurements.json`, `art/source-sizes.json`, `measure-art.mjs`: manual source measurements and gridded atlases. `select-finishing.mjs`, `step3-art.mjs`: targeted art provenance. `proof.mjs`, `print-review.mjs`, `audit-lettering.mjs`: proof boards / dialogue and structure audits. `overview.mjs` now accepts an output subdirectory.

The original art-only YAML is preserved at `out/lettering-review/art-only.yaml`. Do not run `finalize-art.mjs` after lettering unless intending to replace the panel layers with art-only layers again. Rebuild lettering with `node works/hamidashi/letter.mjs` instead.

## Output paths

- `out/web/manga-*.png` and `out/web/overview.png` — 19 files / 20 physical pages; P14–15 is joined.
- `out/print/manga-*.png` — 20 physical-page files, 600 dpi, 1-bit PNG with bleed; the print profile splits P14–15 automatically.
- `out/lettering-review/source-atlas-1.png` … `source-atlas-6.png` — source-pixel measurement grids, refreshed after selecting the replacement.
- `out/lettering-review/validate-log.txt`, `web-log.txt`, `print-log.txt` — command output.
- `out/lettering-review/print-default-limit-log.txt` — preserved failed default-budget diagnostics.
- `out/lettering-review/print-serial-timing.txt`, `print-serial-log.txt` — serial high-budget attempt canceled to use four workers after sustained CPU work with no first-page progress.
- `out/lettering-review/print-p10-log.txt`, `print-correction/`, `p10-box-before-after.png` — successful targeted rerender and native before/after evidence for the opaque flashback fix. `p10-proof.mjs` published that corrected PNG atomically; `verify-output.mjs` checked it was not replaced by stale output.
- `out/lettering-review/web-native-1.png` … `web-native-10.png` — 38 unscaled web detail crops. `print-native-1.png` … `print-native-5.png` — 20 unscaled print detail crops, including the low-resolution cracked-eye inset on physical P15. `print-reading-1.png` … `print-reading-5.png` — all 20 physical print pages at reading size. `resolution.md` — all 17 low-resolution assets, source sizes and required 300 ppi dimensions.
- `proof.mjs` initially assumed joined spread filenames for both profiles and failed after the successful print render. Its page map and `verify-output.mjs` now handle the print profile's split files; the final proof/audit commands below succeeded. This was a proof-helper assumption, not a manga/render failure.

## Checks recorded

```text
✔ no problems found
✔ wrote 19 file(s) to works/hamidashi/out/web/ in 19.7s
PASS: all 19 page layouts / 69 panel IDs preserved; 96 source-pixel anchor records in bounds.
PASS: 61 balloons, 11 hand-drawn SFX, 1 storyboard-supported overlay effect; no scene effects.
PASS: right-bound 20 physical pages, spread preserved; no mangacli implementation changes.
PASS: 79 storyboard quoted strings preserved (spacing/line breaks normalized; corrupted ellipsis repaired).
PASS: source-pixel mouth and face measurements cover all 53 on-screen speaking/thinking balloon instances; P5-4 is explicitly offscreen.
Native proof boards written: 10 web boards (38 crops).
✔ wrote 1 file(s) to works/hamidashi/out/web/ in 2.1s
✔ wrote 1 file(s) to works/hamidashi/out/lettering-review/print-correction/ in 233.2s
  1 warning(s)
PASS: corrected P10 print published; byte-identical to correction render and different from rejected tone-fill proof.
✔ wrote 20 file(s) to works/hamidashi/out/print/ in 4580.4s
  17 warning(s)
Native proof boards written: 5 print boards (20 crops).
Print reading boards: 5; resolution diagnostics: 17 assets.
PASS: web: 19 matching page files / 20 physical pages; 2000 px long side, joined spread.
PASS: print: 20 matching page files / 20 physical pages; 600 dpi, 1-bit PNG, bleed profile, split spread.
PASS: corrected P10 retained; web overview, 10 web-native boards, 5 print-native boards and 5 print-reading boards exist.
SOURCE QUALITY: 17 real low-resolution assets remain (300 ppi art threshold); details in resolution.md.
```

Commands (Node 24 path must be active):

```sh
npm run dev -- validate works/hamidashi/manga.yaml
npm run dev -- render works/hamidashi/manga.yaml -p web -o works/hamidashi/out/web
node works/hamidashi/overview.mjs out/web
node works/hamidashi/proof.mjs --audit
node works/hamidashi/proof.mjs --web
npm run dev -- render works/hamidashi/manga.yaml -p print-mono -o works/hamidashi/out/print --max-output-bytes 4294967296 --concurrency 4
node works/hamidashi/proof.mjs
node works/hamidashi/print-review.mjs
node works/hamidashi/audit-lettering.mjs
node works/hamidashi/verify-output.mjs
```

## Resolution caveat

Default print preflight and the completed high-budget render reported 17 **real** source-resolution warnings (general art threshold: 300 ppi). Most serious: full spread P14-1 is 99 ppi, P14-2 is 118 ppi (324×326 px; needs 827×832 at this size), and P1-1 is 138 ppi. The low-resolution inset is therefore not the only press-quality limitation. No interpolated enlargement or false metadata is used to hide these. A print proof is not a press-ready approval; full diagnostic dimensions are recorded in `out/lettering-review/resolution.md`.

## Mangacli gaps / authoring awkwardness encountered

These distinguish actual output failures from expected composition behavior. No mangacli code was changed.

| Issue / concrete example | Workaround used |
|---|---|
| Default `print-mono` memory budget rejected all entries before writing files. P14 estimated 3,618,675,824 bytes versus the default 402,653,184-byte budget; even P2 estimated 494,207,984 bytes. | Verified this machine had about 30 GB available, then raised only the per-command budget to 4 GiB; retained 600 dpi. No config or implementation edits. |
| Serial print rendering gave no first-page progress during a sustained multi-minute CPU-bound run; stdout only reports completed pages, not image screening / raster work within a page. The spread was much slower than ordinary pages. | Preserved timing/log evidence and restarted with the existing `--concurrency 4` option. Final full print render: 4580.4 s (76 min 20 s). No output algorithm or resolution changed. |
| Parallel progress starts at `9/19 p4`, then `11/19 p3` rather than counting completed render files from one. The worker forwarding counter increments on load/layout progress as well as rendering. | Ignore this counter for proof completeness; audit the actual output filenames and final file count. |
| P10-2's initial `fill: tone(8%)` flashback box was opaque in the flat web proof, but print screening showed source art through the dot fill and made its lower text unreadable. | Changed only this style to solid white, retaining the double-rule border that distinguishes flashback narration; rerendered P10 in both profiles. Original failed print proof is `out/lettering-review/p10-before-box-fix.png`. |
| Internal `bmm` / `bQ` notation appears in defaults and documentation descriptions, but using it directly on text/SFX/balloon elements failed `UNIT_INVALID` (P1 title, P6 SFX, explicit shout size). | Author element values in public `mm` / `Q` units. This was an input correction, not a claimed false-positive diagnostic. |
| A composite asset has one primary `character` / `regions.face`, while P2-4 and P18-3 contain two speakers and P17-2 contains two protected faces. | Added character-named mouth / face metadata, primary aliases and secondary `avoid`, then used explicit image-anchor references for every on-screen tail. |
| Manually positioned same-speaker balloons can route a tail through another balloon (P2-2 and P9-4; `BALLOON_TAIL_CROSSES`). There is no automatic tail rerouting around that body in this composition. | Removed redundant tails: only the leading teacher balloon has a tail; only the nearer Hiyori balloon points to her mouth. Both speeches remain. |
| Two independent balloons in the short P10-4 row overlapped and triggered `BALLOON_TEXT_HIDDEN` / `BALLOON_ORDER_MISMATCH`; the original full-face crop also left nowhere safe for dialogue. | Kept the portrait left, merged the consecutive speech into one four-column balloon on the right. No words removed. |
| Fixed-size scream balloon in P13-3 overflowed even at the default 75% minimum (`TEXT_OVERFLOW`); auto size was much wider than the simple text block. | Used a dedicated right-side lettering area, kept automatic balloon sizing, and cropped the face on the left. No text truncation or warning suppression. |
| P14-1 SFX was drawn below later inset panels, clipping its final characters even without a text-safe-area warning. Panel stacking is expected, but safe-area checks do not detect another panel hiding the SFX. | Moved the complete SFX into the left upper/middle strip, clear of both insets and the fold. |
| Dedicated hashira regions are documented as future work (`docs/04-pages-and-panels.md` §4.14). | Ordinary vertical `text` in page `layers` on P3 and P19; manually moved inside the safety line after a warning. |
| Validation can print a green `no problems found (7 warning(s))`, which is easy to mistake for a clean proof. | Read the full diagnostics, corrected every lettering/safety warning, and retained a final truly warning-free web validation log. No false-positive warnings remain claimed. |

## Remaining art/editorial caveats

Web reading-size review covers all 19 entries, and `web-native-1.png` … `web-native-10.png` preserve the 38 unscaled 640×640 detail crops reviewed. Print reading-size review covers all 20 physical pages, plus the 20 native 640×640 crops in `print-native-1.png` … `print-native-5.png`; P10's corrected flashback also has the dedicated before/after board. Checked balloon bodies/tails against mouths and faces, vertical line order, the fold, and the odd-page hooks: P3 peeling signature, P5 shadow, P7 brush swing, P9 lost name, P11 decision, P13 shout, P15 climax/reaction, P17 erased name and P19 recognition. No story lettering crosses the spread fold. Standard hidden folios remain binding-edge furniture on bleed pages. Redundant tails on same-speaker follow-ups are intentional, not missing measurements. The crop boards have gray gutters so neighboring crops cannot visually merge into a fake composite panel.

The one allowed rework round fixes the duplicate brush, not all earlier source-art weaknesses. P11-2 still has ambiguous ink-transfer/hand anatomy; jacket and brush continuity varies in P8–9 / P16, and Nagui's form varies in P16-1 / P17-1. See `STEP2.md` for the complete prior art review. Some ordinary sky/wall whites remain intentionally as lettering/background contrast rather than being regenerated.

No mangacli source, docs, tests, sample tooling, or shared configuration was changed. No commit/push. No software test suite was run for this content-only work. The original single Sogni daemon remains running; the two finishing jobs succeeded with no new generation failures.
