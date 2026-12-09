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
  check((await page.locator('.tile').count()) === 4, 'home shows 4 big tiles');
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

  // ---- Phase 2: Marble Math and Marble Run rounds
  // Plays a round the way a helper would: uses the help button to find the answer.
  const playUntil = async (doneSelector, maxMs = 150000) => {
    const end = Date.now() + maxMs;
    while (Date.now() < end) {
      if (await page.locator(doneSelector).count()) return true;
      // Short timeouts: the next question can replace an element mid-click.
      const tap = (sel) => page.locator(sel).first().click({ timeout: 1500 }).catch(() => {});
      if (await page.locator('.glow').count()) await tap('.glow');
      else if (await page.locator('.marble-bag').count()) await tap('.marble-bag');
      else if (await page.locator('.pour-btn').count()) await tap('.pour-btn');
      else if (await page.locator('.stage .choice-btn, .stage .tray-marble, .stage .sign').count()) await tap('[data-aac=help]');
      await page.waitForTimeout(350);
    }
    return false;
  };

  await page.evaluate(() => window.__app.go('home'));
  await page.click('.tile-math');
  await page.waitForSelector('.screen-marbles');
  check(await page.locator('.screen-marbles .tile').count() === 2, 'Marbles menu offers Marble Math and Marble Run');
  await page.click('.screen-marbles .tile-math');
  await page.waitForSelector('.ft-strip');
  check(await page.locator('.ft-then:has-text("break")').count() === 1, 'First → Then strip shows the break');
  await page.waitForSelector('.stage .choice-btn, .marble-bag, .pour-btn', { timeout: 20000 });
  await shot('15-math-item');
  // A wrong tap only wiggles, then the right answer glows.
  const wrongBtn = page.locator('.stage .choice-btn:not(.glow)');
  if (await page.locator('.stage .choice-btn').count() > 1) {
    await page.click('[data-aac=help]');
    await page.waitForSelector('.glow');
    await page.locator('.stage .choice-btn:not(.glow)').first().click();
    check(await page.locator('.stage .nudge').count() === 1, 'wrong answer gets a gentle nudge');
  }
  check(await playUntil('.finish'), 'Marble Math round finished');
  await page.waitForTimeout(1500);
  await shot('16-math-finish');
  const mathSessions = await page.evaluate(() => window.__app.getAll('sessions'));
  check(mathSessions.length === 1 && mathSessions[0].items === 5, 'round saved with 5 items');
  const attempts = await page.evaluate(() => window.__app.getAll('attempts'));
  check(attempts.length === 5 && attempts.some((a) => !a.correct), 'each answer logged, with the helped one marked');
  await page.click('.finish .tile-break');
  await page.waitForSelector('.screen-break');
  check(true, 'round ends with a movement break');

  // Marble Run: resume the round after a break taken in the middle
  await page.evaluate(() => window.__app.go('patterns'));
  await page.waitForSelector('.track');
  await shot('17-run-item');
  // Drag the right marble onto the track.
  await page.click('[data-aac=help]');
  await page.waitForSelector('.glow');
  const from = await page.locator('.glow').boundingBox();
  const to = await page.locator('.track').boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y - 30, { steps: 5 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
  await page.mouse.up();
  await page.waitForSelector('.ft-dots span.on', { timeout: 10000 });
  check(true, 'dragging a marble onto the track works');
  await page.click('[data-aac=break]');
  await page.click('.choice:has-text("Stretch")');
  await page.waitForSelector('.break-do button:not([hidden])', { timeout: 20000 });
  await page.click('.break-do button');
  await page.waitForSelector('.track');
  check(await page.locator('.ft-dots span.on').count() === 1, 'round resumes where it left off after a break');
  check(await playUntil('.finish'), 'Marble Run round finished');
  await page.waitForTimeout(1200);
  await shot('18-run-finish');
  const coins = await page.evaluate(() => window.__app.state && document.querySelector('.coin-count').textContent);
  check(+coins === 10, `coins counted (${coins})`);

  // ---- Phase 3: Reading Runner
  await page.evaluate(() => window.__app.go('home'));
  await page.click('.tile-runner');
  await page.waitForSelector('.road:not(.moving)', { timeout: 10000 });
  await shot('19-runner-item');
  check(await page.locator('.lane').count() === 2, 'level 1 has 2 lanes');
  // Drive into the wrong lane: the sign wiggles, then the right one glows.
  await page.click('[data-aac=help]');
  await page.waitForSelector('.sign.glow');
  await page.locator('.lane:not(:has(.glow))').first().click();
  await page.waitForSelector('.sign.nudge');
  check(true, 'wrong lane gets a gentle nudge');
  check(await playUntil('.finish'), 'Reading Runner round finished');
  await page.waitForTimeout(1200);
  await shot('20-runner-finish');
  const runnerAttempts = (await page.evaluate(() => window.__app.getAll('attempts'))).filter((a) => a.module === 'runner');
  check(runnerAttempts.length === 5 && runnerAttempts.every((a) => a.item.startsWith('read:')), 'runner answers logged per word');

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
  await page.click('.parent-tabs button:has-text("Learning")');
  await page.waitForSelector('.prow-meta');
  await shot('15b-parent-learning');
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
