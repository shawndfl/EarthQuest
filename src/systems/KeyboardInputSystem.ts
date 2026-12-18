import type { System, UpdateEvent } from '../ecs/World';
import { MovementInput } from '../components/MovementInput';

const INPUT_KEYS = new Set([
  'w', 'a', 's', 'd', 'e',
  ' ',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

function normalizeKey(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key;
}

export class KeyboardInputSystem implements System {
  private readonly pressed = new Set<string>();
  private readonly down = new Set<string>();

  constructor(target: Window = window) {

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
    const horizontal =
      Number(this.down.has('d') || this.down.has('ArrowRight')) -
      Number(this.down.has('a') || this.down.has('ArrowLeft'));
    const vertical =
      Number(this.down.has('w') || this.down.has('ArrowUp')) -
      Number(this.down.has('s') || this.down.has('ArrowDown'));

    const weapon = Number(this.pressed.has('e'));
    const jumping = Number(this.down.has(' '));
    const jumped = Number(this.pressed.has(' '));
    for (const [, input] of world.query(MovementInput)) {
      input.horizontal = horizontal;
      input.vertical = vertical;
      input.jumping = jumping;
      input.jumped = jumped
      input.weapon = weapon;
    }

    this.pressed.clear();
  }
}
