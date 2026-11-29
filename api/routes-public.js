// What anyone may read, and the one thing anyone may write (a programme suggestion). Everything under /api/public/
// is cached by CloudFront for a few seconds and is the same for every viewer: never put anything personal there.
import { clientKey, limit, loadPublicClub } from './context.js';
import { fail, json } from './http.js';
import { compareSets, nextSwim } from './lib/schedule.js';
import { localDateTime } from './lib/time.js';
import { LIMITS, programmeFields, text } from './lib/validate.js';
import { NO_SET } from './repo.js';

const CACHE_SECONDS = 10;
const EVENTUAL = { consistent: false };

export const publicProgramme = (p) => ({
  id: p.id, title: p.title, details: p.details, author: p.author, distance: p.distance,
  start: p.start, end: p.end, day: p.day, month: p.month, year: p.year,
});
// The time zone is never sent to swimmers.
export const publicClub = (c) => ({ slug: c.slug, name: c.name, tagline: c.tagline, description: c.description, logo: c.logo });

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

  router.get('/api/public/clubs/:slug/next', async (req) => {
    const club = await loadPublicClub(ctx, req.params.slug);
    const group = await repo.getGroup(club.id);
    const programmes = group?.activeSetId ? await repo.listProgrammes(club.id, group.activeSetId, EVENTUAL) : [];
    const result = nextSwim(programmes, group?.schedule ?? { mode: 'day' }, localDateTime(ctx.now(), club.timeZone), `${club.id}|${group?.id}`);
    const show = (swim) => swim && { date: swim.date, programme: publicProgramme(swim.programme) };
    return reply({ club: publicClub(club), state: result.state, next: show(result.next), current: show(result.current) });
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
