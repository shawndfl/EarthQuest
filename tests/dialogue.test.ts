import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
  DialogueConditionRegistry,
  DialogueRepository,
  DialogueSession,
  validateDialogue,
  type DialogueDefinition,
} from '../src/dialogue/DialogueCore.ts';

const fixture: DialogueDefinition = {
  id: 'test',
  start: 'hello',
  defaults: {
    title: 'Elder',
    position: 'bottom-center',
    charactersPerSecond: 2,
    lockMovement: true,
  },
  nodes: {
    hello: {
      text: 'A👩‍🚀B',
      onEnter: [{ type: 'quest.start', data: { questId: 'test' } }],
      onExit: [{ type: 'audio.play', data: { soundId: 'next' } }],
      next: 'choice',
    },
    choice: {
      text: 'Choose',
      position: 'top-left',
      charactersPerSecond: 0,
      choices: [
        {
          text: 'Unavailable',
          next: 'end',
          conditions: [{ type: 'inventory.has', data: { itemId: 'gold', quantity: 1 } }],
        },
        { text: 'Loop', next: 'hello', events: [{ type: 'door.open', data: { doorId: 'door' } }] },
        { text: 'End', next: 'end' },
      ],
    },
    end: { text: '', lockMovement: false, next: null },
  },
};
function session(): DialogueSession {
  const repository = new DialogueRepository();
  return new DialogueSession(
    7,
    repository.register(fixture),
    new DialogueConditionRegistry(),
    2,
    3,
  );
}
function send(current: DialogueSession, type: 'advance' | 'confirm' | 'cancel' | 'next'): void {
  current.command({ type, session: current.id, revision: current.revision });
}

test('loads and validates example JSON files', async () => {
  const repository = new DialogueRepository();
  for (const id of ['village-elder', 'blacksmith', 'forest-boss']) {
    await repository.load(`public/assets/dialogues/${id}.json`, async (path) =>
      JSON.parse(await readFile(path, 'utf8')),
    );
    assert.equal(repository.get(id)?.id, id);
  }
  repository.register(fixture);
  assert.throws(() => repository.register(fixture), /duplicate dialogue ID/);
});

test('validation catches missing references, unsupported events and ambiguous nodes', () => {
  assert.throws(
    () => validateDialogue({ ...fixture, start: 'absent' }),
    /start: node does not exist/,
  );
  assert.throws(
    () => validateDialogue({ ...fixture, nodes: { x: { text: 'x', next: 'nope' } }, start: 'x' }),
    /x.next: node does not exist/,
  );
  assert.throws(
    () =>
      validateDialogue({
        id: 'x',
        start: 'x',
        nodes: { x: { text: 'x', choices: [{ text: 'go' }], next: null } },
      }),
    /cannot combine choices and next/,
  );
  assert.throws(
    () =>
      validateDialogue({
        id: 'x',
        start: 'x',
        nodes: { x: { text: 'x', onEnter: [{ type: 'eval', data: {} }] } },
      }),
    /unsupported event/,
  );
});

test('typing is time based and respects Unicode grapheme clusters', () => {
  const current = session();
  assert.equal(current.title, 'Elder');
  assert.equal(current.movementLocked, true);
  current.tick(0.5);
  assert.equal(current.text, 'A');
  current.tick(0.5);
  assert.equal(current.text, 'A👩‍🚀');
  current.tick(0.5);
  assert.equal(current.text, 'A👩‍🚀B');
  assert.equal(current.phase, 'waiting');
});

test('advance reveals text without transitioning on the same command', () => {
  const current = session();
  send(current, 'advance');
  assert.equal(current.phase, 'waiting');
  assert.equal(current.nodeId, 'hello');
  send(current, 'advance');
  assert.equal(current.nodeId, 'choice');
  assert.equal(current.position, 'top-left');
  assert.equal(current.phase, 'choosing');
});

test('interact confirms text and the selected response one press at a time', () => {
  const current = session();
  send(current, 'confirm');
  assert.equal(current.text, current.node.text);
  assert.equal(current.nodeId, 'hello');
  send(current, 'confirm');
  assert.equal(current.nodeId, 'choice');
  assert.equal(current.selectedChoice, 1);
  send(current, 'next');
  assert.equal(current.selectedChoice, 2);
  send(current, 'confirm');
  assert.equal(current.nodeId, 'end');
});

test('conditional choices, invalid selection, loops and event order', () => {
  const current = session();
  send(current, 'advance');
  send(current, 'advance');
  assert.deepEqual(
    current.visibleChoices.map((choice) => choice.index),
    [1, 2],
  );
  current.command({ type: 'choose', index: 0, session: 7, revision: current.revision });
  assert.equal(current.nodeId, 'choice');
  current.command({ type: 'choose', index: 1, session: 7, revision: current.revision });
  assert.equal(current.nodeId, 'hello');
  assert.deepEqual(
    current.drainEvents().map((event) => event.type),
    ['dialogue.started', 'quest.start', 'audio.play', 'door.open', 'quest.start'],
  );
});

test('stale commands and cancellation do not award normal exit events', () => {
  const current = session();
  const oldRevision = current.revision;
  send(current, 'advance');
  send(current, 'advance');
  current.command({ type: 'choose', index: 1, session: 7, revision: oldRevision });
  assert.equal(current.nodeId, 'choice');
  send(current, 'cancel');
  assert.equal(current.phase, 'finished');
  assert.equal(current.movementLocked, false);
  assert.equal(current.drainEvents().at(-1)?.type, 'dialogue.cancelled');
});

test('normal completion emits a finished event and releases movement', () => {
  const current = session();
  send(current, 'advance');
  send(current, 'advance');
  current.command({ type: 'choose', index: 2, session: 7, revision: current.revision });
  assert.equal(current.nodeId, 'end');
  assert.equal(current.movementLocked, false);
  send(current, 'advance');
  assert.equal(current.phase, 'finished');
  assert.equal(current.drainEvents().at(-1)?.type, 'dialogue.finished');
});
