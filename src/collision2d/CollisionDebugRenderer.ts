import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, Scene } from 'three';
import { BodyType, CollisionType } from '../components/Collider2D';
import { CollisionWorld2D } from './CollisionWorld2D';
import type { AABB, OBB, Vec2 } from './Geometry';

export interface CollisionDebugOptions {
  enabled: boolean;
  showColliders: boolean;
  showAABB: boolean;
  showStaticQuadTree: boolean;
  showDynamicQuadTree: boolean;
  showContactNormals: boolean;
  showPredictedMovement: boolean;
  showResolvedMovement: boolean;
  showEntityIds: boolean;
}
const defaults: CollisionDebugOptions = {
  enabled: false, showColliders: true, showAABB: false, showStaticQuadTree: false,
  showDynamicQuadTree: false, showContactNormals: true, showPredictedMovement: true,
  showResolvedMovement: true, showEntityIds: false,
};
const colors = {
  static: [0, 1, 0], dynamic: [0.1, 0.5, 1], trigger: [.7, .1, 1],
  active: [1, 0, 0], predicted: [1, 1, 0], aabb: [1, .5, 0],
  tree: [.5, .5, .5], normal: [1, 1, 1], resolved: [0, 1, 1],
} as const;

/** A single batched line object for collision debugging on the X/Z ground plane. */
export class CollisionDebugRenderer {
  readonly options = { ...defaults };
  private readonly geometry = new BufferGeometry();
  private readonly material = new LineBasicMaterial({ vertexColors: true, depthTest: false });
  private readonly lines = new LineSegments(this.geometry, this.material);
  private positions = new Float32Array(0);
  private vertexColors = new Float32Array(0);
  private used = 0;
  private readonly label: HTMLPreElement;
  private readonly recentEvents: string[] = [];
  private readonly unsubscribe: Array<() => void>;

  constructor(private readonly scene: Scene, private readonly world: CollisionWorld2D) {
    this.lines.renderOrder = 100000;
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    scene.add(this.lines);
    this.label = document.createElement('pre');
    this.label.className = 'collision-debug-stats';
    this.label.hidden = true;
    document.body.append(this.label);
    this.unsubscribe = [
      world.onCollisionEnter((a, b) => this.record('enter', a, b)),
      world.onCollisionStay((a, b) => this.record('stay', a, b)),
      world.onCollisionExit((a, b) => this.record('exit', a, b)),
    ];
  }
  setDebugEnabled(enabled: boolean): void { this.setDebugOptions({ enabled }); }
  setDebugOptions(options: Partial<CollisionDebugOptions>): void {
    Object.assign(this.options, options);
    this.lines.visible = this.options.enabled;
    this.label.hidden = !this.options.enabled;
    if (!this.options.enabled) this.geometry.setDrawRange(0, 0);
  }
  update(): void {
    if (!this.options.enabled) return;
    this.used = 0;
    const active = new Set<number>();
    const predicted = new Set(this.world.lastMovement?.result.collisions.map(hit => hit.entityB) ?? []);
    const ids: number[] = [];
    this.world.forEachCollider((id, box, collider) => {
      ids.push(id);
      if (this.world.getCollisions(id).length) active.add(id);
      if (this.options.showColliders) {
        const color = predicted.has(id) ? colors.predicted : active.has(id) ? colors.active :
          collider.collisionType === CollisionType.Trigger
          ? colors.trigger : collider.bodyType === BodyType.Static ? colors.static : colors.dynamic;
        this.box(box, color);
      }
      if (this.options.showAABB) this.rect(box.aabb, colors.aabb);
    });
    if (this.options.showStaticQuadTree)
      for (const bounds of this.world.staticIndex.nodeBounds()) this.rect(bounds, colors.tree);
    if (this.options.showDynamicQuadTree)
      for (const bounds of this.world.dynamicIndex.nodeBounds()) this.rect(bounds, colors.tree);
    const last = this.world.lastMovement;
    if (last) {
      if (this.options.showPredictedMovement)
        this.segment(last.start, { x: last.start.x + last.result.requestedMovement.x,
          y: last.start.y + last.result.requestedMovement.y }, colors.predicted);
      if (this.options.showResolvedMovement)
        this.segment(last.start, { x: last.start.x + last.result.resolvedMovement.x,
          y: last.start.y + last.result.resolvedMovement.y }, colors.resolved);
      if (this.options.showContactNormals)
        for (const hit of last.result.collisions) {
          const box = this.world.getBox(hit.entityA);
          if (box) this.segment(box.center, { x: box.center.x + hit.normal.x * .5,
            y: box.center.y + hit.normal.y * .5 }, colors.normal);
        }
    }
    this.geometry.setDrawRange(0, this.used / 3);
    if (this.geometry.attributes.position) this.geometry.attributes.position.needsUpdate = true;
    if (this.geometry.attributes.color) this.geometry.attributes.color.needsUpdate = true;
    const stats = this.world.statistics;
    this.label.textContent = `Collision debug\nStatic: ${stats.staticColliderCount}  Dynamic: ${stats.dynamicColliderCount}\n` +
      `Pairs: ${stats.activeCollisionPairs}  Candidates: ${stats.broadPhaseCandidates}\n` +
      `Narrow tests: ${stats.narrowPhaseTests}  Queries: ${stats.quadTreeQueries}\n` +
      `Response iterations: ${stats.responseIterations}  Update: ${stats.updateTimeMs.toFixed(2)} ms` +
      (this.options.showEntityIds ? `\nEntity IDs: ${ids.join(', ')}` : '') +
      `\nRecent: ${this.recentEvents.join(' | ')}`;
  }
  dispose(): void {
    this.scene.remove(this.lines);
    this.geometry.dispose();
    this.material.dispose();
    this.label.remove();
    for (const stop of this.unsubscribe) stop();
  }
  private record(type: string, a: number, b: number): void {
    this.recentEvents.push(`${type} ${a}:${b}`);
    if (this.recentEvents.length > 5) this.recentEvents.shift();
  }
  private reserve(extra: number): void {
    const needed = this.used + extra;
    if (needed <= this.positions.length) return;
    const size = Math.max(needed, this.positions.length * 2, 192);
    const positions = new Float32Array(size), colors = new Float32Array(size);
    positions.set(this.positions);
    colors.set(this.vertexColors);
    this.positions = positions;
    this.vertexColors = colors;
    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new BufferAttribute(this.vertexColors, 3));
  }
  private segment(a: Vec2, b: Vec2, color: readonly number[]): void {
    this.reserve(6);
    this.positions.set([a.x, .08, a.y, b.x, .08, b.y], this.used);
    this.vertexColors.set([...color, ...color], this.used);
    this.used += 6;
  }
  private rect(box: AABB, color: readonly number[]): void {
    const a = { x: box.minX, y: box.minY }, b = { x: box.maxX, y: box.minY };
    const c = { x: box.maxX, y: box.maxY }, d = { x: box.minX, y: box.maxY };
    this.segment(a, b, color); this.segment(b, c, color);
    this.segment(c, d, color); this.segment(d, a, color);
  }
  private box(box: OBB, color: readonly number[]): void {
    const corner = (x: number, y: number): Vec2 => ({
      x: box.center.x + x * box.halfWidth * box.axisX.x + y * box.halfHeight * box.axisY.x,
      y: box.center.y + x * box.halfWidth * box.axisX.y + y * box.halfHeight * box.axisY.y,
    });
    const a = corner(-1, -1), b = corner(1, -1), c = corner(1, 1), d = corner(-1, 1);
    this.segment(a, b, color); this.segment(b, c, color);
    this.segment(c, d, color); this.segment(d, a, color);
  }
}
