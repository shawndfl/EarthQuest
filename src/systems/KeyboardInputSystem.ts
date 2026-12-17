import type { System, UpdateEvent } from '../ecs/World';
import { MovementInput } from '../components/MovementInput';

const INPUT_KEYS = new Set([
  'w', 'a', 's', 'd', 'e',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

function normalizeKey(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key;
}

export class KeyboardInputSystem implements System {
  private readonly pressed = new Set<string>();

  constructor(target: Window = window) {
    target.addEventListener('keydown', (event) => {
      const key = normalizeKey(event.key);
      if (!INPUT_KEYS.has(key)) return;
      event.preventDefault();
      this.pressed.add(key);
    });
    target.addEventListener('keyup', (event) => this.pressed.delete(normalizeKey(event.key)));
    target.addEventListener('blur', () => this.pressed.clear());
  }

  update({ world }: UpdateEvent): void {
    const horizontal =
      Number(this.pressed.has('d') || this.pressed.has('ArrowRight')) -
      Number(this.pressed.has('a') || this.pressed.has('ArrowLeft'));
    const vertical =
      Number(this.pressed.has('w') || this.pressed.has('ArrowUp')) -
      Number(this.pressed.has('s') || this.pressed.has('ArrowDown'));
    const weapon = this.pressed.has('e');
    for (const [, input] of world.query(MovementInput)) {
      input.horizontal = horizontal;
      input.vertical = vertical;
    }
  }
}
