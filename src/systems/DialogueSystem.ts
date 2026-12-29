import { DialogueComponent } from '../components/DialogueComponent';
import { DialogueTriggerComponent } from '../components/DialogueTriggerComponent';
import { Transform } from '../components/Transform';
import {
  DialogueConditionRegistry,
  DialogueRepository,
  DialogueSession,
  type DialogueCommand,
} from '../dialogue/DialogueCore';
import { DialogueEventBus } from '../dialogue/DialogueEvents';
import type { Entity, System, UpdateEvent, World } from '../ecs/World';

export class DialogueSystem implements System {
  readonly conditions = new DialogueConditionRegistry();
  readonly events = new DialogueEventBus();
  private active?: DialogueSession;
  private readonly commands: DialogueCommand[] = [];
  private sessionEntity?: Entity;
  constructor(
    readonly repository: DialogueRepository,
    private readonly world: World,
  ) { }
  get session(): DialogueSession | undefined {
    return this.active;
  }
  get isActive(): boolean {
    return !!this.active;
  }
  get movementLocked(): boolean {
    return !!this.active?.movementLocked;
  }
  start(id: string, source?: Entity, target?: Entity, replace = false): boolean {
    if (this.active) {
      if (!replace) return false;
      this.cancel();
    }
    const definition = this.repository.get(id);
    if (!definition) throw new Error(`Unknown dialogue: ${id}`);
    const entity = this.world.createEntity();
    this.sessionEntity = entity;
    this.active = new DialogueSession(entity, definition, this.conditions, source, target);
    this.world.addComponent(entity, new DialogueComponent(id, source, target));
    this.sync();
    this.drain();
    return true;
  }

  startFromTrigger(entity: Entity, target?: Entity, replace = false): boolean {
    const trigger = this.world.getComponent(entity, DialogueTriggerComponent);
    if (
      !trigger ||
      !this.repository.get(trigger.dialogueId) ||
      (!trigger.repeatable && trigger.activated)
    )
      return false;
    const started = this.start(trigger.dialogueId, entity, target, replace);
    if (started) trigger.activated = true;
    return started;
  }

  queue(command: DialogueCommand): void {
    this.commands.push(command);
  }

  confirm(): void {
    if (!this.active) return;

    this.queue({ type: 'confirm', session: this.active.id, revision: this.active.revision });
  }

  cancel(): void {
    if (!this.active) return;

    this.active.command({
      type: 'cancel',
      session: this.active.id,
      revision: this.active.revision,
    });
    this.drain();
    this.cleanup();
  }

  update({ deltaSeconds }: UpdateEvent): void {
    const session = this.active;
    if (!session) {
      this.commands.length = 0;
      return;
    }
    if (
      (session.source !== undefined && !this.world.hasEntity(session.source)) ||
      (session.target !== undefined && !this.world.hasEntity(session.target))
    ) {
      this.cancel();
      return;
    }
    for (const command of this.commands.splice(0)) {
      session.command(command);
      if (session.phase === 'finished') break;
    }

    if (session.phase !== 'finished') session.tick(deltaSeconds);

    this.drain();
    if (session.phase === 'finished') this.cleanup();
    else this.sync();
  }
  /** Finds the closest reachable interaction trigger in the XZ plane. */
  interact(target: Entity): boolean {
    const player = this.world.getComponent(target, Transform);
    if (!player || this.active) return false;
    let closest: Entity | undefined;
    let distance = Infinity;
    for (const [entity, trigger, transform] of this.world.query(
      DialogueTriggerComponent,
      Transform,
    )) {
      if (trigger.kind !== 'interaction' || (!trigger.repeatable && trigger.activated)) continue;
      const dx = transform.position.x - player.position.x;
      const dz = transform.position.z - player.position.z;
      const squared = dx * dx + dz * dz;
      if (squared <= trigger.range * trigger.range && squared < distance) {
        closest = entity;
        distance = squared;
      }
    }
    return closest !== undefined && this.startFromTrigger(closest, target);
  }
  triggerCollision(entity: Entity, target?: Entity): boolean {
    if (this.world.getComponent(entity, DialogueTriggerComponent)?.kind !== 'collision')
      return false;
    return this.startFromTrigger(entity, target);
  }
  triggerEvent(entity: Entity, target?: Entity): boolean {
    if (this.world.getComponent(entity, DialogueTriggerComponent)?.kind !== 'event') return false;
    return this.startFromTrigger(entity, target);
  }
  private sync(): void {
    if (!this.active || this.sessionEntity === undefined) return;
    const component = this.world.getComponent(this.sessionEntity, DialogueComponent);
    if (!component) return;
    component.nodeId = this.active.nodeId;
    component.phase = this.active.phase;
    component.visibleCharacters = this.active.visibleCharacters;
    component.elapsedTyping = this.active.elapsedTyping;
    component.selectedChoice = this.active.selectedChoice;
    component.movementLocked = this.active.movementLocked;
    component.revision = this.active.revision;
  }
  private drain(): void {
    for (const event of this.active?.drainEvents() ?? []) this.events.emit(event);
  }
  private cleanup(): void {
    if (this.sessionEntity !== undefined) this.world.destroyEntity(this.sessionEntity);
    this.sessionEntity = undefined;
    this.active = undefined;
    this.commands.length = 0;
  }
}
