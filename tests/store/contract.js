// What every store must do. Run against the in-memory store (tests/unit) and DynamoDB Local (tests/store).
import { test } from 'node:test';
import assert from 'node:assert/strict';

export function storeContract(label, makeStore) {
  let n = 0;
  const key = () => `T#${Date.now()}-${process.pid}-${n++}`;

  test(`${label}: put, get and delete`, async () => {
    const store = makeStore();
    const pk = key();
    assert.equal(await store.get(pk, 'a'), null);
    const value = { name: 'x', nested: { list: [1, 'two', true, null] }, empty: '', emoji: '🏊' };
    assert.equal(await store.put(pk, 'a', value), true);
    assert.deepEqual(await store.get(pk, 'a'), value);
    await store.delete(pk, 'a');
    assert.equal(await store.get(pk, 'a'), null);
    await store.delete(pk, 'never-there');
  });

  test(`${label}: conditional writes`, async () => {
    const store = makeStore();
    const pk = key();
    assert.equal(await store.put(pk, 'a', { v: 1 }, { ifAbsent: true }), true);
    assert.equal(await store.put(pk, 'a', { v: 2 }, { ifAbsent: true }), false);
    assert.equal(await store.put(pk, 'a', { v: 2 }, { ifMatch: { field: 'v', value: 9 } }), false);
    assert.equal(await store.put(pk, 'a', { v: 2 }, { ifMatch: { field: 'v', value: 1 } }), true);
    assert.equal(await store.put(pk, 'missing', { v: 2 }, { ifMatch: { field: 'v', value: 1 } }), false);
    assert.deepEqual(await store.get(pk, 'a'), { v: 2 });
  });

  test(`${label}: query by prefix, in order`, async () => {
    const store = makeStore();
    const pk = key();
    for (const sk of ['P#b#2', 'P#a#2', 'P#a#1', 'S#a']) await store.put(pk, sk, { sk });
    assert.deepEqual((await store.query(pk, 'P#a#')).map((i) => i.sk), ['P#a#1', 'P#a#2']);
    assert.deepEqual((await store.query(pk, 'P#')).map((i) => i.data.sk), ['P#a#1', 'P#a#2', 'P#b#2']);
    assert.equal((await store.query(pk)).length, 4);
    assert.equal((await store.query(pk, '', { consistent: false })).length, 4);
    assert.deepEqual(await store.query(key()), []);
  });

  test(`${label}: the index lists items in index order`, async () => {
    const store = makeStore();
    const index = key();
    await store.put(key(), 'x', { n: 2 }, { index: { pk: index, sk: '2' } });
    const first = key();
    await store.put(first, 'x', { n: 1 }, { index: { pk: index, sk: '1' } });
    assert.deepEqual((await store.queryIndex(index)).map((d) => d.n), [1, 2]);
    await store.delete(first, 'x');
    assert.deepEqual((await store.queryIndex(index)).map((d) => d.n), [2]);
  });

  test(`${label}: counters count, also when hit together`, async () => {
    const store = makeStore();
    const pk = key();
    assert.equal(await store.increment(pk, 'w', 60), 1);
    assert.equal(await store.increment(pk, 'w', 60), 2);
    const other = key();
    const counts = await Promise.all(Array.from({ length: 4 }, () => store.increment(other, 'w', 60)));
    assert.deepEqual(counts.sort(), [1, 2, 3, 4]);
  });

  test(`${label}: expired items are gone`, async () => {
    const clock = { ms: Date.now() };
    const store = makeStore(() => clock.ms);
    const pk = key();
    await store.put(pk, 'a', { v: 1 }, { ttl: 60 });
    assert.deepEqual(await store.get(pk, 'a'), { v: 1 });
    clock.ms += 61_000;
    assert.equal(await store.get(pk, 'a'), null);
    assert.deepEqual(await store.query(pk), []);
    assert.equal(await store.put(pk, 'a', { v: 2 }, { ifAbsent: true }), true);
  });
}
