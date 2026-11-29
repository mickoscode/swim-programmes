import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMING_SOON, parseArchive, parseTagline } from '../../scripts/lib/archive.js';

test('the tagline drops the year and decoration', () => {
  for (const line of ['2031 Year of the Otter', '2031: Year of the Otter', '*2031 - Year of the Otter*', 'Year of the Otter']) assert.equal(parseTagline(line), 'Year of the Otter');
});

test('numbered programmes, however the number is written', () => {
  const { programmes } = parseArchive(`2031 Test\r\n\r\n1.\r\n400WU\r\n25\r\n2 x 100\r\n500CD\r\n \r\n2.Wine 🍷\r\nswim\r\n3*\r\npull\r\n4 (Long one)\r\nfins\r\n5. Two Peaks:\r\nkick\r\n6.. \r\nkick`);
  assert.deepEqual(programmes.map((p) => [p.day, p.title]), [[1, 'Programme 1'], [2, 'Wine 🍷'], [3, 'Programme 3'], [4, 'Long one'], [5, 'Two Peaks'], [6, 'Programme 6']]);
  assert.equal(programmes[0].details, '400WU\n25\n2 x 100\n500CD');
});

test('a number out of order is part of the programme, not a new one', () => {
  const { programmes } = parseArchive('T\n1.\n10. reps\n7) rest\n2.\nswim');
  assert.equal(programmes.length, 2);
  assert.equal(programmes[0].details, '10. reps\n7) rest');
});

test('second parts and zero go on the end as extra days', () => {
  const numbered = Array.from({ length: 30 }, (_, i) => `${i + 1}.\nswim ${i + 1}`).join('\n');
  const { programmes } = parseArchive(`T\n${numbered}\n31(a)\nfirst\n31(b) (Watches Only)\nsecond\n0.\nzero`);
  assert.deepEqual(programmes.slice(-3).map((p) => [p.day, p.title, p.details]), [[31, 'Programme 31', 'first'], [32, 'Watches Only', 'second'], [33, 'Programme 33', 'zero']]);
});

test('unfinished programmes say so', () => {
  const { programmes } = parseArchive('T\n1. A\n\n2. B\n- \n3. C\n- xxx\n4. D\n- zzzz\n5. E\n- real');
  assert.deepEqual(programmes.map((p) => p.details), [COMING_SOON, COMING_SOON, COMING_SOON, COMING_SOON, '- real']);
});
