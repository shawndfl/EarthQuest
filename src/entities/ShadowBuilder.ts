import { Vector3 } from 'three';
import { Renderable } from '../components/Renderable';
import { SpriteComponent } from '../components/SpriteComponent';
import { Transform } from '../components/Transform';
import type { Entity, World } from '../ecs/World';
import { Shadow } from '../components/Shadow';

/**
 * Configures a player and creates a fresh entity on each build.
 */
export class ShadowBuilder {
  private readonly spawnPosition = new Vector3();
  private targetEntity?: Entity;

  constructor(private readonly world: World) { }

  position(x: number, y: number, z: number): this {
    this.spawnPosition.set(x, y, z);
    return this;
  }


  build(): Entity {
    const entity = this.world.createEntity();
    const transform = new Transform(this.spawnPosition);
    this.world.addComponent(entity, transform);

    if (this.targetEntity) {
      this.world.addComponent(entity, new Shadow(this.targetEntity))
    }

    const sprite = this.world.addComponent(entity, new SpriteComponent('sprites/Sprite.json', {
      animation: 'Shadow',
      pixelsPerUnit: 16,
    }));

    this.world.addComponent(entity, new Renderable(sprite.object));

    return entity;
  }

}
