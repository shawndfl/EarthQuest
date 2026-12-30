import { Vector3 } from 'three';
import { BodyType, Collider2D, CollisionLayer } from '../components/Collider2D';
import { MovementInput } from '../components/MovementInput';
import { Player } from '../components/Player';
import { Renderable } from '../components/Renderable';
import { SpriteComponent, type SpriteComponentOptions } from '../components/SpriteComponent';
import { Transform } from '../components/Transform';
import type { Entity, World } from '../ecs/World';

/**
 * Configures a player and creates a fresh entity on each build.
 */
export class PlayerBuilder {
  private readonly spawnPosition = new Vector3();
  private movementSpeed?: number;
  private collisionHalfWidth?: number;
  private spriteConfig?: { jsonPath: string; options: SpriteComponentOptions };

  constructor(private readonly world: World) { }

  position(x: number, y: number, z: number): this {
    this.spawnPosition.set(x, y, z);
    return this;
  }

  speed(unitsPerSecond: number): this {
    this.movementSpeed = unitsPerSecond;
    return this;
  }

  collision(halfWidth: number): this {
    this.collisionHalfWidth = halfWidth;
    return this;
  }

  sprite(jsonPath: string, options: SpriteComponentOptions = {}): this {
    this.spriteConfig = { jsonPath, options: { ...options } };
    return this;
  }



  build(): Entity {
    const entity = this.world.createEntity();
    const transform = new Transform(this.spawnPosition.clone());
    this.world.addComponent(entity, transform);
    this.world.addComponent(entity, new Player(this.movementSpeed));
    this.world.addComponent(entity, new MovementInput());

    if (this.collisionHalfWidth !== undefined) {
      this.world.addComponent(entity, new Collider2D(this.collisionHalfWidth * 2,
        this.collisionHalfWidth * 2, { bodyType: BodyType.Dynamic,
          layer: CollisionLayer.Player }));
    }

    if (this.spriteConfig) {
      const { jsonPath, options } = this.spriteConfig;
      const sprite = this.world.addComponent(entity, new SpriteComponent(jsonPath, options));
      sprite.object.position.copy(this.spawnPosition);
      this.world.addComponent(entity, new Renderable(sprite.object));
    }

    return entity;
  }

}
