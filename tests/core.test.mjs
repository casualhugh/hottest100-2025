import test from 'node:test';
import assert from 'node:assert/strict';
import { eventPhase, visiblePlay, playedIds, searchSongs, matchVotes } from '../frontend/src/game/core.ts';
const event = { enabled: true, phase: 'auto', starts_at: '2027-01-23T01:00:00Z', ends_at: '2027-01-23T10:00:00Z' };
const songs = [
  { id: 'a', name: 'Please Don’t Move To Melbourne', artist: 'Ball Park Music', aliases: [] },
  { id: 'b', name: 'Cry', artist: 'The Rions', aliases: [] },
  { id: 'c', name: 'Cry', artist: 'Other Artist', aliases: [] },
];
test('event phases have exact time boundaries and honour maintenance', () => {
  assert.equal(eventPhase(event, Date.parse(event.starts_at) - 1), 'upcoming');
  assert.equal(eventPhase(event, Date.parse(event.starts_at)), 'live');
  assert.equal(eventPhase(event, Date.parse(event.ends_at)), 'finished');
  assert.equal(eventPhase({ ...event, enabled: false }), 'unavailable');
});
test('delay selects prior song and hit totals from the same clock on refresh', () => {
  const now = Date.parse(event.starts_at) + 90000;
  const history = [{ id: 'new', song: 'b', position: 99, played_at: new Date(now - 10000).toISOString() }, { id: 'old', song: 'a', position: 100, played_at: new Date(now - 60000).toISOString() }, { id: 'warmup', song: 'c', position: 0, played_at: new Date(now - 70000).toISOString() }];
  assert.equal(visiblePlay(history, 30, now).id, 'old');
  assert.deepEqual([...playedIds(history, 30, now)], ['a']);
  assert.equal(playedIds(history, 0, now).has('c'), false, 'warm-up plays never count as votes');
  assert.equal(visiblePlay(history, 0, now).id, 'new');
  assert.equal(visiblePlay(history, 120, now), undefined);
});
test('search accepts title plus artist and prevents duplicates', () => {
  assert.equal(searchSongs(songs, 'rions cry')[0].id, 'b');
  assert.equal(searchSongs(songs, 'rions', ['b']).length, 0);
});
test('paste matching handles punctuation, wrapped titles and ambiguous duplicate titles', () => {
  const result = matchVotes('MY VOTES\nBall Park Music — Please Don’t Move\nTo Melbourne\nThe Rions — Cry', songs);
  assert.equal(result.length, 2);
  assert.equal(result[0].song.id, 'a'); assert.equal(result[0].certain, true);
  assert.equal(result[1].song.id, 'b'); assert.equal(result[1].certain, true);
  assert.equal(matchVotes('Unknown — Cry', songs)[0].certain, false);
});
