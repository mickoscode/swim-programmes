// One-off import of a club's swim archive into the deployed site, from a computer with AWS credentials:
//
//   node scripts/import-club.js docs/import/my-club.json              shows what it would do, changes nothing
//   node scripts/import-club.js docs/import/my-club.json --yes        imports (existing sets are left alone)
//   node scripts/import-club.js docs/import/my-club.json --yes --replace   reloads sets from the files
//
// See docs/import.md for the settings file. Run scripts/seed-demo-set.js (or create-site-admin.js) first, so the new
// club gets the demo set.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArchive } from './lib/archive.js';
import { planImport, runImport } from './lib/import.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file) throw new Error('usage: node scripts/import-club.js <settings.json> [--yes] [--replace]');
const folder = path.dirname(path.resolve(file));
const config = JSON.parse(await readFile(file, 'utf8'));
// Long texts live in their own files next to the settings.
const textFile = async (name) => (name ? (await readFile(path.resolve(folder, name), 'utf8')).trim() : undefined);
config.club.description = (await textFile(config.club.descriptionFile)) ?? config.club.description;
config.about = await textFile(config.aboutFile);

const archiveFolder = path.resolve(folder, config.archiveFolder);
const archives = [];
for (const name of (await readdir(archiveFolder)).filter((n) => n.endsWith('.txt')).sort()) {
  const year = Number(/(19|20)\d\d/.exec(name)?.[0]);
  if (!year) throw new Error(`${name}: no year in the file name`);
  archives.push({ year, ...parseArchive(await readFile(path.join(archiveFolder, name), 'utf8')) });
}
const plan = planImport(config, archives);

console.log(`Club: ${plan.club.name} at /${plan.club.slug}/ (${plan.club.timeZone}), owner account "${config.owner}"`);
for (const set of plan.sets) {
  const days = set.programmes.map((p) => p.day);
  const soon = set.programmes.filter((p) => p.details === 'Programme coming soon').map((p) => p.day);
  console.log(`  ${set.name}: ${days.length} programmes, days ${Math.min(...days)}-${Math.max(...days)}, author "${set.programmes[0].author}"${soon.length ? `, coming soon: ${soon.join(' ')}` : ''}`);
  const missing = Array.from({ length: 31 }, (_, i) => i + 1).filter((d) => !days.includes(d));
  if (missing.length) console.log(`    note: no programme for day ${missing.join(', ')}`);
}

if (!args.includes('--yes')) {
  console.log('\nNothing changed. Add --yes to import.');
} else {
  const { config: site, deployedRepo } = await import('./lib/aws.js');
  const repo = deployedRepo();
  await runImport(repo, config, plan, { replace: args.includes('--replace'), log: console.log });
  console.log(`Done (table ${site.app_name}-main).`);
}
