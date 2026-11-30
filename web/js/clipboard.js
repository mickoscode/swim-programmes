// A button that puts text on the clipboard and says so. The text may still be loading when the button is pressed.
import { el } from './dom.js';
import { icon, iconButton } from './icons.js';

// Safari only allows copying during the tap itself, so the clipboard is claimed at once and handed the text when it
// arrives. Other browsers without that way of writing wait for the text first.
async function write(text) {
  if (window.ClipboardItem && navigator.clipboard?.write) {
    const blob = text.then((t) => new Blob([t], { type: 'text/plain' }));
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
    return;
  }
  await navigator.clipboard.writeText(await text);
}

let toast = null;
function say(message) {
  toast?.remove();
  toast = el('div', { class: 'toast', role: 'status', 'data-testid': 'toast' }, message);
  document.body.append(toast);
  const shown = toast;
  setTimeout(() => shown.remove(), 2500);
}

// If the browser refuses, the text is shown ready to be copied by hand.
function showByHand(text) {
  const area = el('textarea', { readonly: true, rows: 8, 'data-testid': 'copy-by-hand', 'aria-label': 'Text to copy' });
  area.value = text;
  const dialog = el('dialog', { class: 'by-hand' }, el('p', {}, 'Your browser would not copy it. Select the text and copy it:'), area,
    el('form', { method: 'dialog' }, el('button', {}, 'Close')));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  area.select();
}

// getText: () -> text (or a promise of it; null when it could not be loaded).
export function copyButton({ name, label, testId, done, getText }) {
  const button = iconButton(name, label, testId);
  button.addEventListener('click', async () => {
    const text = Promise.resolve(getText()).then((t) => { if (t === null) throw new Error('not loaded'); return t; });
    text.catch(() => {});
    try {
      await write(text);
      button.replaceChildren(icon('done'));
      setTimeout(() => button.replaceChildren(icon(name)), 2000);
      say(done);
    } catch {
      try { showByHand(await text); } catch { say('Could not load that. Please try again.'); }
    }
  });
  return button;
}
