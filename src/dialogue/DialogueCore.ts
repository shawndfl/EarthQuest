export const DIALOGUE_POSITIONS = [
  'top-left',
  'top-center',
  'top-right',
  'center-left',
  'center',
  'center-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
] as const;
export type DialoguePosition = (typeof DIALOGUE_POSITIONS)[number];
export type DialoguePhase = 'typing' | 'waiting' | 'choosing' | 'finished';
export type DialogueCommand =
  | {
    type: 'advance' | 'previous' | 'next' | 'confirm' | 'cancel';
    session: number;
    revision: number;
  }
  | { type: 'choose'; index: number; session: number; revision: number };

export const GAMEPLAY_EVENT_TYPES = [
  'quest.start',
  'quest.complete',
  'inventory.add',
  'inventory.remove',
  'battle.start',
  'animation.play',
  'audio.play',
  'camera.focus',
  'entity.spawn',
  'door.open',
  'world.load',
  'shop.purchase',
] as const;

export const CONDITION_TYPES = [
  'inventory.has',
  'quest.active',
  'quest.completed',
  'player.level',
  'flag.equals',
  'entity.exists',
] as const;
export type GameplayEventType = (typeof GAMEPLAY_EVENT_TYPES)[number];
export type DialogueLifecycleType = 'dialogue.started' | 'dialogue.finished' | 'dialogue.cancelled';
export interface DialogueEvent {
  type: GameplayEventType;
  data: Record<string, unknown>;
}
export interface DialogueCondition {
  type: string;
  data: Record<string, unknown>;
}
export interface DialogueSettings {
  title?: string;
  position?: DialoguePosition;
  charactersPerSecond?: number;
  lockMovement?: boolean;
}
export interface DialogueChoice {
  text: string;
  next?: string | null;
  events?: readonly DialogueEvent[];
  conditions?: readonly DialogueCondition[];
  unavailable?: 'hide' | 'disable';
}
export interface DialogueNode extends DialogueSettings {
  text: string;
  next?: string | null;
  choices?: readonly DialogueChoice[];
  onEnter?: readonly DialogueEvent[];
  onExit?: readonly DialogueEvent[];
}
export interface DialogueDefinition {
  id: string;
  start: string;
  defaults?: DialogueSettings;
  nodes: Readonly<Record<string, DialogueNode>>;
}
export interface DialogueEventContext {
  dialogueId: string;
  session: number;
  source?: number;
  target?: number;
  node: string;
}
export interface QueuedDialogueEvent {
  type: GameplayEventType | DialogueLifecycleType;
  data: Readonly<Record<string, unknown>>;
  context: DialogueEventContext;
}
export interface VisibleChoice {
  index: number;
  text: string;
  disabled: boolean;
}

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const fail: (path: string, message: string) => never = (path, message) => {
  throw new Error(`${path}: ${message}`);
};

export function validateDialogue(value: unknown): DialogueDefinition {
  if (!object(value)) fail('dialogue', 'expected object');
  const definition = value as Record<string, unknown>;
  if (typeof definition.id !== 'string' || !definition.id.trim())
    fail('dialogue.id', 'required string');
  const id = definition.id as string;
  if (typeof definition.start !== 'string' || !definition.start)
    fail(`${id}.start`, 'required node ID');
  if (!object(definition.nodes)) fail(`${id}.nodes`, 'expected node dictionary');
  const nodes = definition.nodes as Record<string, unknown>;
  if (!object(nodes[definition.start as string])) fail(`${id}.start`, 'node does not exist');
  const settings = (value: unknown, path: string): void => {
    if (!object(value)) fail(path, 'expected object');
    if (value.title !== undefined && typeof value.title !== 'string')
      fail(`${path}.title`, 'expected string');
    if (
      value.position !== undefined &&
      !DIALOGUE_POSITIONS.includes(value.position as DialoguePosition)
    )
      fail(`${path}.position`, 'invalid position');
    if (
      value.charactersPerSecond !== undefined &&
      (typeof value.charactersPerSecond !== 'number' ||
        !Number.isFinite(value.charactersPerSecond) ||
        value.charactersPerSecond < 0)
    )
      fail(`${path}.charactersPerSecond`, 'expected a nonnegative finite number');
    if (value.lockMovement !== undefined && typeof value.lockMovement !== 'boolean')
      fail(`${path}.lockMovement`, 'expected boolean');
  };
  if (definition.defaults !== undefined) settings(definition.defaults, `${id}.defaults`);
  const events = (value: unknown, path: string): void => {
    if (!Array.isArray(value)) fail(path, 'expected array');
    value.forEach((event: unknown, index: number) => {
      const at = `${path}[${index}]`;
      if (!object(event) || !GAMEPLAY_EVENT_TYPES.includes(event.type as GameplayEventType))
        fail(`${at}.type`, 'unsupported event');
      if (!object(event.data)) fail(`${at}.data`, 'expected object');
      const requiredId: Partial<Record<GameplayEventType, string>> = {
        'quest.start': 'questId',
        'quest.complete': 'questId',
        'inventory.add': 'itemId',
        'inventory.remove': 'itemId',
        'battle.start': 'battleId',
        'animation.play': 'animationId',
        'audio.play': 'soundId',
        'door.open': 'doorId',
        'world.load': 'worldId',
        'shop.purchase': 'itemId',
        'entity.spawn': 'templateId',
      };
      const key = requiredId[event.type as GameplayEventType];
      if (key && (typeof event.data[key] !== 'string' || !event.data[key]))
        fail(`${at}.data.${key}`, 'required string');
      const quantity = event.data.quantity;
      if (
        (event.type === 'inventory.add' || event.type === 'inventory.remove') &&
        quantity === undefined
      )
        fail(`${at}.data.quantity`, 'required positive number');
      if (
        quantity !== undefined &&
        (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0)
      )
        fail(`${at}.data.quantity`, 'expected positive number');
      const price = event.data.price;
      if (event.type === 'shop.purchase' && price === undefined)
        fail(`${at}.data.price`, 'required nonnegative number');
      if (
        price !== undefined &&
        (typeof price !== 'number' || !Number.isFinite(price) || price < 0)
      )
        fail(`${at}.data.price`, 'expected nonnegative number');
    });
  };
  const next = (value: unknown, path: string): void => {
    if (
      value !== undefined &&
      value !== null &&
      (typeof value !== 'string' || !object(nodes[value]))
    )
      fail(path, 'node does not exist');
  };
  for (const [nodeId, raw] of Object.entries(nodes)) {
    const path = `${id}.nodes.${nodeId}`;
    settings(raw, path);
    if (!object(raw) || typeof raw.text !== 'string') fail(`${path}.text`, 'required string');
    next(raw.next, `${path}.next`);
    if (raw.onEnter !== undefined) events(raw.onEnter, `${path}.onEnter`);
    if (raw.onExit !== undefined) events(raw.onExit, `${path}.onExit`);
    if (raw.choices !== undefined) {
      if (!Array.isArray(raw.choices) || raw.choices.length === 0)
        fail(`${path}.choices`, 'expected nonempty array');
      if (raw.next !== undefined) fail(`${path}.next`, 'cannot combine choices and next');
      raw.choices.forEach((choice: unknown, index: number) => {
        const at = `${path}.choices[${index}]`;
        if (!object(choice) || typeof choice.text !== 'string' || !choice.text.trim())
          fail(`${at}.text`, 'required string');
        next(choice.next, `${at}.next`);
        if (choice.events !== undefined) events(choice.events, `${at}.events`);
        if (
          choice.unavailable !== undefined &&
          choice.unavailable !== 'hide' &&
          choice.unavailable !== 'disable'
        )
          fail(`${at}.unavailable`, 'expected hide or disable');
        if (choice.conditions !== undefined) {
          if (!Array.isArray(choice.conditions)) fail(`${at}.conditions`, 'expected array');
          choice.conditions.forEach((condition: unknown, conditionIndex: number) => {
            if (
              !object(condition) ||
              typeof condition.type !== 'string' ||
              !condition.type ||
              !object(condition.data)
            )
              fail(`${at}.conditions[${conditionIndex}]`, 'expected type and data object');
            if (!CONDITION_TYPES.includes(condition.type as (typeof CONDITION_TYPES)[number]))
              fail(`${at}.conditions[${conditionIndex}].type`, 'unsupported condition');
            const conditionPath = `${at}.conditions[${conditionIndex}].data`;
            const requiredKey: Partial<Record<(typeof CONDITION_TYPES)[number], string>> = {
              'inventory.has': 'itemId',
              'quest.active': 'questId',
              'quest.completed': 'questId',
              'flag.equals': 'key',
            };
            const conditionKey = requiredKey[condition.type as (typeof CONDITION_TYPES)[number]];
            if (
              conditionKey &&
              (typeof condition.data[conditionKey] !== 'string' || !condition.data[conditionKey])
            )
              fail(`${conditionPath}.${conditionKey}`, 'required string');
            if (
              condition.type === 'inventory.has' &&
              (typeof condition.data.quantity !== 'number' ||
                !Number.isFinite(condition.data.quantity) ||
                condition.data.quantity <= 0)
            )
              fail(`${conditionPath}.quantity`, 'expected positive number');
            if (
              condition.type === 'player.level' &&
              (typeof condition.data.minimum !== 'number' ||
                !Number.isFinite(condition.data.minimum) ||
                condition.data.minimum < 0)
            )
              fail(`${conditionPath}.minimum`, 'expected nonnegative number');
            if (
              condition.type === 'entity.exists' &&
              (typeof condition.data.entityId !== 'number' ||
                !Number.isInteger(condition.data.entityId) ||
                condition.data.entityId <= 0)
            )
              fail(`${conditionPath}.entityId`, 'expected positive integer');
            if (condition.type === 'flag.equals' && !Object.hasOwn(condition.data, 'value'))
              fail(`${conditionPath}.value`, 'required value');
          });
        }
      });
    }
  }
  return value as unknown as DialogueDefinition;
}

function freezeDeep<T>(value: T): T {
  if (object(value) || Array.isArray(value)) {
    for (const item of Object.values(value)) freezeDeep(item);
    Object.freeze(value);
  }
  return value;
}

export class DialogueRepository {
  private readonly definitions = new Map<string, DialogueDefinition>();
  register(value: unknown): DialogueDefinition {
    const definition = validateDialogue(value);
    if (this.definitions.has(definition.id)) fail(definition.id, 'duplicate dialogue ID');
    const immutable = freezeDeep(structuredClone(definition));
    this.definitions.set(definition.id, immutable);
    return immutable;
  }
  async load(
    path: string,
    loadJson: (path: string) => Promise<unknown>,
  ): Promise<DialogueDefinition> {
    return this.register(await loadJson(path));
  }
  get(id: string): DialogueDefinition | undefined {
    return this.definitions.get(id);
  }
}

export class DialogueConditionRegistry {
  private readonly evaluators = new Map<
    string,
    (data: Readonly<Record<string, unknown>>, context: DialogueEventContext) => boolean
  >();
  register(
    type: string,
    evaluator: (data: Readonly<Record<string, unknown>>, context: DialogueEventContext) => boolean,
  ): void {
    if (!type || this.evaluators.has(type))
      throw new Error(`Duplicate or empty dialogue condition: ${type}`);
    this.evaluators.set(type, evaluator);
  }
  supports(type: string): boolean {
    return this.evaluators.has(type);
  }
  evaluate(condition: DialogueCondition, context: DialogueEventContext): boolean {
    const evaluator = this.evaluators.get(condition.type);
    return evaluator ? evaluator(condition.data, context) : false;
  }
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * 
 */
export class DialogueSession {
  readonly id: number;
  readonly definition: DialogueDefinition;
  readonly conditions: DialogueConditionRegistry;
  readonly source?: number;
  readonly target?: number;
  phase: DialoguePhase = 'typing';
  nodeId = '';
  visibleCharacters = 0;
  elapsedTyping = 0;
  selectedChoice = 0;
  movementLocked = false;
  revision = 0;
  title = '';
  position: DialoguePosition = 'bottom-center';
  charactersPerSecond = 35;
  visibleChoices: VisibleChoice[] = [];

  private boundaries: number[] = [];
  private events: QueuedDialogueEvent[] = [];

  constructor(
    id: number,
    definition: DialogueDefinition,
    conditions: DialogueConditionRegistry,
    source?: number,
    target?: number,
  ) {
    this.id = id;
    this.definition = definition;
    this.conditions = conditions;
    this.source = source;
    this.target = target;
    this.nodeId = definition.start;
    this.emit('dialogue.started', {});
    this.enter(definition.start);
  }

  get node(): DialogueNode {
    return this.definition.nodes[this.nodeId];
  }

  get context(): DialogueEventContext {
    return {
      dialogueId: this.definition.id,
      session: this.id,
      source: this.source,
      target: this.target,
      node: this.nodeId,
    };
  }

  get text(): string {
    return this.node.text.slice(0, this.boundaries[this.visibleCharacters] ?? 0);
  }

  get totalCharacters(): number {
    return this.boundaries.length - 1;
  }

  drainEvents(): QueuedDialogueEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  /**
   * Update the character display
   * @param deltaSeconds 
   * @returns 
   */
  tick(deltaSeconds: number): void {
    if (this.phase !== 'typing') return;

    this.elapsedTyping += Math.max(0, deltaSeconds);
    this.visibleCharacters =
      this.charactersPerSecond === 0
        ? this.totalCharacters
        : Math.min(this.totalCharacters, Math.floor(this.elapsedTyping * this.charactersPerSecond));

    if (this.visibleCharacters === this.totalCharacters) {
      this.finishTyping();
    }
  }

  command(command: DialogueCommand): void {
    if (
      command.session !== this.id ||
      command.revision !== this.revision ||
      this.phase === 'finished'
    )
      return;
    if (command.type === 'cancel') {
      this.finish(true);
      return;
    }
    if (this.phase === 'typing') {
      if (command.type === 'advance' || command.type === 'confirm') {
        this.visibleCharacters = this.totalCharacters;
        this.finishTyping();
      }
      return;
    }
    if (this.phase === 'waiting') {
      if (command.type === 'advance' || command.type === 'confirm') this.transition(this.node.next);
      return;
    }

    if (command.type === 'previous' || command.type === 'next') {
      const available = this.visibleChoices.filter((choice) => !choice.disabled);
      if (!available.length) return;
      const current = available.findIndex((choice) => choice.index === this.selectedChoice);
      const offset = command.type === 'next' ? 1 : -1;
      this.selectedChoice =
        available[(current + offset + available.length) % available.length].index;
    } else if (
      command.type === 'choose' ||
      command.type === 'confirm' ||
      command.type === 'advance'
    ) {
      const index = command.type === 'choose' ? command.index : this.selectedChoice;
      const choice = this.node.choices?.[index];
      if (
        !choice ||
        !this.visibleChoices.some((visible) => visible.index === index && !visible.disabled)
      )
        return;
      if (!this.isAvailable(choice)) {
        this.refreshChoices();
        return;
      }
      this.emitEvents(choice.events);
      this.transition(choice.next);
    }
  }

  private enter(nodeId: string): void {
    this.nodeId = nodeId;
    const node = this.node;
    const defaults = this.definition.defaults;
    this.title = node.title ?? defaults?.title ?? '';
    this.position = node.position ?? defaults?.position ?? 'bottom-center';
    this.charactersPerSecond = node.charactersPerSecond ?? defaults?.charactersPerSecond ?? 35;
    this.movementLocked = node.lockMovement ?? defaults?.lockMovement ?? true;
    this.visibleCharacters = 0;
    this.elapsedTyping = 0;
    this.selectedChoice = 0;
    this.revision++;
    this.boundaries = [0];
    for (const part of segmenter.segment(node.text))
      this.boundaries.push(part.index + part.segment.length);
    this.refreshChoices();
    this.phase = 'typing';
    this.emitEvents(node.onEnter);
    if (this.totalCharacters === 0 || this.charactersPerSecond === 0) {
      this.visibleCharacters = this.totalCharacters;
      this.finishTyping();
    }
  }

  private refreshChoices(): void {
    this.visibleChoices = (this.node.choices ?? []).flatMap((choice, index) => {
      const available = this.isAvailable(choice);
      return available || choice.unavailable === 'disable'
        ? [{ index, text: choice.text, disabled: !available }]
        : [];
    });
    this.selectedChoice = this.visibleChoices.find((choice) => !choice.disabled)?.index ?? 0;
  }

  private isAvailable(choice: DialogueChoice): boolean {
    return (choice.conditions ?? []).every((condition) =>
      this.conditions.evaluate(condition, this.context),
    );
  }

  private finishTyping(): void {
    if (this.node.choices?.length) {
      this.refreshChoices();
      this.phase = this.visibleChoices.some((choice) => !choice.disabled) ? 'choosing' : 'waiting';
    } else this.phase = 'waiting';
  }

  private transition(next: string | null | undefined): void {
    this.emitEvents(this.node.onExit);
    if (next) this.enter(next);
    else this.finish(false);
  }

  private finish(cancelled: boolean): void {
    this.phase = 'finished';
    this.movementLocked = false;
    this.revision++;
    this.emit(cancelled ? 'dialogue.cancelled' : 'dialogue.finished', {});
  }

  private emitEvents(events?: readonly DialogueEvent[]): void {
    for (const event of events ?? []) this.emit(event.type, event.data);
  }

  private emit(type: QueuedDialogueEvent['type'], data: Record<string, unknown>): void {
    this.events.push({ type, data, context: this.context });
  }
}
