'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const vm = require('node:vm');
const { layout, copy, counter } = require('../scripts/build-pages.js');
const pages = require('../pages.json');

test('the artifact puts the landing page on top, eventline, archline, productline and frontline below site, and the docs and its app under eventline', () => {
  assert.deepEqual(layout(pages), [
    ['products/productline/app/dist-landing', '.'],
    ['products/eventline/site', 'eventline', 'app'],
    ['docs-site/dist', 'eventline/docs'],
    ['products/productline/app/dist-eventline', 'eventline/app'],
    ['products/productline/app/dist', 'archline'],
    ['products/productline/app/dist-productline', 'app'],
    ['products/productline/app/dist-frontline', 'frontline'],
  ]);
});

test('the layout refuses a root, archline, productline or frontline that is not a folder below site', () => {
  const { site, root, archline, productline } = pages;
  for (const key of ['root', 'archline', 'productline', 'frontline']) {
    for (const bad of [site, '/elsewhere/', pages[key].slice(0, -1), undefined]) {
      const json = { ...pages, [key]: bad };
      assert.throws(() => layout(json), new RegExp(`${key} .* below site`), JSON.stringify(json));
    }
  }
  assert.throws(() => layout({ ...pages, archline: root }), /archline .* same folder/);
  assert.throws(() => layout({ ...pages, productline: root }), /json productline .* same folder as root or archline/);
  assert.throws(() => layout({ ...pages, productline: archline }), /json productline .* same folder as root or archline/);
  for (const other of [root, archline, productline]) {
    assert.throws(() => layout({ ...pages, frontline: other }), /json frontline .* same folder as root, archline or productline/);
  }
  assert.throws(() => layout({ ...pages, eventlineApp: `${root}model/` }), /eventlineApp .* folder app\/ in root/);
});

test('the copy leaves out the .vite folder, so the Vite manifest stays in the build and out of the published tree (#232)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'build-pages-'));
  try {
    fs.mkdirSync(path.join(tmp, 'dist', '.vite'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'dist', 'index.html'), '');
    fs.writeFileSync(path.join(tmp, 'dist', '.vite', 'manifest.json'), '{}');
    copy([['dist', 'archline']], path.join(tmp, 'out'), tmp);
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'out', 'archline')), ['index.html']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

const script = path.join(__dirname, '..', 'scripts', 'build-pages.js');

// A repository tree with pages.json and one file in each source, so main runs without the real builds.
function tree(json = { ...pages, visits: { ...pages.visits, website: '' } }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'build-pages-main-'));
  fs.writeFileSync(path.join(tmp, 'pages.json'), JSON.stringify(json));
  for (const src of ['products/productline/app/dist-landing', 'products/eventline/site', 'docs-site/dist', 'products/productline/app/dist', 'products/productline/app/dist-productline', 'products/productline/app/dist-frontline', 'products/productline/app/dist-eventline']) {
    fs.mkdirSync(path.join(tmp, src), { recursive: true });
    fs.writeFileSync(path.join(tmp, src, 'index.html'), src);
  }
  // The app before this one: its files stay in the repository, because other code uses some, and are not published (spec 099).
  fs.mkdirSync(path.join(tmp, 'products/eventline/site/app'));
  fs.writeFileSync(path.join(tmp, 'products/eventline/site/app/store.js'), '');
  return tmp;
}

// Runs main in its own process on the tree, so its exit codes and messages are what the command line gives.
const run = (tmp, ...args) => spawnSync(process.execPath, ['-e', `require(${JSON.stringify(script)}).main(process.argv.slice(1), process.cwd())`, ...args], { cwd: tmp, encoding: 'utf8' });

test('main writes every source to its folder under <out> and says so', () => {
  const tmp = tree();
  try {
    const r = run(tmp, 'out');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'build-pages: wrote out\n');
    for (const [src, to] of [['products/productline/app/dist-landing', '.'], ['products/eventline/site', 'eventline'], ['docs-site/dist', 'eventline/docs'], ['products/productline/app/dist', 'archline'], ['products/productline/app/dist-productline', 'app'], ['products/productline/app/dist-frontline', 'frontline'], ['products/productline/app/dist-eventline', 'eventline/app']]) {
      assert.equal(fs.readFileSync(path.join(tmp, 'out', to, 'index.html'), 'utf8'), src);
    }
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'out/eventline/app')), ['index.html']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('main from the command line without <out> prints the usage and exits 2', () => {
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^usage: node scripts\/build-pages\.js <out>/);
});

test('main exits 1 with a message for a bad pages.json, an existing <out>, a missing build, two sources on one file and a failed copy', () => {
  const cases = [
    ['a bad pages.json', (tmp) => fs.writeFileSync(path.join(tmp, 'pages.json'), JSON.stringify({ ...pages, archline: pages.root })), 'out', /^build-pages: pages\.json archline .* same folder/],
    ['an existing <out>', (tmp) => fs.mkdirSync(path.join(tmp, 'out')), 'out', /^build-pages: out already exists/],
    ['a missing build', (tmp) => fs.rmSync(path.join(tmp, 'docs-site', 'dist'), { recursive: true }), 'out', /^build-pages: docs-site\/dist is missing/],
    ['two sources on one file', (tmp) => fs.cpSync(path.join(tmp, 'products', 'eventline', 'site'), path.join(tmp, 'products/productline/app/dist-landing', 'eventline'), { recursive: true }), 'out', /^build-pages: two sources write the same file/],
    ['a failed copy', () => {}, 'pages.json/out', /^build-pages: copy failed/],
  ];
  for (const [what, spoil, out, message] of cases) {
    const tmp = tree();
    try {
      spoil(tmp);
      const r = run(tmp, out);
      assert.equal(r.status, 1, what);
      assert.match(r.stderr, message, what);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
});

const visits = { server: 'https://count.example', host: 'bytesbybrandon.github.io', website: '00000000-0000-4000-8000-000000000000' };

// Runs the script of a page as a browser would, and returns what it sends. Nothing leaves this process.
function sent({ url = `https://${visits.host}${pages.productline}`, referrer = '', navigator = {}, storage = {}, fetch } = {}) {
  const calls = [];
  const context = {
    location: new URL(url), document: { referrer, title: 'SecretModel' }, navigator: { language: 'en-US', ...navigator }, screen: { width: 1280, height: 800 },
    localStorage: { getItem: (key) => { if (storage === null) throw new Error('blocked'); return storage[key] ?? null; } },
    fetch: fetch || ((to, options) => { calls.push([to, options]); return Promise.reject(new Error('offline')); }),
  };
  vm.runInNewContext(counter(visits).replace(/^<script>|<\/script>$/g, ''), context);
  return calls;
}

test('a page sends one page view: its path alone, and never the model in the address or the title', () => {
  const calls = sent({ url: `https://${visits.host}${pages.productline}?q=SecretModel#play=SecretModel` });
  assert.equal(calls.length, 1);
  const [to, { body, ...options }] = calls[0];
  assert.equal(to, 'https://count.example/api/send');
  assert.equal(JSON.stringify(options), JSON.stringify({ method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', keepalive: true, priority: 'low' }));
  assert.deepEqual(JSON.parse(body), { type: 'event', payload: { website: visits.website, hostname: visits.host, url: pages.productline, language: 'en-US', screen: '1280x800', referrer: '' } });
});

test('another site is named without its page, and this site is not named', () => {
  const from = (referrer) => JSON.parse(sent({ referrer })[0][1].body).payload.referrer;
  assert.equal(from('https://news.example:8080/item?id=1#SecretModel'), 'https://news.example:8080');
  assert.equal(from('https://news.example?id=1'), 'https://news.example');
  assert.equal(from(`https://${visits.host}${pages.site}docs/`), '');
  assert.equal(from('android-app://com.example/'), '');
});

test('a page sends nothing on another host, when the browser asks for it, when switched off and when storage is blocked', () => {
  assert.equal(sent().length, 1);
  for (const [why, page] of Object.entries({
    'another host': { url: `http://127.0.0.1:4173${pages.productline}` },
    'Do Not Track': { navigator: { doNotTrack: '1' } },
    'Global Privacy Control': { navigator: { globalPrivacyControl: true } },
    'switched off': { storage: { 'umami.disabled': '1' } },
    'blocked storage': { storage: null },
  })) assert.equal(sent(page).length, 0, why);
});

test('a browser without fetch, or that refuses it, shows no error', () => {
  assert.doesNotThrow(() => sent({ fetch: () => { throw new Error('refused'); } }));
});

test('without a website id nothing is added, and a wrong one stops the build', () => {
  assert.equal(counter({ ...visits, website: '' }), '');
  assert.throws(() => counter({ ...visits, website: 'my-site' }), /visits\.website my-site is not a website id/);
});

test('main puts the script once into every page, and leaves the verification file and other files alone', () => {
  for (const website of ['', visits.website]) {
    const tmp = tree({ ...pages, visits: { ...visits, website } });
    const site = path.join(tmp, 'products/eventline/site');
    try {
      const page = '<html><head><title>$& x</title></head><body>&lt;/head></body></html>';
      const all = ['products/productline/app/dist-landing', 'products/eventline/site', 'docs-site/dist', 'products/productline/app/dist', 'products/productline/app/dist-productline', 'products/productline/app/dist-frontline', 'products/productline/app/dist-eventline'];
      for (const src of all) fs.writeFileSync(path.join(tmp, src, 'index.html'), page);
      fs.writeFileSync(path.join(site, 'google070934db83690f67.html'), 'google-site-verification');
      fs.writeFileSync(path.join(site, 'site.js'), '"</head>"');
      const r = run(tmp, 'out');
      assert.equal(r.status, 0, r.stderr);
      const script = counter({ ...visits, website });
      for (const to of ['', 'eventline', 'eventline/docs', 'eventline/app', 'archline', 'app', 'frontline']) {
        assert.equal(fs.readFileSync(path.join(tmp, 'out', to, 'index.html'), 'utf8'), page.replace('</head>', () => `${script}</head>`), to);
      }
      assert.equal(fs.readFileSync(path.join(tmp, 'out/eventline/google070934db83690f67.html'), 'utf8'), 'google-site-verification');
      assert.equal(fs.readFileSync(path.join(tmp, 'out/eventline/site.js'), 'utf8'), '"</head>"');
      if (website) {
        fs.writeFileSync(path.join(site, 'bare.html'), '<p>No head</p>');
        const bare = run(tmp, 'out2');
        assert.equal(bare.status, 1);
        assert.match(bare.stderr, /bare\.html has no <\/head>/);
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
});
