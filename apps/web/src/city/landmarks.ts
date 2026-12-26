import * as THREE from 'three';
import type { Clock } from './living';
import { LANDMARKS } from './landmarks/catalog';
import type { CityTheme } from './themes';

/**
 * Landmarks (ADR-111): fountains, pavilions, dragons and a Ferris wheel, modelled in Sculta by
 * `scripts/city-models` and stored as packed triangles. They are decoration on open ground,
 * carry no data and keep their own colours. Each style's models are a chunk of their own that
 * loads after the first frame, so a city never waits for them.
 */

export interface PackedMesh {
  triangles: number;
  /** Per vertex: position 3 × int16, octahedral normal 2 × int8, colour and pivot bytes. */
  vertices: string;
  /** Triangle corners, uint16. */
  index: string;
}
export interface LandmarkModel {
  name: string;
  /** Position units per world unit. */
  scale: number;
  fine: PackedMesh;
  /** The same outline with the small pieces left out, for a landmark a few pixels tall. */
  light: PackedMesh;
  /** What turns about an axle along z at (0, `hub`), at `speed` radians a second. */
  moving: (PackedMesh & { hub: number; speed: number }) | null;
  palette: readonly string[];
  /** Points a turning wheel carries without turning them, such as a cabin's hook. */
  pivots: readonly (readonly number[])[];
}

type Extents = { halfWidth: number; halfDepth: number; height: number };
/** Size of a landmark, known before its model has loaded. */
export function landmarkExtents(theme: CityTheme, name: string): Extents {
  const found = (LANDMARKS[theme] as Record<string, Extents>)[name];
  if (!found) throw new Error(`No ${theme} landmark named ${name}`);
  return found;
}

const CHUNKS: Record<CityTheme, () => Promise<{ MODELS: readonly LandmarkModel[] }>> = {
  modern: () => import('./landmarks/modern'),
  eastern: () => import('./landmarks/eastern'),
  western: () => import('./landmarks/western'),
};
export const loadLandmarks = async (theme: CityTheme): Promise<readonly LandmarkModel[]> => (await CHUNKS[theme]()).MODELS;

const STRIDE = 10;
const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/**
 * Unpacks a mesh. A moving one also gets `atlasTurn` (hub height, the point carried round, and
 * the speed) for `turningMaterial`: a turning vertex carries itself, a hanging one its hook.
 */
export function landmarkGeometry(model: LandmarkModel, part: 'fine' | 'light' | 'moving'): THREE.BufferGeometry | null {
  const mesh = model[part];
  if (!mesh || !mesh.triangles) return null;
  const packed = bytes(mesh.vertices);
  const view = new DataView(packed.buffer);
  const count = packed.length / STRIDE;
  const position = new Float32Array(count * 3),
    normal = new Float32Array(count * 3),
    color = new Float32Array(count * 3),
    turn = model.moving && part === 'moving' ? new Float32Array(count * 4) : null;
  const palette = model.palette.map((hex) => new THREE.Color(hex));
  const n = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const at = i * STRIDE;
    const x = view.getInt16(at, true) / model.scale,
      y = view.getInt16(at + 2, true) / model.scale;
    position.set([x, y, view.getInt16(at + 4, true) / model.scale], i * 3);
    const u = view.getInt8(at + 6) / 127,
      v = view.getInt8(at + 7) / 127,
      z = 1 - Math.abs(u) - Math.abs(v);
    n.set(z < 0 ? (1 - Math.abs(v)) * (u < 0 ? -1 : 1) : u, z < 0 ? (1 - Math.abs(u)) * (v < 0 ? -1 : 1) : v, z).normalize();
    normal.set([n.x, n.y, n.z], i * 3);
    const c = palette[view.getUint8(at + 8)]!;
    color.set([c.r, c.g, c.b], i * 3);
    if (turn) {
      const pivot = model.pivots[view.getUint8(at + 9) - 1];
      turn.set([model.moving!.hub, pivot?.[0] ?? x, pivot?.[1] ?? y, model.moving!.speed], i * 4);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  if (turn) g.setAttribute('atlasTurn', new THREE.BufferAttribute(turn, 4));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(mesh.index).buffer), 1));
  return g;
}

/** Smooth-shaded vertex colours: the models carry their own creases in their normals. */
export const landmarkMaterial = () => new THREE.MeshLambertMaterial({ vertexColors: true });

/** Turns a wheel or a set of sails about its hub, and keeps what hangs from it upright. */
export function turningMaterial(time: Clock): THREE.MeshLambertMaterial {
  const material = landmarkMaterial();
  material.onBeforeCompile = (shader) => {
    shader.uniforms['time'] = time;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float time;
attribute vec4 atlasTurn;
mat2 atlasSpin() {
  // Landmarks of one kind start at different angles.
  float angle = time * atlasTurn.w + instanceMatrix[3].x + instanceMatrix[3].z;
  return mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
if (distance(atlasTurn.yz, position.xy) < 1e-4) objectNormal.xy = atlasSpin() * objectNormal.xy;`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = position;
vec2 atlasHub = vec2(0.0, atlasTurn.x);
transformed.xy += atlasHub + atlasSpin() * (atlasTurn.yz - atlasHub) - atlasTurn.yz;`,
      );
  };
  material.customProgramCacheKey = () => 'atlas-turning-1';
  return material;
}
