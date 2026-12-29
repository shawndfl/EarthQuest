import { MovementInput } from '../components/MovementInput';
import { Player } from '../components/Player';
import { Transform } from '../components/Transform';
import { DialogueTriggerComponent } from '../components/DialogueTriggerComponent';
import type { System, UpdateEvent } from '../ecs/World';
import { DialogueSystem } from './DialogueSystem';

export class DialogueInteractionSystem implements System {
  private readonly touching = new Set<number>();
  constructor(private readonly dialogue: DialogueSystem) { }
  update({ world }: UpdateEvent): void {
    const nextTouching = new Set<number>();
    for (const [player, , input, playerTransform] of world.query(
      Player,
      MovementInput,
      Transform,
    )) {
      if (input.interact && !this.dialogue.isActive) {
        this.dialogue.interact(player);
      }

      for (const [entity, trigger, transform] of world.query(DialogueTriggerComponent, Transform)) {
        if (trigger.kind !== 'collision') continue;
        const dx = playerTransform.position.x - transform.position.x;
        const dz = playerTransform.position.z - transform.position.z;
        if (dx * dx + dz * dz > trigger.range * trigger.range) continue;
        nextTouching.add(entity);
        if (!this.touching.has(entity) && !this.dialogue.isActive)
          this.dialogue.triggerCollision(entity, player);
      }
    }
    this.touching.clear();
    for (const entity of nextTouching) this.touching.add(entity);
  }
}
