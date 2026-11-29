// A club's address: /<slug>/. The pattern and reserved names must match terraform/rewrite.js (tests/unit check it).
export const RESERVED_SLUGS = ['admin', 'help', 'about', 'api', 'assets', 'css', 'js', 'img'];
export const isSlug = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(s);
export const isAvailableSlug = (s) => isSlug(s) && !RESERVED_SLUGS.includes(s);
