import { type AABB, intersects, union } from './Geometry';

interface Entry<T> { item: T; bounds: AABB }
interface Node<T> { bounds: AABB; items: Set<T>; children?: [Node<T>, Node<T>, Node<T>, Node<T>] }

/** 
 * One entry per item. Objects crossing child boundaries stay in the parent. 
 */
export class QuadTree<T> {
  private root: Node<T>;
  private readonly entries = new Map<T, Entry<T>>();

  constructor(bounds: AABB, readonly maxObjects = 8, readonly maxDepth = 8) {
    this.root = { bounds: { ...bounds }, items: new Set() };
  }

  get size(): number {
    return this.entries.size;
  }

  insert(item: T, bounds: AABB): void {
    if (this.entries.has(item)) {
      this.update(item, bounds); return;
    }
    this.entries.set(item, { item, bounds: { ...bounds } });

    if (!contains(this.root.bounds, bounds)) {
      this.grow(bounds);
    }
    else {
      this.place(this.root, item, bounds, 0);
    }
  }

  remove(item: T): void {
    if (!this.entries.delete(item)) {
      return;
    }
    this.removeFrom(this.root, item);
  }

  update(item: T, bounds: AABB): void {
    const old = this.entries.get(item);
    if (old && same(old.bounds, bounds)) return;
    this.remove(item);
    this.insert(item, bounds);
  }
  query(bounds: AABB, results: T[] = []): T[] {
    this.queryNode(this.root, bounds, results);
    return results;
  }
  clear(): void {
    this.entries.clear();
    this.root = { bounds: { ...this.root.bounds }, items: new Set() };
  }
  nodeBounds(results: AABB[] = []): AABB[] {
    this.visit(this.root, results);
    return results;
  }
  private visit(node: Node<T>, results: AABB[]): void {
    results.push(node.bounds);
    for (const child of node.children ?? []) this.visit(child, results);
  }
  private grow(bounds: AABB): void {
    const all = [...this.entries.values()];
    const target = union(this.root.bounds, bounds);
    let side = Math.max(target.maxX - target.minX, target.maxY - target.minY, 1);
    side = 2 ** Math.ceil(Math.log2(side));
    this.root = {
      bounds: {
        minX: target.minX, minY: target.minY,
        maxX: target.minX + side, maxY: target.minY + side
      }, items: new Set()
    };
    for (const entry of all) this.place(this.root, entry.item, entry.bounds, 0);
  }
  private place(node: Node<T>, item: T, bounds: AABB, depth: number): void {
    if (node.children) {
      const child = node.children.find(candidate => contains(candidate.bounds, bounds));
      if (child) { this.place(child, item, bounds, depth + 1); return; }
    }
    node.items.add(item);
    if (node.items.size > this.maxObjects && depth < this.maxDepth) {
      if (!node.children) node.children = split(node.bounds);
      for (const stored of [...node.items]) {
        const entry = this.entries.get(stored);
        const child = entry && node.children.find(candidate => contains(candidate.bounds, entry.bounds));
        if (child && entry) { node.items.delete(stored); this.place(child, stored, entry.bounds, depth + 1); }
      }
    }
  }

  /**
   * Recursively removes a node from any where in the graph
   */
  private removeFrom(node: Node<T>, item: T): boolean {
    if (node.items.delete(item)) {
      return true;
    }
    return node.children?.some(child => this.removeFrom(child, item)) ?? false;
  }

  private queryNode(node: Node<T>, bounds: AABB, results: T[]): void {
    if (!intersects(node.bounds, bounds)) {
      return;
    }
    for (const item of node.items) {
      const entry = this.entries.get(item);
      if (entry && intersects(entry.bounds, bounds)) results.push(item);
    }
    for (const child of node.children ?? []) {
      this.queryNode(child, bounds, results);
    }
  }
}

/**
 * Helper functions
 */

function same(a: AABB, b: AABB): boolean {
  return a.minX === b.minX && a.minY === b.minY && a.maxX === b.maxX && a.maxY === b.maxY;
}

function contains(a: AABB, b: AABB): boolean {
  return b.minX >= a.minX && b.minY >= a.minY && b.maxX <= a.maxX && b.maxY <= a.maxY;
}

function split(bounds: AABB): [Node<never>, Node<never>, Node<never>, Node<never>] {
  const x = (bounds.minX + bounds.maxX) / 2, y = (bounds.minY + bounds.maxY) / 2;
  const make = (minX: number, minY: number, maxX: number, maxY: number): Node<never> =>
    ({ bounds: { minX, minY, maxX, maxY }, items: new Set() });
  return [make(bounds.minX, bounds.minY, x, y), make(x, bounds.minY, bounds.maxX, y),
  make(bounds.minX, y, x, bounds.maxY), make(x, y, bounds.maxX, bounds.maxY)];
}
