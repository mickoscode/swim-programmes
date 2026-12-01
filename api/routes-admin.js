// Club admins (and the site admin) managing clubs, sets, programmes, schedules, and cloning.
import { limit, loadManagedClub, requireUser } from './context.js';
import { publicReviews } from './routes-public.js';
import { fail, json } from './http.js';
import { randomId } from './lib/passwords.js';
import { ALL_WEEKDAYS, compareSets, nextSwim, reroll } from './lib/schedule.js';
import { isAvailableSlug } from './lib/slug.js';
import { localDateTime } from './lib/time.js';
import { APP_ICONS, appIcon, clubFields, LIMITS, logoImage, programmeFields, SCHEDULE_MODES, setFields, weekdayList } from './lib/validate.js';
import { DEMO_ID, NO_SET } from './repo.js';

const SEARCH_RESULTS = 40;

export async function deleteClubAndFiles({ repo, assets }, club) {
  await assets.deletePrefix(`assets/${club.id}/`);
  await repo.deleteClub(club);
}

const clubView = (c) => ({
  id: c.id, slug: c.slug, owner: c.owner, name: c.name, tagline: c.tagline, description: c.description,
  timeZone: c.timeZone, logo: c.logo, icon: c.icon ?? null, status: c.status, createdAt: c.createdAt, demo: c.id === DEMO_ID,
});

export function adminRoutes(router, ctx) {
  const { repo, assets } = ctx;

  // Every route about one club goes through here: signed in, allowed, and not hammering.
  const club = (handler) => async (req) => {
    const user = await requireUser(ctx, req);
    const found = await loadManagedClub(ctx, user, req.params.club);
    if (req.method !== 'GET') await limit(ctx, `write#${user.name}`, 3600, user.role === 'site-admin' ? 5000 : 1000);
    return handler(req, found, user);
  };
  const loadSet = async (clubId, setId) => (/^[a-z0-9]{10}$/.test(setId) && (await repo.getSet(clubId, setId))) || fail(400, 'no-set');
  // A real set, or "-" for programmes that belong to none.
  const checkSetId = async (clubId, setId) => (setId === NO_SET ? NO_SET : (await loadSet(clubId, setId)).id);
  const loadProgramme = async (clubId, setId, id) => (/^[a-z0-9]{12}$/.test(id) && (await repo.getProgramme(clubId, await checkSetId(clubId, setId), id))) || fail(400, 'no-programme');

  const removeIcons = async (icon) => { if (icon) await Promise.all([icon.small, icon.large].map((path) => assets.delete(path.slice(1)))); };

  async function overview(c) {
    const [group, sets, programmes] = await Promise.all([repo.getGroup(c.id), repo.listSets(c.id), repo.listAllProgrammes(c.id)]);
    const count = (id) => programmes.filter((p) => p.setId === id).length;
    return {
      club: clubView(c),
      group: { id: group.id, name: group.name, activeSetId: group.activeSetId, schedule: { mode: group.schedule.mode, weekdays: group.schedule.weekdays ?? ALL_WEEKDAYS } },
      sets: sets.map((s) => ({ ...s, active: s.id === group.activeSetId, count: count(s.id) })).sort(compareSets),
      unfiled: count(NO_SET),
      now: localDateTime(ctx.now(), c.timeZone),
      next: nextSummary(c, group, programmes.filter((p) => p.setId === group.activeSetId)),
    };
  }
  function nextSummary(c, group, programmes) {
    const r = nextSwim(programmes, group.schedule, localDateTime(ctx.now(), c.timeZone), `${c.id}|${group.id}`);
    return { state: r.state, date: r.next?.date ?? null, title: r.next?.programme.title ?? null, start: r.next?.programme.start ?? null };
  }

  router.get('/api/admin/clubs', async (req) => {
    const user = await requireUser(ctx, req);
    return json(200, { clubs: (await repo.listClubsByOwner(user.name)).map(clubView), maxClubs: user.maxClubs });
  });

  router.post('/api/admin/clubs', async (req) => {
    const user = await requireUser(ctx, req);
    const slug = typeof req.body?.slug === 'string' ? req.body.slug.trim().toLowerCase() : '';
    if (!isAvailableSlug(slug)) fail(400, 'invalid-slug');
    const fields = clubFields(req.body);
    await limit(ctx, `club#${user.name}`, 3600, user.role === 'site-admin' ? 100 : 5);
    if (user.role !== 'site-admin' && (await repo.listClubsByOwner(user.name)).length >= user.maxClubs) fail(409, 'club-limit');
    const created = await repo.createClub({ ...fields, slug, owner: user.name });
    if (!created) fail(409, 'slug-taken');
    return json(200, { club: clubView(created) });
  });

  router.get('/api/admin/clubs/:club', club(async (req, c) => json(200, await overview(c))));

  router.patch('/api/admin/clubs/:club', club(async (req, c) => {
    const updated = { ...c, ...clubFields({ ...c, ...req.body }) };
    await repo.putClub(updated);
    return json(200, { club: clubView(updated) });
  }));

  router.delete('/api/admin/clubs/:club', club(async (req, c) => {
    if (c.id === DEMO_ID || req.body?.confirm !== c.slug) fail(400, 'invalid-request');
    await deleteClubAndFiles(ctx, c);
    return json(200, { ok: true });
  }));

  router.put('/api/admin/clubs/:club/logo', club(async (req, c, user) => {
    const image = logoImage(req.body?.data);
    await limit(ctx, `logo#${user.name}`, 3600, 20);
    // A new name each time, so no cache can show the old picture.
    const key = `assets/${c.id}/${randomId(12)}.${image.ext}`;
    await assets.put(key, image.bytes, image.type);
    // An app icon made from the old logo goes with it; one chosen separately stays.
    const icon = c.icon?.custom ? c.icon : null;
    await repo.putClub({ ...c, logo: `/${key}`, icon });
    if (c.logo) await assets.delete(c.logo.slice(1));
    if (!icon) await removeIcons(c.icon);
    return json(200, { logo: `/${key}` });
  }));

  router.delete('/api/admin/clubs/:club/logo', club(async (req, c) => {
    const icon = c.icon?.custom ? c.icon : null;
    await repo.putClub({ ...c, logo: null, icon });
    if (c.logo) await assets.delete(c.logo.slice(1));
    if (!icon) await removeIcons(c.icon);
    return json(200, { ok: true });
  }));

  // The icon of the installed app, in both sizes. The browser draws them, from the logo or (custom) from a picture
  // chosen for the purpose.
  router.put('/api/admin/clubs/:club/icon', club(async (req, c, user) => {
    const images = Object.entries(APP_ICONS).map(([name, rules]) => [name, appIcon(req.body?.[name], rules)]);
    await limit(ctx, `icon#${user.name}`, 3600, 40);
    const icon = { custom: req.body.custom === true };
    for (const [name, image] of images) {
      const key = `assets/${c.id}/${randomId(12)}.${image.ext}`;
      await assets.put(key, image.bytes, image.type);
      icon[name] = `/${key}`;
    }
    await repo.putClub({ ...c, icon });
    await removeIcons(c.icon);
    return json(200, { icon });
  }));

  router.delete('/api/admin/clubs/:club/icon', club(async (req, c) => {
    await repo.putClub({ ...c, icon: null });
    await removeIcons(c.icon);
    return json(200, { ok: true });
  }));

  // ---- sets
  router.post('/api/admin/clubs/:club/sets', club(async (req, c) => json(200, { set: await repo.createSet(c.id, setFields(req.body)) })));

  router.get('/api/admin/clubs/:club/sets/:set', club(async (req, c) => {
    const set = req.params.set === NO_SET ? { id: NO_SET, name: 'Not in a collection', details: '', kind: 'none' } : await loadSet(c.id, req.params.set);
    const group = await repo.getGroup(c.id);
    return json(200, { set: { ...set, active: set.id === group.activeSetId }, programmes: await repo.listProgrammes(c.id, set.id) });
  }));

  router.patch('/api/admin/clubs/:club/sets/:set', club(async (req, c) => {
    const set = await loadSet(c.id, req.params.set);
    const updated = { ...set, ...setFields({ ...set, ...req.body }), modifiedAt: ctx.now() };
    await repo.putSet(c.id, updated);
    return json(200, { set: updated });
  }));

  // The active set cannot be deleted. keepProgrammes moves them out of any set instead of deleting them.
  router.delete('/api/admin/clubs/:club/sets/:set', club(async (req, c) => {
    const set = await loadSet(c.id, req.params.set);
    if ((await repo.getGroup(c.id)).activeSetId === set.id) fail(409, 'set-active');
    if (req.body?.keepProgrammes === true) {
      for (const p of await repo.listProgrammes(c.id, set.id)) await repo.saveProgramme(c.id, p, {}, NO_SET);
    }
    await repo.deleteSet(c.id, set.id);
    return json(200, { ok: true });
  }));

  // ---- programmes
  router.post('/api/admin/clubs/:club/sets/:set/programmes', club(async (req, c) => {
    const setId = await checkSetId(c.id, req.params.set);
    const fields = programmeFields(req.body);
    await repo.checkRoom(c.id, 1, setId);
    const programme = await repo.addProgramme(c.id, setId, fields);
    await repo.touchSet(c.id, setId);
    return json(200, { programme });
  }));

  // Saves a programme; "setId" in the body moves it to another set (or "-" for none).
  router.put('/api/admin/clubs/:club/sets/:set/programmes/:programme', club(async (req, c) => {
    const old = await loadProgramme(c.id, req.params.set, req.params.programme);
    const fields = programmeFields(req.body);
    const setId = req.body.setId === undefined ? old.setId : await checkSetId(c.id, String(req.body.setId));
    if (setId !== old.setId && setId !== NO_SET && (await repo.listProgrammes(c.id, setId)).length >= LIMITS.programmesPerSet) fail(409, 'set-full');
    const programme = await repo.saveProgramme(c.id, old, fields, setId);
    await repo.touchSet(c.id, old.setId);
    if (setId !== old.setId) await repo.touchSet(c.id, setId);
    return json(200, { programme });
  }));

  router.delete('/api/admin/clubs/:club/sets/:set/programmes/:programme', club(async (req, c) => {
    const programme = await loadProgramme(c.id, req.params.set, req.params.programme);
    await repo.deleteProgramme(c.id, programme);
    await repo.touchSet(c.id, programme.setId);
    return json(200, { ok: true });
  }));

  // ---- swimmers' reviews: the club's admin sees them with ids, and can remove a written one
  async function managedReviews(c, programmeId) {
    if (!/^[a-z0-9]{12}$/.test(programmeId)) fail(400, 'no-programme');
    return json(200, { reviews: publicReviews(c, await repo.getReviews(c.id, programmeId), { ids: true }) });
  }

  router.get('/api/admin/clubs/:club/reviews/:programme', club((req, c) => managedReviews(c, req.params.programme)));

  router.delete('/api/admin/clubs/:club/reviews/:programme/:review', club(async (req, c) => {
    const { programme, review } = req.params;
    if (!/^[a-z0-9]{12}$/.test(programme) || !/^\d{15}-[a-z0-9]{6}$/.test(review)) fail(400, 'invalid-request');
    await repo.deleteComment(c.id, programme, review);
    return managedReviews(c, programme);
  }));

  // ---- which set is active, and how programmes are scheduled
  router.put('/api/admin/clubs/:club/active', club(async (req, c) => {
    const set = await loadSet(c.id, String(req.body?.setId));
    const group = await repo.getGroup(c.id);
    // A random pick belongs to the old set.
    await repo.putGroup(c.id, { ...group, activeSetId: set.id, schedule: { ...group.schedule, override: undefined } });
    return json(200, await overview(c));
  }));

  router.put('/api/admin/clubs/:club/schedule', club(async (req, c) => {
    const mode = req.body?.mode;
    if (!SCHEDULE_MODES.includes(mode)) fail(400, 'invalid-request');
    const group = await repo.getGroup(c.id);
    // The swim days are kept while another mode is in use. Leaving them out keeps them as they are.
    const weekdays = req.body.weekdays === undefined ? group.schedule.weekdays : weekdayList(req.body.weekdays);
    await repo.putGroup(c.id, { ...group, schedule: { mode, weekdays } });
    return json(200, await overview(c));
  }));

  router.post('/api/admin/clubs/:club/schedule/reroll', club(async (req, c) => {
    const group = await repo.getGroup(c.id);
    if (group.schedule.mode !== 'random' || !group.activeSetId) fail(409, 'not-random');
    const programmes = await repo.listProgrammes(c.id, group.activeSetId);
    const override = reroll(programmes, group.schedule, localDateTime(ctx.now(), c.timeZone), `${c.id}|${group.id}`);
    if (!override) fail(409, 'no-other-programme');
    await repo.putGroup(c.id, { ...group, schedule: { ...group.schedule, override } });
    return json(200, await overview(c));
  }));

  // ---- cloning, from this club or any other public one
  async function cloneSource(user, fromClubId) {
    const source = /^[a-z0-9]{4,12}$/.test(fromClubId) ? await repo.getClub(fromClubId) : null;
    const mine = source && (user.role === 'site-admin' || source.owner === user.name);
    // The demo set may be copied by anyone; a hidden club only by those who manage it.
    return source && (mine || source.id === DEMO_ID || source.status === 'active') ? source : fail(400, 'no-club');
  }

  router.post('/api/admin/clubs/:club/clone-set', club(async (req, c, user) => {
    const { fromClubId, setId, name } = req.body ?? {};
    const source = await cloneSource(user, String(fromClubId));
    const set = await loadSet(source.id, String(setId));
    await limit(ctx, `clone#${user.name}`, 3600, user.role === 'site-admin' ? 500 : 40);
    const fields = setFields({ name: name || `${set.name} (copy)`.slice(0, 100), details: set.details });
    return json(200, { set: await repo.copySet(source.id, set, c.id, fields.name) });
  }));

  router.post('/api/admin/clubs/:club/clone-programme', club(async (req, c, user) => {
    const { fromClubId, fromSetId, programmeId, toSetId } = req.body ?? {};
    const source = await cloneSource(user, String(fromClubId));
    // Programmes outside a set are private to the club.
    if (fromSetId === NO_SET && source.id !== c.id) fail(400, 'no-programme');
    const programme = await loadProgramme(source.id, String(fromSetId), String(programmeId));
    const target = await checkSetId(c.id, String(toSetId));
    await limit(ctx, `clone#${user.name}`, 3600, user.role === 'site-admin' ? 500 : 200);
    await repo.checkRoom(c.id, 1, target);
    const copy = await repo.addProgramme(c.id, target, programme);
    await repo.touchSet(c.id, target);
    return json(200, { programme: copy });
  }));

  // Every club for the clone dialog (id and name only), marking those the caller may manage.
  router.get('/api/admin/directory', async (req) => {
    const user = await requireUser(ctx, req);
    const clubs = (await repo.listClubs()).filter((c) => c.status === 'active' || c.owner === user.name || user.role === 'site-admin');
    return json(200, { clubs: clubs.map((c) => ({ id: c.id, slug: c.slug, name: c.name, managed: user.role === 'site-admin' || c.owner === user.name })) });
  });

  // Searches the sets and programmes of every public club (words must all appear, in any of the fields).
  router.get('/api/admin/search', async (req) => {
    const user = await requireUser(ctx, req);
    const words = String(req.query.q ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
    if (!words.length || words.join('').length < 2 || words.join(' ').length > 60) fail(400, 'invalid-search');
    await limit(ctx, `search#${user.name}`, 600, 60);
    const hit = (...fields) => { const all = fields.join(' ').toLowerCase(); return words.every((w) => all.includes(w)); };
    const sets = [];
    const programmes = [];
    let more = false;
    for (const c of (await repo.listClubs()).filter((x) => x.status === 'active')) {
      if (sets.length >= SEARCH_RESULTS && programmes.length >= SEARCH_RESULTS) { more = true; break; }
      const clubSets = await repo.listSets(c.id, { consistent: false });
      const names = new Map(clubSets.map((s) => [s.id, s.name]));
      for (const s of clubSets) if (hit(c.name, s.name, s.details)) sets.push({ clubId: c.id, clubName: c.name, id: s.id, name: s.name });
      for (const p of await repo.listAllProgrammes(c.id, { consistent: false })) {
        if (!names.has(p.setId) || !hit(c.name, names.get(p.setId), p.title, p.author, p.details)) continue;
        programmes.push({ clubId: c.id, clubName: c.name, setId: p.setId, setName: names.get(p.setId), id: p.id, title: p.title, author: p.author, details: p.details });
      }
    }
    more ||= sets.length > SEARCH_RESULTS || programmes.length > SEARCH_RESULTS;
    return json(200, { sets: sets.slice(0, SEARCH_RESULTS), programmes: programmes.slice(0, SEARCH_RESULTS), more });
  });
}
