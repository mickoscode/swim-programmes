// Assembles dist/ = the exact contents of the site bucket: web/ with the names from site.config.json filled in.
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const config = JSON.parse(await readFile(path.join(root, 'site.config.json'), 'utf8'));
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const values = { SITE_NAME: config.site_name, TAGLINE: config.tagline };

await rm(dist, { recursive: true, force: true });
await cp(path.join(root, 'web'), dist, { recursive: true });
for (const entry of await readdir(dist, { recursive: true })) {
  if (!entry.endsWith('.html')) continue;
  const file = path.join(dist, entry);
  const html = await readFile(file, 'utf8');
  await writeFile(file, html.replace(/\{\{([A-Z_]+)\}\}/g, (all, key) => (key in values ? escape(values[key]) : all)));
}
// The same values for scripts (public by nature: they appear on the pages).
await mkdir(path.join(dist, 'js'), { recursive: true });
await writeFile(path.join(dist, 'js', 'site-config.js'), `export default ${JSON.stringify({
  siteName: config.site_name, tagline: config.tagline, defaultTimeZone: config.default_time_zone,
})};\n`);
