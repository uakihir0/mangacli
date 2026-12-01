# Character design / environment handoff

## Environment

From the repository root:

```sh
source /home/ubuntu/.nvm/nvm.sh
nvm install 24
nvm use 24
npm --prefix sample/tools ci
npm run dev -- render sample/manga.yaml -p web -o /tmp/smoke
```

Node v24.22.3 was already installed. Dependency installation reported zero vulnerabilities.
The smoke render wrote four pages with three existing sample warnings: one
BALLOON_NO_SPACE and two TEXT_OUTSIDE_SAFE_AREA. No mangacli source or sample
tooling was changed.

Daemon shell: `0c0d9e`; wrapper PID 10724, Node PID 10731 at handoff.
The wrapper has Node 24 on PATH and environment-bound Sogni credentials.
Keep this daemon running; do not launch a second connection. Log:
`sample/gen/log.txt`. The queue, running, done, and failed folders are under
`sample/gen/` as required by the existing tools.

## Selections

All paths below are relative to this directory.

| Character | Pick | Original | Contact sheet | Face crop |
| --- | --- | --- | --- | --- |
| Souma | chars/souma.png | chars/souma.1.png | chars/souma-contact.png | chars/souma-face.png |
| Gensai | chars/gensai.png | chars/gensai.2.png | chars/gensai-contact.png | chars/gensai-face.png |
| Nagui | chars/nagui.png | chars/nagui.3.png | chars/nagui-contact.png | not applicable |
| Hiyori | **blocked** | no output | no output | no output |

All three contact sheets and both human crops were visually inspected. Picks
are unmodified copies, without lettering. Souma 1 avoids the multiple brush
tips in candidates 2 and 3; Gensai 2 has a complete small figure and useful
face close-up; Nagui 3 has the clearest hunched silhouette, visible mouth,
one eye, and paper scraps.

These are provisional references, not perfectly compliant design sheets:
Souma is waist-up rather than full-body, his smudge is on his anatomical
left cheek rather than right, and the brush is thinner than requested.
Gensai's garment reads as a robe rather than samue trousers.
Nagui 3 lacks a separate face close-up and has a black pupil within its
white eye. These should be explicit continuity decisions before page art.

Hiyori's exact requested prompt failed for all three candidates, then failed
again on one retry of the same three. The service message was:

> Sorry, we couldn't create this one. Please reword your prompt and try again. Nothing was charged.

The service did not provide a reason. No further retries or prompt changes
were attempted. The original requested prompt remains in `chars/spec.json`.
The other nine original character jobs completed. Their model is the exact
sample spec model, `qwen_image_2512_8bit`, not lightning.

## Reference consistency test

Spec: `chars/ref-test.json`; both jobs use the exact same requested prompt
and dimensions, 1024 x 1280.

- `chars/souma-ref-test.png`: `qwen_image_edit_2511_lightning_8bit`, context
  `chars/souma.png`; completed in 35 seconds.
- `chars/souma-plain-test.png`: `qwen_image_2512_lightning`, no context;
  completed in 19 seconds.

Visually inspected both images. The context edit preserves the spiky hair,
headband and tails, cheek smudge, open black uniform, white shirt, rope,
and large brush while changing the scene to a running pose on a night
street. The plain generation is a generic younger-looking boy in a T-shirt
and shorts, without the signature accessories. Context editing works well
in this one comparison, but also inherits the reference's wrong-cheek
smudge. This is not a multi-panel reliability test.

## Reproduction scripts

`chars/contact-sheets.mjs` uses sharp to generate labeled contact sheets;
pass character IDs to generate only those available. Running with no IDs
requires all four characters (Hiyori is currently missing).
`chars/select.mjs` copies the selected originals and extracts face crops.
Run either with Node 24 from the repository root. Both use the repository's
existing sharp dependency.

## Tooling observations (not fixed)

- Sogni's Hiyori rejection is opaque; the log has no discriminating reason.
- Some character jobs took several minutes. Souma 1 reached 100% at
  10:07:18 and only logged a saved file at 10:10:26; the existing recovery
  code eventually retrieved it without regeneration.
- Three candidates from identical prompts were visually very similar.
- The sample renderer emits layout warnings on its own sample document.
- Only `works/hamidashi/` is new in git status; generated queue/log state
  under sample/gen is ignored. No tests were needed for unchanged library
  code; the requested render smoke check was run once.
