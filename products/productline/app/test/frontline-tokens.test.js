// Editing a tokens file in frontline's app: one color changes, and the rest of the file stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { STARTER, readTokens } from '../src/lib/frontline-design.ts';
import { withValue } from '../src/lib/frontline-tokens.ts';

const billing = fs.readFileSync(new URL('../src/examples/frontline/billing.tokens.json', import.meta.url), 'utf8');
const toolLibrary = fs.readFileSync(new URL('../src/examples/frontline/tool-library.tokens.json', import.meta.url), 'utf8');

test('a picked color changes that name and nothing else', () => {
  for (const text of [STARTER, billing, toolLibrary]) {
    const before = readTokens(text).theme;
    const after = readTokens(withValue(text, null, 'color.accent', '#123456'));
    assert.ok(after.ok);
    assert.deepEqual(after.theme, { ...before, 'color.accent': '#123456' });
  }
});

test("only the color's own text is replaced, however the file is laid out", () => {
  const odd = '\uFEFF{"color":{"accent" :{ "$description": "a } \\" { b", "$value":\r\n\t"#0A6349" },\r\n"text":{"$value":"#111111"}}, "space": { "unit": {"$value": "4px"} } }\r\n';
  for (const [text, was] of [[STARTER], [billing], [toolLibrary], [odd, '#0A6349']]) {
    const old = was ?? JSON.parse(text).color.accent.$value;
    const [before, after] = text.split(/(?<="accent"[^]*?"\$value":\s*)"#[0-9a-fA-F]+"/, 2);
    assert.ok(text.startsWith(`${before}"${old}"`));
    assert.equal(withValue(text, null, 'color.accent', '#123456'), `${before}"#123456"${text.slice(before.length + old.length + 2)}`);
    assert.ok(after !== undefined);
  }
});

test('a missing name goes after the last one, spaced as that one is', () => {
  const add = (text) => withValue(text, null, 'color.text', '#111111');
  const token = '"text": { "$value": "#111111" }';
  assert.equal(add('{\n  "color": {\n    "nav": { "$value": "#222222" }\n  }\n}\n'), `{\n  "color": {\n    "nav": { "$value": "#222222" },\n    ${token}\n  }\n}\n`);
  assert.equal(add('{ "color": {} }'), `{ "color": { ${token} } }`);
  assert.equal(add('{}'), `{ "color": { ${token} } }`);
});

test('of two members with one name the last is changed, as it is the one that is read', () => {
  const text = '{ "color": { "accent": { "$value": "#111111" }, "accent": { "$value": "#222222", "$value": "#333333" } } }';
  assert.equal(withValue(text, null, 'color.accent', '#444444'), text.replace('#333333', '#444444'));
});

test('a name the file lacks is added, tokens of other names stay, and an alias gives way to the color', () => {
  const text = '\uFEFF{ "brand": { "green": { "$value": "#0a6349" } }, "color": { "accent": { "$value": "{brand.green}" } } }';
  const added = withValue(text, null, 'color.canvas', '#fafafa');
  assert.equal(readTokens(added).theme['color.canvas'], '#fafafa');
  assert.equal(readTokens(added).theme['color.accent'], '#0a6349');
  const picked = JSON.parse(withValue(text, null, 'color.accent', '#112233').slice(1)) /* without the byte order mark */;
  assert.deepEqual(picked, { brand: { green: { $value: '#0a6349' } }, color: { accent: { $value: '#112233' } } });
});

test('a size is written as text in place of a number, an object or an alias', () => {
  for (const was of ['16', '{ "value": 1, "unit": "rem" }', '"{base}"']) {
    const text = `{ "base": { "$value": "4px" }, "radius": { "card": { "$type": "dimension", "$value": ${was} } } }`;
    const after = withValue(text, null, 'radius.card', '12px');
    assert.equal(after, text.replace(was, '"12px"'));
    assert.equal(readTokens(after).theme['radius.card'], '12px');
  }
});

test('a file with frontline\'s names in one group is changed inside that group', () => {
  const text = '{ "acme": { "color": { "accent": { "$value": "#0a6349" } } } }';
  const read = readTokens(text);
  const after = readTokens(withValue(text, read.set, 'color.text', '#111111'));
  assert.deepEqual([after.set, after.theme['color.text'], after.theme['color.accent']], ['acme', '#111111', '#0a6349']);
});
