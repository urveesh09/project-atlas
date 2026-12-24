import * as THREE from 'three';

/**
 * Many copies of one small model over the whole city: trees and landmarks (ADR-111). For each
 * view, only those on screen are drawn, and only those near enough to show it in full. One
 * batch draws the near ones and one the others, so each kind costs at most one more draw call.
 */
export interface Spot {
  matrix: THREE.Matrix4;
  /** Bounds in the world. */
  sphere: THREE.Sphere;
  scale: number;
  tint?: THREE.Color;
}
export interface ScatterView {
  frustum: THREE.Frustum;
  eye: THREE.Vector3;
  /** Rendered pixels across one unit, one unit from the eye. */
  pixels: number;
  /** A copy is drawn in full from this many rendered pixels to a unit of its own model. */
  close: number;
}
export interface ScatterOrder {
  /** Copies drawn in full, those drawn light, and those off screen, each in their given order. */
  near: number[];
  far: number[];
  unseen: number[];
}

export function scatterOrder(spots: readonly Pick<Spot, 'sphere' | 'scale'>[], { frustum, eye, pixels, close }: ScatterView): ScatterOrder {
  const order: ScatterOrder = { near: [], far: [], unseen: [] };
  spots.forEach(({ sphere, scale }, i) => {
    const list = !frustum.intersectsSphere(sphere) ? order.unseen : (pixels * scale) / Math.max(1e-3, eye.distanceTo(sphere.center)) >= close ? order.near : order.far;
    list.push(i);
  });
  return order;
}

export interface ScatterBatches {
  /** The whole model, for near copies. */
  fine: THREE.InstancedMesh;
  /** The same outline in fewer triangles, for the others. It casts every copy's shadow. */
  light: THREE.InstancedMesh;
  /** Parts that move by themselves, drawn for every copy on screen. */
  moving?: THREE.InstancedMesh | null;
}

const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

export class Scatter {
  private drawn: ScatterOrder | null = null;

  constructor(
    readonly spots: readonly Spot[],
    readonly batches: ScatterBatches,
  ) {
    for (const mesh of this.meshes) {
      // `arrange` picks the copies on screen, so the batch as a whole is never culled.
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Tinted batches share a material, so all have colours from the start: one that gained them
      // later would switch the material between two programs in every frame.
      if (spots.some((spot) => spot.tint)) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(spots.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
    }
    // The shadow map outlives the view it was drawn in, so it takes every copy.
    const { light } = batches;
    let shown = 0;
    light.onBeforeShadow = () => {
      shown = light.count;
      light.count = spots.length;
    };
    light.onAfterShadow = () => {
      light.count = shown;
    };
  }

  get meshes(): THREE.InstancedMesh[] {
    const { fine, light, moving } = this.batches;
    return moving ? [fine, light, moving] : [fine, light];
  }

  /** Choose what to draw for a view; `shadows` when this frame also draws the shadow map. */
  arrange(view: ScatterView, shadows: boolean) {
    const next = scatterOrder(this.spots, view),
      last = this.drawn;
    if (last && !shadows && same(last.near, next.near) && same(last.far, next.far)) return;
    this.drawn = next;
    const { fine, light, moving } = this.batches;
    this.place(fine, next.near, next.near.length);
    if (moving) this.place(moving, [...next.near, ...next.far], next.near.length + next.far.length);
    this.place(light, shadows ? [...next.far, ...next.near, ...next.unseen] : next.far, next.far.length);
  }

  /** Lay copies into a batch in the given order and draw the first `count`. */
  private place(mesh: THREE.InstancedMesh, order: readonly number[], count: number) {
    order.forEach((at, i) => {
      const { matrix, tint } = this.spots[at]!;
      mesh.setMatrixAt(i, matrix);
      if (tint) mesh.setColorAt(i, tint);
    });
    mesh.count = count;
    if (!order.length) return;
    for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
      if (!attribute) continue;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, order.length * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
}
