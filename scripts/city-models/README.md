# City landmarks

`apps/web/src/city/landmarks/` is generated here from the models in `models/`
([ADR-111](../../docs/adr/ADR-111-sculpted-landmarks.md)). The viewer only reads those
modules. Sculta is needed only to regenerate them, for example to change or add a landmark.

## Tool

[Sculta](https://github.com/wrong-nebula/sculta) (formerly Forma) is a small modelling engine:
a script goes in and a closed, checked mesh comes out. It runs as one WebAssembly module that
imports nothing, so it can reach neither files nor the network. The npm package `sculta-3d`
has no dependencies and no install scripts.

- Version 0.4.6, integrity
  `sha512-RX7CRVzm3YJAaUkHTI7aRFLA+DwK/mBAJDiuO6fm9vUTT/U7Yosb4D7TSc0BLl2ytF/lDrQ+Mni5nTBeM0BETw==`.
- `build.mjs` checks the engine's SHA-256 and refuses any other build, because another
  version may cut the same surface into different triangles.
- **Licence:** Sculta is GPL-3.0-or-later and ATLAS is MIT. The engine is a build tool, like
  Blender for the wall textures. It is not a dependency of ATLAS, and no part of it may be
  committed or shipped. The `.sculta` scripts are ATLAS's own work.

## Steps

```sh
# Outside the repository: fetch the package and check its integrity against the value above.
npm pack sculta-3d@0.4.6
tar -xzf sculta-3d-0.4.6.tgz

# In the repository (a few seconds):
node scripts/city-models/build.mjs --sculta <folder>/package --preview .atlas-tmp/previews
pnpm vitest run apps/web/test/city-architecture.test.ts
```

The same models and engine always give the same bytes, so an unchanged model leaves no diff.
`--preview` also renders a picture of each model.

## Writing a model

- One unit is one cell of the city: a building's footprint is about one unit, and a building
  is 0.6 to 14 units tall. Build on z = 0 with the front towards −y.
- Every visible part needs a `mat`. Use natural colours: landmarks carry no data and must not
  look like a building with a lens colour.
- Strict mode is on, so a mesh that is open or crosses itself stops the build.
- Name a part `spin_…` to turn it about the hub, and `hang_…` to carry it round upright. Give
  the hub's height and the speed in `STYLES`.
- Aim for 1,000 to 3,000 triangles. The build prints the count of the fine and the light model.
- List the model in `STYLES` in `build.mjs` and give it a place under `landmarks` in
  [themes.ts](../../apps/web/src/city/themes.ts).
