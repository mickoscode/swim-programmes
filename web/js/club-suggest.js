// A swimmer suggests a programme; everything suggested so far is listed under the form.
import { postJson } from './api.js';
import { loadClubPage, slug } from './club-page.js';
import { $, el } from './dom.js';
import { explain } from './errors.js';
import { fill, message } from './layout.js';
import { programmeCard } from './programme-view.js';

const field = (label, control, hint) => el('label', { class: 'field' }, el('span', {}, label), control, hint ? el('small', {}, hint) : null);
const input = (name, attrs) => el('input', { name, 'data-testid': `suggest-${name}`, ...attrs });

const card = (p) => programmeCard(p, { when: false });

async function show() {
  const data = await loadClubPage('/suggestions', 'Suggest a programme');
  if (!data) return;
  const status = el('div', { 'aria-live': 'polite' });
  const list = el('div', { 'data-testid': 'suggestions' }, ...(data.programmes.length ? data.programmes.map(card) : [el('p', { 'data-testid': 'none-yet' }, 'Nothing yet. Be the first!')]));
  const form = el('form', { class: 'card', 'data-testid': 'suggest-form' },
    field('Your name (required)', input('author', { required: true, maxlength: 100, autocomplete: 'nickname' }), 'Shown with your programme.'),
    field('Title', input('title', { maxlength: 120, placeholder: 'Optional' })),
    field('The programme (required)', el('textarea', { name: 'details', required: true, maxlength: 4000, rows: 8, 'data-testid': 'suggest-details', placeholder: '300 WU\n- 4 x 100 swim\n- 8 x 50 pull\n200 CD' }),
      'Start lines with "- " for bullets. **bold**, *italic*, __underline__ and emojis work.'),
    field('Distance in metres', input('distance', { type: 'number', min: 0, max: 100000, step: 1, inputmode: 'numeric', placeholder: 'Optional' })),
    // People never see this one; form-filling robots fill it in.
    el('label', { class: 'trap', 'aria-hidden': 'true' }, 'Website', el('input', { name: 'website', tabindex: -1, autocomplete: 'off' })),
    el('div', { class: 'actions' }, el('button', { type: 'submit', 'data-testid': 'suggest-submit' }, 'Send suggestion')),
    status);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('button', form);
    button.disabled = true;
    const sent = Object.fromEntries(new FormData(form));
    const res = await postJson(`/api/clubs/${slug}/suggest`, sent);
    button.disabled = false;
    if (!res.ok) return status.replaceChildren(message(explain(res), 'error', 'error'));
    form.reset();
    status.replaceChildren(message('Thank you! Your programme has been suggested.', 'success', 'suggest-thanks'));
    // The public list is cached for a few seconds, so the new one is shown from what was just sent.
    $('[data-testid="none-yet"]', list)?.remove();
    return list.prepend(card({ ...sent, title: sent.title.trim() || 'Your suggestion', distance: sent.distance || null }));
  });
  fill(
    el('h1', {}, 'Suggest a programme'),
    data.open ? form : message('Suggestions are closed at the moment.', 'info', 'suggest-closed'),
    el('h2', {}, 'Suggested so far'),
    list);
}

await show();
