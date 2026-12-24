import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';

const base = process.argv[2];
assert.ok(base === '/' || base === '/_', 'Expected app base / or /_');
const dist = resolve(import.meta.dirname, '../frontend/dist');
const html = await readFile(resolve(dist, 'index.html'), 'utf8');
assert.ok(html.includes(`name="app-base" content="${base}"`), `Build must select ${base}`);
assert.equal(html.includes('noindex, nofollow'), base === '/_', 'Unexpected indexing mode');
const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)].map(match => match[1]);
assert.ok(assets.some(asset => asset.endsWith('.js')), 'Missing application bundle');
for (const asset of [...assets, '/event-config.json', '/ocr/worker.min.js', '/ocr/lang/eng.traineddata.gz', '/ocr/core/tesseract-core-simd-lstm.wasm']) {
  await access(resolve(dist, `.${asset}`));
}
JSON.parse(await readFile(resolve(dist, 'event-config.json'), 'utf8'));
const lexicon = JSON.parse(await readFile(resolve(dist, 'rules-wordnet-3.1.json'), 'utf8'));
assert.ok(lexicon.license.includes('WordNet 3.1 Copyright') && lexicon.index.freeze, 'Missing WordNet index or attribution');
console.log(`Verified ${base} build, indexing mode, application assets, local OCR assets and WordNet index.`);
// The song catalogue is deliberately provided separately, never committed to Git.
const event = JSON.parse(await readFile(resolve(dist, 'event-config.json'), 'utf8'));
try {
  await access(resolve(dist, `catalogue-${event.year}.json`));
} catch {
  console.warn(`Static catalogue for ${event.year} is absent. Ensure the live PocketBase songs collection is imported for the automatic fallback (see README.md).`);
}
