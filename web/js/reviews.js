// Under a programme on the next swim page: thumbs up and down, "Tell us how you really feel", and what others said.
import { noted } from './account.js';
import { deleteJson, getJson, postJson } from './api.js';
import { el } from './dom.js';
import { explain } from './errors.js';
import { formatDate } from './format.js';
import { message } from './layout.js';

const THUMBS = [['up', 'Thumbs up'], ['down', 'Thumbs down']];

// A drawn thumb (the same on every device, in the button's own colour); "down" is turned over by the style sheet.
function thumb(vote) {
  const node = (tag, attrs) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const svg = node('svg', { viewBox: '0 0 24 24', class: `thumb ${vote}`, 'aria-hidden': 'true' });
  svg.append(
    node('path', { d: 'M2 10.5h3.5V21H2z' }),
    node('path', { d: 'M7 10.4 11.6 3c1.6-.5 3 .7 2.7 2.4L13.5 9.5h6.2c1.5 0 2.6 1.4 2.2 2.8l-2 7.2c-.3.9-1.1 1.5-2.1 1.5H7z' }));
  return svg;
}

// One vote per browser each time a programme comes up (remembered on this device only).
const voteKey = (id) => `swim.vote.${id}`;
function myVote({ date, programme }) {
  try {
    const [on, vote] = (localStorage.getItem(voteKey(programme.id)) ?? '').split('|');
    return on === String(date) ? vote : null;
  } catch { return null; }
}
function rememberVote({ date, programme }, vote) {
  try { localStorage.setItem(voteKey(programme.id), `${date}|${vote}`); } catch { /* private mode */ }
}

// Someone signed in may be this club's admin (or the site admin): then the API lists the comments with ids, and they
// get a delete button. -> the admin address of a programme's reviews and the list, or null. Visitors who never signed
// in ask nothing.
let directory = null;
async function managed(slug, programmeId) {
  if (!noted()) return null;
  directory ??= getJson('/api/admin/directory');
  const club = (await directory).body?.clubs?.find((c) => c.slug === slug);
  if (!club) return null;
  const url = `/api/admin/clubs/${club.id}/reviews/${programmeId}`;
  const res = await getJson(url);
  return res.ok ? { url, reviews: res.body.reviews } : null;
}

export function reviewBlock(slug, swim) {
  const url = `/api/clubs/${slug}/programmes/${swim.programme.id}`;
  let { reviews } = swim;
  let voted = myVote(swim);
  let admin = null; // set when the viewer may delete comments
  const votes = el('div', { class: 'votes' });
  const comments = el('div', {});
  const status = el('div', { 'aria-live': 'polite' });

  function draw() {
    votes.replaceChildren(...THUMBS.map(([vote, label]) => {
      const count = reviews[vote];
      const button = el('button', {
        type: 'button', class: 'vote', 'data-testid': `vote-${vote}`, 'aria-label': `${label}${count ? `, ${count}` : ''}`,
        'aria-pressed': String(voted === vote), ...(voted ? { disabled: true } : {}),
      }, thumb(vote), count ? el('span', { 'data-testid': `count-${vote}` }, String(count)) : null);
      button.addEventListener('click', () => cast(vote));
      return button;
    }));
    comments.replaceChildren(...(reviews.comments.length ? [el('ul', { class: 'comments', 'data-testid': 'comments' },
      ...reviews.comments.map((c) => el('li', { 'data-testid': 'comment' },
        el('p', { 'data-testid': 'comment-text' }, c.comment),
        el('small', {}, el('strong', { 'data-testid': 'comment-name' }, c.name), ` · ${formatDate(c.date)}`),
        admin && c.id ? deleteButton(c) : null)))] : []));
  }

  function deleteButton(c) {
    const button = el('button', { type: 'button', class: 'danger', 'data-testid': 'comment-delete', 'aria-label': `Delete the comment by ${c.name}` }, 'Delete');
    button.addEventListener('click', async () => {
      if (!window.confirm(`Delete the comment by ${c.name}?`)) return;
      button.disabled = true;
      const res = await deleteJson(`${admin}/${c.id}`);
      if (!res.ok) { button.disabled = false; status.replaceChildren(message(explain(res), 'error', 'review-error')); return; }
      status.replaceChildren();
      reviews = res.body.reviews;
      draw();
    });
    return button;
  }

  // The admin's own list is up to date (the public one may be a few seconds old) and carries the ids.
  async function refreshAdmin() {
    const found = await managed(slug, swim.programme.id);
    if (!found) return;
    admin = found.url;
    reviews = found.reviews;
    draw();
  }

  async function cast(vote) {
    voted = vote;
    draw(); // no second tap while it is being sent
    const res = await postJson(`${url}/vote`, { vote });
    if (res.ok) {
      rememberVote(swim, vote);
      reviews = res.body.reviews;
      status.replaceChildren();
      if (admin) refreshAdmin();
    } else {
      voted = null;
      status.replaceChildren(message(explain(res), 'error', 'review-error'));
    }
    draw();
  }

  const name = el('input', { name: 'name', required: true, maxlength: 40, autocomplete: 'nickname', 'data-testid': 'review-name' });
  const comment = el('textarea', { name: 'comment', required: true, maxlength: 500, rows: 4, 'data-testid': 'review-comment' });
  const send = el('button', { type: 'submit', 'data-testid': 'review-submit' }, 'Send');
  const sent = el('div', { 'aria-live': 'polite' });
  const form = el('form', { 'data-testid': 'review-form' },
    el('label', { class: 'field' }, el('span', {}, 'Your name'), name),
    el('label', { class: 'field' }, el('span', {}, 'Your comment'), comment, el('small', {}, 'Shown to everyone. Keep it friendly.')),
    // People never see this one; form-filling robots fill it in.
    el('label', { class: 'trap', 'aria-hidden': 'true' }, 'Website', el('input', { name: 'website', tabindex: -1, autocomplete: 'off' })),
    el('div', { class: 'actions' }, send), sent);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    send.disabled = true;
    const res = await postJson(`${url}/comments`, Object.fromEntries(new FormData(form)));
    send.disabled = false;
    if (!res.ok) return sent.replaceChildren(message(explain(res), 'error', 'review-error'));
    form.reset();
    reviews = res.body.reviews;
    sent.replaceChildren(message('Thanks for sharing!', 'success', 'review-thanks'));
    draw();
    return admin ? refreshAdmin() : undefined;
  });

  draw();
  refreshAdmin();
  return el('div', { class: 'reviews', 'data-testid': 'reviews' }, votes, status, comments,
    el('details', { class: 'set' }, el('summary', { 'data-testid': 'review-open' }, 'Tell us how you really feel'), el('div', { class: 'set-body' }, form)));
}
