# ADR-110: City models, round 4: a modelling kit, shaped parts and roofs, detail by distance

Date: 2026-12-24. Status: accepted for the viewer.

## Evidence and cause

The owner asked for the current 3D models to be checked and improved. Every model was put in
a line-up (each archetype at three heights, each part, roof and prop, in all three styles) and
compared with the demo city at street level. The walls, windows, cars and trees had been
renewed by ADR-102 to ADR-107; the shapes around them had not:

- accent parts were boxes, prisms and cones from three.js: eaves without thickness or ridges,
  battlements as plain teeth, chimneys as posts, rooftop plant as grey blocks;
- every source roof was the same four-sided pyramid, also on round and octagonal towers, where
  its corners hung over the wall;
- entrances, balconies, buttresses and columns existed only as paint in the facade shader;
- town walls, gates, lamps, boats, harbour depots and the distant castles and shrines were a
  few boxes each, and one hull served three styles;
- town walls ended short of, or poked through, their corner towers;
- road marks broke into speckle near the camera. The mark's kind is constant over a mark but
  arrives interpolated (3.9999 for 4), so neighbouring pixels disagreed about its axis.

## Decision

### Modelling kit

`sculpt.ts` holds `Sculpt`, a small builder for low-poly models: turned and lofted profiles,
boxes, bars, posts, gables and arches, in frames that can be moved, turned and stretched. Each
vertex carries its colour and two flags: `atlasPaint` (takes the building's colour) and
`atlasTiled` (takes roof tiles or ribs). One material can then draw a slate cap, a glass pane
and a lens-coloured wall on one part. Models are still built in TypeScript at run time; there
is no new asset, dependency or download.

Builders moved out of `architecture.ts`: accent parts to `parts.ts`, role roofs to `roofs.ts`,
street and harbour props to `props.ts`.

### Shapes

- **New parts:** `piers`, `spine`, `crown`, `balcony` and `canopy` (modern); `colonnade`
  (eastern); `buttress`, `oriel` and `porch` (western).
- **Remodelled parts:** eaves are concave, with a soffit, a fascia and hip ridges ending in
  upturned horns; battlements have a corbel course and coping; platforms and terraces have
  moulded profiles, a balustrade and stairs; turrets, pinnacles, chimneys and rooftop plant
  have caps, crockets, pots and fans.
- **Source roofs** are a glazed lantern (modern), a concave pavilion roof (eastern) or a slate
  spire with dormers (western). Each follows the plan of the tower below it: four, eight or
  twelve sides.
- **Props:** town walls have a plinth and coping (eastern ones with glazed ribs), and meet
  inside their corner towers; gates, corner towers, bridges, lotus, lamps and depots are
  remodelled; boats are a sloop, a junk or a cog by style, with painted sails.
- **Distance:** castles, shrines and floating islands on the horizon are modelled. The random
  sequence that places them is unchanged, so no land moves.
- **Balconies** line up with the storeys the facade shader draws: both take the bay size from
  `WINDOW_CELL`. The shader stops painting balconies on a building that has modelled ones.
- **Road marks** round the interpolated kind.

### What stays fixed

The encodings are untouched. Unit tests cover the roof shapes, the cross and the reach:

- height is code lines, with the wall top where it was;
- a building has one lens colour, and accents are shades of it. Stone, slate, metal, glass and
  timber keep their own colour, on bases, caps, plant and openings;
- the roof's shape says the file's role. Source is the only roof that comes to a point over a
  tower, test is a flat hexagon, declaration a thin slab, asset an eight-sided cone, and
  config and opaque small square decks;
- only a thin mast passes the missing-value cross;
- every part stays within 0.7 of its plot's centre, so neighbours never touch.

### Detail by distance and size

- Up to 1,600 files (`FINE_PLOTS`), a city on a full-detail device builds the fine models and
  the nine new kinds of part. Larger cities build the light model of each remaining part.
  Low detail also keeps the light models.
- The nine new kinds draw from 5 rendered pixels per world unit (`FINE_SCALE`).
- Below 16 pixels per unit (`CLOSE_SCALE`), every part draws its light model, whose
  outline and height match the fine one's to within 0.12 of the part's size. Both models share one instance buffer, so the change costs no draw call.
  This was added after the first measurement showed more GPU time in the wide city views,
  where the fine models are too small to see.

## Verification

Windows 11, Node 24.22.1, NVIDIA GeForce GT 730 (a 2014 entry-level card), on the bundled Vue
demo (705 plots, 702 buildings). "Before" is the ADR-109 build.

Captures: [before (left) and after (right)](../images/city-models-before-after.png),
[modern](../images/city-models-modern.png), [eastern](../images/city-models-eastern.png),
[western](../images/city-models-western.png).

### Cost

Both builds were open side by side and drawn in alternating blocks; each figure is the median
of 40 GPU timer queries at 1192×540 (quartiles within about 0.1 ms).

| Style | View | GPU ms, before → after | Change | Triangles, before → after | Draw calls |
|---|---|---|---|---|---|
| Modern | opening | 6.33 → 6.77 | +7 % | 410,062 → 512,472 | 36 → 39 |
| Modern | quarter | 10.59 → 11.73 | +11 % | 1,038,256 → 1,291,518 | 42 → 51 |
| Modern | side | 10.94 → 12.07 | +10 % | 1,038,256 → 1,291,518 | 42 → 51 |
| Modern | street | 9.94 → 11.31 | +14 % | 1,038,256 → 1,438,118 | 42 → 51 |
| Eastern | opening | 7.14 → 8.06 | +13 % | 611,742 → 840,558 | 43 → 44 |
| Eastern | quarter | 8.04 → 9.00 | +12 % | 611,742 → 911,982 | 43 → 47 |
| Eastern | side | 8.11 → 9.36 | +15 % | 611,742 → 911,982 | 43 → 47 |
| Eastern | street | 6.88 → 9.65 | +40 % | 611,742 → 1,409,984 | 43 → 47 |
| Western | opening | 7.22 → 7.86 | +9 % | 587,268 → 726,611 | 44 → 45 |
| Western | quarter | 7.84 → 9.09 | +16 % | 587,268 → 827,843 | 44 → 49 |
| Western | side | 8.26 → 9.59 | +16 % | 587,268 → 827,843 | 44 → 49 |
| Western | street | 7.25 → 8.93 | +23 % | 587,268 → 1,004,475 | 44 → 49 |

- Every view holds the 16.7 ms display cap (95th percentile at most 16.8 ms), before and after.
- **The price on a weak GPU is sharpness.** When the city is expanded, the viewer lowers its
  resolution to stay inside its 11 ms GPU budget, and it now lowers it further. Expanded to
  1508×830 at street level, the pixel ratio goes from 0.834 to 0.776 (modern), 0.950 to 0.833
  (eastern) and 0.923 to 0.843 (western), 7 to 12 % less per side. The budget is unchanged. At
  the normal card size the ratio stays 1.
- The viewer's own GPU figure (`gpuMsPerMegapixel`) is a slowly decaying peak of a few samples.
  It protects the frame rate but is too noisy to compare builds: the same old build read 19.9
  and 25.2 in two runs. The table uses the paired medians instead.
- Not measured: a repository over 1,600 files on this card, and any other GPU.

### Faults found and fixed on the way

- Bars in the new kit were wound inwards. A unit test now checks the winding of every primitive.
- The colonnade's brackets reached 1.02 of the allowed outline; the existing outline test
  failed, and the columns moved in.
- The manor's roof dipped under its wall top and let the wall show through; found by the new
  roof test, and fixed by fitting the roof to the wall.
- Thin level ledges on the eastern plinth broke into bright dots at street level; the profile
  is now sloped.

### Tests

`city-architecture.test.ts` gains six tests: the kit's winding and attributes, each role's
roof shape and its clearance of the missing-value cross, roofs covering the wall top, balconies
matching the shader's storeys, and light models matching the fine ones in outline and height.
No earlier assertion was loosened. Results of the full checks are recorded in
[implementation status](../implementation-status.md).
