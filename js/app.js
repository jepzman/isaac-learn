import { getSettings, getWords, saveWord, put, getAll, uid, getCoins, onDatabaseEvents } from './db.js';
import { seedIfEmpty } from './seed.js';
import { configureSpeech, say, sayParts, stop, chime } from './speech.js';
import { writeOnBoard } from './whiteboard.js';
import { h, picture, pages, releaseURLs, mount, CATEGORY_STYLE } from './ui.js';
import { renderParent } from './parent.js';
import { runRound } from './round.js';
import { mathModule } from './modules/marble-math.js';
import { runModule } from './modules/marble-run.js';
import { runnerModule } from './modules/reading-runner.js';

const main = document.getElementById('screen');
const bar = document.getElementById('aac-bar');

const state = {
  settings: null,
  screen: 'home',
  params: {},
  history: [],
  help: null, // { text, run }
  token: 0, // bumps on every navigation so stale async work can bail out
};

// ---------------------------------------------------------------------------
// Navigation

const SCREENS = {
  home: renderHome,
  pick: renderPick,
  board: renderBoard,
  wall: renderWall,
  sentence: renderSentence,
  break: renderBreak,
  breakDo: renderBreakDo,
  done: renderDone,
  math: (p) => runRound(roundContext(), mathModule, p),
  patterns: (p) => runRound(roundContext(), runModule, p),
  runner: (p) => runRound(roundContext(), runnerModule, p),
  marbles: renderMarbles,
  parent: (p) =>
    renderParent(main, {
      ...p,
      settings: state.settings,
      onSettings: applySettings,
      exit: () => go('home', {}, { push: false }),
    }),
};

export function go(screen, params = {}, { push = true } = {}) {
  if (push && state.screen !== screen) state.history.push({ screen: state.screen, params: state.params });
  if (state.history.length > 20) state.history.shift();
  state.screen = screen;
  state.params = params;
  state.help = null;
  state.token++;
  stop();
  releaseURLs();
  main.innerHTML = '';
  main.className = `screen screen-${screen}`;
  bar.hidden = screen === 'parent';
  document.body.classList.toggle('parent-open', screen === 'parent');
  bar.querySelector('[data-aac=done]').hidden = screen === 'done';
  SCREENS[screen](params);
  main.scrollTop = 0;
}

function back() {
  const prev = state.history.pop();
  if (prev) go(prev.screen, prev.params, { push: false });
  else go('home', {}, { push: false });
}

function roundContext() {
  const token = state.token;
  return { main, go, setHelp, isAlive: () => alive(token), settings: state.settings };
}

function setHelp(text, run) {
  state.help = { text, run };
}

function alive(token) {
  return token === state.token;
}

function applySettings(s) {
  state.settings = s;
  configureSpeech(s);
  document.body.classList.toggle('calm', !!s.calmTheme);
  document.body.classList.toggle('reduce-motion', !!s.reduceMotion);
}

// ---------------------------------------------------------------------------
// Always-on AAC bar: break, help, done

bar.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-aac]');
  if (!btn) return;
  const kind = btn.dataset.aac;
  if (kind === 'break') {
    say('break');
    if (state.screen !== 'break' && state.screen !== 'breakDo') go('break', { returnTo: state.screen === 'done' ? 'home' : state.screen, returnParams: { ...state.params, resume: true } });
  } else if (kind === 'help') {
    const help = state.help || { text: 'Tap a picture.' };
    say(help.text);
    if (help.run) help.run();
    main.querySelectorAll('.target').forEach((el) => {
      el.classList.remove('pulse');
      void el.offsetWidth;
      el.classList.add('pulse');
    });
  } else if (kind === 'done') {
    go('done');
  }
});

// ---------------------------------------------------------------------------
// Home

function renderHome() {
  setHelp('Pick what to do.');
  const tile = (emoji, label, onclick, cls) =>
    h('button', { class: `tile target ${cls}`, onclick }, h('span', { class: 'tile-emoji' }, emoji), h('span', { class: 'tile-label' }, label));
  const tileIcon = (icon, label, onclick, cls) =>
    h('button', { class: `tile target ${cls}`, onclick }, icon, h('span', { class: 'tile-label' }, label));

  // Parent area: press and hold the lock for 2 seconds so it isn't opened by accident.
  let holdTimer;
  const lock = h(
    'button',
    {
      class: 'parent-lock',
      'aria-label': 'Parent area (press and hold)',
      onpointerdown: () => {
        lock.classList.add('holding');
        holdTimer = setTimeout(() => go('parent'), 2000);
      },
      onpointerup: cancelHold,
      onpointerleave: cancelHold,
      oncontextmenu: (e) => e.preventDefault(),
    },
    '🔒'
  );
  function cancelHold() {
    lock.classList.remove('holding');
    clearTimeout(holdTimer);
  }

  const coins = h('span', { class: 'coin-count' }, '…');
  getCoins().then((n) => (coins.textContent = String(n)));

  mount(main,
    lock,
    h('div', { class: 'home-top' },
      h('div', { class: 'coin-box', 'aria-label': 'Coins' }, h('span', { class: 'coin' }), coins),
      h('button', { class: 'pill', onclick: () => go('wall') }, '🧱 Word Wall')),
    h(
      'div',
      { class: 'home-grid' },
      tile('✏️', 'Whiteboard', () => go('pick'), 'tile-board'),
      tile('📝', 'Today I…', () => go('sentence'), 'tile-sentence'),
      tileIcon(mathModule.icon('tile-icon'), 'Marbles', () => go('marbles'), 'tile-math'),
      tileIcon(runnerModule.icon('tile-icon'), 'Reading Runner', () => go('runner'), 'tile-runner')
    )
  );
}

// Marbles: Marble Math or Marble Run (keeps home at 4 big choices)
function renderMarbles() {
  setHelp('Pick a marble game.');
  const tile = (mod, label, screen, cls) =>
    h('button', { class: `tile target ${cls}`, onclick: () => go(screen) }, mod.icon('tile-icon'), h('span', { class: 'tile-label' }, label));
  mount(main,
    h('div', { class: 'home-grid two' },
      tile(mathModule, 'Marble Math', 'math', 'tile-math'),
      tile(runModule, 'Marble Run', 'patterns', 'tile-run')));
}

// ---------------------------------------------------------------------------
// Magic Whiteboard: pick a picture

async function renderPick({ category = null, page = 0 } = {}) {
  const token = state.token;
  setHelp('Tap a picture. I will write it.');
  const words = await getWords({ activeOnly: true });
  if (!alive(token)) return;
  const cats = Object.keys(CATEGORY_STYLE).filter((c) => words.some((w) => w.category === c));
  const shown = category ? words.filter((w) => w.category === category) : words;
  const grid = pages(shown, 4);
  const p = Math.min(page, grid.length - 1);

  const chips = h(
    'div',
    { class: 'chips' },
    h('button', { class: `chip ${!category ? 'on' : ''}`, onclick: () => go('pick', { category: null }, { push: false }) }, '⭐ All'),
    cats.map((c) =>
      h(
        'button',
        { class: `chip ${category === c ? 'on' : ''}`, onclick: () => go('pick', { category: c }, { push: false }) },
        `${CATEGORY_STYLE[c].emoji} ${c}`
      )
    )
  );

  const cards = grid[p].map((w) =>
    h(
      'button',
      { class: 'card target', onclick: () => go('board', { wordId: w.id, from: { category, page: p } }) },
      picture(w)
    )
  );

  const nav = grid.length > 1
    ? h('button', { class: 'more', 'aria-label': 'More pictures', onclick: () => go('pick', { category, page: (p + 1) % grid.length }, { push: false }) }, '➡️')
    : null;

  mount(main, 
    chips,
    h('div', { class: 'pick-row' }, h('div', { class: `card-grid n${cards.length}` }, cards), nav),
    shown.length ? null : h('p', { class: 'empty' }, 'No pictures yet. A grown-up can add some.')
  );
}

// ---------------------------------------------------------------------------
// Magic Whiteboard: write the word

async function renderBoard({ wordId, from }) {
  const token = state.token;
  const words = await getWords();
  const word = words.find((w) => w.id === wordId);
  if (!alive(token)) return;
  if (!word) return go('pick', {}, { push: false });

  const board = h('div', { class: 'board' });
  const write = async () => {
    await writeOnBoard(board, word.text, { reduceMotion: state.settings.reduceMotion });
    if (!alive(token)) return;
    await say(word.text, word.audio);
  };
  setHelp(word.text, () => say(word.text, word.audio));

  mount(main, 
    h(
      'div',
      { class: 'board-wrap' },
      h('div', { class: 'board-photo' }, picture(word)),
      board,
      h(
        'div',
        { class: 'board-actions' },
        h('button', { class: 'round target', 'aria-label': 'Write again', onclick: write }, '🔁'),
        h('button', { class: 'round', 'aria-label': 'More pictures', onclick: () => go('pick', from || {}, { push: false }) }, '🖼️')
      )
    )
  );

  // Save it to his Word Wall.
  const firstTime = !word.onWall;
  await saveWord({ ...word, onWall: word.onWall || Date.now(), taps: (word.taps || 0) + 1 });
  await write();
  if (firstTime && alive(token)) {
    chime('happy');
    board.appendChild(h('div', { class: 'wall-badge' }, '🧱 on your Word Wall!'));
  }
}

// ---------------------------------------------------------------------------
// Word Wall

async function renderWall() {
  const token = state.token;
  setHelp('Tap a word to hear it.');
  const words = (await getWords()).filter((w) => w.onWall);
  if (!alive(token)) return;

  if (!words.length) {
    mount(main, 
      h('div', { class: 'empty-wall' },
        h('div', { class: 'tile-emoji' }, '🧱'),
        h('p', {}, 'Your Word Wall is empty.'),
        h('button', { class: 'tile target tile-board small', onclick: () => go('pick') }, '✏️ Whiteboard'))
    );
    return;
  }

  const sections = Object.keys(CATEGORY_STYLE)
    .map((cat) => [cat, words.filter((w) => w.category === cat)])
    .filter(([, list]) => list.length);

  mount(main, 
    h(
      'div',
      { class: 'wall' },
      sections.map(([cat, list]) =>
        h(
          'section',
          { class: 'wall-section', style: { '--cat': CATEGORY_STYLE[cat].color } },
          h('h2', {}, `${CATEGORY_STYLE[cat].emoji} ${cat}`),
          h(
            'div',
            { class: 'wall-words' },
            list.map((w) =>
              h(
                'button',
                {
                  class: 'wall-word target',
                  onclick: (e) => {
                    const el = e.currentTarget;
                    el.classList.remove('lit');
                    void el.offsetWidth;
                    el.classList.add('lit');
                    say(w.text, w.audio);
                  },
                },
                picture(w, 'small'),
                h('span', {}, w.text)
              )
            )
          )
        )
      )
    )
  );
}

// ---------------------------------------------------------------------------
// "Today I went to…" sentence builder

const STARTERS = [
  { text: 'I went to', emoji: '🚗', cats: ['Places', 'Hotels'] },
  { text: 'I ate', emoji: '🍽️', cats: ['Food'] },
  { text: 'I played', emoji: '🎮', cats: ['Play'] },
  { text: 'I saw', emoji: '👀', cats: ['People', 'Places'] },
];

async function renderSentence({ parts = [], step = 'starter', page = 0 } = {}) {
  const token = state.token;
  const words = await getWords({ activeOnly: true });
  if (!alive(token)) return;
  const byId = Object.fromEntries(words.map((w) => [w.id, w]));

  // The sentence so far, shown as tiles at the top.
  const strip = h(
    'div',
    { class: 'sentence-strip' },
    h('span', { class: 'strip-lead' }, 'Today'),
    parts.map((p) => h('span', { class: 'strip-tile' }, p.text)),
    step !== 'write' ? h('span', { class: 'strip-tile empty-slot' }, '?') : null
  );

  const next = (part, nextStep) => {
    const word = part.wordId ? byId[part.wordId] : null;
    say(part.text, word && word.audio);
    go('sentence', { parts: [...parts, part], step: nextStep }, { push: false });
  };

  const choiceGrid = (items, n) => h('div', { class: `card-grid n${n}` }, items);

  if (step === 'starter') {
    setHelp('What did you do today?');
    mount(main, 
      strip,
      choiceGrid(
        STARTERS.map((s) =>
          h('button', { class: 'card choice target', onclick: () => next({ text: s.text }, 'word') },
            h('span', { class: 'choice-emoji' }, s.emoji), h('span', { class: 'choice-text' }, s.text))
        ),
        STARTERS.length
      )
    );
    return;
  }

  if (step === 'word' || step === 'person') {
    const starter = STARTERS.find((s) => s.text === parts[0].text) || STARTERS[0];
    const cats = step === 'person' ? ['People'] : starter.cats;
    const options = words.filter((w) => cats.includes(w.category));
    const grid = pages(options, 4);
    const p = Math.min(page, grid.length - 1);
    setHelp(step === 'person' ? 'Who was with you?' : 'Tap a picture.');
    const afterWord = step === 'person' ? 'write' : 'with';
    mount(main, 
      strip,
      h(
        'div',
        { class: 'pick-row' },
        choiceGrid(
          grid[p].map((w) =>
            h('button', { class: 'card target', onclick: () => next({ text: w.text, wordId: w.id }, afterWord) },
              picture(w), h('span', { class: 'card-label' }, w.text))
          ),
          grid[p].length
        ),
        grid.length > 1
          ? h('button', { class: 'more', 'aria-label': 'More pictures', onclick: () => go('sentence', { parts, step, page: (p + 1) % grid.length }, { push: false }) }, '➡️')
          : null
      ),
      options.length ? null : h('p', { class: 'empty' }, 'No pictures for this yet.')
    );
    return;
  }

  if (step === 'with') {
    setHelp('Was someone with you?');
    const hasPeople = words.some((w) => w.category === 'People');
    mount(main, 
      strip,
      choiceGrid(
        [
          hasPeople
            ? h('button', { class: 'card choice target', onclick: () => next({ text: 'with' }, 'person') },
                h('span', { class: 'choice-emoji' }, '👨‍👩‍👦'), h('span', { class: 'choice-text' }, 'with…'))
            : null,
          h('button', { class: 'card choice target', onclick: () => go('sentence', { parts, step: 'write' }, { push: false }) },
            h('span', { class: 'choice-emoji' }, '✅'), h('span', { class: 'choice-text' }, 'finished')),
        ].filter(Boolean),
        hasPeople ? 2 : 1
      )
    );
    return;
  }

  // step === 'write': the whiteboard writes the whole sentence, reads it, saves it.
  const text = parts.map((p) => p.text).join(' ') + '.';
  const board = h('div', { class: 'board' });
  const spoken = parts.map((p) => ({ text: p.text, audio: p.wordId && byId[p.wordId] ? byId[p.wordId].audio : null }));
  const write = async () => {
    await writeOnBoard(board, text, { reduceMotion: state.settings.reduceMotion });
    if (alive(token)) await sayParts(spoken);
  };
  setHelp(text, () => sayParts(spoken));
  mount(main, 
    h(
      'div',
      { class: 'board-wrap no-photo' },
      board,
      h(
        'div',
        { class: 'board-actions' },
        h('button', { class: 'round target', 'aria-label': 'Write again', onclick: write }, '🔁'),
        h('button', { class: 'round', 'aria-label': 'New sentence', onclick: () => go('sentence', {}, { push: false }) }, '📝')
      )
    )
  );
  await put('sentences', {
    id: uid(),
    parts: parts.map(({ text, wordId }) => ({ text, wordId: wordId || null })),
    text,
    createdAt: Date.now(),
  });
  await write();
  if (alive(token)) chime('happy');
}

// ---------------------------------------------------------------------------
// Movement breaks (counting up, never a countdown)

const BREAKS = [
  { id: 'drive', emoji: '🏎️', text: 'Drive in place', say: 'Drive in place!' },
  { id: 'jump', emoji: '🦘', text: 'Jump', say: 'Jump!' },
  { id: 'stretch', emoji: '🙆', text: 'Stretch up high', say: 'Stretch up high!' },
  { id: 'march', emoji: '🥁', text: 'March', say: 'March!' },
];

function renderBreak(params) {
  setHelp('Pick a break.');
  mount(main, 
    h('h1', { class: 'screen-title' }, 'Break time'),
    h(
      'div',
      { class: 'card-grid n4' },
      BREAKS.map((b) =>
        h('button', { class: 'card choice target', onclick: () => go('breakDo', { ...params, id: b.id }, { push: false }) },
          h('span', { class: 'choice-emoji' }, b.emoji), h('span', { class: 'choice-text' }, b.text))
      )
    )
  );
}

async function renderBreakDo(params) {
  const token = state.token;
  const b = BREAKS.find((x) => x.id === params.id) || BREAKS[0];
  setHelp(b.say);
  const count = h('div', { class: 'break-count' }, '');
  const finish = () => {
    if (params.returnTo && SCREENS[params.returnTo]) go(params.returnTo, params.returnParams || {}, { push: false });
    else go('home', {}, { push: false });
  };
  const doneBtn = h('button', { class: 'tile target tile-board small', hidden: true, onclick: finish }, '✅ Back');
  mount(main, 
    h('div', { class: 'break-do' },
      h('div', { class: `break-emoji ${b.id}` }, b.emoji),
      h('div', { class: 'break-text' }, b.text),
      count,
      doneBtn)
  );
  await say(b.say);
  for (let i = 1; i <= 5; i++) {
    if (!alive(token)) return;
    count.textContent = Array.from({ length: i }, () => '●').join(' ');
    await Promise.all([say(String(i)), new Promise((r) => setTimeout(r, 1300))]);
  }
  if (!alive(token)) return;
  chime('happy');
  say('Good job!');
  doneBtn.hidden = false;
}

// ---------------------------------------------------------------------------
// All done

function renderDone() {
  setHelp('All done.');
  say('All done!');
  mount(main, 
    h('div', { class: 'done' },
      h('div', { class: 'done-emoji' }, '🌟'),
      h('div', { class: 'done-text' }, 'All done!'),
      h('button', { class: 'tile target tile-wall small', onclick: () => go('home', {}, { push: false }) }, '🏠 Home'))
  );
}

// ---------------------------------------------------------------------------
// Start

/** A calm full-screen notice for grown-ups when the app can't start normally. */
function notice(title, text) {
  document.body.dataset.ready = 'notice';
  bar.hidden = true;
  main.className = 'screen screen-notice';
  main.replaceChildren(
    h('div', { class: 'notice' },
      h('div', { class: 'notice-emoji' }, '🛠️'),
      h('h1', {}, title),
      h('p', {}, text),
      h('button', { class: 'btn primary', onclick: () => location.reload() }, 'Try again')));
}

async function start() {
  // Register first, so a fixed version can always reach the phone.
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  onDatabaseEvents({
    blocked: () => notice('Almost ready',
      'An older copy of Isaac Learn is still open (a Chrome tab or the app in Recent apps). ' +
      'Close it, and this screen will continue by itself.'),
    // A newer version opened somewhere: reload to get it too.
    versionchange: () => location.reload(),
  });
  try {
    await seedIfEmpty();
    applySettings(await getSettings());
    go('home', {}, { push: false });
    document.body.dataset.ready = '1';
  } catch (err) {
    notice('Something went wrong', `The app could not start: ${err && err.message ? err.message : err}`);
    return;
  }
  // Keep the in-app back gesture/button from leaving the app abruptly.
  history.pushState(null, '', location.href);
  window.addEventListener('popstate', () => {
    history.pushState(null, '', location.href);
    if (state.screen !== 'home') back();
  });
}

start();

// Exposed for tests.
window.__app = { go, state, getAll, put };
