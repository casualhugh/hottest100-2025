import { writeFile } from 'node:fs/promises';
const url = process.env.PB_URL || 'http://127.0.0.1:8090';
const r = await fetch(`${url}/api/hottest/config`, { signal: AbortSignal.timeout(10000) });
if (!r.ok) throw new Error(`Configuration fetch failed: ${r.status}`);
const { event } = await r.json();
const keys = ['title', 'year', 'starts_at', 'ends_at', 'enabled', 'phase', 'finished_message', 'default_delay', 'session'];
if (!event || !Number.isFinite(Date.parse(event.starts_at)) || !Number.isFinite(Date.parse(event.ends_at))) throw new Error('Invalid event configuration.');
const snapshot = Object.fromEntries(keys.map(k => [k, event[k]]));
// Never freeze a temporary live override into an indefinitely live off-season page.
if (snapshot.phase === 'live') snapshot.phase = 'auto';
await writeFile('frontend/public/event-config.json', JSON.stringify(snapshot, null, 2) + '\n');
console.log('Updated static public configuration. Build/publish the frontend before backend teardown.');
