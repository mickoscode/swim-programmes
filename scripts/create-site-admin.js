// Creates (or resets) the site admin account "siteadmin" and prints a random password; also creates the demo set if it
// is missing. Run from a computer with AWS credentials for the account (after the first deploy):
//   node scripts/create-site-admin.js
// Nothing about the password is stored anywhere but the table (as a hash).
import { hashPassword, temporaryPassword } from '../api/lib/passwords.js';
import { config, deployedRepo } from './lib/aws.js';
import { ensureDemoSet } from './lib/demo.js';

const name = 'siteadmin';
const repo = deployedRepo();
const existing = await repo.getUser(name);
const password = temporaryPassword();
await repo.putUser({
  name, uid: existing?.uid, role: 'site-admin', status: 'active', maxClubs: 100, createdAt: existing?.createdAt ?? Date.now(),
  sessionGen: (existing?.sessionGen ?? 0) + 1, passwordHash: await hashPassword(password),
});
if (await ensureDemoSet(repo, name, config.default_time_zone)) console.log('Created the demo collection.');
console.log(`${existing ? 'Reset' : 'Created'} site admin "${name}".\nPassword: ${password}\nSign in at /admin/ and change it there.`);
