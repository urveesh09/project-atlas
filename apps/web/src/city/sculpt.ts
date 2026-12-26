import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Tier } from './themes';

/**
 * A small modelling kit for the city's decorative models (ADR-110): faces are written with
 * their colour, wound outwards, and indexed once at the end. Models are flat-shaded per
 * fragment, so they carry no normals.
 */

export type Sides = Tier['sides'];
export type Point = readonly [x: number, y: number, z: number];
type Outline = readonly (readonly [x: number, z: number])[];

/** A vertex colour. `paint` 1 takes the instance's colour (the lens); 0 keeps its own. */
export interface Tone {
  r: number;
  g: number;
  b: number;
  paint: 0 | 1;
  /** Draws tile courses where the material supports them (`withTiles`). */
  tile: 0 | 1;
}
/** A shade of the building's own lens colour. */
export const lens = (shade: number): Tone => ({ r: shade, g: shade, b: shade, paint: 1, tile: 0 });
/** A shade of the material's colour, for models drawn in one stone or metal. */
export const shade = (value: number): Tone => ({ r: value, g: value, b: value, paint: 0, tile: 0 });
/** A colour of its own that no lens changes. */
export const fixed = (hex: string, scale = 1): Tone => {
  const c = new THREE.Color(hex).multiplyScalar(scale);
  return { r: c.r, g: c.g, b: c.b, paint: 0, tile: 0 };
};
export const tiled = (tone: Tone): Tone => ({ ...tone, tile: 1 });

/**
 * Outline of a tier: the four corners at ±hx, ±hz, or a ring at circumradius hx, hz. Points
 * run from +x towards +z, which `turned` relies on to face outwards.
 */
export function outline(sides: Sides, hx: number, hz: number): [number, number][] {
  if (sides === 4)
    return [
      [hx, hz],
      [-hx, hz],
      [-hx, -hz],
      [hx, -hz],
    ];
  return polygon(sides, hx, hz, Math.PI / sides);
}

export function polygon(sides: number, rx: number, rz = rx, turn = 0): [number, number][] {
  return Array.from({ length: sides }, (_, k) => {
    const a = turn + (2 * Math.PI * k) / sides;
    return [rx * Math.cos(a), rz * Math.sin(a)] as [number, number];
  });
}

/** Which faces of a box to build, by outward direction. Hidden faces are simply left out. */
export type BoxFaces = Partial<Record<'left' | 'right' | 'front' | 'back' | 'top' | 'bottom', boolean>>;

export class Sculpt {
  private readonly position: number[] = [];
  private readonly colour: number[] = [];
  private readonly painted: number[] = [];
  private readonly tiles: number[] = [];
  private frame = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();

  /** Draw in a local frame: moved to (x, y, z) and turned about the vertical. */
  at(x: number, y: number, z: number, turn: number, draw: () => void): this {
    const previous = this.frame;
    this.frame = previous.clone().multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z));
    draw();
    this.frame = previous;
    return this;
  }

  /** Draw in a frame moved to (x, y, z) and stretched; scales are positive, so faces keep facing out. */
  scaled(x: number, y: number, z: number, sx: number, sy: number, sz: number, draw: () => void): this {
    const previous = this.frame;
    this.frame = previous.clone().multiply(new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z));
    draw();
    this.frame = previous;
    return this;
  }

  /** Counter-clockwise seen from outside. */
  tri(a: Point, b: Point, c: Point, tone: Tone): this {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    // Rings that close to a point make empty triangles.
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-9) return this;
    for (const p of [a, b, c]) {
      this.v.set(p[0], p[1], p[2]).applyMatrix4(this.frame);
      this.position.push(this.v.x, this.v.y, this.v.z);
      this.colour.push(tone.r, tone.g, tone.b);
      this.painted.push(tone.paint);
      this.tiles.push(tone.tile);
    }
    return this;
  }

  quad(a: Point, b: Point, c: Point, d: Point, tone: Tone): this {
    return this.tri(a, b, c, tone).tri(a, c, d, tone);
  }

  /** Bands between rings of equal length, from the outside bottom upwards, inwards or down again. */
  loft(rings: readonly (readonly Point[])[], tones: readonly Tone[]): this {
    for (let k = 0; k + 1 < rings.length; k++) {
      const lo = rings[k]!,
        hi = rings[k + 1]!,
        tone = tones[Math.min(k, tones.length - 1)]!;
      for (let i = 0; i < lo.length; i++) {
        const j = (i + 1) % lo.length;
        this.quad(lo[i]!, hi[i]!, hi[j]!, lo[j]!, tone);
      }
    }
    return this;
  }

  /** A profile of [scale, height] steps swept around an outline; scale 0 closes it to a point. */
  turned(plan: Outline, profile: readonly (readonly [scale: number, y: number])[], tones: readonly Tone[]): this {
    return this.loft(
      profile.map(([r, y]) => plan.map(([x, z]) => [x * r, y, z * r] as const)),
      tones,
    );
  }

  /** A flat lid over an outline, facing up. */
  lid(plan: Outline, scale: number, y: number, tone: Tone): this {
    const p = plan.map(([x, z]) => [x * scale, y, z * scale] as const);
    for (let i = 1; i + 1 < p.length; i++) this.tri(p[0]!, p[i + 1]!, p[i]!, tone);
    return this;
  }

  /** An upright post, tapering from r0 to r1, capped unless its top is hidden. */
  post(x: number, z: number, y0: number, y1: number, r0: number, r1: number, sides: number, tone: Tone, capped = true): this {
    return this.at(x, 0, z, 0, () => {
      const plan = polygon(sides, 1, 1, Math.PI / sides);
      this.turned(plan, [[r0, y0], [r1, y1]], [tone]);
      if (capped && r1 > 0) this.lid(plan, r1, y1, tone);
    });
  }

  /** An upright box. Its underside is left out unless asked for, since most boxes stand on something. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, tone: Tone, faces: BoxFaces = {}): this {
    const { left = true, right = true, front = true, back = true, top = true, bottom = false } = faces;
    if (right) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], tone);
    if (left) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], tone);
    if (front) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], tone);
    if (back) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], tone);
    if (top) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], tone);
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], tone);
    return this;
  }

  /** A square bar from one point to another, open at both ends. */
  bar(from: Point, to: Point, width: number, height: number, tone: Tone): this {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to);
    const along = b.clone().sub(a).normalize();
    const side = new THREE.Vector3(0, 1, 0).cross(along);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const up = along.clone().cross(side);
    const corner = (p: THREE.Vector3, s: number, u: number): Point => [
      p.x + side.x * s * width * 0.5 + up.x * u * height * 0.5,
      p.y + side.y * s * width * 0.5 + up.y * u * height * 0.5,
      p.z + side.z * s * width * 0.5 + up.z * u * height * 0.5,
    ];
    const ring = [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ] as const;
    for (let i = 0; i < 4; i++) {
      const [s0, u0] = ring[i]!,
        [s1, u1] = ring[(i + 1) % 4]!;
      this.quad(corner(a, s0, u0), corner(a, s1, u1), corner(b, s1, u1), corner(b, s0, u0), tone);
    }
    return this;
  }

  /**
   * A gabled roof with its ridge along x: two slopes with a lip, closed gables, and the
   * underside of the eaves. `reach` is how far the slopes pass the gable walls.
   */
  gable(halfLength: number, halfWidth: number, y: number, rise: number, thickness: number, slope: Tone, wall: Tone, reach = 0.05): this {
    const L = halfLength + reach;
    for (const s of [1, -1] as const) {
      const out = (x: number, h: number, z: number): Point => [x * s, h, z * s];
      this.quad(out(-L, y + thickness, halfWidth), out(L, y + thickness, halfWidth), out(L, y + rise + thickness, 0), out(-L, y + rise + thickness, 0), slope);
      this.quad(out(-L, y, halfWidth), out(L, y, halfWidth), out(L, y + thickness, halfWidth), out(-L, y + thickness, halfWidth), slope);
      this.quad(out(-L, y + rise, 0), out(L, y + rise, 0), out(L, y, halfWidth), out(-L, y, halfWidth), wall);
      // Barge boards and the gable wall under them.
      this.quad(out(L, y, halfWidth), out(L, y + rise, 0), out(L, y + rise + thickness, 0), out(L, y + thickness, halfWidth), slope);
      this.quad(out(L, y + rise, 0), out(L, y, -halfWidth), out(L, y + thickness, -halfWidth), out(L, y + rise + thickness, 0), slope);
      const w = halfWidth * 0.86,
        top = y + rise * 0.9;
      this.tri(out(halfLength, y, w), out(halfLength, y, -w), out(halfLength, top, 0), wall);
    }
    return this;
  }

  /**
   * A wall with a round-arched way through it, facing z: front, back, ends, top and the
   * inside of the arch. `half` is half the opening and `spring` the height its curve starts.
   */
  arch(x0: number, x1: number, y1: number, z0: number, z1: number, half: number, spring: number, tone: Tone, inside: Tone, steps = 6): this {
    this.box(x0, x1, 0, y1, z0, z1, tone, { front: false, back: false });
    const curve: [number, number][] = [[-half, 0]];
    for (let k = 0; k <= steps; k++) {
      const a = Math.PI - (Math.PI * k) / steps;
      curve.push([half * Math.cos(a), spring + half * Math.sin(a)]);
    }
    curve.push([half, 0]);
    for (const [z, s] of [[z1, 1], [z0, -1]] as const) {
      const face = (a: Point, b: Point, c: Point, d: Point) => (s > 0 ? this.quad(a, b, c, d, tone) : this.quad(d, c, b, a, tone));
      face([x0, 0, z], [-half, 0, z], [-half, y1, z], [x0, y1, z]);
      face([half, 0, z], [x1, 0, z], [x1, y1, z], [half, y1, z]);
      for (let k = 1; k + 2 < curve.length; k++) {
        const [ax, ay] = curve[k]!,
          [bx, by] = curve[k + 1]!;
        face([ax, ay, z], [bx, by, z], [bx, y1, z], [ax, y1, z]);
      }
    }
    for (let k = 0; k + 1 < curve.length; k++) {
      const [ax, ay] = curve[k]!,
        [bx, by] = curve[k + 1]!;
      this.quad([ax, ay, z1], [ax, ay, z0], [bx, by, z0], [bx, by, z1], inside);
    }
    return this;
  }

  /** Indexed geometry with `color`, and `atlasPaint` and `atlasTiled` masks. */
  build(): THREE.BufferGeometry {
    const soup = new THREE.BufferGeometry()
      .setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
      .setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3))
      .setAttribute('atlasPaint', new THREE.Float32BufferAttribute(this.painted, 1))
      .setAttribute('atlasTiled', new THREE.Float32BufferAttribute(this.tiles, 1));
    const indexed = mergeVertices(soup, 1e-5);
    soup.dispose();
    return indexed;
  }
}
