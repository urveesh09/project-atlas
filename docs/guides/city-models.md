# City model guide

The public viewer is at [urveesh09.github.io/project-atlas](https://urveesh09.github.io/project-atlas/).
It opens a bundled Vue analysis and can read local artifacts through the browser.
GitHub Pages serves the latest published demo build. The release process explains
how a new build is published. [Demo deployment](../release/release-process.md#demo-site)

ATLAS builds its city models in TypeScript at runtime with Three.js. The building
catalog, shared mesh builders, and shaders are the source files for visual changes.
The models are drawn with a small sculpting kit ([ADR-110](../adr/ADR-110-city-models-round-4.md)).
Landmarks are modelled in Sculta ahead of time ([ADR-111](../adr/ADR-111-sculpted-landmarks.md)).
For setup and other parts of the software, see [Start here](../START_HERE.md).

## Building catalog

Open [themes.ts](../../apps/web/src/city/themes.ts), find the style under `THEMES`,
and search for the model name below in its `archetypes` array. Names also appear
in each style's `families` and `low` model pools. A model's array position can
change independently of those references.

### Modern city

Theme key `modern`. [Example view](../images/city-models-modern.png)

| Model name | Shape |
|---|---|
| `block` | Square block with corner pilasters, an open crown, a canopied entrance and rooftop equipment |
| `slab` | Rectangular block with rows of balconies, a canopied entrance and rooftop equipment |
| `setback` | Three pilastered tiers that narrow toward the top |
| `podium` | Octagonal shaft with an open crown on a square podium |
| `rotunda` | Gently tapered twelve-sided shaft with service-floor bands |
| `tapered` | Four-sided shaft with a narrower top and an open crown |
| `cornice` | Pilastered tower with a projecting cornice near the roof |
| `stepped` | Two-tier low block with a narrower upper tier |
| `glass-tower` | Banded tower with a wider base, an open crown and rooftop equipment |
| `deco` | Art deco shaft stepping back three times, with a stepped spine up each face |
| `octagon` | Tapered octagonal shaft with an open crown on a low podium |
| `split-slab` | Slab with balconies, shallower upper floors and rooftop equipment |

Low pool uses `block`, `slab` and `stepped`.

### Eastern fantasy

Theme key `eastern`. [Example view](../images/city-models-eastern.png)

| Model name | Shape |
|---|---|
| `pagoda` | Tapered square body with repeated eaves over a colonnade on a plinth |
| `octagonal-pagoda` | Tapered octagonal body with repeated eaves over a colonnade |
| `palace-hall` | Rectangular colonnaded hall on a tiered terrace |
| `tower-pavilion` | Twelve-sided tower in two stages with a colonnade |
| `gate-tower` | Narrow upper tier over a broad arcaded base |
| `hall` | Low rectangular colonnaded hall on a terrace |
| `pavilion` | Low octagonal colonnaded pavilion on a plinth |
| `tiered-hall` | Two halls with different footprints stacked on a terrace |
| `pavilion-hall` | Octagonal hall with widely spaced eaves on a terrace |

Low pool uses `hall` and `pavilion`.

### Western fantasy

Theme key `western`. [Example view](../images/city-models-western.png)

| Model name | Shape |
|---|---|
| `keep` | Square keep with corner pilasters, bands and battlements |
| `round-tower` | Twelve-sided tower with bands and battlements |
| `timber-house` | Jettied house with wider upper storeys, bay windows, a porch and chimneys |
| `wizard-tower` | Tapered tower with projecting bands, a wider top stage and a porch |
| `chapel` | Rectangular arcaded nave with stepped buttresses and corner pinnacles |
| `guild-hall` | Two-tier hall with an arcade, bay windows and battlements |
| `cottage` | Low rectangular cottage with a porch and chimneys |
| `turret` | Low octagonal turret with battlements |
| `fortress` | Sloped base, square keep and four corner turrets |
| `manor` | Broad mansion with bands, bay windows, a porch and four chimneys |
| `bell-tower` | Three buttressed, set-back stages with corner pinnacles |

Low pool uses `cottage` and `turret`.

### Landmarks

Landmarks stand in parks, on open paving and beside gates. They carry no data.
Views: [modern](../images/city-landmarks-modern.png),
[eastern](../images/city-landmarks-eastern.png), [western](../images/city-landmarks-western.png)

| Style | Largest park | Other parks | Plaza gardens | Gates |
|---|---|---|---|---|
| Modern | `ferris-wheel` (turns) | `glasshouse`, `fountain`, `sculpture`, `cafe` | `fountain`, `cafe`, `sculpture` | none |
| Eastern | `dragon-pillar` | `bell-pavilion`, `moon-gate`, `incense-burner` | `incense-burner`, `bell-pavilion` | a pair of `guardian-lion` |
| Western | `dragon-roost` | `windmill` (turns), `fountain`, `ruin`, `well` | `market-stall`, `fountain`, `well` | none |

## Where to change each part

| What to change | Where to start |
|---|---|
| Building silhouette, taper, half-width or depth | The model's `tiers` in [themes.ts](../../apps/web/src/city/themes.ts). `box` defines a four-sided tier. `ring` defines an eight- or twelve-sided tier. `archetypeGeometry` and `prism` build the meshes in [architecture.ts](../../apps/web/src/city/architecture.ts). |
| Which models and windows a district uses | The paired `models` and `windows` lists under each entry in `families` or in `low` in [themes.ts](../../apps/web/src/city/themes.ts). `districtFamily` and `buildingStyle` select them in [architecture.ts](../../apps/web/src/city/architecture.ts). |
| The modelling kit | `Sculpt` in [sculpt.ts](../../apps/web/src/city/sculpt.ts): `turned` and `loft` for profiles, `box`, `bar`, `post`, `gable` and `arch`, and `at` or `scaled` to move a frame. A tone says how a face is coloured: `lens` takes the building's colour, `shade` and `fixed` keep their own, `tiled` takes roof tiles or ribs. |
| Eaves, bands, battlements, piers, buttresses, colonnades, balconies, crowns, entrances, bay windows, turrets, pinnacles, chimneys, equipment, platforms and terraces | The model's `parts` in [themes.ts](../../apps/web/src/city/themes.ts), `partGeometry` and its builders in [parts.ts](../../apps/web/src/city/parts.ts), and `storeyParts`, `PART_HEIGHT`, `PART_SHADE` and `CORNER_FIT` in [renderer.ts](../../apps/web/src/city/renderer.ts). `PART_REACH` in [parts.ts](../../apps/web/src/city/parts.ts) says how far a part stands off its wall. |
| Detail by distance and city size | Every part has a fine and a light model (`partGeometry(kind, sides, fine)`). `FINE_PLOTS` in [parts.ts](../../apps/web/src/city/parts.ts) is the largest city that builds the fine ones and the parts in `FINE_PARTS`. `CLOSE_SCALE` in [renderer.ts](../../apps/web/src/city/renderer.ts) is the zoom from which fine models draw, and `FINE_SCALE` the zoom from which `FINE_PARTS` draw at all. Keep both models of a part to one outline and height, so nothing jumps as they change. |
| Roof shapes and fitting | `sourceRoofGeometry` and `roleRoofGeometry` in [roofs.ts](../../apps/web/src/city/roofs.ts). A source roof is a pointed `lantern`, `pavilion` or `spire` by style and follows the plan of the tower under it; test is a flat-topped hexagon, declaration a thin slab, asset an eight-sided cone, config and opaque small square decks. `layoutBuildings` in [renderer.ts](../../apps/web/src/city/renderer.ts) fits them with `topExtent` and each model's `roof` multiplier. A roof must cover the wall top or stand wholly inside it, and only a thin mast may pass the missing-value cross. Roof colours are in [themes.ts](../../apps/web/src/city/themes.ts). |
| Glass, windows, ground-storey entrances, wall patterns and tints | `WINDOW`, `BASE`, and `MATERIAL` in [themes.ts](../../apps/web/src/city/themes.ts) name the patterns. `facadeMaterial` in [architecture.ts](../../apps/web/src/city/architecture.ts) implements them in the shader. |
| Baked wall materials (brick, stone, concrete, metal, render) | [scripts/facade-textures](../../scripts/facade-textures/README.md) bakes them in Blender into `facade-walls.jpg`; [walls.ts](../../apps/web/src/city/walls.ts) loads it (`WALL_TILE` is each layer's real size) and `facadeMaterial` in [architecture.ts](../../apps/web/src/city/architecture.ts) samples it. [Decision record](../adr/ADR-103-baked-wall-materials.md) |
| Rooms behind the windows | `rooms.py` in [scripts/facade-textures](../../scripts/facade-textures/README.md) furnishes and renders the 16 rooms into `facade-rooms.jpg`; [walls.ts](../../apps/web/src/city/walls.ts) loads it (`ROOM_GRID`, `ROOM_CN`, `OFFICE_ROOMS`) and the interior-mapping block in `facadeMaterial` traces each window into its room. [Decision record](../adr/ADR-104-rooms-behind-windows.md) |
| Surface texture of grass, sand, asphalt, plazas and walls | `detailTexture` in [shading.ts](../../apps/web/src/city/shading.ts) builds the shared detail map. `withCover` applies it to the island's ground by `COVER` kind, `withPaving` to district surfaces, and the weathering block of `facadeMaterial` in [architecture.ts](../../apps/web/src/city/architecture.ts) to walls. The multipliers beside each sample set its strength. |
| Roads, kerbs, plazas, ground, roof tiles and contact shading | `ground` in [themes.ts](../../apps/web/src/city/themes.ts) and `PAVING` in [renderer.ts](../../apps/web/src/city/renderer.ts). `withPaving`, `withTiles` and `withOcclusion` are in [shading.ts](../../apps/web/src/city/shading.ts). The bake is computed in [occlusion.ts](../../apps/web/src/city/occlusion.ts) and scheduled by [baker.ts](../../apps/web/src/city/baker.ts). |
| Road marks, traffic, park paths, pools and boats | `streets`, `boats` and `openLand` in [architecture.ts](../../apps/web/src/city/architecture.ts) fill `Decor.roadMarks`, `traffic`, `boats`, `paths` and `pools`; `MAX_TRAFFIC` caps moving cars and `BOAT_PAINTS` colours sails. `boatGeometry` in [props.ts](../../apps/web/src/city/props.ts) models each style's `boat` (sloop, junk or cog). `circuitMaterial` and `roadMarkMaterial` in [living.ts](../../apps/web/src/city/living.ts) draw them. Window reveals, blinds, mullions, frames and sills are the `atlasBoxed` block of `facadeMaterial`. [Decision record](../adr/ADR-102-streets-traffic-and-glazing.md) |
| Car models | `scripts/vehicle-models/convert.py` rebuilds Kenney Car Kit models into [vehicle-models.ts](../../apps/web/src/city/vehicle-models.ts); `vehicleGeometry(grounded, kind)` and `withPaintMask` in [architecture.ts](../../apps/web/src/city/architecture.ts) draw them, and `byVehicleKind` in [renderer.ts](../../apps/web/src/city/renderer.ts) splits cars across the models. [Decision record](../adr/ADR-107-menus-tooltips-cars-surfaces.md) |
| Baked paving, asphalt and roof tiles | `bake.py --set surfaces` in [scripts/facade-textures](../../scripts/facade-textures/README.md) makes `surface-detail.jpg`; `SURFACE` and `SURFACE_TILE` in [walls.ts](../../apps/web/src/city/walls.ts) name the layers and their scale; `withPaving`, `withCover` and `withTiles` in [shading.ts](../../apps/web/src/city/shading.ts) sample them. [Decision record](../adr/ADR-107-menus-tooltips-cars-surfaces.md) |
| Landmarks | [scripts/city-models](../../scripts/city-models/README.md) holds the models and builds them into `city/landmarks/`; [landmarks.ts](../../apps/web/src/city/landmarks.ts) loads them and turns the moving parts. `landmarks` in [themes.ts](../../apps/web/src/city/themes.ts) says which stand where. `parkLandmarks` and `plazas` in [architecture.ts](../../apps/web/src/city/architecture.ts) place them; `GROW`, `MAX_LANDMARK_HEIGHT`, `MAX_PARK_LANDMARKS` and `MAX_PLAZA_LANDMARKS` set their size and number. [Decision record](../adr/ADR-111-sculpted-landmarks.md) |
| Which trees and landmarks a view draws | [scatter.ts](../../apps/web/src/city/scatter.ts) picks those on screen, and draws the near ones in full and the others light. `CLOSE_SCALE` in [renderer.ts](../../apps/web/src/city/renderer.ts) is the size on screen from which one counts as near. `treeGeometry(kind, light)` builds both forms of a tree; keep them to one outline. |
| Parks and parked cars on open ground | `openLand` in [architecture.ts](../../apps/web/src/city/architecture.ts) turns the free land of the repository block into park parcels and places kerbside cars. `STREET`, `PARCEL`, `MAX_PARK_TREES` and `MAX_VEHICLES` set street width, parcel size and the caps. Car paints are `vehicles` in [themes.ts](../../apps/web/src/city/themes.ts) (`null` for a style without cars), the car mesh is `vehicleGeometry`, and `VEHICLE_SCALE` in [renderer.ts](../../apps/web/src/city/renderer.ts) is the zoom from which cars draw. [Decision record](../adr/ADR-101-city-realism-pass.md) |
| Trees and lamps | The `trees` and `lamp` settings in [themes.ts](../../apps/web/src/city/themes.ts), plus `treeGeometry` and `cityDecor` in [architecture.ts](../../apps/web/src/city/architecture.ts) and `lampGeometry` in [props.ts](../../apps/web/src/city/props.ts). `TREE_KEEP` sets the share of planting places that keep a tree, and each `Tree` has a `rotation` and `stretch`. Tree foliage carries `atlasPaint`, so the species tint (`withPaintMask` on `foliageMaterial` in [living.ts](../../apps/web/src/city/living.ts)) leaves bark brown; `foliageMaterial` also wraps the light and turns the wind into each tree's frame ([ADR-107](../adr/ADR-107-menus-tooltips-cars-surfaces.md)). Modern uses plane, round and conifer trees with `street` lamps. Eastern uses pine, blossom, willow and round trees with `lantern` lamps. Western uses oak, cypress and conifer with `iron` lamps. |
| Town walls, gates, corner towers, bridges and lotus ponds | `walls` and `ponds` in [themes.ts](../../apps/web/src/city/themes.ts). `cityDecor` in [architecture.ts](../../apps/web/src/city/architecture.ts) places the objects. `townWallGeometry`, `merlonGeometry`, `cornerGeometry`, `gateGeometry`, `bridgeGeometry` and `lotusGeometry` build them in [props.ts](../../apps/web/src/city/props.ts). `withRibs` in [shading.ts](../../apps/web/src/city/shading.ts) draws the glazed ribs on an eastern coping. Wall and pond batches are in [renderer.ts](../../apps/web/src/city/renderer.ts). |
| External package depots and harbour | `terminal` in [themes.ts](../../apps/web/src/city/themes.ts), `depotGeometry` in [props.ts](../../apps/web/src/city/props.ts) and `placeTerminals` in [renderer.ts](../../apps/web/src/city/renderer.ts). |
| Sea, sky, mountains, clouds and wind | `sky`, `scenery` and `clouds` in [themes.ts](../../apps/web/src/city/themes.ts). `skyDome` and `sceneryGeometry` are in [atmosphere.ts](../../apps/web/src/city/atmosphere.ts). There, `landform` shapes a hill or mountain, `pillar` a karst tower, `shrine`, `floatingIsland`, `farCastle` and `farTower` the distant buildings, and the `woodland` and `alpine` covers colour the ground by altitude and slope. `waterMaterial`, `cloudLayer` and `foliageMaterial` are in [living.ts](../../apps/web/src/city/living.ts). |
| City layout, footprints before decoration, code-line height and lens colours | [pack.ts](../../packages/layout/src/pack.ts) packs districts and plots. [height.ts](../../packages/layout/src/height.ts) computes building height. [view.ts](../../packages/layout/src/view.ts) prepares the city and maps lenses to colours. |
| Camera, labels, picking, view controls and alternative views | [renderer.ts](../../apps/web/src/city/renderer.ts) runs the camera, labels and picking. [ThreeCity.tsx](../../apps/web/src/city/ThreeCity.tsx) mounts the canvas. [City.tsx](../../apps/web/src/components/City.tsx) owns the toolbar and view controls. [MapCity.tsx](../../apps/web/src/city/MapCity.tsx) draws the 2D map. |
| STL and 3MF print models | [print3d.ts](../../apps/web/src/city/print3d.ts) builds a separate simplified model from the layout. The print export uses rectangular building bodies. |
| Landing preview or screenshots | The preview image lives in [city-preview.webp](../../apps/web/src/assets/city-preview.webp). [Documentation images](../images/) hold screenshots and benchmark captures. |

## Edit and preview

1. Change the relevant model or builder above. To add a silhouette, give it
   a unique name in `archetypes` and list it in a district or low pool. Keep
   the order of an existing pool if you want the same seeded choices. Keep
   tiers within the unit body and test the roof and any parts at the widest
   footprint and tallest building.
2. Keep the data encodings intact. File height represents code lines under
   the documented height policy, facade hue follows the active lens, and roof
   shape represents file role. Decorative choices follow seeds and districts.
   Layout changes affect the artifact and have a separate compatibility
   and baseline process. [City decisions](../adr/ADR-039-city-styles.md)
3. Preview with the authored Harbor history. From the repository root in
   PowerShell, use a new output folder name for each analysis.

   ```powershell
   pnpm install --frozen-lockfile
   pnpm build
   pnpm build:web
   $harbor = (node scripts/build-demo-repository.mjs | ConvertFrom-Json).repository
   pnpm atlas analyze $harbor --out .atlas-tmp/model-preview
   pnpm atlas serve .atlas-tmp/model-preview --repo $harbor --no-open
   ```

   Open the one-use URL printed by `atlas serve`. Under **City style**, switch
   between Modern city, Eastern fantasy and Western fantasy. Review a close-up
   and the whole city in standard and low detail, change a lens, and move
   through two snapshots. A second browser session needs a fresh serve URL.
4. Run the geometry and placement tests and then the full checks.

   ```powershell
   pnpm exec vitest run apps/web/test/city-architecture.test.ts apps/web/test/city-occlusion.test.ts
   $env:ATLAS_REQUIRE_BROWSER_TESTS = '1'
   pnpm verify
   ```

   For shader, draw-call, or instancing changes, use the [city benchmark](../../apps/web/scripts/bench-city.mjs)
   and compare against its previous measurements on the same device. For changes
   to the look of a model, update the matching catalog entry and capture the
   changed style. [Viewer test instructions](../plan/production-plan.md#browser-journeys)
