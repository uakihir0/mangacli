# ハミダシ — Step 2 panel-art handoff

## Delivery status

All 69 storyboard panels have selected monochrome assets and are placed in `manga.yaml`. The art-only web rough and overview are complete. This is a reviewable rough, **not a production-art approval**: remaining source-art weaknesses are listed below. No lettering has been added.

No mangacli implementation, documentation, tests, schemas, or sample tooling was edited. Repository status remains `?? works/`.

## Files

- `manga.yaml`: B5, 3 mm bleed, mono, 2.5 mm column / 5 mm row gutters, right binding and RTL reading, P1 left; 19 entries / 20 physical pages. Entry 14 is the P14–15 spread with a full-bleed image and two lower-left insets. Bottom-outer page numbers use the default print-only visibility, so they are not drawn in this web rough.
- `chars/hiyori.png`, `chars/hiyori-face.png`: age-free rewording succeeded; selected additional Hiyori candidate 2.
- `chars/teacher.png`, `chars/teacher-face.png`: selected teacher candidate 3.
- `chars/hiyori-contact.png`, `chars/teacher-contact.png`: character contact sheets.
- `chars/nagui-face.png`: extra tight monster reference used in the second rework round.
- `fonts/YujiBoku-Regular.ttf`, `fonts/OFL.txt`: downloaded from Google Fonts `ofl/yujiboku/`.
- `art/prompts.json`: canonical record of the latest attempted prompt for each of the 69 IDs; common style/full-bleed style, all six character descriptions, refs, fixed locations and balloon-space instructions. All requested generation sizes are multiples of 64 and between 1.3 and 2 MP. Souma's cheek side is not specified.
- `art/<panel-id>.png`: 69 selected assets, converted to grayscale without changing originals.
- `art/selections.json`: exact selected-source paths, including seven editorial derivatives.
- `art/editorial-crops.json`: source paths, normalized crop rectangles and reasons. Cropping only, no painting or inpainting. Originals retained. These crops remove generated captions, repeated portraits or extraneous scenery; the cracked-eye crop is notably low resolution.
- `art/cand/`: original two-candidate batch, `round1/`, `round2/`, and `editorial/` derivatives. Each generation spec remains with its batch; round-specific `previous.json` records are retained.
- `art/contacts/<id>.png`: initial per-panel pair contacts. `round1-<id>.png` / `round2-<id>.png` cover successful rework pairs. Page boards and `editorial-crops.png` are in the same directory. P3-5 round two has no contact because both candidates failed twice.
- `out/layout.txt`: inspected skeleton geometry used for generation dimensions.
- `out/layout-final.txt`: inspected final geometry.
- `out/rough/manga-001.png` through `manga-020.png`, with `manga-014-015.png` as one joined spread: 19 render files.
- `out/rough/overview.png`: all 19 entries in numerical reading order, joined spread kept together.

## Generation accounting

| Batch | Panels | Successful images |
|---|---:|---:|
| Initial, including four pilot images | 69 | 138 |
| Extra round 1 | 40 | 80 |
| Extra round 2 | 21 | 40 |
| Total panel candidates | | **258** |

The two missing second-round candidates are P3-5. Both were retried once without further prompt changes, then left failed. That panel uses an editorial crop of round-one candidate 1. No panel received more than two extra creative rounds.

**Step 2 panel-art jobs: 266 attempts, 258 successful, 8 failed attempts; queue 0, running 0.** There were also six successful Hiyori/teacher sheet jobs. Seven editorial crops are derivatives, not generation jobs.

Failures:

- P3-5 round two: `project failed`, four failed attempts total (two candidates, each retried once), after progress reached 100%. No more specific rejection explanation was supplied.
- P6-1 round two: `This operation was aborted`, two failed attempts; both subsequently succeeded.
- P6-3 round two: `This upload is busy. Try again shortly.`, two failed attempts; both subsequently succeeded.
- No explicit safety-rewording rejection message occurred during Step 2. The daemon log additionally contains six Hiyori rejections from Step 1; those are not included in Step 2 totals. The opaque P3-5 failures cannot be classified more specifically from the supplied error.

One daemon remains running: shell `0c0d9e`, wrapper PID `10724`, Node PID `10731`. No second daemon was started. Credentials remain environment-bound. Log: `sample/gen/log.txt`.

## Remaining weak panels / continuity notes

These are source-art issues, not claims of renderer bugs. Some became clearer in the composed sequence. The strongest available candidates were kept rather than silently treating them as approved.

| Panel(s) | Remaining issue |
|---|---|
| P1-1 | Overhead pose now reads correctly, but the headband/cheek mark are not clear; monster is mainly an enormous looming head. |
| P3-5 | Ink/paper detail is readable after cropping, but still not a true extreme macro; writing hand and classroom remain. Round two failed twice per candidate. |
| P6-1 | Nagui is on-model; tiny Hiyori is less consistent in apparent age and hairclip detail. |
| P6-3 | Selected original preserves one-eyed Nagui and Hiyori's uniform and suspended pose, but retains a conspicuous upper-right white rectangle. Reworks changed the monster to two eyes and changed Hiyori's costume, so they were rejected. |
| P7-2–4, P8-2, P11-4, P12-3 | Large white scenery/sky regions can read as unwanted rectangular artifacts. P7-2/4 and P11-4 also have brush/shaft continuity weaknesses. These selections prioritize action and identity; not all these early accepted panels received reworks. |
| P8-1 | Small-stroke action improved, but expression remains too cheerful for the anxious beat. |
| P8-3, P9-1–2 | Impact/injury now reads, but Souma loses the black jacket and the brush scale/design changes. P9-2 is less distressed than intended. |
| P9-3 | Suspension and dissolving legs read, but Hiyori smiles and Nagui becomes an eye-dominated abstraction. |
| P10-1 | Shock reads, but framing includes the whole face, not eyes only. |
| P10-4 | Tight editorial close-up excludes duplicate figure; wide panel cover crop emphasizes eyes/nose and clips much of the beard. |
| P11-2 | Most important unresolved plot-detail weakness: ink/palm interaction reads ambiguously, Souma is off-model without the headband, brush is too ordinary, and hand ownership is not clean. Cropping removes the generated balloon but does not fix anatomy or the transfer direction. |
| P12-2 | Tentacle attack is clear after cropping the generated caption away; Nagui's body is too small/cartoonish and the location loses residential detail. |
| P13-1 | Correct overhead leap, but a residual shaft/prop behind Souma remains. |
| P13-3 | Strong roar after cropping, but face proportions and ink marks drift from the reference. |
| P14-2 | Correct cracked single eye, but the editorial crop is only about 324×326 source pixels. Suitable for this rough inset, not certified for print. |
| P16-1 | Split is clear, but Nagui becomes a smaller, angular cartoon creature rather than the hunched ink mass. |
| P16-3 | Brush flick and paper return are clear; jacket disappears again and fingers remain imperfect. |
| P17-1 | Exploding ink reads, but too much intact monster silhouette remains. |
| P17-2 | Good kneeling rescue tableau; brush appears both behind Souma and on the ground. |
| P18-2–3 | Entry/gaze sequence is readable, but classroom footwear and apparent time-of-day details drift; faint incidental chalk marks remain. |
| P19-5 | Tears and sudden rise read, but no clearly tipping chair. |
| P20-4 | Bodies face away, but Souma turns his face unnaturally far back toward the reader rather than remaining fully rear-view. |

The moon, wall textures, collar colors, skirt lengths and brush design vary between generated shots. Faces are generally more stable than props and body poses. Lettering will need panel-specific placement rather than assuming every requested upper-right area is usable.

## Review and checks

Visually inspected all initial pairs, all successful rework pairs, the editorial crop sheet, every rendered page in numerical reading order, and the overview. The spread's inset panels stay on the left half; principal faces are away from the fold. Output images themselves are the review evidence listed above.

Final commands:

```sh
export PATH=/home/ubuntu/.nvm/versions/node/v24.22.3/bin:$PATH
node works/hamidashi/finalize-art.mjs
npm run dev -- validate works/hamidashi/manga.yaml
npm run dev -- inspect works/hamidashi/manga.yaml --layout > works/hamidashi/out/layout-final.txt
npm run dev -- render works/hamidashi/manga.yaml -p web -o works/hamidashi/out/rough
node works/hamidashi/overview.mjs
```

Recorded output:

```text
Placed 69 selected monochrome images across 19 entries / 20 physical pages
✔ no problems found
✔ wrote 19 file(s) to works/hamidashi/out/rough/ in 10.6s
Overview: 19 entries in numerical reading order, P14-15 kept together
PASS: 69 selected assets; 69 prompt entries at 1.3–2 MP / multiples of 64; no placeholders
PASS: 19 entries / 20 physical pages; entry 14 is spread; right binding; P1 left; no parity warning
PASS: character sheets/crops, OFL font/license, 19 rendered entries and overview present
```

No print-profile render, effective-ppi approval, lettering review, or software test suite was run in Step 2. This handoff changes project art/content only.

## Tooling observations (not fixed)

- Sogni can report 100% and then only `project failed`; P3-5 gives no actionable reason. Aborted/busy context uploads required explicit re-enqueueing; daemon does not automatically retry these errors.
- Full character descriptions repeatedly override scene-specific expressions and props: Souma stays cheerful and carries a shoulder brush even when injured or painting. Face-only refs helped some poses but did not reliably solve it. Removing descriptions improved action while hurting clothes/identity.
- Plain generation sometimes literalizes style/constraint wording: P10 reworks drew `Weekly Shonen Jump` signs; P14-2 drew `ONE`; P17-1 drew `EXPLODE`. Those rejected source images remain in candidates.
- Asking for balloon space often produces white rectangles; even the explicit negative wording did not reliably prevent them. Several editorial crops were required.
- No mangacli rendering failure was observed on the final project. Cover cropping is intentional, but it can make a salvage crop much tighter than its raw contact preview (P10-4). A crop-aware candidate-review helper would reduce surprises.
- Web hides page numbers by default (`show: print`); this is documented behavior, not a bug. Overview labels are added by the project helper, not lettering in the manga.

## Project helpers

`build-project.mjs` creates the original placeholder skeleton and panel data; **do not rerun it on the placed YAML without intending to rebuild**. `build-prompts.mjs` likewise rebuilds initial prompts and would overwrite the reworded canonical prompt record. Use `regenerate.mjs`, `review-art.mjs --round N`, `crop-art.mjs`, `finalize-art.mjs`, and `overview.mjs` for the recorded later stages.
