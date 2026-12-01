// The club's own details: name, tagline, description, time zone, logo, and deleting it.
import { deleteJson, getJson, patchJson, putJson } from './api.js';
import { appIcons } from './app-icon.js';
import { button, field, flash, form, input, markdownField, run, select } from './admin-shell.js';
import { el } from './dom.js';
import { explain } from './errors.js';
import { buildExport, download } from './export.js';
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
    if (!await run(putJson(`${club.base}/logo`, { data }))) return undefined;
    // The app icon follows the logo unless one was chosen separately. If it cannot be drawn, the logo is still saved.
    if (!c.icon?.custom) await saveIcons(file.files[0], false, logoStatus);
    flash('Logo saved.');
    return club.redraw();
  });
  const iconStatus = el('div', { 'aria-live': 'polite' });
  // -> true when both icons were drawn and saved.
  async function saveIcons(source, custom, status) {
    let icons;
    try { icons = await appIcons(source); } catch { status.replaceChildren(message('No app icon could be made from that picture. Choose a PNG, JPEG or WebP picture.', 'error', 'icon-error')); return false; }
    return Boolean(await run(putJson(`${club.base}/icon`, { ...icons, custom })));
  }
  const iconFromLogo = async () => {
    const res = await fetch(c.logo).catch(() => null);
    if (!res?.ok) { iconStatus.replaceChildren(message('The logo could not be read. Try again.', 'error', 'icon-error')); return false; }
    return saveIcons(await res.blob(), false, iconStatus);
  };
  const iconFile = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', 'data-testid': 'icon-file' });
  iconFile.addEventListener('change', async () => {
    if (!iconFile.files[0]) return;
    iconStatus.replaceChildren(message('Uploading…'));
    if (await saveIcons(iconFile.files[0], true, iconStatus)) { flash('App icon saved.'); await club.redraw(); }
  });
  const exportStatus = el('div', { 'aria-live': 'polite' });
  const exportButton = button('Download export', {
    id: 'export', onClick: async () => {
      exportStatus.replaceChildren(message('Preparing the file…'));
      // The overview is read again, so that the file holds what is saved now.
      const view = await getJson(club.base);
      const built = view.ok ? await buildExport(view.body, club.base) : { ok: false, res: view };
      if (!built.ok) return exportStatus.replaceChildren(message(explain(built.res), 'error', 'error'));
      const { collections, drafts } = built.file;
      download(`${c.slug}-programmes-${view.body.now.date}.json`, built.file);
      const programmes = collections.reduce((n, x) => n + x.programmes.length, drafts.length);
      return exportStatus.replaceChildren(message(`Downloaded ${collections.length} collections and ${programmes} programmes.`, 'success', 'exported'));
    },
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
    el('section', {}, el('h2', {}, 'App icon'),
      el('p', {}, 'Shown on the home screen of swimmers who install your club\u2019s page on their phone. It is made from your logo; a picture without small lettering is clearer.'),
      c.icon ? el('img', { class: 'app-icon', src: c.icon.small, alt: 'Current app icon', width: 96, height: 96, 'data-testid': 'icon-current' }) : el('p', {}, 'No app icon yet: the site\u2019s own is used.'),
      field('Choose a different picture', iconFile),
      c.icon?.custom ? button('Use the logo instead', {
        id: 'icon-remove', kind: 'secondary', onClick: async () => {
          if (!await run(deleteJson(`${club.base}/icon`))) return;
          if (c.logo) await iconFromLogo();
          flash('App icon changed.');
          await club.redraw();
        },
      }) : null,
      !c.icon && c.logo ? button('Make it from the logo', { id: 'icon-from-logo', kind: 'secondary', onClick: async () => { if (await iconFromLogo()) { flash('App icon saved.'); await club.redraw(); } } }) : null,
      iconStatus),
    el('section', {}, el('h2', {}, 'Export'),
      el('p', {}, 'One JSON file with all your collections, programmes, drafts and schedule settings. Reviews and the logo are not included, and a file cannot be imported back yet.'),
      el('div', { class: 'actions' }, exportButton),
      exportStatus),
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
