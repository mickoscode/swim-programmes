// A basic filter for rude words in swimmers' reviews. It catches the obvious (including l33t spelling, repeated or
// spaced out letters and * for a letter) and is not meant to beat someone determined.

// Rude wherever they appear, even inside a longer word.
const ANYWHERE = ['fuck', 'motherf'];
// Rude as a word of their own, also with a common ending (so "class", "cockatoo" and "Scunthorpe" are fine).
const WORDS = [
  'arsehole', 'asshole', 'bastard', 'bitch', 'bollock', 'bullshit', 'chink', 'cock', 'cocksucker', 'coon', 'cum', 'cunt', 'dick', 'dickhead',
  'fag', 'faggot', 'fck', 'fuk', 'gook', 'jizz', 'kike', 'nigga', 'nigger', 'paki', 'penis', 'porn', 'prick', 'pussy', 'rape', 'rapist', 'retard',
  'shit', 'shithead', 'slut', 'spastic', 'spaz', 'tits', 'tranny', 'twat', 'wank', 'whore',
];
const ENDINGS = ['', 's', 'es', 'ed', 'd', 'er', 'ers', 'ing', 'in', 'y', 'ty', 'ting', 'ted', 'head', 'heads', 'face'];
const RUDE = new Set(WORDS.flatMap((w) => ENDINGS.map((e) => w + e)));
const LOOKALIKES = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };

function words(text) {
  const plain = String(text).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  const found = [];
  let letters = ''; // single characters in a row: "s h i t"
  // The run may start or end with a real one-letter word: "a s h i t".
  const spelledOut = () => { if (letters.length > 2) found.push(letters, letters.slice(1), letters.slice(0, -1)); letters = ''; };
  for (const raw of plain.split(/[^a-z0-9@$!*]+/)) {
    // "!" at the end of a word is punctuation; numbers on their own stay numbers.
    let word = raw.replace(/!+$/, '');
    if (/[a-z]/.test(word)) word = word.replace(/[013457@$!]/g, (c) => LOOKALIKES[c]);
    if (word.length === 1) { letters += word; continue; }
    spelledOut();
    if (word) found.push(word);
  }
  spelledOut();
  return found;
}

export function isRude(text) {
  return words(text).some((word) => {
    // Three or more of a letter become one ("shiiit"); two stay, so real words keep their spelling.
    const forms = [word, word.replace(/(.)\1{2,}/g, '$1'), word.replace(/(.)\1{2,}/g, '$1$1')];
    const squeezed = word.replace(/(.)\1+/g, '$1');
    if (ANYWHERE.some((bad) => squeezed.includes(bad))) return true;
    if (forms.some((f) => RUDE.has(f))) return true;
    // "sh*t": a star stands for any letter.
    if (!/[a-z]\*+[a-z]|^\*?[a-z]+\*+$/.test(word)) return false;
    const pattern = new RegExp(`^${word.replace(/\*/g, '[a-z]')}$`);
    return [...ANYWHERE, ...WORDS].some((bad) => pattern.test(bad));
  });
}
