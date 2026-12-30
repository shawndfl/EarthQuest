import { describe, expect, it, vi } from 'vitest';
import { BodyType, Collider2D, CollisionLayer, CollisionType } from '../../src/components/Collider2D';
import { contact, makeOBB, sweep } from '../../src/collision2d/Geometry';
import { QuadTree } from '../../src/collision2d/QuadTree';
import { CollisionWorld2D } from '../../src/collision2d/CollisionWorld2D';
import { Vector3 } from 'three';
import { Transform } from '../../src/components/Transform';
import { World } from '../../src/ecs/World';
import { CollisionSystem2D } from '../../src/systems/CollisionSystem2D';

const dynamic = (width = 1, height = 1) => new Collider2D(width, height, {
  bodyType: BodyType.Dynamic, layer: CollisionLayer.Player,
});
const wall = (width = 1, height = 1) => new Collider2D(width, height);
const trigger = () => new Collider2D(1, 1, { collisionType: CollisionType.Trigger });

describe('geometry', () => {
  it('detects edge contact and normal points from B to A', () => {
    const a = makeOBB({ x: 0, y: 0 }, 1, 1, { x: 0, y: 0 });
    const b = makeOBB({ x: 1, y: 0 }, 1, 1, { x: 0, y: 0 });
    expect(contact(a, b)).toMatchObject({ normal: { x: -1, y: 0 }, penetration: 0 });
    expect(contact(a, makeOBB({ x: 3, y: 0 }, 1, 1, { x: 0, y: 0 }))).toBeUndefined();
  });
  it('supports rotations, containment, identical centers, and offsets', () => {
    const a = makeOBB({ x: 0, y: 0 }, 1, 1, { x: 1, y: 0 }, Math.PI / 2);
    expect(a.center.x).toBeCloseTo(0);
    expect(a.center.y).toBeCloseTo(1);
    expect(contact(a, makeOBB({ x: 0, y: 1 }, 3, 3, { x: 0, y: 0 }))?.penetration).toBeGreaterThan(0);
    expect(contact(a, a)?.normal.x).toBeTypeOf('number');
    expect(() => makeOBB({ x: 0, y: 0 }, 0, 1, { x: 0, y: 0 })).toThrow();
  });
  it('sweeps through a thin rotated obstacle', () => {
    const a = makeOBB({ x: -4, y: 0 }, 1, 1, { x: 0, y: 0 });
    const b = makeOBB({ x: 0, y: 0 }, .2, 3, { x: 0, y: 0 }, 0, Math.PI / 8);
    expect(sweep(a, b, { x: 8, y: 0 })?.timeOfImpact).toBeLessThan(.5);
  });
});

describe('QuadTree', () => {
  it('inserts, moves, removes, handles spanning objects and expands into negative coordinates', () => {
    const tree = new QuadTree<number>({ minX: 0, minY: 0, maxX: 8, maxY: 8 }, 1, 4);
    tree.insert(1, { minX: 1, minY: 1, maxX: 2, maxY: 2 });
    tree.insert(2, { minX: 3, minY: 3, maxX: 5, maxY: 5 });
    tree.insert(3, { minX: -20, minY: -20, maxX: -19, maxY: -19 });
    expect(tree.query({ minX: 3, minY: 3, maxX: 5, maxY: 5 })).toEqual([2]);
    expect(tree.query({ minX: -20, minY: -20, maxX: -19, maxY: -19 })).toEqual([3]);
    tree.update(1, { minX: 7, minY: 7, maxX: 8, maxY: 8 });
    expect(tree.query({ minX: 0, minY: 0, maxX: 2, maxY: 2 })).toEqual([]);
    tree.remove(2);
    expect(tree.size).toBe(2);
    expect(tree.query({ minX: -30, minY: -30, maxX: 30, maxY: 30 }).sort()).toEqual([1, 3]);
  });
});

describe('CollisionWorld2D', () => {
  it('stops at a wall, slides, and predictions do not commit', () => {
    const world = new CollisionWorld2D();
    world.register(1, dynamic(), { x: 0, y: 0 });
    world.register(2, wall(1, 10), { x: 2, y: 0 });
    const before = world.getBox(1)!.center;
    const prediction = world.predictMovement(1, { x: 4, y: 2 });
    expect(prediction.resolvedMovement.x).toBeCloseTo(1);
    expect(prediction.resolvedMovement.y).toBeCloseTo(2);
    expect(world.getBox(1)!.center).toEqual(before);
    expect(world.hasEntered(1, 2)).toBe(false);
    expect(world.move(1, { x: 4, y: 2 }).resolvedMovement).toEqual(prediction.resolvedMovement);
    world.finishStep();
    expect(world.hasEntered(1, 2)).toBe(true);
    world.finishStep();
    expect(world.isStaying(1, 2)).toBe(true);
    world.remove(2);
    world.finishStep();
    expect(world.hasExited(1, 2)).toBe(true);
  });
  it('filters masks, reindexes replacement and body type changes', () => {
    const world = new CollisionWorld2D();
    const a = dynamic();
    a.mask = CollisionLayer.Enemy;
    const b = wall();
    world.register(1, a, { x: 0, y: 0 });
    world.register(2, b, { x: 0, y: 0 });
    expect(world.predictMovement(1, { x: 1, y: 0 }).collisions).toEqual([]);
    b.layer = CollisionLayer.Enemy;
    world.sync(2, b, { x: 0, y: 0 });
    expect(world.queryArea({ minX: -1, minY: -1, maxX: 1, maxY: 1 })).toEqual([1, 2]);
    b.bodyType = BodyType.Dynamic;
    world.sync(2, b, { x: 0, y: 0 });
    expect(world.staticIndex.size).toBe(0);
    expect(world.dynamicIndex.size).toBe(2);
    b.enabled = false;
    world.sync(2, b, { x: 0, y: 0 });
    expect(world.dynamicIndex.size).toBe(1);
  });
  it('records a trigger crossed within a step without blocking', () => {
    const world = new CollisionWorld2D();
    world.register(1, dynamic(), { x: 0, y: 0 });
    world.register(2, trigger(), { x: 2, y: 0 });
    const enter = vi.fn(), exit = vi.fn();
    world.onCollisionEnter(enter);
    world.onCollisionExit(exit);
    const prediction = world.predictMovement(1, { x: 4, y: 0 });
    expect(prediction.entered).toContain(2);
    expect(prediction.exited).toContain(2);
    expect(prediction.blocked).toBe(false);
    expect(enter).not.toHaveBeenCalled();
    world.move(1, { x: 4, y: 0 });
    world.finishStep();
    expect(enter).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledOnce();
  });
  it('does not predict a trigger behind a blocking wall', () => {
    const world = new CollisionWorld2D();
    world.register(1, dynamic(), { x: 0, y: 0 });
    world.register(2, wall(), { x: 2, y: 0 });
    world.register(3, trigger(), { x: 4, y: 0 });
    expect(world.predictCollision(1, 3, { x: 5, y: 0 }).wouldHit).toBe(false);
  });
  it('pushes a dynamic body and stops both before a static wall', () => {
    const world = new CollisionWorld2D();
    world.register(1, dynamic(), { x: 0, y: 0 });
    world.register(2, dynamic(), { x: 1.5, y: 0 });
    world.register(3, wall(), { x: 4, y: 0 });
    const prediction = world.predictMovement(1, { x: 4, y: 0 });
    expect(world.getPosition(2)?.x).toBe(1.5);
    expect(prediction.resolvedMovement.x).toBeGreaterThan(.5);
    const actual = world.move(1, { x: 4, y: 0 });
    expect(actual.resolvedMovement.x).toBeCloseTo(prediction.resolvedMovement.x);
    expect(world.getPosition(2)!.x).toBeLessThanOrEqual(3.000001);
    expect(world.getPosition(1)!.x + 1).toBeLessThanOrEqual(world.getPosition(2)!.x + .000001);
  });
  it('tracks multiple contacts, then exits when a collider is disabled', () => {
    const world = new CollisionWorld2D();
    const a = dynamic();
    const b = wall();
    const c = trigger();
    world.register(1, a, { x: 0, y: 0 });
    world.register(2, b, { x: 1, y: 0 });
    world.register(3, c, { x: 0, y: 1 });
    world.finishStep();
    expect(world.getCollisions(1).sort()).toEqual([2, 3]);
    expect(world.hasEntered(1, 2)).toBe(true);
    expect(world.hasEntered(1, 3)).toBe(true);
    b.enabled = false;
    world.sync(2, b, { x: 1, y: 0 });
    world.finishStep();
    expect(world.hasExited(1, 2)).toBe(true);
    expect(world.isStaying(1, 3)).toBe(true);
  });
  it('rejects duplicate identities and invalid dimensions', () => {
    const world = new CollisionWorld2D();
    world.register(7, wall(), { x: 0, y: 0 });
    world.register(7, dynamic(), { x: 3, y: 0 });
    expect(world.colliderCount).toBe(1);
    expect(world.staticIndex.size).toBe(0);
    expect(world.dynamicIndex.size).toBe(1);
    expect(() => new Collider2D(-1, 1)).toThrow();
  });
  it('resolves a corner without moving through either wall', () => {
    const world = new CollisionWorld2D();
    world.register(1, dynamic(), { x: 0, y: 0 });
    world.register(2, wall(1, 5), { x: 2, y: 0 });
    world.register(3, wall(5, 1), { x: 0, y: 2 });
    const result = world.predictMovement(1, { x: 4, y: 4 });
    expect(result.resolvedMovement.x).toBeCloseTo(1);
    expect(result.resolvedMovement.y).toBeCloseTo(1);
  });
  it('records a transient contact during a bounded rotation', () => {
    const world = new CollisionWorld2D();
    world.register(1, new Collider2D(4, .2, { bodyType: BodyType.Dynamic }), { x: 0, y: 0 });
    world.register(2, trigger(), { x: 0, y: 1.7 });
    world.finishStep();
    world.sync(1, world.getCollider(1)!, { x: 0, y: 0 }, Math.PI);
    world.finishStep();
    expect(world.hasEntered(1, 2)).toBe(true);
    expect(world.hasExited(1, 2)).toBe(true);
  });
});

describe('CollisionSystem2D ECS adapter', () => {
  it('consumes requested movement, writes X/Z position, and unregisters destroyed entities', () => {
    const ecs = new World();
    const system = new CollisionSystem2D();
    ecs.addSystem(system);
    const player = ecs.createEntity(), barrier = ecs.createEntity();
    const transform = ecs.addComponent(player, new Transform(new Vector3(0, 5, 0)));
    const body = ecs.addComponent(player, dynamic());
    ecs.addComponent(barrier, new Transform(new Vector3(2, 0, 0)));
    ecs.addComponent(barrier, wall());
    body.displacement.x = 4;
    ecs.update(1 / 60);
    expect(transform.position.x).toBeCloseTo(1);
    expect(transform.position.y).toBe(5);
    expect(body.displacement.x).toBe(0);
    ecs.destroyEntity(barrier);
    ecs.update(1 / 60);
    expect(system.collision.getCollider(barrier)).toBeUndefined();
    expect(system.collision.hasExited(player, barrier)).toBe(true);
  });
  it('unregisters a disabled collider after its entity is destroyed', () => {
    const ecs = new World();
    const system = new CollisionSystem2D();
    ecs.addSystem(system);
    const entity = ecs.createEntity();
    ecs.addComponent(entity, new Transform(new Vector3()));
    const body = ecs.addComponent(entity, dynamic());
    ecs.update(1 / 60);
    body.enabled = false;
    ecs.update(1 / 60);
    ecs.destroyEntity(entity);
    ecs.update(1 / 60);
    expect(system.collision.colliderCount).toBe(0);
  });
});
