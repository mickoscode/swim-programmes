// Drives the real API with the in-memory store and a clock the test controls.
import { createApp } from '../../api/app.js';
import { createMemoryAssets } from '../../api/assets.js';
import { hashPassword } from '../../api/lib/passwords.js';
import { createMemoryStore } from '../../api/store/memory.js';
import { ensureDemoSet } from '../../scripts/lib/demo.js';

export const PASSWORD = 'splash-lane-eight-42';
let address = 0;

export async function setup({ demo = true, start = '2027-01-12T20:00:00Z', originSecret = '' } = {}) {
  const clock = { ms: Date.parse(start) }; // 04:00 on Wednesday 13 January 2027 in Perth
  const now = () => clock.ms;
  const store = createMemoryStore(now);
  const assets = createMemoryAssets();
  const handle = createApp({ store, assets, now, originSecret });
  const { repo } = handle;
  await repo.createUser({ name: 'siteadmin', role: 'site-admin', status: 'active', maxClubs: 100, sessionGen: 0, passwordHash: await hashPassword(PASSWORD), createdAt: now() });
  if (demo) await ensureDemoSet(repo, 'siteadmin', 'Australia/Perth');

  // A browser: its own address and cookie jar.
  function client() {
    const jar = new Map();
    const ip = `10.0.${Math.floor(address / 250)}.${(address++ % 250) + 1}`;
    async function call(method, url, body, headers = {}) {
      const [path, search] = url.split('?');
      const res = await handle({
        method, path, query: Object.fromEntries(new URLSearchParams(search)), ip,
        headers: {
          ...(method === 'GET' ? {} : { 'content-type': 'application/json' }),
          cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...headers,
        },
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      });
      for (const c of res.cookies) {
        const [, name, value] = /^([^=]+)=([^;]*)/.exec(c);
        if (value) jar.set(name, value); else jar.delete(name);
      }
      return { status: res.status, headers: res.headers, cookies: res.cookies, body: JSON.parse(res.body) };
    }
    return {
      call, jar,
      get: (u) => call('GET', u),
      post: (u, b = {}) => call('POST', u, b),
      put: (u, b = {}) => call('PUT', u, b),
      patch: (u, b = {}) => call('PATCH', u, b),
      delete: (u, b = {}) => call('DELETE', u, b),
    };
  }

  const ok = (res) => {
    if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
  };
  async function register(name) {
    const c = client();
    const body = ok(await c.post('/api/auth/register', { username: name, password: PASSWORD }));
    return Object.assign(c, { recoveryCodes: body.recoveryCodes });
  }
  async function siteAdmin() {
    const c = client();
    ok(await c.post('/api/auth/login', { username: 'siteadmin', password: PASSWORD }));
    return c;
  }
  async function clubAdmin(name = 'coach', slug = 'sea-lions') {
    const c = await register(name);
    const { club } = ok(await c.post('/api/admin/clubs', { slug, name: 'Sea Lions', timeZone: 'Australia/Perth' }));
    return Object.assign(c, { club, base: `/api/admin/clubs/${club.id}` });
  }
  return { clock, handle, repo, assets, client, register, siteAdmin, clubAdmin, ok };
}

export const programme = (extra = {}) => ({ start: '05:30', end: '06:30', day: 13, month: '*', year: '*', title: 'Test swim', details: '- 4 x 100', ...extra });
