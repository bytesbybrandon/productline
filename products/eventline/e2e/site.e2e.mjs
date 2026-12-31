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
