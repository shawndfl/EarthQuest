import { BATTLE_BACKGROUND_COUNT, type BackgroundEntries } from '../battleBackgrounds/backgroundEntries';

export interface GroundPoint {
  x: number;
  z: number;
}

export const COLLISION_BOX_COLORS = {
  wall: '#22c55e',
  pushable: '#3b82f6',
  trigger: '#8b5cf6',
};

export type CollisionBoxKind = keyof typeof COLLISION_BOX_COLORS;

export interface CollisionBoxData extends GroundPoint {
  name: string;
  width: number;
  depth: number;
  rotation: number;
  kind: CollisionBoxKind;
}

export interface CollisionLayout {
  version: 1;
  player: GroundPoint;
  backgrounds: BackgroundEntries;
  boxes: CollisionBoxData[];
}

export const PLAYER_COLLISION_HALF_WIDTH = 0.22;

export function isCollisionBoxKind(value: unknown): value is CollisionBoxKind {
  return typeof value === 'string' && Object.hasOwn(COLLISION_BOX_COLORS, value);
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function finite(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  return value;
}

function backgroundEntry(value: unknown): number {
  const entry = finite(value, 'Background entry');
  if (!Number.isInteger(entry) || entry < 0 || entry >= BATTLE_BACKGROUND_COUNT) {
    throw new Error(`Background entries must be integers from 0 to ${BATTLE_BACKGROUND_COUNT - 1}.`);
  }
  return entry;
}

export function parseCollisionLayout(value: unknown): CollisionLayout {
  const data = record(value, 'Layout');
  if (data.version !== 1) throw new Error('The layout version must be 1.');
  const player = record(data.player, 'Player spawn');
  if (!Array.isArray(data.backgrounds) || data.backgrounds.length !== 2) {
    throw new Error('The layout must contain two background entries.');
  }
  if (!Array.isArray(data.boxes)) throw new Error('Collision boxes must be an array.');

  return {
    version: 1,
    player: { x: finite(player.x, 'Player X'), z: finite(player.z, 'Player Z') },
    backgrounds: [backgroundEntry(data.backgrounds[0]), backgroundEntry(data.backgrounds[1])],
    boxes: data.boxes.map((value: unknown, index: number) => {
      const label = `Box ${index + 1}`;
      const box = record(value, label);
      const { name, kind } = box;
      if (typeof name !== 'string' || !name.trim()) throw new Error(`${label} needs a name.`);
      if (!isCollisionBoxKind(kind)) throw new Error(`${label} has an unknown collision type.`);
      const width = finite(box.width, `${label} width`);
      const depth = finite(box.depth, `${label} depth`);
      if (width <= 0 || depth <= 0 || !Number.isFinite(width * depth)) {
        throw new Error(`${label} needs positive, finite dimensions.`);
      }
      return {
        name: name.trim(), kind, width, depth,
        x: finite(box.x, `${label} X`),
        z: finite(box.z, `${label} Z`),
        rotation: finite(box.rotation, `${label} rotation`),
      };
    }),
  };
}
