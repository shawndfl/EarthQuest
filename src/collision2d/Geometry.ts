/** Collision coordinates are world X and Z; positive 2D rotation turns X toward Z. */
export interface Vec2 { x: number; y: number }
export interface AABB { minX: number; minY: number; maxX: number; maxY: number }
export interface OBB {
  center: Vec2;
  halfWidth: number;
  halfHeight: number;
  rotation: number;
  axisX: Vec2;
  axisY: Vec2;
  aabb: AABB;
}
export interface Contact { normal: Vec2; penetration: number; minimumTranslation: Vec2 }
export interface SweepHit { normal: Vec2; timeOfImpact: number }
export const EPSILON = 1e-8;

export function intersects(a: AABB, b: AABB, tolerance = 0): boolean {
  return a.minX <= b.maxX + tolerance && a.maxX + tolerance >= b.minX &&
    a.minY <= b.maxY + tolerance && a.maxY + tolerance >= b.minY;
}
export function union(a: AABB, b: AABB): AABB {
  return {
    minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY)
  };
}
export function shifted(a: AABB, delta: Vec2): AABB {
  return {
    minX: a.minX + delta.x, maxX: a.maxX + delta.x,
    minY: a.minY + delta.y, maxY: a.maxY + delta.y
  };
}
export function makeOBB(position: Vec2, width: number, height: number, offset: Vec2,
  entityRotation = 0, localRotation = 0): OBB {
  if (!(width > 0 && height > 0) || !Number.isFinite(width * height))
    throw new RangeError('Collider width and height must be positive finite numbers');
  const c = Math.cos(entityRotation), s = Math.sin(entityRotation);
  const center = {
    x: position.x + offset.x * c - offset.y * s,
    y: position.y + offset.x * s + offset.y * c
  };
  const rotation = entityRotation + localRotation;
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  const axisX = { x: cos, y: sin }, axisY = { x: -sin, y: cos };
  const halfWidth = width / 2, halfHeight = height / 2;
  const extentX = Math.abs(cos) * halfWidth + Math.abs(sin) * halfHeight;
  const extentY = Math.abs(sin) * halfWidth + Math.abs(cos) * halfHeight;
  return {
    center, halfWidth, halfHeight, rotation, axisX, axisY,
    aabb: {
      minX: center.x - extentX, maxX: center.x + extentX,
      minY: center.y - extentY, maxY: center.y + extentY
    }
  };
}

export function translate(box: OBB, delta: Vec2): OBB {
  return {
    ...box, center: { x: box.center.x + delta.x, y: box.center.y + delta.y },
    aabb: shifted(box.aabb, delta)
  };
}

const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
function radius(box: OBB, axis: Vec2): number {
  return box.halfWidth * Math.abs(dot(box.axisX, axis)) +
    box.halfHeight * Math.abs(dot(box.axisY, axis));
}

/** SAT result normal points from B toward A. Touching is a contact. */
export function contact(a: OBB, b: OBB, tolerance = EPSILON): Contact | undefined {
  if (!intersects(a.aabb, b.aabb, tolerance)) return undefined;
  if (axisAligned(a) && axisAligned(b)) {
    const dx = a.center.x - b.center.x, dy = a.center.y - b.center.y;
    const overlapX = (a.aabb.maxX - a.aabb.minX + b.aabb.maxX - b.aabb.minX) / 2 - Math.abs(dx);
    const overlapY = (a.aabb.maxY - a.aabb.minY + b.aabb.maxY - b.aabb.minY) / 2 - Math.abs(dy);
    const horizontal = overlapX <= overlapY;
    const penetration = Math.max(0, horizontal ? overlapX : overlapY);
    const normal = horizontal ? { x: dx < -tolerance ? -1 : 1, y: 0 } :
      { x: 0, y: dy < -tolerance ? -1 : 1 };
    return {
      normal, penetration,
      minimumTranslation: { x: normal.x * penetration, y: normal.y * penetration }
    };
  }
  const difference = { x: a.center.x - b.center.x, y: a.center.y - b.center.y };
  let penetration = Infinity;
  let normal: Vec2 = { x: 1, y: 0 };
  for (const axis of [a.axisX, a.axisY, b.axisX, b.axisY]) {
    const signed = dot(difference, axis);
    const overlap = radius(a, axis) + radius(b, axis) - Math.abs(signed);
    if (overlap < -tolerance) return undefined;
    if (overlap < penetration) {
      penetration = Math.max(0, overlap);
      normal = signed < -tolerance ? { x: -axis.x, y: -axis.y } : { ...axis };
    }
  }
  return {
    normal, penetration,
    minimumTranslation: { x: normal.x * penetration, y: normal.y * penetration }
  };
}
function axisAligned(box: OBB): boolean {
  return Math.abs(box.axisX.x * box.axisX.y) < EPSILON;
}

/** Continuous SAT for two translating rectangles; movement is A relative to B. */
export function sweep(a: OBB, b: OBB, movement: Vec2, tolerance = EPSILON): SweepHit | undefined {
  if (Math.abs(movement.x) + Math.abs(movement.y) <= tolerance) return undefined;
  const difference = { x: a.center.x - b.center.x, y: a.center.y - b.center.y };
  let enter = -Infinity, leave = Infinity;
  let normal: Vec2 = { x: 1, y: 0 };
  for (const axis of [a.axisX, a.axisY, b.axisX, b.axisY]) {
    const distance = dot(difference, axis);
    const reach = radius(a, axis) + radius(b, axis);
    const velocity = dot(movement, axis);
    if (Math.abs(velocity) <= tolerance) {
      if (Math.abs(distance) > reach + tolerance) return undefined;
      continue;
    }
    const t1 = (-reach - distance) / velocity;
    const t2 = (reach - distance) / velocity;
    const near = Math.min(t1, t2), far = Math.max(t1, t2);
    if (near > enter) {
      enter = near;
      normal = velocity > 0 ? { x: -axis.x, y: -axis.y } : { ...axis };
    }
    leave = Math.min(leave, far);
    if (enter > leave + tolerance) return undefined;
  }
  if (enter < -tolerance || enter > 1 + tolerance || leave < 0) return undefined;
  return { normal, timeOfImpact: Math.max(0, Math.min(1, enter)) };
}
