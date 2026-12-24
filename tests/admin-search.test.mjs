import assert from 'node:assert/strict';
import test from 'node:test';
import { createRuleSearch, expandTerms } from '../frontend/src/game/admin/search.ts';

const songs = [
  { id: 'source', name: 'After the party', artist: 'Test artist', aliases: [], game_rule: 'Everyone freeze in place' },
  { id: 'ice', name: 'Íce Parade!', artist: 'Some artist', aliases: ['Parade Ensemble'], game_rule: '' },
  { id: 'artist', name: 'Nothing to see', artist: 'Ice', aliases: [], game_rule: 'Everyone stand still' },
  { id: 'late', name: 'Late Again', artist: 'Another artist', aliases: [], game_rule: '' },
  { id: 'arvo', name: 'Afternoon Show', artist: 'Another artist', aliases: [], game_rule: '' },
  { id: 'happy', name: 'Happy days', artist: 'Another artist', aliases: [], game_rule: '' },
];

test('rules text search favors title matches and handles accents, aliases, rules and typos', () => {
  const search = createRuleSearch(songs);
  assert.equal(search.text('ICE-PARADE')[0].id, 'ice');
  assert.equal(search.text('parade ensembLe')[0].id, 'ice');
  assert.equal(search.text('stand still')[0].id, 'artist');
  assert.equal(search.text('ice parrade')[0].id, 'ice');
});

test('related search expands a rule and ranks matched metadata ahead of rule text', () => {
  const search = createRuleSearch(songs);
  const terms = expandTerms(songs[0].game_rule, { freeze: [['stop dead'], ['stand still']] }, true);
  assert(terms.some(term => term.text === 'stop dead' && term.kind === 'Synonym'));
  assert(terms.some(term => term.text === 'ice' && term.kind === 'Related'));
  assert(!terms.some(term => term.text === 'everyone'));
  const results = search.related(terms, 'source');
  assert.deepEqual(results.map(match => match.song.id), ['ice', 'artist']);
  assert.match(results[0].reason, /title/);
  assert.deepEqual(search.related(terms.map(term => ({ ...term, enabled: term.text !== 'ice' }))), []);
  assert.equal(search.related(expandTerms('delay', {}))[0].song.id, 'late');
  assert.equal(search.related(expandTerms('arvo', {}))[0].song.id, 'arvo');
  assert.equal(search.related(expandTerms('glad', { glad: [['happy'], ['cheerful']] }))[0].song.id, 'happy');
});
