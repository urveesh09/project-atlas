#!/usr/bin/env node
/**
 * Builds the city's landmark models (ADR-111) from the Sculta scripts in `models/` into the
 * data modules the viewer loads. Sculta is a build tool only: nothing here ships.
 *
 *   node scripts/city-models/build.mjs --sculta <unpacked sculta-3d package> [--preview <dir>]
 *
 * See README.md for where the package comes from. A part named `spin_` turns about the model's
 * hub and a part named `hang_` is carried round without turning; everything else stands still.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** The engine these modules were built with; another build may triangulate differently. */
const ENGINE = { version: '0.4.6', wasm: 'ecc2059dc9b40a2a5a0be4de0147a12227dbd45405714ecfccac6bb23f4513d3' };
/** Each style's models. `hub` is the height of the axle and `speed` its turn in radians a second. */
const STYLES = {
  modern: [
    { name: 'ferris-wheel', hub: 1.5, speed: 0.1 },
    { name: 'glasshouse' },
    { name: 'fountain' },
    { name: 'sculpture' },
    { name: 'cafe' },
  ],
  eastern: [{ name: 'dragon-pillar' }, { name: 'bell-pavilion' }, { name: 'moon-gate' }, { name: 'incense-burner' }, { name: 'guardian-lion' }],
  western: [{ name: 'dragon-roost' }, { name: 'windmill', hub: 1.53, speed: 0.45 }, { name: 'fountain' }, { name: 'ruin' }, { name: 'market-stall' }, { name: 'well' }],
};
/** The light model keeps the first of these shares of a part's triangles that leaves it whole, and drops pieces under this size. */
const LIGHT_RATIOS = [0.15, 0.25, 0.4, 0.6];
const LIGHT_PIECE = 0.1;
const BYTES = 10;

const root = path.resolve(import.meta.dirname, '../..');
const out = path.join(root, 'apps/web/src/city/landmarks');
const option = (name) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? null : process.argv[at + 1];
};
const pkg = option('sculta');
if (!pkg) throw new Error('Pass --sculta <unpacked sculta-3d package>; see scripts/city-models/README.md');
const wasm = await readFile(path.join(pkg, 'wasm/sculta.wasm'));
const digest = createHash('sha256').update(wasm).digest('hex');
if (digest !== ENGINE.wasm) throw new Error(`This is not Sculta ${ENGINE.version}: its engine is ${digest}`);
const { loadSculta } = await import(pathToFileURL(path.resolve(pkg, 'lib/index.mjs')).href);
const engine = await loadSculta(wasm);
const preview = option('preview');
if (preview) await mkdir(preview, { recursive: true });

/** Triangles of a binary glTF, in the viewer's axes (y up, front at +z), with each node's name. */
function readGlb(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLength = view.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)));
  const base = 20 + jsonLength + 8;
  const read = (index) => {
    const a = gltf.accessors[index],
      b = gltf.bufferViews[a.bufferView];
    const width = { SCALAR: 1, VEC3: 3 }[a.type],
      size = { 5126: 4, 5125: 4, 5123: 2 }[a.componentType];
    if (!width || !size) throw new Error(`Unexpected accessor ${a.type} ${a.componentType}`);
    const start = base + (b.byteOffset ?? 0) + (a.byteOffset ?? 0),
      stride = b.byteStride ?? width * size;
    return Array.from({ length: a.count }, (_, i) =>
      Array.from({ length: width }, (_, k) => {
        const at = start + i * stride + k * size;
        return a.componentType === 5126 ? view.getFloat32(at, true) : a.componentType === 5125 ? view.getUint32(at, true) : view.getUint16(at, true);
      }),
    );
  };
  const pieces = [];
  const visit = (index, parent) => {
    const node = gltf.nodes[index];
    if (node.matrix) throw new Error('Unexpected node matrix');
    const t = node.translation ?? [0, 0, 0],
      s = node.scale ?? [1, 1, 1],
      [qx, qy, qz, qw] = node.rotation ?? [0, 0, 0, 1];
    const turn = ([x, y, z]) => {
      const tx = 2 * (qy * z - qz * y),
        ty = 2 * (qz * x - qx * z),
        tz = 2 * (qx * y - qy * x);
      return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx];
    };
    const point = (p) => parent.point(turn([p[0] * s[0], p[1] * s[1], p[2] * s[2]]).map((v, k) => v + t[k]));
    const direction = (n) => parent.direction(turn([n[0] / s[0], n[1] / s[1], n[2] / s[2]]));
    if (node.mesh !== undefined)
      for (const primitive of gltf.meshes[node.mesh].primitives) {
        const [r, g, b] = gltf.materials[primitive.material].pbrMetallicRoughness.baseColorFactor;
        const srgb = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
        pieces.push({
          name: node.name,
          pivot: point([0, 0, 0]),
          colour: `#${[r, g, b].map((v) => srgb(v).toString(16).padStart(2, '0')).join('')}`,
          position: read(primitive.attributes.POSITION).map(point),
          normal: read(primitive.attributes.NORMAL).map(direction),
          index: read(primitive.indices).flat(),
        });
      }
    for (const child of node.children ?? []) visit(child, { point, direction });
  };
  for (const index of gltf.scenes[gltf.scene].nodes) visit(index, { point: (p) => p, direction: (n) => n });
  return pieces;
}

/** Splits a piece into its connected solids, so a light model can drop the small ones. */
function solids(piece) {
  const parent = new Map();
  const key = (p) => p.map((v) => v.toFixed(5)).join();
  const find = (k) => {
    while (parent.get(k) !== k) k = parent.get(k);
    return k;
  };
  const keys = piece.position.map(key);
  for (const k of keys) parent.set(k, k);
  for (let i = 0; i < piece.index.length; i += 3) for (const j of [1, 2]) parent.set(find(keys[piece.index[i + j]]), find(keys[piece.index[i]]));
  const groups = new Map();
  for (let i = 0; i < piece.index.length; i += 3) {
    const g = find(keys[piece.index[i]]);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(...piece.index.slice(i, i + 3));
  }
  return [...groups.values()].map((index) => ({ ...piece, index }));
}
const extent = (piece) => Math.max(...[0, 1, 2].map((k) => { const v = piece.index.map((i) => piece.position[i][k]); return Math.max(...v) - Math.min(...v); }));

/** Octahedral normal in two signed bytes. */
function octahedral([x, y, z]) {
  const sum = Math.abs(x) + Math.abs(y) + Math.abs(z);
  let u = x / sum,
    v = y / sum;
  if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)];
  return [Math.round(u * 127), Math.round(v * 127)];
}

/** Welds and packs pieces: position 3 × int16, normal 2 × int8, colour and pivot bytes; uint16 index. */
function pack(pieces, scale, palette, pivots) {
  const vertices = [],
    seen = new Map(),
    index = [];
  for (const piece of pieces) {
    if (!palette.includes(piece.colour)) palette.push(piece.colour);
    const colour = palette.indexOf(piece.colour);
    let pivot = 0;
    if (piece.name.startsWith('hang_')) {
      const at = piece.pivot.slice(0, 2).map((v) => Math.round(v * 1e4) / 1e4);
      pivot = pivots.findIndex((p) => p[0] === at[0] && p[1] === at[1]) + 1;
      if (!pivot) pivot = pivots.push(at);
    }
    for (let i = 0; i < piece.index.length; i += 3) {
      const corners = [0, 1, 2].map((k) => piece.index[i + k]);
      const p = corners.map((c) => piece.position[c].map((v) => Math.round(v * scale)));
      const flat = [0, 1, 2].map((k) => p[1][k] - p[0][k]),
        side = [0, 1, 2].map((k) => p[2][k] - p[0][k]);
      const cross = [flat[1] * side[2] - flat[2] * side[1], flat[2] * side[0] - flat[0] * side[2], flat[0] * side[1] - flat[1] * side[0]];
      // Slivers that quantisation closes, and undersides that rest on the ground, never show.
      if (!cross.some(Boolean)) continue;
      if (p.every((v) => v[1] <= scale * 0.002) && cross[1] < 0) continue;
      corners.forEach((c, k) => {
        const values = [...p[k], ...octahedral(piece.normal[c]), colour, pivot];
        const id = values.join();
        if (!seen.has(id)) seen.set(id, vertices.push(values) - 1);
        index.push(seen.get(id));
      });
    }
  }
  if (vertices.length > 65_535) throw new Error('Too many vertices for a 16-bit index');
  const v = Buffer.alloc(vertices.length * BYTES);
  vertices.forEach((values, i) => {
    for (let k = 0; k < 3; k++) v.writeInt16LE(values[k], i * BYTES + k * 2);
    v.writeInt8(values[3], i * BYTES + 6);
    v.writeInt8(values[4], i * BYTES + 7);
    v.writeUInt8(values[5], i * BYTES + 8);
    v.writeUInt8(values[6], i * BYTES + 9);
  });
  const n = Buffer.alloc(index.length * 2);
  index.forEach((value, i) => n.writeUInt16LE(value, i * 2));
  return { triangles: index.length / 3, vertices: v.toString('base64'), index: n.toString('base64') };
}

/** Thins one part in place, or leaves it as it was and says so. */
function thin(session, part, ratio) {
  try {
    return session.eval(`${part} = ${part} | decimate(ratio=${ratio}) | smooth(angle=45)`, { strict: true }).ok;
  } catch {
    return false;
  }
}

const moves = (piece) => /^(spin|hang)_/.test(piece.name);

async function build({ name, hub = 0, speed = 0 }) {
  const source = await readFile(path.join(import.meta.dirname, 'models', `${name}.sculta`), 'utf8');
  const session = engine.createSession();
  const made = session.eval(source, { strict: true });
  if (!made.ok) throw new Error(`${name}: ${made.text}`);
  if (preview) await writeFile(path.join(preview, `${name}.png`), session.exportViewPngBytes({ scene: true, view: 'iso', size: 900 }));
  const fine = readGlb(session.exportSceneBytes('glb'));
  // The light model: every large part thinned by the engine, and the small solids left out.
  for (const [part, facts] of Object.entries(made.parts)) {
    if (facts.tris < 60) continue;
    // A part that opens or crosses itself at every share keeps its fine form.
    for (const ratio of LIGHT_RATIOS) if (thin(session, part, ratio)) break;
  }
  const light = readGlb(session.exportSceneBytes('glb')).flatMap(solids).filter((piece) => extent(piece) >= LIGHT_PIECE);
  session.free();

  const palette = [],
    pivots = [];
  const still = (pieces) => pieces.filter((piece) => !moves(piece));
  const moving = fine.filter(moves);
  // Everything that ships counts towards the size: thinning can push a corner of the light
  // model a little past the fine one, and a turning part sweeps a whole circle about its hub.
  const swept = moving.flatMap((piece) =>
    piece.position.flatMap(([x, y, z]) => {
      const [px, py] = piece.name.startsWith('hang_') ? piece.pivot : [x, y];
      const radius = Math.hypot(px, py - hub);
      return [-1, 1].flatMap((side) => [
        [side * radius + x - px, hub + y - py, z],
        [x - px, hub + side * radius + y - py, z],
      ]);
    }),
  );
  const points = [...still(fine), ...still(light)].flatMap((piece) => piece.position).concat(swept);
  const reach = (k) => Math.max(...points.map((p) => Math.abs(p[k])));
  const height = Math.max(...points.map((p) => p[1]));
  const scale = Math.floor(32_000 / Math.max(reach(0), reach(1), reach(2)));
  const model = {
    name,
    scale,
    fine: pack(still(fine), scale, palette, pivots),
    light: pack(still(light), scale, palette, pivots),
    moving: speed ? { hub, speed, ...pack(moving, scale, palette, pivots) } : null,
    palette,
    pivots,
  };
  const round = (v) => Math.ceil((v + 0.5 / scale) * 1000) / 1000;
  return { model, facts: { name, halfWidth: round(reach(0)), halfDepth: round(reach(2)), height: round(height) } };
}

const built = new Map();
const catalog = {};
for (const [style, models] of Object.entries(STYLES)) {
  const list = [];
  catalog[style] = [];
  for (const spec of models) {
    if (!built.has(spec.name)) built.set(spec.name, await build(spec));
    const { model, facts } = built.get(spec.name);
    list.push(model);
    catalog[style].push(facts);
    console.log(style.padEnd(8), spec.name.padEnd(15), 'fine', model.fine.triangles + (model.moving?.triangles ?? 0), 'light', model.light.triangles);
  }
  const text = `// Generated by scripts/city-models/build.mjs with Sculta ${ENGINE.version}. Do not edit.
import type { LandmarkModel } from '../landmarks';

export const MODELS: readonly LandmarkModel[] = ${JSON.stringify(list, null, 1)};
`;
  await writeFile(path.join(out, `${style}.ts`), text);
  console.log(style, 'module', Math.round(text.length / 1024), 'KiB');
}
await writeFile(
  path.join(out, 'catalog.ts'),
  `// Generated by scripts/city-models/build.mjs with Sculta ${ENGINE.version}. Do not edit.
/** Half extents and height of every landmark, known before its model loads. */
export const LANDMARKS = {
${Object.entries(catalog)
  .map(([style, list]) => `  ${style}: {\n${list.map(({ name, ...facts }) => `    '${name}': { ${Object.entries(facts).map(([k, v]) => `${k}: ${v}`).join(', ')} },`).join('\n')}\n  },`)
  .join('\n')}
} as const;
`,
);
