// Creates a club (if needed) and loads parsed archive sets into it. Used by scripts/import-club.js and its tests.
import { hashPassword, randomToken } from '../../api/lib/passwords.js';
import { isAvailableSlug } from '../../api/lib/slug.js';
import { clubFields, programmeFields, SCHEDULE_MODES, setFields, weekdayList } from '../../api/lib/validate.js';

export function authorFor(authors, year) {
  return authors.find((a) => year >= a.from && year <= a.to)?.author ?? '';
}

// Checks everything before anything is written. archives: [{ year, tagline, programmes }]
export function planImport(config, archives) {
  if (!isAvailableSlug(config.club?.slug)) throw new Error('club.slug is not a usable address');
  const club = clubFields(config.club);
  if (config.weekdays !== undefined) weekdayList(config.weekdays);
  if (!SCHEDULE_MODES.includes(config.schedule ?? 'day')) throw new Error('schedule must be day, exact or random');
  const sets = [...archives].sort((a, b) => a.year - b.year).map((a) => ({
    year: a.year,
    ...setFields({ name: `${a.year} ${a.tagline}`.slice(0, 100) }),
    programmes: a.programmes.map((p) => programmeFields({
      ...p, title: p.title.slice(0, 120), month: '*', year: '*', start: config.start, end: config.end, author: authorFor(config.authors ?? [], a.year),
    })),
  }));
  if (config.activeYear && !sets.some((s) => s.year === config.activeYear)) throw new Error(`activeYear ${config.activeYear} has no file`);
  return { club: { ...club, slug: config.club.slug }, sets };
}

// Safe to run again: an existing set of the same name is left alone unless `replace` is set.
export async function runImport(repo, config, plan, { replace = false, log = () => {} } = {}) {
  const owner = config.owner;
  if (!(await repo.getUser(owner))) {
    // Nobody knows this password: the site admin sets one with "Reset password" and passes it on.
    await repo.createUser({
      name: owner, role: 'club-admin', status: 'active', maxClubs: 1, sessionGen: 0, recovery: [], notices: [],
      passwordHash: await hashPassword(randomToken()), createdAt: Date.now(),
    });
    log(`Created the account "${owner}" (set its password from Site admin > Reset password).`);
  }
  let club = await repo.getClubBySlug(plan.club.slug);
  const isNew = !club;
  if (isNew) {
    club = await repo.createClub({ ...plan.club, owner });
    log(`Created the club /${club.slug}/.`);
  }

  const ids = new Map();
  for (const wanted of plan.sets) {
    const existing = (await repo.listSets(club.id)).find((s) => s.name === wanted.name);
    const stored = existing ? (await repo.listProgrammes(club.id, existing.id)).length : 0;
    // A run that stopped half way leaves a short set: it is completed by loading it again.
    if (existing && !replace && stored >= wanted.programmes.length) {
      log(`Kept "${wanted.name}" (already there).`);
      ids.set(wanted.year, existing.id);
      continue;
    }
    const set = await repo.createSet(club.id, { name: wanted.name });
    for (const programme of wanted.programmes) await repo.addProgramme(club.id, set.id, programme);
    ids.set(wanted.year, set.id);
    if (existing) {
      const group = await repo.getGroup(club.id);
      if (group.activeSetId === existing.id) await repo.putGroup(club.id, { ...group, activeSetId: set.id });
      await repo.deleteSet(club.id, existing.id);
    }
    log(`${existing ? 'Replaced' : 'Imported'} "${wanted.name}": ${wanted.programmes.length} programmes.`);
  }

  // The active set and schedule are chosen only for a new club: afterwards they belong to the club admin.
  if (isNew && config.activeYear) {
    const group = await repo.getGroup(club.id);
    await repo.putGroup(club.id, { ...group, activeSetId: ids.get(config.activeYear), schedule: { mode: config.schedule ?? 'day', weekdays: config.weekdays && weekdayList(config.weekdays) } });
    log(`Active collection: ${config.activeYear}.`);
  }
  if (config.about && (replace || !(await repo.getAbout()))) {
    await repo.putAbout(config.about);
    log('Saved the About page.');
  }
  return club;
}
