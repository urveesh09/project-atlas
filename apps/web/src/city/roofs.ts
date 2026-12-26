import type * as THREE from 'three';
import type { FileRole } from '@atlas/schema';
import { Sculpt, fixed, outline, polygon, shade, tiled, type Point, type Sides, type Tone } from './sculpt';
import type { ThemeSpec } from './themes';

/**
 * Role roofs (plan §11.1, ADR-110). The roof is the one part of a building whose shape is data:
 * it says what kind of file stands below, as the legend does. Every style keeps that reading:
 *
 * - source (△): the only roof that rises to a point over a tall building;
 * - test (⬡): six sides under a flat top;
 * - declaration (▱): a thin flat slab;
 * - config, asset and opaque kiosks (□): small and low; asset files keep an eight-sided cone.
 *
 * Roofs are built around y = 0, which the renderer puts 0.45 above the encoded height, so the
 * top of the wall is at y = `WALL_TOP`. None reaches the missing-value cross at y 0.3 with more
 * than a thin finial. Plans are for a wall of half extent 0.44; the renderer fits them.
 */
const WALL_TOP = -0.1;
const GOLD = fixed('#c8a24e');

/** A role's colour as a vertex tone, so finials and glass on the same roof can differ from it. */
const scaleTone = (tone: Tone, k: number): Tone => ({ ...tone, r: tone.r * k, g: tone.g * k, b: tone.b * k });

/** Source roofs follow the plan of the tower they crown: a pyramid on four sides, a spire on a ring. */
export function sourceRoofGeometry(style: ThemeSpec['sourceRoof'], sides: Sides, tone: Tone = shade(1)): THREE.BufferGeometry {
  if (style === 'pavilion') return pavilionRoofGeometry(sides, tone);
  const s = new Sculpt();
  const plan = apothemOutline(sides);
  // The renderer turns source roofs by an eighth of a turn, as three's four-sided cone needs.
  s.at(0, 0, 0, -Math.PI / 4, () => (style === 'lantern' ? lantern(s, plan, tone) : spire(s, plan, sides, tone)));
  return s.build();
}

/** An outline whose flat sides, not its corners, are at distance 1: it fits walls of any plan alike. */
function apothemOutline(sides: Sides): [number, number][] {
  const r = sides === 4 ? 1 : 1 / Math.cos(Math.PI / sides);
  return outline(sides, r, r);
}

/** Modern: a metal hipped crown with raised seams, a glazed lantern and a short mast. */
function lantern(s: Sculpt, plan: [number, number][], tone: Tone) {
  s.turned(
    plan,
    [[0.44, -0.2], [0.475, -0.17], [0.475, -0.08], [0.435, -0.08], [0.12, 0.13]],
    [scaleTone(tone, 0.7), scaleTone(tone, 1.35), scaleTone(tone, 1.2), tone],
  );
  s.turned(plan, [[0.1, 0.12], [0.1, 0.2]], [fixed('#d9e4e6')]);
  s.turned(plan, [[0.1, 0.2], [0.13, 0.2], [0.13, 0.215], [0, 0.275]], [scaleTone(tone, 0.8), scaleTone(tone, 1.3), scaleTone(tone, 1.1)]);
  s.post(0, 0, 0.26, 0.34, 0.012, 0.005, 4, fixed('#9aa3a8'), false);
  for (const [x, z] of plan) s.bar([x * 0.435, -0.072, z * 0.435], [x * 0.12, 0.138, z * 0.12], 0.018, 0.018, scaleTone(tone, 1.35));
}

/** Western: a steep slate spire with bell-cast eaves, dormers on its four faces and a finial. */
function spire(s: Sculpt, plan: [number, number][], sides: Sides, tone: Tone) {
  s.turned(
    plan,
    [[0.42, -0.14], [0.505, -0.165], [0.505, -0.135], [0.42, -0.07], [0, 0.275]],
    [scaleTone(tone, 0.55), scaleTone(tone, 1.3), tiled(tone), tiled(tone)],
  );
  s.post(0, 0, 0.23, 0.265, 0.03, 0.022, 5, GOLD);
  s.post(0, 0, 0.265, 0.34, 0.01, 0.002, 4, GOLD, false);
  if (sides !== 4) return;
  const slope = (y: number) => (0.42 * (0.275 - y)) / 0.345;
  for (let turn = 0; turn < 4; turn++)
    s.at(0, 0, 0, (turn * Math.PI) / 2, () => {
      const z = 0.4,
        w = 0.05,
        [y0, y1, y2] = [-0.062, 0.02, 0.065];
      s.quad([-w, y0, z], [w, y0, z], [w, y1, z], [-w, y1, z], fixed('#d8cdb6'));
      s.tri([-w, y1, z], [w, y1, z], [0, y2, z], fixed('#d8cdb6'));
      s.quad([-0.028, y0 + 0.02, z + 0.002], [0.028, y0 + 0.02, z + 0.002], [0.028, y1, z + 0.002], [-0.028, y1, z + 0.002], fixed('#39495a'));
      s.tri([w, y0, z], [w, y1, slope(y1)], [w, y1, z], scaleTone(tone, 0.8));
      s.tri([-w, y0, z], [-w, y1, z], [-w, y1, slope(y1)], scaleTone(tone, 0.8));
      const e = w + 0.016,
        lip = z + 0.015;
      s.quad([0, y2 + 0.012, lip], [e, y1 - 0.006, lip], [e, y1 - 0.006, slope(y1) - 0.01], [0, y2 + 0.012, slope(y2) - 0.01], scaleTone(tone, 1.15));
      s.quad([-e, y1 - 0.006, lip], [0, y2 + 0.012, lip], [0, y2 + 0.012, slope(y2) - 0.01], [-e, y1 - 0.006, slope(y1) - 0.01], scaleTone(tone, 1.15));
    });
}

/**
 * Eastern: a pointed roof with concave slopes, upturned corners, ridges down its hips and a
 * finial. Its footprint and height match the plain pyramid's (half 0.48, 0.44 high).
 */
export function pavilionRoofGeometry(sides: Sides = 4, tone: Tone = shade(1)): THREE.BufferGeometry {
  const s = new Sculpt();
  const corners = apothemOutline(sides);
  const steps = sides === 4 ? 4 : sides === 8 ? 2 : 1;
  const curl = sides === 12 ? 0 : 1;
  const ring = (r: number, y: number, lift: number, bow = 0): Point[] =>
    corners.flatMap(([ax, az], i) => {
      const [bx, bz] = corners[(i + 1) % corners.length]!;
      return Array.from({ length: steps }, (_, k): Point => {
        const t = k / steps,
          away = 2 * t - 1,
          q = r * (1 - bow * (1 - away * away));
        return [(ax + (bx - ax) * t) * q, y + curl * lift * away ** 4, (az + (bz - az) * t) * q];
      });
    });
  s.at(0, 0, 0, -Math.PI / 4, () => {
    s.loft(
      [ring(0.4, -0.15, 0), ring(0.5, -0.19, 0.06, 0.03), ring(0.5, -0.16, 0.06, 0.03), ring(0.42, -0.085, 0.015), ring(0.21, 0.035, 0), ring(0.07, 0.17, 0)],
      [scaleTone(tone, 0.8), scaleTone(tone, 1.7), tiled(tone), tiled(tone), tiled(tone)],
    );
    s.lid(corners, 0.07, 0.17, tone);
    s.turned(polygon(6, 1), [[0.05, 0.165], [0.05, 0.185], [0.022, 0.195], [0.036, 0.22], [0.02, 0.245], [0, 0.265]], [GOLD]);
    if (sides === 12) return;
    const line = [
      [0.07, 0.17],
      [0.21, 0.035],
      [0.42, -0.07],
      [0.488, -0.1],
    ] as const;
    for (const [x, z] of corners) for (let k = 0; k + 1 < line.length; k++) s.bar([x * line[k]![0], line[k]![1] + 0.006, z * line[k]![0]], [x * line[k + 1]![0], line[k + 1]![1] + 0.006, z * line[k + 1]![0]], 0.03, 0.03, scaleTone(tone, 1.55));
  });
  return s.build();
}

/** The roof of a role other than source. Modern roofs are flat decks; fantasy ones flat-topped hips. */
export function roleRoofGeometry(role: Exclude<FileRole, 'source'>, style: ThemeSpec['sourceRoof'], tone: Tone = shade(1)): THREE.BufferGeometry {
  const s = new Sculpt();
  const modern = style === 'lantern';
  const edge = scaleTone(tone, 1.4),
    dark = scaleTone(tone, 0.6),
    slope = tiled(tone);
  const square = outline(4, 1, 1);
  if (role === 'test') {
    const hex = polygon(6, 1);
    if (modern) {
      s.turned(hex, [[0.45, WALL_TOP - 0.02], [0.45, -0.04], [0.4, -0.04], [0.4, 0.06], [0.45, 0.06], [0.45, 0.115], [0.39, 0.115], [0.39, 0.075]], [tone, edge, dark, dark, edge, edge, dark]);
      s.lid(hex, 0.39, 0.075, tone);
      // A pale landing ring and its bar, painted on the deck.
      s.loft([polygon(12, 0.27).map(([x, z]) => [x, 0.079, z] as const), polygon(12, 0.23).map(([x, z]) => [x, 0.079, z] as const)], [fixed('#d8dcd6')]);
      s.box(-0.02, 0.02, 0.07, 0.079, -0.12, 0.12, fixed('#d8dcd6'), { left: false, right: false, front: false, back: false });
    } else {
      s.turned(hex, [[0.38, -0.1], [0.485, WALL_TOP - 0.03], [0.485, -0.095], [0.33, 0.045], [0.36, 0.045], [0.36, 0.1], [0.3, 0.1]], [dark, edge, slope, dark, edge, edge]);
      s.lid(hex, 0.3, 0.1, tone);
    }
  } else if (role === 'asset') {
    const octagon = polygon(8, 1, 1, Math.PI / 8);
    s.turned(octagon, [[0.4, -0.12], [0.48, -0.13], [0.48, -0.1], [0.3, 0.005], [0, 0.15]], [dark, edge, slope, slope]);
    s.post(0, 0, 0.12, 0.19, 0.022, 0.006, 5, modern ? edge : GOLD);
  } else if (role === 'declaration') {
    s.turned(square, modern ? [[0.465, WALL_TOP - 0.01], [0.465, -0.01], [0.43, 0.03]] : [[0.44, WALL_TOP], [0.5, -0.09], [0.5, -0.06], [0.4, 0.03]], modern ? [edge, tone] : [dark, edge, slope]);
    s.lid(square, modern ? 0.43 : 0.4, 0.03, tone);
  } else {
    const r = role === 'config' ? 0.3 : 0.465;
    if (modern) {
      s.turned(square, [[r, WALL_TOP - 0.01], [r, 0.08], [r - 0.045, 0.08], [r - 0.045, 0.01]], [tone, edge, dark]);
      s.lid(square, r - 0.045, 0.01, scaleTone(tone, 0.85));
      if (role === 'config') {
        // A plant screen: louvres on every side and a fan in the well.
        for (let turn = 0; turn < 4; turn++) s.at(0, 0, 0, (turn * Math.PI) / 2, () => [-0.06, -0.015, 0.03].forEach((y) => void s.quad([-0.23, y, 0.302], [0.23, y, 0.302], [0.23, y + 0.022, 0.308], [-0.23, y + 0.022, 0.308], dark)));
        s.post(0, 0, 0.01, 0.05, 0.14, 0.14, 8, dark);
      } else {
        s.box(-0.3, -0.08, 0.01, 0.075, -0.3, -0.12, edge);
        for (const [x, z] of [[0.2, 0.18], [0.3, 0.18], [0.25, -0.22]] as const) s.post(x, z, 0.01, 0.085, 0.03, 0.03, 6, dark);
      }
    } else {
      const over = role === 'config' ? 0.48 : 0.515,
        deck = role === 'config' ? 0.42 : 0.62;
      s.turned(square, [[over - 0.1, WALL_TOP], [over, -0.115], [over, -0.085], [over * deck, 0.035], [over * (deck + 0.04), 0.035], [over * (deck + 0.04), 0.085], [over * (deck - 0.06), 0.085], [over * (deck - 0.06), 0.06]], [dark, edge, slope, dark, edge, edge, dark]);
      s.lid(square, over * (deck - 0.06), 0.06, tone);
    }
  }
  return s.build();
}
