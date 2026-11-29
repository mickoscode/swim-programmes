// The API and the CloudFront rewrite must agree on what a club address is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { isAvailableSlug, RESERVED_SLUGS } from '../../api/lib/slug.js';

const sandbox = {};
vm.runInNewContext(readFileSync(new URL('../../terraform/rewrite.js', import.meta.url), 'utf8'), sandbox);

test('the reserved names are the same in both places', () => {
  assert.deepEqual([...sandbox.RESERVED].sort(), [...RESERVED_SLUGS].sort());
});

test('every folder of the site is reserved or cannot be a club address', () => {
  for (const entry of readdirSync(new URL('../../web/', import.meta.url), { withFileTypes: true })) {
    if (entry.isDirectory()) assert.equal(isAvailableSlug(entry.name), false, entry.name);
  }
});

test('addresses the API accepts are rewritten to the club pages', () => {
  for (const slug of ['abc', 'sea-lions-crew', 'a1-b2', 'x'.repeat(40)]) {
    assert.ok(isAvailableSlug(slug));
    assert.equal(sandbox.handler({ request: { uri: `/${slug}/`, querystring: {} } }).uri, '/_club/index.html');
  }
  for (const slug of ['ab', '-abc', 'abc-', 'Abc', 'a_b_c', 'x'.repeat(41), 'admin']) assert.equal(isAvailableSlug(slug), false, slug);
});
