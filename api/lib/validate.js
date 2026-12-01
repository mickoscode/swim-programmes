// What may be stored. Every function returns a clean copy or fails with an error code.
import { fail } from '../http.js';
import { isRude } from './rude.js';
import { ALL_WEEKDAYS } from './schedule.js';
import { isTime, isTimeZone } from './time.js';

export const LIMITS = {
  clubName: 80, tagline: 150, description: 5000,
  setName: 100, setDetails: 4000, setsPerClub: 100, programmesPerSet: 100, programmesPerClub: 3000,
  title: 120, details: 4000, author: 100, distance: 100_000, suggestions: 100,
  reviewName: 40, comment: 500, commentsKept: 50,
};
export const SCHEDULE_MODES = ['day', 'exact', 'random'];

// Trimmed text without control characters (new lines and tabs are kept in multi line text).
export function text(value, max, { required = false, multiline = false, code = 'invalid-request' } = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') fail(400, code);
  const clean = value.replace(/\r\n?/g, '\n')
    .replace(multiline ? /[\u0000-\u0008\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, ' ')
    .trim();
  if ((required && !clean) || clean.length > max) fail(400, code);
  return clean;
}

// '*' or a whole number in range (form fields arrive as text).
function wildcard(value, min, max, code) {
  if (value === undefined || value === null || value === '' || value === '*') return '*';
  const n = typeof value === 'string' && /^\d{1,4}$/.test(value.trim()) ? Number(value) : value;
  if (!Number.isInteger(n) || n < min || n > max) fail(400, code);
  return n;
}

// Day 32 and above never matches the calendar: it holds the extra programmes of a set (still listed, and Random picks them).
export function programmeFields(input) {
  const p = input ?? {};
  if (!isTime(p.start)) fail(400, 'invalid-start');
  if (!isTime(p.end) || p.end <= p.start) fail(400, 'invalid-end');
  if (p.day === undefined || p.day === null || p.day === '') fail(400, 'invalid-day');
  const day = wildcard(p.day, 1, 99, 'invalid-day');
  const month = wildcard(p.month, 1, 12, 'invalid-month');
  const year = wildcard(p.year, 2000, 2100, 'invalid-year');
  const title = text(p.title, LIMITS.title, { code: 'invalid-title' }) || (day === '*' ? 'Programme' : `Programme ${day}`);
  const details = text(p.details, LIMITS.details, { required: true, multiline: true, code: 'invalid-details' });
  const author = text(p.author, LIMITS.author, { code: 'invalid-author' });
  const distance = p.distance === undefined || p.distance === null || p.distance === '' ? null : wildcard(p.distance, 0, LIMITS.distance, 'invalid-distance');
  if (distance === '*') fail(400, 'invalid-distance');
  return { start: p.start, end: p.end, day, month, year, title, details, author, distance };
}

export const setFields = (input) => ({
  name: text(input?.name, LIMITS.setName, { required: true, code: 'invalid-name' }),
  details: text(input?.details, LIMITS.setDetails, { multiline: true, code: 'invalid-details' }),
});

export function clubFields(input) {
  if (!isTimeZone(input?.timeZone)) fail(400, 'invalid-time-zone');
  return {
    name: text(input.name, LIMITS.clubName, { required: true, code: 'invalid-name' }),
    tagline: text(input.tagline, LIMITS.tagline, { code: 'invalid-tagline' }),
    description: text(input.description, LIMITS.description, { multiline: true, code: 'invalid-description' }),
    timeZone: input.timeZone,
  };
}

// The swim days of the day-of-month schedule: at least one, in order, without repeats.
export function weekdayList(value) {
  if (!Array.isArray(value) || value.length > 20 || !value.every((d) => ALL_WEEKDAYS.includes(d))) fail(400, 'invalid-weekdays');
  const days = ALL_WEEKDAYS.filter((d) => value.includes(d));
  return days.length ? days : fail(400, 'invalid-weekdays');
}

// A swimmer's written review. No links (spam), nothing rude.
export function reviewFields(input) {
  const name = text(input?.name, LIMITS.reviewName, { required: true, code: 'invalid-review-name' });
  const comment = text(input?.comment, LIMITS.comment, { required: true, multiline: true, code: 'invalid-comment' }).replace(/\n{3,}/g, '\n\n');
  if ([name, comment].some((t) => /https?:\/\/|www\./i.test(t))) fail(400, 'no-links');
  if (isRude(name) || isRude(comment)) fail(400, 'rude-words');
  return { name, comment };
}

const IMAGE_TYPES = [
  { ext: 'png', type: 'image/png', test: (b) => b.length > 24 && b.readUInt32BE(0) === 0x89504e47 },
  { ext: 'jpg', type: 'image/jpeg', test: (b) => b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'webp', type: 'image/webp', test: (b) => b.length > 16 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
];
export const MAX_LOGO_BYTES = 300 * 1024;
export const APP_ICONS = { small: { size: 192, max: 80 * 1024 }, large: { size: 512, max: 360 * 1024 } };
// An app icon as base64: a square PNG of exactly the size the app manifest announces -> { bytes, ext, type }.
export function appIcon(base64, { size, max }) {
  if (typeof base64 !== 'string' || base64.length > max * 1.4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) fail(400, 'invalid-image');
  const bytes = Buffer.from(base64, 'base64');
  const png = IMAGE_TYPES[0];
  if (!png.test(bytes) || bytes.length > max || bytes.readUInt32BE(16) !== size || bytes.readUInt32BE(20) !== size) fail(400, 'invalid-image');
  return { bytes, ext: png.ext, type: png.type };
}
// A logo as base64 -> { bytes, ext, type }. The type comes from the file's own first bytes, never from the sender.
export function logoImage(base64) {
  if (typeof base64 !== 'string' || base64.length > MAX_LOGO_BYTES * 1.4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) fail(400, 'invalid-image');
  const bytes = Buffer.from(base64, 'base64');
  const kind = IMAGE_TYPES.find((k) => k.test(bytes));
  if (!kind || bytes.length > MAX_LOGO_BYTES) fail(400, 'invalid-image');
  return { bytes, ext: kind.ext, type: kind.type };
}
