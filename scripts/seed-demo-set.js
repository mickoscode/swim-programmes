// Creates the demo set if it is missing, without touching any account:  node scripts/seed-demo-set.js
import { config, deployedRepo } from './lib/aws.js';
import { ensureDemoSet } from './lib/demo.js';

console.log((await ensureDemoSet(deployedRepo(), 'siteadmin', config.default_time_zone)) ? 'Created the demo collection.' : 'The demo collection already exists: nothing changed.');
