// The pages keep to the Content-Security-Policy and load nothing from anywhere else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dist = new URL('../../dist/', import.meta.url);
const files = readdirSync(dist, { recursive: true });
const read = (f) => readFileSync(new URL(f, dist), 'utf8');

test('no inline script, style or handlers; nothing from another origin; no placeholders left', () => {
  const pages = files.filter((f) => f.endsWith('.html'));
  assert.ok(pages.length >= 11);
  for (const f of pages) {
    const html = read(f);
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/i, f);
    assert.doesNotMatch(html, /<style[\s>]|\sstyle=|\son[a-z]+=/i, f);
    assert.doesNotMatch(html, /(src|href)="(https?:)?\/\//i, f);
    assert.doesNotMatch(html, /\{\{/, f);
    assert.match(html, /name="viewport"/, f);
    for (const [, ref] of html.matchAll(/(?:src|href)="\/([^"#?]+\.[a-z]+)"/g)) assert.ok(files.includes(ref), `${f} -> ${ref}`);
  }
});

test('people read "collection", never "set", for a group of programmes', () => {
  // Page text, and quoted text in scripts (identifiers, addresses and test ids have no spaces around the word).
  for (const f of files.filter((x) => x.endsWith('.html'))) assert.doesNotMatch(read(f).replace(/<[^>]*>/g, ' '), /\bsets?\b/i, f);
  for (const f of files.filter((x) => x.endsWith('.js'))) {
    const js = read(f).replace(/^\s*\/\/.*$/gm, '');
    for (const [text] of js.matchAll(/'[^'\n]*'|`[^`]*`/g)) {
      const words = text.slice(1, -1).replace(/\$\{[^}]*\}/g, '');
      if (/\s/.test(words)) assert.doesNotMatch(words.replace(/[Ss]et (a )?new password/g, ''), /(^|\s)sets?(?=$|[\s.,:!?'"])/i, `${f}: ${text}`);
    }
  }
});

test('scripts never build HTML from text, and import only files that exist', () => {
  for (const f of files.filter((x) => x.endsWith('.js'))) {
    const js = read(f);
    assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/, f);
    for (const [, ref] of js.matchAll(/(?:from|import) '\.\/([^']+)'/g)) assert.ok(files.includes(`js/${ref}`), `${f} -> ${ref}`);
  }
});
