import { Vector3 } from 'three';
import { Collision } from '../components/Collision';
import { MovementInput } from '../components/MovementInput';
import { Player } from '../components/Player';
import { Renderable } from '../components/Renderable';
import { SpriteComponent, type SpriteComponentOptions } from '../components/SpriteComponent';
import { Transform } from '../components/Transform';
import type { Entity, World } from '../ecs/World';

/**
 * Configures a player and creates a fresh entity on each build.
 */
export class ShadowBuilder {
  private parentTransform?: Transform;

  constructor(private readonly world: World) { }

  parent(parent: Transform): ShadowBuilder {
    this.parentTransform = parent;
    return this;
  }

  build(): Entity {
    const entity = this.world.createEntity();
    const transform = new Transform(new Vector3(0, -.2, 0), this.parentTransform?.object3D);
    this.world.addComponent(entity, transform);

    const sprite = this.world.addComponent(entity, new SpriteComponent('sprites/Sprite.json', {
      animation: 'Shadow',
      pixelsPerUnit: 16,
    }));
    this.world.addComponent(entity, new Renderable(sprite.object));

    return entity;
  }

}
