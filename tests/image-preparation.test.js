import test from 'node:test';
import assert from 'node:assert/strict';
import { changePreparation, cropBounds, drawOrientation, initialPreparation, orientedSize,
  preparationSize, ratioPair, resizeCrop, rotatePreparation } from '../src/services/imagePreparation.js';

const source = { width: 12, height: 8 };
const crop = { x: 2, y: 1, width: 5, height: 3 };

test('free crops stay nonempty and in bounds for portrait, landscape and square images', () => {
  for (const bounds of [source, { width: 8, height: 12 }, { width: 8, height: 8 }]) {
    assert.deepEqual(cropBounds(bounds, { x: -1, y: 100, width: 0, height: 4 }),
      { x: 0, y: bounds.height - 4, width: 1, height: 4 });
  }
});

test('fixed and custom ratios use exact pixel multiples, with opposite corner anchored', () => {
  assert.deepEqual(ratioPair(350, 450), [7, 9]);
  assert.deepEqual(ratioPair(12, 8), [3, 2]);
  assert.equal(ratioPair(0, 3), null);
  assert.deepEqual(resizeCrop(source, crop, 6, 4, [3, 2], 'nw'),
    { x: 1, y: 0, width: 6, height: 4 });
  assert.deepEqual(resizeCrop(source, crop, 6, 4, [17, 19]), crop);
  assert.deepEqual(resizeCrop(source, crop, 5, 5, null, 's'),
    { ...crop, height: 5 });
});

test('quarter turns preserve the selected pixels and restore geometry after four turns', () => {
  const start = { ...initialPreparation, crop };
  const clockwise = rotatePreparation(start, source, 1);
  assert.deepEqual(orientedSize(source, clockwise.rotation), { width: 8, height: 12 });
  assert.deepEqual(preparationSize(source, clockwise), { x: 4, y: 2, width: 3, height: 5 });
  const half = rotatePreparation(clockwise, source, 1);
  assert.deepEqual(half.crop, { x: 5, y: 4, width: 5, height: 3 });
  assert.deepEqual(rotatePreparation(clockwise, source, -1), start);
  assert.deepEqual(rotatePreparation(rotatePreparation(half, source, 1), source, 1), start);
  const matrices = [];
  for (const turn of [0, 1, 2, 3]) drawOrientation({ transform: (...matrix) => matrices.push(matrix) }, source, turn);
  assert.deepEqual(matrices, [[0, 1, -1, 0, 8, 0], [-1, 0, 0, -1, 12, 8], [0, -1, 1, 0, 0, 12]]);
});

test('undo and redo retain geometry only and history stays bounded', () => {
  const cropped = { ...initialPreparation, crop };
  const committed = changePreparation(null, 'commit', cropped);
  assert.equal(changePreparation(committed, 'undo').present, initialPreparation);
  assert.deepEqual(changePreparation(changePreparation(committed, 'undo'), 'redo'), committed);
  assert.equal(changePreparation(committed, 'commit', cropped), committed);
  const reset = changePreparation(committed, 'commit', initialPreparation);
  assert.equal(changePreparation(reset, 'undo').present, cropped);
  let history = null;
  for (let i = 0; i < 80; i++) history = changePreparation(history, 'commit', { ...cropped, rotation: i % 4 });
  assert.equal(history.past.length, 20);
});
