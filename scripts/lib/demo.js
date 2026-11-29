// Creates the demo set (club id "demo") if it is missing. The site admin then owns and edits it.
import { programmeFields } from '../../api/lib/validate.js';
import { DEMO_ID } from '../../api/repo.js';
import { DEMO_SET } from '../data/demo-set.js';

export async function ensureDemoSet(repo, owner, timeZone) {
  await repo.ensureDemoClub(owner, timeZone);
  const group = await repo.getGroup(DEMO_ID);
  if (group.activeSetId) return false;
  const set = await repo.createSet(DEMO_ID, { name: DEMO_SET.name, details: DEMO_SET.details });
  for (const p of DEMO_SET.programmes) await repo.addProgramme(DEMO_ID, set.id, programmeFields(p));
  await repo.putGroup(DEMO_ID, { ...group, activeSetId: set.id, schedule: { mode: DEMO_SET.mode } });
  return true;
}
