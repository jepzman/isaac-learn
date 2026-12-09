// End-to-end smoke test on a landscape phone viewport.
// Usage: node tests/smoke.mjs [screenshotDir]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const port = 8765;
const server = spawn('node', [fileURLToPath(new URL('../scripts/serve.mjs', import.meta.url)), String(port)], { stdio: 'pipe' });
await new Promise((r) => server.stdout.once('data', r));

const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 360 }, hasTouch: true });
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
const check = (cond, msg) => {
  if (!cond) throw new Error(`FAILED: ${msg}`);
  console.log(`ok - ${msg}`);
};

try {
  await page.goto(`http://localhost:${port}/`);
  await page.waitForSelector('.home-grid');
  check((await page.locator('.tile').count()) === 3, 'home shows 3 big tiles');
  check(await page.locator('[data-aac=break]').isVisible(), 'break button always visible');
  await shot('01-home');

  // Magic Whiteboard
  await page.click('.tile-board');
  await page.waitForSelector('.card-grid .card');
  check((await page.locator('.card-grid .card').count()) <= 4, 'picker shows at most 4 pictures');
  await shot('02-pick');
  await page.click('.chip:has-text("Food")');
  await page.waitForSelector('.card-grid .card');
  await page.locator('.card-grid .card').first().click();
  await page.waitForSelector('.board-svg');
  await page.waitForTimeout(700);
  await shot('03-board-writing');
  await page.waitForSelector('.wall-badge', { timeout: 15000 });
  await shot('04-board-done');
  const label = await page.locator('.board-svg').getAttribute('aria-label');
  check(!!label, `whiteboard wrote "${label}"`);

  // Word Wall
  await page.evaluate(() => window.__app.go('wall'));
  await page.waitForSelector('.wall-word');
  check((await page.locator('.wall-word').allTextContents()).some((t) => t.includes(label)), 'word saved to Word Wall');
  await shot('05-wall');

  // Sentence builder: I went to -> Kidzoona -> with -> Papa
  await page.evaluate(() => window.__app.go('sentence'));
  await page.click('.choice:has-text("I went to")');
  await page.waitForSelector('.card-label');
  await shot('06-sentence-place');
  while (!(await page.locator('.card-label:text-is("Kidzoona")').count())) await page.click('.more');
  await page.click('.card-label:text-is("Kidzoona")');
  await page.click('.choice:has-text("with")');
  await page.click('.card-label:text-is("Papa")');
  await page.waitForSelector('.board-svg');
  const sentence = await page.locator('.board-svg').getAttribute('aria-label');
  check(sentence === 'I went to Kidzoona with Papa.', `sentence written: "${sentence}"`);
  await page.waitForTimeout(9000);
  await shot('07-sentence-board');
  const saved = await page.evaluate(() => window.__app.getAll('sentences'));
  check(saved.length === 1, 'sentence saved to journal');

  // Help pulses targets
  await page.click('[data-aac=help]');
  check((await page.locator('.pulse').count()) > 0, 'help highlights the choices');

  // Break, then return
  await page.click('[data-aac=break]');
  await page.waitForSelector('.screen-break');
  await shot('08-break');
  await page.click('.choice:has-text("Jump")');
  await page.waitForSelector('.break-do button:not([hidden])', { timeout: 20000 });
  await shot('09-break-done');
  await page.click('.break-do button');
  check(await page.locator('.screen-sentence').count() === 1, 'break returns to the activity');

  // Done
  await page.click('[data-aac=done]');
  await page.waitForSelector('.done');
  await shot('10-done');

  // Parent area: create PIN, add a word
  await page.evaluate(() => window.__app.go('parent'));
  for (const d of '12341234') await page.click(`.pin-key:text-is("${d}")`);
  await page.waitForSelector('.parent-tabs');
  await shot('11-parent-words');
  await page.click('text=＋ Add word');
  await page.fill('.editor input[type=text]', 'Lola');
  await page.selectOption('.editor select', 'People');
  await shot('12-parent-editor');
  await page.click('.editor .btn.primary');
  await page.waitForSelector('.prow-text:text-is("Lola")');
  check(true, 'parent added a new word');
  await page.click('.parent-tabs button:has-text("Journal")');
  await page.waitForSelector('.prow-text');
  await shot('13-parent-journal');
  await page.click('.parent-tabs button:has-text("Settings")');
  await shot('14-parent-settings');
  await page.click('text=⬅ Back to app');

  // Re-entering asks for the PIN again
  await page.evaluate(() => window.__app.go('parent'));
  await page.waitForSelector('.pin-pad', { timeout: 3000 }).catch(() => {});
  check(await page.locator('.pin-pad').count() === 1, 'parent area asks for PIN again');
  for (const d of '0000') await page.click(`.pin-key:text-is("${d}")`);
  await page.waitForTimeout(100);
  check((await page.locator('.pin-msg').textContent()).includes('Wrong'), 'wrong PIN is rejected');
  await page.click('.pin-key:text-is("✕")');

  // Offline: service worker serves the app with no network
  await page.goto(`http://localhost:${port}/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForSelector('.home-grid');
  check(true, 'app loads offline');
  await page.context().setOffline(false);

  const real = errors.filter((e) => !/favicon/.test(e));
  check(real.length === 0, `no console errors${real.length ? ': ' + real.join(' | ') : ''}`);
  console.log('\nall smoke checks passed');
} catch (e) {
  console.error(e.message);
  if (errors.length) console.error('console errors:', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
