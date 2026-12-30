import { test } from 'vitest';
import { performance } from 'node:perf_hooks';
import { QuadTree } from '../../src/collision2d/QuadTree';
import { intersects, type AABB } from '../../src/collision2d/Geometry';

/** Repeatable input; timings are printed so no performance claim is baked into a test. */
test('QuadTree candidate benchmark against brute force', () => {
  const objects: AABB[] = [];
  let seed = 1234567;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000);
  for (let i = 0; i < 5000; i++) {
    const x = random() * 1000 - 500, y = random() * 1000 - 500;
    objects.push({ minX: x, minY: y, maxX: x + 1, maxY: y + 1 });
  }
  const tree = new QuadTree<number>({ minX: -512, minY: -512, maxX: 512, maxY: 512 });
  objects.forEach((box, id) => tree.insert(id, box));
  const queries = Array.from({ length: 1000 }, () => {
    const x = random() * 1000 - 500, y = random() * 1000 - 500;
    return { minX: x, minY: y, maxX: x + 10, maxY: y + 10 };
  });
  const run = (useTree: boolean) => {
    const start = performance.now();
    let total = 0;
    for (const box of queries) {
      if (useTree) total += tree.query(box, []).length;
      else for (const other of objects) if (intersects(box, other)) total++;
    }
    return { ms: performance.now() - start, total };
  };
  const brute = run(false), indexed = run(true);
  if (brute.total !== indexed.total) throw new Error('QuadTree and brute force disagree');
  console.log(`Collision benchmark: 5000 colliders, 1000 queries; brute ${brute.ms.toFixed(2)} ms, ` +
    `QuadTree ${indexed.ms.toFixed(2)} ms, ${indexed.total} matches`);
});
