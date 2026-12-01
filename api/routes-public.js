// What anyone may read, and what anyone may write (programme suggestions and reviews). Everything under /api/public/
// is cached by CloudFront for a few seconds and is the same for every viewer: never put anything personal there.
import { clientKey, limit, loadPublicClub } from './context.js';
import { fail, json } from './http.js';
import { compareSets, neighbours, nextSwim } from './lib/schedule.js';
import { addDays, isRealDate, localDateTime } from './lib/time.js';
import { LIMITS, programmeFields, reviewFields, text } from './lib/validate.js';
import { NO_SET } from './repo.js';

const CACHE_SECONDS = 10;
const BROWSE_DAYS = 400; // how far either side of today the arrows go
const EVENTUAL = { consistent: false };

export const publicProgramme = (p) => ({
  id: p.id, title: p.title, details: p.details, author: p.author, distance: p.distance,
  start: p.start, end: p.end, day: p.day, month: p.month, year: p.year,
});
// The time zone is never sent to swimmers.
export const publicClub = (c) => ({ slug: c.slug, name: c.name, tagline: c.tagline, description: c.description, logo: c.logo });

// The web app manifest of a club: what a phone needs to install its pages as an app, opening on the next swim.
export function appManifest(c) {
  const { small, large } = c.icon ?? { small: '/img/app-192.png', large: '/img/app-512.png' };
  // Each picture keeps its subject inside the middle circle, so it serves both as it is and cut to a shape.
  const icons = [[small, '192x192'], [large, '512x512']].flatMap(([src, sizes]) => ['any', 'maskable'].map((purpose) => ({ src, sizes, type: 'image/png', purpose })));
  return {
    id: `/${c.slug}/`, name: c.name, short_name: c.name, start_url: `/${c.slug}/next/`, scope: `/${c.slug}/`,
    display: 'standalone', background_color: '#ffffff', theme_color: '#0d0d0d', icons,
  };
}

// Dates are the club's; the time zone itself is not sent.
// Comment ids are for the club's admin only (routes-admin.js).
export const publicReviews = (club, r, { ids = false } = {}) => ({
  up: r.up, down: r.down,
  comments: r.comments.map((c) => ({ ...(ids ? { id: c.id } : {}), name: c.name, comment: c.comment, date: localDateTime(c.at, club.timeZone).date })),
});

export function publicRoutes(router, ctx) {
  const { repo } = ctx;
  const reply = (body) => json(200, body, { cache: CACHE_SECONDS });

  router.get('/api/public/site', async () => {
    const [about, settings] = await Promise.all([repo.getAbout(), repo.getSettings()]);
    return reply({ about, suggestionsOpen: settings.suggestionsOpen, registrationOpen: settings.registrationOpen });
  });

  // Oldest first.
  router.get('/api/public/clubs', async () => {
    const clubs = (await repo.listClubs()).filter((c) => c.status === 'active');
    return reply({ clubs: clubs.map((c) => ({ slug: c.slug, name: c.name, tagline: c.tagline, logo: c.logo })) });
  });

  router.get('/api/public/clubs/:slug', async (req) => reply({ club: publicClub(await loadPublicClub(ctx, req.params.slug)) }));

  router.get('/api/public/clubs/:slug/manifest', async (req) => {
    const res = reply(appManifest(await loadPublicClub(ctx, req.params.slug)));
    res.headers['content-type'] = 'application/manifest+json; charset=utf-8';
    return res;
  });

  // What the next swim page needs: the club, its active programmes and schedule, and the time there.
  async function schedule(slug) {
    const club = await loadPublicClub(ctx, slug);
    const group = await repo.getGroup(club.id);
    const programmes = group?.activeSetId ? await repo.listProgrammes(club.id, group.activeSetId, EVENTUAL) : [];
    const now = localDateTime(ctx.now(), club.timeZone);
    const rules = group?.schedule ?? { mode: 'day' };
    const result = nextSwim(programmes, rules, now, `${club.id}|${group?.id}`);
    return { club, programmes, rules, now, result };
  }
  // A swim as shown: its programme and reviews, and where the arrows lead (null where there is nothing to step to).
  async function showSwim({ club, programmes, rules, now }, swim, { steps = false } = {}) {
    if (!swim) return swim;
    const view = { date: swim.date, programme: publicProgramme(swim.programme), reviews: publicReviews(club, await repo.getReviews(club.id, swim.programme.id, EVENTUAL)) };
    if (!steps) return view;
    const around = swim.date ? neighbours(programmes, rules, swim.date, swim.programme.id) : null;
    const [from, to] = [addDays(now.date, -BROWSE_DAYS), addDays(now.date, BROWSE_DAYS)];
    const link = (s) => (s && s.date >= from && s.date <= to ? { date: s.date, id: s.programme.id } : null);
    return { ...view, earlier: link(around?.earlier), later: link(around?.later) };
  }

  router.get('/api/public/clubs/:slug/next', async (req) => {
    const s = await schedule(req.params.slug);
    const [next, current] = await Promise.all([showSwim(s, s.result.next, { steps: true }), showSwim(s, s.result.current)]);
    return reply({ club: publicClub(s.club), state: s.result.state, next, current });
  });

  // One swim of the schedule, reached with the arrows. The date and programme are in the path (not the query) so that
  // each is cached separately.
  router.get('/api/public/clubs/:slug/swims/:date/:programme', async (req) => {
    const s = await schedule(req.params.slug);
    const { date, programme: id } = req.params;
    const inRange = isRealDate(date) && date >= addDays(s.now.date, -BROWSE_DAYS) && date <= addDays(s.now.date, BROWSE_DAYS);
    const programme = inRange ? s.programmes.find((p) => p.id === id) : null;
    if (!programme || !neighbours(s.programmes, s.rules, date, id)) fail(400, 'no-swim');
    const isNext = s.result.next?.date === date && s.result.next.programme.id === id;
    const started = date < s.now.date || (date === s.now.date && programme.start <= s.now.time);
    const ended = date < s.now.date || (date === s.now.date && programme.end <= s.now.time);
    let when = isNext ? 'next' : 'later';
    if (started) when = ended ? 'past' : 'now';
    return reply({
      club: publicClub(s.club), when, otherYear: date.slice(0, 4) !== s.now.date.slice(0, 4),
      swim: await showSwim(s, { date, programme }, { steps: true }),
    });
  });

  // ---- reviews, just for fun: no account needed. Only programmes of the active collection can be reviewed.
  async function reviewable(req) {
    const club = await loadPublicClub(ctx, req.params.slug);
    const group = await repo.getGroup(club.id);
    const id = req.params.programme;
    const programme = group?.activeSetId && /^[a-z0-9]{12}$/.test(id) ? await repo.getProgramme(club.id, group.activeSetId, id) : null;
    return { club, programme: programme ?? fail(400, 'no-programme') };
  }
  const reviewsOf = async (club, programme) => json(200, { reviews: publicReviews(club, await repo.getReviews(club.id, programme.id)) });

  router.post('/api/clubs/:slug/programmes/:programme/vote', async (req) => {
    const vote = req.body?.vote;
    if (!['up', 'down'].includes(vote)) fail(400, 'invalid-request');
    const { club, programme } = await reviewable(req);
    // Generous per address, as a whole squad may share the pool's connection.
    await limit(ctx, `vote#${clientKey(req)}#${programme.id}`, 86_400, 15);
    await limit(ctx, `vote#${clientKey(req)}`, 3600, 60);
    await limit(ctx, `vote-club#${club.id}`, 86_400, 500);
    await repo.addVote(club.id, programme.id, vote);
    return reviewsOf(club, programme);
  });

  router.post('/api/clubs/:slug/programmes/:programme/comments', async (req) => {
    const { club, programme } = await reviewable(req);
    // The same hidden field as the suggestion form: only robots fill it in.
    if (req.body?.website) return reviewsOf(club, programme);
    const review = reviewFields(req.body);
    await limit(ctx, `comment#${clientKey(req)}`, 3600, 8);
    await limit(ctx, `comment-club#${club.id}`, 86_400, 60);
    await repo.addComment(club.id, programme.id, review);
    return reviewsOf(club, programme);
  });

  // The sets, active first. Programmes are fetched a set at a time, when it is opened.
  router.get('/api/public/clubs/:slug/archive', async (req) => {
    const club = await loadPublicClub(ctx, req.params.slug);
    const [group, sets, programmes] = await Promise.all([repo.getGroup(club.id), repo.listSets(club.id, EVENTUAL), repo.listAllProgrammes(club.id, EVENTUAL)]);
    const view = sets.map((s) => ({
      id: s.id, name: s.name, details: s.details, kind: s.kind, createdAt: s.createdAt, modifiedAt: s.modifiedAt,
      active: s.id === group?.activeSetId, count: programmes.filter((p) => p.setId === s.id).length,
    })).sort(compareSets);
    return reply({ club: publicClub(club), sets: view });
  });

  router.get('/api/public/clubs/:slug/sets/:set', async (req) => {
    const club = await loadPublicClub(ctx, req.params.slug);
    const set = /^[a-z0-9]{10}$/.test(req.params.set) ? await repo.getSet(club.id, req.params.set) : null;
    if (!set) fail(400, 'no-set');
    const programmes = await repo.listProgrammes(club.id, set.id, EVENTUAL);
    return reply({ set: { id: set.id, name: set.name, details: set.details }, programmes: programmes.map(publicProgramme) });
  });

  router.get('/api/public/clubs/:slug/suggestions', async (req) => {
    const club = await loadPublicClub(ctx, req.params.slug);
    const set = (await repo.listSets(club.id, EVENTUAL)).find((s) => s.kind === 'suggestions');
    const programmes = set ? await repo.listProgrammes(club.id, set.id, EVENTUAL) : [];
    const settings = await repo.getSettings();
    return reply({ club: publicClub(club), open: settings.suggestionsOpen, programmes: programmes.sort((a, b) => b.createdAt - a.createdAt).map(publicProgramme) });
  });

  router.post('/api/clubs/:slug/suggest', async (req) => {
    const club = await loadPublicClub(ctx, req.params.slug);
    if (!(await repo.getSettings()).suggestionsOpen) fail(409, 'suggestions-closed');
    const input = req.body ?? {};
    // A field no person sees. Anything in it means a form-filling robot: pretend all is well.
    if (input.website) return json(200, { ok: true });
    const author = text(input.author, LIMITS.author, { required: true, code: 'invalid-author' });
    const set = await repo.suggestionsSet(club.id);
    const existing = await repo.listProgrammes(club.id, set.id);
    if (existing.length >= LIMITS.suggestions) fail(409, 'suggestions-full');
    // The swimmer writes the programme; the admin decides when it is swum. Times start as the active set's.
    const group = await repo.getGroup(club.id);
    const model = group?.activeSetId && group.activeSetId !== NO_SET ? (await repo.listProgrammes(club.id, group.activeSetId))[0] : null;
    const day = Math.min(99, existing.reduce((max, p) => (p.day === '*' ? max : Math.max(max, p.day)), 0) + 1);
    const fields = programmeFields({
      title: input.title, details: input.details, distance: input.distance, author,
      start: model?.start ?? '06:00', end: model?.end ?? '07:00', day,
    });
    await limit(ctx, `suggest#${clientKey(req)}`, 3600, 5);
    await limit(ctx, `suggest-club#${club.id}`, 86_400, 30);
    await repo.checkRoom(club.id, 1, set.id);
    await repo.addProgramme(club.id, set.id, fields);
    await repo.touchSet(club.id, set.id);
    return json(200, { ok: true });
  });
}
