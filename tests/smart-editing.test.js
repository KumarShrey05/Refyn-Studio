import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRequirements } from '../src/content/requirements.js';
import { encoders, preparationIssue } from '../src/services/fixImage.js';
import { filenameIssue, parseFilenameRules, resolvedFilename } from '../src/services/filenames.js';
import { combineRequirements } from '../src/services/constraints.js';
import { displayFormatGroups, parseManual, requiredExtension } from '../src/services/validation.js';
import { enabledOrigins, setWebsiteEnabled, webOrigin } from '../src/services/sitePreferences.js';

test('explicit exact filename is selected and binds the encoder suffix', () => {
  const criteria = parseRequirements('image/*', 'File must be named photo.jpeg.');
  assert.equal(criteria.filename.exact, 'photo.jpeg');
  assert.deepEqual(encoders(criteria, 'user.jpg'), [{ type: 'image/jpeg', extension: 'jpeg' }]);
  assert.equal(resolvedFilename('user.jpg', 'jpeg', null, criteria.filename), 'photo.jpeg');
});

test('rejects an exact filename that conflicts with literal format criteria', () => {
  const criteria = parseRequirements('.jpg', 'Required filename: photo.jpeg.');
  assert.ok(preparationIssue(criteria));
});

test('Unicode, spaces, and legitimate dots are preserved by default', () => {
  assert.equal(resolvedFilename('अंक.1 Résumé.PNG', 'PNG', null), 'अंक.1 Résumé.PNG');
  assert.equal(filenameIssue('अंक.1 Résumé.PNG'), '');
  assert.equal(resolvedFilename('Portrait.v2','png',null), 'Portrait.v2.png');
  assert.ok(filenameIssue('bad/name.jpg'));
  assert.ok(filenameIssue('CON.jpg'));
  assert.ok(filenameIssue('.jpg'));
});

test('normalizes manual duplicate image suffixes and suggests spelling from confirmed constraints', () => {
  assert.equal(resolvedFilename('before.png', 'jpg', 'Portrait.png.jpg'), 'Portrait.jpg');
  const rule = parseFilenameRules('Filename must not contain spaces. Maximum filename length: 12 characters.');
  assert.equal(resolvedFilename('My original.jpg', 'jpg', null, rule), 'My_origi.jpg');
  assert.ok(filenameIssue('My file.jpg', rule));
});

test('only runs bounded filename patterns', () => {
  const rule = parseFilenameRules('Filename pattern: ^[A-Z0-9_]{1,12}\\.jpg$');
  assert.equal(filenameIssue('IMAGE_12.jpg', rule), '');
  assert.ok(filenameIssue('Image_12.jpg', rule));
  assert.equal(parseFilenameRules('Filename pattern: ^(a+)+$').unsupported, true);
  assert.equal(parseFilenameRules('Filename pattern: ^[z-a]+$').unsupported, true);
});

test('recognizes exclusive byte limits, axis bounds and leaves vague filename rules unknown', () => {
  const criteria = parseRequirements('', 'File must be less than 50 KB. Width must be at least 600 pixels. Height should not exceed 800 pixels.');
  assert.equal(criteria.maxBytes, 49999);
  assert.equal(criteria.minWidth, 600);
  assert.equal(criteria.maxHeight, 800);
  assert.deepEqual(parseRequirements('', 'Upload a suitable scanned copy.').filename, {});
});

test('criteria display removes overlapping JPEG format aliases', () => {
  const site = parseRequirements('.jpg,.jpeg', 'JPEG only.');
  const manual = parseManual({ formats: 'JPG image/pjpeg', minBytes: '', maxBytes: '', width: '', height: '' });
  assert.equal(displayFormatGroups(combineRequirements(site, manual)), 'JPEG (.jpg or .jpeg)');
  assert.equal(displayFormatGroups(parseRequirements('.jpg', 'Required extension: .jpg. JPEG only.')), 'JPEG (.jpg)');
});

test('site origins include scheme and port and respect both document gates', async () => {
  const stored = {};
  const saved = globalThis.chrome;
  globalThis.chrome = { storage: { local: {
    get: async (keys) => Object.fromEntries(keys.map((key) => [key, stored[key]])),
    set: async (patch) => Object.assign(stored, patch),
    remove: async (key) => delete stored[key]
  } } };
  try {
    const top = webOrigin('https://example.org:8443/upload');
    const frame = webOrigin('https://example.com/frame');
    assert.equal(top, 'https://example.org:8443');
    assert.equal(webOrigin('chrome://extensions'), null);
    assert.equal(await enabledOrigins(top, frame), true);
    await setWebsiteEnabled(frame, false);
    assert.equal(await enabledOrigins(top, frame), false);
    assert.equal(await enabledOrigins(top), true);
    await setWebsiteEnabled(frame, true);
    await setWebsiteEnabled(top, false);
    assert.equal(await enabledOrigins(top, frame), false);
    assert.equal(await enabledOrigins(webOrigin('http://example.org:8443')), true);
  } finally {
    globalThis.chrome = saved;
  }
});

test('required suffix follows detected website format, not source file', () => {
  for (const [accept, expected] of [['.png', '.png'], ['image/jpeg', '.jpg'], ['.jpeg', '.jpeg'], ['application/pdf', '.pdf'], ['.docx', '.docx'], ['.jpg,.jpeg', '.jpg'], ['', ''], ['image/*', ''], ['.png,.jpg', ''], ['.png,application/x-example', '']]) {
    assert.equal(requiredExtension(parseRequirements(accept, '')), expected, accept);
  }
  assert.equal(requiredExtension(parseRequirements('.png', 'Separate instructions require JPEG.')), '');
  assert.equal(requiredExtension(parseRequirements('image/*', 'Required extension: .png')), '.png');
  assert.equal(requiredExtension(parseRequirements('', 'Required filename: report.pdf.')), '.pdf');
});
