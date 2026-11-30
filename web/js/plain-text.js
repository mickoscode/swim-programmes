// Programmes and collections as plain text, exactly as their authors typed them.
import { metres } from './format.js';

export function programmeText(p) {
  const head = [p.title, p.author ? `by ${p.author}` : '', metres(p.distance)].filter(Boolean).join('\n');
  return `${head}\n\n${p.details}`;
}

export function collectionText(collection, programmes) {
  const head = [collection.name, collection.details].filter(Boolean).join('\n\n');
  return [head, ...programmes.map(programmeText)].join('\n\n---\n\n');
}
