// eventline's landing page and app in a real browser. Run after `npx playwright install chromium`: node --test products/eventline/e2e/site.e2e.mjs
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const { serve } = createRequire(import.meta.url)('../../../scripts/a11y.js');
const server = http.createServer(serve(fileURLToPath(new URL('../site', import.meta.url)), '/'));
let browser;
before(async () => { await new Promise((done) => server.listen(0, '127.0.0.1', done)); browser = await chromium.launch(); });
after(async () => { await browser.close(); server.close(); });

for (const page of ['/', '/app/']) for (const width of [1280, 390]) {
  test(`a link with .btn looks like the buttons beside it, and hidden still hides, on ${page} at ${width} px (#544)`, async () => {
    const tab = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: 'reduce' });
    await tab.goto(`http://127.0.0.1:${server.address().port}${page}`);
    await tab.evaluate(() => document.fonts.ready);
    const links = await tab.locator('a.btn').filter({ visible: true }).evaluateAll((all) => all.map((a) => {
      const box = a.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(a);
      const text = range.getBoundingClientRect();
      return { name: a.textContent, above: text.top - box.top, below: box.bottom - text.bottom, line: getComputedStyle(a).textDecorationLine };
    }));
    assert.ok(links.length, 'no a.btn to look at');
    for (const { name, above, below, line } of links) {
      assert.ok(Math.abs(above - below) <= 3, `${name}: ${above} px above and ${below} px below`);
      assert.equal(line, 'none', name);
    }
    const shown = await tab.locator('.btn').evaluateAll((all) => all.filter((b) => { b.hidden = true; return getComputedStyle(b).display !== 'none'; }).map((b) => b.id || b.textContent));
    assert.deepEqual(shown, [], 'shown with hidden');
    await tab.close();
  });
}

for (const width of [1280, 760, 390, 320]) {
  test(`the top bar has room for a reader's own text spacing at ${width} px (#496)`, async () => {
    const tab = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    await tab.goto(`http://127.0.0.1:${server.address().port}/`);
    const over = () => tab.evaluate(() => [...document.querySelectorAll('.bar__log, .cta--bar')].filter((b) => {
      const [box, bar, range] = [b.getBoundingClientRect(), document.querySelector('.bar').getBoundingClientRect(), document.createRange()];
      range.selectNodeContents(b);
      if (innerWidth <= 360 && b.matches('.cta--bar')) range.setStartAfter(b.querySelector('.cta__long')); // only for a screen reader there
      const text = range.getBoundingClientRect();
      return box.right > innerWidth || box.bottom > bar.bottom || text.right > box.right || text.bottom > box.bottom;
    }).map((b) => b.textContent));
    assert.deepEqual(await over(), []);
    await tab.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }' });
    assert.deepEqual(await over(), []);
    await tab.close();
  });
}

const WIDE = '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
/** eventline's page with normal text, a reader's own spacing ('wider') or the browser's text at twice the size ('larger'). */
async function reader(width, height, text) {
  const tab = await browser.newPage({ viewport: { width, height } });
  if (text === 'larger') await (await tab.context().newCDPSession(tab)).send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
  await tab.goto(`http://127.0.0.1:${server.address().port}/`);
  await tab.locator('.pf-board__fig svg').waitFor();
  await tab.evaluate(() => document.fonts.ready);
  if (text === 'wider') await tab.addStyleTag({ content: WIDE });
  await tab.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return tab;
}
/** The words of the board's scene and the proof's that something hides: the top bar's room, the end of the stage, or what stands below them. */
const hidden = (tab) => tab.evaluate(() => {
  const box = (s) => document.querySelector(s).getBoundingClientRect();
  const within = (stage, all) => all.filter(([el, end]) => el.getBoundingClientRect().top < box(stage).top + document.querySelector('.bar').offsetHeight || el.getBoundingClientRect().bottom > end);
  const [out, last] = [box('.pf-proof__out'), box('.pf-proof__final')];
  const under = out.left < last.right && out.top > last.top ? out.top : box('.pf-proof').bottom;
  return [
    ...within('.pf-board', [...document.querySelectorAll('.pf-board__lead > *')].map((el) => [el, document.querySelector('#model').matches('.is-long') ? box('.pf-board__fig').top : box('#trace').top])),
    ...within('.pf-proof', [...document.querySelectorAll('.pf-proof__final > *')].map((el) => [el, under])),
  ].map(([el]) => el.textContent.slice(0, 40));
});

for (const [width, height, text, letGo] of [
  [1280, 800, 'normal', ''], [390, 844, 'normal', ''], [960, 540, 'normal', ''], [853, 533, 'normal', ''], [640, 400, 'normal', 'proof'], [320, 256, 'normal', 'model proof'],
  [1280, 672, 'wider', 'model proof'], [390, 844, 'larger', 'model proof'],
]) {
  test(`the board's scene and the proof show all their words with ${text} text at ${width} by ${height} px (#644)`, async () => {
    const tab = await reader(width, height, text);
    assert.deepEqual(await hidden(tab), []);
    assert.equal(await tab.evaluate(() => ['model', 'proof'].filter((id) => document.getElementById(id).matches('.is-long')).join(' ')), letGo);
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), width);
    // Scrolling through the proof runs each command once, never moves the reader, and shows the last words.
    for (let share = 0; share <= 1; share += 0.05) {
      const to = await tab.locator('#proof').evaluate((el, share) => { scrollTo({ top: el.offsetTop + (el.offsetHeight - innerHeight) * share, behavior: 'instant' }); return scrollY; }, share);
      await tab.waitForTimeout(80);
      assert.ok(Math.abs(await tab.evaluate(() => scrollY) - to) <= 1, `the reader moves at ${share}`);
      // In one column the stream stands far below, so what a command wrote is shown under its code.
      if (letGo && width < 1000) assert.deepEqual(await tab.evaluate(() => [...document.querySelectorAll('.blk.is-active')].filter((b) => /Tweet$|User$/.test(b.dataset.blk)).filter((b) => !b.nextElementSibling.matches('.pf-wrote') || b.nextElementSibling.offsetWidth > innerWidth || !b.nextElementSibling.offsetHeight || b.getBoundingClientRect().top > innerHeight).map((b) => b.dataset.blk)), []);
    }
    assert.equal(await tab.evaluate(() => ['model', 'proof'].filter((id) => document.getElementById(id).matches('.is-long')).join(' ')), letGo);
    await tab.waitForFunction(() => getComputedStyle(document.querySelector('.pf-proof__final')).opacity === '1');
    const events = await tab.locator('#proof-stream b').allTextContents();
    for (const type of ['tweet-created', 'user-followed', 'tweet-liked', 'tweet-retweeted', 'tweet-deleted']) assert.equal(events.filter((e) => e === type).length, 1, type);
    await tab.close();
  });
}

test('a reader of the proof keeps their place when it lets go and when it is pinned again, and later scenes start where they stand (#644)', async () => {
  const tab = await reader(1280, 672, 'normal');
  const reading = () => tab.evaluate(() => document.querySelector('.blk.is-active')?.dataset.blk);
  await tab.locator('#proof').evaluate((el) => scrollTo({ top: el.offsetTop + (el.offsetHeight - innerHeight) * 0.47, behavior: 'instant' }));
  await tab.waitForFunction(() => document.querySelector('.blk.is-active')?.dataset.blk === 'likeTweet');
  const style = await tab.addStyleTag({ content: WIDE });
  await tab.waitForFunction(() => document.querySelector('#proof').matches('.is-long'));
  await tab.waitForTimeout(300);
  assert.equal(await reading(), 'likeTweet');
  const { top, bottom } = await tab.locator('.blk.is-active').evaluate((el) => el.getBoundingClientRect().toJSON());
  assert.ok(bottom > 0 && top < 672, `the command is at ${top} to ${bottom} px`);
  await style.evaluate((el) => el.remove());
  await tab.waitForFunction(() => !document.querySelector('#proof').matches('.is-long'));
  await tab.waitForTimeout(300);
  assert.equal(await reading(), 'likeTweet');
  await tab.close();
});

for (const [id, share] of [['premise', 0.95], ['model', 0.5], ['play', 0], ['faq', 0], ['run', 0]]) {
  test(`a reader of #${id} keeps their place when the text grows and when it is normal again (#644)`, async () => {
    const tab = await reader(1280, 672, 'normal');
    const lens = () => tab.locator('#lens-b').evaluate((el) => el.getBoundingClientRect().top);
    const top = () => tab.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top);
    await tab.locator(`#${id}`).evaluate((el, share) => scrollTo({ top: el.offsetTop + Math.max(0, el.offsetHeight - innerHeight) * share, behavior: 'instant' }), share);
    await tab.waitForTimeout(300);
    const before = await top();
    const style = await tab.addStyleTag({ content: WIDE });
    await tab.waitForFunction(() => document.querySelector('#proof').matches('.is-long'));
    await tab.waitForTimeout(300);
    if (id === 'premise') assert.ok(Math.abs(await lens()) <= 2, `the second lens is at ${await lens()} px`);
    else if (id !== 'model') assert.ok(Math.abs(await top() - before) <= 2, `#${id} was at ${before} and is at ${await top()} px`);
    await style.evaluate((el) => el.remove());
    await tab.waitForFunction(() => !document.querySelector('#proof').matches('.is-long'));
    await tab.waitForTimeout(300);
    assert.ok(Math.abs(await top() - before) <= (id === 'premise' ? 672 * 0.05 : 2), `#${id} was at ${before} and is back at ${await top()} px`);
    await tab.close();
  });
}

test('the scenes are measured again when the window changes (#644)', async () => {
  const tab = await reader(1280, 800, 'normal');
  const long = () => tab.locator('.scene.is-long').evaluateAll((all) => all.map((el) => el.id).join(' '));
  assert.equal(await long(), '');
  await tab.setViewportSize({ width: 640, height: 400 });
  await tab.waitForFunction(() => document.querySelector('#proof').matches('.is-long'));
  assert.deepEqual(await hidden(tab), []);
  await tab.setViewportSize({ width: 1280, height: 800 });
  await tab.waitForFunction(() => !document.querySelector('.scene.is-long'));
  await tab.close();
});

test('the scenes play where they stand after the text above them has grown (#644)', async () => {
  const tab = await reader(1280, 800, 'wider');
  const [played, real] = await tab.evaluate(() => ['top', 'el'].map((k) => window.Frontstage.instances[0].acts.filter((a) => a.pinned).map((a) => Math.round(k === 'top' ? a.top : a.el.getBoundingClientRect().top + scrollY))));
  assert.deepEqual(played, real);
  await tab.close();
});

for (const width of [1280, 390]) {
  test(`"Open the app" stays in the top bar with the browser's text at twice the size at ${width} px (#496)`, async () => {
    const tab = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    await (await tab.context().newCDPSession(tab)).send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
    await tab.goto(`http://127.0.0.1:${server.address().port}/`);
    assert.equal(await tab.evaluate(() => getComputedStyle(document.documentElement).fontSize), '32px');
    const { left, right } = await tab.locator('.cta--bar').evaluate((el) => el.getBoundingClientRect().toJSON());
    assert.ok(left >= 0 && right <= width, `from ${left} to ${right} px`);
    await tab.close();
  });
}

for (const [width, height] of [[1280, 672], [390, 844], [390, 664]]) {
  test(`the two lenses are whole with a reader's own text at ${width} by ${height} px, and the reader keeps their place (#496)`, async () => {
    const tab = await browser.newPage({ viewport: { width, height } });
    await tab.goto(`http://127.0.0.1:${server.address().port}/`);
    await tab.evaluate(() => document.fonts.ready);
    const cut = () => tab.locator('.pf-lens__cap').evaluateAll((all) => all.filter((c) => c.getBoundingClientRect().bottom > c.closest('.pf-lens').getBoundingClientRect().bottom || c.getBoundingClientRect().bottom > c.parentElement.getBoundingClientRect().bottom).map((c) => c.textContent));
    const pinned = () => tab.locator('.pf-lens').evaluate((el) => getComputedStyle(el).position === 'sticky');
    const top = () => tab.locator('#proof').evaluate((el) => Math.round(el.getBoundingClientRect().top));
    assert.deepEqual(await cut(), []);
    assert.equal(await pinned(), true);
    await tab.locator('#proof').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
    for (const css of ['* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }', 'html { font-size: 200% !important; }']) {
      const style = await tab.addStyleTag({ content: css });
      await tab.waitForFunction(() => document.querySelector('#premise').classList.contains('is-long'));
      assert.deepEqual(await cut(), []);
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), width);
      assert.ok(Math.abs(await top()) <= 2, `#proof is at ${await top()} px`);
      await style.evaluate((el) => el.remove());
      await tab.waitForFunction(() => !document.querySelector('#premise').classList.contains('is-long'));
      assert.equal(await pinned(), true);
      assert.ok(Math.abs(await top()) <= 2, `#proof is back at ${await top()} px`);
    }
    await tab.close();
  });
}

for (const [width, height] of [[1280, 900], [768, 1024], [390, 844]]) {
  test(`the zoom bar leaves the drawing's legend free at the fit the page opens with, at ${width} px (#545)`, async () => {
    const tab = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    await tab.goto(`http://127.0.0.1:${server.address().port}/`);
    await tab.locator('#pg-board').scrollIntoViewIfNeeded();
    // The legend is one line of text; a wide drawing scrolls sideways.
    await tab.locator('#pg-board svg text', { hasText: /^processor$/ }).waitFor();
    await tab.evaluate(() => document.fonts.ready);
    const covered = await tab.evaluate(() => {
      const board = document.querySelector('#pg-board');
      const texts = [...board.querySelectorAll('svg text')].filter((t) => t.textContent);
      const y = texts.find((t) => t.textContent === 'processor').getAttribute('y');
      const bar = document.querySelector('.pg__zoom').getBoundingClientRect();
      const end = Math.min(board.getBoundingClientRect().top + board.clientHeight, bar.top);
      return texts.filter((t) => t.getAttribute('y') === y && t.getBoundingClientRect().bottom > end).map((t) => t.textContent);
    });
    assert.deepEqual(covered, []);
    await tab.close();
  });
}
