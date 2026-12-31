'use strict';

/*
 * eventline parser.
 *
 * A small recursive-descent parser over the raw text. Statements are order-free:
 *
 *   system Name { key: value ... }
 *   actor Name { key: value, ... }
 *   boundary Name(params) @annotation(...) ...
 *   view Name(params) = [ event facts ] => { shape } @annotation(...) ...
 *   actor -> command(params) [on [ event facts ]] [from [ view facts ]] branch+
 *   event { payload } rule+                      (a policy)
 *   event event-name { fields } @tags(...)       (a declaration; the field list and tags are optional)
 *
 * Comments run from // to the end of the line, or from slash-star to the first star-slash over any number of lines.
 * lib/comments.js finds the blocks; parse() reads a copy with each block turned to spaces, line breaks kept,
 * so every offset and line number stays as written.
 * Errors carry a line number and the text that confused the parser.
 */

const Model = require('./model');
const { pick } = require('./scopes');
const { blockComments, maskComments } = require('./comments');
const { ANNOTATION_TABLE } = require('./keywords');

class ParseError extends Error {
  constructor(msg, line, first) {
    super(`${msg} (line ${line})`);
    this.line = line;
    if (first) this.first = first; // a repeat's first line, mapped to its file in a folder model (#51, #214)
  }
}

const IDENT = /[A-Za-z_][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*/y;
// A reference may name another context's element as Context.Name (#51); definitions stay bare.
const QIDENT = /[A-Za-z_][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*(?:\.[A-Za-z_][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*)?/y;

/* What to write instead. The first sentence of a message says what is wrong, the second is one of these;
   test/parse-messages.test.js parses every example in them. */
const UNCLOSED = {
  '(': '")" after the arguments, as in buy(itemId)',
  '{': '"}" after what belongs in it, as in { itemId }',
  '[': '"]" after the last name, as in [item-bought], or after a condition, as in --[in stock]-->',
};
const CLOSES = { '(': ')', '{': '}', '[': ']' };
const opens = (ch, braces) => ch === '{' || (!braces && (ch === '(' || ch === '['));
const closes = (ch, braces) => ch === '}' || (!braces && (ch === ')' || ch === ']'));
const OPEN_STRING = ', because a text in it has no closing quotation mark. Add the mark, as in @note("text")';
const NAME_FORM = 'A name starts with a letter or _, then has letters, digits, _ or -';
const COMMAS = 'Write a comma between two names, as in [item-added, item-removed]';
const VIEW_FORM = 'Write a read model as view Cart(cartId) = [item-added] => { items }';
const FLOW_FORM = 'Write the steps between { and }, with commas, as in flow Checkout { pay, ship }';
const ARROW_FORM = 'Write a command, as in Customer -> buy(itemId), or a worker and its command, as in item-bought -> mailer -> sendMail(itemId)';
const WORKER_FORM = 'A worker needs "->" and its command, as in mailer -> sendMail(itemId)';
const EVENTS_FORM = 'Write events in brackets, as in [item-bought]';
/* What a keyword needs after it. */
const KEYWORD_FORMS = new Map(Object.entries({
  system: 'system Shop { }',
  context: 'context Billing { }',
  actor: 'actor Customer',
  service: 'service Payments',
  worker: 'worker mailer',
  boundary: 'boundary Order(orderId)',
  view: 'view Cart(cartId) = [item-added] => { items }',
  readmodel: 'readmodel Cart(cartId) = [item-added] => { items }',
  event: 'event item-added { itemId }',
  policy: 'policy Restock = item-bought -> mailer -> sendMail(itemId)',
  flow: 'flow Checkout { pay, ship }',
  scenario: 'scenario "sold out" {',
  every: 'every 5 minutes -> mailer -> sendMail()',
  cron: 'cron "0 * * * *" -> mailer -> sendMail()',
}));
/* What a clause of a command needs, when the parser did not read it as one. */
const CLAUSE_FORMS = {
  on: '"on" needs a list in brackets, as in on [item-added]',
  from: '"from" needs a list in brackets, as in from [Cart]',
  in: '"in" goes right after the command and needs a boundary with parentheses, as in buy(itemId) in Order(orderId)',
};

class Scanner {
  constructor(src, lineOffset = 0) {
    this.s = src;
    this.orig = src; // the text as written; parse() gives the scanner a copy with block comments turned to spaces
    this.spans = null;
    this.spanAt = null; // block comments by start offset, when the text has any
    this.i = 0;
    this.lineOffset = lineOffset;
    this.declared = new Map(); // event declarations by name, so a repeat is found without a scan
    this.workers = new Map(); // worker declarations by name, likewise
    this.flows = new Map(); // flows by name, likewise
    this.starts = [0];
    for (let k = 0; k < src.length; k++) if (src.charCodeAt(k) === 10) this.starts.push(k + 1);
  }

  lineAt(at = this.i) {
    let lo = 0;
    let hi = this.starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.starts[mid] <= at) lo = mid; else hi = mid - 1;
    }
    return lo + 1 + this.lineOffset;
  }

  /* The last line the parser has consumed: trailing blank lines and comments that ws() skipped do not count. */
  endLine() {
    const text = (k) => this.s.slice(this.starts[k], k + 1 < this.starts.length ? this.starts[k + 1] - 1 : this.s.length).trim();
    let k = this.lineAt() - 1 - this.lineOffset;
    if (this.s.slice(this.starts[k], this.i).trim() === '') k--;
    while (k > 0 && (text(k) === '' || text(k).startsWith('//'))) k--;
    return k + 1 + this.lineOffset;
  }

  /* The text at the cursor, for a message. */
  found() {
    const rest = this.orig.slice(this.i).split('\n')[0].trim().slice(0, 40);
    return rest ? `"${rest}"` : 'end of input';
  }

  fail(msg, advice) {
    throw new ParseError(`${msg}, found ${this.found()}. ${advice}`, this.lineAt());
  }

  /* A bracket that opens at `start` and never closes. A string without its closing mark took the cursor past the end. */
  unclosed(open, start) {
    throw new ParseError(`The "${open}" is never closed${this.i > this.s.length ? OPEN_STRING : `. Add ${UNCLOSED[open]}`}`, this.lineAt(start));
  }

  /* The bracket that opens at `start` meets a closing one at the cursor, which has to be of its kind. */
  match(start) {
    const open = this.s[start];
    if (CLOSES[open] === this.s[this.i]) return;
    const [line, at] = [this.lineAt(start), this.lineAt()];
    throw new ParseError(`The "${open}" is closed by "${this.s[this.i]}"${at > line ? ` on line ${at}` : ''}. Write ${UNCLOSED[open]}`, line);
  }

  ws() {
    for (;;) {
      while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++;
      if (this.s.startsWith('//', this.i)) {
        while (this.i < this.s.length && this.s[this.i] !== '\n') this.i++;
      } else {
        return;
      }
    }
  }

  get eof() { this.ws(); return this.i >= this.s.length; }

  peek(str) { this.ws(); return this.s.startsWith(str, this.i); }

  /* True when the next word is `word` followed by "[" (the on/from clauses). */
  keywordBracket(word) {
    this.ws();
    if (!this.s.startsWith(word, this.i) || /[\w-]/.test(this.s[this.i + word.length] || '')) return false;
    let j = this.i + word.length;
    while (/\s/.test(this.s[j] || '')) j++;
    return this.s[j] === '[';
  }

  eat(str) {
    if (this.peek(str)) { this.i += str.length; return true; }
    return false;
  }

  /* Takes `word` when it stands alone, so "as" is not read out of "assets". */
  eatWord(word) {
    if (!this.peek(word) || /[\w-]/.test(this.s[this.i + word.length] || '')) return false;
    this.i += word.length;
    return true;
  }

  expect(str, what, advice) {
    if (!this.eat(str)) this.fail(`Expected ${what}`, advice);
  }

  tryIdent(re = IDENT) {
    this.ws();
    re.lastIndex = this.i;
    const m = re.exec(this.s);
    if (!m) return null;
    this.i += m[0].length;
    return m[0];
  }

  ident(what, re, advice = NAME_FORM) {
    const id = this.tryIdent(re);
    if (id === null) this.fail(`Expected ${what}`, advice);
    return id;
  }

  /* Inside a balanced region, steps over the block comment at the cursor: it and the spaces or tabs around it read as one space, its line breaks kept. */
  skipBlock(out) {
    const end = this.spanAt.get(this.i)[1];
    const breaks = this.s.slice(this.i, end).replace(/[^\n]/g, '');
    this.i = end;
    while (this.s[this.i] === ' ' || this.s[this.i] === '\t') this.i++;
    return `${out.replace(/[ \t]+$/, '')} ${breaks}`;
  }

  /* Reads a balanced region. The cursor must be on the opener. Returns the inner
     text with comments removed. Quotes are respected, so brackets inside strings
     never count, and each bracket needs the closing one of its kind. With `braces`, only "{" and "}" count, as in an extension block.
     With `words`, as in a guard, the brackets inside are plain words, such as the range [0, 10), and only the outer pair has to match. */
  balanced(braces, words) {
    this.ws();
    const start = this.i;
    this.i++;
    const opened = [start];
    let out = '';
    while (this.i < this.s.length) {
      const ch = this.s[this.i];
      if (ch === ' ' && this.orig[this.i] === '/' && this.spanAt.has(this.i)) { out = this.skipBlock(out); continue; } // a masked block starts where the text as written has "/"
      if (ch === '"') {
        let j = this.i + 1;
        while (j < this.s.length && this.s[j] !== '"') j += this.s[j] === '\\' ? 2 : 1;
        out += this.s.slice(this.i, j + 1);
        this.i = j + 1;
        continue;
      }
      if (this.s.startsWith('//', this.i) && (this.i === 0 || /[\s({[,]/.test(this.s[this.i - 1]))) {
        while (this.i < this.s.length && this.s[this.i] !== '\n') this.i++;
        continue;
      }
      if (opens(ch, braces)) opened.push(this.i);
      else if (closes(ch, braces)) {
        const at = opened.pop();
        if (!words || !opened.length) this.match(at);
        if (!opened.length) { this.i++; return out; }
      }
      out += ch;
      this.i++;
    }
    this.unclosed(this.s[start], start);
  }

  /* Reads a balanced region that has to open with the bracket `what` starts with, as in '"(" after the name'. */
  wanted(what, advice) {
    if (!this.peek(what[1])) this.fail(`Expected ${what}`, advice);
    return this.balanced();
  }

  /* Reads a balanced region as balanced(braces) does and returns the text between the brackets as written, comments and spacing kept. */
  raw(braces) {
    this.ws();
    const open = this.i;
    this.balanced(braces);
    return this.orig.slice(open + 1, this.i - 1);
  }
}

/* Splits on a separator at nesting depth zero, outside strings. */
/**
 * Splits on a separator at depth zero, outside strings.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(t) where t = characters in text (derived by reading the code)
 * - Cyclomatic Complexity (CC): 18 measured; target <= 8, over budget
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 18.0 measured; threshold <= 10, over budget
 * - Caching: none
 */
function splitTop(text, sep = ',') {
  const parts = [];
  let depth = 0;
  let cur = '';
  let inStr = false;
  let esc = false;
  for (const ch of text) {
    if (inStr && esc) { esc = false; cur += ch; continue; }
    if (inStr && ch === '\\') { esc = true; cur += ch; continue; }
    if (ch === '"') inStr = !inStr;
    if (!inStr) {
      if (ch === '(' || ch === '{' || ch === '[') depth++;
      else if (ch === ')' || ch === '}' || ch === ']') depth--;
      else if (ch === sep && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.filter(Boolean);
}

const squash = (s) => s.replace(/\s+/g, ' ').trim();
const unquote = (s) => {
  const t = s.trim();
  if (!(t.length > 1 && t.startsWith('"') && t.endsWith('"'))) return t;
  return t.slice(1, -1).replace(/\\(["\\n])/g, (_, c) => (c === 'n' ? '\n' : c));
};

function parseKeyValues(text) {
  const out = {};
  const positional = [];
  for (const part of splitTop(text)) {
    const eq = part.indexOf('=');
    if (eq > 0 && /^[A-Za-z_][\w-]*$/.test(part.slice(0, eq).trim())) out[part.slice(0, eq).trim()] = unquote(part.slice(eq + 1));
    else positional.push(unquote(part));
  }
  if (positional.length) out._ = positional;
  return out;
}

/**
 * @name  |  @name(k=v, ...)  |  @fresh<10s>  |  @ns.name  |  @ns.name(raw)
 * A name that repeats becomes a list (several @note lines).
 * Namespaced annotations (#157) go on a hidden `namespaced` list, so no reader of the annotations sees them.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(r) where r = characters of the annotations (derived by reading the code)
 * - Cyclomatic Complexity (CC): 6 measured; target <= 8
 * - Branch Coverage: 90.9% measured; target >= 90%
 * - CRAP Score: 6.0 measured; threshold <= 10
 * - Caching: none
 */
function parseAnnotations(sc) {
  const out = {};
  const put = (name, value) => { out[name] = name in out ? [].concat(out[name], value) : value; };
  while (sc.peek('@')) {
    const at = sc.i++;
    const name = sc.ident('an annotation name');
    if (sc.s[sc.i] === '.') { namespacedAnnotation(sc, out, name, at); continue; }
    if (sc.s[sc.i] === '(') {
      const raw = sc.balanced();
      put(name, Object.defineProperty(parseKeyValues(raw), 'raw', { value: raw })); // as written, for forms the key-value split would hide; never output
    }
    else if (sc.s[sc.i] === '<') {
      const end = sc.s.indexOf('>', sc.i);
      if (end < 0) throw new ParseError('The "<" is never closed. Add ">" after the value, as in @fresh<10s>', sc.lineAt());
      put(name, sc.s.slice(sc.i + 1, end).trim());
      sc.i = end + 1;
    } else put(name, true);
  }
  return out;
}

const notNs = (ns) => `"${ns}" is not a namespace; use lowercase letters, digits and -, starting with a letter, at most 64 characters`;

/**
 * @ns.name or @ns.name(raw), the cursor on the ".": raw is the text between the parentheses as written, comments kept.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(r) where r = characters of the annotation (derived by reading the code)
 * - Cyclomatic Complexity (CC): 8 measured; target <= 8
 * - Branch Coverage: 92.9% measured; target >= 90%
 * - CRAP Score: 8.0 measured; threshold <= 10
 * - Caching: none
 */
function namespacedAnnotation(sc, out, namespace, at) {
  const line = sc.lineAt(at);
  if (!ID.test(namespace)) throw new ParseError(notNs(namespace), line);
  sc.i++;
  if (!/[A-Za-z_]/.test(sc.s[sc.i] || '')) sc.fail('Expected an annotation name after the namespace', NAME_FORM);
  const name = sc.ident('an annotation name');
  if (namespace === 'eventline') throw new ParseError(`eventline's own annotations have no namespace; write @${name}`, line);
  if (sc.s[sc.i] === '<') throw new ParseError(`Write @${namespace}.${name}(...) with parentheses; the <...> form is eventline's own`, line);
  const raw = sc.s[sc.i] === '(' ? sc.raw() : null;
  if (!out.namespaced) Object.defineProperty(out, 'namespaced', { value: [] });
  out.namespaced.push(Object.defineProperty({ namespace, name, raw, line }, 'at', { value: at })); // at: where it is written, to order facts across elements; never output
}

/**
 * Puts an element's namespaced annotations on it, when it has any.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(1) (derived by reading the code)
 * - Cyclomatic Complexity (CC): 2 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 2.0 measured; threshold <= 10
 * - Caching: none
 */
function nsOn(el, ann) {
  if (ann.namespaced) el.namespaced = ann.namespaced;
  return el;
}

/**
 * A fact or an emission is not an element, so a namespaced annotation there has nowhere to go.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(1) (derived by reading the code)
 * - Cyclomatic Complexity (CC): 3 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 3.0 measured; threshold <= 10
 * - Caching: none
 */
function noNs(ann, line) {
  const a = ann.namespaced && ann.namespaced[0];
  if (a) throw new ParseError(`@${a.namespace}.${a.name} goes on the command, read model, policy or declaration, not on an event in a list`, line);
}

/* Free-text notes: @note("actor reaches this through the Tweets API"). */
function notesFrom(ann) {
  return [].concat(ann.note || []).map((n) => (n && n._ ? n._[0] : '')).filter(Boolean);
}

/* Where a translation comes from: @source(system="Carrier", version="v2"). */
function sourceFrom(ann) {
  const s = [].concat(ann.source || [])[0];
  return s && typeof s === 'object' ? { system: s.system || null, version: s.version || null } : null;
}

/* How a read model is read: @query(returns=list, spec="the open invoices of an account"). */
function queryFrom(ann) {
  const q = [].concat(ann.query || [])[0];
  return q && typeof q === 'object' ? { returns: q.returns || null, spec: q.spec || null } : null;
}

/* How someone or something reaches a command or read model: @trigger(type=ui, name="AuditScreen", part="Fail button", route="POST /audits/{id}/fail").
   Parsed as written; validate checks the values. A bare @trigger or a missing key reads as null. */
function triggersFrom(ann) {
  return [].concat(ann.trigger || []).map((t) => {
    const v = t && typeof t === 'object' ? t : {};
    return { type: v.type || null, name: v.name || (v._ && v._[0]) || null, part: v.part || null, route: v.route || null };
  });
}

/* name | name? | name: type | name?: type */
function parseParams(text) {
  return splitTop(text).map((p) => {
    const m = p.match(/^([A-Za-z_][\w-]*)(\?)?\s*(?::\s*(.+))?$/);
    return m ? { name: m[1], optional: !!m[2], type: m[3] ? squash(m[3]) : null } : { name: p, optional: false, type: null };
  });
}
const paramNames = (defs) => defs.map((d) => d.name + (d.optional ? '?' : ''));

function parseFields(inner) {
  return splitTop(inner).map((p) => {
    const colon = p.indexOf(':');
    return colon > 0 ? { name: p.slice(0, colon).trim(), expr: squash(p.slice(colon + 1)) } : { name: p };
  });
}

/**
 * Takes #name: value tag queries out of a fact's args into fact.tags; the rest of args keeps written order.
 * Only a command's on [...] may query tags (queries is true there).
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(a) where a = characters of the argument list (derived by reading the code)
 * - Cyclomatic Complexity (CC): 4 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 4.0 measured; threshold <= 10
 * - Caching: none; a fact with no # in its args returns after one includes()
 */
function readTagQueries(fact, line, queries) {
  if (!fact.args.includes('#')) return;
  const parts = splitTop(fact.args);
  const isTag = (p) => p.startsWith('#');
  if (!parts.some(isTag)) return;
  const bad = (msg) => { throw new ParseError(msg, line); };
  if (!queries) bad(`"${fact.name}" queries a tag; tags are queried only in a command's on [...]`);
  const seen = new Set();
  fact.tags = parts.filter(isTag).map((p) => {
    const colon = p.indexOf(':');
    if (colon < 0) bad(`Tag query ${p} has no value; write ${p}: value`);
    return tagEntry(p.slice(1, colon).trimEnd(), squash(p.slice(colon + 1)), seen, (n) => `Tag ${n} is queried twice in "${fact.name}"; a tag is queried once per fact`, bad);
  });
  fact.args = parts.filter((p) => !isTag(p)).join(', ');
}

/**
 * name  name*  name(args)  name*(args)  [@fresh<10s> | @eventual | @strong]  [as alias]; queries allows #tag: value args.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(f) where f = characters of the fact (derived by reading the code)
 * - Cyclomatic Complexity (CC): 14 measured; target <= 8, over budget
 * - Branch Coverage: 95.5% measured; target >= 90%
 * - CRAP Score: 14.0 measured; threshold <= 10, over budget
 * - Caching: none
 */
function parseFact(text, line, queries, idMsg) {
  const sc = new Scanner(text, line - 1);
  const name = sc.ident('an event or read model name', idMsg === VIEW_ID ? QIDENT : IDENT);
  const wildcard = sc.s[sc.i] === '*';
  if (wildcard) sc.i++;
  const args = sc.s[sc.i] === '(' ? squash(sc.balanced()) : '';
  const ann = parseAnnotations(sc);
  noNs(ann, line);
  if (idMsg) noId(ann, line, idMsg(name));
  const fact = { name, wildcard, args };
  readTagQueries(fact, line, queries);
  const fresh = ann.fresh || (ann.eventual && 'eventual') || (ann.strong && 'strong') || null;
  if (fresh) fact.freshness = fresh === true ? null : fresh;
  if (ann.optional) fact.optional = true;
  if (sc.eatWord('as')) fact.alias = sc.ident('another name after "as"', IDENT, 'Write it as in [item-added as added]');
  if (!sc.eof) sc.fail(`Expected "," or "]" after "${squash(text.slice(0, sc.i))}"`, COMMAS);
  return fact;
}

function parseFactList(inner, line, queries, idMsg) {
  return splitTop(inner).map((p) => parseFact(p, line, queries, idMsg));
}

/**
 * from [...] lists read models, and * reads an event stream, so a read model fact never takes it (#69).
 * Other fact errors stay on the statement line; this one names the line of its from.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(f) where f = characters of the fact list, one extra pass over the parsed facts (derived by reading the code)
 * - Cyclomatic Complexity (CC): 3 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 3.0 measured; threshold <= 10
 * - Caching: none
 */
function parseReadFacts(inner, line, fromLine) {
  const facts = parseFactList(inner, line, false, VIEW_ID);
  const star = facts.find((f) => f.wildcard);
  if (star) throw new ParseError(`Read model "${star.name}*" in from [...] takes no *; * reads an event stream and applies only to events. Write ${star.name}${star.args ? `(${star.args})` : ''}`, fromLine);
  return facts;
}

/**
 * [ event { payload } @annotations , ... ]: the cursor sits on the opening bracket. `refusal` says that reject CODE could stand here too.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(t) where t = characters of the event list (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: none
 */
function parseEmissions(sc, refusal) {
  if (refusal) sc.expect('[', '"[" or reject after the arrow', `${EVENTS_FORM}, or a refusal, as in reject SOLD_OUT`);
  else sc.expect('[', '"["', EVENTS_FORM);
  const emits = [];
  while (!sc.peek(']')) {
    const event = sc.ident('an event name');
    const em = { event, fields: [] };
    if (sc.peek('{')) {
      em.payload = squash(sc.balanced());
      em.fields = parseFields(em.payload);
    }
    const at = sc.i;
    const ann = parseAnnotations(sc);
    noNs(ann, ann.namespaced ? ann.namespaced[0].line : sc.lineAt(at));
    if ('id' in ann) throw new ParseError(EVENT_ID(event), sc.lineAt());
    if (Object.keys(ann).length) em.annotations = ann;
    emits.push(em);
    if (!sc.eat(',')) {
      sc.expect(']', `"," or "]" after "${event}"`, COMMAS);
      return emits;
    }
  }
  sc.i++;
  return emits;
}

/* The text in brackets at the cursor, or '' when none opens there: parentheses with nothing in them may be left out. Any bracket will do without `what`. */
function optionalArgs(sc, what, advice) {
  sc.ws();
  if (!'([{'.includes(sc.s[sc.i] || ' ')) return '';
  return what ? sc.wanted(what, advice) : sc.balanced();
}

const atGuard = (sc) => sc.peek('--[') || sc.peek('-[');

function parseGuard(sc) {
  const long = sc.peek('--[');
  sc.i += long ? 2 : 1; // onto the "[", for balanced()
  const guard = squash(sc.balanced(false, true));
  if (!sc.eat(long ? '-->' : '->')) throw new ParseError(`A guard opens and closes with the same arrow: --[guard]--> or -[guard]-> (this one opened with "${long ? '--[' : '-['}")`, sc.lineAt());
  return guard;
}

/* A guard that uses the word always beside other text, such as "always, x > 1" or "!always". */
const ALWAYS_WORD = /(^|[^\w-])always(?![\w-])/;

/* --[always]--> [events]: recorded with whichever branch runs; one per command, never a refusal or empty. */
function parseAlways(sc, cmd, rej, line) {
  if (cmd.always) throw new ParseError(`Command "${cmd.name}" has a second always edge; a command has at most one`, line);
  if (rej) throw new ParseError('An always edge records events and cannot refuse; write the refusal as its own --[guard]--> reject CODE branch', line);
  const emits = parseEmissions(sc);
  if (!emits.length) throw new ParseError('An always edge needs at least one event: --[always]--> [event-name { id }]', line);
  return { emits, line };
}

/* Notes the values one block writes, and puts each key it writes again on model.repeatedLines, for the rule repeated-attribute. */
function noter(model, owner) {
  const seen = new Map();
  return (key, value, line, said = `writes "${key}" more than once`) => {
    const first = seen.get(key);
    if (!first) { seen.set(key, { owner, said, value, lines: [line] }); return; }
    if (first.lines.length === 1) model.repeatedLines.push(first);
    first.lines.push(line);
    first.value = value;
  };
}

const breaksIn = (s) => s.split('\n').length - 1;

/**
 * { key: value, key } of an actor, service or worker; the last value of a key counts.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(b) where b = characters between the braces (derived by reading the code)
 * - Cyclomatic Complexity (CC): 5 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 5.0 measured; threshold <= 10
 * - Caching: none
 */
function parseAttributes(sc, model, owner) {
  const attributes = {};
  if (!sc.peek('{')) return attributes;
  const body = sc.balanced();
  const note = noter(model, owner);
  let line = sc.lineAt(sc.i - 1) - breaksIn(body); // a balanced region keeps its line breaks
  let at = 0;
  for (const part of splitTop(body)) {
    const next = body.indexOf(part, at);
    line += breaksIn(body.slice(at, next));
    at = next + part.length;
    const colon = part.indexOf(':');
    const key = colon > 0 ? part.slice(0, colon).trim() : part;
    attributes[key] = colon > 0 ? part.slice(colon + 1).trim() : true;
    note(key, attributes[key], line);
    line += breaksIn(part);
  }
  return attributes;
}

/**
 * Adds the systems of one external line to those before it, each once by name without regard to case; the last role written counts.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(v) where v = characters of the line (derived by reading the code)
 * - Cyclomatic Complexity (CC): 8 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 8.0 measured; threshold <= 10
 * - Caching: byName finds an earlier system without a scan
 */
function addExternals(byName, val, line, note) {
  for (const p of splitTop(val)) {
    const [, name, inBrackets] = p.match(/^([\w-]+)\s*(?:\((.*)\))?$/) || [p, p];
    const role = (inBrackets || '').trim();
    const key = name.toLowerCase();
    const old = byName.get(key) || { role: '' };
    if (role && role !== old.role) note(`external ${key}`, role, line, `gives "${name}" more than one role`);
    byName.set(key, { name, role: role || old.role });
  }
}

function parseSystem(sc, model) {
  const line = sc.lineAt();
  const name = sc.ident('a system name');
  const body = sc.wanted('"{" after the system name', 'Write system Shop { }');
  const sys = { name, externals: [], dataClassification: [], constraints: [], attrs: {}, line };
  const externals = new Map();
  const note = noter(model, `System ${name}`);
  let at = sc.lineAt(sc.i - 1) - breaksIn(body) - 1; // a balanced region keeps its line breaks
  for (const raw of body.split('\n')) {
    at++;
    const m = raw.match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/);
    if (!m) continue;
    const [, key, val] = m;
    if (key === 'external') { addExternals(externals, val, at, note); continue; }
    if (key === 'constraint') { sys.constraints.push(val); continue; }
    if (key === 'data-classification') { sys.dataClassification = [...new Set([...sys.dataClassification, ...splitTop(val)])]; continue; }
    note(key, val, at);
    sys.attrs[key] = val;
  }
  sys.externals = [...externals.values()];
  if (model.system) throw new ParseError('Only one system block is allowed', line);
  model.system = sys;
}

/**
 * extension ns { text }: the text as written goes to model.extensionBlocks; only braces end it, and eventline never reads inside it.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(b) where b = characters of the block (derived by reading the code)
 * - Cyclomatic Complexity (CC): 4 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 4.0 measured; threshold <= 10
 * - Caching: none
 */
function parseExtension(sc, model, ctx, line, m) {
  const namespace = m[1];
  if (ctx) throw new ParseError('An extension block goes at the top level, outside any context', line);
  if (!ID.test(namespace)) throw new ParseError(notNs(namespace), line);
  if (namespace === 'eventline') throw new ParseError("extension eventline is reserved; eventline's own statements need no block", line);
  sc.i += m[0].length - 1; // onto the "{"
  const text = sc.raw(true);
  model.extensionBlocks.push({ namespace, text, line, endLine: sc.lineAt(sc.i - 1) });
}

function parseActor(sc, model) {
  const line = sc.lineAt();
  const name = sc.ident('an actor name');
  const attributes = parseAttributes(sc, model, `Actor ${name}`);
  model.actors.push(annotated({ name, attributes, line }, parseAnnotations(sc), line));
}

function parseService(sc, model) {
  const line = sc.lineAt();
  const name = sc.ident('a service name');
  const attributes = parseAttributes(sc, model, `Service ${name}`);
  model.services.push(annotated({ name, attributes, line }, parseAnnotations(sc), line));
}

/**
 * worker Name { key: value } @annotations: a processor a policy names, declared once across the model.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(z) where z = characters of the declaration (derived by reading the code)
 * - Cyclomatic Complexity (CC): 3 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 3.0 measured; threshold <= 10
 * - Caching: sc.workers finds a repeat declaration without a scan
 */
function parseWorker(sc, model) {
  const line = sc.lineAt();
  const name = sc.ident('a worker name');
  const attributes = parseAttributes(sc, model, `Worker ${name}`);
  const annotations = parseAnnotations(sc);
  const id = idFrom(annotations, line);
  const twice = sc.workers.get(name);
  if (twice) throw new ParseError(`worker ${name} is declared twice (first on line ${twice.line}); a worker is declared once across the model`, line, twice.line);
  const w = { name, attributes, ...(Object.keys(annotations).length ? { annotations } : {}), notes: notesFrom(annotations), line, ...id };
  nsOn(w, annotations);
  sc.workers.set(name, w);
  model.workers.push(w);
}

/**
 * boundary Name(params) @annotations.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(b) where b = characters of the statement (derived by reading the code)
 * - Cyclomatic Complexity (CC): 1 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 1.0 measured; threshold <= 10
 * - Caching: none
 */
function parseBoundary(sc, model) {
  const line = sc.lineAt();
  const name = sc.ident('a boundary name');
  const params = splitTop(sc.wanted('"(" after the boundary name', 'Write what identifies it, as in boundary Order(orderId)'));
  const annotations = parseAnnotations(sc);
  model.boundaries.push(nsOn({ name, params, annotations, line, ...splitFrom(annotations, line), ...idFrom(annotations, line) }, annotations));
}

/**
 * view Name[(params)] = [ sources ] [=> { shape }] @annotations.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(v) where v = characters of the statement (derived by reading the code)
 * - Cyclomatic Complexity (CC): 5 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 5.0 measured; threshold <= 10
 * - Caching: none
 */
function parseView(sc, model) {
  const line = sc.lineAt();
  const name = sc.ident('a read model name');
  const paramDefs = parseParams(optionalArgs(sc));
  if (sc.peek('=>') || !sc.eat('=')) sc.fail('Expected "=" after the read model name', VIEW_FORM);
  const sources = parseFactList(sc.wanted('"[" after "="', VIEW_FORM), line, false, SOURCE_ID);
  let shape = [];
  if (sc.peek('=') || sc.peek('{')) { // neither can start the next statement
    sc.expect('=>', '"=>" before the read model shape', VIEW_FORM);
    shape = parseFields(sc.wanted('"{" after "=>"', VIEW_FORM));
  }
  const annotations = parseAnnotations(sc);
  const id = idFrom(annotations, line);
  const update = updateFrom(annotations, line);
  const awaits = awaitsFrom(annotations, line);
  const view = { name, params: paramNames(paramDefs), paramDefs, sources, shape, annotations, notes: notesFrom(annotations), triggers: triggersFrom(annotations), query: queryFrom(annotations), ...awaits, scenarios: [], line, endLine: 0 };
  nsOn(view, annotations);
  view.endLine = sc.endLine();
  Object.assign(view, update, id);
  model.views.push(view);
  sc.last = view;
}

/**
 * The outcomes of a command: --[guard]--> with events or a refusal, --[always]--> events, and --> for --[default]-->.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(c) where c = characters of the outcomes (derived by reading the code)
 * - Cyclomatic Complexity (CC): 8 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 8.0 measured; threshold <= 10
 * - Caching: none
 */
function parseOutcomes(sc, cmd) {
  while (atGuard(sc) || sc.peek('-->')) {
    const bline = sc.lineAt();
    const guard = sc.eat('-->') ? 'default' : parseGuard(sc);
    let emits = [];
    let reject = null;
    sc.ws();
    const rej = /^reject\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(sc.s.slice(sc.i, sc.i + 80));
    if (guard === 'always') { cmd.always = parseAlways(sc, cmd, rej, bline); continue; }
    if (ALWAYS_WORD.test(guard)) throw new ParseError('always stands alone in its guard: --[always]--> [events]', bline);
    if (rej) { sc.i += rej[0].length; reject = rej[1]; } else emits = parseEmissions(sc, true);
    cmd.branches.push({ guard: guard === 'default' ? null : guard, default: guard === 'default', emits, reject, line: bline });
  }
}

/**
 * actor -> command[(params)] [in Boundary(args)] @annotations, then its on/from clauses and branches.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(c) where c = characters of the command (derived by reading the code)
 * - Cyclomatic Complexity (CC): 9 measured; target <= 8, over budget
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 9.0 measured; threshold <= 10
 * - Caching: none
 */
function parseCommand(sc, model, actor, line) {
  const name = sc.ident('a command name');
  const bare = !sc.peek('(');
  const paramDefs = parseParams(bare ? '' : sc.balanced());
  const cmd = { actor, name, params: paramNames(paramDefs), paramDefs, boundary: null, on: [], from: [], branches: [], always: null, annotations: {}, notes: [], scenarios: [], line, endLine: 0 };
  sc.ws();
  const inClause = /^in\s+([A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)?)\s*\(/.exec(sc.s.slice(sc.i, sc.i + 120));
  if (inClause) {
    sc.i += inClause[0].length - 1;
    cmd.boundary = { name: inClause[1], args: squash(sc.balanced()) };
  }
  cmd.annotations = parseAnnotations(sc);
  cmd.notes = notesFrom(cmd.annotations);
  nsOn(cmd, cmd.annotations);
  cmd.triggers = triggersFrom(cmd.annotations);
  cmd.source = sourceFrom(cmd.annotations);
  Object.assign(cmd, appendFrom(cmd.annotations, line), conflictFrom(cmd.annotations, line), returnsFrom(cmd.annotations, line), positionFrom(cmd.annotations, line), commandSplit(cmd, line), idFrom(cmd.annotations, line));
  for (;;) {
    if (sc.keywordBracket('on')) {
      sc.i += 2;
      cmd.on.push(...parseFactList(sc.balanced(), line, true, EVENT_ID));
    } else if (sc.keywordBracket('from')) {
      sc.i += 4;
      cmd.from.push(...parseReadFacts(sc.balanced(), line, sc.lineAt()));
    } else break;
  }
  parseOutcomes(sc, cmd);
  if (!cmd.branches.length && cmd.always) throw new ParseError(`Command "${name}" has only an always edge; always events accompany an outcome, so add at least one --[guard]--> branch`, line);
  if (!cmd.branches.length) throw new ParseError(noOutcome(sc, cmd, bare), line);
  cmd.endLine = sc.endLine();
  model.commands.push(cmd);
  sc.last = cmd;
}

const SECOND_BOUNDARY = /^(?:,\s*(?:in\s+)?|in\s+)([A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)?\s*\((?:[^()\n]*\))?)/;

/* The message for a command without a branch: a second boundary, or a clause the parser could not read, is the cause when one stands there. Written without parentheses, it may be a processor whose command is missing. */
function noOutcome(sc, { name, boundary }, bare) {
  const second = boundary && SECOND_BOUNDARY.exec(sc.s.slice(sc.i, sc.i + 120));
  if (second) return `Command "${name}" can have one boundary, found ${second[1].endsWith(')') ? `a second: ${second[1]}` : sc.found()}. Keep one, and read the other id by a tag, as in on [item-bought*(#customer: customerId)]`;
  const clause = /^(?:on|from|in)(?![\w-])/.exec(sc.s.slice(sc.i, sc.i + 5));
  const advice = clause ? CLAUSE_FORMS[clause[0]] : `Write what happens on the next line, as in --> [item-bought], or a refusal, as in --[sold out]--> reject SOLD_OUT${bare ? `. If "${name}" is a processor, write its command after it, as in item-bought -> mailer -> sendMail` : ''}`;
  return `Command "${name}" needs at least one outcome, found ${sc.found()}. ${advice}`;
}

const APPEND_NAME = /^#?[A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)?$/;

/* Takes a command annotation out of the annotations: undefined when not written, a parse error when written twice. */
function takeOnce(ann, name, form, line) {
  const v = ann[name];
  delete ann[name];
  if (Array.isArray(v)) throw new ParseError(`${form}; @${name} is written more than once`, line);
  return v;
}

const { ID } = require('@productline/kernel/id-form'); // the id form every namespace shares (#156)
const EVENT_ID = (name) => `An event's id goes on its declaration: event ${name} { ... } @id(...)`;
const VIEW_ID = (name) => `A read model's id goes on its definition: view ${name}(...) = ... @id(...)`;
const SOURCE_ID = (name) => `An id goes where ${name} is declared, not where a read model reads it`;

/**
 * @id(name): { id }, or {} when not written. Taken out of the annotations and read from the raw text, so a list, a key=value or a split cannot pass.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(r) where r = characters of the annotation; O(1) when no @id is written (derived by reading the code)
 * - Cyclomatic Complexity (CC): 5 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 5.0 measured; threshold <= 10
 * - Caching: none
 */
function idFrom(ann, line) {
  if (!('id' in ann)) return {}; // no delete when not written, so other statements' annotations keep their shape
  const v = takeOnce(ann, 'id', 'Write the id once as @id(name)', line);
  if (v === undefined) return {};
  if (typeof v === 'string') throw new ParseError(`Write the id in parentheses, as @id(${v})`, line);
  const raw = rawOf(v).replace(/^"(.*)"$/, '$1');
  if (!raw) throw new ParseError('@id needs a value, as in @id(pay-invoice)', line);
  if (!ID.test(raw)) throw new ParseError(`"${raw}" is not an id; use lowercase letters, digits and -, starting with a letter, at most 64 characters`, line);
  return { id: raw };
}

/* @id where an element is not declared (a fact or a read-model source) is a parse error. */
function noId(ann, line, message) {
  if ('id' in ann) throw new ParseError(message, line);
}

/**
 * An actor, service or context with its id, its namespaced annotations, and its other annotations only when any are written.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(1) (derived by reading the code)
 * - Cyclomatic Complexity (CC): 2 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 2.0 measured; threshold <= 10
 * - Caching: none
 */
function annotated(el, ann, line) {
  Object.assign(el, idFrom(ann, line));
  nsOn(el, ann);
  if (Object.keys(ann).length) el.annotations = ann;
  return el;
}

/* Only positional values, such as the names of @append(#pair, today), or null. */
const positional = (v) => (v && typeof v === 'object' && Object.keys(v).join() === '_' ? v._ : null);

/* @append(#tag, alias, Event, Boundary): { append: names as written }, or {} when not written. */
function appendFrom(ann, line) {
  const form = 'Write the append condition once as @append(name, ...): #tag, an alias, an event or the boundary';
  const a = takeOnce(ann, 'append', form, line);
  if (a === undefined) return {};
  const names = positional(a);
  if (!names) throw new ParseError(form, line);
  const bad = names.find((n) => !APPEND_NAME.test(n));
  if (bad !== undefined) throw new ParseError(`${form}; "${bad}" is not one`, line);
  return { append: names };
}

/* @conflict(retry=N) or @conflict(fail): { conflict }, or {} when not written. */
function conflictFrom(ann, line) {
  const form = 'Write conflict handling once as @conflict(retry=N), with N a positive whole number, or @conflict(fail)';
  const c = takeOnce(ann, 'conflict', form, line);
  if (c === undefined) return {};
  if (String(positional(c)) === 'fail') return { conflict: { action: 'fail' } };
  const retry = c && typeof c === 'object' && Object.keys(c).join() === 'retry' && /^[1-9]\d*$/.test(c.retry);
  if (retry) return { conflict: { action: 'retry', limit: Number(c.retry) } };
  throw new ParseError(form, line);
}

const RETURNS_FORM = 'Write the response once as @returns(event | Shape { field, ... } from event), alternatives separated by |';
const RETURN_NAME = /^[A-Za-z_][\w-]*$/;
const RETURN_SHAPE = /^([A-Za-z_][\w-]*)\s*\{([^{}]*)\}\s*from\s+([A-Za-z_][\w-]*)$/;

/**
 * @returns(a | Shape { f, ... } from e): { returns: [{ event } | { shape, fields, event }] }, or {} when not written.
 * Reads the annotation's raw text, so a comma list, a key=value or a quoted name is an error, not a silently split value.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(r) where r = characters of the annotation (derived by reading the code)
 * - Cyclomatic Complexity (CC): 6 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 6.0 measured; threshold <= 10
 * - Caching: none
 */
function returnsFrom(ann, line) {
  const r = takeOnce(ann, 'returns', RETURNS_FORM, line);
  if (r === undefined) return {};
  const raw = typeof r === 'object' && typeof r.raw === 'string' ? r.raw : '';
  if (raw.includes('"')) throw new ParseError(`${RETURNS_FORM}; write names without quotes`, line);
  if (splitTop(raw).length > 1) throw new ParseError(`${RETURNS_FORM}; separate alternatives with |, not ,`, line);
  if (/^[^{]*=/.test(raw)) throw new ParseError(`${RETURNS_FORM}; @returns takes no key=value`, line);
  return { returns: raw.split('|').map((alt) => returnsAlternative(alt.trim(), line)) };
}

const POSITION_FORM = 'Write @position once, with no arguments, to return the position of the write';

/* @position: { position: true }, or {} when not written. */
function positionFrom(ann, line) {
  const p = takeOnce(ann, 'position', POSITION_FORM, line);
  if (p === undefined) return {};
  if (p !== true) throw new ParseError(`${POSITION_FORM}; @position takes no arguments`, line);
  return { position: true };
}

const AWAITS_FORM = 'Write the wait once as @awaits(command, ...), plain command names separated by ,';

/* The raw text of an annotation value, trimmed, or '' for a bare annotation. */
const rawOf = (v) => (v && typeof v === 'object' && typeof v.raw === 'string' ? v.raw.trim() : '');

/* @awaits(a, b): { awaits: ['a', 'b'] }, or {} when not written. */
function awaitsFrom(ann, line) {
  const a = takeOnce(ann, 'awaits', AWAITS_FORM, line);
  return a === undefined ? {} : { awaits: awaitsNames(rawOf(a), line) };
}

/**
 * The names of @awaits, read from the raw text as returnsFrom does, so a quote, a key=value or a split cannot hide a mistake.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(r) where r = characters of the annotation (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: none
 */
function awaitsNames(raw, line) {
  if (!raw) throw new ParseError(`${AWAITS_FORM}; name at least one command`, line);
  if (raw.includes('"')) throw new ParseError(`${AWAITS_FORM}; write names without quotes`, line);
  if (raw.includes('=')) throw new ParseError(`${AWAITS_FORM}; @awaits takes no key=value`, line);
  const names = raw.split(',').map((n) => n.trim());
  const bad = names.find((n) => !/^[A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)?$/.test(n));
  if (bad !== undefined) throw new ParseError(`${AWAITS_FORM}; ${bad ? `"${bad}" is not a plain name` : 'a name is empty'}`, line);
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) throw new ParseError(`${AWAITS_FORM}; "${twice}" is named twice`, line);
  return names;
}

/* One @returns alternative: an event name, or a shape with at least one distinct plain field. */
function returnsAlternative(alt, line) {
  if (!alt) throw new ParseError(`${RETURNS_FORM}; an alternative is empty`, line);
  if (RETURN_NAME.test(alt)) return { event: alt };
  const m = RETURN_SHAPE.exec(alt);
  if (!m) throw new ParseError(`${RETURNS_FORM}; "${alt}" is not one`, line);
  const fields = m[2].split(',').map((f) => f.trim());
  const bad = fields.find((f) => !RETURN_NAME.test(f));
  if (bad !== undefined) throw new ParseError(`${RETURNS_FORM}; shape ${m[1]} has field "${bad}", which is not a plain name`, line);
  const twice = fields.find((f, i) => fields.indexOf(f) !== i);
  if (twice) throw new ParseError(`${RETURNS_FORM}; shape ${m[1]} lists "${twice}" twice`, line);
  return { shape: m[1], fields, event: m[3] };
}

const UPDATE_FORM = 'Write the update mode once as @update(inline) or @update(async)';

/**
 * @update(inline) or @update(async) on a read model: { update }, or {} when not written.
 * Reads the raw text, so a key, a quote, the angle form or a second value is an error, not a silently parsed value.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(r) where r = characters of the annotation (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: none
 */
function updateFrom(ann, line) {
  const u = takeOnce(ann, 'update', UPDATE_FORM, line);
  if (u === undefined) return {};
  const raw = u && typeof u === 'object' && typeof u.raw === 'string' ? u.raw.trim() : '';
  if (!ANNOTATION_TABLE.update.values._.includes(raw)) throw new ParseError(UPDATE_FORM, line);
  return { update: raw };
}

/**
 * A command's @split: a placement error when it writes in a boundary, which states the choice instead, whatever the value.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(r) where r = characters of the annotation (derived by reading the code)
 * - Cyclomatic Complexity (CC): 3 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 3.0 measured; threshold <= 10
 * - Caching: none
 */
function commandSplit(cmd, line) {
  if (cmd.boundary && 'split' in cmd.annotations) throw new ParseError(`Command "${cmd.name}" writes in boundary ${cmd.boundary.name}; state @split on boundary ${cmd.boundary.name} instead`, line);
  return splitFrom(cmd.annotations, line);
}

const SPLIT_FORM = 'Write the split choice once as @split(refuse) or @split(accept)';

/**
 * @split(refuse) or @split(accept) on a boundary or a command with no boundary: { split }, or {} when not written.
 * Reads the raw text, so a bare @split, the angle form, a key, a quote or a second value is an error.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(r) where r = characters of the annotation (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: none
 */
function splitFrom(ann, line) {
  const v = takeOnce(ann, 'split', SPLIT_FORM, line);
  if (v === undefined) return {};
  const raw = v && typeof v === 'object' && typeof v.raw === 'string' ? v.raw.trim() : '';
  if (!ANNOTATION_TABLE.split.values._.includes(raw)) throw new ParseError(SPLIT_FORM, line);
  return { split: raw };
}

/* A policy starts from an event or a schedule. Then, optionally, from [views] it reads, then rules:
 *   --[guard]--> worker -> command(args)
 *   --[guard]--> worker -> [ events ]
 *   --[guard]--> [ events ]
 *   -> worker -> command(args)
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(p) where p = characters of the policy (derived by reading the code)
 * - Cyclomatic Complexity (CC): 22 measured; target <= 8, over budget
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 22.0 measured; threshold <= 10, over budget
 * - Caching: none
 */
function parsePolicy(sc, model, trigger, line) {
  if (trigger.event && sc.peek('{')) { trigger.payload = squash(sc.balanced()); trigger.fields = parseFields(trigger.payload); }
  const annotations = parseAnnotations(sc);
  const policy = nsOn({ name: null, trigger, annotations, notes: notesFrom(annotations), from: [], rules: [], line, endLine: 0 }, annotations);
  if (sc.keywordBracket('from')) { sc.i += 4; policy.from = parseReadFacts(sc.balanced(), line, sc.lineAt()); }
  if (trigger.readModels) {
    const more = parseAnnotations(sc);
    Object.assign(annotations, more);
    policy.notes = notesFrom(annotations);
    if (more.namespaced) policy.namespaced = (policy.namespaced || []).concat(more.namespaced);
  }
  const id = idFrom(annotations, line);
  if (trigger.readModels && !policy.from.length) throw new ParseError('An automation that starts from read models names at least one: from [ReadModel] -> worker -> command()', line);
  const what = trigger.event ? `on "${trigger.event}"` : trigger.readModels ? 'from read models' : `on "${trigger.schedule}"`;
  while (atGuard(sc) || sc.peek('->')) {
    const rline = sc.lineAt();
    const rule = { guard: null, worker: null, command: null, emits: [], line: rline };
    if (atGuard(sc)) rule.guard = parseGuard(sc);
    else sc.i += 2;
    if (rule.guard && ALWAYS_WORD.test(rule.guard)) throw new ParseError('always applies to commands; a policy runs one rule at a time, so list the event in that rule', rline);
    if (rule.guard === 'default') rule.guard = null;
    if (sc.peek('[')) {
      rule.emits = parseEmissions(sc);
    } else {
      rule.worker = sc.ident('a worker name, or "[" to list events');
      sc.expect('->', `"->" after "${rule.worker}"`, WORKER_FORM);
      if (sc.peek('[')) rule.emits = parseEmissions(sc);
      else {
        const cname = sc.ident('a command name', QIDENT);
        rule.command = { name: cname, args: squash(optionalArgs(sc, '"(" after the command name', WORKER_FORM)) };
      }
    }
    if (!rule.command && rule.emits.length === 0) throw new ParseError(`Policy ${what} needs a command or at least one event after ->`, rline);
    policy.rules.push(rule);
  }
  if (!policy.rules.length) throw new ParseError(`Policy ${what} needs a rule such as -> worker -> command()`, line);
  policy.endLine = sc.endLine();
  Object.assign(policy, id);
  model.policies.push(policy);
}

/* context Name { key: value ...  then statements }  Members belong to the context; other contexts see only what it publishes. */
const lineEndAt = (s, i) => { const n = s.indexOf('\n', i); return n < 0 ? s.length : n; };

/* The first span that starts at or after `from`, by binary search. */
function firstSpanFrom(spans, from) {
  let lo = 0;
  let hi = spans.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (spans[mid][0] < from) lo = mid + 1; else hi = mid; }
  return lo;
}

/* A context attribute value with block comments in it: on to the end of the line where its last block closes,
   each block read as one space. `raw` is the value up to the first line end, returned as it is when no block starts in it. */
function spannedValue(sc, from, raw) {
  const spans = sc.spans || [];
  const lo = firstSpanFrom(spans, from);
  let end = sc.i;
  let k = lo;
  for (; k < spans.length && spans[k][0] < end; k++) end = Math.max(end, lineEndAt(sc.s, spans[k][1]));
  if (k === lo) return raw;
  sc.i = end;
  let out = '';
  let at = from;
  for (let j = lo; j < k; j++) { out += `${sc.orig.slice(at, spans[j][0])}\u0000`; at = spans[j][1]; }
  return (out + sc.orig.slice(at, end)).replace(/[ \t\n]*\u0000[ \t\n]*/g, ' ');
}

function parseContext(sc, model) {
  const line = sc.lineAt();
  const name = sc.ident('a context name');
  const ann = parseAnnotations(sc);
  sc.expect('{', '"{" after the context name', 'Write context Billing { and, after its statements, }');
  const ctx = annotated({ name, description: '', role: 'core', publishes: [], attrs: {}, line }, ann, line);
  model.contexts.push(ctx);
  const note = noter(model, `Context ${name}`);
  for (;;) {
    sc.ws();
    if (sc.i >= sc.s.length) throw new ParseError(`The "{" of context ${name} is never closed. Add "}" on a line of its own after its last statement`, line);
    if (sc.eat('}')) { sc.last = null; return; }
    const attr = /^([a-z][a-z-]*)[ \t]*:[ \t]*([^\n]*)/.exec(sc.s.slice(sc.i));
    if (attr) {
      const at = sc.lineAt();
      sc.i += attr[0].length;
      const val = spannedValue(sc, sc.i - attr[2].length, attr[2]).replace(/(^|\s)\/\/.*$/, '').trim();
      if (attr[1] === 'publishes') { ctx.publishes = [...new Set([...ctx.publishes, ...splitTop(val)])]; continue; }
      note(attr[1], val, at);
      if (attr[1] === 'description') ctx.description = val;
      else if (attr[1] === 'role') ctx.role = val;
      else ctx.attrs[attr[1]] = val;
      continue;
    }
    parseStatement(sc, model, name);
  }
}

/**
 * flow Name "description" { step, step, ... } at the top level (#34): steps are names, each with its own line; a trailing comma is allowed.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(b) where b = characters of the statement (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 derived by reading the code; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 derived; threshold <= 10
 * - Caching: flows by name in sc.flows
 */
function parseFlow(sc, model, ctx, line) {
  if (ctx) throw new ParseError('A flow goes at the top level, outside any context', line);
  const name = sc.ident('a flow name');
  const str = sc.peek('"') && /"(?:[^"\\]|\\.)*"/y;
  let description = null;
  if (str) {
    str.lastIndex = sc.i;
    const m = str.exec(sc.s);
    if (!m) throw new ParseError('The description of the flow is never closed. Add the second quotation mark, as in flow Checkout "from cart to payment" { pay, ship }', sc.lineAt());
    description = unquote(m[0]);
    sc.i += m[0].length;
  }
  sc.expect('{', '"{" after the flow name', FLOW_FORM);
  const steps = [];
  if (sc.peek(',') && (sc.i++, !sc.peek('}'))) sc.fail('Expected a step name', FLOW_FORM);
  while (!sc.eat('}')) {
    steps.push({ name: sc.ident('a step name, or "}"', QIDENT), kind: null, context: null, line: sc.lineAt() });
    if (!sc.eat(',') && !sc.peek('}')) sc.fail('Expected "," or "}" after a flow step', FLOW_FORM);
  }
  if (!steps.length) throw new ParseError(`flow ${name} names no steps; write flow ${name} { first, second }`, line);
  const twice = sc.flows.get(name);
  if (twice) throw new ParseError(`flow ${name} is declared twice (first on line ${twice.line}); a flow name is unique across the model`, line, twice.line);
  const flow = { name, description, steps, line, endLine: sc.lineAt() };
  sc.flows.set(name, flow);
  model.flows.push(flow);
  sc.last = null;
}

/* scenario "name" { ...lines as written... }  Checks the command or view just above it.
   The body is kept as written, so Gherkin can hold any characters, and ends at a line holding only "}". */
/* A scenario written as steps instead of prose. Lowercase keywords, one step to a line:
     given [a-done { id: 1 }, b-done]     (zero or more)
     when go(id: 1)                       (exactly one)
     then [c-done { id: 1 }]  |  then reject CODE
   A scenario is typed when a line has that shape; Gherkin ("Given a user ...") stays prose. Returns null for prose. */
const STEP_START = /^\s*(given\s*\[|when\s+[A-Za-z_][\w-]*\s*\(|then\s*\[|then\s+reject\s)/;
function parseSteps(raw, firstLine, name) {
  if (!raw.some((l) => STEP_START.test(l))) return null;
  const steps = { given: [], when: null, then: null };
  raw.forEach((text, i) => {
    const at = firstLine + i;
    const t = text.trim();
    if (!t) return;
    const word = /^(given|when|then)\b/.exec(t);
    if (!word) throw new ParseError(`Scenario "${name}" mixes steps with other text. A step is given [...], when command(...), or then [...] / then reject CODE`, at);
    const rest = t.slice(word[1].length);
    const sub = new Scanner(rest.trim(), at - 1);
    if (word[1] === 'when') {
      if (steps.when) throw new ParseError(`Scenario "${name}" has two when steps; a scenario checks one command`, at);
      const cname = sub.ident('a command name');
      const args = sub.peek('(') ? squash(sub.balanced()) : '';
      steps.when = { name: cname, args, fields: parseFields(args), line: at };
    } else if (word[1] === 'given') {
      for (const e of parseEmissions(sub)) steps.given.push({ event: e.event, fields: e.fields, payload: e.payload || '', line: at });
    } else {
      if (steps.then) throw new ParseError(`Scenario "${name}" has two then steps`, at);
      const rej = /^reject\s+([A-Za-z_][A-Za-z0-9_]*)\s*$/.exec(rest.trim());
      steps.then = rej ? { reject: rej[1], events: [], line: at } : { reject: null, events: parseEmissions(sub, true).map((e) => ({ event: e.event, fields: e.fields, payload: e.payload || '' })), line: at };
    }
  });
  return steps;
}

function parseScenario(sc, target, line) {
  const head = /^\s*"((?:[^"\\]|\\.)*)"[ \t]*\{[ \t]*\n/.exec(sc.s.slice(sc.i));
  if (!head) throw new ParseError('A scenario is: scenario "name" {, then its lines, then } on a line of its own', line);
  if (!target) throw new ParseError('A scenario goes right after the command or read model it checks', line);
  const name = unquote(`"${head[1]}"`);
  sc.i += head[0].length;
  const lines = [];
  const raw = [];
  for (;;) {
    if (sc.i >= sc.s.length) throw new ParseError(`The "{" of scenario "${name}" is never closed. Add "}" on a line of its own after its last step`, line);
    let end = sc.s.indexOf('\n', sc.i);
    if (end < 0) end = sc.s.length;
    const text = sc.s.slice(sc.i, end);
    const shown = sc.orig.slice(sc.i, end); // a block in a typed step is kept in the scenario text as written
    sc.i = Math.min(end + 1, sc.s.length);
    if (text.trim() === '}') break;
    raw.push(text);
    lines.push(shown);
  }
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)[0].length), Infinity);
  const steps = parseSteps(raw, line + 1, name);
  target.scenarios.push({ name, text: lines.map((l) => l.slice(Number.isFinite(indent) ? indent : 0).replace(/\s+$/, '')).join('\n'), line, steps });
  sc.last = target;
}

function parseStatement(sc, model, ctx) {
  const before = { actors: model.actors.length, services: model.services.length, workers: model.workers.length, boundaries: model.boundaries.length, views: model.views.length, commands: model.commands.length, policies: model.policies.length };
  sc.prev = sc.last;
  sc.last = null;
  parseOne(sc, model, ctx);
  if (ctx) for (const k of Object.keys(before)) for (let i = before[k]; i < model[k].length; i++) model[k][i].context = ctx;
}

/* An event-triggered policy: the word is the event. */
const eventPolicy = (sc, model, word, line) => parsePolicy(sc, model, { event: word, readModels: false, fields: [] }, line);

/* policy Name = <any policy statement>: parse the statement, then name the one policy it made. */
function parseNamedPolicy(sc, model, ctx, line) {
  const name = sc.ident('a policy name');
  sc.eat('=');
  const n = model.policies.length;
  parseOne(sc, model, ctx);
  const p = model.policies[n];
  if (model.policies.length !== n + 1 || p.name) throw new ParseError(`policy ${name} = needs what starts it and what it does. Write it as in policy P = item-bought -> mailer -> sendMail(itemId)`, line);
  p.name = name;
}

const TAG_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const TAG_VALUE = /^(?:([A-Za-z_][A-Za-z0-9_]*)|sorted\((.*)\))$/;

/* One tag, on a declaration or in a query: the name rule, reserved window, once per list. */
function tagName(name, seen, twice, bad) {
  if (!TAG_NAME.test(name)) bad(`"${name}" is not a tag name; use letters, digits and _`);
  if (name === 'window') bad('The tag name window is reserved, because a fact uses window: for its time window');
  if (seen.has(name)) bad(twice(name));
  seen.add(name);
}

/* One tag as { name, expr, fields }: its value is one name or sorted(name, name, ...). */
function tagEntry(name, value, seen, twice, bad) {
  tagName(name, seen, twice, bad);
  const wrong = () => bad(`Tag ${name} has the value "${value}"; a tag value is one field or sorted(field, field, ...)`);
  const m = TAG_VALUE.exec(value) || wrong();
  if (m[1]) return { name, expr: value, fields: [m[1]] };
  const args = splitTop(m[2]);
  if (args.length < 2 || !args.every((a) => TAG_NAME.test(a))) wrong();
  return { name, expr: `sorted(${args.join(', ')})`, fields: [...new Set(args)] };
}

/**
 * Reads @tags(name: value, ...) into [{ name, expr, fields }]: a value is one name or sorted(name, name, ...); fields are the names it reads, without repeats.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(t·a) where t = tags, a = arguments per value (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: none
 */
function parseTags(ann, line) {
  const bad = (msg) => { throw new ParseError(msg, line); };
  if (Array.isArray(ann)) bad('@tags is written once per event; list every tag in it');
  const entries = (ann && ann._) || [];
  if (ann && Object.keys(ann).some((k) => k !== '_')) bad('Write each tag as name: value, not name=value');
  if (!entries.length) bad('@tags is empty; list at least one tag, such as @tags(swiper: swiperId)');
  const seen = new Set();
  return entries.map((entry) => {
    const colon = entry.indexOf(':');
    const name = (colon < 0 ? entry : entry.slice(0, colon)).trim();
    const value = squash(colon < 0 ? entry : entry.slice(colon + 1));
    return tagEntry(name, value, seen, (n) => `Tag ${n} is named twice; a tag is named once per event`, bad);
  });
}

/**
 * event item-added { fields } @tags(...): declared once across the model; tags need the field list.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(z) where z = characters of the declaration (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: sc.declared finds a repeat declaration without a scan
 */
function parseEventDeclaration(sc, model, ctx, line, decl) {
  const name = decl[1];
  sc.i += decl[0].length;
  const fields = sc.peek('{') ? parseFields(sc.balanced()) : null;
  const annotations = parseAnnotations(sc);
  const twice = sc.declared.get(name);
  if (twice) throw new ParseError(`event ${name} is declared twice (first on line ${twice.line}); an event is declared once across the model`, line, twice.line);
  const d = { name, fields, line, context: ctx || null };
  if ('tags' in annotations) {
    if (!fields) throw new ParseError(`Tags need the event's field list; write event ${name} { fields } @tags(...)`, line);
    d.tags = parseTags(annotations.tags, line);
    delete annotations.tags;
  }
  Object.assign(d, idFrom(annotations, line));
  if (Object.keys(annotations).length) d.annotations = annotations;
  nsOn(d, annotations);
  sc.declared.set(name, d);
  model.declarations.push(d);
}

/* actor -> command(...) or event -> worker -> ...: a second arrow makes the name a worker, anything else a command. */
function parseArrow(sc, model, word, line) {
  const save = sc.i;
  sc.i += 2;
  sc.ident('a name after "->"', IDENT, ARROW_FORM);
  const isCommand = !sc.peek('->');
  sc.i = save;
  if (!isCommand) return eventPolicy(sc, model, word, line);
  sc.i += 2;
  return parseCommand(sc, model, word, line);
}

/* from [ReadModel] -> worker -> command(): the cursor goes back onto "from" so parsePolicy reads the list. */
function parseFromAutomation(sc, model, rest, line) {
  if (!/^\s*\[/.test(rest)) throw new ParseError('An automation reads read models: write from [ReadModel] -> worker -> command(), or event from [ReadModel] -> worker -> command()', line);
  sc.i = sc.s.lastIndexOf('from', sc.i);
  return parsePolicy(sc, model, { event: null, schedule: null, readModels: true, fields: [] }, line);
}

/* A timer starts a policy: every 5 minutes, or cron "0 * * * *". */
const timer = (sc, model, line, m, schedule) => {
  sc.i += m[0].length;
  return parsePolicy(sc, model, { event: null, schedule, readModels: false, fields: [] }, line);
};

/* After a word, the policy forms that start on an event: { fields }, a guard, an annotation or from [...]. */
const startsEventPolicy = (sc) => sc.peek('{') || atGuard(sc) || sc.peek('@') || sc.keywordBracket('from');

/**
 * After readmodel or view: annotations, then from [...] with no lone "=" after it (#180). The cursor is left where it was.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(a + b) where a = characters of the annotations and b = characters of the bracket list; runs only after readmodel and view (derived by reading the code)
 * - Cyclomatic Complexity (CC): 2 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 2.0 measured; threshold <= 10
 * - Caching: none
 */
const readsLikePolicy = (sc) => {
  const at = sc.i;
  parseAnnotations(sc);
  const policy = sc.keywordBracket('from') && (sc.i += 4, sc.balanced(), sc.ws(), !/^=(?![=>])/.test(sc.s.slice(sc.i, sc.i + 2)));
  sc.i = at;
  return policy;
};

const fromHint = (word) => `"${word} from [...]" is not a statement; ${word} declares a read model, as in ${word} Name(id) = [event*(id)] => { ... }. To read read models in a policy, write "from [ItemCount(listId)] -> worker -> command()" to act whenever they change, "item-added from [ItemCount(listId)] -> ..." to act on an event, or "every 1 hours from [ItemCount(listId)] -> ..." to act on a schedule`;

/* A block keyword is followed by a name; "context", "system" and "boundary" alone stay ordinary words. */
const NAMED = /^\s*[A-Za-z_]/;

/*
 * Every statement form, tried in this order; the first whose match returns something wins.
 * The order is behavior: "event name {" before "event -> worker", "readmodel from [" (an error) before a read model, and so on.
 * match(word, rest, sc) may return a regex match, which parse receives as m.
 */
const FORMS = [
  { match: (w, rest) => w === 'context' && NAMED.test(rest), parse: (sc, model, ctx, line) => {
    if (ctx) throw new ParseError('A context cannot contain another context', line);
    return parseContext(sc, model);
  } },
  { match: (w, rest) => w === 'system' && NAMED.test(rest), parse: (sc, model, ctx, line) => {
    if (ctx) throw new ParseError('The system block goes at the top level, outside any context', line);
    return parseSystem(sc, model);
  } },
  // "extension" followed by anything but "ns {" on the same line keeps its old meaning: a policy on an event called extension
  { match: (w, rest) => w === 'extension' && /^[ \t]+([\w-]+)[ \t]*\{/.exec(rest), parse: parseExtension },
  // "flow" followed by a name other than from on the same line is a flow (#34); every other "flow" is a policy on an event called flow
  { match: (w, rest) => w === 'flow' && /^[ \t]+(?!from(?![\w-]))[A-Za-z_]/.test(rest), parse: parseFlow },
  // "policy" followed by anything but "Name =" keeps its old meaning
  { match: (w, rest) => w === 'policy' && /^\s*[A-Za-z_][\w-]*\s*=(?![=>])/.test(rest), parse: (sc, model, ctx, line) => parseNamedPolicy(sc, model, ctx, line) },
  // "event" followed by anything but a declaration keeps its old meaning
  { match: (w, rest) => {
    const decl = w === 'event' && /^[ \t]+([A-Za-z_][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*)[ \t]*(?=\{|\/\/|\n|$|@)/.exec(rest);
    return decl && decl[1] !== 'from' ? decl : null;
  }, parse: (sc, model, ctx, line, m) => parseEventDeclaration(sc, model, ctx, line, m) },
  { match: (w, rest) => w === 'scenario' && /^\s*"/.test(rest), parse: (sc, model, ctx, line) => parseScenario(sc, sc.prev, line) },
  { match: (w, rest) => w === 'actor' && NAMED.test(rest), parse: (sc, model) => parseActor(sc, model) },
  { match: (w, rest) => w === 'service' && NAMED.test(rest), parse: (sc, model) => parseService(sc, model) },
  // "worker" followed by a line break, "->", "{", "@", "--[" or "from [" keeps its old meaning: a policy on an event called worker
  { match: (w, rest) => w === 'worker' && /^[ \t]+(?!from\s*\[)[A-Za-z_]/.test(rest), parse: (sc, model) => parseWorker(sc, model) },
  { match: (w, rest) => w === 'boundary' && NAMED.test(rest), parse: (sc, model) => parseBoundary(sc, model) },
  // "readmodel from [...]" or "view from [...]" with no lone "=" after it is not a statement (#180); "view from [a] = ..." is a read model named from
  { match: (w, rest, sc) => (w === 'view' || w === 'readmodel') && readsLikePolicy(sc), parse: (sc, model, ctx, line, m, word) => { throw new ParseError(fromHint(word), line); } },
  { match: (w, rest) => (w === 'view' || w === 'readmodel') && NAMED.test(rest), parse: (sc, model) => parseView(sc, model) },
  { match: (w, rest) => w === 'every' && /^\s*(\d+)\s+(seconds?|minutes?|hours?|days?)\b/.exec(rest), parse: (sc, model, ctx, line, m) => timer(sc, model, line, m, `every ${m[1]} ${m[2]}`) },
  { match: (w, rest) => w === 'cron' && /^\s*"([^"]*)"/.exec(rest), parse: (sc, model, ctx, line, m) => timer(sc, model, line, m, `cron "${m[1]}"`) },
  { match: (w, rest, sc) => sc.peek('->'), parse: (sc, model, ctx, line, m, word) => parseArrow(sc, model, word, line) },
  { match: (w, rest, sc) => startsEventPolicy(sc), parse: (sc, model, ctx, line, m, word) => eventPolicy(sc, model, word, line) },
  { match: (w) => w === 'from', parse: (sc, model, ctx, line, m, word, rest) => parseFromAutomation(sc, model, rest, line) },
];

/* The message for a word that starts no statement: a keyword without what it needs, or any other word. */
function notStatement(word, rest) {
  const form = KEYWORD_FORMS.get(word);
  if (form) return `"${word}" needs ${/^[ \t]*(?:\n|$)/.test(rest) ? 'more' : 'something else'} after it. Write it as in ${form}`;
  return `Unexpected "${word}". Write who does what, as in Customer -> buy(itemId), or start with one of ${[...KEYWORD_FORMS.keys()].join(', ')}, from`;
}

/**
 * Parses one statement at the cursor (hot path of parse): the first of FORMS that matches.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(z) per statement where z = characters of the statement; O(n) per parse (derived by reading the code)
 * - Cyclomatic Complexity (CC): 3 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 3.0 measured; threshold <= 10
 * - Caching: event declarations are found by name in sc.declared
 */
function parseOne(sc, model, ctx) {
  const line = sc.lineAt();
  const word = sc.ident('a statement', IDENT, 'A statement starts with a word, as in Customer -> buy(itemId)');
  const rest = sc.s.slice(sc.i);
  for (const form of FORMS) {
    const m = form.match(word, rest, sc);
    if (m) return form.parse(sc, model, ctx, line, m, word, rest);
  }
  throw new ParseError(notStatement(word, rest), line);
}

/* The first line that records or reads an event that nothing declares. */
const eventLine = (model, name) => [
  ...model.commands.flatMap((c) => c.branches.filter((b) => b.emits.some((e) => e.event === name)).map((b) => b.line)),
  ...model.commands.filter((c) => c.always && c.always.emits.some((e) => e.event === name)).map((c) => c.always.line),
  ...model.policies.flatMap((p) => p.rules.filter((r) => r.emits.some((e) => e.event === name)).map((r) => r.line)),
  ...model.commands.filter((c) => c.on.some((f) => f.name === name)).map((c) => c.line),
  ...model.views.filter((v) => v.sources.some((s) => s.name === name)).map((v) => v.line),
  ...model.policies.filter((p) => p.trigger.event === name).map((p) => p.line),
][0];

/* The scanner over a model text: when it has block comments, over a copy with each one turned to spaces, line breaks kept. */
function scannerFor(text) {
  const { spans, unclosed } = blockComments(text);
  if (!spans.length) return new Scanner(text);
  const sc = new Scanner(maskComments(text, spans));
  sc.orig = text;
  sc.spans = spans;
  sc.spanAt = new Map(spans.map((sp) => [sp[0], sp]));
  if (unclosed >= 0) throw new ParseError('The comment is never closed. Add */ where it ends', sc.lineAt(unclosed));
  return sc;
}

const scopeOf = (x) => (x.context ? ['in ' + x.context, 'in its context'] : ['at the top level', 'outside any context']);

/* The parse error for the second of two elements one scope defines, carrying the first one's line (#51). */
function twice(x, first, what, rest) {
  const [where, tail] = scopeOf(x);
  return new ParseError(`${what} ${x.name} is ${rest === 'name' ? 'named' : 'defined'} twice ${where} (first on line ${first.line}); ${rest === 'name' ? `a policy name is unique ${tail}` : `${what === 'boundary' ? 'a boundary' : 'a read model'} is defined once ${tail}`}`, x.line, first.line);
}

/**
 * A read model, boundary or named policy defined twice in one scope, and a named policy sharing a name with a command or read
 * model of its scope or with any event (#33, #51): throws the error at the earliest second definition.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(r + p) where r = repeats the name index recorded, p = policies, a few Map reads each (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 derived by reading the code; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 derived; threshold <= 10
 * - Caching: none; reads the name index lib/scopes.js built in Model.finalize instead of indexing again (#208)
 */
function repeats(model) {
  const errs = [];
  for (const e of model.repeated) {
    const [what, rest] = REPEATED[e.kind] || [];
    if (what) for (let i = 1; i < e.els.length; i++) errs.push(twice(e.els[i], e.els[0], what, rest));
  }
  const first = (kind, p) => {
    const e = pick(model.scopes.get(kind).get(p.name) || [], p.context || null);
    return e && e.els.length ? e.els[0].line : 0;
  };
  for (const p of model.policies) {
    if (!p.name) continue;
    const e = model.events.get(p.name);
    const cmd = first('command', p);
    const view = !cmd && first('view', p);
    const clash = cmd ? ['a command', cmd] : view ? ['a read model', view] : e && (e.declared ? ['an event declared', e.declared.line] : ['an event', eventLine(model, p.name)]);
    if (clash) errs.push(new ParseError(`Policy "${p.name}" has the same name as ${clash[0]} on line ${clash[1]}; give the policy another name`, p.line, clash[1]));
  }
  if (errs.length) throw errs.reduce((a, b) => (b.line < a.line ? b : a));
}

const REPEATED = { view: ['read model'], boundary: ['boundary'], policy: ['policy', 'name'] };

/**
 * Parses DSL text into a finalized Model.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(n) where n = characters, plus repeats() over the elements (derived by reading the code)
 * - Cyclomatic Complexity (CC): 2 derived by reading the code; target <= 8 (the repeat checks moved to repeats(), #51)
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 2.0 derived; threshold <= 10
 * - Caching: none; Model.finalize builds the event index and the name scopes once
 */
function parse(content) {
  const model = new Model();
  const sc = scannerFor(content.replace(/\r\n?/g, '\n'));
  while (!sc.eof) parseStatement(sc, model, null);
  model.finalize();
  repeats(model);
  return model;
}

module.exports = { parse, ParseError, splitTop };
