import type * as THREE from 'three';
import { Sculpt, fixed, lens, outline, polygon, shade, tiled, type Point, type Sides, type Tone } from './sculpt';
import type { PartKind } from './themes';

/**
 * Accent parts of the city's buildings (ADR-038, reshaped in ADR-110). They decorate and
 * carry no data. A part is one of four shapes, which decides how the renderer places it:
 *
 * - wrapping parts follow the wall outline: corners at ±1 for four sides, circumradius 1 for a
 *   ring, y from 0 to 1, with the wall itself at 1 / `PART_REACH`;
 * - spanning parts are wrapping parts whose height the renderer stretches between two levels;
 * - corner parts stand on a square top in a unit cell;
 * - front parts are built in world units against a wall at z = 0 and face +z.
 *
 * Colour: `lens` shades take the building's colour, so a whole building reads as one hue.
 * Stone, slate and metal keep their own colour, and are kept to bases, caps and plant.
 */

/** Parts in one stone or metal colour, never recoloured from the lens. */
export const FIXED_PARTS: ReadonlySet<PartKind> = new Set(['platform', 'terrace', 'rooftop']);
/** Parts that stand at the corners of a square top rather than wrapping the wall. */
export const CORNER_PARTS: ReadonlySet<PartKind> = new Set(['turret', 'pinnacle', 'chimney', 'rooftop']);
/** Parts built in world units against one wall. */
export const FRONT_PARTS: ReadonlySet<PartKind> = new Set(['canopy', 'porch', 'oriel']);
/** Parts drawn only in a city small enough for fine models (`FINE_PLOTS`). */
export const FINE_PARTS: ReadonlySet<PartKind> = new Set(['piers', 'spine', 'buttress', 'colonnade', 'balcony', 'crown', 'canopy', 'porch', 'oriel']);

/**
 * A repository with up to this many files gets the fine models. Beyond it the city holds tens
 * of thousands of parts that are a few pixels tall, so it keeps the light ones.
 */
export const FINE_PLOTS = 1_600;

/** Outline of a wrapping part relative to the wall it wraps. */
export const PART_REACH: Partial<Record<PartKind, number>> = {
  eave: 1 / 0.7,
  crenel: 1.08,
  piers: 1.06,
  spine: 1.07,
  buttress: 1.2,
  colonnade: 1.14,
  balcony: 1.2,
  crown: 1.05,
};

/** Rows of balconies in one `balcony` part; the renderer fits them to the storeys behind. */
export const BALCONY_ROWS = 4;

const STONE = fixed('#c9c3b5');
const SLATE = fixed('#56606c');
const SLATE_DARK = fixed('#434c57');
const SOOT = fixed('#4d4541');
const BRICK = fixed('#9a6b57');
const GLASS = fixed('#39495a');
const STEEL = fixed('#a3a8ab');
const STEEL_DARK = fixed('#6f767b');

/**
 * One accent part. The light model (`fine` false) keeps the outline, height and colours of the
 * fine one and drops what is under a pixel at a distance: ridges, copings, brackets, screens.
 */
export function partGeometry(kind: PartKind, sides: Sides, fine = true): THREE.BufferGeometry {
  const s = new Sculpt();
  const plan = outline(sides, 1, 1);
  switch (kind) {
    case 'band':
      s.turned(plan, [[0.94, 0], [1, 0.25], [1, 0.8], [0.94, 1]], [lens(0.72), lens(1), lens(1.12)]);
      break;
    case 'eave':
      eave(s, sides, fine, lens);
      break;
    case 'crenel':
      crenel(s, sides, fine);
      break;
    case 'platform':
      platform(s);
      break;
    case 'terrace':
      terrace(s, fine);
      break;
    case 'colonnade':
      colonnade(s, sides, fine);
      break;
    case 'piers':
      piers(s, false);
      break;
    case 'spine':
      piers(s, true);
      break;
    case 'buttress':
      buttress(s, fine);
      break;
    case 'balcony':
      balcony(s, fine);
      break;
    case 'crown':
      crown(s, sides, fine);
      break;
    case 'canopy':
      canopy(s);
      break;
    case 'porch':
      porch(s);
      break;
    case 'oriel':
      oriel(s);
      break;
    case 'turret':
      turret(s, fine);
      break;
    case 'pinnacle':
      pinnacle(s, fine);
      break;
    case 'chimney':
      chimney(s, fine);
      break;
    case 'rooftop':
      rooftop(s, fine);
      break;
  }
  return s.build();
}

/**
 * A flared hip skirt whose corners turn up: the eave of a pagoda storey, or with `tone` in a
 * colour of its own the roof of a gate or a wall tower. The fine one is concave in section,
 * bows in between its corners, and has a soffit, a fascia, and a raised ridge down each hip.
 */
export function eave(s: Sculpt, sides: Sides, fine: boolean, tone: (value: number) => Tone) {
  const corners = outline(sides, 1, 1);
  // Only as many steps as the upturned corners need: thousands of eaves are drawn.
  const steps = sides === 4 ? (fine ? 4 : 3) : sides === 8 ? 2 : 1;
  const lift = sides === 12 ? 0 : sides === 8 ? 0.2 : 0.36;
  const ring = (radius: number, y: number, curl: number, bow = 0): Point[] => {
    const points: Point[] = [];
    corners.forEach(([ax, az], i) => {
      const [bx, bz] = corners[(i + 1) % corners.length]!;
      for (let k = 0; k < steps; k++) {
        const t = k / steps,
          away = 2 * t - 1,
          r = radius * (1 - bow * (1 - away * away));
        points.push([(ax + (bx - ax) * t) * r, y + lift * curl * away ** 4, (az + (bz - az) * t) * r]);
      }
    });
    return points;
  };
  if (!fine) {
    s.loft([ring(0.7, 0.3, 0), ring(1, 0.06, 1), ring(0.7, 1, 0)], [tone(0.8), tone(1)]);
    s.lid(corners, 0.7, 1, tone(1));
    return;
  }
  s.loft(
    [ring(0.7, 0.2, 0), ring(1, 0, 1, 0.045), ring(1, 0.13, 1, 0.045), ring(0.85, 0.4, 0.28, 0.02), ring(0.7, 1, 0)],
    [tone(0.85), tone(1.5), tiled(tone(0.95)), tiled(tone(1.05))],
  );
  s.lid(corners, 0.7, 1, tone(1.1));
  if (sides === 12) return;
  // Hip ridges, ending in a small upturned horn.
  const half = sides === 4 ? 0.035 : 0.022;
  for (const [cx, cz] of corners) {
    const l = Math.hypot(cx, cz),
      px = (-cz / l) * half,
      pz = (cx / l) * half;
    const line = [
      [0.71, 1, 0.1],
      [0.85, 0.4 + lift * 0.28, 0.1],
      [0.965, 0.13 + lift * 0.86, 0.1],
      [0.995, 0.3 + lift, 0],
    ] as const;
    for (let k = 0; k + 1 < line.length; k++) {
      const [r0, y0, h0] = line[k]!,
        [r1, y1, h1] = line[k + 1]!;
      const crest0: Point = [cx * r0, Math.min(1, y0 + h0), cz * r0],
        crest1: Point = [cx * r1, Math.min(1, y1 + h1), cz * r1];
      // The horn tapers to a point; the ridge keeps its width.
      const w = k === line.length - 2 ? 0 : 1;
      const l0: Point = [cx * r0 + px, y0 - 0.04, cz * r0 + pz],
        l1: Point = [cx * r1 + px * w, y1 - 0.04 * w, cz * r1 + pz * w],
        r0p: Point = [cx * r0 - px, y0 - 0.04, cz * r0 - pz],
        r1p: Point = [cx * r1 - px * w, y1 - 0.04 * w, cz * r1 - pz * w];
      s.quad(l0, crest0, crest1, l1, tone(1.45)).quad(r1p, crest1, crest0, r0p, tone(1.45));
    }
  }
}

/** Battlements: a sloped corbel course, the wall-walk, and merlons with a pale coping. */
function crenel(s: Sculpt, sides: Sides, fine: boolean) {
  const corners = outline(sides, 1, 1);
  s.turned(corners, [[0.9, 0], [1, 0.26], [1, 0.52], [0.84, 0.52]], [lens(0.66), lens(1), lens(0.9)]);
  s.lid(corners, 0.84, 0.52, lens(0.8));
  const per = sides === 4 ? (fine ? 5 : 3) : 1;
  corners.forEach(([ax, az], i) => {
    const [bx, bz] = corners[(i + 1) % corners.length]!;
    const length = Math.hypot(bx - ax, bz - az);
    for (let k = 0; k < per; k++) {
      // On four sides the outer merlons turn the corner; on a ring one stands on each face.
      const t = (k + 0.5) / per;
      const x = (ax + (bx - ax) * t) * 0.92,
        z = (az + (bz - az) * t) * 0.92;
      const half = (length / per) * (sides === 4 ? 0.29 : 0.31);
      s.at(x, 0, z, Math.atan2(-(bz - az), bx - ax), () => {
        s.box(-half, half, 0.5, fine ? 0.93 : 1, -0.07, 0.07, lens(1));
        if (fine) s.box(-half - 0.015, half + 0.015, 0.93, 1, -0.078, 0.078, lens(1.2), { bottom: true });
      });
    }
  });
}

/** A marble plinth with a waisted, moulded profile and steps up its front. */
function platform(s: Sculpt) {
  const plan = outline(4, 1, 1);
  // Every ledge is sloped or broad: a thin level one catches the sun and breaks into dots.
  s.turned(plan, [[1, 0], [1, 0.16], [0.93, 0.28], [0.93, 0.46], [0.98, 0.56], [0.98, 0.62], [0.86, 0.62], [0.86, 1]], [shade(0.94), shade(0.9), shade(0.84), shade(0.96), shade(1), shade(1), shade(0.96)]);
  s.lid(plan, 0.86, 1, shade(1.04));
  for (let k = 0; k < 3; k++) s.box(-0.2, 0.2, 0.62, 0.62 + 0.125 * (3 - k), 0.86 + 0.045 * k, 0.86 + 0.045 * (k + 1), shade(1.06 - k * 0.03), { back: false });
}

/** Three marble tiers under a palace hall, the top one ringed by a balustrade, with a stair. */
function terrace(s: Sculpt, fine: boolean) {
  const plan = outline(4, 1, 1);
  const tiers = [
    [1, 0, 0.3],
    [0.9, 0.3, 0.6],
    [0.8, 0.6, 0.86],
  ] as const;
  for (const [r, y0, y1] of tiers) {
    s.turned(plan, [[r, y0], [r, y1 - 0.08], [r + (r < 1 ? 0.012 : 0), y1 - 0.08], [r + (r < 1 ? 0.012 : 0), y1], [r - 0.12, y1]], [shade(0.9), shade(0.8), shade(1.02), shade(1)]);
  }
  s.lid(plan, 0.68, 0.86, shade(1));
  const rail = fine ? 5 : 0;
  if (!rail) {
    s.turned(plan, [[0.8, 0.86], [0.8, 1.06], [0.76, 1.06], [0.76, 0.86]], [shade(1)]);
    return;
  }
  for (let turn = 0; turn < 4; turn++)
    s.at(0, 0, 0, (turn * Math.PI) / 2, () => {
      for (let k = 0; k < rail; k++) {
        const x = -0.78 + (1.56 * k) / rail;
        s.box(x - 0.018, x + 0.018, 0.86, 1.06, 0.762, 0.798, shade(1.05), { back: false });
      }
      // The front rail opens for the stair.
      for (const [a, b] of turn === 0 ? [[-0.78, -0.17], [0.17, 0.78]] : [[-0.78, 0.78]]) {
        s.box(a!, b!, 0.97, 1.0, 0.772, 0.788, shade(1), { left: false, right: false, back: false });
        s.box(a!, b!, 0.86, 0.93, 0.776, 0.784, shade(0.86), { left: false, right: false, top: false, back: false });
      }
    });
  for (let k = 0; k < 5; k++) s.box(-0.16, 0.16, 0, 0.86 - 0.172 * k, 0.8 + 0.04 * k, 0.8 + 0.04 * (k + 1), shade(1.07 - (k % 2) * 0.09), { back: false });
}

/** Columns around an open ground storey, on round bases, under a lintel with brackets. */
function colonnade(s: Sculpt, sides: Sides, fine: boolean) {
  const corners = outline(sides, 1, 1);
  const per = sides === 4 ? 4 : 1;
  const r = sides === 4 ? 0.055 : 0.06;
  corners.forEach(([ax, az], i) => {
    const [bx, bz] = corners[(i + 1) % corners.length]!;
    for (let k = 0; k < per; k++) {
      const x = (ax + (bx - ax) * (k / per)) * 0.91,
        z = (az + (bz - az) * (k / per)) * 0.91;
      if (!fine) {
        s.post(x, z, 0, 0.88, r, r, 3, lens(0.95), false);
        continue;
      }
      s.post(x, z, 0, 0.05, r * 1.6, r * 1.1, 4, lens(1.25), false);
      s.post(x, z, 0.05, 0.86, r, r * 0.92, 5, lens(0.95), false);
      s.box(x - 0.09, x + 0.09, 0.8, 0.88, z - 0.09, z + 0.09, lens(1.2), { bottom: true, top: false });
    }
  });
  s.turned(corners, [[0.89, 0.88], [0.96, 0.88], [0.96, 1], [0.89, 1]], [lens(0.55), lens(1.1), lens(0.9)]);
}

/** Pilasters wrapping the corners of a tier, and with `spine` a wide stepped one up each face. */
function piers(s: Sculpt, spine: boolean) {
  const wall = 0.93;
  for (let turn = 0; turn < 4; turn++)
    s.at(0, 0, 0, (turn * Math.PI) / 2, () => {
      const inner = 1 - 0.13;
      s.box(inner, 1, 0, 1, inner, 1, lens(1.08), { back: false, left: false });
      // The returns that show beside the wall.
      s.quad([1, 0, inner], [wall, 0, inner], [wall, 1, inner], [1, 1, inner], lens(0.8));
      s.quad([inner, 0, wall], [inner, 0, 1], [inner, 1, 1], [inner, 1, wall], lens(0.8));
      if (!spine) return;
      s.box(-0.17, 0.17, 0, 0.985, wall, 0.975, lens(0.98), { back: false });
      s.box(-0.09, 0.09, 0, 1, wall, 1, lens(1.16), { back: false });
    });
}

/** Stepped buttresses at the corners and the middle of each face, with sloped weatherings. */
function buttress(s: Sculpt, fine: boolean) {
  const wall = 1 / PART_REACH.buttress!;
  const one = (x: number, half: number) => {
    if (!fine) {
      s.box(x - half, x + half, 0, 0.9, wall - 0.02, 0.95, lens(1.04), { back: false });
      return;
    }
    const steps = [
      [1, 0, 0.42],
      [0.94, 0.5, 0.74],
      [0.89, 0.8, 0.94],
    ] as const;
    steps.forEach(([z, y0, y1], k) => {
      s.box(x - half, x + half, y0, y1, wall - 0.02, z, lens(1.02), { back: false, top: false });
      const [zn, yn] = k < 2 ? [steps[k + 1]![0], steps[k + 1]![1]] : [wall, 1];
      s.quad([x - half, y1, z], [x + half, y1, z], [x + half, yn, zn], [x - half, yn, zn], lens(1.3));
      s.tri([x + half, y1, z], [x + half, y1, zn], [x + half, yn, zn], lens(0.9));
      s.tri([x - half, y1, zn], [x - half, y1, z], [x - half, yn, zn], lens(0.9));
      s.quad([x + half, y1, zn], [x + half, y1, wall], [x + half, yn, wall], [x + half, yn, zn], lens(0.9));
      s.quad([x - half, y1, wall], [x - half, y1, zn], [x - half, yn, zn], [x - half, yn, wall], lens(0.9));
    });
  };
  for (let turn = 0; turn < 4; turn++) s.at(0, 0, 0, (turn * Math.PI) / 2, () => [-0.74, 0, 0.74].forEach((x) => one(x, 0.075)));
}

/** Rows of balconies on the two broad faces: a slab, a balustrade and dividing screens. */
function balcony(s: Sculpt, fine: boolean) {
  const wall = 1 / PART_REACH.balcony!,
    pitch = 1 / BALCONY_ROWS;
  for (const turn of [0, Math.PI])
    s.at(0, 0, 0, turn, () => {
      for (let row = 0; row < BALCONY_ROWS; row++) {
        const y = row * pitch;
        s.box(-0.64, 0.64, y, y + 0.024, wall, 1, lens(1.3), { back: false, bottom: true });
        // The balustrade is seen from both sides, so it has an inner face too.
        s.box(-0.64, 0.64, y + 0.024, y + 0.095, 0.975, 0.995, lens(0.78), { left: false, right: false });
        if (!fine) continue;
        s.box(-0.01, 0.01, y + 0.024, y + 0.17, wall, 0.985, lens(1.05), { back: false });
        for (const x of [-0.64, 0.62]) s.box(x, x + 0.02, y + 0.024, y + 0.095, wall, 0.985, lens(0.8), { back: false, front: false, top: false });
      }
    });
}

/** An open screen around a tower's top: a kerb, slender posts and a rail. */
function crown(s: Sculpt, sides: Sides, fine: boolean) {
  const corners = outline(sides, 1, 1);
  s.turned(corners, [[0.95, 0], [1, 0.08], [1, 0.34], [0.92, 0.34], [0.92, 0.2]], [lens(0.8), lens(1.1), lens(1.25), lens(0.7)]);
  s.turned(corners, [[0.93, 0.86], [0.99, 0.86], [0.99, 1], [0.93, 1], [0.93, 0.86]], [lens(0.7), lens(1.2), lens(1.3), lens(0.8)]);
  if (!fine) return;
  const per = sides === 4 ? 5 : sides === 8 ? 2 : 1;
  corners.forEach(([ax, az], i) => {
    const [bx, bz] = corners[(i + 1) % corners.length]!;
    for (let k = 0; k < per; k++) {
      const x = (ax + (bx - ax) * (k / per)) * 0.96,
        z = (az + (bz - az) * (k / per)) * 0.96;
      s.at(x, 0, z, Math.atan2(-(bz - az), bx - ax), () => s.box(-0.022, 0.022, 0.34, 0.86, -0.022, 0.022, lens(1.1), { top: false }));
    }
  });
}

/** A modern entrance: glazed doors in a deep frame under a thin canopy on two posts. */
function canopy(s: Sculpt) {
  const frame = lens(0.62);
  s.box(-0.17, 0.17, 0, 0.285, -0.03, 0.035, frame, { back: false });
  for (const x of [-0.145, 0.01]) {
    s.quad([x, 0.015, 0.037], [x + 0.135, 0.015, 0.037], [x + 0.135, 0.25, 0.037], [x, 0.25, 0.037], GLASS);
    s.box(x + 0.06, x + 0.066, 0.03, 0.235, 0.037, 0.043, STEEL, { back: false, top: false });
  }
  s.box(-0.23, 0.23, 0.29, 0.318, -0.02, 0.17, lens(1.3), { back: false, bottom: true });
  s.box(-0.215, 0.215, 0.318, 0.33, -0.02, 0.155, lens(0.9), { back: false });
  for (const x of [-0.2, 0.2]) s.post(x, 0.145, 0, 0.29, 0.009, 0.009, 5, STEEL, false);
}

/** A gabled timber porch over a plank door, on two posts with a step. */
function porch(s: Sculpt) {
  const oak = fixed('#5b4230'),
    door = fixed('#47301f');
  s.box(-0.13, 0.13, 0, 0.03, -0.02, 0.17, STONE, { back: false });
  s.quad([-0.075, 0.03, 0.012], [0.075, 0.03, 0.012], [0.075, 0.27, 0.012], [-0.075, 0.27, 0.012], door);
  for (const x of [-0.1, 0.075]) s.box(x, x + 0.025, 0.03, 0.29, -0.02, 0.02, oak, { back: false, top: false });
  for (const x of [-0.115, 0.115]) s.box(x - 0.012, x + 0.012, 0.03, 0.28, 0.135, 0.159, oak, { top: false });
  // The gable faces the street, so its ridge runs into the wall.
  s.at(0, 0, 0.07, Math.PI / 2, () => s.gable(0.095, 0.15, 0.275, 0.11, 0.018, SLATE, oak, 0.02));
}

/**
 * A bay window: a canted, glazed box on a moulded corbel under a small slate roof. Its frame is
 * paler than the wall, so the box reads as standing forward of it from straight ahead.
 */
function oriel(s: Sculpt) {
  const d = 0.12,
    half = 0.2,
    inner = 0.12;
  const plan: Point[] = [
    [half, 0, -0.02],
    [inner, 0, d],
    [-inner, 0, d],
    [-half, 0, -0.02],
  ];
  const level = (scale: number, y: number, depth = scale): Point[] => plan.map(([x, , z]) => [x * scale, y, z <= 0 ? z : z * depth]);
  const rings = [level(0.72, 0, 0.12), level(0.86, 0.06, 0.55), level(1, 0.1), level(1.06, 0.1), level(1.06, 0.13), level(1, 0.13), level(1, 0.43), level(1.1, 0.43), level(1.1, 0.46), level(0.45, 0.56, 0.1)];
  const frame = lens(1.32);
  const tones = [lens(1), lens(1.12), lens(1.2), lens(1.45), lens(1.45), frame, SLATE_DARK, SLATE, SLATE];
  // An open strip: the wall closes its back.
  for (let k = 0; k + 1 < rings.length; k++)
    for (let i = 0; i < 3; i++) s.quad(rings[k]![i]!, rings[k + 1]![i]!, rings[k + 1]![i + 1]!, rings[k]![i + 1]!, tones[k]!);
  // Panes stand a hair proud of the frame, each window in two lights.
  const pane = (a: Point, b: Point, from: number, to: number) => {
    const nx = b[2] - a[2],
      nz = -(b[0] - a[0]),
      l = Math.hypot(nx, nz) || 1;
    const mix = (t: number, y: number): Point => [a[0] + (b[0] - a[0]) * t - (nx / l) * 0.003, y, a[2] + (b[2] - a[2]) * t - (nz / l) * 0.003];
    for (const [y0, y1] of [[0.18, 0.31], [0.325, 0.4]] as const) s.quad(mix(from, y0), mix(to, y0), mix(to, y1), mix(from, y1), GLASS);
  };
  const [right, front, left, back] = plan as [Point, Point, Point, Point];
  for (const [from, to] of [[0.05, 0.32], [0.365, 0.635], [0.68, 0.95]] as const) pane(left, front, from, to);
  pane(front, right, 0.2, 0.8);
  pane(back, left, 0.2, 0.8);
}

/** A bartizan: corbelled out of the wall, slit windows, and a flared slate cone. */
function turret(s: Sculpt, fine: boolean) {
  const plan = polygon(8, 1, 1, Math.PI / 8);
  if (!fine) {
    s.turned(plan, [[0.1, 0], [0.4, 0.2], [0.43, 0.77], [0.54, 0.76], [0, 1.2]], [lens(0.7), lens(1), SLATE_DARK, SLATE]);
    return;
  }
  s.turned(
    plan,
    [[0.1, 0], [0.4, 0.2], [0.4, 0.66], [0.47, 0.72], [0.47, 0.78], [0.54, 0.76], [0.38, 0.9], [0, 1.2]],
    [lens(0.7), lens(1), lens(0.8), lens(1.15), SLATE_DARK, SLATE, SLATE],
  );
  for (let k = 0; k < 4; k++)
    s.at(0, 0, 0, (k * Math.PI) / 2, () => {
      const z = 0.4 * Math.cos(Math.PI / 8) + 0.004;
      s.quad([-0.035, 0.36, z], [0.035, 0.36, z], [0.035, 0.6, z], [-0.035, 0.6, z], fixed('#2f3238'));
    });
  s.post(0, 0, 1.14, 1.24, 0.03, 0.01, 4, fixed('#c8a24e'));
}

/** A gothic pinnacle: a gabled shaft, a steep spire with crockets, and a finial. */
function pinnacle(s: Sculpt, fine: boolean) {
  const square = outline(4, 1, 1);
  if (!fine) {
    s.turned(square, [[0.26, 0], [0.25, 0.4], [0.13, 0.46], [0, 1]], [lens(1), lens(1.15), lens(1.05)]);
    return;
  }
  s.turned(square, [[0.29, 0], [0.29, 0.05], [0.24, 0.08], [0.24, 0.34]], [lens(1.1), lens(0.9), lens(1)]);
  for (let k = 0; k < 4; k++)
    s.at(0, 0, 0, (k * Math.PI) / 2, () => {
      s.tri([-0.28, 0.32, 0.27], [0.28, 0.32, 0.27], [0, 0.52, 0.2], lens(1.15));
      s.tri([0.28, 0.32, 0.27], [0.1, 0.52, 0], [0, 0.52, 0.2], lens(0.85));
      s.tri([-0.28, 0.32, 0.27], [0, 0.52, 0.2], [-0.1, 0.52, 0], lens(0.85));
    });
  s.turned(polygon(6, 1), [[0.17, 0.4], [0, 1]], [lens(1.05)]);
  for (const [r, y] of [[0.15, 0.56], [0.095, 0.74]] as const) s.turned(polygon(4, 1), [[r * 0.6, y - 0.03], [r + 0.045, y], [r * 0.6, y + 0.04]], [lens(0.85), lens(1.25)]);
}

/** A brick stack with a corbelled head and two clay pots. */
function chimney(s: Sculpt, fine: boolean) {
  const square = outline(4, 1, 1);
  if (!fine) {
    s.turned(square, [[0.3, 0], [0.3, 0.72], [0.36, 0.72], [0.36, 0.9]], [BRICK, lens(0.9), lens(1.1)]);
    s.lid(square, 0.36, 0.9, SOOT);
    return;
  }
  s.turned(square, [[0.34, 0], [0.3, 0.1], [0.3, 0.68], [0.38, 0.75], [0.38, 0.84], [0.3, 0.84]], [lens(0.9), BRICK, BRICK, lens(1.1), SOOT]);
  s.lid(square, 0.3, 0.84, SOOT);
  for (const x of [-0.15, 0.15]) {
    s.post(x, 0, 0.84, 1, 0.1, 0.085, 6, fixed('#b06a48'), false);
    s.at(x, 0, 0, 0, () => void s.lid(polygon(6, 1), 0.085, 0.985, SOOT));
  }
}

/** Rooftop plant: a louvred air handler with two fans, and its duct down to the roof. */
function rooftop(s: Sculpt, fine: boolean) {
  if (!fine) {
    s.box(-0.5, 0.5, 0, 0.78, -0.38, 0.38, STEEL);
    return;
  }
  s.box(-0.52, 0.52, 0, 0.08, -0.4, 0.4, STEEL_DARK);
  s.box(-0.5, 0.5, 0.08, 0.7, -0.38, 0.38, STEEL);
  for (const turn of [0, Math.PI]) s.at(0, 0, 0, turn, () => [0.2, 0.33, 0.46, 0.59].forEach((y) => void s.quad([-0.44, y, 0.384], [0.44, y, 0.384], [0.44, y + 0.06, 0.39], [-0.44, y + 0.06, 0.39], STEEL_DARK)));
  for (const x of [-0.25, 0.25])
    s.at(x, 0, 0, 0, () => {
      const plan = polygon(6, 1);
      s.turned(plan, [[0.21, 0.7], [0.21, 0.84], [0.17, 0.84], [0.17, 0.75]], [fixed('#c0c5c8'), STEEL, STEEL_DARK]);
      s.lid(plan, 0.17, 0.75, fixed('#2f3438'));
      s.at(0, 0, 0, 0.4, () => {
        for (let k = 0; k < 2; k++) s.at(0, 0, 0, (k * Math.PI) / 2, () => void s.box(-0.165, 0.165, 0.775, 0.79, -0.025, 0.025, STEEL, { left: false, right: false, front: false, back: false }));
      });
    });
}
