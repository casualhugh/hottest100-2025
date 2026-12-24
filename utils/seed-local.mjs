import { readFile } from 'node:fs/promises';
import { localClient } from './local-client.mjs';
const { call, config } = await localClient();
const songs = JSON.parse(await readFile(`data/import-${config.event.year}.json`, 'utf8'));
const overwrite_rules = process.argv.includes('--overwrite-rules');
for (let i = 0; i < songs.length; i += 100) await call('/local/catalogue', { songs: songs.slice(i, i + 100), overwrite_rules });
console.log(`Seeded ${songs.length} songs into the local rehearsal backend.`);
