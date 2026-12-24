import { describe, expect, it } from 'vitest';
import { detailTexture } from '../src/city/shading';
import * as THREE from 'three';
import { computeLayout, type CityBuilding, type CityData, type LayoutTreeNode } from '@atlas/layout';
import { lineageId, localRepositoryId } from '@atlas/schema';
import {
  CORNER_PARTS,
  archetypeGeometry,
  bridgeGeometry,
  buildingStyle,
  cityDecor,
  vehicleGeometry,
  boatGeometry,
  BOAT_PAINTS,
  REAL_BALCONIES,
  cornerGeometry,
  districtFamily,
  gateGeometry,
  lampGeometry,
  landmarkReach,
  lotusGeometry,
  MAX_LANDMARK_HEIGHT,
  MAX_WALLED_PACKAGES,
  partGeometry,
  pavilionRoofGeometry,
  topExtent,
  treeGeometry,
  wallAt,
  windowRows,
} from '../src/city/architecture';
import { landmarkExtents, landmarkGeometry, loadLandmarks } from '../src/city/landmarks';
import { Scatter, scatterOrder, type Spot } from '../src/city/scatter';
import { box, CITY_THEMES, defineTheme, THEMES, WINDOW } from '../src/city/themes';
import { sceneryGeometry, skyDome } from '../src/city/atmosphere';
import { BALCONY_ROWS, FINE_PARTS, FRONT_PARTS, PART_REACH } from '../src/city/parts';
import { depotGeometry, merlonGeometry, townWallGeometry } from '../src/city/props';
import { roleRoofGeometry, sourceRoofGeometry } from '../src/city/roofs';
import { Sculpt, lens, outline } from '../src/city/sculpt';

const repoId = localRepositoryId('3f2a9c4e-8b1d-4f6a-9c2e-7d5b1a0e4c3f');
const file = (path: string) => lineageId(repoId, '0'.repeat(40), '0'.repeat(40), path);
const tree: LayoutTreeNode = {
  kind: 'repository',
  path: '',
  files: [file('package.json')],
  children: Array.from({ length: 3 }, (_, p) => ({
    kind: 'package' as const,
    path: `packages/p${p}`,
    files: [file(`packages/p${p}/index.ts`)],
    children: Array.from({ length: 3 }, (_, d) => ({
      kind: 'directory' as const,
      path: `packages/p${p}/d${d}`,
      files: Array.from({ length: 4 + d * 5 }, (_, f) => file(`packages/p${p}/d${d}/f${f}.ts`)),
      children:
        d === 0
          ? [{ kind: 'directory' as const, path: `packages/p${p}/d0/deep`, files: [file(`packages/p${p}/d0/deep/x.ts`)], children: [] }]
          : [],
    })),
  })),
};
const geometry = computeLayout({ repoId, frameKey: 'architecture', externals: [], root: tree });
const byId = new Map(geometry.districts.map((d) => [d.id, d]));
const depthOf = (id: string): number => {
  const parent = byId.get(id)!.parentId;
  return parent ? depthOf(parent) + 1 : 0;
};
const city: CityData = {
  root: geometry.root,
  plotCount: geometry.plots.length,
  buildings: [],
  rootPlots: geometry.plots.filter((p) => depthOf(p.districtId) === 0).map((p) => p.rect),
  plots: geometry.plots.map((p) => p.rect),
  districts: geometry.districts.map((d) => ({
    id: d.id,
    rect: d.rect,
    depth: depthOf(d.id),
    path: d.anchorPath,
    nodeId: null,
    kind: /^packages\/p\d$/.test(d.anchorPath) ? 'package' : depthOf(d.id) === 0 ? 'repository' : 'directory',
    label: d.anchorPath,
  })),
  terminals: [],
  allTerminals: [],
  terminalOmitted: 0,
};
const building = (overrides: Partial<CityBuilding> = {}): CityBuilding => ({
  nodeId: 'file_a',
  lineageId: geometry.plots[0]!.lineageId,
  districtId: geometry.plots[0]!.districtId,
  path: 'src/a.ts',
  role: 'source',
  parseStatus: 'parsed',
  rect: geometry.plots[0]!.rect,
  height: 3,
  seed: geometry.plots[0]!.seed,
  packageId: null,
  packageColor: '#78a9ac',
  metric: null,
  attention: null,
  ...overrides,
});
/** Every vertex of `g` (scaled) stays within `limit` of the plot centre and within [0, 1] height. */
function expectInside(g: THREE.BufferGeometry, limit: number, height = 1) {
  const position = g.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    expect(Math.abs(position.getX(i))).toBeLessThanOrEqual(limit + 1e-6);
    expect(Math.abs(position.getZ(i))).toBeLessThanOrEqual(limit + 1e-6);
    expect(position.getY(i)).toBeGreaterThanOrEqual(-1e-6);
    expect(position.getY(i)).toBeLessThanOrEqual(height + 1e-6);
  }
}

describe('named city model pools', () => {
  const short = { name: 'short', tiers: [box(0, 1, 0.32)] } as const;
  const tall = { name: 'tall', tiers: [box(0, 1, 0.44)] } as const;
  const added = { name: 'added', tiers: [box(0, 1, 0.36)] } as const;
  const options = {
    ...THEMES.modern,
    families: [{ models: ['tall', 'short'], windows: [WINDOW.punched] }],
    low: { models: ['short'], windows: [WINDOW.grid] },
  } as const;

  it('preserves named choices and their order when the catalog changes position', () => {
    const original = defineTheme({ ...options, archetypes: [short, tall] });
    const edited = defineTheme({ ...options, archetypes: [added, tall, short] });
    for (const spec of [original, edited]) {
      expect(spec.families[0]!.models.map((index) => spec.archetypes[index]!.name)).toEqual(['tall', 'short']);
      expect(spec.families[0]!.windows).toEqual([WINDOW.punched]);
      expect(spec.low.models.map((index) => spec.archetypes[index]!.name)).toEqual(['short']);
      expect(spec.low.windows).toEqual([WINDOW.grid]);
    }
  });

  it('rejects duplicate model names', () => {
    expect(() => defineTheme({ ...options, archetypes: [short, tall, short] })).toThrow('Duplicate city model name: short');
  });
});

describe.each(CITY_THEMES)('decorative city architecture: %s', (theme) => {
  const spec = THEMES[theme];
  it('derives style only from layout seeds, never from height, metrics or lens data', () => {
    const family = districtFamily(geometry.plots[0]!.districtId, theme);
    const base = buildingStyle(building(), family, theme);
    expect(buildingStyle(building({ height: 14, attention: 90, packageColor: '#cf91a0' }), family, theme)).toEqual(base);
    const styles = geometry.plots.map((p) =>
      buildingStyle(building({ seed: p.seed, districtId: p.districtId }), districtFamily(p.districtId, theme), theme),
    );
    // Seeded variety: more than one archetype across a small city.
    expect(new Set(styles.map((s) => s.archetype)).size).toBeGreaterThan(1);
    for (const s of styles) {
      expect(s.archetype).toBeLessThan(spec.archetypes.length);
      expect(s.footprint).toBeGreaterThan(0.9);
      expect(s.footprint).toBeLessThanOrEqual(1);
      expect(s.variant).toBeGreaterThanOrEqual(0);
      expect(s.variant).toBeLessThan(1);
      expect(s.windows).toBeGreaterThanOrEqual(0);
      expect(s.windows).toBeLessThanOrEqual(9);
      expect(s.base).toBe(spec.archetypes[s.archetype]!.base ?? 0);
      // Slab plans only narrow a square-planned body, so it stays inside its plot.
      expect(s.aspect).toBeGreaterThan(0.7);
      expect(s.aspect).toBeLessThanOrEqual(1);
      if (spec.archetypes[s.archetype]!.tiers.some((t) => t.sides !== 4)) expect(s.aspect).toBe(1);
      expect(spec.materials).toContain(s.material);
    }
  });

  it('keeps fixed-height kiosk and declaration roles on the low archetypes', () => {
    for (const p of geometry.plots)
      for (const role of ['config', 'asset', 'opaque', 'declaration'] as const)
        expect(spec.low.models).toContain(
          buildingStyle(building({ role, seed: p.seed, districtId: p.districtId }), districtFamily(p.districtId, theme), theme).archetype,
        );
  });

  it('builds every body inside its 1×1 plot, with unit height and outward faces', () => {
    for (const a of spec.archetypes) {
      const g = archetypeGeometry(a);
      expectInside(g, 0.5);
      const position = g.getAttribute('position'),
        normal = g.getAttribute('normal'),
        face = g.getAttribute('atlasFace');
      let top = 0;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i),
          z = position.getZ(i);
        top = Math.max(top, position.getY(i));
        if (normal.getY(i) > 0.99) expect([face.getY(i), face.getW(i)]).toEqual([0, 0]);
        else {
          // Side faces point away from the body axis and carry a window grid.
          expect(normal.getX(i) * x + normal.getZ(i) * z).toBeGreaterThan(0);
          expect(Math.abs(face.getY(i))).toBeGreaterThan(0);
          expect(face.getW(i)).toBeGreaterThan(0);
        }
      }
      expect(top).toBe(1);
      const [hx, hz] = topExtent(a);
      expect(Math.min(hx, hz)).toBeGreaterThan(0.2);
      expect(Math.max(hx, hz) * (a.roof ?? 1)).toBeLessThanOrEqual(0.46);
      g.dispose();
    }
  });

  it('keeps accent parts clear of neighbouring plots at every storey', () => {
    for (const a of spec.archetypes)
      for (const part of a.parts ?? []) {
        if (CORNER_PARTS.has(part.kind)) {
          // Corner furniture: inset on the top, at most a quarter-cell across, unit cell geometry.
          const top = wallAt(a, 1);
          const reach = Math.max(top.hx, top.hz) * 0.92 + 0.24 * 0.62;
          expect(reach).toBeLessThanOrEqual(0.7);
          const g = partGeometry(part.kind, 4);
          expectInside(g, 0.65, 1.25);
          expect(g.getAttribute('position').count).toBeGreaterThan(0);
          g.dispose();
          continue;
        }
        if (FRONT_PARTS.has(part.kind)) {
          // Built in world units against a wall at z = 0: its depth adds to the widest wall.
          const g = partGeometry(part.kind, 4);
          g.computeBoundingBox();
          const b = g.boundingBox!;
          const wall = Math.max(...a.tiers.flatMap((t) => [t.hx, t.hz, t.hx * t.taper, t.hz * t.taper]));
          expect(wall + b.max.z).toBeLessThanOrEqual(0.7);
          expect(b.max.z).toBeGreaterThan(0.1);
          expect(Math.max(-b.min.x, b.max.x)).toBeLessThan(0.3);
          expect(b.min.y).toBeGreaterThanOrEqual(-1e-6);
          g.dispose();
          continue;
        }
        for (let fraction = 0; fraction <= 1; fraction += 0.05) {
          const wall = wallAt(a, fraction);
          const base = part.kind === 'platform' || part.kind === 'terrace';
          const reach = part.kind === 'eave' ? 1 / 0.7 : part.kind === 'terrace' ? 1.55 : part.kind === 'platform' ? 1.4 : (part.overhang ?? PART_REACH[part.kind] ?? 1.08);
          // Plot centres are 2 cells apart: 0.7 leaves a clear gap to any neighbour.
          if (base) expect(Math.min(0.7, Math.max(wall.hx, wall.hz) * reach)).toBeLessThanOrEqual(0.7);
          else expect(Math.max(wall.hx, wall.hz) * reach).toBeLessThanOrEqual(0.7);
        }
        const sides = part.kind === 'platform' || part.kind === 'terrace' ? [4 as const] : [...new Set(a.tiers.map((t) => t.sides))];
        for (const s of sides) {
          // The light model of a large city keeps to the same outline as the fine one.
          for (const fine of [true, false]) {
            const g = partGeometry(part.kind, s, fine);
            // Unit outlines: corners at ±1 (4 sides) or circumradius 1; a terrace's balustrade rises a little.
            expectInside(g, 1, part.kind === 'terrace' ? 1.06 : 1);
            expect(g.getAttribute('position').count).toBeGreaterThan(0);
            g.dispose();
          }
        }
      }
  });

  it('places deterministic decoration only on free strips, never on a plot', () => {
    const decor = cityDecor(city, theme);
    expect(cityDecor(city, theme)).toEqual(decor);
    expect(decor.trees.length).toBeGreaterThan(20);
    expect(decor.lamps.length).toBeGreaterThan(4);
    expect(decor.lawns.length).toBe(city.districts.filter((d) => d.depth > 0).length);
    const packages = city.districts.filter((d) => d.kind === 'package').length;
    const walled = Math.min(packages, MAX_WALLED_PACKAGES);
    // Four walls, the south one split around its gate.
    expect(decor.walls.length).toBe(spec.walls === 'none' ? 0 : walled * 5);
    expect(decor.corners.length).toBe(spec.walls === 'none' ? 0 : walled * 4);
    expect(decor.gates.length).toBe(spec.walls === 'none' ? 0 : walled);
    expect(decor.bridges.length).toBe(decor.ponds.length);
    if (spec.ponds === 0) expect(decor.ponds.length + decor.lotus.length).toBe(0);
    expect(decor.markings.length > 0).toBe(spec.ground.marking !== null);
    for (const t of decor.trees) {
      expect(t.kind).toBeLessThan(spec.trees.length);
      // Each tree turns and stretches by its place (ADR-107), so no two neighbours look copied.
      expect(t.rotation).toBeGreaterThanOrEqual(0);
      expect(t.rotation).toBeLessThan(Math.PI * 2);
      expect(t.stretch).toBeGreaterThanOrEqual(0.88);
      expect(t.stretch).toBeLessThanOrEqual(1.12);
    }
    expect(new Set(decor.trees.map((t) => t.rotation.toFixed(2))).size).toBeGreaterThan(decor.trees.length / 2);
    const clear = (x: number, z: number, margin: number) => {
      for (const p of geometry.plots) {
        const inside =
          x > p.rect.x / 100 - margin &&
          x < (p.rect.x + p.rect.width) / 100 + margin &&
          z > p.rect.z / 100 - margin &&
          z < (p.rect.z + p.rect.depth) / 100 + margin;
        expect(inside).toBe(false);
      }
    };
    for (const t of decor.trees) clear(t.x, t.z, 0.35);
    for (const l of decor.lamps) clear(l.x, l.z, 0.2);
    for (const c of decor.corners) clear(c.x, c.z, 0.35);
    // Gates are 1.4 wide and 0.4 deep on the wall line; ponds, bridges and lotus stay in the header strip.
    for (const g of decor.gates) for (const dx of [-0.7, 0, 0.7]) clear(g.x + dx, g.z - 0.2, 0.15);
    for (const l of decor.lotus) clear(l.x, l.z, 0.1);
    for (const b of decor.bridges) for (const dz of [-0.8, 0, 0.8]) clear(b.x, b.z + dz, 0.15);
    for (const w of decor.ponds)
      for (const p of geometry.plots) {
        const overlaps =
          Math.abs(w.x - (p.rect.x + p.rect.width / 2) / 100) < (w.width + p.rect.width / 100) / 2 &&
          Math.abs(w.z - (p.rect.z + p.rect.depth / 2) / 100) < (w.depth + p.rect.depth / 100) / 2;
        expect(overlaps).toBe(false);
      }
    for (const w of decor.walls) {
      // Sample along each wall segment.
      const dx = Math.cos(w.rotation),
        dz = -Math.sin(w.rotation);
      for (let t = -w.length / 2; t <= w.length / 2; t += 0.25) clear(w.x + dx * t, w.z + dz * t, 0.2);
    }
    for (const l of decor.lawns)
      for (const p of geometry.plots) {
        const overlaps =
          Math.abs(l.x - (p.rect.x + p.rect.width / 2) / 100) < (l.width + p.rect.width / 100) / 2 &&
          Math.abs(l.z - (p.rect.z + p.rect.depth / 2) / 100) < (l.depth + p.rect.depth / 100) / 2;
        expect(overlaps).toBe(false);
      }
    // Trees and lamps in the belt stay on land, inside the beach line.
    const r = geometry.root;
    for (const t of [...decor.trees, ...decor.lamps]) {
      expect(t.x).toBeGreaterThan(r.x / 100 - 5.5);
      expect(t.x).toBeLessThan((r.x + r.width) / 100 + 5.5);
      expect(t.z).toBeGreaterThan(r.z / 100 - 5.5);
      expect(t.z).toBeLessThan((r.z + r.depth) / 100 + 5.5);
    }
  });

  it('turns only open repository ground into parkland and kerbside parking', () => {
    const decor = cityDecor(city, theme);
    const blocks = city.districts.filter((d) => d.depth === 1);
    const r = geometry.root;
    const overlaps = (x: number, z: number, halfW: number, halfD: number, rect: { x: number; z: number; width: number; depth: number }, margin: number) =>
      Math.abs(x - (rect.x + rect.width / 2) / 100) < halfW + rect.width / 200 + margin && Math.abs(z - (rect.z + rect.depth / 2) / 100) < halfD + rect.depth / 200 + margin;
    expect(decor.parks.length).toBeGreaterThan(0);
    for (const p of decor.parks) {
      // A street at least 1.5 cells wide stays paved around every district and plot.
      for (const b of blocks) expect(overlaps(p.x, p.z, p.width / 2, p.depth / 2, b.rect, 1.5)).toBe(false);
      for (const plot of geometry.plots) expect(overlaps(p.x, p.z, p.width / 2, p.depth / 2, plot.rect, 1.5)).toBe(false);
      expect(p.x - p.width / 2).toBeGreaterThan(r.x / 100 + 1);
      expect(p.x + p.width / 2).toBeLessThan((r.x + r.width) / 100 - 1);
      expect(p.z - p.depth / 2).toBeGreaterThan(r.z / 100 + 1);
      expect(p.z + p.depth / 2).toBeLessThan((r.z + r.depth) / 100 - 1);
      expect(Math.min(p.width, p.depth)).toBeGreaterThan(2.5);
    }
    expect(decor.vehicles.length > 0).toBe(spec.vehicles !== null);
    for (const v of decor.vehicles) {
      expect(v.tint).toBeLessThan(spec.vehicles!.length);
      // On the street: outside every district, clear of every plot, inside the repository block.
      for (const b of blocks) expect(overlaps(v.x, v.z, 0.09, 0.09, b.rect, 0)).toBe(false);
      for (const plot of geometry.plots) expect(overlaps(v.x, v.z, 0.21, 0.21, plot.rect, 0.3)).toBe(false);
      expect(overlaps(v.x, v.z, 0, 0, r, -0.3)).toBe(true);
    }
    const car = vehicleGeometry();
    expect(car.getAttribute('color').count).toBe(car.getAttribute('position').count);
    car.dispose();
  });

  it('stands landmarks only on open ground: in parks, in plaza gardens and beside gates', () => {
    const decor = cityDecor(city, theme);
    const names = [spec.landmarks.hero, ...spec.landmarks.park, ...spec.landmarks.plaza];
    expect(decor.landmarks.length).toBeGreaterThan(0);
    // One hero to a city, in a park.
    expect(decor.landmarks.filter((l) => l.name === spec.landmarks.hero).length).toBeLessThanOrEqual(1);
    const guards = decor.landmarks.filter((l) => l.name === spec.landmarks.gate);
    expect(guards.length).toBe(spec.landmarks.gate ? decor.gates.length * 2 : 0);
    const blocks = city.districts.filter((d) => d.depth === 1);
    const gap = (x: number, z: number, rect: { x: number; z: number; width: number; depth: number }) =>
      Math.hypot(Math.max(0, rect.x / 100 - x, x - (rect.x + rect.width) / 100), Math.max(0, rect.z / 100 - z, z - (rect.z + rect.depth) / 100));
    for (const l of decor.landmarks) {
      const { height } = landmarkExtents(theme, l.name);
      const reach = landmarkReach(theme, l);
      expect(height * l.scale).toBeLessThanOrEqual(MAX_LANDMARK_HEIGHT + 1e-9);
      // Turned any way, it stays off every plot of every frame.
      for (const plot of geometry.plots) expect(gap(l.x, l.z, plot.rect)).toBeGreaterThan(reach);
      if (guards.includes(l)) {
        for (const b of blocks) expect(gap(l.x, l.z, b.rect)).toBeGreaterThan(0);
        continue;
      }
      expect(names).toContain(l.name);
      const park = decor.parks.find((p) => Math.abs(l.x - p.x) < p.width / 2 && Math.abs(l.z - p.z) < p.depth / 2);
      if (park) {
        expect(Math.min(park.width / 2 - Math.abs(l.x - park.x), park.depth / 2 - Math.abs(l.z - park.z))).toBeGreaterThanOrEqual(reach - 1e-9);
        continue;
      }
      // On a plaza it lies wholly inside one district, clear of the districts nested in it.
      const own = city.districts
        .filter((d) => d.depth > 0 && gap(l.x, l.z, d.rect) === 0)
        .sort((a, b) => b.depth - a.depth)[0]!;
      const { x, z, width, depth } = own.rect;
      expect(Math.min(l.x - x / 100, (x + width) / 100 - l.x, l.z - z / 100, (z + depth) / 100 - l.z)).toBeGreaterThan(reach);
      for (const d of city.districts) if (d.depth > own.depth) expect(gap(l.x, l.z, d.rect)).toBeGreaterThan(reach);
    }
    // Landmarks keep out of each other's ground, and no tree grows through one.
    decor.landmarks.forEach((a, i) => {
      for (const b of decor.landmarks.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(landmarkReach(theme, a) + landmarkReach(theme, b));
      for (const t of decor.trees) expect(Math.hypot(t.x - a.x, t.z - a.z)).toBeGreaterThan(landmarkReach(theme, a));
    });
    for (const bed of decor.gardens)
      for (const plot of geometry.plots)
        expect(
          Math.abs(bed.x - (plot.rect.x + plot.rect.width / 2) / 100) < (bed.width + plot.rect.width / 100) / 2 &&
            Math.abs(bed.z - (plot.rect.z + plot.rect.depth / 2) / 100) < (bed.depth + plot.rect.depth / 100) / 2,
        ).toBe(false);
  });

  it('unpacks its landmark models within their published size', async () => {
    const models = await loadLandmarks(theme);
    const { hero, park, plaza, gate } = spec.landmarks;
    expect(models.map((m) => m.name).sort()).toEqual([...new Set([hero, ...park, ...plaza, ...(gate ? [gate] : [])])].sort());
    for (const model of models) {
      const { halfWidth, halfDepth, height } = landmarkExtents(theme, model.name);
      for (const part of ['fine', 'light', 'moving'] as const) {
        const g = landmarkGeometry(model, part);
        if (!g) {
          expect(part).toBe('moving');
          continue;
        }
        const vertices = g.getAttribute('position').count;
        expect(g.getIndex()!.count).toBe(model[part]!.triangles * 3);
        expect(Math.max(...g.getIndex()!.array)).toBeLessThan(vertices);
        for (const name of ['normal', 'color', ...(part === 'moving' ? ['atlasTurn'] : [])]) expect(g.getAttribute(name).count).toBe(vertices);
        const normal = g.getAttribute('normal');
        for (let i = 0; i < vertices; i += 7) expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 5);
        g.computeBoundingBox();
        const { min, max } = g.boundingBox!;
        // Every model stands on the ground, inside the extents that placement relies on.
        expect(min.y).toBeGreaterThan(-0.08);
        expect(max.y).toBeLessThanOrEqual(height);
        expect(Math.max(max.x, -min.x)).toBeLessThanOrEqual(halfWidth);
        expect(Math.max(max.z, -min.z)).toBeLessThanOrEqual(halfDepth);
        if (part === 'moving') {
          // Through a whole turn as well: each point's distance from the hub, plus what it carries.
          const p = g.getAttribute('position'),
            turn = g.getAttribute('atlasTurn');
          for (let i = 0; i < vertices; i++) {
            const radius = Math.hypot(turn.getY(i), turn.getZ(i) - turn.getX(i));
            expect(radius + Math.abs(p.getX(i) - turn.getY(i))).toBeLessThanOrEqual(halfWidth);
            expect(turn.getX(i) + radius + p.getY(i) - turn.getZ(i)).toBeLessThanOrEqual(height);
            expect(turn.getX(i) - radius + p.getY(i) - turn.getZ(i)).toBeGreaterThan(0);
          }
        }
        g.dispose();
      }
    }
  });

  it('keeps footpaths in parks, road marks and traffic on streets, and boats at sea', () => {
    const decor = cityDecor(city, theme);
    const blocks = city.districts.filter((d) => d.depth === 1);
    const r = geometry.root;
    const inside = (x: number, z: number, rect: { x: number; z: number; width: number; depth: number }, margin: number) =>
      Math.abs(x - (rect.x + rect.width / 2) / 100) < rect.width / 200 + margin && Math.abs(z - (rect.z + rect.depth / 2) / 100) < rect.depth / 200 + margin;
    // Every footpath and pond rim lies within one park.
    for (const path of decor.paths)
      expect(
        decor.parks.some((park) => Math.abs(path.x - park.x) <= (park.width - path.width) / 2 + 1e-9 && Math.abs(path.z - park.z) <= (park.depth - path.depth) / 2 + 1e-9),
      ).toBe(true);
    expect(decor.roadMarks.length > 0).toBe(spec.vehicles !== null);
    if (!spec.vehicles) expect(decor.traffic.length).toBe(0);
    for (const mark of decor.roadMarks)
      for (const corner of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        const x = mark.x + (corner[0] * mark.width) / 2,
          z = mark.z + (corner[1] * mark.depth) / 2;
        // Painted on the street: off every district and plot, inside the repository block.
        for (const b of blocks) expect(inside(x, z, b.rect, -0.01)).toBe(false);
        for (const plot of geometry.plots) expect(inside(x, z, plot.rect, 0)).toBe(false);
        expect(inside(x, z, r, 1e-6)).toBe(true);
      }
    for (const car of decor.traffic) {
      expect(car.tint).toBeLessThan(spec.vehicles!.length);
      expect(car.phase).toBeGreaterThanOrEqual(0);
      expect(Math.abs(car.speed)).toBeGreaterThan(0.3);
      // Sample the whole circuit: a moving car never crosses a district, a plot or a park.
      for (let k = 0; k < 64; k++) {
        const t = (k / 64) * 4,
          side = Math.floor(t),
          f = (t - side) * 2 - 1;
        const x = car.x + (side === 0 ? f * car.hx : side === 1 ? car.hx : side === 2 ? -f * car.hx : -car.hx),
          z = car.z + (side === 0 ? -car.hz : side === 1 ? f * car.hz : side === 2 ? car.hz : -f * car.hz);
        for (const b of blocks) expect(inside(x, z, b.rect, 0.09)).toBe(false);
        for (const plot of geometry.plots) expect(inside(x, z, plot.rect, 0.09)).toBe(false);
        for (const park of decor.parks) expect(Math.abs(x - park.x) < park.width / 2 + 0.09 && Math.abs(z - park.z) < park.depth / 2 + 0.09).toBe(false);
        expect(inside(x, z, r, -0.09)).toBe(true);
      }
    }
    expect(decor.boats.length).toBeGreaterThan(0);
    for (const boat of decor.boats) {
      expect(boat.tint).toBeLessThan(BOAT_PAINTS.length);
      // Beyond the beach, which ends 6.5 cells from the repository block.
      expect(boat.hx).toBeGreaterThan(r.width / 200 + 8);
      expect(boat.hz).toBeGreaterThan(r.depth / 200 + 8);
    }
    for (const g of [boatGeometry(spec.boat), vehicleGeometry(true)]) {
      expect(g.getAttribute('color').count).toBe(g.getAttribute('position').count);
      g.dispose();
    }
  });

  it('builds its trees, lamps and wall towers as coloured meshes', () => {
    const meshes = [
      ...spec.trees.map((t) => treeGeometry(t.kind)),
      lampGeometry(spec.lamp),
      ...(spec.walls === 'none' ? [] : [cornerGeometry(spec.walls), gateGeometry(spec.walls)]),
      bridgeGeometry(),
      lotusGeometry(),
    ];
    for (const g of meshes) {
      expect(g.getAttribute('position').count).toBeGreaterThan(0);
      expect(g.getAttribute('color').count).toBe(g.getAttribute('position').count);
      g.computeBoundingBox();
      // Small street furniture: below the 0.8 minimum building height plus its roof.
      expect(g.boundingBox!.max.y).toBeLessThan(1.1);
      g.dispose();
    }
  });

  it('gives every tree a light form in few triangles and the same outline', () => {
    const triangles = (g: THREE.BufferGeometry) => g.getIndex()!.count / 3;
    for (const { kind } of spec.trees) {
      const fine = treeGeometry(kind),
        light = treeGeometry(kind, true);
      expect(triangles(light)).toBeLessThanOrEqual(Math.min(150, triangles(fine) * 0.45));
      expect(light.getAttribute('atlasPaint').count).toBe(light.getAttribute('position').count);
      for (const g of [fine, light]) g.computeBoundingBox();
      for (const axis of ['x', 'y', 'z'] as const)
        for (const side of ['min', 'max'] as const)
          // Trees switch form at 16 pixels to a unit, where 0.08 is little more than a pixel.
          expect(Math.abs(light.boundingBox![side][axis] - fine.boundingBox![side][axis]), `${kind} ${side}.${axis}`).toBeLessThan(0.08);
      fine.dispose();
      light.dispose();
    }
  });

  it('places cinematic scenery deterministically, beyond the island and its water ring', () => {
    const extent = Math.max(geometry.root.width, geometry.root.depth) / 100 + 18;
    const a = sceneryGeometry(spec, city, extent),
      b = sceneryGeometry(spec, city, extent);
    expect(Array.from(a.geometry.getAttribute('position').array)).toEqual(Array.from(b.geometry.getAttribute('position').array));
    expect(a.mist).toEqual(b.mist);
    expect(a.mist.length > 0).toBe(spec.scenery === 'karst');
    const r = geometry.root,
      cx = (r.x + r.width / 2) / 100,
      cz = (r.z + r.depth / 2) / 100;
    // The island, its belt, beach and the 12-cell water ring all lie inside this radius.
    const shore = Math.hypot(r.width / 200 + 12, r.depth / 200 + 12);
    const position = a.geometry.getAttribute('position');
    let nearest = Infinity;
    for (let i = 0; i < position.count; i++) nearest = Math.min(nearest, Math.hypot(position.getX(i) - cx, position.getZ(i) - cz));
    expect(nearest).toBeGreaterThan(shore);
    // The camera is held inside the scenery ring, so scenery never stands in front of the city.
    expect(a.innerRadius).toBeLessThan(nearest);
    expect(a.innerRadius).toBeGreaterThan(shore);
    expect(a.geometry.getAttribute('color').count).toBe(position.count);
    a.geometry.dispose();
    b.geometry.dispose();
    const sky = skyDome(spec.sky, new THREE.Vector3(-30, 80, 50));
    expect((sky.material as THREE.ShaderMaterial).fog).toBe(false);
    expect((sky.material as THREE.ShaderMaterial).depthTest).toBe(false);
  });
});

describe('surface detail map', () => {
  it('is deterministic, tiles, and keeps useful contrast in every channel', () => {
    const a = detailTexture(64),
      b = detailTexture(64);
    const data = a.image.data as Uint8Array;
    expect(Array.from(data)).toEqual(Array.from(b.image.data as Uint8Array));
    expect(a.wrapS).toBe(THREE.RepeatWrapping);
    expect(a.wrapT).toBe(THREE.RepeatWrapping);
    expect(a.generateMipmaps).toBe(true);
    for (let channel = 0; channel < 3; channel++) {
      let low = 255,
        high = 0,
        seam = 0;
      for (let i = 0; i < 64 * 64; i++) {
        low = Math.min(low, data[i * 4 + channel]!);
        high = Math.max(high, data[i * 4 + channel]!);
      }
      // Wrapping must not show: the step across each edge is like any step inside.
      for (let k = 0; k < 64; k++) {
        seam = Math.max(seam, Math.abs(data[(k * 64 + 63) * 4 + channel]! - data[k * 64 * 4 + channel]!));
        seam = Math.max(seam, Math.abs(data[(63 * 64 + k) * 4 + channel]! - data[k * 4 + channel]!));
      }
      let inside = 0;
      for (let y = 0; y < 64; y++) for (let x = 0; x < 63; x++) inside = Math.max(inside, Math.abs(data[(y * 64 + x + 1) * 4 + channel]! - data[(y * 64 + x) * 4 + channel]!));
      expect(high - low).toBeGreaterThan(110);
      expect(seam).toBeLessThanOrEqual(inside);
    }
    a.dispose();
    b.dispose();
  });
});

describe('town walls', () => {
  it('wall only the largest packages, deterministically', () => {
    const many: CityData = {
      ...city,
      districts: [
        city.districts.find((d) => d.depth === 0)!,
        ...Array.from({ length: 60 }, (_, i) => ({
          id: `dst_${i.toString(16).padStart(64, '0')}`,
          rect: { x: (i % 10) * 2000, z: Math.floor(i / 10) * 2000, width: 600 + i * 100, depth: 800 },
          depth: 1,
          path: `packages/p${i}`,
          nodeId: null,
          kind: 'package',
          label: `p${i}`,
        })),
      ],
    };
    const decor = cityDecor(many, 'western');
    expect(decor.walls.length).toBe(MAX_WALLED_PACKAGES * 5);
    expect(decor.gates.length).toBe(MAX_WALLED_PACKAGES);
    // The largest 48 (indices 12…59) are walled; the smallest are not.
    const xs = new Set(decor.corners.map((c) => Math.round((c.x - 0.3) * 100)));
    expect(xs.has(59 % 10 * 2000)).toBe(true);
    expect(decor).toEqual(cityDecor(many, 'western'));
  });
});

describe('tree cap', () => {
  it('counts planting places, so thinning keeps half the trees even past the cap', () => {
    // 1,000 packages offer about 16,000 planting places, twice the 8,000-place cap. Before
    // thinning the cap was reached at 8,000 trees; counting kept trees instead of places
    // would let 8,000 finer trees through and shift every later decoration (ADR-107).
    const root = { x: 0, z: 0, width: 40_000, depth: 100_000 };
    const large: CityData = {
      ...city,
      root,
      rootPlots: [],
      districts: [
        { id: `dst_${'f'.repeat(64)}`, rect: root, depth: 0, path: '', nodeId: null, kind: 'repository', label: '' },
        ...Array.from({ length: 1_000 }, (_, i) => ({
          id: `dst_${i.toString(16).padStart(64, '0')}`,
          rect: { x: (i % 20) * 2000, z: Math.floor(i / 20) * 2000, width: 1500, depth: 1500 },
          depth: 1,
          path: `packages/p${i}`,
          nodeId: null,
          kind: 'package' as const,
          label: `p${i}`,
        })),
      ],
    };
    for (const theme of CITY_THEMES) {
      const trees = cityDecor(large, theme).trees.length;
      expect(trees).toBeGreaterThan(8_000 * 0.45);
      expect(trees).toBeLessThan(8_000 * 0.55);
    }
  });
});

describe('modelling kit', () => {
  /** Every triangle of a closed convex model faces away from its middle. */
  const expectOutward = (g: THREE.BufferGeometry, middle: THREE.Vector3) => {
    const flat = g.toNonIndexed(),
      p = flat.getAttribute('position');
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1);
      c.fromBufferAttribute(p, i + 2);
      const out = a.clone().add(b).add(c).divideScalar(3).sub(middle);
      expect(b.sub(a).cross(c.sub(a)).dot(out)).toBeGreaterThan(0);
    }
    flat.dispose();
    g.dispose();
  };

  it('winds every primitive outwards, in moved, turned and stretched frames too', () => {
    const tone = lens(1);
    const origin = new THREE.Vector3();
    expectOutward(new Sculpt().box(-1, 1, -1, 1, -1, 1, tone, { bottom: true }).build(), origin);
    expectOutward(new Sculpt().bar([-1, -0.4, 0.2], [1, 0.4, -0.2], 0.2, 0.3, tone).build(), origin);
    for (const sides of [4, 8, 12] as const) expectOutward(new Sculpt().turned(outline(sides, 1, 1), [[1, -0.5], [1, 0.2], [0, 1]], [tone]).build(), origin);
    expectOutward(new Sculpt().at(3, 1, -2, 1.1, () => {}).at(3, 0, -2, 0.7, () => {}).box(-1, 1, -1, 1, -1, 1, tone).build(), origin);
    const moved = new Sculpt();
    moved.at(3, 1, -2, 1.1, () => moved.scaled(0, 0, 0, 2, 0.5, 1, () => moved.box(-1, 1, -1, 1, -1, 1, tone, { bottom: true })));
    expectOutward(moved.build(), new THREE.Vector3(3, 1, -2));
    const lid = new Sculpt().lid(outline(8, 1, 1), 1, 0, tone).build();
    expectOutward(lid, new THREE.Vector3(0, -1, 0));
  });

  it('gives every model the colour, paint and tile attributes its material reads', () => {
    const models = [
      ...CITY_THEMES.flatMap((theme) => {
        const spec = THEMES[theme];
        return [...spec.archetypes.flatMap((a) => (a.parts ?? []).map((p) => partGeometry(p.kind, 4))), sourceRoofGeometry(spec.sourceRoof, 4), boatGeometry(spec.boat), depotGeometry(spec.terminal)];
      }),
      townWallGeometry('eastern'),
      townWallGeometry('western'),
      merlonGeometry(),
    ];
    for (const g of models) {
      const n = g.getAttribute('position').count;
      expect(n).toBeGreaterThan(0);
      for (const name of ['color', 'atlasPaint', 'atlasTiled']) expect(g.getAttribute(name).count).toBe(n);
      g.dispose();
    }
  });
});

describe('light models', () => {
  it('match the fine ones in outline and height, so nothing jumps as they change', () => {
    const measure = (g: THREE.BufferGeometry) => {
      g.computeBoundingBox();
      const size = g.boundingBox!.clone(),
        triangles = (g.index?.count ?? g.getAttribute('position').count) / 3;
      g.dispose();
      return { size, triangles };
    };
    const seen = new Set<string>();
    for (const theme of CITY_THEMES)
      for (const a of THEMES[theme].archetypes)
        for (const part of a.parts ?? [])
          for (const sides of CORNER_PARTS.has(part.kind) || FRONT_PARTS.has(part.kind) ? ([4] as const) : new Set(a.tiers.map((t) => t.sides))) {
            const key = `${part.kind}-${sides}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const fine = measure(partGeometry(part.kind, sides, true)),
              light = measure(partGeometry(part.kind, sides, false));
            expect(light.triangles, key).toBeLessThanOrEqual(fine.triangles);
            // A light model draws below 16 pixels per unit: a tenth of a part is under half a pixel.
            for (const axis of ['x', 'y', 'z'] as const) {
              expect(Math.abs(light.size.max[axis] - fine.size.max[axis]), `${key} max ${axis}`).toBeLessThanOrEqual(0.12);
              expect(Math.abs(light.size.min[axis] - fine.size.min[axis]), `${key} min ${axis}`).toBeLessThanOrEqual(0.12);
            }
          }
    expect(seen.size).toBeGreaterThan(18);
  });
});

describe('role roofs', () => {
  const extent = (g: THREE.BufferGeometry) => {
    g.computeBoundingBox();
    const b = g.boundingBox!;
    g.dispose();
    return b;
  };
  /** Widest reach from the axis within `slack` of a roof's highest point, ignoring thin masts. */
  const widthAt = (g: THREE.BufferGeometry, y: number) => {
    const p = g.getAttribute('position');
    let r = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) >= y) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
    g.dispose();
    return r;
  };

  it('keeps every role readable by shape, and clear of the missing-value cross', () => {
    for (const theme of CITY_THEMES) {
      const style = THEMES[theme].sourceRoof;
      for (const sides of [4, 8, 12] as const) {
        // Source: the one roof that rises to a point; only a thin mast passes the cross at 0.3.
        expect(widthAt(sourceRoofGeometry(style, sides), 0.28)).toBeLessThan(0.02);
        expect(widthAt(sourceRoofGeometry(style, sides), 0.2)).toBeLessThan(0.2);
        expect(extent(sourceRoofGeometry(style, sides)).max.y).toBeGreaterThan(0.25);
      }
      // Test and kiosk roofs end in a flat top under the source roof's point.
      expect(widthAt(roleRoofGeometry('test', style), 0.095)).toBeGreaterThan(0.25);
      for (const role of ['test', 'config', 'opaque', 'declaration', 'asset'] as const) expect(extent(roleRoofGeometry(role, style)).max.y).toBeLessThan(0.2);
      expect(extent(roleRoofGeometry('declaration', style)).max.y).toBeLessThan(0.05);
    }
  });

  it('covers the wall top or stands inside it, so no slope dips under the body and shows it through', () => {
    // The body's lid is 0.1 under a roof's origin, and 0.44 wide where the roof is fitted 1:1.
    for (const theme of CITY_THEMES) {
      const spec = THEMES[theme];
      const fits = spec.archetypes.map((a) => a.roof ?? 1);
      const g = sourceRoofGeometry(spec.sourceRoof, 4).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 4));
      g.computeBoundingBox();
      const edge = g.boundingBox!.max.x;
      const roof = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
      const ray = new THREE.Raycaster();
      for (const fit of fits) {
        // Set wholly inside its battlements, a roof stands on the lid as on a terrace.
        if (edge * fit <= 0.44) continue;
        for (const along of [-0.9, -0.5, 0, 0.5, 0.9]) {
          ray.set(new THREE.Vector3(0.43 / fit, 1, (0.43 * along) / fit), new THREE.Vector3(0, -1, 0));
          expect(ray.intersectObject(roof)[0]!.point.y).toBeGreaterThan(-0.1);
        }
      }
      g.dispose();
    }
  });
});

describe('modelled balconies', () => {
  it('line up with the storeys the facade shader draws, and switch its painted ones off', () => {
    // 0.3 is a punched window's bay height: 12 storeys in a 3.6 wall, in rows of four.
    expect(windowRows(WINDOW.punched, 3.6)).toBe(12);
    expect(windowRows(WINDOW.punched, 0.1)).toBe(1);
    expect(windowRows(WINDOW.curtain, 2.6)).toBe(10);
    expect(BALCONY_ROWS).toBe(4);
    // The flag must not collide with any ground-storey kind.
    for (const theme of CITY_THEMES) for (const a of THEMES[theme].archetypes) expect(a.base ?? 0).toBeLessThan(REAL_BALCONIES);
    expect(FINE_PARTS.has('balcony')).toBe(true);
  });
});

describe('pavilion roof', () => {
  it('keeps the source role a pointed four-sided roof with the pyramid footprint and height', () => {
    const g = pavilionRoofGeometry();
    g.computeBoundingBox();
    const b = g.boundingBox!;
    // The plain pyramid spans y -0.22…0.22 and, turned by the renderer's π/4, half 0.48.
    expect(b.min.y).toBeGreaterThan(-0.23);
    expect(b.max.y).toBeLessThan(0.27);
    const turned = g.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 4));
    turned.computeBoundingBox();
    expect(turned.boundingBox!.max.x).toBeLessThanOrEqual(0.51);
    expect(turned.boundingBox!.max.x).toBeGreaterThan(0.45);
    g.dispose();
    turned.dispose();
  });
});

describe('scattered trees and landmarks', () => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  camera.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const view = (close: number) => ({ frustum, eye: camera.position, pixels: 1000, close });
  const spot = (z: number, scale = 1): Spot => ({ matrix: new THREE.Matrix4().setPosition(0, 0, z), sphere: new THREE.Sphere(new THREE.Vector3(0, 0, z), 1), scale, tint: new THREE.Color(scale / 2, 0, 0) });
  // Behind the camera; far; near; far but twice the size, so its own model shows as large.
  const spots = [spot(20), spot(-100), spot(-10), spot(-100, 2)];

  it('draws near copies in full, others on screen light, and none off screen', () => {
    expect(scatterOrder(spots, view(16))).toEqual({ near: [2, 3], far: [1], unseen: [0] });
    expect(scatterOrder(spots, view(1000))).toEqual({ near: [], far: [1, 2, 3], unseen: [0] });
    expect(scatterOrder([], view(16))).toEqual({ near: [], far: [], unseen: [] });
  });

  it('gives the shadow pass every copy and the next view only its own', () => {
    const batch = () => new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), spots.length);
    const batches = { fine: batch(), light: batch(), moving: batch() };
    const scatter = new Scatter(spots, batches);
    const depths = (mesh: THREE.InstancedMesh, count = mesh.count) => Array.from({ length: count }, (_, i) => mesh.instanceMatrix.array[i * 16 + 14]);
    scatter.arrange(view(16), true);
    expect(depths(batches.fine)).toEqual([-10, -100]);
    expect(depths(batches.moving)).toEqual([-10, -100, -100]);
    expect(depths(batches.light)).toEqual([-100]);
    expect(depths(batches.light, 4).sort()).toEqual([-10, -100, -100, 20].sort());
    const shadow = [batches.light.onBeforeShadow, batches.light.onAfterShadow].map((hook) => hook as unknown as () => void);
    shadow[0]!();
    expect(batches.light.count).toBe(spots.length);
    shadow[1]!();
    expect(batches.light.count).toBe(1);
    // Copies keep their own tint when a view reorders them.
    expect(batches.fine.instanceColor!.array.slice(0, 6)).toEqual(new Float32Array([0.5, 0, 0, 1, 0, 0]));
    const version = batches.light.instanceMatrix.version;
    scatter.arrange(view(16), false);
    expect(batches.light.instanceMatrix.version).toBe(version);
    scatter.arrange(view(1000), false);
    expect([batches.fine.count, batches.light.count, batches.moving.count]).toEqual([0, 3, 3]);
  });
});
