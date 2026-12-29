// Editing a tokens file in frontline's app: one color changes, and the rest of the file stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { STARTER, readTokens } from '../src/lib/frontline-design.ts';
import { withColor } from '../src/lib/frontline-tokens.ts';

const billing = fs.readFileSync(new URL('../src/examples/frontline/billing.tokens.json', import.meta.url), 'utf8');

test('a picked color changes that name and nothing else', () => {
  for (const text of [STARTER, billing]) {
    const before = readTokens(text).theme;
    const after = readTokens(withColor(text, null, 'color.accent', '#123456'));
    assert.ok(after.ok);
    assert.deepEqual(after.theme, { ...before, 'color.accent': '#123456' });
  }
});

test('the starter keeps its layout of one token a line', () => {
  const lines = withColor(STARTER, null, 'color.accent', '#123456').split('\n');
  const was = STARTER.split('\n');
  assert.equal(lines.length, was.length);
  assert.deepEqual(lines.filter((l, i) => l !== was[i]).length, 1);
});

test('a name the file lacks is added, tokens of other names stay, and an alias gives way to the color', () => {
  const text = '\uFEFF{ "brand": { "green": { "$value": "#0a6349" } }, "color": { "accent": { "$value": "{brand.green}" } } }';
  const added = withColor(text, null, 'color.canvas', '#fafafa');
  assert.equal(readTokens(added).theme['color.canvas'], '#fafafa');
  assert.equal(readTokens(added).theme['color.accent'], '#0a6349');
  const picked = JSON.parse(withColor(text, null, 'color.accent', '#112233'));
  assert.deepEqual(picked, { brand: { green: { $value: '#0a6349' } }, color: { accent: { $value: '#112233' } } });
});

test('a file with frontline\'s names in one group is changed inside that group', () => {
  const text = '{ "acme": { "color": { "accent": { "$value": "#0a6349" } } } }';
  const read = readTokens(text);
  const after = readTokens(withColor(text, read.set, 'color.text', '#111111'));
  assert.deepEqual([after.set, after.theme['color.text'], after.theme['color.accent']], ['acme', '#111111', '#0a6349']);
});
