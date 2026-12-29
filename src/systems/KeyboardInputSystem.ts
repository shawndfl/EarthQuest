import type { System, UpdateEvent } from '../ecs/World';
import { MovementInput } from '../components/MovementInput';

const INPUT_KEYS = new Set([
  'w', 'a', 's', 'd', 'e', 'f',
  ' ',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

function normalizeKey(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key;
}

export class KeyboardInputSystem implements System {
  private readonly pressed = new Set<string>();
  private readonly down = new Set<string>();

  constructor(
    target: Window = window,
    private readonly blocked: () => boolean = () => false,
    private readonly dialogueActive: () => boolean = () => false,
  ) {

    target.addEventListener('keydown', (event) => {
      const key = normalizeKey(event.key);
      if (!INPUT_KEYS.has(key)) {
        return;
      }
      event.preventDefault();
      this.down.add(key);
    });

    target.addEventListener('keyup', (event) => {
      const key = normalizeKey(event.key);
      if (this.down.has(key)) {
        this.pressed.add(key);
      }
      this.down.delete(key)
    });
    target.addEventListener('blur', () => {
      this.pressed.clear()
      this.down.clear()
    });
  }

  update({ world }: UpdateEvent): void {
    if (this.dialogueActive()) {
      this.down.delete('e');
      this.down.delete('f');
      this.pressed.delete('e');
      this.pressed.delete('f');
    }
    if (this.blocked()) {
      this.down.clear();
      this.pressed.clear();
    }
    const horizontal =
      Number(this.down.has('d') || this.down.has('ArrowRight')) -
      Number(this.down.has('a') || this.down.has('ArrowLeft'));
    const vertical =
      Number(this.down.has('w') || this.down.has('ArrowUp')) -
      Number(this.down.has('s') || this.down.has('ArrowDown'));

    const weapon = Number(this.pressed.has('e'));
    const interact = Number(this.pressed.has('f'));
    const jumping = Number(this.down.has(' '));
    const jumped = Number(this.pressed.has(' '));
    for (const [, input] of world.query(MovementInput)) {
      input.horizontal = horizontal;
      input.vertical = vertical;
      input.jumping = jumping;
      input.jumped = jumped
      input.weapon = weapon;
      input.interact = interact;
    }

    this.pressed.clear();
  }
}
