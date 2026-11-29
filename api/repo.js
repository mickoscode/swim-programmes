// Everything the site stores, on top of the key-value store (api/store/memory.js).
//
//   pk U#<name>     sk U                  a user                          index USERS / <name>
//   pk SESS#<hash>  sk S                  an admin session (expires)
//   pk RATE#<key>   sk <window>           a rate counter (expires)
//   pk SITE         sk SETTINGS | ABOUT   site settings and the About page text
//   pk SLUG#<slug>  sk S                  club address -> club id (unique)
//   pk C#<id>       sk META               a club                          index CLUBS / <created>#<id>
//                   sk G#<group>          a swim group: its one active set and its schedule
//                   sk S#<set>            a set
//                   sk P#<set>#<prog>     a programme ("-" as the set: it belongs to none and swimmers never see it)
//                   sk R#<prog>#up|down   swimmers' thumbs for a programme (a count)
//                   sk R#<prog>#c#<time>… a swimmer's written review
//
// A set is active when its group points at it, so a group can never have two active sets. Clubs have one group today;
// programmes and sets carry a group id so that more can be added later. The club with id "demo" is the template every
// new club's first set and schedule are copied from: it has no address and is not listed.
import { LIMITS } from './lib/validate.js';
import { compareProgrammes } from './lib/schedule.js';
import { randomId } from './lib/passwords.js';
import { fail } from './http.js';

export const DEMO_ID = 'demo';
export const GROUP_ID = 'main';
export const NO_SET = '-';
export const DEFAULT_SCHEDULE = { mode: 'day' };
const pad = (n) => String(n).padStart(15, '0');

export function createRepo(store, now) {
  const clubKey = (id) => `C#${id}`;
  const programmeKey = (setId, id) => `P#${setId}#${id}`;
  const putUser = (u, opts = {}) => store.put(`U#${u.name}`, 'U', u, { ...opts, index: { pk: 'USERS', sk: u.name } });
  const clubIndex = (c) => (c.id === DEMO_ID ? undefined : { pk: 'CLUBS', sk: `${pad(c.createdAt)}#${c.id}` });
  const putClub = (club) => store.put(clubKey(club.id), 'META', club, { index: clubIndex(club) });
  const data = (rows) => rows.map((r) => r.data);

  const repo = {
    // ---- accounts, sessions, rate limits
    getUser: (name) => store.get(`U#${name}`, 'U'),
    // Every new account gets an id of its own: a name can be used again after deletion, a session must not carry over.
    createUser(u) {
      u.uid ??= randomId(16);
      return putUser(u, { ifAbsent: true });
    },
    putUser: (u) => putUser(u),
    // Saves only if nobody else changed the password meanwhile.
    updateUserIf: (u, sessionGen) => putUser(u, { ifMatch: { field: 'sessionGen', value: sessionGen } }),
    deleteUser: (name) => store.delete(`U#${name}`, 'U'),
    listUsers: () => store.queryIndex('USERS'),
    putSession: (hash, session, ttl) => store.put(`SESS#${hash}`, 'S', session, { ttl }),
    getSession: (hash) => store.get(`SESS#${hash}`, 'S'),
    deleteSession: (hash) => store.delete(`SESS#${hash}`, 'S'),
    bumpRate: (key, windowSec) => store.increment(`RATE#${key}`, String(Math.floor(now() / (windowSec * 1000))), windowSec * 2),
    async getRate(key, windowSec) {
      return (await store.get(`RATE#${key}`, String(Math.floor(now() / (windowSec * 1000)))))?.count ?? 0;
    },

    // ---- site
    async getSettings() {
      return { registrationOpen: true, suggestionsOpen: true, ...(await store.get('SITE', 'SETTINGS')) };
    },
    putSettings: (s) => store.put('SITE', 'SETTINGS', s),
    async getAbout() { return (await store.get('SITE', 'ABOUT'))?.text ?? ''; },
    putAbout: (text) => store.put('SITE', 'ABOUT', { text }),

    // ---- clubs
    getClub: (id) => store.get(clubKey(id), 'META'),
    async getClubBySlug(slug) {
      const ref = await store.get(`SLUG#${slug}`, 'S');
      return ref ? repo.getClub(ref.clubId) : null;
    },
    listClubs: () => store.queryIndex('CLUBS'),
    async listClubsByOwner(owner) { return (await repo.listClubs()).filter((c) => c.owner === owner); },
    putClub,
    // Claims the address first, so two clubs can never share one. -> the club, or null when the address is taken.
    async createClub({ slug, owner, name, tagline = '', description = '', timeZone }) {
      const id = randomId(10);
      if (!(await store.put(`SLUG#${slug}`, 'S', { clubId: id }, { ifAbsent: true }))) return null;
      const club = { id, slug, owner, name, tagline, description, timeZone, logo: null, status: 'active', createdAt: now() };
      await putClub(club);
      const group = { id: GROUP_ID, name: 'Main', activeSetId: null, schedule: { ...DEFAULT_SCHEDULE } };
      // The demo set, active, with the demo's schedule; and an empty suggestions set.
      const demo = await repo.getGroup(DEMO_ID);
      const demoSet = demo?.activeSetId ? await repo.getSet(DEMO_ID, demo.activeSetId) : null;
      if (demoSet) {
        const set = await repo.copySet(DEMO_ID, demoSet, id, demoSet.name);
        group.activeSetId = set.id;
        const { mode, weekdays } = demo.schedule;
        group.schedule = { mode, weekdays };
      }
      await repo.putGroup(id, group);
      await repo.createSet(id, { name: 'Suggestions', details: 'Programmes suggested by swimmers.', kind: 'suggestions' });
      return club;
    },
    async deleteClub(club) {
      for (const row of await store.query(clubKey(club.id))) if (row.sk !== 'META') await store.delete(clubKey(club.id), row.sk);
      if (club.slug) await store.delete(`SLUG#${club.slug}`, 'S');
      await store.delete(clubKey(club.id), 'META');
    },
    async ensureDemoClub(owner, timeZone) {
      if (await repo.getClub(DEMO_ID)) return false;
      await putClub({ id: DEMO_ID, slug: null, owner, name: 'Demo collection (copied to every new club)', tagline: '', description: '', timeZone, logo: null, status: 'active', createdAt: now() });
      await repo.putGroup(DEMO_ID, { id: GROUP_ID, name: 'Main', activeSetId: null, schedule: { ...DEFAULT_SCHEDULE } });
      return true;
    },

    // ---- groups
    getGroup: (clubId, groupId = GROUP_ID) => store.get(clubKey(clubId), `G#${groupId}`),
    putGroup: (clubId, group) => store.put(clubKey(clubId), `G#${group.id}`, group),

    // ---- sets
    async listSets(clubId, opts) { return data(await store.query(clubKey(clubId), 'S#', opts)); },
    getSet: (clubId, setId) => store.get(clubKey(clubId), `S#${setId}`),
    putSet: (clubId, set) => store.put(clubKey(clubId), `S#${set.id}`, set),
    async createSet(clubId, { name, details = '', kind = 'normal' }) {
      if ((await repo.listSets(clubId)).length >= LIMITS.setsPerClub) fail(409, 'set-limit');
      const set = { id: randomId(10), groupId: GROUP_ID, kind, name, details, createdAt: now(), modifiedAt: now() };
      await repo.putSet(clubId, set);
      return set;
    },
    async touchSet(clubId, setId) {
      const set = setId === NO_SET ? null : await repo.getSet(clubId, setId);
      if (set) await repo.putSet(clubId, { ...set, modifiedAt: now() });
    },
    async deleteSet(clubId, setId) {
      for (const p of await repo.listProgrammes(clubId, setId)) await repo.deleteProgramme(clubId, p);
      await store.delete(clubKey(clubId), `S#${setId}`);
    },
    async suggestionsSet(clubId) {
      return (await repo.listSets(clubId)).find((s) => s.kind === 'suggestions')
        ?? repo.createSet(clubId, { name: 'Suggestions', details: 'Programmes suggested by swimmers.', kind: 'suggestions' });
    },
    // A new, independent copy of a set and its programmes in another (or the same) club.
    async copySet(fromClubId, set, toClubId, name) {
      const source = await repo.listProgrammes(fromClubId, set.id);
      await repo.checkRoom(toClubId, source.length);
      const copy = await repo.createSet(toClubId, { name, details: set.details });
      for (const p of source) await repo.addProgramme(toClubId, copy.id, p);
      return copy;
    },

    // ---- programmes
    async listProgrammes(clubId, setId, opts) {
      return data(await store.query(clubKey(clubId), `P#${setId}#`, opts)).sort(compareProgrammes);
    },
    async listAllProgrammes(clubId, opts) { return data(await store.query(clubKey(clubId), 'P#', opts)); },
    getProgramme: (clubId, setId, id) => store.get(clubKey(clubId), programmeKey(setId, id)),
    // Room in the club (and optionally in one set) for more programmes.
    async checkRoom(clubId, adding, setId) {
      const all = await store.query(clubKey(clubId), 'P#');
      if (all.length + adding > LIMITS.programmesPerClub) fail(409, 'programme-limit');
      if (setId && setId !== NO_SET && all.filter((r) => r.sk.startsWith(`P#${setId}#`)).length + adding > LIMITS.programmesPerSet) fail(409, 'set-full');
    },
    // Copies only the programme's own fields; ids and times are always new.
    async addProgramme(clubId, setId, fields) {
      const { start, end, day, month, year, title, details, author, distance } = fields;
      const programme = { id: randomId(12), groupId: GROUP_ID, setId, start, end, day, month, year, title, details, author, distance, createdAt: now(), modifiedAt: now() };
      await store.put(clubKey(clubId), programmeKey(setId, programme.id), programme);
      return programme;
    },
    async saveProgramme(clubId, old, fields, setId = old.setId) {
      const programme = { ...old, ...fields, setId, modifiedAt: now() };
      await store.put(clubKey(clubId), programmeKey(setId, programme.id), programme);
      if (setId !== old.setId) await store.delete(clubKey(clubId), programmeKey(old.setId, old.id));
      return programme;
    },
    async deleteProgramme(clubId, p) {
      for (const row of await store.query(clubKey(clubId), `R#${p.id}#`)) await store.delete(clubKey(clubId), row.sk);
      await store.delete(clubKey(clubId), programmeKey(p.setId, p.id));
    },

    // ---- swimmers' reviews of a programme. They follow the programme when it moves, and go when it is deleted.
    // -> { up, down, comments: newest first }
    async getReviews(clubId, programmeId, opts) {
      const rows = await store.query(clubKey(clubId), `R#${programmeId}#`, opts);
      const count = (vote) => rows.find((r) => r.sk === `R#${programmeId}#${vote}`)?.data.count ?? 0;
      const prefix = `R#${programmeId}#c#`;
      // A comment's id is the end of its key, with a dash so that it fits in an address.
      const comments = rows.filter((r) => r.sk.startsWith(prefix)).map((r) => ({ ...r.data, id: r.sk.slice(prefix.length).replace('#', '-') })).reverse();
      return { up: count('up'), down: count('down'), comments };
    },
    addVote: (clubId, programmeId, vote) => store.increment(clubKey(clubId), `R#${programmeId}#${vote}`),
    deleteComment: (clubId, programmeId, id) => store.delete(clubKey(clubId), `R#${programmeId}#c#${id.replace('-', '#')}`),
    // Only the newest are kept, so one programme can never grow without end.
    async addComment(clubId, programmeId, review) {
      const prefix = `R#${programmeId}#c#`;
      await store.put(clubKey(clubId), `${prefix}${pad(now())}#${randomId(6)}`, { ...review, at: now() });
      const rows = await store.query(clubKey(clubId), prefix);
      for (const row of rows.slice(0, Math.max(0, rows.length - LIMITS.commentsKept))) await store.delete(clubKey(clubId), row.sk);
    },
  };
  return repo;
}
