# ハミダシ — catalog fonts / print-resolution art

## Completed work

- Pulled main fast-forward from `9b7f982` to `71d3914` for PR #71. No manuscript work changed tracked implementation, docs, tests, sample tooling or shared config. The TypeScript dev command reads the updated catalog directly; no rebuild was necessary.
- `letter.mjs` / `manga.yaml`: `brush: catalog:yuji-boku` for the title, giant 守 and all 11 bold brush SFX; `calligraphy: catalog:yuji-syuku` for written names/signatures and the ソウマ clue. The small P8 斬 remains narration/mincho as storyboard-directed. The local TTF/OFL files remain on disk but are not referenced by the manuscript.
- Preserved the 17 pre-quality PNGs and metadata under `art/originals-before-quality/`.
- SDK inspection found `@sogni-ai/sogni-protocol/schemas/tools/upscale_image.schema.json`: NVIDIA RTX Video Super Resolution, 2/3/4x. `sogni-upscale.mjs` uses that actual reconstruction tool through durable HTTP-only Sogni workflows (`disableSocket: true`), with no additional daemon socket and no interpolation-only enlargement. Workflow IDs, source sizes and model/scale records are retained in `art/super-resolved/` and `art/quality-provenance.json`.
- All 16 enlarged panels were published to their unchanged canonical `art/<id>.png` paths. P1 is 3x; the full spread is 4x; the remainder are approximately 2x. The SDK occasionally rounds dimensions to multiples of eight; measurements use actual dimensions, not a blindly assumed integer scale.
- P11-2 (Souma context), P12-2 and P16-1 (Nagui context) were regenerated with `qwen_image_edit_2511_lightning_8bit`, one round/two candidates each, then super-resolved. Picks: P11 candidate 1; P12 candidate 2; P16 candidate 2. No second round was needed. P11 now has a recognizably on-model Souma and two connected arms; P16 retains Nagui's one-eye/jagged-mouth identity and a broad torn torso gap.
- P14-2 was regenerated at 1280x1280 with Nagui context, rather than enlarging the tiny old crop. Candidate 1 was preferred over candidate 2's unwanted edge marks. Only its generated outer frame was trimmed, leaving a 1204x1204 panel. The crop rectangle and candidate are recorded in provenance.
- Updated prompts/selections/source dimensions. Manually remeasured Souma's and Nagui's new mouth/face landmarks; normalized measurement fractions regenerate all source-pixel anchors/regions at their new actual dimensions. P12-2/P14-2 have no speaking character, so no invented mouth anchors were added.
- Reading proof exposed P11's center-cover crop hiding the open palm and its old thought placement crossing the brush hand. `letter.mjs` now left-aligns that art, and `lettering.json` places the unchanged monologue over the upper-left background. Reproof shows both hands and the ink beads clearly.
- Author credit placeholder remains ハミダシ制作室.

## Outputs and actual checks

Final manuscript: `manga.yaml`. Final web: `out/web/manga-*.png` and `out/web/overview.png`. PDF: `out/hamidashi.pdf`, 19 logical pages in numerical order, P14–15 retained as page 14 landscape; page manifest is `out/hamidashi-pdf-pages.json`.

```text
✔ no problems found
✔ wrote 19 file(s) to works/hamidashi/out/web/ in 17.1s
✔ wrote 1 file(s) to works/hamidashi/out/web/ in 1.3s
PASS: all 17 previously low-resolution assets now exceed 350 effective ppi; print-mono general-art threshold is 300 ppi.
PASS: 79 storyboard quoted strings preserved (spacing/line breaks normalized; corrupted ellipsis repaired).
PASS: source-pixel mouth and face measurements cover all 53 on-screen speaking/thinking balloon instances; P5-4 is explicitly offscreen.
PASS: all 19 page layouts / 69 panel IDs preserved; 96 source-pixel anchor records in bounds.
PASS: 61 balloons, 11 hand-drawn SFX, 1 storyboard-supported overlay effect; no scene effects.
PASS: out/hamidashi.pdf: 19 pages in numerical story order; P14–15 retained as the 14th, landscape PDF page.
```

The validation command explicitly used `-p print-mono`; it composes at print resolution without rasterization, including the same resolution diagnostic path as the final render. It reported no errors or warnings, including zero `ASSET_LOW_RESOLUTION` warnings. `quality-resolution.md` contains the before/after values for all 17 assets, computed from the renderer's actual image IR sourceRect/dest dimensions, not PNG DPI metadata. Its minimum is 395 effective ppi.

Logs: `out/lettering-review/quality-validate-log.txt`, `quality-web-log.txt`, `quality-web-p11-log.txt`, `sogni-upscale-batch-log.txt`, `sogni-upscale-regenerated-log.txt`.

Visual review passed at reading size across all 19 entries, explicitly including P1, P14–15, P16 and P19: no tofu or incorrect vertical brush names, no brush typography crossing the fold. Evidence: `out/lettering-review/quality-reading-1.png` through `quality-reading-5.png`. Reviewed 38 unscaled web crops: `web-native-1.png` through `web-native-10.png`. Targeted replacement-panel evidence is `quality-targets-native.png`; P11's final corrected crop/text is also in `web-native-6.png`, `quality-reading-3.png` and `quality-p11-reading.png`.

## Final print

The final print render is started only once after all font/art/web/PDF/review work, with the previous high-budget flags:

```sh
npm run dev -- render works/hamidashi/manga.yaml -p print-mono -o works/hamidashi/out/print --max-output-bytes 4294967296 --concurrency 4
```

`render-print.mjs` launches the exact command, retaining `out/lettering-review/quality-print-log.txt` and `quality-print-status.json`; on completion it checks fresh 20-file output, 600 dpi, 1-bit PNG and zero warnings, writes `quality-print-result.txt`, and appends the actual result below. Until that result exists, the final raster render is **in progress, not a completed print approval**. The zero-resolution-warning claim above applies to the completed print-profile preflight. Prior print PNGs are overwritten as pages finish; do not mistake an old existing file for completed new output.

## Gaps and remaining art caveats

No new mangacli catalog-font defect was found. The new fonts validate and render normally. Two concrete authoring/tooling awkwardnesses, not implementation fixes:

- Effective ppi is exposed in CLI warnings only for failing assets; after improvement there is no convenient all-assets CLI ppi report. For P14-1's 99 to 395 ppi comparison, `quality-review.mjs` reads `--emit ir` sourceRect/dest data and applies the same physical-size formula as the renderer.
- The sample Sogni enqueue/daemon format does not expose the SDK's `upscale_image` workflow tool. P14-1 required the separate work-local HTTP workflow helper and upload/download URL handshake. Also, P13-3's 839x819 input became 1664x1632 rather than an exact 1678x1638; using the true output dimensions avoids anchor drift. These are Sogni authoring-tool issues, not mangacli rendering bugs.

SR reconstructs detail, not guaranteed original artist detail. It does not repair inherited wardrobe/brush continuity in P8–9/P16-3, P17-1's too-intact destruction silhouette, or static ambiguity in the direction of P11's ink flow. Both hands are now clearly Souma's and unobstructed. Previous source-quality warnings are resolved in print preflight, not suppressed or hidden by metadata.

Historical `STEP3.md`, its print log, and `resolution.md` describe the pre-quality print. Current values are in `quality-resolution.md`; do not use historical warnings as the final state. No software tests were run for content-only work, and no commit/push was made. One daemon remains running (PID 84193); all eight edit jobs completed successfully.

## Automatic final print result (2026-11-22T19:00:25.690Z)

PASS: final print-mono: 20 fresh physical pages, 600 dpi, 1-bit PNG, split spread; 0 warnings, 0 ASSET_LOW_RESOLUTION warnings.
