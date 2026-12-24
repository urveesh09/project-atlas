# ADR-111: Landmarks modelled in Sculta, and drawing only what a view shows

Date: 2026-12-24. Status: accepted for the viewer.

## Evidence and cause

The owner asked for a large visual step using Sculta (formerly Forma), a lightweight modelling
engine, in place of Blender. After [ADR-110](ADR-110-city-models-round-4.md) the buildings were
detailed, but the ground between them was not. In the Vue demo the open paving inside packages
was bare, and each large park had the same rectangular pool. The three styles differed in their
buildings and hardly at all in the places between them.

ADR-110 had also spent graphics time: 7 to 17 % more in wide views and 13 to 40 % more at
street level on a GT 730. Anything added now had to pay for itself.

## Decision

### Sculta is a build tool and never ships

- `scripts/city-models/models/*.sculta` are ATLAS's own model scripts. `build.mjs` evaluates
  them in strict mode, which refuses an open or self-crossing mesh, and packs the triangles
  into `apps/web/src/city/landmarks/`.
- Sculta is GPL-3.0-or-later and ATLAS is MIT, so the engine is not a dependency, is not
  committed and is not in any image or package. Blender has the same place for the wall
  textures (ADR-103). Only the triangles of our own models ship.
- Version 0.4.6 was checked before use: the owner's copy has the integrity npm publishes, there
  are no dependencies or install scripts, and the WebAssembly module imports nothing, so it can
  reach neither files nor the network. `build.mjs` refuses an engine with another SHA-256.
- Two builds in a row give the same bytes.

### Landmarks

- **Modern:** a turning Ferris wheel, a glasshouse, a tiered fountain, a knot sculpture, a café.
- **Eastern:** a dragon coiled round a pillar, a bell pavilion, a moon gate, an incense burner,
  and a pair of guardian lions at each gate.
- **Western:** a dragon on a ruined tower, a windmill with turning sails, a fountain, abbey
  ruins, a market stall, a well.

They stand on ground the layout leaves free:

- **Parks.** The largest park gets the style's hero, the others its park pieces in turn, at
  the clearing where the paths cross.
- **Gardens** (new). Inside packages and directories, the largest free squares of paving get a
  landmark between four lawns with a tree at each corner: at most 40, spaced apart.
- **Gates.** Eastern gates get their lions.

`CityData.plots` now lists every plot of the layout, in every frame, so a garden is never on
ground that a file takes in another snapshot. The artifact and the layout are unchanged.

### What stays fixed

- Landmarks carry no data. They keep natural colours, cannot be picked and stay off every plot.
- Heights still mean code lines, so no landmark is taller than 5 units, the height of a source
  file of about 130 code lines. Buildings reach 14.
- Trees, paths, cars and parks draw the same random numbers as before. Trees that would stand
  in a landmark are removed afterwards, so the others keep their places.
- Low detail (`lite`) draws no landmarks.
- Each style's models are a separate download of 152 to 190 KB compressed. It starts after the
  city is on screen, and the city is complete without it.

### Draw only what a view shows

Every landmark and every tree used to be drawn in full in every view. The first measurement
with landmarks showed 7 to 16 % more GPU time. It also showed the trees: 37 to 59 %
of the opening view's triangles by style, in full detail, at a few pixels each.

`scatter.ts` now chooses, for each view, among the copies of a tree or landmark:

- off screen: not drawn;
- under 16 pixels to a unit of its own size (`CLOSE_SCALE`): a light model;
- nearer: the full model.

It judges each copy by its own distance, not the whole city by one zoom. A light tree keeps the
masses, colours and outline of the full one (to 0.08 units) in at most 150 triangles. The shadow
map is drawn once and kept, so the shadow pass still takes every copy.

## Verification

Windows 11, Node 24.22.1, NVIDIA GeForce GT 730, the bundled Vue demo (705 plots). "Before" is
the ADR-110 build.

Captures: [modern](../images/city-landmarks-modern.png),
[eastern](../images/city-landmarks-eastern.png), [western](../images/city-landmarks-western.png).

### Cost

Same method as ADR-110: both builds open side by side, alternating blocks, medians of 40 GPU
timer queries (quartiles within about 0.1 ms).

| Style | View | GPU ms, before → after | Change | Triangles, before → after | Draw calls |
|---|---|---|---|---|---|
| Modern | opening | 6.50 → 6.10 | −6 % | 512,472 → 332,477 | 39 → 45 |
| Modern | quarter | 11.44 → 10.96 | −4 % | 1,291,518 → 1,044,427 | 51 → 63 |
| Modern | side | 11.82 → 11.32 | −4 % | 1,291,518 → 1,068,633 | 51 → 63 |
| Modern | street | 11.13 → 10.38 | −7 % | 1,438,118 → 1,172,214 | 51 → 59 |
| Eastern | opening | 7.79 → 7.52 | −3 % | 840,558 → 679,742 | 44 → 49 |
| Eastern | quarter | 8.86 → 8.51 | −4 % | 911,982 → 690,805 | 47 → 58 |
| Eastern | side | 9.35 → 9.01 | −4 % | 911,982 → 711,752 | 47 → 59 |
| Eastern | street | 9.63 → 9.07 | −6 % | 1,409,984 → 1,171,402 | 47 → 56 |
| Western | opening | 7.85 → 7.32 | −7 % | 726,611 → 518,617 | 45 → 51 |
| Western | quarter | 9.08 → 8.51 | −6 % | 827,843 → 559,150 | 49 → 59 |
| Western | side | 9.59 → 9.00 | −6 % | 827,843 → 582,137 | 49 → 62 |
| Western | street | 8.92 → 8.16 | −9 % | 1,004,475 → 718,804 | 49 → 57 |

- The two other views measured (low and close) fall by 4 to 9 %. This earns back part of what
  ADR-110 spent, not all of it.
- Draw calls rise by 5 to 13 and stay far below the budget of 150.
- `bench-city.mjs` at 3,000 files, the largest size it draws in full detail: 95th percentile
  camera frame 16.8 ms, 46 draw calls (40 before), heap growth over 20 view changes 13.9 MiB
  (419.9 before, limit 8). At 10,000 files the viewer opens in low detail without landmarks,
  and every criterion passes: 16.8 ms, 27 draw calls, 2.9 MiB. Two runs per size, not the
  20 of an acceptance measurement, so the committed benchmark report is unchanged.
- Not measured: any other GPU, and the processor time of choosing copies while the camera moves.

### Faults found and fixed on the way

- The catalog's sizes came from the full model at rest. A new test failed on the windmill:
  thinning had moved a corner outwards, and sails sweep a circle. Sizes now cover everything
  that ships, through a whole turn.
- Asked for 15 % of its triangles, the engine refused some parts and they fell back to full
  detail, so a light model grew. The build now tries gentler shares in turn.
- A tree batch with no near copy had no colours yet, which would have switched the shared
  material between two programs in every frame. Batches now have colours from the start.

### A memory leak found by the benchmark

`bench-city.mjs` had not run since ADR-106 replaced the native dropdowns it drove. Its dropdown
steps are updated here. The first run then failed one criterion: the heap grew by 335 MiB over
20 changes between map and 3D, against a limit of 8 MiB.

- **It is older than this change.** Over nine changes the array buffers grew from about 17 MiB to
  151 MiB in the ADR-109 build, 157 MiB in the ADR-110 build and 166 MiB in this one.
- **Cause.** three.js's `OrbitControls` puts a key listener on the document, and removes it
  from whatever root its canvas has when disposed. React has detached the canvas by then, so
  the listener stayed and kept the whole closed city.
- **Fix.** The renderer tells the canvas its document before it disposes the controls. The same
  nine changes now leave the buffers at 18.7 MiB from first to last, and the heap levels off.
- **Test.** A viewer journey counts the document's key listeners over two rounds of opening and
  closing the city, in all three browsers. It fails without the fix.

Open points, not changed here:

- `bench-history-viewer.mjs` drives the old dropdowns too and needs the same update.
- `bench-city.mjs` still fails its 300- and 3,000-file rows on the exact count of one worker:
  the contact-shadow worker came later and makes two. The criterion is left as it was.
- The 3,000-file row also misses the 3-second limit from the last data chunk to the first 3D
  frame on this machine: 4.72 s in the ADR-110 build and 4.85 s in this one (two loads each).

### Tests

`city-architecture.test.ts` gains the placement rules (off every plot, inside one park or one
district, clear of nested districts, trees and each other, under the height limit), the models
against their published sizes, light trees against full ones, and the choice of copies with its
shadow pass. No earlier assertion was changed. Results of the full checks are recorded in
[implementation status](../implementation-status.md).
