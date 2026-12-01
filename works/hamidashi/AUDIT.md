# 『ハミダシ』監査 — PR #129 / c4468ff

**Final export review complete.** PR #129 is pulled with the manuscript preserved. Every panel has a native-web verdict below; P14-15 additionally passes the calibrated density gate, matched flat control and complete native 600 dpi edge review. No source-art change or engine workaround is installed. Fresh full-book print approval supersedes the in-progress notes below.

## Fresh final export acceptance

All 19 current web pages were opened at native web size; all 19 fresh print review sheets were opened, covering all 69 panels. Review sheets are downsampled presentations of the saved native panel crops, not claimed as 1:1 edge inspections. The separate native whole-edge proofs supply the 1:1 sky/silhouette checks. Tone, clean faces/iris distinctions, intentional hair blacks/inked highlights, silhouettes, paper highlights and lettering remain accepted: **69 OK / 0 HOLD / 0 PENDING**. The fresh P14-15 sky/Moon crop was also opened. P17's lamp/wires/burst and P10/P17 faces remain clean.

The default print completed in 2090.3 seconds with 20 fresh 600 dpi / 1-bit pages and zero warnings. PDF verification independently confirms manga-001..020 order, pixel identity against every PNG, 1-bit DeviceGray CCITT Group 4, and B5 + 3 mm bleed (4441×6213 pixels; 188.002333×263.017 mm). PDF size: 9,164,967 bytes. Evidence: `out/lettering-review/step5-print-result.txt`, `print-pdf-check.json`, `out/finish-authoring/pr129-print-pdf-verification.log`, `out/final-tone/inventory.json`, `out/final-tone/p*-print-review.png`, `out/final-tone/panels/`, and `out/final-tone/p14-15-sky-600dpi.png`.

Web overview and PDF are fresh: 19 entries in numerical reading order; P14–15 remains the 14th landscape PDF page. P6/P10/P17 boards were regenerated and opened. Historical measurements and in-progress statements below are superseded by this acceptance and the PR #129 table.

Current panel verdicts: **69 OK / 0 HOLD / 0 PENDING**. P14-15's former engine residual is resolved by PR #129. P1-1/P6-1/P6-3/P8-2/P13-1/P16-1/P17-1 whole visible edges were previously reviewed at native 600 dpi; all ten skies have fresh PR #129 native proofs. P9-3/P12-2 replacement probes pass native clip assertions and the density gate. Other panels have prior native-web approval, including lettering, faces/irises, hair, source detail and tone artifacts. Final fresh-book review remains in progress, not implied by these carried-forward verdicts.

Sky authoring follows source rooflines and excludes measured foreground silhouettes/Moons. P14-15's vortex keep-mask has an air-space hole and an independent monster-body mask. Two continuous native regional gradients meet at equal densities: a steeper visible-sky ramp and a gentler continuation to the source horizon. There is no extra art/tone layer. All measured skies now pass 45/25 ±3; all acceptance probes pass native image/panel-clip membership assertions.

The density gate is clear. Fresh print, web and archive outputs are being regenerated; do not substitute historical exports. Historical audits are preserved in `out/finish-authoring/AUDIT-pre-region-history.md`.

## PR #129 native 600 dpi calibration

| Assigned sky | Upper black | Lower black | Sampling gate |
|---|---:|---:|---|
| p1-1 | 45.160% | 27.229% | within ±3 points |
| p6-1 | 45.127% | 24.050% | within ±3 points |
| p6-3 | 44.999% | 27.363% | within ±3 points |
| p8-2 | 44.828% | 25.635% | within ±3 points |
| p9-3 | 42.454% | 25.765% | within ±3 points; replacement in-clip probes |
| p12-2 | 47.053% | 24.323% | within ±3 points; replacement in-clip probes |
| p13-1 | 46.006% | 23.843% | within ±3 points |
| p14-1 | 45.177% | 25.164% | within ±3 points |
| p16-1 | 44.812% | 25.154% | within ±3 points |
| p17-1 | 45.604% | 27.537% | within ±3 points |

Fresh native 600 dpi whole-edge proofs in this pass: P1-1/P6-1/P6-3/P8-2/P13-1/P16-1/P17-1, including density remeasurement (P6-3: 44.999% / 27.363%). All seven asset finish hashes match the current manuscript. Evidence: `out/finish-authoring/monster-edges/manifest-whole.json`, `whole-edge-manuscript.log`, `p*-whole-native-board-*.png` and `whole-edge-review-notes.md`. Every board was opened at full 1940×2000 size; the 960px native tiles are unresized. Across the seven complete visible silhouettes: black body/burst, source white rim/eyes/teeth/gloss/air spaces and fine ink retained; Moon edges where present have no added annulus; no spill, unwanted halo, mask seam or double-screen observed. P17-1's fixture, pole and wires remain intact without the former black glow ring. This is targeted whole-edge acceptance, not final print approval.

P9-3/P12-2 were freshly remeasured separately. Probe boxes in `art/finish-sky-samples.json` are source-space coordinates relative to each stated basis: P9-3 basis 818×1000, upper `[650,230,80,30]`, replacement lower `[650,490,30,20]`; P12-2 basis 1000×672, replacement upper `[235,125,20,15]`, lower `[580,255,20,12]`. All four pass native clip checks. P9-3 tone is `from: 0.62, to: 0.19`; P12-2 calibrated to `from: 0.76, to: 0.13`, retaining rampEnd 573. Both upper/lower pairs now pass 45/25 ±3. Evidence: `out/finish-authoring/monster-edges/manuscript-probes-result.json` and `manuscript-probes-b.log`. P14-15 retains the unchanged narrow-pass proof in `calibration-narrow-result.json`.

PR #129 fresh native evidence: `out/finish-authoring/monster-edges/pr129-calibrated-whole.log` and `manifest-whole.json`. P14-15 is calibrated to from 0.48 / to 0.205, rampEnd 2413. The final same-geometry flat 0.35 control prints **32.621% / 34.469%**, within ±3 of 35; `pr129-flat-final.log` and `manifest-flat-0.35.json`. All 18 P14-15 whole-native boards were opened at full size: the complete vortex/body silhouette, paper gloss/eye/flecks, Moon and source lines survive; sky grades continuously without the former belt, added Moon ring, rectangular seam, mask spill, unwanted halo or double-screen. See `FINISH-REGION-TONE-RESIDUAL.md` for historical failure and current acceptance evidence.

The PR #129 full web render is fresh. All 19 logical page PNGs were opened at their native web size, covering all 69 panels in numerical RTL story order, including the retained spread. The panel observations below were rechecked: face/iris detail, black crowns with inked highlights, monster/burst separation, paper gloss and lettering remain readable; no new rectangular artifacts or belt was found. P6/P10/P17 before/after boards were regenerated and opened. Final print verification and review evidence will be added after completion.

Current PR #129 checks: strict web and print-mono validation both exited 0 with `✔ no problems found` (zero errors/warnings; informational lettering notices remain). `test/manga-finish.test.ts`: 100 passed; typecheck exited 0. Logs: `out/finish-authoring/pr129-{validate-web,validate-print,tests,typecheck}.log`.

### Updated HOLD list and ownership

| Panel | Classification / remaining reason |
|---|---|
| None | All 69 panel verdicts are OK; final fresh-export review in progress. |

## 69-panel pre-audit — native web plus targeted native 600 dpi edges

| Panel | Verdict / observation | Evidence |
|---|---|---|
| p1-1 | OK — native 600 dpi whole edge approved: complete black silhouette/drips, white eye/teeth/gloss and Moon edge retained; no spill, halo, seam or double-screen; PR #129 45.160% / 27.229%. | [Native edge boards 1–10](out/finish-authoring/monster-edges/p1-1-whole-native-board-1.png) |
| p2-1 | OK — full-width adult-free classroom establishes ten students; black crowns/inked shine, clean faces and writing hands; caption clear. | [Native web page](out/web/manga-002.png) |
| p2-2 | OK — teacher's paper face/glasses and tied hair remain distinct; shout and lower oval clear the face, RTL order holds. | [Native web page](out/web/manga-002.png) |
| p2-3 | OK — Souma's crown/iris/headband retain detail; brush and knee read; round speech has clear face margin. | [Native web page](out/web/manga-002.png) |
| p2-4 | OK — foreground whisper pair and three background students retain measured faces/crowns; thin dashed whispers stay clear. | [Native web page](out/web/manga-002.png) |
| p3-1 | OK — Hiyori's crouch, bob highlights and eyes clean; short thin tail and tabletop spacing read. | [Native web page](out/web/manga-003.png) |
| p3-2 | OK — complete black spiky crown, white headband and iris; two overlapping speech lobes have no drawn connector. | [Native web page](out/web/manga-003.png) |
| p3-3 | OK — Hiyori foreground introduction keeps clear face and hand; name backdrop stays on paper below hands; cropped crown intentional. | [Native web page](out/web/manga-003.png) |
| p3-4 | OK — Souma turn retains black spikes and white highlights; monologue is legible with restrained backdrop. | [Native web page](out/web/manga-003.png) |
| p3-5 | OK — ink drip/paper closeup remains clean and ominous; vertical caption clear of the drip. | [Native web page](out/web/manga-003.png) |
| p4-1 | OK — riverside two-shot, grips and costume continuity read; both faces white, crowns black and highlights directional. | [Native web page](out/web/manga-004.png) |
| p4-2 | OK — pointing hand, poster portrait and Hiyori's eyes survive finish; balloon sits below gesture without face collision. | [Native web page](out/web/manga-004.png) |
| p4-3 | OK — questioning oval has thin short tail; Souma's crown, headband and eyes retain distinctions. | [Native web page](out/web/manga-004.png) |
| p4-4 | OK — folded arms/bag clear, bob remains black with controlled crown shine; long oval readable and face-clear. | [Native web page](out/web/manga-004.png) |
| p5-1 | OK — workshop establishing two-shot retains both faces/crowns and brush grip; upper oval clears the background girl. | [Native web page](out/web/manga-005.png) |
| p5-2 | OK — Gensai's beard/glasses/paper skin and child's crown stay distinct; two ovals keep RTL order and clear figures. | [Native web page](out/web/manga-005.png) |
| p5-3 | OK — source-intentional eye shadow retained, visible iris/headband clear; complete crown and hand/brush read. | [Native web page](out/web/manga-005.png) |
| p5-4 | OK — shoes, ink trail and drain closeup retains source detail; quiet dialogue and page-turn threat read. | [Native web page](out/web/manga-005.png) |
| p6-1 | OK — native 600 dpi whole edge approved: solid crown, sides, claws/drips and puddle; white eye/teeth/gloss and fine roof/pole ink retained; no spill, halo, seam or double-screen; PR #129 45.127% / 24.050%. | [Native edge boards 1–7](out/finish-authoring/monster-edges/p6-1-whole-native-board-1.png) |
| p6-2 | OK — falling girl's clean face, star pin, raised hand and white shirt retained; shout clears figure and frame. | [Native web page](out/web/manga-006.png) |
| p6-3 | OK — native 600 dpi whole edge approved: black body and full source white rim, eye/teeth/gloss, girl's paper skin and Moon retained; no spill, unwanted halo, seam or double-screen; 44.999% / 27.363%. | [Native edge boards 1–2](out/finish-authoring/monster-edges/p6-3-whole-native-board-1.png) |
| p7-1 | OK — shout hierarchy and open mouth read; headband/iris/paper face clean, complete spiky crown. | [Native web page](out/web/manga-007.png) |
| p7-2 | OK — source-traced crown trim removes the former angular cap; spikes/headband, paper face/irises, brush and katana-like grip remain clear in the refreshed native-web page. | [Native web page](out/web/manga-007.png) |
| p7-3 | OK — running diagonal, brush grips and trailing costume read; face/headband clear beneath deliberate crown crop; shout unobscured. | [Native web page](out/web/manga-007.png) |
| p7-4 | OK — full brush sweep and whole-word SFX, airborne pose and hands read; face white, hair black; no rectangular face patch. | [Native web page](out/web/manga-007.png) |
| p8-1 | OK — brush grip, diagonal brush and complete hair/headband read; thought dots legible and not an unintended stroke connector; white shirt clear. | [Native web page](out/web/manga-008.png) |
| p8-2 | OK — native 600 dpi whole edge approved: black silhouette to diagonal clip, white eye/teeth/gloss, Moon and crossing pole/wire ink retained; no spill, halo, seam or double-screen; PR #129 44.828% / 25.635%. | [Native edge boards 1–4](out/finish-authoring/monster-edges/p8-2-whole-native-board-1.png) |
| p8-3 | OK — repaired open jacket and white T-shirt survive; airborne recoil face/headband and outstretched arm clear; feet cropped; SFX readable. | [Native web page](out/web/manga-008.png) |
| p9-1 | OK — collision pose and both hands clear, full black crown; whole-word crash SFX outside face, motion leads down RTL. | [Native web page](out/web/manga-009.png) |
| p9-2 | OK — Souma kneeling face/iris and ink cheek clear; two wavy speech bodies readable and face-clear. | [Native web page](out/web/manga-009.png) |
| p9-3 | OK — prior native-web pre-audit retained; replacement lower probe and unchanged upper pass native clip checks; calibrated sky remeasures 42.454% / 25.765%, within 45/25 ±3. | [Native probe evidence](out/finish-authoring/monster-edges/manuscript-probes-result.json) |
| p9-4 | OK — closeup iris rings/reflections, tears and cheek retain distinct ink; two scalloped clouds readable without face collision. | [Native web page](out/web/manga-009.png) |
| p10-1 | OK — large Souma eye closeup retains iris rings and white reflections; cheek mark intentional; small !! isolated above. | [Native web page](out/web/manga-010.png) |
| p10-2 | OK — flashback grandfather/child faces and crowns distinct; writing hand and brush clear, reverse caption remains in correct reading order. | [Native web page](out/web/manga-010.png) |
| p10-3 | OK — grandfather's beard/glasses and child's black crown/glints survive, hand-on-head readable; no former rectangular protection artifact. | [Native web page](out/web/manga-010.png) |
| p10-4 | OK — Gensai closeup skin/beard white, glasses/wrinkles fine; speech clears face against white flashback frame and black ground. | [Native web page](out/web/manga-010.png) |
| p11-1 | OK — black flashback ground and white border retained; grandfather's paper face/beard, offered brush and fingers clear; paired speech reads RTL. | [Native web page](out/web/manga-011.png) |
| p11-2 | OK — present-day Souma retains iris and whole crown spikes against roof; inked palm and brush clear; restrained thought backdrop legible. | [Native web page](out/web/manga-011.png) |
| p11-3 | OK — dissolving Hiyori's face and black bob remain distinct; source fade/speckled outline retained, bag and floating skirt readable. | [Native web page](out/web/manga-011.png) |
| p11-4 | OK — trimmed Souma crown no longer protects an angular block of sky; spikes and headband remain black/white, iris reflections and raised hand read cleanly. | [Native web page](out/web/manga-011.png) |
| p12-1 | OK — source-traced Souma crown keeps intentional black without the former cap; irises, white face, both grips and full brush are clear in the large launch panel. | [Native web page](out/web/manga-012.png) |
| p12-2 | OK — prior native-web pre-audit retained; replacement upper and unchanged lower probe pass native clip checks; calibrated sky remeasures 47.053% / 24.323%, within 45/25 ±3. | [Native probe evidence](out/finish-authoring/monster-edges/manuscript-probes-result.json) |
| p12-3 | OK — sweep pose, brush grip and forward hand readable, face/headband clear; SFX safely outside figure. | [Native web page](out/web/manga-012.png) |
| p13-1 | OK — native 600 dpi whole edge approved: black head, sides, drips/puddle; paper eye/teeth/gloss, source burst/air spaces and fine wires retained; no spill, halo, seam or double-screen; PR #129 46.006% / 23.843%. | [Native edge boards 1–7](out/finish-authoring/monster-edges/p13-1-whole-native-board-1.png) |
| p13-2 | OK — brush slash closeup and white splatter retain source ink detail; whole-word impact SFX clear. | [Native web page](out/web/manga-013.png) |
| p13-3 | OK — Souma's iris, black crown/headband and white open mouth read; shaped shout clears face and frame. | [Native web page](out/web/manga-013.png) |
| p14-1 | OK — PR #129 native 600 dpi whole edge approved across all 18 boards: black vortex/body, paper eye/gloss/flecks and Moon retained; no belt, added Moon ring, seam, spill, halo or double-screen; 45.177% / 25.164%; matched flat 0.35: 32.621% / 34.469%. | [Native edge boards 1–18](out/finish-authoring/monster-edges/p14-1-whole-native-board-1.png) |
| p14-2 | OK — cracked monster eye insert retains white field, fracture branches and black ink drips, no blocked highlight. | [Native web page](out/web/manga-014-015.png) |
| p14-3 | OK — Hiyori's smiling paper face, star and black bob remain clear at native 2000px-wide spread size; inset edge/gutter clean. | [Native web page](out/web/manga-014-015.png) |
| p16-1 | OK — native 600 dpi whole edge approved: complete black head and clipped lower silhouette, paper eye/teeth/gloss and source white air spaces retained; no spill, unwanted halo, seam or double-screen; PR #129 44.812% / 25.154%. | [Native edge boards 1–5](out/finish-authoring/monster-edges/p16-1-whole-native-board-1.png) |
| p16-2 | OK — Souma's carry grip, recovering girl's white face/star, hair and dangling hand clear; shout sits to lower right, not on either head. | [Native web page](out/web/manga-016.png) |
| p16-3 | OK — resolved two-handed brush grip, paper face/iris and crown clear; reverse-name calligraphy and shout have separate reading roles. | [Native web page](out/web/manga-016.png) |
| p17-1 | OK — native 600 dpi whole edge approved: black burst/tendrils/splashes/puddle and white flecks, Moon, lamp outline/pole/fine wires retained; no black glow ring, spill, halo, seam or double-screen; PR #129 45.604% / 27.537%. | [Native edge boards 1–4](out/finish-authoring/monster-edges/p17-1-whole-native-board-1.png) |
| p17-2 | OK — trimmed crown removes the former black disc behind Souma; white source-following spike highlights, irises, headband and Hiyori's sleeping profile/bob read cleanly in the refreshed web page. | [Native web page](out/web/manga-017.png) |
| p17-3 | OK — smiling Souma retains iris highlights, paper face, black spikes/headband and brush grip; the short answering oval clears his profile. | [Native web page](out/web/manga-017.png) |
| p17-4 | OK — identification photo, hand and paper card are clear; fading name and disappearance caption read in the intended quiet order. | [Native web page](out/web/manga-017.png) |
| p18-1 | OK — full-width next-morning classroom retains six classmates, small paper faces/crowns, desks and brushes; clear reset caption and RTL pairing. | [Native web page](out/web/manga-018.png) |
| p18-2 | OK — incoming Souma's wave, brush, whole headband and short costume silhouette clear; greeting oval sits above the raised hand. | [Native web page](out/web/manga-018.png) |
| p18-3 | OK — whispering pair retain eyes and black crowns; right-to-left question and response clear both heads and doorway. | [Native web page](out/web/manga-018.png) |
| p18-4 | OK — teacher's glasses, tied black crown/inked shine, paper face and raised hand distinct; questioning oval clear at right. | [Native web page](out/web/manga-018.png) |
| p19-1 | OK — close Souma's paper face, irises and stained finger remain clean; the hesitant oval fits above his shoulder. | [Native web page](out/web/manga-019.png) |
| p19-2 | OK — profile spikes/headband and hand at the sill read; gray hair hatching follows source shine, not an angular background mask; thought backdrop restrained. | [Native web page](out/web/manga-019.png) |
| p19-3 | OK — Hiyori's bob/star, eyes and drawing hand clear; brush, ring study and tabletop remain distinct; thought bubble and hashira do not collide. | [Native web page](out/web/manga-019.png) |
| p19-4 | OK — remembered ソウマ reads as drawn lettering on clean paper; both hand grips and ink splash preserved. | [Native web page](out/web/manga-019.png) |
| p19-5 | OK — open tearful eyes, white tears, bob/star and tabletop fingers clear; gasp/callout and impact SFX separate from the face. | [Native web page](out/web/manga-019.png) |
| p20-1 | OK — turning Hiyori's bob and star read against the classroom; outfit/bag and clean face preserved, long oval clear of the head. | [Native web page](out/web/manga-020.png) |
| p20-2 | OK — close Hiyori's iris reflections, white cheeks and bob highlights remain distinct; restrained name call clears face. | [Native web page](out/web/manga-020.png) |
| p20-3 | OK — emotional Souma closeup keeps white tears/iris distinctions, ink stain, headband and black spiky crown; shout has face and frame clearance. | [Native web page](out/web/manga-020.png) |
| p20-4 | OK — riverside back two-shot preserves both crowns, brush, bag and rail; uniform tone separates from hair; end caption at lower right and open sky conclude cleanly. | [Native web page](out/web/manga-020.png) |
