import assert from 'node:assert/strict';
import test from 'node:test';
import codes from '../backend/pb_hooks/lib/codes.js';

test('party codes use short readable words and avoid allocated codes', () => {
  assert.equal(new Set(codes.words).size, codes.words.length);
  assert.ok(codes.words.every(word => /^[a-z]{3,9}$/.test(word)));
  assert.equal(codes.generate(() => false, () => 0), 'acorn');
  assert.equal(codes.generate(code => code === 'acorn', () => 0), 'acorn-acorn');
  assert.equal(codes.generate(code => code.split('-').length < 3, () => 0), 'acorn-acorn-acorn');
  assert.throws(() => codes.generate(() => true, () => 0), /Could not allocate/);
});
