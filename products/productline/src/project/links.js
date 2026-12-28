// Share links (spec 069 FR-027 to FR-032, "Links"). Nothing here saves; the caller decides once the user changes something.
import { decodeShare, encodeDocument } from 'archline-axi';
import { MAX_INPUT, architectureOn, fromArchline, isEmptyModel, modelName, normalize, validPositions } from './record.js';
import { screensOn, validScreens } from './screens.js';

export const LONG_LINK = 6000;
const EVENTLINE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INVALID = { kind: 'invalid' };

// Unpadded base64url of UTF-8, as eventline writes #play=.
function encode(text) {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) throw new Error('not base64url');
  const bytes = Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

export const projectLink = (id) => `#project=${id}`;

// Each part that is on; a hidden one is never shared.
function share(record) {
  const { name, text, project } = record;
  const { text: arch, positions = {} } = project?.architecture ?? {};
  return `#share=${encode(JSON.stringify({
    v: 1, name, text,
    ...(architectureOn(record) && { architecture: { text: arch, positions } }),
    ...(screensOn(record) && { screens: { tokens: project.screens.tokens } }),
  }))}`;
}

// #play= while only the Model is on and its text gives the project's name, #share= for any other; an empty Model-only project
// gets none, and neither does one that readLink would refuse. `view` is what follows the project, such as "&d=flow".
export function shareLink(record, { parse, view = '' }) {
  const more = architectureOn(record) || screensOn(record);
  if (!more && isEmptyModel(record.text, parse)) return { ok: false, reason: 'empty' };
  let hash = more || record.name !== modelName(record.text) ? share(record) : `#play=${encode(record.text)}`;
  hash += view;
  return hash.length > MAX_INPUT ? { ok: false, reason: 'too-large' } : { ok: true, hash, long: hash.length > LONG_LINK };
}

function readShare(value) {
  const p = JSON.parse(decode(value));
  if (!p || p.v !== 1 || typeof p.name !== 'string' || typeof p.text !== 'string') return INVALID;
  const parts = { ...readArchitecture(p.architecture), ...readScreens(p.screens) };
  const record = { name: p.name.trim() ? p.name : modelName(p.text), text: normalize(p.text) };
  return { kind: 'share', record: Object.keys(parts).length ? { ...record, project: { v: 1, ...parts } } : record };
}

// Each part of a link, nothing when the link has none; a damaged one throws, which readLink reports.
function readArchitecture(a) {
  if (a === undefined) return {};
  if (!a || typeof a.text !== 'string' || !validPositions(a.positions ?? {})) throw new Error('damaged');
  return { architecture: { on: true, rev: 1, text: a.text, positions: a.positions ?? {} } };
}
function readScreens(s) {
  if (s === undefined) return {};
  const screens = { on: true, ...(s?.tokens !== undefined && { tokens: s.tokens }) };
  if (!s || typeof s !== 'object' || !validScreens(screens)) throw new Error('damaged');
  return { screens };
}

// #m= is an eventline model id or a whole archline document.
function readM(value, parse) {
  if (EVENTLINE_ID.test(value)) return { kind: 'project', id: value };
  const r = decodeShare(value, { parse });
  return r.ok ? { kind: 'archline', record: fromArchline(JSON.parse(encodeDocument(r.value))) } : { ...INVALID, reason: r.error.message };
}

const READERS = {
  'play=': (value) => {
    const text = normalize(decode(value));
    return { kind: 'play', record: { name: modelName(text), text } };
  },
  'share=': readShare,
  'project=': (value) => ({ kind: 'project', id: value }),
  'm=': readM,
};

// What a location hash holds; eventline's view parameters after the first `&` are ignored.
export function readLink(hash, { parse }) {
  if (hash.length > MAX_INPUT) return { kind: 'invalid', reason: 'too-large' };
  const head = String(hash).replace(/^#/, '').split('&')[0];
  const prefix = Object.keys(READERS).find((p) => head.startsWith(p));
  if (!prefix) return { kind: 'none' };
  try { return READERS[prefix](head.slice(prefix.length), parse); } catch { return INVALID; }
}
