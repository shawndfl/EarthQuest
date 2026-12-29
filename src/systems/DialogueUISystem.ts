import type { System } from '../ecs/World';
import type { DialogueCommand } from '../dialogue/DialogueCore';
import { DialogueSystem } from './DialogueSystem';
import '../dialogue/dialogue.css';

export class DialogueUISystem implements System {
  private readonly overlay = document.createElement('div');
  private readonly box = document.createElement('section');
  private readonly title = document.createElement('h2');
  private readonly text = document.createElement('p');
  private readonly choices = document.createElement('div');
  private readonly continueButton = document.createElement('button');
  private lastRevision = -1;
  private lastPhase = '';
  private lastText = '';
  private lastSelection = -1;
  constructor(
    private readonly dialogue: DialogueSystem,
    host: HTMLElement = document.body,
  ) {
    this.overlay.className = 'dialogue-overlay';
    this.box.className = 'dialogue-box';
    this.box.setAttribute('role', 'dialog');
    this.box.setAttribute('aria-label', 'Conversation');
    this.title.className = 'dialogue-title';
    this.text.className = 'dialogue-text';
    this.choices.className = 'dialogue-choices';
    this.continueButton.className = 'dialogue-continue';
    this.continueButton.type = 'button';
    this.continueButton.textContent = 'Continue ▸';
    this.continueButton.addEventListener('click', this.onContinue);
    this.choices.addEventListener('click', this.onChoice);
    this.box.append(this.title, this.text, this.choices, this.continueButton);
    this.overlay.append(this.box);
    host.append(this.overlay);
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
  }
  private command(type: DialogueCommand['type'], index?: number): void {
    const session = this.dialogue.session;
    if (!session) return;
    this.dialogue.queue(
      type === 'choose'
        ? { type, index: index ?? 0, session: session.id, revision: session.revision }
        : { type, session: session.id, revision: session.revision },
    );
  }
  private readonly onContinue = (): void => {
    this.command('advance');
  };
  private readonly onChoice = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const button = target.closest<HTMLButtonElement>('button[data-choice]');
    if (button && !button.disabled) this.command('choose', Number(button.dataset.choice));
  };
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const session = this.dialogue.session;
    if (!session) return;
    const key = event.key.toLowerCase();
    const choosing = session.phase === 'choosing';
    const type =
      key === 'escape'
        ? 'cancel'
        : choosing && (key === 'arrowup' || key === 'w')
          ? 'previous'
          : choosing && (key === 'arrowdown' || key === 's')
            ? 'next'
            : key === 'enter' || key === 'f'
              ? 'confirm'
              : key === ' '
                ? 'advance'
                : undefined;
    if (!type) {
      if (
        ['e', 'f'].includes(key) ||
        (session.movementLocked &&
          ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key))
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) this.command(type);
  };
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const session = this.dialogue.session;
    if (!session) return;
    const key = event.key.toLowerCase();
    if (
      [' ', 'enter', 'escape', 'e', 'f'].includes(key) ||
      (session.phase === 'choosing' && ['w', 's', 'arrowup', 'arrowdown'].includes(key)) ||
      (session.movementLocked &&
        ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key))
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  update(): void {
    const session = this.dialogue.session;
    this.overlay.classList.toggle('is-open', !!session);
    if (!session) {
      this.lastRevision = -1;
      return;
    }
    if (this.lastRevision !== session.revision) {
      this.lastRevision = session.revision;
      this.box.dataset.position = session.position;
      this.title.textContent = session.title;
      this.title.hidden = !session.title;
      this.lastText = '';
      this.lastPhase = '';
      this.lastSelection = -1;
    }
    const visibleText = session.text;
    if (visibleText !== this.lastText) {
      this.text.textContent = visibleText;
      this.lastText = visibleText;
    }
    if (session.phase !== this.lastPhase) {
      this.lastPhase = session.phase;
      this.choices.replaceChildren();
      if (session.phase === 'choosing') {
        for (const choice of session.visibleChoices) {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.choice = String(choice.index);
          button.textContent = choice.text;
          button.disabled = choice.disabled;
          this.choices.append(button);
        }
      }
      this.continueButton.hidden = session.phase === 'choosing';
    }
    if (session.phase === 'choosing' && this.lastSelection !== session.selectedChoice) {
      this.lastSelection = session.selectedChoice;
      for (const button of Array.from(this.choices.querySelectorAll<HTMLButtonElement>('button'))) {
        button.classList.toggle(
          'is-selected',
          Number(button.dataset.choice) === session.selectedChoice,
        );
      }
    }
  }
  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    this.continueButton.removeEventListener('click', this.onContinue);
    this.choices.removeEventListener('click', this.onChoice);
    this.overlay.remove();
  }
}
