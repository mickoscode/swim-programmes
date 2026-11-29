// A small, safe Markdown renderer for programmes and descriptions: "- " bullets, **bold**, *italic* or _italic_,
// __underline__, line breaks and emojis; web links only where asked for. Everything becomes text nodes: HTML written
// in the text is shown as it is.
import { el } from './dom.js';

const MARKS = [
  { re: /\*\*(?=\S)(.+?)(?<=\S)\*\*/u, tag: 'strong' },
  { re: /(?<![\p{L}\p{N}_])__(?=\S)(.+?)(?<=\S)__(?![\p{L}\p{N}_])/u, tag: 'u' },
  { re: /(?<![*\p{L}\p{N}])\*(?=[^\s*])([^*]+?)(?<=\S)\*(?![*\p{L}\p{N}])/u, tag: 'em' },
  { re: /(?<![\p{L}\p{N}_])_(?=[^\s_])([^_]+?)(?<=\S)_(?![\p{L}\p{N}_])/u, tag: 'em' },
];
// [text](https://…) or a bare https://… address.
const LINK = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]{1,500})\)|(https?:\/\/[^\s<>()\]]{1,500}[^\s<>()\].,;:!?'"])/;

// Children are appended, never spread into el(), so text can only ever become text.
function wrap(tag, children) {
  const node = el(tag);
  node.append(...children);
  return node;
}

const link = (href, label) => el('a', { href, target: '_blank', rel: 'noopener noreferrer nofollow' }, label);

// The earliest mark or link in the text is rendered, then what surrounds it, recursively.
function inline(text, links) {
  let best = null;
  if (links) {
    const m = LINK.exec(text);
    if (m) best = { m, node: () => link(m[2] ?? m[3], m[1] ?? m[3]) };
  }
  for (const { re, tag } of MARKS) {
    const m = re.exec(text);
    if (m && (!best || m.index < best.m.index)) best = { m, node: () => wrap(tag, inline(m[1], links)) };
  }
  if (!best) return text ? [text] : [];
  const { m } = best;
  return [...(m.index ? [text.slice(0, m.index)] : []), best.node(), ...inline(text.slice(m.index + m[0].length), links)];
}

export function renderMarkdown(source, { links = false } = {}) {
  const root = el('div', { class: 'markdown' });
  let list = null;
  let para = null;
  for (const line of String(source ?? '').split(/\r?\n/)) {
    // "* - note" is a line that starts with an asterisk, not a bullet.
    const bullet = /^\s*[-*•]\s+(?!-\s)(.*)$/.exec(line);
    if (bullet) {
      para = null;
      if (!list) root.append(list = el('ul'));
      list.append(wrap('li', inline(bullet[1], links)));
    } else if (!line.trim()) {
      list = null;
      para = null;
    } else {
      list = null;
      if (!para) root.append(para = el('p'));
      else para.append(el('br'));
      para.append(...inline(line.trim(), links));
    }
  }
  return root;
}
