import type * as THREE from 'three';
import { eave } from './parts';
import { Sculpt, fixed, lens, polygon, tiled, type Point, type Tone } from './sculpt';
import type { LampKind, ThemeSpec } from './themes';

/**
 * The town around the buildings (ADR-041, reshaped in ADR-110): lamps, package walls with their
 * corner towers and gates, bridges, lotus, boats and harbour depots. All of it is decoration in
 * its own colours, standing on y = 0.
 */

const IRON = fixed('#3d434a');
const GLOW = fixed('#fff0c2');
const STONE = fixed('#b9b2a4');
const STONE_LIGHT = fixed('#cfc8b9');
const STONE_DARK = fixed('#8f8778');
const VERMILION = fixed('#b4553f');
const VERMILION_DARK = fixed('#8d3f2f');
const GOLD = fixed('#c8a24e');
const TEAL = fixed('#2f5d62');
const SLATE = fixed('#4d5967');
const SLATE_LIGHT = fixed('#66727f');
const DARK = fixed('#3a332c');
const OAK = fixed('#6a4f39');
const OAK_LIGHT = fixed('#8a6a4c');

const scaleTone = (tone: Tone, k: number): Tone => ({ ...tone, r: tone.r * k, g: tone.g * k, b: tone.b * k });
const gold = (k: number) => scaleTone(GOLD, k);

export function lampGeometry(kind: LampKind): THREE.BufferGeometry {
  const s = new Sculpt();
  if (kind === 'street') {
    s.post(0, 0, 0, 0.07, 0.024, 0.019, 6, IRON);
    s.post(0, 0, 0.07, 0.56, 0.012, 0.009, 5, IRON, false);
    s.bar([0, 0.555, 0], [0.045, 0.61, 0], 0.014, 0.014, IRON);
    s.bar([0.04, 0.607, 0], [0.13, 0.62, 0], 0.012, 0.012, IRON);
    s.box(0.1, 0.2, 0.612, 0.628, -0.024, 0.024, IRON);
    s.quad([0.108, 0.611, -0.019], [0.192, 0.611, -0.019], [0.192, 0.611, 0.019], [0.108, 0.611, 0.019], GLOW);
  } else if (kind === 'lantern') {
    const square = polygon(4, 1, 1, Math.PI / 4);
    s.turned(polygon(6, 1), [[0.085, 0], [0.085, 0.022], [0.045, 0.04], [0.03, 0.06], [0.03, 0.14], [0.07, 0.17], [0.07, 0.188], [0, 0.188]], [STONE, STONE_LIGHT, STONE]);
    s.box(-0.04, 0.04, 0.188, 0.262, -0.04, 0.04, GLOW, { top: false });
    for (const x of [-0.042, 0.042]) for (const z of [-0.042, 0.042]) s.box(x - 0.01, x + 0.01, 0.188, 0.262, z - 0.01, z + 0.01, STONE, { top: false });
    s.turned(square, [[0.07, 0.262], [0.125, 0.258], [0.125, 0.272], [0.055, 0.305], [0.016, 0.33], [0.026, 0.345], [0, 0.37]], [STONE_DARK, STONE_LIGHT, STONE, STONE, STONE_LIGHT]);
  } else {
    s.post(0, 0, 0, 0.06, 0.03, 0.02, 6, IRON);
    s.post(0, 0, 0.06, 0.42, 0.012, 0.01, 5, IRON, false);
    s.bar([-0.045, 0.37, 0], [0.045, 0.37, 0], 0.01, 0.01, IRON);
    const square = polygon(4, 1, 1, Math.PI / 4);
    s.turned(square, [[0.02, 0.42], [0.034, 0.43], [0.034, 0.438]], [IRON]);
    s.turned(square, [[0.028, 0.438], [0.046, 0.515]], [GLOW]);
    s.turned(square, [[0.046, 0.512], [0.062, 0.512], [0.03, 0.548], [0.008, 0.56], [0, 0.6]], [IRON]);
  }
  return s.build();
}

/** Height of a town wall's top, where a western wall's merlons stand. */
export const TOWN_WALL_HEIGHT = 0.3;

/**
 * One cell of town wall along x, stretched to a segment's length: a battered stone wall under a
 * string course, or a red wall on a stone plinth under a ridged coping of glazed tiles.
 */
export function townWallGeometry(walls: 'eastern' | 'western'): THREE.BufferGeometry {
  const s = new Sculpt();
  /** Levels of half thickness and height, mirrored about the wall's line. */
  const run = (levels: readonly (readonly [half: number, y: number])[], tones: readonly Tone[]) => {
    for (let k = 0; k + 1 < levels.length; k++) {
      const [a, y0] = levels[k]!,
        [b, y1] = levels[k + 1]!,
        tone = tones[Math.min(k, tones.length - 1)]!;
      s.quad([-0.5, y0, a], [0.5, y0, a], [0.5, y1, b], [-0.5, y1, b], tone);
      s.quad([0.5, y0, -a], [-0.5, y0, -a], [-0.5, y1, -b], [0.5, y1, -b], tone);
      if (y1 === y0) continue;
      s.quad([0.5, y0, a], [0.5, y0, -a], [0.5, y1, -b], [0.5, y1, b], tone);
      s.quad([-0.5, y0, -a], [-0.5, y0, a], [-0.5, y1, b], [-0.5, y1, -b], tone);
    }
  };
  if (walls === 'western')
    run(
      [[0.095, 0], [0.07, 0.08], [0.066, 0.235], [0.08, 0.25], [0.08, TOWN_WALL_HEIGHT], [0, TOWN_WALL_HEIGHT]],
      [STONE_DARK, STONE, STONE_LIGHT, STONE, STONE_LIGHT],
    );
  else
    run(
      [[0.09, 0], [0.09, 0.05], [0.066, 0.05], [0.066, 0.225], [0.075, 0.225], [0.12, 0.235], [0.12, 0.25], [0.022, 0.305], [0.022, 0.325], [0, 0.325]],
      [STONE, STONE_LIGHT, VERMILION, TEAL, gold(0.6), gold(1.25), tiled(gold(0.95)), gold(1.2), gold(1.3)],
    );
  return s.build();
}

/** A merlon with a sloped coping, for the top of a western town wall. */
export function merlonGeometry(): THREE.BufferGeometry {
  const s = new Sculpt();
  const e = 0.09,
    d = 0.072;
  s.box(-e, e, 0, 0.092, -d, d, STONE, { top: false });
  s.quad([-e, 0.092, d], [e, 0.092, d], [e, 0.118, 0], [-e, 0.118, 0], STONE_LIGHT).quad([e, 0.092, -d], [-e, 0.092, -d], [-e, 0.118, 0], [e, 0.118, 0], STONE_LIGHT);
  s.tri([e, 0.092, d], [e, 0.092, -d], [e, 0.118, 0], STONE_LIGHT).tri([-e, 0.092, -d], [-e, 0.092, d], [-e, 0.118, 0], STONE_LIGHT);
  return s.build();
}

/** A round stone tower with a battered foot, slit windows, a corbelled head and a flared slate cone. */
function drum(s: Sculpt, r: number, wall: number, top: number) {
  const plan = polygon(12, 1, 1, Math.PI / 12);
  s.turned(
    plan,
    [[r * 1.16, 0], [r, 0.1], [r, wall - 0.09], [r * 1.15, wall - 0.03], [r * 1.15, wall + 0.02], [r * 1.34, wall], [r * 1.3, wall + 0.02], [r * 0.86, wall + 0.12], [0, top]],
    [STONE_DARK, STONE, STONE_LIGHT, STONE, DARK, SLATE_LIGHT, SLATE, SLATE],
  );
  for (let k = 0; k < 4; k++)
    s.at(0, 0, 0, (k * Math.PI) / 2 + Math.PI / 4, () => {
      const z = r * Math.cos(Math.PI / 12) + 0.003;
      s.quad([-0.012, wall * 0.42, z], [0.012, wall * 0.42, z], [0.012, wall * 0.64, z], [-0.012, wall * 0.64, z], DARK);
    });
  s.post(0, 0, top - 0.03, top + 0.05, 0.014, 0.004, 4, GOLD, false);
}

/** A tiled roof over a hall or a gate: the flared skirt of an eave under a ridged gable. */
function tiledRoof(s: Sculpt, y: number, hx: number, hz: number, height: number, tone: (value: number) => Tone) {
  s.scaled(0, y, 0, hx, height, hz, () => eave(s, 4, true, tone));
  s.gable(hx * 0.64, hz * 0.7, y + height * 0.97, height * 0.75, 0.012, tone(1), tone(0.75), hx * 0.05);
  // The ridge, with a horn at each end.
  const top = y + height * 1.72 + 0.012,
    L = hx * 0.7;
  s.box(-L, L, top - 0.012, top + 0.02, -0.014, 0.014, tone(1.4));
  for (const x of [-L, L - 0.03]) s.box(x, x + 0.03, top + 0.02, top + 0.05, -0.012, 0.012, tone(1.4));
}

/** Corner tower of a package's town wall. */
export function cornerGeometry(walls: 'eastern' | 'western'): THREE.BufferGeometry {
  const s = new Sculpt();
  if (walls === 'western') {
    drum(s, 0.27, 0.6, 1.02);
    return s.build();
  }
  // Two red storeys on a stone base, each under a flared roof, with a pointed cap.
  const square = polygon(4, Math.SQRT2, Math.SQRT2, Math.PI / 4);
  s.turned(square, [[0.29, 0], [0.29, 0.05], [0.26, 0.08], [0.21, 0.08], [0.21, 0.4]], [STONE, STONE_LIGHT, STONE_LIGHT, VERMILION]);
  for (let k = 0; k < 4; k++)
    s.at(0, 0, 0, (k * Math.PI) / 2, () => {
      s.quad([-0.12, 0.15, 0.213], [0.12, 0.15, 0.213], [0.12, 0.31, 0.213], [-0.12, 0.31, 0.213], DARK);
      for (const x of [-0.06, 0, 0.06]) s.box(x - 0.006, x + 0.006, 0.15, 0.31, 0.213, 0.219, VERMILION, { back: false, top: false });
      s.box(-0.215, -0.185, 0.08, 0.36, 0.185, 0.225, VERMILION_DARK, { back: false, top: false });
    });
  s.scaled(0, 0.35, 0, 0.37, 0.16, 0.37, () => eave(s, 4, true, gold));
  s.box(-0.15, 0.15, 0.48, 0.62, -0.15, 0.15, VERMILION, { top: false });
  s.scaled(0, 0.59, 0, 0.27, 0.13, 0.27, () => eave(s, 4, true, gold));
  s.turned(square, [[0.19, 0.715], [0.1, 0.78], [0.03, 0.87]], [gold(1), gold(1.05)]);
  s.turned(polygon(5, 1), [[0.03, 0.86], [0.045, 0.9], [0.012, 0.93], [0, 0.97]], [gold(1.3)]);
  return s.build();
}

/** A gate in a package's south wall: an eastern paifang, or a western gatehouse. */
export function gateGeometry(walls: 'eastern' | 'western'): THREE.BufferGeometry {
  const s = new Sculpt();
  if (walls === 'western') {
    s.arch(-0.34, 0.34, 0.45, -0.15, 0.15, 0.115, 0.17, STONE, STONE_DARK);
    // Voussoirs around the arch, a string course and battlements over it.
    for (const side of [0, Math.PI])
      s.at(0, 0, 0, side, () => {
        for (let k = 0; k < 7; k++) {
          const a0 = Math.PI - (Math.PI * k) / 7,
            a1 = Math.PI - (Math.PI * (k + 1)) / 7;
          const p = (a: number, r: number): Point => [r * Math.cos(a), 0.17 + r * Math.sin(a), 0.153];
          s.quad(p(a0, 0.115), p(a1, 0.115), p(a1, 0.15), p(a0, 0.15), k % 2 ? STONE_DARK : STONE_LIGHT);
        }
        s.box(-0.34, 0.34, 0.41, 0.45, 0.15, 0.17, STONE_LIGHT, { back: false, bottom: true });
        for (const x of [-0.26, -0.087, 0.087, 0.26]) s.box(x - 0.05, x + 0.05, 0.45, 0.53, 0.1, 0.17, STONE);
        // A banner to each side of the way through.
        for (const x of [-0.235, 0.235]) {
          s.quad([x - 0.035, 0.2, 0.156], [x + 0.035, 0.2, 0.156], [x + 0.035, 0.37, 0.156], [x - 0.035, 0.37, 0.156], fixed('#7d3135'));
          s.tri([x, 0.165, 0.156], [x + 0.035, 0.2, 0.156], [x - 0.035, 0.2, 0.156], fixed('#7d3135'));
          s.box(x - 0.045, x + 0.045, 0.37, 0.378, 0.15, 0.162, OAK, { back: false });
        }
      });
    // The raised portcullis.
    for (const x of [-0.075, -0.025, 0.025, 0.075]) s.box(x - 0.006, x + 0.006, 0.17, 0.29, -0.006, 0.006, IRON, { top: false, bottom: true });
    s.box(-0.112, 0.112, 0.205, 0.217, -0.008, 0.008, IRON, { left: false, right: false, bottom: true });
    for (const x of [-0.47, 0.47]) s.at(x, 0, 0, 0, () => drum(s, 0.175, 0.64, 0.98));
    // Short curtain walls join the towers to the town wall on either side.
    s.box(-0.72, -0.6, 0, TOWN_WALL_HEIGHT, -0.066, 0.066, STONE).box(0.6, 0.72, 0, TOWN_WALL_HEIGHT, -0.066, 0.066, STONE);
    return s.build();
  }
  for (const x of [-0.56, -0.21, 0.21, 0.56]) {
    const inner = Math.abs(x) < 0.3,
      top = inner ? 0.56 : 0.42;
    // Drum stones brace each column before and behind.
    s.box(x - 0.045, x + 0.045, 0, 0.04, -0.12, 0.12, STONE).box(x - 0.028, x + 0.028, 0.04, 0.12, -0.1, 0.1, STONE_LIGHT);
    s.post(x, 0, 0.04, top, 0.028, 0.026, 8, VERMILION, false);
  }
  const beam = (x0: number, x1: number, y: number, h: number, tone: Tone, d = 0.03) => s.box(x0, x1, y, y + h, -d, d, tone, { bottom: true });
  beam(-0.6, -0.21, 0.3, 0.04, TEAL);
  beam(0.21, 0.6, 0.3, 0.04, TEAL);
  beam(-0.6, -0.21, 0.36, 0.05, TEAL);
  beam(0.21, 0.6, 0.36, 0.05, TEAL);
  beam(-0.25, 0.25, 0.36, 0.045, TEAL);
  beam(-0.25, 0.25, 0.49, 0.06, TEAL);
  // The name board between the lintels; it is blank, since labels name packages.
  s.box(-0.1, 0.1, 0.41, 0.49, -0.022, 0.022, gold(1.1), { bottom: true });
  s.box(-0.085, 0.085, 0.42, 0.48, -0.026, 0.026, fixed('#25404a'), { left: false, right: false, top: false });
  for (const x of [-0.17, 0.17]) s.box(x - 0.02, x + 0.02, 0.41, 0.49, -0.015, 0.015, VERMILION_DARK, { top: false });
  tiledRoof(s, 0.55, 0.36, 0.14, 0.09, gold);
  for (const x of [-0.4, 0.4]) s.at(x, 0, 0, 0, () => tiledRoof(s, 0.41, 0.23, 0.125, 0.075, gold));
  return s.build();
}

/** An arched footbridge one unit long (along z): stone arch, stepped deck and vermilion rails. */
export function bridgeGeometry(): THREE.BufferGeometry {
  const s = new Sculpt();
  const steps = 10,
    w = 0.13;
  const deck = (t: number) => 0.035 + 0.15 * Math.sin(Math.PI * t);
  const under = (t: number) => Math.max(0, 0.15 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.12) / 0.76))) - 0.02);
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps,
      t1 = (i + 1) / steps,
      z0 = t0 - 0.5,
      z1 = t1 - 0.5;
    const [y0, y1, u0, u1] = [deck(t0), deck(t1), under(t0), under(t1)];
    s.quad([-w, y1, z1], [w, y1, z1], [w, y0, z0], [-w, y0, z0], i % 2 ? STONE_LIGHT : fixed('#ddd6c6'));
    s.quad([w, u0, z0], [w, y0, z0], [w, y1, z1], [w, u1, z1], STONE);
    s.quad([-w, u1, z1], [-w, y1, z1], [-w, y0, z0], [-w, u0, z0], STONE);
    s.quad([-w, u0, z0], [w, u0, z0], [w, u1, z1], [-w, u1, z1], STONE_DARK);
    for (const x of [-w + 0.012, w - 0.012]) {
      s.bar([x, y0 + 0.085, z0], [x, y1 + 0.085, z1], 0.018, 0.016, VERMILION);
      s.bar([x, y0 + 0.045, z0], [x, y1 + 0.045, z1], 0.01, 0.01, VERMILION_DARK);
    }
  }
  for (let i = 0; i <= steps; i += 2)
    for (const x of [-w + 0.012, w - 0.012]) {
      const y = deck(i / steps),
        z = Math.min(0.485, Math.max(-0.485, i / steps - 0.5));
      s.box(x - 0.012, x + 0.012, y - 0.01, y + 0.105, z - 0.012, z + 0.012, VERMILION);
      s.box(x - 0.015, x + 0.015, y + 0.105, y + 0.12, z - 0.015, z + 0.015, gold(1.1));
    }
  return s.build();
}

/** A lotus: a notched pad, slightly dished, with an open pink flower. */
export function lotusGeometry(): THREE.BufferGeometry {
  const s = new Sculpt();
  const pad = fixed('#4f8a4b'),
    rim = fixed('#6aa35d');
  for (let k = 0; k < 9; k++) {
    // The tenth wedge is the notch.
    const a = 0.35 + (k * Math.PI * 1.8) / 9,
      b = 0.35 + ((k + 1) * Math.PI * 1.8) / 9;
    const p = (angle: number, r: number, y: number): Point => [r * Math.cos(angle), y, r * Math.sin(angle)];
    s.tri([0, 0.002, 0], p(b, 0.055, 0.003), p(a, 0.055, 0.003), pad);
    s.quad(p(a, 0.055, 0.003), p(b, 0.055, 0.003), p(b, 0.074, 0.011), p(a, 0.074, 0.011), rim);
  }
  for (const [r, y, tone, turn] of [[0.034, 0.03, fixed('#f1a9bd'), 0], [0.02, 0.042, fixed('#f8cdd8'), 0.6]] as const)
    for (let k = 0; k < 5; k++) {
      const a = turn + (k * Math.PI * 2) / 5;
      const tip: Point = [0.012 + r * Math.cos(a), y, 0.008 + r * Math.sin(a)];
      const side = (d: number): Point => [0.012 + r * 0.5 * Math.cos(a + d), 0.012, 0.008 + r * 0.5 * Math.sin(a + d)];
      s.tri(side(0.75), side(-0.75), tip, tone).tri(side(-0.75), side(0.75), tip, scaleTone(tone, 0.9));
    }
  s.post(0.012, 0.008, 0.01, 0.026, 0.008, 0.006, 5, fixed('#e8c65a'));
  return s.build();
}

/** A hull along x with its bow at +x: stations of half width, keel, gunwale and deck. */
function hull(s: Sculpt, stations: readonly (readonly [x: number, half: number, keel: number, top: number])[], plank: Tone, strake: Tone, deck: Tone) {
  for (let k = 0; k + 1 < stations.length; k++) {
    const [x0, w0, l0, t0] = stations[k]!,
      [x1, w1, l1, t1] = stations[k + 1]!;
    for (const side of [1, -1] as const) {
      const strip = (a: number, b: number, h0: number, g0: number, h1: number, g1: number, tone: Tone) => {
        const p: [Point, Point, Point, Point] = [[x0, h0, a * w0 * side], [x1, h1, a * w1 * side], [x1, g1, b * w1 * side], [x0, g0, b * w0 * side]];
        if (side > 0) s.quad(...p, tone);
        else s.quad(p[3], p[2], p[1], p[0], tone);
      };
      strip(0.5, 0.92, l0, l0 + (t0 - l0) * 0.62, l1, l1 + (t1 - l1) * 0.62, plank);
      strip(0.92, 1, l0 + (t0 - l0) * 0.62, t0, l1 + (t1 - l1) * 0.62, t1, strake);
    }
    const d0 = t0 - 0.03,
      d1 = t1 - 0.03;
    s.quad([x0, d0, w0 * 0.96], [x1, d1, w1 * 0.96], [x1, d1, -w1 * 0.96], [x0, d0, -w0 * 0.96], deck);
  }
  const [x, w, low, top] = stations[0]!;
  s.quad([x, low, -w * 0.5], [x, low, w * 0.5], [x, top, w], [x, top, -w], strake);
}

/** A sail as a shallow curved strip between two edges, seen from both sides. */
function sail(s: Sculpt, luff: readonly Point[], leech: readonly Point[], belly: number, tone: Tone) {
  const middle = luff.map((p, i): Point => [(p[0] + leech[i]![0]) / 2, (p[1] + leech[i]![1]) / 2, (p[2] + leech[i]![2]) / 2 + belly]);
  for (const [a, b] of [[luff, middle], [middle, leech]] as const)
    for (let i = 0; i + 1 < a.length; i++) {
      s.quad(a[i]!, b[i]!, b[i + 1]!, a[i + 1]!, tone);
      s.quad(a[i + 1]!, b[i + 1]!, b[i]!, a[i]!, scaleTone(tone, 0.92));
    }
}

/**
 * A sailing boat about 1.5 long with its bow at +x: a modern sloop, an eastern junk with battened
 * sails, or a western cog under a square sail. The instance colour tints only the sails.
 */
export function boatGeometry(kind: ThemeSpec['boat'] = 'sloop'): THREE.BufferGeometry {
  const s = new Sculpt();
  if (kind === 'sloop') {
    hull(s, [[-0.72, 0.13, -0.02, 0.13], [-0.35, 0.2, -0.05, 0.12], [0.15, 0.2, -0.05, 0.13], [0.5, 0.12, -0.03, 0.16], [0.8, 0.005, 0.04, 0.2]], fixed('#f2f1ec'), fixed('#2e5b7d'), fixed('#c39a68'));
    s.box(-0.3, 0.12, 0.09, 0.19, -0.1, 0.1, fixed('#f5f4ef'));
    for (const z of [0.101, -0.101]) s.quad(...((z > 0 ? [[-0.25, 0.12, z], [0.07, 0.12, z], [0.07, 0.165, z], [-0.25, 0.165, z]] : [[0.07, 0.12, z], [-0.25, 0.12, z], [-0.25, 0.165, z], [0.07, 0.165, z]]) as [Point, Point, Point, Point]), fixed('#31404d'));
    s.post(0.14, 0, 0.1, 1.62, 0.014, 0.008, 5, fixed('#c9ced1'), false);
    s.bar([0.14, 0.26, 0], [-0.6, 0.25, 0], 0.018, 0.018, fixed('#c9ced1'));
    sail(s, [[0.12, 0.28, 0], [0.12, 0.95, 0], [0.125, 1.56, 0]], [[-0.58, 0.28, 0], [-0.3, 0.95, 0], [0.11, 1.56, 0]], 0.05, lens(1));
    sail(s, [[0.76, 0.22, 0], [0.47, 0.72, 0], [0.17, 1.3, 0]], [[0.17, 0.26, 0], [0.17, 0.74, 0], [0.165, 1.3, 0]], 0.05, lens(0.96));
  } else if (kind === 'junk') {
    hull(s, [[-0.74, 0.19, 0.04, 0.34], [-0.45, 0.22, -0.04, 0.22], [0.15, 0.22, -0.05, 0.15], [0.52, 0.17, -0.02, 0.2], [0.76, 0.1, 0.08, 0.3]], OAK, fixed('#8d3f2f'), OAK_LIGHT);
    s.quad([0.76, 0.08, 0.05], [0.76, 0.08, -0.05], [0.76, 0.3, -0.1], [0.76, 0.3, 0.1], fixed('#8d3f2f'));
    s.box(-0.62, -0.32, 0.18, 0.36, -0.14, 0.14, fixed('#a8584a'));
    s.gable(0.16, 0.18, 0.36, 0.07, 0.014, fixed('#4a3c37'), OAK, 0.03);
    // Battened lugsails: panels between dark battens.
    for (const [mast, foot, width, height] of [[-0.05, 0.27, 0.5, 1.15], [0.45, 0.32, 0.34, 0.8]] as const) {
      s.post(mast, 0, 0.12, foot + height + 0.12, 0.018, 0.012, 5, OAK, false);
      const rows = 5;
      const at = (k: number): [Point, Point] => {
        const t = k / rows,
          y = foot + height * t;
        return [[mast + width * (0.36 - 0.08 * t), y + 0.03 * t, 0.025], [mast - width * (0.64 - 0.22 * t * t), y + 0.09 * t, 0.025]];
      };
      const edges = Array.from({ length: rows + 1 }, (_, k) => at(k));
      sail(s, edges.map(([a]) => a), edges.map(([, b]) => b), 0.035, lens(0.95));
      for (const [a, b] of edges) s.bar(a, b, 0.05, 0.016, OAK);
    }
  } else {
    hull(s, [[-0.72, 0.17, 0.0, 0.3], [-0.4, 0.23, -0.05, 0.19], [0.2, 0.23, -0.05, 0.17], [0.55, 0.14, 0.0, 0.25], [0.78, 0.01, 0.12, 0.36]], OAK, OAK_LIGHT, fixed('#a78960'));
    // Castles fore and aft.
    s.box(-0.74, -0.42, 0.24, 0.42, -0.18, 0.18, OAK_LIGHT, { top: false });
    s.box(-0.72, -0.44, 0.24, 0.36, -0.16, 0.16, fixed('#a78960'));
    for (const x of [-0.7, -0.58, -0.46]) for (const z of [-0.17, 0.17]) s.box(x - 0.03, x + 0.03, 0.42, 0.47, z - 0.012, z + 0.012, OAK_LIGHT);
    s.post(0.03, 0, 0.12, 1.35, 0.022, 0.014, 6, OAK, false);
    s.bar([0.03, 1.16, -0.44], [0.03, 1.16, 0.44], 0.026, 0.026, OAK);
    s.post(0.03, 0, 1.26, 1.34, 0.05, 0.06, 6, OAK_LIGHT);
    // A square sail set across the hull, filled from astern.
    const row = (y: number, half: number, fill: number): Point[] => [-1, -0.5, 0, 0.5, 1].map((u) => [0.05 + fill * (1 - u * u), y, half * u]);
    const rows = [row(0.42, 0.4, 0.05), row(0.66, 0.42, 0.16), row(0.92, 0.42, 0.14), row(1.15, 0.42, 0.01)];
    for (let r = 0; r + 1 < rows.length; r++)
      for (let k = 0; k < 4; k++) {
        const tone = lens(k % 2 ? 0.82 : 1);
        s.quad(rows[r]![k + 1]!, rows[r]![k]!, rows[r + 1]![k]!, rows[r + 1]![k + 1]!, tone);
        s.quad(rows[r]![k]!, rows[r]![k + 1]!, rows[r + 1]![k + 1]!, rows[r + 1]![k]!, scaleTone(tone, 0.9));
      }
    s.tri([0.03, 1.35, 0], [-0.2, 1.4, 0.01], [0.03, 1.43, 0], fixed('#8c3b3a')).tri([0.03, 1.43, 0], [-0.2, 1.4, -0.01], [0.03, 1.35, 0], fixed('#8c3b3a'));
  }
  return s.build();
}

/**
 * The harbour depot of an external package: a planked pier on piles with a warehouse in the
 * city's style and its cargo. It stands over the water within 0.7 by 0.95 of its anchor.
 */
export function depotGeometry(depot: ThemeSpec['terminal']): THREE.BufferGeometry {
  const s = new Sculpt();
  const deck = fixed(depot.pier),
    wall = fixed(depot.shed),
    roof = fixed(depot.roof);
  const TOP = 0.02;
  // Planks of slightly different tone over a dark frame, on piles that stand in the sea.
  s.box(-0.7, 0.7, -0.12, -0.03, -0.95, 0.95, scaleTone(deck, 0.55), { top: false });
  for (let k = 0; k < 14; k++) {
    const z = -0.95 + (1.9 * k) / 14;
    s.box(-0.7, 0.7, -0.03, TOP, z + 0.006, z + 1.9 / 14 - 0.006, scaleTone(deck, 0.92 + 0.07 * ((k * 5) % 4)));
  }
  for (const x of [-0.68, 0.68]) for (const z of [-0.9, -0.3, 0.3, 0.9]) s.post(x, z, -0.6, 0.09, 0.035, 0.032, 6, scaleTone(deck, 0.7));
  const crate = (x: number, z: number, size: number, tone: Tone, y = TOP) => {
    s.box(x - size, x + size, y, y + size * 2, z - size, z + size, tone);
    for (const side of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) s.at(x, y, z, side, () => void s.box(-size * 1.04, size * 1.04, size * 0.85, size * 1.1, size, size * 1.05, scaleTone(tone, 0.72), { back: false }));
  };
  const barrel = (x: number, z: number) => s.at(x, TOP, z, 0, () => {
    const plan = polygon(8, 1);
    s.turned(plan, [[0.038, 0], [0.05, 0.045], [0.05, 0.065], [0.038, 0.11]], [OAK_LIGHT, IRON, OAK_LIGHT]);
    s.lid(plan, 0.038, 0.11, OAK);
  });
  if (depot.style === 'modern') {
    // A steel shed with roller doors to land and sea, strip windows and a standing-seam roof.
    s.box(-0.5, 0.5, TOP, 0.1, -0.34, 0.34, scaleTone(wall, 0.7), { top: false });
    s.box(-0.49, 0.49, 0.1, 0.46, -0.33, 0.33, wall, { top: false });
    for (const turn of [0, Math.PI])
      s.at(0, 0, 0, turn, () => {
        for (const x of [-0.24, 0.12]) {
          s.quad([x - 0.13, TOP, 0.342], [x + 0.13, TOP, 0.342], [x + 0.13, 0.32, 0.342], [x - 0.13, 0.32, 0.342], fixed('#5f6d75'));
          for (let k = 1; k < 6; k++) s.box(x - 0.13, x + 0.13, TOP + k * 0.05, TOP + k * 0.05 + 0.008, 0.342, 0.348, fixed('#7d8a91'), { back: false, left: false, right: false });
        }
        s.quad([-0.44, 0.38, 0.333], [0.44, 0.38, 0.333], [0.44, 0.43, 0.333], [-0.44, 0.43, 0.333], fixed('#39495a'));
        s.quad([0.3, TOP, 0.342], [0.38, TOP, 0.342], [0.38, 0.22, 0.342], [0.3, 0.22, 0.342], fixed('#8c3f36'));
      });
    s.gable(0.49, 0.38, 0.46, 0.17, 0.02, roof, wall, 0.05);
    for (let k = -4; k <= 4; k++)
      for (const side of [1, -1]) s.bar([k * 0.125, 0.484, 0.372 * side], [k * 0.125, 0.654, 0.004 * side], 0.012, 0.018, scaleTone(roof, 1.25));
    // Containers, two of them stacked, and a quay crane.
    const container = (x: number, y: number, z: number, tone: Tone) => {
      s.box(x - 0.21, x + 0.21, y, y + 0.17, z - 0.085, z + 0.085, tone);
      for (const side of [0, Math.PI]) s.at(x, y, z, side, () => [-0.15, -0.09, -0.03, 0.03, 0.09, 0.15].forEach((u) => void s.box(u - 0.01, u + 0.01, 0.015, 0.155, 0.085, 0.092, scaleTone(tone, 0.8), { back: false, top: false })));
    };
    container(-0.4, TOP, 0.62, fixed('#2f6690'));
    container(-0.4, TOP + 0.17, 0.62, fixed('#c4643a'));
    container(-0.4, TOP, 0.82, fixed('#5d8a66'));
    container(0.36, TOP, -0.62, fixed('#c4643a'));
    const steel = fixed('#d9a23c');
    for (const x of [0.24, 0.52]) for (const z of [0.52, 0.8]) s.box(x - 0.014, x + 0.014, TOP, 0.72, z - 0.014, z + 0.014, steel, { top: false });
    for (const z of [0.52, 0.8]) s.bar([0.24, 0.05, z], [0.52, 0.7, z], 0.014, 0.014, steel);
    s.box(0.22, 0.54, 0.7, 0.74, 0.5, 0.82, steel);
    s.box(0.31, 0.45, 0.74, 0.84, 0.56, 0.72, fixed('#e8e4d8'));
    s.quad([0.32, 0.77, 0.7215], [0.44, 0.77, 0.7215], [0.44, 0.82, 0.7215], [0.32, 0.82, 0.7215], fixed('#39495a'));
    s.bar([0.38, 0.8, 0.55], [-0.28, 0.98, 0.6], 0.03, 0.035, steel);
    s.bar([-0.26, 0.97, 0.6], [-0.26, 0.5, 0.6], 0.008, 0.008, IRON);
    s.box(-0.29, -0.23, 0.46, 0.5, 0.58, 0.62, IRON, { bottom: true });
  } else if (depot.style === 'eastern') {
    // A red hall on a stone base with lattice doors, columns and a flared, ridged roof.
    s.box(-0.56, 0.56, TOP, 0.07, -0.38, 0.38, STONE_LIGHT);
    s.box(-0.46, 0.46, 0.07, 0.44, -0.27, 0.27, wall, { top: false });
    for (const turn of [0, Math.PI])
      s.at(0, 0, 0, turn, () => {
        for (const x of [-0.31, 0, 0.31]) {
          s.quad([x - 0.1, 0.09, 0.273], [x + 0.1, 0.09, 0.273], [x + 0.1, 0.33, 0.273], [x - 0.1, 0.33, 0.273], fixed('#3a2a24'));
          for (const u of [-0.05, 0, 0.05]) s.box(x + u - 0.005, x + u + 0.005, 0.09, 0.33, 0.273, 0.279, scaleTone(wall, 1.2), { back: false, top: false });
          s.box(x - 0.1, x + 0.1, 0.2, 0.21, 0.273, 0.28, scaleTone(wall, 1.2), { back: false, left: false, right: false });
        }
        for (const x of [-0.5, -0.165, 0.165, 0.5]) s.post(x, 0.34, 0.07, 0.42, 0.022, 0.02, 7, VERMILION_DARK, false);
        s.box(-0.53, 0.53, 0.38, 0.43, 0.325, 0.355, TEAL, { bottom: true });
        // A paper lantern at each end of the porch.
        for (const x of [-0.33, 0.33]) s.at(x, 0.27, 0.35, 0, () => void s.turned(polygon(6, 1), [[0, 0], [0.034, 0.02], [0.04, 0.05], [0.034, 0.08], [0, 0.1]], [fixed('#d9553c'), fixed('#e2684a'), fixed('#e2684a'), fixed('#d9553c')]));
      });
    tiledRoof(s, 0.42, 0.69, 0.48, 0.17, (k) => scaleTone(roof, k));
    crate(-0.45, 0.68, 0.075, OAK_LIGHT);
    crate(-0.27, 0.72, 0.055, OAK);
    crate(-0.45, 0.68, 0.05, OAK, TOP + 0.15);
    for (const [x, z] of [[0.4, 0.66], [0.52, 0.72], [0.42, 0.8], [0.46, -0.68]] as const)
      s.at(x, TOP, z, 0, () => void s.turned(polygon(8, 1), [[0.03, 0], [0.052, 0.045], [0.045, 0.085], [0.024, 0.1], [0.03, 0.115], [0, 0.112]], [fixed('#7a5a48'), fixed('#8c6a54')]));
  } else {
    // A half-timbered warehouse: a stone storey, braced plaster above, and a hoist to the loft.
    s.box(-0.5, 0.5, TOP, 0.24, -0.33, 0.33, STONE, { top: false });
    s.box(-0.53, 0.53, 0.24, 0.5, -0.36, 0.36, fixed('#dccfb4'), { top: false, bottom: true });
    for (const turn of [0, Math.PI])
      s.at(0, 0, 0, turn, () => {
        for (const y of [0.24, 0.475]) s.box(-0.54, 0.54, y, y + 0.025, 0.36, 0.372, OAK, { back: false, bottom: true });
        for (const x of [-0.53, -0.27, -0.01, 0.25, 0.505]) s.box(x, x + 0.025, 0.265, 0.475, 0.36, 0.37, OAK, { back: false, top: false });
        for (const [x0, x1] of [[-0.5, -0.28], [0.5, 0.28]] as const) s.bar([x0, 0.27, 0.36], [x1, 0.47, 0.36], 0.02, 0.02, OAK);
        for (const x of [-0.13, 0.12]) s.quad([x - 0.055, 0.32, 0.365], [x + 0.055, 0.32, 0.365], [x + 0.055, 0.43, 0.365], [x - 0.055, 0.43, 0.365], fixed('#39495a'));
        s.quad([-0.13, TOP, 0.334], [0.13, TOP, 0.334], [0.13, 0.215, 0.334], [-0.13, 0.215, 0.334], fixed('#4b3423'));
        for (const x of [-0.14, 0.12, -0.01]) s.box(x, x + 0.02, TOP, 0.225, 0.334, 0.345, OAK, { back: false });
      });
    s.gable(0.53, 0.42, 0.5, 0.36, 0.025, roof, fixed('#dccfb4'), 0.06);
    s.box(0.12, 0.24, 0.62, 0.98, -0.2, -0.08, STONE_DARK);
    s.box(0.1, 0.26, 0.98, 1.02, -0.22, -0.06, STONE, { bottom: true });
    s.bar([-0.55, 0.74, 0], [-0.68, 0.74, 0], 0.03, 0.03, OAK);
    s.bar([-0.66, 0.73, 0], [-0.66, 0.3, 0], 0.008, 0.008, OAK_LIGHT);
    s.box(-0.7, -0.62, 0.22, 0.3, -0.04, 0.04, OAK_LIGHT, { bottom: true });
    for (const [x, z] of [[-0.5, 0.62], [-0.39, 0.6], [-0.45, 0.72], [0.52, -0.6]] as const) barrel(x, z);
    crate(0.36, 0.66, 0.08, OAK_LIGHT);
    crate(0.52, 0.72, 0.055, OAK);
    crate(-0.42, -0.66, 0.07, OAK_LIGHT);
  }
  return s.build();
}
