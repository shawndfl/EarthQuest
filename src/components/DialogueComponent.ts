import { Component } from './Component';
import type { DialoguePhase } from '../dialogue/DialogueCore';

/** Active dialogue state, mirrored from the dialogue engine for ECS queries. */
export class DialogueComponent extends Component {
  nodeId = '';
  phase: DialoguePhase = 'typing';
  visibleCharacters = 0;
  elapsedTyping = 0;
  selectedChoice = 0;
  movementLocked = false;
  revision = 0;
  constructor(
    readonly definitionId: string,
    readonly source?: number,
    readonly target?: number,
  ) {
    super();
  }
}
