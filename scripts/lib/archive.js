// Reads a plain text swim archive: one file per set.
//
//   2031 - Year of the Example        <- first line: the set's tagline (a leading year is dropped)
//
//   1. Optional title                 <- a programme starts with its number followed by . ) : * or (
//   400 WU                            <- everything up to the next number is the programme
//   - 4 x 100
//
// Numbers must run in order. "31(a)" and "31(b)" share a number: the first keeps day 31, any further one (like a
// programme numbered 0, or above 31) goes on the end as day 32, 33, …
const HEADER = /^\s*(\d{1,2})(?:\s*\(([a-z])\)\s*[.):*]*|\s*[.):*]+|\s*(?=\())\s*(.*)$/;
const UNFINISHED = /^(x{2,}|z{2,}|fjdjd|tbc|tba)?$/i;
export const COMING_SOON = 'Programme coming soon';

export function parseTagline(line) {
  return line.replace(/[*_]/g, '').replace(/^\s*(19|20)\d\d\s*[-–:]*\s*/, '').trim();
}

function cleanTitle(rest) {
  let title = rest.replace(/^[\s.:-]+/, '').replace(/[\s.:;]+$/, '');
  const wrapped = /^\(([^()]*)\)$/.exec(title);
  if (wrapped) title = wrapped[1].trim();
  return title;
}

function cleanDetails(lines) {
  const text = lines.map((l) => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const unfinished = text.split('\n').every((l) => UNFINISHED.test(l.replace(/^[-*\s]+/, '').trim()));
  return unfinished ? COMING_SOON : text;
}

// -> { tagline, programmes: [{ day, title, details }] }
export function parseArchive(source) {
  const lines = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[\u00a0\u2028]/g, ' ').split('\n');
  const first = lines.findIndex((l) => l.trim());
  if (first === -1) throw new Error('the file is empty');
  const tagline = parseTagline(lines[first]);
  const found = [];
  let last = 0;
  for (const line of lines.slice(first + 1)) {
    const m = HEADER.exec(line);
    const number = m ? Number(m[1]) : null;
    const repeat = m && number === last && m[2] && m[2] !== 'a';
    if (m && (number === last + 1 || repeat || (number === 0 && found.length))) {
      found.push({ number, extra: repeat || number === 0 || number > 31, title: cleanTitle(m[3]), body: [] });
      if (number > 0) last = number;
    } else if (found.length) {
      found.at(-1).body.push(line);
    }
  }
  if (!found.length) throw new Error('no numbered programmes found');
  let extraDay = 31;
  const programmes = found.map((p) => {
    const day = p.extra ? ++extraDay : p.number;
    return { day, title: p.title || `Programme ${day}`, details: cleanDetails(p.body) };
  });
  return { tagline, programmes: programmes.sort((a, b) => a.day - b.day) };
}
