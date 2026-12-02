import { readFile } from 'node:fs/promises';
import { localClient } from './local-client.mjs';
const { call, config } = await localClient();
const songs = JSON.parse(await readFile(`data/import-${config.event.year}.json`, 'utf8'));
const seconds = Number(process.argv[2] || 15);
if (!Number.isFinite(seconds) || seconds < 2 || seconds > 600) throw new Error('Use 2–600 seconds between tracks.');
console.log('Local rehearsal started; Ctrl+C stops playback.');
let position = 100;
for (const song of songs.slice(0, 100)) {
  await call('/local/simulate', { song: song.id, position, phase: 'live' });
  console.log(`#${position}: ${song.artist} — ${song.name}`); position--;
  await new Promise(resolve => setTimeout(resolve, seconds * 1000));
}
