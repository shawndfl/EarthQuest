import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isometricOrder, tileSize } from '../src/isometricGrid.ts';

test('the origin has render order zero', () => {
  assert.equal(isometricOrder(0, 0, 0), 0);
});

test('moving one tile along either axis increases render order by one', () => {
  assert.equal(isometricOrder(0, 0, tileSize), 1);
  assert.equal(isometricOrder(tileSize, 0, 0), 1);
  assert.equal(isometricOrder(tileSize, 0, tileSize), 2);
});

test('positions on the same isometric diagonal have the same render order', () => {
  assert.equal(isometricOrder(tileSize, 0, tileSize), isometricOrder(2 * tileSize, 0, 0));
});

test('positions behind the origin have negative render order', () => {
  assert.equal(isometricOrder(-2 * tileSize, 0, tileSize), -1);
});

test('positions between tiles have fractional render order', () => {
  assert.equal(isometricOrder(tileSize / 2, 0, 0), 0.5);
  assert.equal(isometricOrder(tileSize, 0, tileSize / 2), 1.5);
});
