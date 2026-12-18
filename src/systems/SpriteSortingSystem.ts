import { SpriteComponent } from '../components/SpriteComponent';
import { Transform } from '../components/Transform';
import type { System, UpdateEvent } from '../ecs/World';
import { isometricOrder } from '../isometricGrid';

/**
 * Draws entity sprites in the same isometric order as solid tiles.
 */
export class SpriteSortingSystem implements System {
  update({ world }: UpdateEvent): void {
    for (const [, { position }, { sprite }] of world.query(Transform, SpriteComponent)) {
      if (!sprite) continue;

      sprite.renderOrder = isometricOrder(position.x, position.y, position.z);
      sprite.material.depthTest = false;
      sprite.material.depthWrite = false;
    }
  }
}
