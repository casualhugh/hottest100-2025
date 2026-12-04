import { readFile } from 'node:fs/promises';
const url = process.env.PB_URL;
const token = process.env.PB_ADMIN_TOKEN;
const rows = JSON.parse(await readFile(process.argv[2] || 'data/import-2026.json', 'utf8'));
if (!process.argv.includes('--apply')) { console.log(`Preview: ${rows.length} songs; ${rows.filter(s => !s.game_rule).length} missing rules. Add --apply to import.`); process.exit(0); }
if (!url || !token) throw new Error('Set PB_URL and PB_ADMIN_TOKEN in your environment; never put the token in frontend settings.');
for (const row of rows) {
  const endpoint = `${url}/api/collections/songs/records`;
  const existing = await fetch(`${endpoint}/${row.id}`, { headers: { Authorization: token } });
  if (!existing.ok && existing.status !== 404) throw new Error(`Cannot inspect song: ${existing.status}`);
  const response = await fetch(existing.ok ? `${endpoint}/${row.id}` : endpoint, { method: existing.ok ? 'PATCH' : 'POST',
    headers: { Authorization: token, 'Content-Type': 'application/json' }, body: JSON.stringify(row) });
  if (!response.ok) throw new Error(`Import failed for ${row.id}: ${await response.text()}`);
}
console.log(`Imported ${rows.length} songs.`);
