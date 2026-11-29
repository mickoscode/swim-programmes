// Under a programme on the next swim page: thumbs up and down, "Tell us how you really feel", and what others said.
import { postJson } from './api.js';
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

export function reviewBlock(slug, swim) {
  const url = `/api/clubs/${slug}/programmes/${swim.programme.id}`;
  let { reviews } = swim;
  let voted = myVote(swim);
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
        el('small', {}, el('strong', { 'data-testid': 'comment-name' }, c.name), ` · ${formatDate(c.date)}`))))] : []));
  }

  async function cast(vote) {
    voted = vote;
    draw(); // no second tap while it is being sent
    const res = await postJson(`${url}/vote`, { vote });
    if (res.ok) {
      rememberVote(swim, vote);
      reviews = res.body.reviews;
      status.replaceChildren();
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
    return draw();
  });

  draw();
  return el('div', { class: 'reviews', 'data-testid': 'reviews' }, votes, status, comments,
    el('details', { class: 'set' }, el('summary', { 'data-testid': 'review-open' }, 'Tell us how you really feel'), el('div', { class: 'set-body' }, form)));
}
