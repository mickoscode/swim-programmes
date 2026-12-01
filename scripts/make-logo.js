// Draws the site logo (an outdoor Australian 50 m pool, swimmers high-fiving in the centre lane) as SVG and renders
// transparent PNGs (web/img/) with Chromium.   usage: node scripts/make-logo.js .
import { createRequire } from 'node:module';
import path from 'node:path';

const repo = process.argv[2];
const { chromium } = createRequire(path.join(repo, 'package.json'))('playwright');
const INK = '#0d0d0d';

// The pool in one point perspective: far end narrow, near end wide.
const far = { y: 330, x1: 330, x2: 870 };
const near = { y: 735, x1: 40, x2: 1160 };
// Seven lanes, the centre one drawn wide for the swimmers.
const edges = [0, 0.095, 0.19, 0.285, 0.715, 0.81, 0.905, 1];
const lanes = edges.length - 1;
const at = (end, i) => {
  const k = Math.floor(i);
  const f = edges[k] + (i - k) * ((edges[k + 1] ?? 1) - edges[k]);
  return end.x1 + (end.x2 - end.x1) * f;
};
const quad = (i, j) => `${at(far, i)},${far.y} ${at(far, j)},${far.y} ${at(near, j)},${near.y} ${at(near, i)},${near.y}`;

let ropes = '';
for (let i = 1; i < lanes; i++) {
  // Lane ropes as floats that grow towards the viewer.
  for (let k = 0; k < 17; k++) {
    const t = (k / 16) ** 1.25;
    const x = at(far, i) + (at(near, i) - at(far, i)) * t;
    const y = far.y + (near.y - far.y) * t;
    const r = 2.5 + 7.5 * t;
    ropes += `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.8}" fill="${k % 2 ? '#fff' : INK}" stroke="${INK}" stroke-width="${1 + t * 2}"/>`;
  }
}
// Black lane lines on the pool floor with their T ends, skipping the two centre lanes where the swimmers are.
let floor = '';
for (const lane of [0, 1, 2, 4, 5, 6]) {
  const c = lane + 0.5;
  floor += `<polygon points="${quad(c - 0.07, c + 0.07)}" fill="${INK}" opacity="0.85"/>`;
}
let blocks = '';
for (let i = 0; i < lanes; i++) {
  const x = (at(far, i) + at(far, i + 1)) / 2;
  blocks += `<path d="M${x - 17} ${far.y - 4}v-20l6-8h24l4 8v20z" fill="${INK}"/><text x="${x + 1}" y="${far.y - 9}" font-family="Georgia,serif" font-size="15" font-weight="700" fill="#fff" text-anchor="middle">${i + 1}</text>`;
}
// Backstroke flags.
let flags = `<path d="M277 364 Q600 386 923 364" fill="none" stroke="${INK}" stroke-width="3"/>`;
for (let k = 1; k < 24; k++) {
  const t = k / 24;
  const x = 277 + 646 * t;
  const y = 364 + 44 * t * (1 - t);
  flags += `<path d="M${x - 10} ${y}h20l-10 22z" fill="${k % 2 ? INK : '#fff'}" stroke="${INK}" stroke-width="2.5"/>`;
}
flags += `<path d="M277 398V350M923 398V350" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>`;

// A Norfolk Island pine, the Australian beach-side tree.
const pine = (x, base, h) => {
  let s = `<path d="M${x} ${base}V${base - h}" stroke="${INK}" stroke-width="${h / 26}" stroke-linecap="round"/>`;
  for (let k = 0; k < 8; k++) {
    const y = base - h * 0.16 - (h * 0.8 * k) / 8;
    const w = h * 0.3 * (1 - k / 9);
    s += `<path d="M${x - w} ${y - 4}Q${x - w * 0.4} ${y + 10} ${x} ${y - h * 0.07}Q${x + w * 0.4} ${y + 10} ${x + w} ${y - 4}Q${x + w * 0.4} ${y + 2} ${x} ${y - h * 0.11}Q${x - w * 0.4} ${y + 2} ${x - w} ${y - 4}z" fill="${INK}"/>`;
  }
  return s;
};
let rays = '';
for (let k = 1; k < 16; k++) {
  const a = Math.PI + (Math.PI * k) / 16;
  rays += `<path d="M${600 + 112 * Math.cos(a)} ${300 + 112 * Math.sin(a)}L${600 + (k % 2 ? 158 : 190) * Math.cos(a)} ${300 + (k % 2 ? 158 : 190) * Math.sin(a)}" stroke="${INK}" stroke-width="${k % 2 ? 6 : 11}" stroke-linecap="round"/>`;
}

// One swimmer, waist deep, reaching up to the middle with one arm. Drawn for the left side and mirrored.
const swimmer = (x, y, s, lift) => {
  const limb = (d, w) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w + 12}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const ink = (d, w) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const arm = `M18 -62L52 -92L${lift[0]} ${lift[1]}`;
  const other = 'M-18 -62L-48 -30L-62 -2';
  const torso = 'M-26 -64Q0 -80 26 -64L17 6Q0 14 -17 6Z';
  return `<g transform="translate(${x} ${y}) scale(${s})">
    ${limb(arm, 18)}${limb(other, 17)}
    <path d="${torso}" fill="${INK}" stroke="#fff" stroke-width="12" stroke-linejoin="round" paint-order="stroke"/>
    <circle cx="2" cy="-106" r="27" fill="${INK}" stroke="#fff" stroke-width="12" paint-order="stroke"/>
    ${ink(arm, 18)}${ink(other, 17)}
    <path d="M-23 -112Q2 -142 28 -112" fill="none" stroke="#fff" stroke-width="5"/>
    <path d="M-11 -103h12m8 0h12" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
    <path d="M-8 -92q12 11 24 0" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
  </g>`;
};
const splash = (x, y, w) => [0, 1, 2].map((k) => `<path d="M${x - w + k * 12} ${y + k * 17}q${(w - k * 12) / 4} -13 ${(w - k * 12) / 2} 0t${(w - k * 12) / 2} 0t${(w - k * 12) / 2} 0t${(w - k * 12) / 2} 0" fill="none" stroke="${INK}" stroke-width="${8 - k * 2}" stroke-linecap="round"/>`).join('');
const burst = (x, y) => Array.from({ length: 9 }, (_, k) => {
  const a = Math.PI + (Math.PI * k) / 8;
  return `<path d="M${x + 24 * Math.cos(a)} ${y + 24 * Math.sin(a)}L${x + 52 * Math.cos(a)} ${y + 52 * Math.sin(a)}" stroke="#fff" stroke-width="15" stroke-linecap="round"/><path d="M${x + 24 * Math.cos(a)} ${y + 24 * Math.sin(a)}L${x + 52 * Math.cos(a)} ${y + 52 * Math.sin(a)}" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>`;
}).join('');
// Two pairs: a bigger one in front, a smaller pair behind. Mirrored swimmers meet hands at the centre.
const pair = (cx, y, s, gap) => {
  const reach = [gap / s - 6, -148];
  return `${swimmer(cx - gap, y, s, reach)}<g transform="translate(${2 * cx} 0) scale(-1 1)">${swimmer(cx - gap, y, s, reach)}</g>
    ${burst(cx, y - 158 * s)}<circle cx="${cx}" cy="${y - 148 * s}" r="${13 * s}" fill="${INK}" stroke="#fff" stroke-width="4"/>
    ${splash(cx - gap, y + 8 * s, 52 * s)}${splash(cx + gap, y + 8 * s, 52 * s)}`;
};

const scene = `
  <g>${rays}<path d="M510 300a90 90 0 0 1 180 0z" fill="${INK}"/></g>
  ${pine(150, 332, 220)}${pine(237, 332, 160)}${pine(1050, 332, 220)}${pine(963, 332, 160)}
  <path d="M60 332H1140" stroke="${INK}" stroke-width="8" stroke-linecap="round"/>
  <polygon points="${quad(0, lanes)}" fill="#fff" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/>
  ${floor}${ropes}${blocks}${flags}
  ${pair(600, 560, 0.68, 66)}
  ${pair(600, 706, 1.08, 108)}
`;
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" width="1200" height="800">${scene}
  <path d="M30 755Q600 795 1170 755" fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round"/></svg>`;
// The small round mark: one high five over water.
const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" width="128" height="128">
  <circle cx="160" cy="160" r="152" fill="#fff" stroke="${INK}" stroke-width="14"/>${pair(160, 238, 1.05, 66)}</svg>`;

// The installed app's icons where a club has none: the mark on white, inside the middle circle that no icon shape cuts.
const appIcon = (size) => mark.replace('viewBox="0 0 320 320" width="128" height="128">',
  `viewBox="-35 -35 390 390" width="${size}" height="${size}"><rect x="-35" y="-35" width="390" height="390" fill="#fff"/>`);

const browser = await chromium.launch();
for (const [svg, file, width, height] of [[logo, 'logo.png', 1200, 800], [mark, 'mark.png', 128, 128], [appIcon(192), 'app-192.png', 192, 192], [appIcon(512), 'app-512.png', 512, 512]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`);
  await page.screenshot({ path: path.join(repo, 'web/img', file), omitBackground: true });
  await page.close();
}
await browser.close();
