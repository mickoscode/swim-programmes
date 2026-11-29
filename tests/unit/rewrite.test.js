import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sandbox = {};
vm.runInNewContext(readFileSync(new URL('../../terraform/rewrite.js', import.meta.url), 'utf8'), sandbox);
const run = (uri, querystring = {}) => sandbox.handler({ request: { uri, querystring } });

test('club pages are served from the shared club pages', () => {
  assert.equal(run('/sea-lions-crew/').uri, '/_club/index.html');
  for (const page of ['next', 'archive', 'suggest']) assert.equal(run(`/sea-lions-crew/${page}/`).uri, `/_club/${page}/index.html`);
});

test('missing slashes redirect and keep the query', () => {
  for (const uri of ['/sea-lions-crew', '/sea-lions-crew/next', '/admin', '/help', '/admin/site']) {
    assert.equal(run(uri).headers.location.value, `${uri}/`);
  }
  assert.equal(run('/admin/club', { id: { value: 'abc' } }).headers.location.value, '/admin/club/?id=abc');
});

test('the site’s own folders and files are left alone', () => {
  assert.equal(run('/').uri, '/index.html');
  for (const folder of ['/admin/', '/help/', '/about/', '/admin/club/', '/admin/site/']) assert.equal(run(folder).uri, `${folder}index.html`);
  for (const file of ['/css/site.css', '/js/api.js', '/img/logo.png', '/404.html', '/favicon.svg', '/_club/index.html']) assert.equal(run(file).uri, file);
});

test('names that cannot be clubs are not treated as clubs', () => {
  assert.equal(run('/ab/').uri, '/ab/index.html');
  assert.equal(run('/SeaLions/').uri, '/SeaLions/index.html');
  assert.equal(run('/sea-lions-crew/other/').uri, '/sea-lions-crew/other/index.html');
});
