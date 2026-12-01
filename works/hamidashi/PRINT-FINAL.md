# Final default-budget print and physical-page PDF

Current main: **`aed859e`**, including PRs #108–#112 and the PE manuscript corrections. Both strict profiles were clean before this render. Source provenance is in `out/lettering-review/final-print-source.json`; the main SHA and manuscript SHA-256 were asserted unchanged after rendering.

Ran `node works/hamidashi/render-print.mjs` under Node 24, with no memory, concurrency, DPI or other render overrides, and waited for completion.

```text
PASS: default-budget print-mono: 20 fresh physical pages, 600 dpi, 1-bit PNG, split spread; 0 warnings, 0 ASSET_LOW_RESOLUTION warnings; 3948s elapsed.
PASS: final print manuscript hash and main SHA are unchanged.
```

Total helper elapsed time: **65 minutes 48 seconds**. Exit code: **0**. The helper checked all file modification times against the start of this run, the canonical physical-page filenames, PNG bit depth and resolution metadata. Logs and completed status are in `out/lettering-review/step5-print-*`. Earlier cancelled runs were not accepted as evidence.

## Print PDF

Ran `python3 works/hamidashi/make-print-pdf.py` and created `out/hamidashi-print.pdf` using Pillow's mode-1 CCITT Group 4 writer. Input order is `out/print/manga-001.png` through `manga-020.png`; the retained spread contributes two physical pages.

```text
PASS: out/hamidashi-print.pdf: 20 physical pages in manga-001..020 order; all embedded images pixel-identical to their corresponding print PNGs.
PASS: every PDF page: 1-bit DeviceGray, CCITT Group 4, 600 x 600 dpi; MediaBox matches rendered B5 + 3 mm bleed on each edge.
Page geometry: 4441 x 6213 px; 188.002333 x 263.017 mm.
PDF size: 6,548,017 bytes (6.24 MiB).
```

Pypdf independently reopened the PDF and verified each page's MediaBox, image dimensions, bit depth, color space, Group 4 filter parameters and decoded pixels against the corresponding source PNG. The tiny difference from nominal 188 × 263 mm is the rendered integer-pixel grid at 600 dpi; the PDF preserves that grid without resampling.

Machine-readable verification and source hashes: `out/lettering-review/print-pdf-check.json`.

Reproduce PDF assembly and verification from the repository root:

```sh
python3 works/hamidashi/make-print-pdf.py
```

Pillow/libtiff and pypdf are available to python3. No mangacli implementation, tests or shared configuration was edited. Manuscript changes and visual evidence are documented in `AUDIT.md`. The current full-print P6 halo was also checked at 100%: `out/audit/pr111-p6-3-final-print-native.png` (1269×1487, 600 dpi, 1-bit, unresized). This PDF check verifies technical output and lossless pixel preservation, not PDF/X certification.
