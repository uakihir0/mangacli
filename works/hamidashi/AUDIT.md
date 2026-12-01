# 『ハミダシ』— PR #130 final-output review

## Status: 69 OK / 0 HOLD / 0 PENDING

Engine `6b4d7ad`. YAML, lettering, source art and tail settings unchanged.

The completed 5e1197d review covered all 20 page views, 343 native panel
tiles and 72 P10–P11 gutter strips. All preserved print PNGs match that review's
manifest SHA256s. Pixel comparison finds changes on **P2/P6/P18 only**:
7,036 / 2,787 / 3,378 pixels respectively. Other 17 pages are pixel-identical
and retain their completed native approvals; this is not another whole-book
visual pass. New web panels and native P2-2/P6-3/P18-3 were opened.

Outputs are ignored/untracked, not committed blobs. Engine revision is
provenance, not a claim of committed-output byte identity. Fresh print/PDF
hashes, 69 native crops and PDF mapping: `out/editor-pr130/manifest.json`.
New PDF rasters: `out/editor-pr130/pdf/`; native crops and tiles:
`out/editor-pr130/panels/`, `out/editor-pr130/tiles/`.
Pixel comparison: `out/editor-a722b86/pr130-pixel-diff.json`.

## Tail correction and acceptance

The former P2-2 diagnosis was incorrect. The lower-right diagonal is background
art. The real automatic tail already aimed above-left toward the teacher, but
grazed the outline (~1.7 mm visible, per PE). PR #130 makes it visibly protrude
~3.4 mm toward the mouth, without authoring changes. It is thin and clear of
the face, other balloon and frame.

P6-3's monster-directed tail remains clearly visible with a thin white rim,
~3.4 mm protrusion, clear of face/frame. Both P18-3 student pointers remain
mouth-directed, ~3.4 mm each, thin, clear of faces, other balloon and frame.
Manual native-raster measurements are root-chord midpoint to tip, rounded
to 0.1 mm, approximately ±0.3 mm boundary uncertainty (600/25.4 px/mm).
Unresized native details:
- `out/editor-a722b86/pr130-tail-p2-2.png`
- `out/editor-a722b86/pr130-tail-p6-3.png`
- `out/editor-pr130/p18-3-tail-{1,2}.png`

No additional actionable defect found. P11-1's exposed source brush tip remains
accepted, not an automatic tail. Earlier lettering, RTL, SFX, tone, highlight,
crop and P10–P11 gutter approvals are retained for pixel-identical regions.
No source-art edits, tail overrides, workaround or engine changes installed.

## Print and release checks

Both canonical profiles strictly validate with zero warnings/errors; six
existing informational lettering notices remain. Fresh print: 20 physical
4441×6213 PNGs, 600 dpi, 1-bit, manga-001..020 order; zero warnings.
Print PDF: 20 pages, 1-bit DeviceGray, CCITT Group 4, B5 + 3 mm bleed;
every embedded image pixel-identical to its PNG.
Results: `out/lettering-review/step5-print-result.txt`, `print-pdf-check.json`.
Overview/web PDF: 19 logical pages; P14–15 retained as PDF page 14, landscape.
Source archive is rebuilt with this audit; extracted validation logs:
`out/final-130/validate-{web,print}.log`.

## Final panel ledger

Each row cites the fresh local print, native crop and PR #130 web PDF raster.
Unchanged-page verdicts are retained by verified pixel identity, as above.

| Panel | Fresh verdict | Final print page | Native 600 dpi crop | PR #130 PDF page / raster |
|---|---|---|---|---|
| p1-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-001.png` | `out/editor-pr130/panels/p1-1.png` | `out/hamidashi.pdf` p1; `out/editor-pr130/pdf/page-01.png` |
| p2-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-002.png` | `out/editor-pr130/panels/p2-1.png` | `out/hamidashi.pdf` p2; `out/editor-pr130/pdf/page-02.png` |
| p2-2 | OK — visible short/thin teacher-directed tail; diagonal is background art | `out/print/manga-002.png` | `out/editor-pr130/panels/p2-2.png` | `out/hamidashi.pdf` p2; `out/editor-pr130/pdf/page-02.png` |
| p2-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-002.png` | `out/editor-pr130/panels/p2-3.png` | `out/hamidashi.pdf` p2; `out/editor-pr130/pdf/page-02.png` |
| p2-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-002.png` | `out/editor-pr130/panels/p2-4.png` | `out/hamidashi.pdf` p2; `out/editor-pr130/pdf/page-02.png` |
| p3-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-003.png` | `out/editor-pr130/panels/p3-1.png` | `out/hamidashi.pdf` p3; `out/editor-pr130/pdf/page-03.png` |
| p3-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-003.png` | `out/editor-pr130/panels/p3-2.png` | `out/hamidashi.pdf` p3; `out/editor-pr130/pdf/page-03.png` |
| p3-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-003.png` | `out/editor-pr130/panels/p3-3.png` | `out/hamidashi.pdf` p3; `out/editor-pr130/pdf/page-03.png` |
| p3-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-003.png` | `out/editor-pr130/panels/p3-4.png` | `out/hamidashi.pdf` p3; `out/editor-pr130/pdf/page-03.png` |
| p3-5 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-003.png` | `out/editor-pr130/panels/p3-5.png` | `out/hamidashi.pdf` p3; `out/editor-pr130/pdf/page-03.png` |
| p4-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-004.png` | `out/editor-pr130/panels/p4-1.png` | `out/hamidashi.pdf` p4; `out/editor-pr130/pdf/page-04.png` |
| p4-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-004.png` | `out/editor-pr130/panels/p4-2.png` | `out/hamidashi.pdf` p4; `out/editor-pr130/pdf/page-04.png` |
| p4-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-004.png` | `out/editor-pr130/panels/p4-3.png` | `out/hamidashi.pdf` p4; `out/editor-pr130/pdf/page-04.png` |
| p4-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-004.png` | `out/editor-pr130/panels/p4-4.png` | `out/hamidashi.pdf` p4; `out/editor-pr130/pdf/page-04.png` |
| p5-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-005.png` | `out/editor-pr130/panels/p5-1.png` | `out/hamidashi.pdf` p5; `out/editor-pr130/pdf/page-05.png` |
| p5-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-005.png` | `out/editor-pr130/panels/p5-2.png` | `out/hamidashi.pdf` p5; `out/editor-pr130/pdf/page-05.png` |
| p5-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-005.png` | `out/editor-pr130/panels/p5-3.png` | `out/hamidashi.pdf` p5; `out/editor-pr130/pdf/page-05.png` |
| p5-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-005.png` | `out/editor-pr130/panels/p5-4.png` | `out/hamidashi.pdf` p5; `out/editor-pr130/pdf/page-05.png` |
| p6-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-006.png` | `out/editor-pr130/panels/p6-1.png` | `out/hamidashi.pdf` p6; `out/editor-pr130/pdf/page-06.png` |
| p6-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-006.png` | `out/editor-pr130/panels/p6-2.png` | `out/hamidashi.pdf` p6; `out/editor-pr130/pdf/page-06.png` |
| p6-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-006.png` | `out/editor-pr130/panels/p6-3.png` | `out/hamidashi.pdf` p6; `out/editor-pr130/pdf/page-06.png` |
| p7-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-007.png` | `out/editor-pr130/panels/p7-1.png` | `out/hamidashi.pdf` p7; `out/editor-pr130/pdf/page-07.png` |
| p7-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-007.png` | `out/editor-pr130/panels/p7-2.png` | `out/hamidashi.pdf` p7; `out/editor-pr130/pdf/page-07.png` |
| p7-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-007.png` | `out/editor-pr130/panels/p7-3.png` | `out/hamidashi.pdf` p7; `out/editor-pr130/pdf/page-07.png` |
| p7-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-007.png` | `out/editor-pr130/panels/p7-4.png` | `out/hamidashi.pdf` p7; `out/editor-pr130/pdf/page-07.png` |
| p8-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-008.png` | `out/editor-pr130/panels/p8-1.png` | `out/hamidashi.pdf` p8; `out/editor-pr130/pdf/page-08.png` |
| p8-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-008.png` | `out/editor-pr130/panels/p8-2.png` | `out/hamidashi.pdf` p8; `out/editor-pr130/pdf/page-08.png` |
| p8-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-008.png` | `out/editor-pr130/panels/p8-3.png` | `out/hamidashi.pdf` p8; `out/editor-pr130/pdf/page-08.png` |
| p9-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-009.png` | `out/editor-pr130/panels/p9-1.png` | `out/hamidashi.pdf` p9; `out/editor-pr130/pdf/page-09.png` |
| p9-2 | OK — 80% text readable; both tails toward Souma | `out/print/manga-009.png` | `out/editor-pr130/panels/p9-2.png` | `out/hamidashi.pdf` p9; `out/editor-pr130/pdf/page-09.png` |
| p9-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-009.png` | `out/editor-pr130/panels/p9-3.png` | `out/hamidashi.pdf` p9; `out/editor-pr130/pdf/page-09.png` |
| p9-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-009.png` | `out/editor-pr130/panels/p9-4.png` | `out/hamidashi.pdf` p9; `out/editor-pr130/pdf/page-09.png` |
| p10-1 | OK — iris/highlights and deliberate shock mark intact | `out/print/manga-010.png` | `out/editor-pr130/panels/p10-1.png` | `out/hamidashi.pdf` p10; `out/editor-pr130/pdf/page-10.png` |
| p10-2 | OK — white narration whole; black gutter clean | `out/print/manga-010.png` | `out/editor-pr130/panels/p10-2.png` | `out/hamidashi.pdf` p10; `out/editor-pr130/pdf/page-10.png` |
| p10-3 | OK — mouth-directed tail; clean black boundary | `out/print/manga-010.png` | `out/editor-pr130/panels/p10-3.png` | `out/hamidashi.pdf` p10; `out/editor-pr130/pdf/page-10.png` |
| p10-4 | OK — mouth-directed tail; clean black boundary | `out/print/manga-010.png` | `out/editor-pr130/panels/p10-4.png` | `out/hamidashi.pdf` p10; `out/editor-pr130/pdf/page-10.png` |
| p11-1 | OK — both tails inward; exposed brush tip accepted | `out/print/manga-011.png` | `out/editor-pr130/panels/p11-1.png` | `out/hamidashi.pdf` p11; `out/editor-pr130/pdf/page-11.png` |
| p11-2 | OK — monologue whole; clean flashback boundary | `out/print/manga-011.png` | `out/editor-pr130/panels/p11-2.png` | `out/hamidashi.pdf` p11; `out/editor-pr130/pdf/page-11.png` |
| p11-3 | OK — erasure intentional; face/iris and gutter clean | `out/print/manga-011.png` | `out/editor-pr130/panels/p11-3.png` | `out/hamidashi.pdf` p11; `out/editor-pr130/pdf/page-11.png` |
| p11-4 | OK — short speaker pointer; clean gutter | `out/print/manga-011.png` | `out/editor-pr130/panels/p11-4.png` | `out/hamidashi.pdf` p11; `out/editor-pr130/pdf/page-11.png` |
| p12-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-012.png` | `out/editor-pr130/panels/p12-1.png` | `out/hamidashi.pdf` p12; `out/editor-pr130/pdf/page-12.png` |
| p12-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-012.png` | `out/editor-pr130/panels/p12-2.png` | `out/hamidashi.pdf` p12; `out/editor-pr130/pdf/page-12.png` |
| p12-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-012.png` | `out/editor-pr130/panels/p12-3.png` | `out/hamidashi.pdf` p12; `out/editor-pr130/pdf/page-12.png` |
| p13-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-013.png` | `out/editor-pr130/panels/p13-1.png` | `out/hamidashi.pdf` p13; `out/editor-pr130/pdf/page-13.png` |
| p13-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-013.png` | `out/editor-pr130/panels/p13-2.png` | `out/hamidashi.pdf` p13; `out/editor-pr130/pdf/page-13.png` |
| p13-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-013.png` | `out/editor-pr130/panels/p13-3.png` | `out/hamidashi.pdf` p13; `out/editor-pr130/pdf/page-13.png` |
| p14-1 | OK — spread silhouette, white gloss and sky edges clear | `out/print/manga-014.png` + `out/print/manga-015.png` | `out/editor-pr130/panels/p14-1.png` | `out/hamidashi.pdf` p14; `out/editor-pr130/pdf/page-14.png` |
| p14-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-014.png` + `out/print/manga-015.png` | `out/editor-pr130/panels/p14-2.png` | `out/hamidashi.pdf` p14; `out/editor-pr130/pdf/page-14.png` |
| p14-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-014.png` + `out/print/manga-015.png` | `out/editor-pr130/panels/p14-3.png` | `out/hamidashi.pdf` p14; `out/editor-pr130/pdf/page-14.png` |
| p16-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-016.png` | `out/editor-pr130/panels/p16-1.png` | `out/hamidashi.pdf` p15; `out/editor-pr130/pdf/page-15.png` |
| p16-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-016.png` | `out/editor-pr130/panels/p16-2.png` | `out/hamidashi.pdf` p15; `out/editor-pr130/pdf/page-15.png` |
| p16-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-016.png` | `out/editor-pr130/panels/p16-3.png` | `out/hamidashi.pdf` p15; `out/editor-pr130/pdf/page-15.png` |
| p17-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-017.png` | `out/editor-pr130/panels/p17-1.png` | `out/hamidashi.pdf` p16; `out/editor-pr130/pdf/page-16.png` |
| p17-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-017.png` | `out/editor-pr130/panels/p17-2.png` | `out/hamidashi.pdf` p16; `out/editor-pr130/pdf/page-16.png` |
| p17-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-017.png` | `out/editor-pr130/panels/p17-3.png` | `out/hamidashi.pdf` p16; `out/editor-pr130/pdf/page-16.png` |
| p17-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-017.png` | `out/editor-pr130/panels/p17-4.png` | `out/hamidashi.pdf` p16; `out/editor-pr130/pdf/page-16.png` |
| p18-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-018.png` | `out/editor-pr130/panels/p18-1.png` | `out/hamidashi.pdf` p17; `out/editor-pr130/pdf/page-17.png` |
| p18-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-018.png` | `out/editor-pr130/panels/p18-2.png` | `out/hamidashi.pdf` p17; `out/editor-pr130/pdf/page-17.png` |
| p18-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-018.png` | `out/editor-pr130/panels/p18-3.png` | `out/hamidashi.pdf` p17; `out/editor-pr130/pdf/page-17.png` |
| p18-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-018.png` | `out/editor-pr130/panels/p18-4.png` | `out/hamidashi.pdf` p17; `out/editor-pr130/pdf/page-17.png` |
| p19-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-019.png` | `out/editor-pr130/panels/p19-1.png` | `out/hamidashi.pdf` p18; `out/editor-pr130/pdf/page-18.png` |
| p19-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-019.png` | `out/editor-pr130/panels/p19-2.png` | `out/hamidashi.pdf` p18; `out/editor-pr130/pdf/page-18.png` |
| p19-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-019.png` | `out/editor-pr130/panels/p19-3.png` | `out/hamidashi.pdf` p18; `out/editor-pr130/pdf/page-18.png` |
| p19-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-019.png` | `out/editor-pr130/panels/p19-4.png` | `out/hamidashi.pdf` p18; `out/editor-pr130/pdf/page-18.png` |
| p19-5 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-019.png` | `out/editor-pr130/panels/p19-5.png` | `out/hamidashi.pdf` p18; `out/editor-pr130/pdf/page-18.png` |
| p20-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-020.png` | `out/editor-pr130/panels/p20-1.png` | `out/hamidashi.pdf` p19; `out/editor-pr130/pdf/page-19.png` |
| p20-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-020.png` | `out/editor-pr130/panels/p20-2.png` | `out/hamidashi.pdf` p19; `out/editor-pr130/pdf/page-19.png` |
| p20-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-020.png` | `out/editor-pr130/panels/p20-3.png` | `out/hamidashi.pdf` p19; `out/editor-pr130/pdf/page-19.png` |
| p20-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-020.png` | `out/editor-pr130/panels/p20-4.png` | `out/hamidashi.pdf` p19; `out/editor-pr130/pdf/page-19.png` |

## Validation and delivery state

No output-changing manuscript fix was applied. Web and print were regenerated
with PR #130, and the archive is rebuilt with this current audit. There are no
remaining HOLDs. New fingerprints: `out/editor-pr130/manifest.json`.

Unfiltered web and print-mono validation both exited 0:
`✔ no problems found`. No `DIALOGUE_SPEAKER_NOT_IN_PANEL` notice at any severity
in either profile (therefore no panel/balloon/text entries to list).
The identical six informational notices were:
- TEXT_SHRUNK: p6-3-dialogue-1 95%, p9-2-dialogue-1 80%,
  p13-3-dialogue-1 95%, p16-3-dialogue-1 95%.
- BALLOON_CUT_SHALLOWER: p12-1-dialogue-1 15%, p16-1-dialogue-1 30%.

Full logs: `out/editor-a722b86/validate-{web,print}-unfiltered.log`.
Extracted strict validation logs: `out/final-130/validate-{web,print}.log`.
Print production/identity evidence: `out/lettering-review/step5-print-result.txt`
and `out/lettering-review/print-pdf-check.json`. Validation is not visual approval.
