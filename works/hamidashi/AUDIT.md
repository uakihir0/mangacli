# 『ハミダシ』— fresh a722b86 final-output review

## Status: fresh review complete; one engine-facing HOLD

Baseline: `a722b867ada4ee62aca3fbf55fc3cc2b078793ae`.
Provenance limitation: the requested PDF and print PNGs are ignored outputs,
not Git objects in a722b86. Their SHA256s are recorded in the review manifest;
byte identity to a committed output cannot be established. References to
"a722b86 PDF" below mean the requested local export, not a tracked PDF blob.
Fresh verdict count: **68 OK / 1 HOLD / 0 PENDING**.
All 20 paired physical-page views and all 343 unscaled panel tiles were opened
during this fresh review; earlier approvals were not reused. Native tile coverage
covers every one of the 69 final panel crops. OK means no actionable defect found
in lettering/breaks/readability, RTL placement, speaker direction, face clearance,
SFX, tone, highlights or crops in the inspected final export.
P2-2 remains HOLD for its second teacher balloon's reversed automatic tail.
No output-changing authoring fix was made; P2-2 YAML is unchanged.

## Evidence and method

`final-editor-review.py` rasterizes the local 19-page `out/hamidashi.pdf`
at 150 dpi, pairs its pages with all 20 physical 600 dpi print PNGs, and extracts
69 print-native panel crops plus 343 unresized, overlapping inspection tiles.
The landscape PDF page 14 maps to physical P14 and P15. Later PDF page numbers
are physical-page numbers minus one.

- PDF rasters: `out/editor-a722b86/pdf/page-01.png` … `page-19.png`.
- Opened page views: `out/editor-a722b86/pages/physical-01.png` … `physical-20.png`.
- Native crops: `out/editor-a722b86/panels/`.
- Opened native tiles: manifest panel order, tile entries 1–343 inclusive.
- SHA256s, crop boxes and PDF mapping: `out/editor-a722b86/manifest.json`.

Page-view inspection alone is not native approval. All 72 native P10–P11
gutter strips were also opened: straight, even black flashback backgrounds,
clean transitions to white gutters, no unintended bleed over frames.
Reproduce with `final-gutter-review.py`; paths are in
`out/editor-a722b86/gutter-paths.json`. Deliberate P10-1 shock lettering crosses
the panel boundary; this is not accidental background bleed.
A suspected duplicate spread folio was rejected: the neighbouring number lies
in the 3 mm inner bleed, not the trimmed leaf.

## Issues and editorial decisions

- **P2-2 / engine-facing HOLD:** `p2-2-dialogue-2`,
  「また枠から／はみ出してる！」, `who: teacher`,
  source mouth `[443,247]`. Current pointer down-right; speaker above-left.
  Evidence: `out/editor-a722b86/panels/p2-2.png` and
  `tiles/p2-2-1-{0,1}.png` under the same review directory, print P2 / PDF p2.
  Desired: short/thin pointer toward teacher, without face/balloon/frame collision.
  Unchanged-authoring acceptance and investigation limits: `FINAL-TAIL-RESIDUAL.md`.
  PE owns disposition; no workaround.
- **P11-1 / accepted, no edit:** the tiny black wedge beyond the right balloon
  is exposed source brush-tip art, aligned with the horizontal brush shaft.
  Both actual balloon tails point inward toward Gensai's mouth
  (source anchor `[1728,645]`). At whole-panel/page scale the wedge does not
  redirect attribution or disrupt RTL reading. It is a minor compositional
  distraction, not a placement defect requiring rerender or an auto-tail gap.
  Final crop/print/PDF citations are in its ledger row.
- No additional actionable lettering, SFX, tone, crop or automatic-tail issue
  was found in the completed pass. The P9-2 80% font reduction remains comfortably
  readable; source-like white hair streaks read as ink highlights, not noise.
  Black monster/burst masses, white highlights and restored irises remain distinct.

## Fresh panel ledger

Each row cites the actual local print input, native crop, and requested a722b86 PDF
page/raster. Each OK carries the completed review criteria above; panel-specific
reasons below record the dominant acceptance check. HOLD is the teacher's second
balloon tail direction, not a whole-panel tone failure.

| Panel | Fresh verdict | Final print page | Native 600 dpi crop | a722b86 PDF page / raster |
|---|---|---|---|---|
| p1-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-001.png` | `out/editor-a722b86/panels/p1-1.png` | `out/hamidashi.pdf` p1; `out/editor-a722b86/pdf/page-01.png` |
| p2-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-002.png` | `out/editor-a722b86/panels/p2-1.png` | `out/hamidashi.pdf` p2; `out/editor-a722b86/pdf/page-02.png` |
| p2-2 | HOLD — tail points away from teacher | `out/print/manga-002.png` | `out/editor-a722b86/panels/p2-2.png` | `out/hamidashi.pdf` p2; `out/editor-a722b86/pdf/page-02.png` |
| p2-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-002.png` | `out/editor-a722b86/panels/p2-3.png` | `out/hamidashi.pdf` p2; `out/editor-a722b86/pdf/page-02.png` |
| p2-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-002.png` | `out/editor-a722b86/panels/p2-4.png` | `out/hamidashi.pdf` p2; `out/editor-a722b86/pdf/page-02.png` |
| p3-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-003.png` | `out/editor-a722b86/panels/p3-1.png` | `out/hamidashi.pdf` p3; `out/editor-a722b86/pdf/page-03.png` |
| p3-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-003.png` | `out/editor-a722b86/panels/p3-2.png` | `out/hamidashi.pdf` p3; `out/editor-a722b86/pdf/page-03.png` |
| p3-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-003.png` | `out/editor-a722b86/panels/p3-3.png` | `out/hamidashi.pdf` p3; `out/editor-a722b86/pdf/page-03.png` |
| p3-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-003.png` | `out/editor-a722b86/panels/p3-4.png` | `out/hamidashi.pdf` p3; `out/editor-a722b86/pdf/page-03.png` |
| p3-5 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-003.png` | `out/editor-a722b86/panels/p3-5.png` | `out/hamidashi.pdf` p3; `out/editor-a722b86/pdf/page-03.png` |
| p4-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-004.png` | `out/editor-a722b86/panels/p4-1.png` | `out/hamidashi.pdf` p4; `out/editor-a722b86/pdf/page-04.png` |
| p4-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-004.png` | `out/editor-a722b86/panels/p4-2.png` | `out/hamidashi.pdf` p4; `out/editor-a722b86/pdf/page-04.png` |
| p4-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-004.png` | `out/editor-a722b86/panels/p4-3.png` | `out/hamidashi.pdf` p4; `out/editor-a722b86/pdf/page-04.png` |
| p4-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-004.png` | `out/editor-a722b86/panels/p4-4.png` | `out/hamidashi.pdf` p4; `out/editor-a722b86/pdf/page-04.png` |
| p5-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-005.png` | `out/editor-a722b86/panels/p5-1.png` | `out/hamidashi.pdf` p5; `out/editor-a722b86/pdf/page-05.png` |
| p5-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-005.png` | `out/editor-a722b86/panels/p5-2.png` | `out/hamidashi.pdf` p5; `out/editor-a722b86/pdf/page-05.png` |
| p5-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-005.png` | `out/editor-a722b86/panels/p5-3.png` | `out/hamidashi.pdf` p5; `out/editor-a722b86/pdf/page-05.png` |
| p5-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-005.png` | `out/editor-a722b86/panels/p5-4.png` | `out/hamidashi.pdf` p5; `out/editor-a722b86/pdf/page-05.png` |
| p6-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-006.png` | `out/editor-a722b86/panels/p6-1.png` | `out/hamidashi.pdf` p6; `out/editor-a722b86/pdf/page-06.png` |
| p6-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-006.png` | `out/editor-a722b86/panels/p6-2.png` | `out/hamidashi.pdf` p6; `out/editor-a722b86/pdf/page-06.png` |
| p6-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-006.png` | `out/editor-a722b86/panels/p6-3.png` | `out/hamidashi.pdf` p6; `out/editor-a722b86/pdf/page-06.png` |
| p7-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-007.png` | `out/editor-a722b86/panels/p7-1.png` | `out/hamidashi.pdf` p7; `out/editor-a722b86/pdf/page-07.png` |
| p7-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-007.png` | `out/editor-a722b86/panels/p7-2.png` | `out/hamidashi.pdf` p7; `out/editor-a722b86/pdf/page-07.png` |
| p7-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-007.png` | `out/editor-a722b86/panels/p7-3.png` | `out/hamidashi.pdf` p7; `out/editor-a722b86/pdf/page-07.png` |
| p7-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-007.png` | `out/editor-a722b86/panels/p7-4.png` | `out/hamidashi.pdf` p7; `out/editor-a722b86/pdf/page-07.png` |
| p8-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-008.png` | `out/editor-a722b86/panels/p8-1.png` | `out/hamidashi.pdf` p8; `out/editor-a722b86/pdf/page-08.png` |
| p8-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-008.png` | `out/editor-a722b86/panels/p8-2.png` | `out/hamidashi.pdf` p8; `out/editor-a722b86/pdf/page-08.png` |
| p8-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-008.png` | `out/editor-a722b86/panels/p8-3.png` | `out/hamidashi.pdf` p8; `out/editor-a722b86/pdf/page-08.png` |
| p9-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-009.png` | `out/editor-a722b86/panels/p9-1.png` | `out/hamidashi.pdf` p9; `out/editor-a722b86/pdf/page-09.png` |
| p9-2 | OK — 80% text readable; both tails toward Souma | `out/print/manga-009.png` | `out/editor-a722b86/panels/p9-2.png` | `out/hamidashi.pdf` p9; `out/editor-a722b86/pdf/page-09.png` |
| p9-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-009.png` | `out/editor-a722b86/panels/p9-3.png` | `out/hamidashi.pdf` p9; `out/editor-a722b86/pdf/page-09.png` |
| p9-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-009.png` | `out/editor-a722b86/panels/p9-4.png` | `out/hamidashi.pdf` p9; `out/editor-a722b86/pdf/page-09.png` |
| p10-1 | OK — iris/highlights and deliberate shock mark intact | `out/print/manga-010.png` | `out/editor-a722b86/panels/p10-1.png` | `out/hamidashi.pdf` p10; `out/editor-a722b86/pdf/page-10.png` |
| p10-2 | OK — white narration whole; black gutter clean | `out/print/manga-010.png` | `out/editor-a722b86/panels/p10-2.png` | `out/hamidashi.pdf` p10; `out/editor-a722b86/pdf/page-10.png` |
| p10-3 | OK — mouth-directed tail; clean black boundary | `out/print/manga-010.png` | `out/editor-a722b86/panels/p10-3.png` | `out/hamidashi.pdf` p10; `out/editor-a722b86/pdf/page-10.png` |
| p10-4 | OK — mouth-directed tail; clean black boundary | `out/print/manga-010.png` | `out/editor-a722b86/panels/p10-4.png` | `out/hamidashi.pdf` p10; `out/editor-a722b86/pdf/page-10.png` |
| p11-1 | OK — both tails inward; exposed brush tip accepted | `out/print/manga-011.png` | `out/editor-a722b86/panels/p11-1.png` | `out/hamidashi.pdf` p11; `out/editor-a722b86/pdf/page-11.png` |
| p11-2 | OK — monologue whole; clean flashback boundary | `out/print/manga-011.png` | `out/editor-a722b86/panels/p11-2.png` | `out/hamidashi.pdf` p11; `out/editor-a722b86/pdf/page-11.png` |
| p11-3 | OK — erasure intentional; face/iris and gutter clean | `out/print/manga-011.png` | `out/editor-a722b86/panels/p11-3.png` | `out/hamidashi.pdf` p11; `out/editor-a722b86/pdf/page-11.png` |
| p11-4 | OK — short speaker pointer; clean gutter | `out/print/manga-011.png` | `out/editor-a722b86/panels/p11-4.png` | `out/hamidashi.pdf` p11; `out/editor-a722b86/pdf/page-11.png` |
| p12-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-012.png` | `out/editor-a722b86/panels/p12-1.png` | `out/hamidashi.pdf` p12; `out/editor-a722b86/pdf/page-12.png` |
| p12-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-012.png` | `out/editor-a722b86/panels/p12-2.png` | `out/hamidashi.pdf` p12; `out/editor-a722b86/pdf/page-12.png` |
| p12-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-012.png` | `out/editor-a722b86/panels/p12-3.png` | `out/hamidashi.pdf` p12; `out/editor-a722b86/pdf/page-12.png` |
| p13-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-013.png` | `out/editor-a722b86/panels/p13-1.png` | `out/hamidashi.pdf` p13; `out/editor-a722b86/pdf/page-13.png` |
| p13-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-013.png` | `out/editor-a722b86/panels/p13-2.png` | `out/hamidashi.pdf` p13; `out/editor-a722b86/pdf/page-13.png` |
| p13-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-013.png` | `out/editor-a722b86/panels/p13-3.png` | `out/hamidashi.pdf` p13; `out/editor-a722b86/pdf/page-13.png` |
| p14-1 | OK — spread silhouette, white gloss and sky edges clear | `out/print/manga-014.png` + `out/print/manga-015.png` | `out/editor-a722b86/panels/p14-1.png` | `out/hamidashi.pdf` p14; `out/editor-a722b86/pdf/page-14.png` |
| p14-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-014.png` + `out/print/manga-015.png` | `out/editor-a722b86/panels/p14-2.png` | `out/hamidashi.pdf` p14; `out/editor-a722b86/pdf/page-14.png` |
| p14-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-014.png` + `out/print/manga-015.png` | `out/editor-a722b86/panels/p14-3.png` | `out/hamidashi.pdf` p14; `out/editor-a722b86/pdf/page-14.png` |
| p16-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-016.png` | `out/editor-a722b86/panels/p16-1.png` | `out/hamidashi.pdf` p15; `out/editor-a722b86/pdf/page-15.png` |
| p16-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-016.png` | `out/editor-a722b86/panels/p16-2.png` | `out/hamidashi.pdf` p15; `out/editor-a722b86/pdf/page-15.png` |
| p16-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-016.png` | `out/editor-a722b86/panels/p16-3.png` | `out/hamidashi.pdf` p15; `out/editor-a722b86/pdf/page-15.png` |
| p17-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-017.png` | `out/editor-a722b86/panels/p17-1.png` | `out/hamidashi.pdf` p16; `out/editor-a722b86/pdf/page-16.png` |
| p17-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-017.png` | `out/editor-a722b86/panels/p17-2.png` | `out/hamidashi.pdf` p16; `out/editor-a722b86/pdf/page-16.png` |
| p17-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-017.png` | `out/editor-a722b86/panels/p17-3.png` | `out/hamidashi.pdf` p16; `out/editor-a722b86/pdf/page-16.png` |
| p17-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-017.png` | `out/editor-a722b86/panels/p17-4.png` | `out/hamidashi.pdf` p16; `out/editor-a722b86/pdf/page-16.png` |
| p18-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-018.png` | `out/editor-a722b86/panels/p18-1.png` | `out/hamidashi.pdf` p17; `out/editor-a722b86/pdf/page-17.png` |
| p18-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-018.png` | `out/editor-a722b86/panels/p18-2.png` | `out/hamidashi.pdf` p17; `out/editor-a722b86/pdf/page-17.png` |
| p18-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-018.png` | `out/editor-a722b86/panels/p18-3.png` | `out/hamidashi.pdf` p17; `out/editor-a722b86/pdf/page-17.png` |
| p18-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-018.png` | `out/editor-a722b86/panels/p18-4.png` | `out/hamidashi.pdf` p17; `out/editor-a722b86/pdf/page-17.png` |
| p19-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-019.png` | `out/editor-a722b86/panels/p19-1.png` | `out/hamidashi.pdf` p18; `out/editor-a722b86/pdf/page-18.png` |
| p19-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-019.png` | `out/editor-a722b86/panels/p19-2.png` | `out/hamidashi.pdf` p18; `out/editor-a722b86/pdf/page-18.png` |
| p19-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-019.png` | `out/editor-a722b86/panels/p19-3.png` | `out/hamidashi.pdf` p18; `out/editor-a722b86/pdf/page-18.png` |
| p19-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-019.png` | `out/editor-a722b86/panels/p19-4.png` | `out/hamidashi.pdf` p18; `out/editor-a722b86/pdf/page-18.png` |
| p19-5 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-019.png` | `out/editor-a722b86/panels/p19-5.png` | `out/hamidashi.pdf` p18; `out/editor-a722b86/pdf/page-18.png` |
| p20-1 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-020.png` | `out/editor-a722b86/panels/p20-1.png` | `out/hamidashi.pdf` p19; `out/editor-a722b86/pdf/page-19.png` |
| p20-2 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-020.png` | `out/editor-a722b86/panels/p20-2.png` | `out/hamidashi.pdf` p19; `out/editor-a722b86/pdf/page-19.png` |
| p20-3 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-020.png` | `out/editor-a722b86/panels/p20-3.png` | `out/hamidashi.pdf` p19; `out/editor-a722b86/pdf/page-19.png` |
| p20-4 | OK — text/ink/crop clear; speaker and RTL checks accepted | `out/print/manga-020.png` | `out/editor-a722b86/panels/p20-4.png` | `out/hamidashi.pdf` p19; `out/editor-a722b86/pdf/page-19.png` |

## Validation and delivery state

No output-changing fix was applied. No rerender or print regeneration is needed
for this documentation-only review; the reviewed PDF and PNG hashes remain the
baseline fingerprints in `out/editor-a722b86/manifest.json`.
The source ZIP remains the earlier production snapshot, not an archive containing
this newer audit; it has not been rebuilt because no output-changing fix was made.
The book is not unconditionally approved while P2-2 remains HOLD.

Unfiltered web and print-mono validation both exited 0:
`✔ no problems found`. No `DIALOGUE_SPEAKER_NOT_IN_PANEL` notice at any severity
in either profile (therefore no panel/balloon/text entries to list).
The identical six informational notices were:
- TEXT_SHRUNK: p6-3-dialogue-1 95%, p9-2-dialogue-1 80%,
  p13-3-dialogue-1 95%, p16-3-dialogue-1 95%.
- BALLOON_CUT_SHALLOWER: p12-1-dialogue-1 15%, p16-1-dialogue-1 30%.

Full logs: `out/editor-a722b86/validate-{web,print}-unfiltered.log`.
Prior strict validation logs: `out/finish-authoring/pr129-validate-{web,print}.log`.
Print production/identity evidence: `out/lettering-review/step5-print-result.txt`
and `out/lettering-review/print-pdf-check.json`. Validation is not visual approval.
