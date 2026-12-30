import { BodyType, CollisionType, type Collider2D } from '../components/Collider2D';
import {
  contact, EPSILON, intersects, makeOBB, sweep, translate, union, type AABB,
  type Contact, type OBB, type Vec2
} from './Geometry';
import { QuadTree } from './QuadTree';

export interface CollisionManifold extends Contact {
  entityA: number;
  entityB: number;
  isTrigger: boolean;
  timeOfImpact?: number;
}
export interface CollisionPrediction {
  requestedMovement: Vec2;
  resolvedMovement: Vec2;
  collisions: CollisionManifold[];
  entered: number[];
  staying: number[];
  exited: number[];
  blocked: boolean;
}
export interface PredictedCollisionState {
  isColliding: boolean;
  hasEntered: boolean;
  hasExited: boolean;
  isStaying: boolean;
  wouldHit: boolean;
  wouldOverlap: boolean;
  timeOfImpact?: number;
  manifold?: CollisionManifold;
}
export interface CollisionStatistics {
  staticColliderCount: number;
  dynamicColliderCount: number;
  quadTreeQueries: number;
  broadPhaseCandidates: number;
  narrowPhaseTests: number;
  activeCollisionPairs: number;
  responseIterations: number;
  updateTimeMs: number;
}
interface Entry {
  collider: Collider2D; position: Vec2; rotation: number; box: OBB;
  bodyType: BodyType; enabled: boolean; offset: Vec2; localRotation: number;
}
type Listener = (a: number, b: number) => void;
const ZERO = { x: 0, y: 0 };
const key = (a: number, b: number): string => a < b ? `${a}:${b}` : `${b}:${a}`;

/** 
 * Rendering-independent collision engine. Entity IDs are supplied by the owning ECS.
 */
export class CollisionWorld2D {
  readonly staticIndex: QuadTree<number>;
  readonly dynamicIndex: QuadTree<number>;
  readonly statistics: CollisionStatistics = {
    staticColliderCount: 0, dynamicColliderCount: 0,
    quadTreeQueries: 0, broadPhaseCandidates: 0, narrowPhaseTests: 0,
    activeCollisionPairs: 0, responseIterations: 0, updateTimeMs: 0
  };

  private readonly entries = new Map<number, Entry>();

  private active = new Set<string>();
  private entered = new Set<string>();
  private staying = new Set<string>();
  private exited = new Set<string>();
  private readonly swept = new Set<string>();
  private readonly listeners = { enter: new Set<Listener>(), stay: new Set<Listener>(), exit: new Set<Listener>() };
  private readonly candidates: number[] = [];
  lastMovement?: { entity: number; start: Vec2; result: CollisionPrediction };
  maxIterations = 4;

  constructor(bounds: AABB = { minX: -64, minY: -64, maxX: 64, maxY: 64 }) {
    this.staticIndex = new QuadTree(bounds);
    this.dynamicIndex = new QuadTree(bounds);
  }
  get colliderCount(): number {
    return this.entries.size;
  }
  getCollider(entity: number): Collider2D | undefined {
    return this.entries.get(entity)?.collider;
  }
  getBox(entity: number): OBB | undefined {
    return this.entries.get(entity)?.box;
  }
  getPosition(entity: number): Vec2 | undefined {
    const position = this.entries.get(entity)?.position;
    return position && { ...position };
  }
  forEachCollider(callback: (entity: number, box: OBB, collider: Collider2D) => void,
    includeDisabled = false): void {

    for (const [id, entry] of this.entries) {
      if (includeDisabled || entry.collider.enabled) callback(id, entry.box, entry.collider);
    }
  }

  register(entity: number, collider: Collider2D, position: Vec2, rotation = 0): void {
    this.remove(entity);
    const box = makeOBB(position, collider.width, collider.height, collider.offset, rotation, collider.rotation);
    const entry = {
      collider, position: { ...position }, rotation, box,
      bodyType: collider.bodyType, enabled: collider.enabled, offset: { ...collider.offset },
      localRotation: collider.rotation
    };
    this.entries.set(entity, entry);
    if (collider.enabled) {
      this.index(collider).insert(entity, box.aabb);
    }
    this.count();
  }

  /**
   * Update an entity's collider when its shape or transform changes, including swept rotation contacts. 
   */
  sync(entity: number, collider: Collider2D, position: Vec2, rotation = 0): void {
    const old = this.entries.get(entity);
    if (old && old.collider === collider && old.position.x === position.x && old.position.y === position.y &&
      old.rotation === rotation && old.box.halfWidth * 2 === collider.width &&
      old.box.halfHeight * 2 === collider.height && old.enabled === collider.enabled &&
      old.bodyType === collider.bodyType && old.localRotation === collider.rotation &&
      old.offset.x === collider.offset.x && old.offset.y === collider.offset.y) return;
    if (old?.enabled && collider.enabled &&
      (old.rotation !== rotation || old.localRotation !== collider.rotation))
      this.trackRotation(entity, old, collider, position, rotation);
    this.register(entity, collider, position, rotation);
  }



  /**
   * Sample angular motion only when rotation changes; broad phase covers the full pivot radius. 
   * @param entity 
   * @param old 
   * @param collider 
   * @param position 
   * @param rotation 
   */
  private trackRotation(entity: number, old: Entry, collider: Collider2D,
    position: Vec2, rotation: number): void {
    const angle = rotation + collider.rotation - old.rotation - old.localRotation;
    const steps = Math.min(16, Math.max(1, Math.ceil(Math.abs(angle) / (Math.PI / 16))));
    const radius = Math.hypot(Math.abs(collider.offset.x) + collider.width / 2,
      Math.abs(collider.offset.y) + collider.height / 2);
    const bounds: AABB = {
      minX: Math.min(old.position.x, position.x) - radius,
      minY: Math.min(old.position.y, position.y) - radius,
      maxX: Math.max(old.position.x, position.x) + radius,
      maxY: Math.max(old.position.y, position.y) + radius
    };
    const candidates = [...this.nearby(bounds)];
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const interpolated = {
        x: old.position.x + (position.x - old.position.x) * t,
        y: old.position.y + (position.y - old.position.y) * t
      };
      const box = makeOBB(interpolated, collider.width, collider.height, collider.offset,
        old.rotation + (rotation - old.rotation) * t,
        old.localRotation + (collider.rotation - old.localRotation) * t);
      for (const id of candidates) {
        if (id === entity) continue;
        const other = this.entries.get(id);
        if (other && this.compatible(collider, other.collider) && contact(box, other.box))
          this.swept.add(key(entity, id));
      }
    }
  }

  remove(entity: number): void {
    const entry = this.entries.get(entity);
    if (!entry) return;
    (entry.bodyType === BodyType.Static ? this.staticIndex : this.dynamicIndex).remove(entity);
    this.entries.delete(entity);
    this.count();
  }

  private count(): void {
    this.statistics.staticColliderCount = this.staticIndex.size;
    this.statistics.dynamicColliderCount = this.dynamicIndex.size;
  }

  private index(collider: Collider2D): QuadTree<number> {
    return collider.bodyType === BodyType.Static ? this.staticIndex : this.dynamicIndex;
  }

  private nearby(bounds: AABB): number[] {
    this.candidates.length = 0;
    this.staticIndex.query(bounds, this.candidates);
    this.dynamicIndex.query(bounds, this.candidates);
    this.statistics.quadTreeQueries += 2;
    this.statistics.broadPhaseCandidates += this.candidates.length;
    this.candidates.sort((a, b) => a - b);
    return this.candidates;
  }

  private compatible(a: Collider2D, b: Collider2D): boolean {
    return a.enabled && b.enabled && (a.mask & b.layer) !== 0 && (b.mask & a.layer) !== 0;
  }

  private manifold(a: number, b: number, hit: Contact, trigger: boolean, timeOfImpact?: number): CollisionManifold {
    return { entityA: a, entityB: b, ...hit, isTrigger: trigger, timeOfImpact };
  }

  /**
   * 
   * @param entity 
   * @param moved 
   * @returns 
   */
  private boxAt(entity: number, moved: Map<number, Vec2>): OBB {
    return translate(this.entries.get(entity)!.box, moved.get(entity) ?? ZERO);
  }

  /** Predict collision response and any resulting pushes without changing registered collider positions.
   * @param entity Entity whose movement is being resolved.
   * @param movement Requested displacement for this entity.
   * @param moved Accumulated predicted displacement for each affected entity.
   * @param touches Collision pair keys encountered during this prediction.
   * @param depth Current recursive push depth, bounded by maxIterations.
   * @param visiting Entities already in the current push chain, used to prevent cycles.
   */
  private predict(entity: number, movement: Vec2, moved: Map<number, Vec2>, touches: Set<string>, depth = 0,
    visiting = new Set<number>()): CollisionPrediction {

    const entry = this.entries.get(entity);
    if (!entry || !entry.collider.enabled) {
      throw new Error(`No enabled collider for entity ${entity}`);
    }
    visiting.add(entity);
    const requestedMovement = { ...movement };
    let box = this.boxAt(entity, moved);
    let remaining = { ...movement };
    let position = { x: 0, y: 0 };
    const hits = new Map<number, CollisionManifold>();
    const crossed = new Set<number>();
    const previous = new Set(this.getCollisions(entity));

    const steps = entry.collider.bodyType === BodyType.Dynamic ? this.maxIterations : 1;
    for (let iteration = 0; iteration < steps; iteration++) {
      this.statistics.responseIterations++;
      const end = translate(box, remaining);
      const sweptBounds = union(box.aabb, end.aabb);
      const candidates = [...new Set([...this.nearby(sweptBounds),
      ...[...moved.keys()].filter(id => this.entries.has(id) &&
        intersects(this.boxAt(id, moved).aabb, sweptBounds))])].sort((a, b) => a - b);
      const triggers: number[] = [];
      let earliest = 1;
      let blocking: CollisionManifold | undefined;
      for (const id of candidates) {
        if (id === entity) continue;
        const other = this.entries.get(id);
        if (!other || !this.compatible(entry.collider, other.collider)) continue;
        this.statistics.narrowPhaseTests++;
        const otherBox = this.boxAt(id, moved);
        const overlap = contact(box, otherBox);
        const sweepHit = overlap && overlap.penetration > EPSILON ? undefined : sweep(box, otherBox, remaining);
        const trigger = entry.collider.collisionType === CollisionType.Trigger ||
          other.collider.collisionType === CollisionType.Trigger;
        if (trigger) {
          triggers.push(id);
          continue;
        }
        if (entry.collider.bodyType !== BodyType.Dynamic) continue;
        if (overlap && overlap.penetration > EPSILON) {
          const hit = this.manifold(entity, id, overlap, false, 0);
          hits.set(id, hit);
          if (!blocking || earliest > 0) { earliest = 0; blocking = hit; }
        } else if (sweepHit && sweepHit.timeOfImpact <= earliest + EPSILON) {
          earliest = sweepHit.timeOfImpact;
          const atHit = translate(box, { x: remaining.x * earliest, y: remaining.y * earliest });
          const geometry = contact(atHit, otherBox) ?? {
            normal: sweepHit.normal,
            penetration: 0, minimumTranslation: ZERO
          };
          const hit = this.manifold(entity, id, { ...geometry, normal: sweepHit.normal }, false, earliest);
          hits.set(id, hit);
          blocking = hit;
        }
      }
      // Check triggers only over the segment actually traveled before the next solid contact.
      const traveled = { x: remaining.x * earliest, y: remaining.y * earliest };
      const traveledEnd = translate(box, traveled);
      for (const id of triggers) {
        const otherBox = this.boxAt(id, moved);
        const overlap = contact(box, otherBox);
        const sweepHit = sweep(box, otherBox, traveled);
        const final = contact(traveledEnd, otherBox);
        if (overlap || sweepHit || final) {
          crossed.add(id);
          const hit = overlap ?? final ?? {
            normal: sweepHit?.normal ?? { x: 1, y: 0 },
            penetration: 0, minimumTranslation: ZERO
          };
          hits.set(id, this.manifold(entity, id, hit, true, sweepHit?.timeOfImpact));
        }
      }
      if (!blocking) {
        position = { x: position.x + remaining.x, y: position.y + remaining.y };
        box = end;
        break;
      }
      // Separate initial overlap; swept contacts stop exactly at the surface.
      const correction = blocking.penetration > EPSILON ? blocking.minimumTranslation : ZERO;
      const delta = {
        x: remaining.x * earliest + correction.x,
        y: remaining.y * earliest + correction.y
      };
      position = { x: position.x + delta.x, y: position.y + delta.y };
      box = translate(box, delta);
      const rest = { x: remaining.x * (1 - earliest), y: remaining.y * (1 - earliest) };
      const into = rest.x * blocking.normal.x + rest.y * blocking.normal.y;
      const other = this.entries.get(blocking.entityB)!;
      if (into < -EPSILON && other.collider.bodyType === BodyType.Dynamic &&
        other.collider.inverseMass > 0 && !visiting.has(blocking.entityB) && depth < this.maxIterations) {
        const aMass = Math.max(0, entry.collider.inverseMass);
        const bMass = Math.max(0, other.collider.inverseMass);
        const share = bMass / (aMass + bMass);
        const push = {
          x: -blocking.normal.x * -into * share,
          y: -blocking.normal.y * -into * share
        };
        const child = this.predict(blocking.entityB, push, moved, touches, depth + 1, new Set(visiting));
        const advanced = Math.max(0, -(child.resolvedMovement.x * blocking.normal.x +
          child.resolvedMovement.y * blocking.normal.y));
        const follow = {
          x: -blocking.normal.x * advanced,
          y: -blocking.normal.y * advanced
        };
        position = { x: position.x + follow.x, y: position.y + follow.y };
        box = translate(box, follow);
      }
      remaining = into < 0 ? {
        x: rest.x - blocking.normal.x * into,
        y: rest.y - blocking.normal.y * into
      } : rest;
      if (Math.abs(remaining.x) + Math.abs(remaining.y) <= EPSILON) break;
    }
    const finalContacts = new Set<number>();
    for (const id of [...new Set([...this.nearby(box.aabb), ...moved.keys()])]) {
      if (id === entity) continue;
      const other = this.entries.get(id);
      if (!other || !this.compatible(entry.collider, other.collider)) continue;
      const hit = contact(box, this.boxAt(id, moved), 1e-6);
      if (hit) {
        finalContacts.add(id);
        if (!hits.has(id)) hits.set(id, this.manifold(entity, id, hit,
          entry.collider.collisionType === CollisionType.Trigger || other.collider.collisionType === CollisionType.Trigger));
      }
    }
    const entered = [...new Set([...finalContacts, ...crossed])].filter(id => !previous.has(id));
    const staying = [...finalContacts].filter(id => previous.has(id));
    const exited = [...new Set([...previous, ...crossed])].filter(id => !finalContacts.has(id));
    for (const id of new Set([...entered, ...staying])) touches.add(key(entity, id));
    const existing = moved.get(entity) ?? ZERO;
    moved.set(entity, { x: existing.x + position.x, y: existing.y + position.y });
    return {
      requestedMovement, resolvedMovement: position, collisions: [...hits.values()],
      entered, staying, exited,
      blocked: Math.abs(position.x - movement.x) + Math.abs(position.y - movement.y) > 1e-6
    };
  }
  predictMovement(entity: number, movement: Vec2): CollisionPrediction {
    // Statistics are diagnostic only; prediction never mutates committed geometry or state.
    return this.predict(entity, movement, new Map(), new Set());
  }
  move(entity: number, movement: Vec2): CollisionPrediction {
    const moved = new Map<number, Vec2>();
    const touches = new Set<string>();
    const result = this.predict(entity, movement, moved, touches);
    const entry = this.entries.get(entity)!;
    this.lastMovement = { entity, start: { ...entry.box.center }, result };
    for (const [id, delta] of [...moved].sort((a, b) => a[0] - b[0])) {
      const target = this.entries.get(id)!;
      this.sync(id, target.collider, {
        x: target.position.x + delta.x,
        y: target.position.y + delta.y
      }, target.rotation);
    }
    for (const pair of touches) this.swept.add(pair);
    return result;
  }
  predictCollision(a: number, b: number, movement: Vec2): PredictedCollisionState {
    const first = this.entries.get(a), second = this.entries.get(b);
    if (!first || !second || a === b || !this.compatible(first.collider, second.collider))
      return {
        isColliding: false, hasEntered: false, hasExited: false, isStaying: false,
        wouldHit: false, wouldOverlap: false
      };
    const moved = new Map<number, Vec2>();
    const prediction = this.predict(a, movement, moved, new Set());
    const hit = prediction.collisions.find(item => item.entityB === b);
    const final = contact(translate(first.box, prediction.resolvedMovement),
      translate(second.box, moved.get(b) ?? ZERO), 1e-6);
    const requested = contact(translate(first.box, movement), second.box);
    return {
      isColliding: !!final, hasEntered: prediction.entered.includes(b),
      hasExited: prediction.exited.includes(b), isStaying: prediction.staying.includes(b),
      wouldHit: !!hit, wouldOverlap: !!requested, timeOfImpact: hit?.timeOfImpact, manifold: hit
    };
  }
  queryArea(bounds: AABB, mask = 0xFFFFFFFF): number[] {
    return [...this.nearby(bounds)].filter(id => {
      const item = this.entries.get(id);
      return !!item && item.collider.enabled && (item.collider.layer & mask) !== 0;
    });
  }
  isColliding(a: number, b: number): boolean { return this.active.has(key(a, b)); }
  hasEntered(a: number, b: number): boolean { return this.entered.has(key(a, b)); }
  hasExited(a: number, b: number): boolean { return this.exited.has(key(a, b)); }
  isStaying(a: number, b: number): boolean { return this.staying.has(key(a, b)); }
  getCollisions(entity: number): number[] {
    const result: number[] = [];
    for (const pair of this.active) {
      const [a, b] = pair.split(':').map(Number);
      if (a === entity) result.push(b);
      else if (b === entity) result.push(a);
    }
    return result;
  }
  onCollisionEnter(listener: Listener): () => void { return this.subscribe('enter', listener); }
  onCollisionStay(listener: Listener): () => void { return this.subscribe('stay', listener); }
  onCollisionExit(listener: Listener): () => void { return this.subscribe('exit', listener); }
  private subscribe(type: keyof typeof this.listeners, listener: Listener): () => void {
    this.listeners[type].add(listener);
    return () => this.listeners[type].delete(listener);
  }
  /** Call once after all movement in a simulation step. */
  finishStep(): void {
    const now = new Set<string>();
    for (const [a, entry] of this.entries) {
      if (!entry.collider.enabled || entry.collider.bodyType === BodyType.Static) continue;
      for (const b of [...this.nearby(entry.box.aabb)]) {
        if (b === a) continue;
        const other = this.entries.get(b);
        if (other?.collider.bodyType === BodyType.Dynamic && b < a) continue;
        if (other && this.compatible(entry.collider, other.collider) && contact(entry.box, other.box, 1e-6))
          now.add(key(a, b));
      }
    }
    this.entered = new Set([...now, ...this.swept].filter(pair => !this.active.has(pair)));
    this.staying = new Set([...now].filter(pair => this.active.has(pair)));
    this.exited = new Set([...this.active, ...this.swept].filter(pair => !now.has(pair)));
    this.active = now;
    this.swept.clear();
    this.statistics.activeCollisionPairs = now.size;
    for (const [type, pairs] of [['enter', this.entered], ['stay', this.staying], ['exit', this.exited]] as const)
      for (const pair of pairs) {
        const [a, b] = pair.split(':').map(Number);
        for (const listener of this.listeners[type]) listener(a, b);
      }
  }
}
