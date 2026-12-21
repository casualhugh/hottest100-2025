import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { request } from 'node:http';
import { Studio, validate, csvObjects, textKey } from '../rule-studio/core.mjs';
import { Worker } from '../rule-studio/worker.mjs';
import { start } from '../rule-studio/server.mjs';
import { toCsv, sourceRows, parseCsv, applyRules } from '../utils/catalogue.mjs';

function fixture(t, { existing = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'hottest-studio-'));
  mkdirSync(join(root, 'data'));
  const source = { a: { title: 'Luck', artist_name: 'Example & Mate', artists: [{ title: 'Example', spotify_artist_id: 'artist1' }, { title: 'Mate' }] }, b: { title: 'Other', artist_name: 'New Artist', artists: [{ title: 'New Artist' }], spotify_track_id: 'second' } };
  writeFileSync(join(root, '2026-list.json'), JSON.stringify(source));
  const rows = sourceRows(source, 2026); if (existing) rows[0].game_rule = 'Keep this editorial work';
  writeFileSync(join(root, 'data/rules-2026.csv'), toCsv(rows));
  writeFileSync(join(root, 'with_rules.csv'), 'title,artist_name,game_rule,artist_0,artist_id_0\nOld,Example,"Wear denim, earn a point",Example,artist1\n');
  writeFileSync(join(root, 'data/output_merged.json'), JSON.stringify([{ title: 'Archive', artist_name: 'Mate', artists: ['Mate'], rule: 'Wave to a mate for a point.' }]));
  const cleanup = () => {
    if (!resolve(root).startsWith(resolve(tmpdir()) + '\\') && !resolve(root).startsWith(resolve(tmpdir()) + '/')) throw Error('Test cleanup outside temporary directory');
    rmSync(root, { recursive: true, force: true });
  };
  return { root, rows, source, cleanup };
}
function fakeModel() {
  let count = 0;
  return async (_url, request) => {
    const payload = JSON.parse(request.body), prompt = JSON.parse(payload.messages[1].content);
    count++;
    return new Response(JSON.stringify({ message: { content: JSON.stringify({ text: `Invent lucky pose number ${count}. Vote for a winner.`, mechanic: `pose ${count}`, source: prompt.choice.startsWith('Literal') ? 'Artist-name joke' : 'Mini-game', seconds: 30, history_id: null }) } }));
  };
}

test('import preserves stable IDs, existing editorial rules, full legacy CSV columns and collaboration retrieval', t => {
  const f = fixture(t, { existing: true }), db = new Studio(':memory:'); t.after(() => { db.db.close(); f.cleanup(); });
  assert.equal(db.import(f.root, 2026), 2);
  assert.equal(db.get(2026, f.rows[0].id).approved.text, 'Keep this editorial work');
  assert.equal(db.archive().length, 2);
  assert.equal(db.archive().find(x => x.year === 2025).artists[0].spotify_artist_id, 'artist1');
  assert.equal(db.history(db.all(2026)[0])[0].score, 10);
  assert.equal(csvObjects('a,b,c,d,e,f,g,h\n1,2,3,4,5,6,7,8\n')[0].h, '8');
  db.review(2026, f.rows[0].id, 'manual', { text: 'Edited here' }); db.import(f.root, 2026);
  assert.equal(db.get(2026, f.rows[0].id).approved.text, 'Edited here');
});

test('drafts survive restart; manual approval excludes a song from queue; approved-only CSV round trips', t => {
  const f = fixture(t), path = join(f.root, 'data/test.sqlite'); let db = new Studio(path); db.import(f.root, 2026);
  db.review(2026, f.rows[0].id, 'draft', { text: 'Unfinished, "idea"\nnext line' }); db.db.close();
  db = new Studio(path); t.after(() => { db.db.close(); f.cleanup(); });
  assert.match(db.get(2026, f.rows[0].id).draft, /next line/);
  db.review(2026, f.rows[0].id, 'manual', { text: 'Manual, "winner"\nUnicode: 🎉' });
  assert.equal(db.queue(2026, { count: 100 }), 1);
  assert.equal(db.coverage(2026).manual, 1);
  const csv = toCsv(db.all(2026).filter(s => s.approved).map(s => ({ ...s, game_rule: s.approved.text })));
  const built = applyRules(sourceRows(f.source, 2026), parseCsv(csv));
  assert.equal(built[0].game_rule, 'Manual, "winner"\nUnicode: 🎉'); assert.equal(built[1].game_rule, '');
});

test('offline model preserves independent classic and valid slots; retries retain rejections and edit history', async t => {
  const f = fixture(t), db = new Studio(':memory:'); t.after(() => { db.db.close(); f.cleanup(); }); db.import(f.root, 2026);
  const id = f.rows[0].id;
  db.queue(2026, { song: id });
  await new Worker(db, { fetcher: async () => { throw Error('fetch failed'); } }).tick();
  let s = db.get(2026, id); assert.equal(s.sets[0].options.length, 1); assert.equal(s.sets[0].errors.length, 2);
  const classic = s.sets[0].options[0]; db.review(2026, id, 'reject', { candidate: classic.id, reason: 'not funny', note: 'Try a song hook' });
  db.queue(2026, { song: id, slot: 0 }); await new Worker(db, { fetcher: fakeModel() }).tick();
  s = db.get(2026, id); const c = s.sets.at(-1).options.find(c => c.slot === 0);
  assert.ok(c); assert.equal(s.sets.at(-1).options.find(c => c.slot === 2).rejected, true);
  db.review(2026, id, 'approve', { candidate: c.id, text: 'Edited version' });
  s = db.get(2026, id); assert.equal(s.approved.original, c.text); assert.equal(s.events.filter(e => e.action === 'reject').length, 1);
  db.review(2026, id, 'reopen'); db.review(2026, id, 'rejectAll'); assert.equal(db.state(db.get(2026, id)), 'generation errors');
});

test('independent retries preserve valid choices and never silently resurface rejected wording', async t => {
  const f = fixture(t), db = new Studio(':memory:'); t.after(() => { db.db.close(); f.cleanup(); }); db.import(f.root, 2026);
  const id = f.rows[0].id, fetcher = fakeModel(), worker = new Worker(db, { fetcher });
  db.queue(2026, { song: id }); await worker.tick(); let s = db.get(2026, id);
  assert.equal(s.sets[0].options.length, 3); assert.equal(new Set(s.sets[0].options.map(c => textKey(c.text))).size, 3);
  const c = s.sets[0].options.find(c => c.slot === 0), other = s.sets[0].options.find(c => c.slot === 1);
  db.review(2026, id, 'reject', { candidate: c.id, reason: 'bad song fit' }); db.queue(2026, { song: id, slot: 0, parent: c.id }); await worker.tick();
  s = db.decorate(db.get(2026, id)); const next = s.sets.at(-1).options.find(c => c.slot === 0);
  assert.equal(s.sets.at(-1).options.find(c => c.slot === 1).id, other.id);
  assert.equal(next.variationRejections[0].reason, 'bad song fit');
  // Deliberate change of mind keeps the old rejection event.
  db.review(2026, id, 'approve', { candidate: c.id }); assert.equal(db.get(2026, id).events.filter(e => e.action === 'reject').length, 1);
});

test('restart resumes unfinished set without losing a completed choice', async t => {
  const f = fixture(t), path = join(f.root, 'data/restart.sqlite'); let db = new Studio(path); db.import(f.root, 2026);
  const id = f.rows[0].id; db.queue(2026, { song: id });
  const choice = { id: 'saved', slot: 2, set: 'partial', text: 'Play your neighbour once at rock-paper-scissors.', source: 'Classic', mechanic: 'rps', seconds: 15 };
  db.change(2026, id, s => s.sets.push({ id: 'partial', at: new Date().toISOString(), options: [choice], errors: [] }));
  db.db.prepare("UPDATE jobs SET status='running',set_id='partial'").run(); db.db.close();
  db = new Studio(path); db.recover(); t.after(() => { db.db.close(); f.cleanup(); }); await new Worker(db, { fetcher: fakeModel() }).tick();
  const s = db.get(2026, id); assert.equal(s.sets.length, 1); assert.equal(s.sets[0].options.length, 3); assert.equal(s.sets[0].options.find(c => c.slot === 2).id, 'saved');
});

test('validation excludes broken, unsafe, overlong and over-duration suggestions', () => {
  for (const text of ['Fill %d cups', 'Chug your drink', 'Text your ex for a point', 'Broken \uFFFD']) assert.throws(() => validate({ text, mechanic:'test', seconds:20 }));
  assert.throws(() => validate({ text:'A quick game', mechanic:'test', seconds:61 }));
  assert.ok(validate({ text: 'a '.repeat(21), mechanic:'test', seconds:30 }).warning);
});

test('manual approval during a model request remains active and cancels the job', async t => {
  const f = fixture(t), db = new Studio(':memory:'); t.after(() => { db.db.close(); f.cleanup(); }); db.import(f.root,2026);
  const id = f.rows[0].id; let release, entered;
  const pending = new Promise(r => { entered = r; });
  const worker = new Worker(db,{fetcher:async () => { entered(); return new Promise(r => { release = r; }); }});
  db.queue(2026,{song:id}); const task = worker.tick(); await pending;
  db.review(2026,id,'manual',{text:'Manual decision during generation'});
  release(Response.json({message:{content:JSON.stringify({text:'Wave to your neighbour for a point.',source:'Artist-name joke',mechanic:'wave',seconds:10,history_id:null})}}));
  await task;
  assert.equal(db.get(2026,id).approved.text,'Manual decision during generation');
  assert.equal(db.db.prepare('SELECT status FROM jobs LIMIT 1').get().status,'cancelled');
});

test('HTTP loopback protection, review and non-overwriting export work together', async t => {
  const f = fixture(t), app = await start({ root:f.root, port:0, fetcher:fakeModel() }); t.after(async () => { await app.close(); f.cleanup(); });
  app.worker.paused = true; const base = `http://127.0.0.1:${app.server.address().port}`;
  const state = await (await fetch(base+'/api/state')).json();
  assert.equal((await fetch(base+'/api/review',{method:'POST',body:'{}'})).status,403);
  const evilStatus = await new Promise((ok, fail) => { const req = request(base+'/api/state', { headers: { Host:'evil.example' } }, res => { res.resume(); ok(res.statusCode); }); req.on('error',fail); req.end(); });
  assert.equal(evilStatus,403);
  const post = async (path, body) => fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Studio-Token':state.token},body:JSON.stringify(body)});
  assert.equal((await post('review',{id:f.rows[0].id,action:'manual',text:'One approved rule'})).status,200);
  const a = await (await post('export',{})).json(), b = await (await post('export',{})).json();
  assert.notEqual(a.path,b.path); assert.equal(parseCsv(readFileSync(a.path,'utf8')).length,1);
  assert.equal(a.unresolved,1); assert.match(readFileSync(join(f.root,'data/rules-2026.csv'),'utf8'), /"game_rule"/);
  assert.equal((await fetch(base+'/')).status,200);
});

test('real annual import contains 997 songs and expected archive counts when local inputs exist', t => {
  let db;
  try { db = new Studio(':memory:'); db.import(resolve('.'),2026); } catch(e) { db?.db.close(); t.skip('Local annual inputs unavailable: '+e.message); return; }
  t.after(() => db.db.close()); assert.equal(db.all(2026).length,997);
  assert.equal(db.all(2026).filter(s => s.id.startsWith('fallback_')).length,30);
  assert.equal(db.archive().filter(a => a.year === 2025).length,942);
});
