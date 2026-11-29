// Read-only checks of a running site:  node scripts/check-site.js https://xxxx.cloudfront.net
const base = process.argv[2]?.replace(/\/$/, '');
if (!base) throw new Error('usage: node scripts/check-site.js <url>');

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}`);
  if (!ok) failures++;
};
// A fresh distribution can need a moment.
async function get(path, tries = 5) {
  for (let i = 1; ; i++) {
    const res = await fetch(base + path, { redirect: 'manual' }).catch(() => ({ status: 0, headers: new Headers() }));
    if ((res.status !== 0 && res.status < 500) || i === tries) return res;
    await new Promise((r) => setTimeout(r, 3000 * i));
  }
}

const home = await get('/');
check(home.status === 200, 'home page answers 200');
check(/default-src 'none'/.test(home.headers.get('content-security-policy') ?? ''), 'Content-Security-Policy is set');
check((home.headers.get('strict-transport-security') ?? '').includes('max-age'), 'HSTS is set');
check(home.headers.get('x-frame-options') === 'DENY', 'framing is refused');
check((await get('/no-such-file.txt')).status === 404, 'a missing file shows the 404 page');
const clubs = await get('/api/public/clubs');
check(clubs.status === 200 && Array.isArray((await clubs.json?.())?.clubs), 'the public API lists clubs');
const admin = await get('/api/admin/clubs');
check(admin.status === 401, 'admin routes refuse anonymous callers');
check((admin.headers.get('cache-control') ?? '').includes('no-store'), 'admin answers are never cached');
check((await get('/api/site/users')).status === 401, 'site admin routes refuse anonymous callers');
if (failures) process.exit(1);
