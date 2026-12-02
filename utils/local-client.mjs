export async function localClient() {
  const url = process.env.PB_URL || 'http://127.0.0.1:8090';
  const host = new URL(url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(host.hostname) || host.protocol !== 'http:') throw new Error('Simulation and seeding refuse non-loopback targets.');
  const config = await fetch(`${url}/api/hottest/config`).then(r => r.json());
  if (config.local !== true) throw new Error('Backend must explicitly set HOTTEST_LOCAL=1.');
  const auth = await fetch(`${url}/api/hottest/local/host`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Rehearsal host' }) }).then(async r => { if (!r.ok) throw new Error(await r.text()); return r.json(); });
  const call = async (path, body, method = 'POST', token = auth.token) => {
    const r = await fetch(`${url}/api/hottest${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: token }, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await r.json(); if (!r.ok) throw new Error(JSON.stringify(data)); return data;
  };
  return { url, auth, call, config };
}
