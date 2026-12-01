# Regional finish control — original request and current residual

PR #127 merged as `c972d97` and supplies native `regionTones`; the original API request below is now historical. The manuscript has draft native sky assignments on ten monster/burst assets. Fresh same-engine web/600 dpi testing found a mixed-luminance P1 sky density inversion: the gray sky below the graded beta stays near 70%. See **FINISH-REGION-TONE-RESIDUAL.md** for the new blocking spec, measured native evidence and acceptance criteria. The book is not final and a final archive has not been rebuilt.

## Historical baseline: 6ccfb04 through 9865843

## Available native controls

`MangaFinish` in `src/schema/schema.ts` and `docs/05-elements-and-images.md` supports source-coordinate `keepBeta` and `paper` rectangles/polygons, global `tones`, and a global `betaTone` of 0.6–0.8 or `gradient`. There is no region-to-density assignment. Page tone layers are separate composition elements; they do not selectively retone a baked image's individual masses.

For this manuscript, native `keepBeta` protects monster/burst bodies against the existing approximately 70% unprotected sky. The native global `gradient` option was tried, but the P6-1 web proof showed a conspicuous horizontal transition between the graded beta and the independently quantized sky midtone. That trial was rejected, not installed. Independent regional tone assignment is unavailable, so only the requested `keepBeta` fallback is adopted; no source pixels, layered duplicates, or rendering workaround are used. P8 has three panels, not four; its monster is P8-2, so that is the asset treated for the P8-4 reference.

## Remaining capability request: independently authored region densities

**Example:** P6-1, `art/p6-1.png`. Before this manuscript pass the large creature and black night sky both received the same approximately 70% beta replacement, flattening figure and ground. The in-scope native fix is a source-traced monster `keepBeta` mask. Independent numeric densities for two non-kept masses are not supported. The sky remains at the native existing tone pending that capability, while the creature is visibly darker.

**Desired behavior:** optionally assign the sky an authored 30–50% or directional gradient tone and a second non-kept mass a different density, while retaining solid-black creature ink and paper-white highlights. Assignments should use existing source-coordinate named regions/polygons, respect crop/scale/spread transforms, and have explicit overlap precedence with `paper` and `keepBeta`.

**Acceptance criteria:**

- A single P6-1 asset can independently assign two non-kept masses distinct densities/gradients; no duplicate image layers, baked pixel edits, or opaque overpainting are needed.
- The monster remains black, its white gloss lines and eye/teeth remain white, and the sky cannot become a matching flat gray.
- At web and native 600 dpi, region edges follow the source silhouette without rectangle seams, halos, missing fine ink, or double screens.
- Existing finish configurations and face-paper / keepBeta precedence remain compatible; strict validation reports unknown or invalid region-density assignments rather than ignoring them.

No engine change or emulation of this missing arbitrary-region-density API is included here. The book currently uses the explicitly requested supported keepBeta fallback, with black-versus-gray separation. Hair and face HOLDs can be cleared independently, but monster skies are marked **waiting on region-tone PR**, not final. The final render must use the new regional control; the source archive is deferred until that pass. The rejected global-gradient seam has also been reported to the PE as a separate bug.
