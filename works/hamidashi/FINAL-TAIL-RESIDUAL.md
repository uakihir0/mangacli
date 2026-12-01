# P2-2 automatic tail direction — final a722b86 review

## Observed current behaviour

Physical P2, panel `p2-2`, second balloon `p2-2-dialogue-2`:
「また枠から／はみ出してる！」. The short tail exits the lower-right of the
balloon and points down-right. The visible teacher's mouth is above-left.
This fails the requested speaker-directed tail criterion.

Final evidence:
The local exports are ignored/untracked, not committed Git blobs; the review
manifest fingerprints the files examined. Their attribution to a722b86 is the
requested baseline, not independently established Git byte identity.

- `out/print/manga-002.png`
- `out/editor-a722b86/panels/p2-2.png` (native 600 dpi, 1742 × 2138 px)
- `out/editor-a722b86/tiles/p2-2-1-0.png` and
  `out/editor-a722b86/tiles/p2-2-1-1.png` show the bottom-right tail.
- `out/hamidashi.pdf`, a722b86 page 2;
  `out/editor-a722b86/pdf/page-02.png`.
- `out/editor-a722b86/pages/physical-02.png` supplies page context.

## Authoring and competing explanation checks

`lettering.json` assigns both teacher lines to `teacher`. Canonical YAML
places the second balloon at [76%, 75%], `as: say`, `who: teacher`, with no
explicit tail direction, root, target or bend. Asset p2-2 has
`character: teacher`, `anchors.mouth: [443, 247]` and a measured face region
[380, 151, 126, 106] in the 886 × 1088 source.

The original `art/p2-2.png` was opened: that anchor is on the visible teacher's
mouth, and the source contains no balloon/tail. Thus neither a baked source tail
nor an obviously misplaced authored mouth explains the final pointer.
The tail is not a tile-edge clipping illusion: both lower tiles were opened.

Engine dispatch relevant to investigation:
`src/elements/balloon.ts:makeTails` resolves `who` through the panel's
reference registry; `applyTails` can change roots/bends for obstacle avoidance.
Those branches are investigation pointers, not an instrumented causal diagnosis:
the exact resolved runtime target and selected candidate in the a722b86 render
have NOT been captured. No particular internal branch is claimed as the cause.
This is an engine-facing residual requiring PE diagnosis, not a confirmed
internal root cause.

## Desired behaviour and acceptance

With the existing valid speaker and source-mouth metadata, the default short,
thin tail should visually point toward the teacher above-left (without covering
her face, crossing another balloon or cutting a frame). Automatic collision
avoidance must not silently reverse its speaker direction.

Acceptance: reproduce the unchanged p2-2 authoring in both web and native 600 dpi
print; inspect the whole panel and native lower-balloon crop, and demonstrate
that the second tail points toward the teacher while remaining short/thin and
clear of other ink. Confirm page 2 of the web PDF matches that intention.
If the placement is intrinsically unsatisfiable, report an actionable diagnostic
rather than silently drawing a misleading pointer.

No manuscript tail override, placement workaround or engine change is installed.
P2-2 remains HOLD pending PE disposition. The fresh book review is complete:
68 OK / 1 HOLD / 0 PENDING, without changing P2-2 authoring.
