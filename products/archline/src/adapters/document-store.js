// Document store port (spec 007): load and save documents as results. Backends are injected, so this file imports no Node or browser module.
import { ok, serviceError } from '../domain/result.js';
import { encodeDocument, decodeDocument } from './document-codec.js';

// Any backend throw is a ServiceError: storage-full over the quota, storage-unavailable otherwise.
const failure = (service, operation, key, e) => serviceError(e?.name === 'QuotaExceededError' ? 'storage-full' : 'storage-unavailable', `cannot ${operation} ${key}: ${e?.message ?? String(e)}`, { service, operation, cause: e });

// The revision goes in front of the document's own fields and comes off before the codec, so exports and share links never hold it (spec 014 FR-008).
const REVISION = /^\{"rev":(\d+),/;
const split = (raw) => {
  const m = REVISION.exec(raw);
  return m ? { rev: Number(m[1]), text: `{${raw.slice(m[0].length)}` } : { rev: 0, text: raw };
};

/**
 * A document store over a text backend: read(key) gives text or null, write(key, text) stores it, remove(key) deletes it; save encodes and load decodes with the eventline parser passed in (spec 009 B10), so every store round-trips the saved format. save takes an optional revision, and peek gives the revision and the text without decoding, so two tabs can tell their saves apart (spec 014).
 *
 * # Performance & Risk Budget
 * - Tier: P1 (open or save a document < 300 ms)
 * - Complexity: O(document size): one encode or one decode
 * - Cyclomatic Complexity (CC): 1 counted by hand (ESLint complexity rules); target <= 12
 * - Branch Coverage: 100% from `node --test --experimental-test-coverage --test-reporter=lcov`; target >= 80%
 * - CRAP Score: 1.0 from those two; threshold <= 15
 * - Largest nested function: `load` and `save` CC 3, branch cov 100%, CRAP 3.0 (the module-level `failure` helper it calls: CC 5, branch cov 100%, CRAP 5.0)
 * - Caching: none
 */
export function documentStore({ service, read, write, remove, parse }) {
  const peek = (key) => {
    let raw;
    try { raw = read(key); } catch (e) { return failure(service, 'load', key, e); }
    return ok(raw === null ? null : split(raw));
  };
  return {
    peek,
    load(key) {
      const r = peek(key);
      return r.ok && r.value ? decodeDocument(r.value.text, { parse }) : r;
    },
    save(key, doc, rev) {
      const saved = encodeDocument(doc);
      const text = rev ? `{"rev":${rev},${saved.slice(1)}` : saved;
      try { write(key, text); } catch (e) { return failure(service, 'save', key, e); }
      return ok(null);
    },
    remove(key) {
      try { remove(key); } catch (e) { return failure(service, 'remove', key, e); }
      return ok(null);
    },
  };
}

/**
 * The site's store over a Storage-shaped object; getStorage runs on every operation, so a browser that throws on reading localStorage gives a storage failure, not a startup crash.
 *
 * # Performance & Risk Budget
 * - Tier: P1 (open or save a document < 300 ms)
 * - Complexity: O(document size), as documentStore
 * - Cyclomatic Complexity (CC): 1 counted by hand (ESLint complexity rules); target <= 12
 * - Branch Coverage: 100% from `node --test --experimental-test-coverage --test-reporter=lcov`; target >= 80%
 * - CRAP Score: 1.0 from those two; threshold <= 15
 * - Largest nested function: `read`, `write` and `remove` CC 1, branch cov 100%, CRAP 1.0
 * - Caching: none
 */
export const webDocumentStore = (getStorage, { parse } = {}) => documentStore({ service: 'storage', read: (key) => getStorage().getItem(key), write: (key, text) => getStorage().setItem(key, text), remove: (key) => getStorage().removeItem(key), parse });
