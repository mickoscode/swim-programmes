// The club's own details: name, tagline, description, time zone, logo, and deleting it.
import { deleteJson, patchJson, putJson } from './api.js';
import { button, field, flash, form, input, markdownField, run, select } from './admin-shell.js';
import { el } from './dom.js';
import { shrinkImage } from './image-shrink.js';
import { message } from './layout.js';
import { timeZones } from './timezones.js';

export async function clubTab(club) {
  const c = club.club;
  const zones = timeZones();
  if (!zones.includes(c.timeZone)) zones.push(c.timeZone);
  const logoStatus = el('div', {});
  const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', 'data-testid': 'logo-file' });
  file.addEventListener('change', async () => {
    if (!file.files[0]) return;
    logoStatus.replaceChildren(message('Uploading…'));
    let data;
    try { data = await shrinkImage(file.files[0]); } catch { return logoStatus.replaceChildren(message('That file could not be used. Choose a PNG, JPEG or WebP picture.', 'error')); }
    logoStatus.replaceChildren();
    if (await run(putJson(`${club.base}/logo`, { data }))) { flash('Logo saved.'); await club.redraw(); }
  });
  return [
    form('club-form', [
      field('Club name', input('name', { required: true, maxlength: 80, value: c.name })),
      field('Tagline', input('tagline', { maxlength: 150, value: c.tagline })),
      markdownField('Description', 'description', c.description, { links: true, maxlength: 5000, rows: 10 }),
      field('Time zone', select('timeZone', zones.map((z) => [z, z]), c.timeZone), 'All dates and times follow this. Swimmers never see it.'),
    ], 'Save', (data) => patchJson(club.base, data), () => { flash('Club saved.'); return club.redraw(); }),
    el('section', {}, el('h2', {}, 'Logo'),
      c.logo ? el('img', { class: 'club-logo', src: c.logo, alt: 'Current logo', 'data-testid': 'logo-current' }) : el('p', {}, 'No logo yet.'),
      field('Choose a picture', file),
      c.logo ? button('Remove logo', { id: 'logo-remove', kind: 'secondary', onClick: async () => { if (await run(deleteJson(`${club.base}/logo`))) { flash('Logo removed.'); await club.redraw(); } } }) : null,
      logoStatus),
    el('details', { class: 'set' }, el('summary', {}, 'Delete this club'), el('div', { class: 'set-body' },
      el('p', {}, 'This deletes the club, all its collections and programmes, and its logo. It cannot be undone.'),
      button('Delete club', {
        id: 'delete-club', kind: 'danger', onClick: async () => {
          const typed = window.prompt(`Type the club's address (${c.slug}) to delete it:`);
          if (typed !== null && await run(deleteJson(club.base, { confirm: typed.trim() }))) location.assign('/admin/');
        },
      }))),
  ];
}
