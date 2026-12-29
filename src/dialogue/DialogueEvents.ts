import type { QueuedDialogueEvent } from './DialogueCore';

/** Queues events until after the ECS systems finish their current update. */
export class DialogueEventBus {
  private readonly queue: QueuedDialogueEvent[] = [];
  private readonly listeners = new Map<
    QueuedDialogueEvent['type'],
    Set<(event: QueuedDialogueEvent) => void>
  >();
  emit(event: QueuedDialogueEvent): void {
    this.queue.push(event);
  }
  on(
    type: QueuedDialogueEvent['type'],
    listener: (event: QueuedDialogueEvent) => void,
  ): () => void {
    let group = this.listeners.get(type);
    if (!group) {
      group = new Set();
      this.listeners.set(type, group);
    }
    group.add(listener);
    return () => group?.delete(listener);
  }
  flush(): void {
    const batch = this.queue.splice(0);
    for (const event of batch)
      for (const listener of this.listeners.get(event.type) ?? []) listener(event);
  }
}
