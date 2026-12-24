import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';

const base = process.argv[2];
assert.ok(base === '/' || base === '/_', 'Expected app base / or /_');
const dist = resolve(import.meta.dirname, '../frontend/dist');
const html = await readFile(resolve(dist, 'index.html'), 'utf8');
assert.ok(html.includes(`name="app-base" content="${base}"`), `Build must select ${base}`);
assert.equal(html.includes('noindex, nofollow'), base === '/_', 'Unexpected indexing mode');
const site = 'https://www.hottest100game.com';
for (const page of ['', 'how-to-play', 'privacy-policy', 'terms-of-service']) {
  const publicHtml = await readFile(resolve(dist, page, 'index.html'), 'utf8');
  assert.ok(publicHtml.includes(`<link rel="canonical" href="${site}/${page}"`), `Missing canonical for /${page}`);
  assert.ok(publicHtml.includes('name="description"'), `Missing description for /${page}`);
  assert.ok(publicHtml.includes(`property="og:image" content="${site}/icon.png"`), `Missing Open Graph thumbnail for /${page}`);
  assert.ok(publicHtml.includes(`name="twitter:image" content="${site}/icon.png"`), `Missing X thumbnail for /${page}`);
  assert.ok(!publicHtml.includes('<div id="root"></div>'), `Empty public HTML for /${page}`);
  assert.equal(publicHtml.includes('noindex, nofollow'), base === '/_', `Unexpected indexing for /${page}`);
}
const guide = await readFile(resolve(dist, 'how-to-play/index.html'), 'utf8');
const shareImage = await readFile(resolve(dist, 'icon.png'));
assert.ok(shareImage.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'Share image must be a PNG');
assert.equal(shareImage.readUInt32BE(16), 512, 'Share image width must match metadata');
assert.equal(shareImage.readUInt32BE(20), 512, 'Share image height must match metadata');
assert.ok(guide.includes('Set up your Hottest 100 drinking game') && guide.includes('Your votes:'), 'Missing static game instructions');
assert.ok(!html.includes('class="countdown"'), 'Live countdown must not be frozen into static HTML');
const app = await readFile(resolve(dist, 'app.html'), 'utf8');
assert.ok(app.includes('noindex, nofollow') && !app.includes('rel="canonical"'), 'Interactive routes need their own non-indexable shell');
const robots = await readFile(resolve(dist, 'robots.txt'), 'utf8');
assert.ok(robots.includes('User-agent: *\nAllow: /') && robots.includes(`Sitemap: ${site}/sitemap.xml`), 'Missing crawler access or sitemap');
const sitemap = await readFile(resolve(dist, 'sitemap.xml'), 'utf8');
assert.equal(sitemap.includes(`<loc>${site}/how-to-play</loc>`), base === '/', 'Preview URLs must not enter the sitemap');
const llms = await readFile(resolve(dist, 'llms.txt'), 'utf8');
assert.ok(llms.startsWith('# Hottest 100 The Game'), 'Missing optional LLM index');
assert.equal(llms.includes(`${site}/how-to-play`), base === '/', 'Only launched builds should publish the LLM page index');
const data = JSON.parse(/<script id="site-structured-data" type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1]);
assert.ok(data['@graph'].some(item => item['@type'] === 'WebApplication'), 'Missing game structured data');
const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)].map(match => match[1]);
assert.ok(assets.some(asset => asset.endsWith('.js')), 'Missing application bundle');
for (const asset of [...assets, '/event-config.json', '/ocr/worker.min.js', '/ocr/lang/eng.traineddata.gz', '/ocr/core/tesseract-core-simd-lstm.wasm']) {
  await access(resolve(dist, `.${asset}`));
}
JSON.parse(await readFile(resolve(dist, 'event-config.json'), 'utf8'));
const lexicon = JSON.parse(await readFile(resolve(dist, 'rules-wordnet-3.1.json'), 'utf8'));
assert.ok(lexicon.license.includes('WordNet 3.1 Copyright') && lexicon.index.freeze, 'Missing WordNet index or attribution');
console.log(`Verified ${base} build, static public pages, metadata, crawler files, app shell, application assets, local OCR assets and WordNet index.`);
// The song catalogue is deliberately provided separately, never committed to Git.
const event = JSON.parse(await readFile(resolve(dist, 'event-config.json'), 'utf8'));
try {
  await access(resolve(dist, `catalogue-${event.year}.json`));
} catch {
  console.warn(`Static catalogue for ${event.year} is absent. Ensure the live PocketBase songs collection is imported for the automatic fallback (see README.md).`);
}
