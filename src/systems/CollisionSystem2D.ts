import { Collider2D, BodyType } from '../components/Collider2D';
import { Shadow } from '../components/Shadow';
import { Transform } from '../components/Transform';
import { CollisionWorld2D } from '../collision2d/CollisionWorld2D';
import { CollisionDebugRenderer, type CollisionDebugOptions } from '../collision2d/CollisionDebugRenderer';
import type { System, UpdateEvent } from '../ecs/World';

/** ECS adapter: movement systems request displacement; this system owns positional response. */
export class CollisionSystem2D implements System {
  readonly collision = new CollisionWorld2D();
  private debug?: CollisionDebugRenderer;
  attachDebugRenderer(renderer: CollisionDebugRenderer): void { this.debug = renderer; }
  setDebugEnabled(enabled: boolean): void { this.debug?.setDebugEnabled(enabled); }
  setDebugOptions(options: Partial<CollisionDebugOptions>): void { this.debug?.setDebugOptions(options); }
  get debugEnabled(): boolean { return this.debug?.options.enabled ?? false; }
  dispose(): void { this.debug?.dispose(); }
  update({ world }: UpdateEvent): void {
    const start = performance.now();
    this.collision.statistics.quadTreeQueries = 0;
    this.collision.statistics.broadPhaseCandidates = 0;
    this.collision.statistics.narrowPhaseTests = 0;
    this.collision.statistics.responseIterations = 0;
    const seen = new Set<number>();
    for (const [entity, transform, collider] of world.query(Transform, Collider2D)) {
      seen.add(entity);
      this.collision.sync(entity, collider, { x: transform.position.x, y: transform.position.z },
        -transform.object3D.rotation.y);
    }
    this.collision.forEachCollider((entity) => {
      if (!seen.has(entity)) this.collision.remove(entity);
    }, true);
    for (const [entity, , collider] of world.query(Transform, Collider2D)) {
      if (!collider.enabled || collider.bodyType !== BodyType.Dynamic) continue;
      const requested = { ...collider.displacement };
      collider.displacement.x = collider.displacement.y = 0;
      if (requested.x === 0 && requested.y === 0) continue;
      this.collision.move(entity, requested);
    }
    for (const [entity, transform, collider] of world.query(Transform, Collider2D)) {
      if (!collider.enabled || collider.bodyType !== BodyType.Dynamic) continue;
      const target = this.collision.getPosition(entity);
      if (!target) continue;
      const dx = target.x - transform.position.x, dz = target.y - transform.position.z;
      transform.position.x = target.x;
      transform.position.z = target.y;
      const shadow = world.getComponent(entity, Shadow);
      const shadowTransform = shadow && world.getComponent(shadow.childEntity, Transform);
      if (shadowTransform) {
        shadowTransform.position.x += dx;
        shadowTransform.position.z += dz;
      }
    }
    this.collision.finishStep();
    this.collision.statistics.updateTimeMs = performance.now() - start;
  }
}
