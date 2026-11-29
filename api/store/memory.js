// In-memory implementation of the key-value store (tests and the local dev server). api/store/dynamo.js is the real
// one; tests/store/contract.js is the contract both pass.
//
//   get(pk, sk)                         -> data | null
//   put(pk, sk, data, opts)             -> true, or false when a condition fails
//       opts.ifAbsent                   only when there is no item
//       opts.ifMatch {field, value}     only when the item exists and data[field] === value
//       opts.ttl                        seconds until the item disappears
//       opts.index {pk, sk}             also listed by queryIndex
//   delete(pk, sk)
//   query(pk, skPrefix, opts)           -> [{ sk, data }] ordered by sk
//   queryIndex(indexPk)                 -> [data] ordered by index sk
//   increment(pk, sk, ttl)              -> the new count (starting at 1)
export function createMemoryStore(now = Date.now) {
  const items = new Map(); // pk -> Map(sk -> {data, expires, index})
  const copy = (v) => (v === null || v === undefined ? v : structuredClone(v));
  const live = (item) => (item && (item.expires === undefined || item.expires > now() / 1000) ? item : null);
  const read = (pk, sk) => live(items.get(pk)?.get(sk));
  const write = (pk, sk, item) => {
    if (!items.has(pk)) items.set(pk, new Map());
    items.get(pk).set(sk, item);
  };
  const expiry = (ttl) => (ttl === undefined ? undefined : Math.floor(now() / 1000) + ttl);
  const byKey = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  return {
    async get(pk, sk) { return copy(read(pk, sk)?.data ?? null); },
    async put(pk, sk, data, { ifAbsent, ifMatch, ttl, index } = {}) {
      const old = read(pk, sk);
      if (ifAbsent && old) return false;
      if (ifMatch && (!old || old.data[ifMatch.field] !== ifMatch.value)) return false;
      write(pk, sk, { data: JSON.parse(JSON.stringify(data)), expires: expiry(ttl), index });
      return true;
    },
    async delete(pk, sk) { items.get(pk)?.delete(sk); },
    async query(pk, skPrefix = '') {
      return [...(items.get(pk) ?? [])]
        .filter(([sk, item]) => sk.startsWith(skPrefix) && live(item))
        .sort(([a], [b]) => byKey(a, b))
        .map(([sk, item]) => ({ sk, data: copy(item.data) }));
    },
    async queryIndex(indexPk) {
      const found = [];
      for (const bucket of items.values()) for (const item of bucket.values()) if (item.index?.pk === indexPk && live(item)) found.push(item);
      return found.sort((a, b) => byKey(a.index.sk, b.index.sk)).map((item) => copy(item.data));
    },
    async increment(pk, sk, ttl) {
      const count = (read(pk, sk)?.data.count ?? 0) + 1;
      write(pk, sk, { data: { count }, expires: expiry(ttl) });
      return count;
    },
  };
}
