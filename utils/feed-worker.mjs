// Production metadata poller. No synthetic input and no database credentials.
const url = process.env.PB_URL || 'http://127.0.0.1:8090';
const key = process.env.HOTTEST_FEED_KEY;
if (!key || key.length < 32) throw new Error('Set HOTTEST_FEED_KEY to the same 32+ character secret as PocketBase.');
const origin = new URL(url);
if (origin.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)) throw new Error('Use HTTPS for remote API connections.');
let stopped = false; process.on('SIGINT', () => { stopped = true; }); process.on('SIGTERM', () => { stopped = true; });
while (!stopped) {
  try {
    const r = await fetch(`${url}/api/hottest/feed/poll`, { method: 'POST', headers: { 'X-Feed-Key': key }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(`Feed trigger returned ${r.status}`);
  } catch (e) { console.error(new Date().toISOString(), e.message); }
  await new Promise(resolve => setTimeout(resolve, 10000));
}
