import { Component } from './Component';

export type DialogueTriggerKind = 'interaction' | 'collision' | 'event';
export class DialogueTriggerComponent extends Component {
  activated = false;
  constructor(
    readonly dialogueId: string,
    readonly kind: DialogueTriggerKind = 'interaction',
    readonly repeatable = true,
    readonly range = 1.8,
  ) {
    super();
  }
}
