// One JSON file holding all of a club's collections, programmes and drafts, with its schedule settings. Reviews, the
// logo and accounts are not included. Put together in the browser from the ordinary admin answers, a collection at a
// time, so that its size never runs into the limit of a single response.
import { getJson } from './api.js';

export const EXPORT_FORMAT = 'swim-programmes/club';
export const EXPORT_VERSION = 1;

const programme = ({ id, day, month, year, start, end, title, author, distance, details }) => ({ id, day, month, year, start, end, title, author, distance, details });
const time = (ms) => new Date(ms).toISOString();

// view: the club's overview. -> { ok: true, file } or { ok: false, res } (the request that failed)
export async function buildExport(view, base, now = Date.now()) {
  const read = (id) => getJson(`${base}/sets/${id}`);
  const collections = [];
  for (const set of view.sets) {
    const res = await read(set.id);
    if (!res.ok) return { ok: false, res };
    collections.push({
      id: set.id, name: set.name, details: set.details, suggestions: set.kind === 'suggestions', active: set.id === view.group.activeSetId,
      created: time(set.createdAt), modified: time(set.modifiedAt), programmes: res.body.programmes.map(programme),
    });
  }
  const drafts = await read('-');
  if (!drafts.ok) return { ok: false, res: drafts };
  return {
    ok: true,
    file: {
      format: EXPORT_FORMAT, version: EXPORT_VERSION, exported: time(now),
      club: { name: view.club.name, address: view.club.slug, timeZone: view.club.timeZone },
      schedule: { mode: view.group.schedule.mode, swimDays: view.group.schedule.weekdays },
      collections, drafts: drafts.body.programmes.map(programme),
    },
  };
}

// Hands the browser a file to save.
export function download(name, data) {
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
