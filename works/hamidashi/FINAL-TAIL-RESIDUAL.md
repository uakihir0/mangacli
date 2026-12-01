# P2-2 automatic tail — resolved by PR #130

The earlier a722b86 review misidentified the lower-right background diagonal
as the automatic tail. That diagnosis was incorrect. The actual tail already
aimed above-left toward the teacher mouth, but grazed the outline with only
~1.7 mm visible protrusion (PE measurement).

PR #130, engine `6b4d7ad`, makes it clearly visible without YAML, lettering,
anchor, source-art or placement changes. The source mouth remains [443,247].
Native manual measurement: ~3.4 mm (±0.3 mm). Web and native crops show a thin,
mouth-directed tail clear of face, neighbouring balloon and frame.

Evidence:
- `out/print/manga-002.png`, `out/editor-pr130/panels/p2-2.png`.
- Unresized detail: `out/editor-a722b86/pr130-tail-p2-2.png`.
- New `out/hamidashi.pdf` p2, `out/editor-pr130/pdf/page-02.png`.
- Output hashes: `out/editor-pr130/manifest.json`.

No tail override, authoring workaround or engine edit installed.
P6-3 and both P18-3 pointers also pass. Audit: 69 OK / 0 HOLD / 0 PENDING.
