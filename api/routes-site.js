// The site admin: users, clubs, site settings and the About page. Everything here needs the site-admin role. The demo
// set is edited with the ordinary club routes (club id "demo").
import { requireSiteAdmin } from './context.js';
import { fail, json } from './http.js';
import { hashPassword, temporaryPassword } from './lib/passwords.js';
import { text } from './lib/validate.js';
import { deleteClubAndFiles } from './routes-admin.js';
import { addNotice } from './routes-auth.js';
import { DEMO_ID } from './repo.js';

export function siteRoutes(router, ctx) {
  const { repo } = ctx;
  const userView = (u, clubs) => ({
    name: u.name, role: u.role, status: u.status, maxClubs: u.maxClubs, createdAt: u.createdAt,
    clubs: clubs.filter((c) => c.owner === u.name).map((c) => ({ id: c.id, name: c.name })),
  });
  const loadUser = async (req) => {
    await requireSiteAdmin(ctx, req);
    return (await repo.getUser(req.params.name)) ?? fail(400, 'no-user');
  };

  router.get('/api/site/users', async (req) => {
    await requireSiteAdmin(ctx, req);
    const [users, clubs] = await Promise.all([repo.listUsers(), repo.listClubs()]);
    return json(200, { users: users.map((u) => userView(u, clubs)) });
  });

  router.patch('/api/site/users/:name', async (req) => {
    const user = await loadUser(req);
    const { status, maxClubs } = req.body ?? {};
    const next = { ...user };
    if (status !== undefined) {
      if (!['active', 'suspended'].includes(status) || user.role === 'site-admin') fail(400, 'invalid-request');
      next.status = status;
    }
    if (maxClubs !== undefined) {
      if (!Number.isInteger(maxClubs) || maxClubs < 0 || maxClubs > 100) fail(400, 'invalid-request');
      next.maxClubs = maxClubs;
    }
    await repo.putUser(next);
    return json(200, { user: userView(next, await repo.listClubs()) });
  });

  // Sets a new temporary password (shown once) and ends the user's sessions.
  router.post('/api/site/users/:name/reset-password', async (req) => {
    const user = await loadUser(req);
    if (user.role === 'site-admin') fail(400, 'invalid-request'); // changed on the account page, or with the script
    const password = temporaryPassword();
    // The owner is told on their next visit, so a reset can never go unnoticed.
    await repo.putUser({ ...user, passwordHash: await hashPassword(password), sessionGen: (user.sessionGen ?? 0) + 1, notices: addNotice(user, 'admin-reset', ctx.now()) });
    return json(200, { password });
  });

  router.delete('/api/site/users/:name', async (req) => {
    const user = await loadUser(req);
    if (user.role === 'site-admin' || req.body?.confirm !== user.name) fail(400, 'invalid-request');
    for (const club of await repo.listClubsByOwner(user.name)) await deleteClubAndFiles(ctx, club);
    await repo.deleteUser(user.name);
    return json(200, { ok: true });
  });

  router.get('/api/site/clubs', async (req) => {
    await requireSiteAdmin(ctx, req);
    const [clubs, demo] = await Promise.all([repo.listClubs(), repo.getClub(DEMO_ID)]);
    return json(200, {
      demo: Boolean(demo),
      clubs: clubs.map((c) => ({ id: c.id, slug: c.slug, name: c.name, owner: c.owner, status: c.status, createdAt: c.createdAt })),
    });
  });

  // Hide a club from the public (or show it again). Deleting uses the ordinary club route.
  router.patch('/api/site/clubs/:club', async (req) => {
    await requireSiteAdmin(ctx, req);
    const club = await repo.getClub(req.params.club);
    if (!club || club.id === DEMO_ID) fail(400, 'no-club');
    const { status, owner } = req.body ?? {};
    const next = { ...club };
    if (status !== undefined) {
      if (!['active', 'hidden'].includes(status)) fail(400, 'invalid-request');
      next.status = status;
    }
    // Hand a club to another account.
    if (owner !== undefined) next.owner = (await repo.getUser(String(owner)))?.name ?? fail(400, 'no-user');
    await repo.putClub(next);
    return json(200, { ok: true });
  });

  router.get('/api/site/settings', async (req) => {
    await requireSiteAdmin(ctx, req);
    return json(200, { ...(await repo.getSettings()), about: await repo.getAbout() });
  });

  router.put('/api/site/settings', async (req) => {
    await requireSiteAdmin(ctx, req);
    const { registrationOpen, suggestionsOpen, about } = req.body ?? {};
    const settings = await repo.getSettings();
    for (const [key, value] of Object.entries({ registrationOpen, suggestionsOpen })) {
      if (value === undefined) continue;
      if (typeof value !== 'boolean') fail(400, 'invalid-request');
      settings[key] = value;
    }
    const newAbout = about === undefined ? undefined : text(about, 10_000, { multiline: true, code: 'invalid-description' });
    await repo.putSettings(settings);
    if (newAbout !== undefined) await repo.putAbout(newAbout);
    return json(200, { ...settings, about: await repo.getAbout() });
  });
}
