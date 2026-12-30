import { Component } from './Component';
import type { Vec2 } from '../collision2d/Geometry';

export enum BodyType { Static, Dynamic }
export enum CollisionType { Solid, Trigger }
export enum CollisionLayer {
  None = 0,
  Player = 1 << 0,
  Enemy = 1 << 1,
  Environment = 1 << 2,
  Projectile = 1 << 3,
  Interactable = 1 << 4,
  NPC = 1 << 5,
  GroundFloor = 1 << 6,
  SecondFloor = 1 << 7,
  ThirdFloor = 1 << 8,


  All = 0xFFFFFFFF,
}

/** One footprint per entity. The displacement is consumed by CollisionSystem2D each tick. */
export class Collider2D extends Component {
  bodyType = BodyType.Static;
  collisionType = CollisionType.Solid;
  layer: number = CollisionLayer.Environment;
  mask: number = CollisionLayer.All;
  offset: Vec2 = { x: 0, y: 0 };
  rotation = 0;
  inverseMass = 1;
  enabled = true;
  readonly displacement: Vec2 = { x: 0, y: 0 };

  constructor(public width: number, public height: number, options: Partial<Collider2D> = {}) {
    super();
    Object.assign(this, options);
    if (!(this.width > 0 && this.height > 0) || !Number.isFinite(this.width * this.height))
      throw new RangeError('Collider dimensions must be positive finite numbers');
  }
}
