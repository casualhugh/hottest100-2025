import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceRows, toCsv, parseCsv, applyRules } from '../utils/catalogue.mjs';
test('fallback IDs distinguish artists and round-trip Unicode, commas and multiline rules', () => {
  const rows = sourceRows({ a: { title: 'Same title', artist_name: 'Björk', artists: [] }, b: { title: 'Same title', artist_name: 'Other', artists: [] } }, 2026);
  assert.notEqual(rows[0].id, rows[1].id);
  rows[0].game_rule = 'Hello, "mates"\nNext line';
  assert.equal(applyRules(rows, parseCsv(toCsv(rows)))[0].game_rule, rows[0].game_rule);
  assert.equal(sourceRows({ a: { title: 'Same title', artist_name: 'Björk', artists: [] } }, 2026)[0].id, rows[0].id);
});
test('reject duplicate IDs and unknown rule years', () => {
  assert.throws(() => sourceRows({ a: { title: 'A', artist_name: 'B', spotify_track_id: 'duplicate' }, b: { title: 'B', artist_name: 'C', spotify_track_id: 'duplicate' } }, 2026));
  const rows = sourceRows({ a: { title: 'A', artist_name: 'B' } }, 2026);
  assert.throws(() => applyRules(rows, [{ ...rows[0], year: 2025 }]));
});
