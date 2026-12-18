// A 32px-wide diamond at 16 pixels per unit spans a grid cell's diagonal.
export const tileSize = Math.SQRT2;

// The fixed isometric camera looks down both grid axes equally.
export function isometricOrder(x: number, y: number, z: number): number {
  return (x + z + y) / tileSize;
}
