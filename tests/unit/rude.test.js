import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRude } from '../../api/lib/rude.js';

test('catches the obvious, however it is dressed up', () => {
  for (const text of ['fuck this', 'FUCKING hard', 'fuuuuck', 'absofuckinglutely', 'you SHIT', 'sh1t set', 'shiiiit', 's h i t', 's.h.i.t', 'sh*t', 'f*ck', 'a$$hole', 'what a c u n t', 'dickhead!', 'bullshit', 'wankers', 'b1tch', 'shítty']) {
    assert.ok(isRude(text), text);
  }
});

test('leaves ordinary swim talk alone', () => {
  for (const text of ['Loved it!', 'A class act, pass the bass', 'Scunthorpe cockatoo Dickson', 'shiitake', 'cumulative 2500m', '10 x 100 @ 1:45, 4 * 50!', '5 x 5 = 25', 'Bloody hard, crap pace, I was buggered 🥵', 'The assassin set',
    'Great analysis', 'I a m fine', '*** brilliant ***', 'Peacock grapes therapist', 'Nigeria']) {
    assert.equal(isRude(text), false, text);
  }
});
