import { assetManager } from '../assets';
import { parseCollisionLayout, type CollisionLayout } from './CollisionLayout';

const ASSET_PATH = 'scenes/collision-layout.json';
const STORAGE_KEY = 'earthquest.collision-layout.v1';

export async function loadDefaultCollisionLayout(): Promise<CollisionLayout> {
  return parseCollisionLayout(await assetManager.loadJson<unknown>(ASSET_PATH));
}

export async function loadCollisionLayout(): Promise<CollisionLayout> {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null) return parseCollisionLayout(JSON.parse(saved));
  } catch (error) {
    console.warn('Could not read the saved collision layout. Loading the game default.', error);
  }
  return loadDefaultCollisionLayout();
}

export function serializeCollisionLayout(layout: CollisionLayout): string {
  return JSON.stringify(parseCollisionLayout(layout), null, 2) + '\n';
}

export function saveCollisionLayout(layout: CollisionLayout): void {
  localStorage.setItem(STORAGE_KEY, serializeCollisionLayout(layout));
}
