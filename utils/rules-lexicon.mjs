// Generate only the word relationships used by the editor. Keep WordNet's
// original redistribution notice in the generated asset.
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(new URL('../frontend/package.json', import.meta.url));
const { path: dictionary } = require('wordnet-db');
const read = file => readFile(path.join(dictionary, file), 'utf8');
const parts = { 1: 'n', 2: 'v', 3: 'a', 4: 'r', 5: 'a' };
const relations = new Set(['@', '~', '&', '^', '+', '%p', '#p', '=']);
const words = new Map();
const senses = new Map();
const synsets = new Map();
const normalize = word => word.toLowerCase().replaceAll('_', ' ');
const [senseFile, ...dataFiles] = await Promise.all(['index.sense', 'data.noun', 'data.verb', 'data.adj', 'data.adv'].map(read));
for (const line of senseFile.trimEnd().split(/\r?\n/)) {
  const [key, offset, , count] = line.split(/\s+/);
  const [lemma, type] = key.split('%');
  const word = normalize(lemma);
  if (!/^[a-z][a-z' -]{2,32}$/.test(word)) continue;
  const id = parts[type[0]] + offset;
  const entries = senses.get(word) || [];
  entries.push({ id, count: Number(count) });
  senses.set(word, entries);
  words.set(word, (words.get(word) || 0) + Number(count));
}
for (const file of dataFiles) {
  for (const line of file.split(/\r?\n/)) {
    if (!/^\d{8} /.test(line)) continue;
    const fields = line.split(' | ')[0].split(/\s+/);
    const size = Number.parseInt(fields[3], 16);
    const lemmas = Array.from({ length: size }, (_, i) => normalize(fields[4 + i * 2])).filter(word => words.has(word));
    const pointers = [];
    const start = 4 + size * 2;
    for (let i = start + 1; i < start + 1 + Number(fields[start]) * 4; i += 4) {
      if (relations.has(fields[i])) pointers.push(fields[i + 2] + fields[i + 1]);
    }
    synsets.set((fields[2] === 's' ? 'a' : fields[2]) + fields[0], { lemmas, pointers });
  }
}

const rank = (a, b) => (words.get(b) || 0) - (words.get(a) || 0) || a.localeCompare(b, 'en');
const index = Object.create(null);
for (const [word, entries] of senses) {
  // Include less frequent untagged base words when the dictionary offers synonyms.
  const relevant = entries.sort((a, b) => b.count - a.count).slice(0, 3).map(entry => synsets.get(entry.id)).filter(Boolean);
  const synonyms = [...new Set(relevant.flatMap(entry => entry.lemmas))].filter(term => term !== word).sort(rank).slice(0, 7);
  if (!words.get(word) && !synonyms.some(term => words.get(term) > 1)) continue;
  const related = [...new Set(relevant.flatMap(entry => entry.pointers).flatMap(id => synsets.get(id)?.lemmas || []))]
    .filter(term => term !== word && !synonyms.includes(term) && words.get(term) > 1 && !['act', 'entity', 'object', 'state', 'change'].includes(term))
    .sort(rank).slice(0, 5);
  if (synonyms.length || related.length) index[word] = [synonyms, related];
}

const license = dataFiles[0].split(/\r?\n/).slice(0, 29).map(line => line.replace(/^\s*\d+ ?/, '').trimEnd()).join('\n');
const asset = JSON.stringify({ source: 'Princeton WordNet 3.1', license, index });
await writeFile(new URL('../frontend/public/rules-wordnet-3.1.json', import.meta.url), asset);
console.log(`Prepared WordNet 3.1 search index (${Object.keys(index).length} entries, ${Math.round(Buffer.byteLength(asset) / 1024)} KiB before compression).`);
