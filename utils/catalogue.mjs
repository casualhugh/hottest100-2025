import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const normalise = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function sourceRows(source, year) {
  const ids = new Set();
  return Object.values(source).map(s => {
    const identity = `${normalise(s.title)}|${normalise(s.artist_name)}`;
    const id = s.spotify_track_id || `fallback_${createHash('sha256').update(identity).digest('hex').slice(0, 24)}`;
    if (ids.has(id)) throw new Error(`Duplicate identity: ${s.full_title}`);
    ids.add(id);
    return { id, year, source_key: s.spotify_track_id || `${s.title} | ${s.artist_name}`, name: s.title,
      artist: s.artist_name, game_rule: '', aliases: (s.artists || []).map(a => a.title),
      searchable_name: normalise(s.title), searchable_artist: normalise(s.artist_name) };
  });
}
const columns = ['id', 'year', 'source_key', 'name', 'artist', 'game_rule'];
export function toCsv(rows) { return '\uFEFF' + [columns, ...rows.map(r => columns.map(c => r[c] ?? ''))].map(r => r.map(v => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\r\n') + '\r\n'; }
export function parseCsv(raw, { required = columns } = {}) {
  const rows = []; let row = [], cell = '', quote = false;
  raw = raw.replace(/^\uFEFF/, '');
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === '"') { if (quote && raw[i + 1] === '"') { cell += '"'; i++; } else quote = !quote; }
    else if (c === ',' && !quote) { row.push(cell); cell = ''; }
    else if ((c === '\n' || c === '\r') && !quote) {
      if (c === '\r' && raw[i + 1] === '\n') i++;
      row.push(cell); if (row.some(Boolean)) rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (quote) throw new Error('Unclosed quoted CSV cell.');
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const header = rows.shift() || [];
  if (!required.every(c => header.includes(c))) throw new Error('CSV needs columns: ' + required.join(', '));
  return rows.map(r => Object.fromEntries(header.map((c, i) => [c, r[i] || ''])));
}
export function applyRules(rows, rules) {
  const byId = new Map();
  for (const r of rules) {
    if (byId.has(r.id)) throw new Error(`Duplicate rule row: ${r.id}`);
    byId.set(r.id, r);
  }
  for (const r of rules) if (!rows.some(s => s.id === r.id && Number(r.year) === s.year)) throw new Error(`Unknown song/year in rules: ${r.id}`);
  return rows.map(s => ({ ...s, game_rule: (byId.get(s.id)?.game_rule || '').trim() }));
}
async function main() {
  const [action = 'export', input = '2026-list.json', yearArg = '2026', rulePath = 'data/rules-2026.csv'] = process.argv.slice(2);
  const year = Number(yearArg); if (!Number.isInteger(year) || year < 2020 || year > 2100) throw new Error('Invalid year.');
  let rows = sourceRows(JSON.parse(await readFile(input, 'utf8')), year);
  await mkdir('data', { recursive: true });
  if (action === 'export') {
    // Never overwrite manual work. Use a new path explicitly for a fresh export.
    await writeFile(rulePath, toCsv(rows), { flag: 'wx' });
    console.log(`Created ${rulePath}: ${rows.length} songs. Existing rule files are never overwritten.`);
  } else if (action === 'build') {
    rows = applyRules(rows, parseCsv(await readFile(rulePath, 'utf8')));
    const output = `frontend/public/catalogue-${year}.json`;
    await mkdir('frontend/public', { recursive: true });
    await writeFile(output, JSON.stringify(rows));
    await writeFile(`data/import-${year}.json`, JSON.stringify(rows, null, 2));
    console.log(`${rows.length} songs, ${rows.filter(r => !r.game_rule).length} missing rules; generated ${output} and backend import payload.`);
  } else throw new Error('Use export or build.');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message); process.exitCode = 1; });
