// The standard set every new club starts with: 31 generic 1.5 to 2 km sessions, one for each day of the month. It is
// only used to create the site's demo set (scripts/create-site-admin.js); the site admin edits that in the browser.
const warmups = ['300 WU easy swim', '200 WU swim + 100 kick', '400 WU (100 swim / 100 pull, twice)', '300 WU mixed strokes'];
const cooldowns = ['200 CD easy', '100 CD backstroke + 100 easy', '200 CD choice', '300 CD very easy'];
const mains = [
  ['Steady Hundreds', '- 8 x 100 swim, steady pace, 20 seconds rest\n- 4 x 50 kick', 1000],
  ['Ladder Up', '- 50, 100, 150, 200 swim\n- 200, 150, 100, 50 pull', 1000],
  ['Fifty Fest', '- 12 x 50 swim\n- 8 x 50 with fins\n- 4 x 50 kick', 1200],
  ['Two Peaks', '- 50, 100, 150, 100, 50 swim\n- 50, 100, 150, 100, 50 pull\n- 100 easy', 1000],
  ['Drill Day', '- 8 x 50 drill / swim by 25\n- 4 x 100 swim\n- 8 x 25 sprint', 1000],
  ['Pull Power', '- 3 x 200 pull\n- 6 x 50 pull\n- 4 x 50 swim', 1100],
  ['Fin Friday', '- 4 x 100 swim with fins\n- 8 x 50 kick with fins\n- 8 x 25 dolphin kick', 1000],
  ['Descending', '- 200, 175, 150, 125, 100, 75, 50, 25 swim\n- 4 x 100 choice', 1300],
];
const extras = ['', ' (reverse the order of the main set)', ' (swim the second half faster than the first)', ' (breathe every third stroke)'];

export const DEMO_SET = {
  name: 'Demo collection',
  details: 'A starter set with one session for each day of the month. **WU** warm up, **CD** cool down. Change anything you like.',
  mode: 'day',
  programmes: Array.from({ length: 31 }, (_, i) => {
    const [title, body, metres] = mains[i % mains.length];
    const round = Math.floor(i / mains.length);
    const warmup = warmups[(i + round) % warmups.length];
    const cooldown = cooldowns[(i + 2 * round) % cooldowns.length];
    const distance = metres + Number.parseInt(warmup, 10) + (cooldown.startsWith('100') ? 200 : Number.parseInt(cooldown, 10));
    return {
      day: i + 1, month: '*', year: '*', start: '06:00', end: '07:00', author: '',
      title: round ? `${title} ${round + 1}` : title,
      details: `**${warmup}**\n${body}${extras[round] ? `\n_${extras[round].trim().slice(1, -1)}_` : ''}\n**${cooldown}**`,
      distance: warmup.startsWith('200') ? distance + 100 : distance,
    };
  }),
};
