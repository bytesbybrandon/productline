// Spec 007: the document store contract over the web store and the in-memory double (spec 013 removed the file store).
import test from 'node:test';
import assert from 'node:assert/strict';
import { webDocumentStore } from '../src/adapters/document-store.js';
import { inMemoryDocumentStore } from './support/memory-store.js';
import { documentStoreContract } from './contracts/document-store.js';
import { decodeDocument, encodeDocument } from '../src/adapters/document-codec.js';
import { parse } from './support/archline.js';

// A Storage-shaped fake: getItem, setItem, removeItem, and an error to throw from either.
function fakeStorage({ readError, writeError } = {}) {
  const items = new Map();
  return {
    getItem(k) { if (readError) throw readError; return items.has(k) ? items.get(k) : null; },
    setItem(k, v) { if (writeError) throw writeError; items.set(k, String(v)); },
    removeItem(k) { if (writeError) throw writeError; items.delete(k); },
  };
}
const denied = () => new DOMException('The operation is insecure.', 'SecurityError');
const quota = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError');
const webKey = (n) => `archline.document.${n}`;

documentStoreContract('webDocumentStore', {
  make() { const s = fakeStorage(); return { store: webDocumentStore(() => s, { parse }), key: webKey, writeRaw: (k, t) => s.setItem(k, t) }; },
  failing: [
    { label: 'getItem and setItem throw', make: () => { const s = fakeStorage({ readError: denied(), writeError: denied() }); return { store: webDocumentStore(() => s, { parse }), key: webKey }; } },
    { label: 'reading localStorage itself throws (storage blocked)', make: () => ({ store: webDocumentStore(() => { throw denied(); }, { parse }), key: webKey }) },
  ],
  full: () => { const s = fakeStorage({ writeError: quota() }); return { store: webDocumentStore(() => s, { parse }), key: webKey }; },
});

documentStoreContract('inMemoryDocumentStore', {
  make() { const { store, writeRaw } = inMemoryDocumentStore(); return { store, key: (n) => `k${n}`, writeRaw }; },
  // A thrown non-Error value is a storage failure too.
  failing: [{ label: 'reads and writes throw a non-Error value', make: () => ({ store: inMemoryDocumentStore({ readError: 'down', writeError: 'down' }).store, key: (n) => `k${n}` }) }],
  full: () => ({ store: inMemoryDocumentStore({ writeError: quota() }).store, key: (n) => `k${n}` }),
});

test('spec 014: save without a revision writes the exact saved format, and with one only the revision in front of it', () => {
  const s = fakeStorage();
  const store = webDocumentStore(() => s, { parse });
  const text = JSON.stringify({ version: 7, arch: 'arch 1\n\nstyle eda event-sourced serverless\n', source: null, positions: {}, history: [] });
  const doc = decodeDocument(text, { parse }).value;
  assert.deepEqual(store.save('k', doc), { ok: true, value: null });
  assert.equal(s.getItem('k'), text);
  assert.equal(s.getItem('k'), encodeDocument(doc));
  assert.deepEqual(store.save('k', doc, 3), { ok: true, value: null });
  assert.equal(s.getItem('k'), `{"rev":3,${text.slice(1)}`);
});
