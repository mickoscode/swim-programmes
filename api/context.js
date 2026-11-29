// Things the route modules share: the signed in admin, the club a request is about.
import { cookie, fail, parseCookies } from './http.js';
import { randomToken, sha256 } from './lib/passwords.js';
import { DEMO_ID } from './repo.js';

export const ADMIN_COOKIE = 'swim_admin';
export const ADMIN_SESSION_SECONDS = 12 * 3600;

export const cookiesOf = (req) => parseCookies(req.headers.cookie);

// The signed-in admin (club admin or site admin) or null. A suspended user, a session from before a password
// change/reset (sessionGen), or one belonging to a deleted account whose name has been taken again (uid), is not
// signed in.
export async function currentUser(ctx, req) {
  const token = cookiesOf(req)[ADMIN_COOKIE];
  if (!token) return null;
  const session = await ctx.repo.getSession(sha256(token));
  if (!session) return null;
  const user = await ctx.repo.getUser(session.user);
  if (!user || user.status !== 'active' || (user.sessionGen ?? 0) !== session.gen || user.uid !== session.uid) return null;
  return user;
}

export async function requireUser(ctx, req) {
  return (await currentUser(ctx, req)) ?? fail(401, 'not-authenticated');
}

export async function requireSiteAdmin(ctx, req) {
  const user = await requireUser(ctx, req);
  if (user.role !== 'site-admin') fail(401, 'not-allowed');
  return user;
}

export async function startAdminSession(ctx, user) {
  const token = randomToken();
  await ctx.repo.putSession(sha256(token), { user: user.name, gen: user.sessionGen ?? 0, uid: user.uid }, ADMIN_SESSION_SECONDS);
  return cookie(ADMIN_COOKIE, token, { maxAge: ADMIN_SESSION_SECONDS });
}

// The club a signed in admin may manage: their own, or any for the site admin (only the site admin manages the demo
// set). Unknown and not-yours look the same. EVERY admin route about a club goes through here.
export async function loadManagedClub(ctx, user, id) {
  const club = /^[a-z0-9]{4,12}$/.test(id) ? await ctx.repo.getClub(id) : null;
  const allowed = club && (user.role === 'site-admin' || (club.owner === user.name && club.id !== DEMO_ID));
  return allowed ? club : fail(400, 'no-club');
}

// A club anyone may see. Hidden clubs and the demo set do not exist for the public.
export async function loadPublicClub(ctx, slug) {
  const club = await ctx.repo.getClubBySlug(slug);
  return club && club.status === 'active' ? club : fail(400, 'no-club');
}

// CloudFront appends the real viewer address to X-Forwarded-For, so the LAST entry is the trustworthy one.
export const clientIp = (req) => req.headers['x-forwarded-for']?.split(',').pop().trim() || req.ip || 'unknown';
// What rate limit counters are keyed by: a hash, so no address is stored (counters also expire within two days).
export const clientKey = (req) => sha256(`ip:${clientIp(req)}`).slice(0, 20);
export async function limit(ctx, key, windowSec, max) {
  if ((await ctx.repo.bumpRate(key, windowSec)) > max) fail(429, 'too-many-requests');
}
