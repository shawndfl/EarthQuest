import { readFileSync } from 'node:fs';
import { Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assetManager } from '../../src/assets';
import { BodyType, Collider2D, CollisionType } from '../../src/components/Collider2D';
import { Transform } from '../../src/components/Transform';
import { World } from '../../src/ecs/World';
import { addCollisionBoxes } from '../../src/levels/addCollisionBoxes';
import { parseCollisionLayout } from '../../src/levels/CollisionLayout';
import { loadCollisionLayout, saveCollisionLayout, serializeCollisionLayout } from '../../src/levels/CollisionLayoutStore';
import { CollisionSystem2D } from '../../src/systems/CollisionSystem2D';

const defaultData: unknown = JSON.parse(readFileSync('public/assets/scenes/collision-layout.json', 'utf8'));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('main world collision layouts', () => {
  it('round trips the player, both background entries, and a layout with all boxes deleted', async () => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
    const asset = vi.spyOn(assetManager, 'loadJson').mockResolvedValue(defaultData);
    const layout = parseCollisionLayout(defaultData);
    layout.player = { x: 19, z: -7 };
    layout.backgrounds = [0, 326];
    layout.boxes = [];
    saveCollisionLayout(layout);

    expect([...values.values()]).toEqual([serializeCollisionLayout(layout)]);
    expect(await loadCollisionLayout()).toEqual(layout);
    expect(asset).not.toHaveBeenCalled();
  });

  it('uses the bundled layout if a browser save is invalid', async () => {
    vi.stubGlobal('localStorage', { getItem: () => '{"version":0}' });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(assetManager, 'loadJson').mockResolvedValue(defaultData);
    expect(await loadCollisionLayout()).toEqual(parseCollisionLayout(defaultData));
  });

  it('rejects invalid dimensions, background entries, and player coordinates', () => {
    const layout = parseCollisionLayout(defaultData);
    expect(() => parseCollisionLayout({ ...layout, boxes: [{ ...layout.boxes[0], depth: 0 }] })).toThrow(/dimensions/);
    expect(() => parseCollisionLayout({ ...layout, backgrounds: [0, 327] })).toThrow(/background entries/i);
    expect(() => parseCollisionLayout({ ...layout, player: { x: '1', z: 2 } })).toThrow(/Player X/);
  });

  it('places rotated, pushable, and trigger boxes in the simulated world', () => {
    const layout = parseCollisionLayout(defaultData);
    const world = new World();
    addCollisionBoxes(world, new Scene(), layout.boxes);
    const system = new CollisionSystem2D();
    system.update({ world, deltaSeconds: 1 / 60 });

    const entities = world.query(Transform, Collider2D);
    expect(entities).toHaveLength(layout.boxes.length);
    const [angledEntity] = entities.find(([, transform]) => transform.object3D.rotation.y !== 0)!;
    expect(system.collision.getBox(angledEntity)?.rotation).toBeCloseTo(Math.PI / 4);
    expect(entities.filter(([, , collider]) => collider.bodyType === BodyType.Dynamic)).toHaveLength(2);
    expect(entities.filter(([, , collider]) => collider.collisionType === CollisionType.Trigger)).toHaveLength(1);
  });
});
