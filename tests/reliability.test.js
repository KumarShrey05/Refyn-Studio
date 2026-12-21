import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRequirements } from '../src/content/requirements.js';
import { combineRequirements, requirementConflict } from '../src/services/constraints.js';
import { preparationIssue } from '../src/services/fixImage.js';
import { parseManual, validate } from '../src/services/validation.js';

const manual = (formats) => parseManual({ formats, minBytes: '', maxBytes: '', width: '', height: '' });
for (const [accept, text, title] of [
  ['', 'Minimum 100 KB. Maximum 50 KB.', 'Conflicting requirements'],
  ['', 'Minimum width: 600 pixels. Maximum width: 300 pixels.', 'Conflicting requirements'],
  ['', '300 × 400 pixels. Square image.', 'Conflicting requirements'],
  ['', 'PNG only. JPEG only.', 'Conflicting requirements'],
  ['image/jpeg', 'Maximum 10 bytes.', 'Impossible file size']
]) test('blocks ' + text, () => assert.equal(preparationIssue(parseRequirements(accept, text)).title, title));

test('JPEG encoding aliases preserve literal website extensions', () => {
  const combined = combineRequirements(parseRequirements('.jpg', 'JPEG only.'), manual('.jpeg image/jpg'));
  assert.equal(requirementConflict(combined), null);
  assert.equal(validate({ name: 'out.jpg', type: 'image/pjpeg', size: 123 }, combined)[0].state, 'Passed');
  assert.equal(validate({ name: 'out.jpeg', type: 'image/jpeg', size: 123 }, combined)[0].state, 'Failed');
  assert.equal(requirementConflict(parseRequirements('.jpg', 'Allowed extensions: .jpeg')), 'The detected or entered format requirements have no common format.');
});
test('recognizes size limits, exact sizes and alternatives', () => {
  assert.equal(parseRequirements('', 'File size should not exceed 100 KB.').maxBytes, 100000);
  const exact = parseRequirements('', 'Exactly 50 KB.');
  assert.equal(exact.minBytes, exact.maxBytes);
  assert.equal(exact.maxBytes, 50000);
  assert.equal(requirementConflict(parseRequirements('', 'JPEG or PNG')), null);
  assert.equal(parseRequirements('', 'JPG/JPEG').formatGroups[0].length, 1);
});
test('literal filenames still have to match the decoded format', () => {
  const actual = { name: 'fake.jpg', size: 50, type: 'image/png' };
  assert.equal(validate(actual, parseRequirements('', ''))[0].state, 'Failed');
});
