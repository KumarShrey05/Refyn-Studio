import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyInstruction, normalizeFieldName } from '../src/content/instructionContext.js';
import { parseRequirements, parseScopedInstruction } from '../src/content/requirements.js';
import { combineRequirements, requirementConflict } from '../src/services/constraints.js';

const names = new Map([
  ['photograph', new Set(['photo'])], ['parent photograph', new Set(['parent'])],
  ['signature', new Set(['signature'])], ['scan', new Set(['a', 'b'])]
]);

test('exact field prefixes keep similarly named targets separate', () => {
  assert.equal(normalizeFieldName('ParentPhotograph'), 'parent photograph');
  assert.deepEqual(classifyInstruction('Parent Photograph — PNG only.', names), { text: 'PNG only.', target: 'parent' });
  assert.deepEqual(classifyInstruction('Photograph requirements: JPEG only.', names), { text: 'JPEG only.', target: 'photo' });
  assert.equal(classifyInstruction('Guardian Photograph: JPEG only.', names, 'photo'), null);
});

test('context confirms explicit scope, but ambiguous names and recommendations remain unconfirmed', () => {
  assert.equal(classifyInstruction('Scan: PNG only.', names), null);
  assert.equal(classifyInstruction('JPEG is recommended.', names, 'photo'), null);
  assert.equal(classifyInstruction('For example: JPEG only.', names, 'photo'), null);
  assert.equal(classifyInstruction('Maximum size: 50 KB.', names), null);
  const shared = classifyInstruction('All uploaded documents must be smaller than 2 MB.', names);
  assert.equal(shared.shared, true);
  assert.equal(parseScopedInstruction(shared.text).maxBytes, 1999999);
});

test('confirmed prose and shorthand feed the same format and dimension parser', () => {
  const prose = classifyInstruction('Photograph must be uploaded in JPEG format. Maximum size is 50 KB. Required dimensions are 300 × 400 pixels.', names);
  const parsed = parseScopedInstruction(prose.text);
  assert.deepEqual(parsed.formats, ['image/jpeg']);
  assert.deepEqual([parsed.maxBytes, parsed.width, parsed.height], [50000, 300, 400]);
  assert.deepEqual(parseScopedInstruction('JPEG, maximum 50 KB, 300 × 400 px.').formats, ['image/jpeg']);
  assert.deepEqual(parseScopedInstruction('PNG format.').formats, ['.png']);
});

test('independent sources preserve real conflicts and deduplicate repeated groups', () => {
  const jpeg = parseScopedInstruction('JPEG only, maximum 50 KB.');
  const native = parseRequirements('.png', '');
  assert.match(requirementConflict(combineRequirements(native, jpeg)), /no common format/);
  const compatible = combineRequirements(parseRequirements('.jpg,.png', ''), jpeg);
  assert.equal(requirementConflict(compatible), null);
  assert.equal(combineRequirements(compatible, jpeg).formatGroups.length, 2);
  assert.equal(combineRequirements(compatible, parseScopedInstruction('Maximum 10 bytes.')).maxBytes, 10);
});

test('structured sources merge filename bounds and detect conflicting exact names', () => {
  const a = parseScopedInstruction('Required filename: photo.jpg.');
  const b = parseScopedInstruction('Maximum filename length: 16 characters.');
  assert.deepEqual(combineRequirements(a, b).filename, { exact: 'photo.jpg', max: 16 });
  assert.match(requirementConflict(combineRequirements(a, parseScopedInstruction('Required filename: portrait.jpg.'))),
    /incompatible filename requirements/);
});

test('mandatory format wording detects the TestLab conflict and blocks preparation', async () => {
  const { preparationIssue } = await import('../src/services/fixImage.js');
  const result = parseRequirements('.png', 'Format conflict • The label requires PNG. Separate instructions require JPEG.');
  assert.deepEqual(result.formatGroups, [['.png'], ['image/jpeg']]);
  assert.match(requirementConflict(result), /no common format/);
  assert.equal(preparationIssue(result).title, 'Conflicting requirements');
});

test('recognizes mandatory prefix and suffix wording in confirmed field scope', () => {
  for (const text of ['Require JPEG.', 'JPEG required.', 'JPEG is required.', 'Required file format: JPEG.']) {
    assert.match(requirementConflict(parseRequirements('.png', text)), /no common format/, text);
  }
  const scoped = classifyInstruction('Photograph requires JPEG.', names);
  assert.equal(scoped.target, 'photo');
  assert.deepEqual(parseScopedInstruction(scoped.text).formats, ['image/jpeg']);
  assert.equal(classifyInstruction('Guardian Photograph requires JPEG.', names, 'photo'), null);
});

test('format alternatives and JPEG aliases remain compatible', () => {
  for (const text of ['Requires JPEG or PNG.', 'JPEG or PNG required.', 'Required formats: JPEG, PNG.', 'Requires JPEG and PNG.']) {
    const parsed = parseRequirements('.png', text);
    assert.equal(requirementConflict(parsed), null, text);
    assert.deepEqual(parsed.formats, ['.png', 'image/jpeg'], text);
  }
  assert.equal(requirementConflict(parseRequirements('.jpg', 'JPEG required.')), null);
  assert.equal(requirementConflict(parseRequirements('.jpeg', 'JPG required.')), null);
  assert.match(requirementConflict(parseRequirements('.png', 'Requires both PNG and JPEG.')), /no common format/);
});

test('new mandatory wording ignores negations, examples, optional instructions and filenames', () => {
  for (const text of ['Does not require JPEG.', 'JPEG is not required.', 'May require JPEG.',
    'JPEG required if available.', 'For example, a website requires JPEG.', 'e.g. JPEG required.',
    'JPEG is recommended, not required.', 'The filename photo.jpg is required.', 'Requires JPEG-2000.']) {
    assert.deepEqual(parseRequirements('.png', text).formatGroups, [['.png']], text);
  }
});
