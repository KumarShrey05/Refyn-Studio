import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRequirements } from '../src/content/requirements.js';
import { outputDimensions, resizeLayout } from '../src/services/images.js';
import { preparationIssue } from '../src/services/fixImage.js';
import { blockingChecks } from '../src/services/validation.js';

for (const [name, input, target, expected] of [
  ['portrait to square', { width: 300, height: 500 }, { width: 50, height: 50 }, [10, 0, 30, 50]],
  ['landscape to square', { width: 500, height: 300 }, { width: 50, height: 50 }, [0, 10, 50, 30]],
  ['square to portrait', { width: 100, height: 100 }, { width: 50, height: 100 }, [0, 25, 50, 50]],
  ['equal ratio', { width: 100, height: 100 }, { width: 50, height: 50 }, [0, 0, 50, 50]]
]) {
  test('Fit + Padding: ' + name, () => {
    assert.deepEqual(Object.values(resizeLayout(input, target)), expected);
  });
}
test('stretch fills the target only when explicitly selected', () => {
  const original = { width: 300, height: 500 };
  assert.deepEqual(Object.values(resizeLayout(original, { width: 50, height: 50 }, 'stretch')), [0, 0, 50, 50]);
  assert.deepEqual(outputDimensions(original, '60', ''), { width: 60, height: 100 });
});
test('keeps explicit no-padding instructions and detects conflicting requirements', () => {
  const detected = parseRequirements('image/png', 'No padding. Allowed formats: JPEG. Dimensions 200 x 200 px.');
  assert.equal(detected.forbidPadding, true);
  assert.equal(preparationIssue(detected).title, 'Conflicting requirements');
});
test('reports unreadable mandatory dimensions and unsupported output separately', () => {
  const detected = parseRequirements('image/png', 'Dimensions 200 x 200 px.');
  assert.equal(blockingChecks({ name: 'image.png', type: 'image/png', size: 20 }, detected)[0].state, 'Unknown');
  assert.equal(preparationIssue(parseRequirements('application/pdf', '')).title, 'Unsupported processing');
});
