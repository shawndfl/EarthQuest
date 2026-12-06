import { SpriteComponent } from '../components/SpriteComponent';
import type { System, UpdateEvent } from '../ecs/World';

export class SpriteAnimationSystem implements System {
  update({ world, deltaSeconds }: UpdateEvent): void {
    for (const [, sprite] of world.query(SpriteComponent)) {
      sprite.update(deltaSeconds);
    }
  }
}
