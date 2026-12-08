import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawSecretSanta } from '../server/santa.js';

test('everyone gives exactly once and receives exactly once, never to themselves', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  for (let i = 0; i < 200; i++) {
    const m = drawSecretSanta(ids);
    assert.equal(m.size, ids.length);
    assert.deepEqual([...m.values()].sort(), [...ids].sort());
    for (const [g, r] of m) assert.notEqual(g, r);
  }
});

test('exclusions are respected in both directions', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const ex = [['a', 'b'], ['c', 'd']];
  for (let i = 0; i < 200; i++) {
    const m = drawSecretSanta(ids, ex);
    for (const [g, r] of m) {
      assert.ok(!ex.some(([x, y]) => (x === g && y === r) || (x === r && y === g)), `${g}->${r} is excluded`);
    }
  }
});

test('returns null when impossible', () => {
  assert.equal(drawSecretSanta(['a']), null);
  assert.equal(drawSecretSanta(['a', 'b', 'c'], [['a', 'b'], ['a', 'c']]), null);
});
