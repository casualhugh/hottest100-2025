import { readFile } from 'node:fs/promises';
const url = process.env.PB_URL?.replace(/\/$/, '');
const token = process.env.PB_ADMIN_TOKEN;
const args = process.argv.slice(2);
const rows = JSON.parse(await readFile(args.find(arg => !arg.startsWith('--')) || 'data/import-2026.json', 'utf8'));
const apply = args.includes('--apply');
const overwrite = args.includes('--overwrite-rules');
if (!apply && !overwrite) {
  console.log(`Preview: ${rows.length} songs; ${rows.filter(s => !s.game_rule?.trim()).length} blank rules in the file. Existing PocketBase rules will be preserved. Add --apply to import.`);
  process.exit(0);
}
if (!url || !token) throw new Error('Set PB_URL and PB_ADMIN_TOKEN in your environment; never put the token in frontend settings.');
const endpoint = `${url}/api/collections/songs/records`;
const headers = { Authorization: token, 'Content-Type': 'application/json' };
async function inspect(row) {
  const response = await fetch(`${endpoint}/${encodeURIComponent(row.id)}`, { headers });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Cannot inspect song: ${response.status}`);
  const current = await response.json();
  if (current.year !== row.year) throw new Error(`Song ${row.id} already belongs to year ${current.year}.`);
  return current;
}
if (overwrite) {
  let changed = 0, replaced = 0, cleared = 0, created = 0;
  for (const row of rows) {
    const current = await inspect(row);
    if (!current) created++;
    else if (current.game_rule !== row.game_rule) {
      changed++;
      if (current.game_rule.trim()) {
        replaced++;
        if (!row.game_rule?.trim()) cleared++;
      }
    }
  }
  console.log(`Rule overwrite preview: ${created} new songs, ${changed} existing rules changed, ${replaced} nonblank rules overwritten (including ${cleared} cleared).`);
  if (!apply) process.exit(0);
}
for (const row of rows) {
  const current = await inspect(row);
  const payload = { ...row };
  if (current && !overwrite) delete payload.game_rule;
  const response = await fetch(current ? `${endpoint}/${encodeURIComponent(row.id)}` : endpoint, {
    method: current ? 'PATCH' : 'POST', headers, body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`Import failed for ${row.id}: ${await response.text()}`);
}
console.log(`Imported ${rows.length} songs.`);
