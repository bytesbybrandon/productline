// Files and archline's saved document (spec 069 FR-033 to FR-040). Reading never saves; bringIn does, through the store.
import { decodeDocument, encodeDocument } from 'archline-axi';
import { MAX_INPUT, architectureOn, checkProject, fnv1a, fromArchline, normalize } from './record.js';
import { openArchitecture } from './architecture.js';
import { fileBase } from './file-name.js';
import { screensOn } from './screens.js';

// Browsers keep at most 5 MiB of characters for a site, a saved project is escaped there as it is in its file, and a character
// takes at most 3 bytes: 15 MiB, so every project that can be saved opens again from its file.
export const MAX_PROJECT_FILE = 16 * 1024 * 1024;
export const isJson = (name) => /\.json$/i.test(name);
const fail = (reason, extra) => ({ ok: false, reason, ...extra });

// "Project file": everything, hidden aspects and the timeline included, and no id, rev or times.
export function projectFile(record) {
  const { name, text, project } = record;
  return { name: `${fileBase(name)}.productline.json`, text: JSON.stringify({ productline: 1, name, text, project }) };
}

// "Files for the command line": shop.dsl, with shop.arch beside it while Architecture is on, for eventline-axi's sidecars, and
// shop.tokens.json while Screens is on and has one, for frontline-axi (spec 086 FR-005).
export function cliFiles(record) {
  const base = fileBase(record.name);
  const files = [{ name: `${base}.dsl`, text: record.text }];
  if (architectureOn(record)) files.push({ name: `${base}.arch`, text: record.project.architecture.text });
  if (screensOn(record) && record.project.screens.tokens !== undefined) files.push({ name: `${base}.tokens.json`, text: record.project.screens.tokens });
  return files;
}

// archline's facts from a document archline opens; its refusal is the reason.
function openArchline(text, parse) {
  const d = decodeDocument(text, { parse });
  return d.ok ? { ok: true, record: fromArchline(JSON.parse(encodeDocument(d.value))) } : fail('archline-refused', { message: d.error.message });
}

// A key named $value makes a .json design tokens (spec 086 FR-020). In JSON that parses, a quote inside a string is escaped, so only a key matches.
const VALUE = /"\$value"\s*:/;

function readJson(text, parse) {
  let data;
  try { data = JSON.parse(text); } catch { return fail('unreadable'); }
  if (data?.productline === undefined) return VALUE.test(text) ? fail('tokens') : openArchline(text, parse);
  if (data.productline !== 1 || typeof data.name !== 'string' || typeof data.text !== 'string') return fail('unreadable');
  const check = data.project === undefined ? { ok: true } : checkProject(data.project);
  if (!check.ok) return check;
  const record = { name: data.name, text: data.text };
  if (data.project) record.project = data.project;
  return { ok: true, record };
}

const nameParts = ({ name }) => {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? [name, ''] : [name.slice(0, dot), name.slice(dot).toLowerCase()];
};

// Files opened together, in any mix: project files, archline's exports, and .dsl files, each with the .arch file of the same
// name. Each project and each refusal comes with its file's name, so one bad file does not stop the others.
// `tokens` names the design tokens files, which are no project of their own: the page gives one to the open Screens side.
export function readFiles(files, { parse }) {
  const good = files.filter((f) => f.text.length <= (isJson(f.name) ? MAX_PROJECT_FILE : MAX_INPUT));
  const named = (ext) => new Map(good.filter((f) => nameParts(f)[1] === ext).map((f) => [nameParts(f)[0], f.text]));
  const [dsl, arch] = [named('.dsl'), named('.arch')];
  const read = (f) => {
    const [name, ext] = nameParts(f);
    if (!good.includes(f)) return fail('too-large');
    if (isJson(f.name)) return readJson(f.text, parse);
    if (ext === '.arch') return dsl.has(name) ? null : fail('arch-alone');
    if (ext !== '.dsl') return fail('unreadable');
    const record = { name, text: normalize(f.text) };
    if (arch.has(name)) record.project = { v: 1, architecture: { on: true, rev: 1, text: normalize(arch.get(name)) } };
    return { ok: true, record };
  };
  const results = files.map((f) => ({ file: f.name, ...read(f) }));
  return {
    opened: results.filter((r) => r.ok).map(({ file, record }) => ({ file, record })),
    refused: results.filter((r) => r.ok === false && r.reason !== 'tokens').map(({ ok, ...r }) => r),
    tokens: results.filter((r) => r.reason === 'tokens').map((r) => r.file),
  };
}

// What a finished attempt's model does not say, as text beside it (spec 099, practice PR-011).
function reviewText({ name, practice }, prompts) {
  const { promptId, startedAt, elapsedSeconds = 0, covered = [], notes = '' } = practice;
  const prompt = prompts.find((p) => p.id === promptId);
  const met = prompt?.requirements.filter((r) => covered.includes(r.id)) ?? [];
  return [
    `Practice: ${prompt?.title ?? name}`,
    `Date: ${new Date(startedAt).toDateString()}`,
    `Time used: ${Math.floor(elapsedSeconds / 60)}${prompt ? ` of ${prompt.minutes}` : ''} minutes`,
    '',
    ...(prompt ? [`Requirements covered: ${met.length} of ${prompt.requirements.length}`, ...met.map((r) => `- ${r.text}`)] : ['The prompt for this attempt is no longer available.']),
    '',
    'Notes:',
    notes,
    '',
  ].join('\n');
}
const isReviewed = (r) => r.practice?.status === 'finished' && typeof r.practice.promptId === 'string';

// "Export all" (spec 084 FR-031 to FR-033): each project's file in `folder` and its text files in text/, under one base name
// that no other project has, compared as a file system without case does. `unreadable` names those whose project part
// this version cannot read: their file holds it as it is stored. `prompts` are practice's, for the finished attempts.
export function exportFiles(records, folder = 'projects', prompts = []) {
  const used = new Set();
  const key = (base) => base.normalize('NFC').toLowerCase();
  const unreadable = [];
  const files = records.flatMap((r) => {
    const stem = fileBase(r.name);
    let base = stem;
    for (let n = 2; used.has(key(base)); n++) base = `${stem}-${n}`;
    used.add(key(base));
    const whole = r.practice ? { name: r.name, text: r.text } : r;
    const readable = !whole.project || checkProject(whole.project).ok;
    if (!readable) unreadable.push(r.name);
    const texts = cliFiles(readable ? whole : { ...whole, project: undefined });
    if (isReviewed(r)) texts.push({ name: `${stem}.txt`, text: reviewText(r, prompts) });
    return [{ name: `${folder}/${base}.productline.json`, text: projectFile(whole).text }, ...texts.map((f) => ({ name: `text/${base}${f.name.slice(stem.length)}`, text: f.text }))];
  });
  return { files, unreadable };
}

// FR-039, FR-040: archline.document becomes Architecture on the matching project, or a new project; the original is untouched.
export function bringIn(store, { parse }) {
  const raw = store.archlineDocument();
  const opened = raw == null ? fail('archline-refused', { message: 'there is no archline document' }) : openArchline(raw, parse);
  if (!opened.ok) return { ...opened, text: raw };
  // The mark first: a design saved without it would be offered again, and pressing it again would make a second copy.
  const { archline } = store.meta();
  const marked = store.setMeta({ archline: fnv1a(raw) });
  if (!marked.ok) return marked;
  const match = store.matchForArchline(opened.record.text);
  const result = match
    ? store.write(match, { ...match, project: { ...match.project, v: 1, architecture: opened.record.project.architecture } })
    : store.create(opened.record);
  if (!result.ok) {
    store.setMeta({ archline });
    return result;
  }
  return { ok: true, record: result.record, added: Boolean(match), architecture: openArchitecture(result.record, { parse }) };
}
