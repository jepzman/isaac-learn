// Reading Runner: his race car drives down a road; at each gate the road
// waits (no timers) and he taps or swipes into the lane whose sign matches.
// Words come from his Word Wall. Our own car design, not anyone else's.
import { h, mount, picture } from '../ui.js';
import { say, vroom, wait, clack } from '../speech.js';
import { getWords } from '../db.js';
import { groupCard, sample, shuffle, randInt } from '../marbles.js';
import { numberOptions } from './marble-math.js';

// target → what's on the lane signs
export const LEVELS = {
  1: { label: 'Picture to picture (2 lanes)', types: ['pic-pic'], lanes: 2 },
  2: { label: 'Picture to word (2 lanes)', types: ['pic-word'], lanes: 2 },
  3: { label: 'Picture to word, dots to numbers 1–5 (3 lanes)', types: ['pic-word', 'pic-word', 'dots-num'], lanes: 3, numMax: 5 },
  4: { label: 'Picture to word, numbers to 10 (4 lanes)', types: ['pic-word', 'pic-word', 'dots-num'], lanes: 4, numMax: 10 },
  5: { label: 'Read the word, find the picture (3 lanes)', types: ['word-pic', 'word-pic', 'pic-word', 'dots-num'], lanes: 3, numMax: 10 },
};

let words = []; // loaded in prepare()
let byId = {};

async function prepare() {
  const active = await getWords({ activeOnly: true });
  // Words he has already met on the whiteboard come first.
  const met = active.filter((w) => w.onWall);
  words = met.length >= 4 ? met : active;
  byId = Object.fromEntries(active.map((w) => [w.id, w]));
}

export function makeItem(levelNum, index, previous) {
  const L = LEVELS[levelNum] || LEVELS[1];
  const prev = previous[index - 1];
  let type = L.types[randInt(0, L.types.length - 1)];
  if (type !== 'dots-num' && words.length < L.lanes) type = 'dots-num'; // not enough words yet

  if (type === 'dots-num') {
    const max = L.numMax || 5;
    let n = randInt(1, max);
    if (prev && prev.n === n) n = (n % max) + 1;
    return { type, n, key: `num:${n}`, options: numberOptions(n, L.lanes, Math.max(max, L.lanes)) };
  }
  let pool = words.filter((w) => !prev || w.id !== prev.answer);
  if (pool.length < L.lanes) pool = words;
  const answer = sample(pool, 1)[0];
  const others = sample(words.filter((w) => w.id !== answer.id && w.text !== answer.text), L.lanes - 1);
  return { type, answer: answer.id, key: `read:${answer.text}`, options: shuffle([answer.id, ...others.map((w) => w.id)]) };
}

/** Our own little race car (side view, facing right), number 9. */
export function car(cls = '') {
  const el = h('div', { class: `car ${cls}` });
  el.innerHTML = `
  <svg viewBox="0 0 128 64" aria-hidden="true">
    <path d="M4 30 L4 22 L16 22 L20 30 Z" fill="#1d2433"/>
    <path d="M8 42 Q8 31 26 29 L46 17 Q52 12 62 12 L80 12 Q88 12 93 19 L101 29 Q120 31 122 41 L122 46 Q122 50 117 50 L12 50 Q8 50 8 46 Z" fill="#e53935"/>
    <path d="M8 42 L122 42 L122 46 Q122 50 117 50 L12 50 Q8 50 8 46 Z" fill="#b71c1c"/>
    <path d="M51 27 L60 16 L79 16 Q85 16 88 21 L93 27 Z" fill="#bfe3ff"/>
    <circle cx="73" cy="23" r="6" fill="#ffd23f"/><rect x="69" y="21" width="9" height="3" rx="1.5" fill="#1d2433"/>
    <circle cx="44" cy="37" r="8" fill="#fff"/><text x="44" y="41.5" text-anchor="middle" font-size="12" font-weight="900" font-family="sans-serif" fill="#e53935">9</text>
    <rect x="112" y="33" width="8" height="4" rx="2" fill="#fff59d"/>
    <g class="wheel" style="transform-origin:32px 50px"><circle cx="32" cy="50" r="11" fill="#1d2433"/><circle cx="32" cy="50" r="5" fill="#cfd8dc"/><rect x="31" y="40" width="2" height="20" fill="#cfd8dc"/></g>
    <g class="wheel" style="transform-origin:100px 50px"><circle cx="100" cy="50" r="11" fill="#1d2433"/><circle cx="100" cy="50" r="5" fill="#cfd8dc"/><rect x="99" y="40" width="2" height="20" fill="#cfd8dc"/></g>
  </svg>`;
  return el;
}

const numeral = (n) => h('span', { class: 'numeral' }, String(n));

function signContent(item, opt) {
  if (item.type === 'dots-num') return numeral(opt);
  const w = byId[opt];
  if (item.type === 'pic-word') {
    return h('span', { class: `sign-word ${w.text.length > 7 ? 'long' : ''}` }, w.text);
  }
  return picture(w, 'sign-pic'); // pic-pic and word-pic
}

function targetContent(item) {
  if (item.type === 'dots-num') return groupCard(item.n, 'red');
  const w = byId[item.answer];
  if (item.type === 'word-pic') return h('span', { class: `sign-word ${w.text.length > 7 ? 'long' : ''}` }, w.text);
  return picture(w, 'target-pic');
}

const PROMPTS = {
  'pic-pic': 'Drive to the same picture!',
  'pic-word': 'Drive to the word!',
  'word-pic': 'Drive to the picture!',
  'dots-num': 'Drive to the number!',
};

export async function renderItem(stage, item, api) {
  const n = item.options.length;
  const correctIdx = item.options.findIndex((o) => (item.type === 'dots-num' ? o === item.n : o === item.answer));
  const center = (i) => `${((i + 0.5) / n) * 100}%`;

  const carEl = car('runner-car');
  const signs = [];
  const lanes = item.options.map((opt, i) => {
    const sign = h('div', { class: 'sign' }, signContent(item, opt));
    signs.push(sign);
    return h('div', { class: 'lane', style: { top: `${(i / n) * 100}%`, height: `${100 / n}%` }, 'data-i': i },
      h('div', { class: 'gate incoming' }, sign));
  });
  const road = h('div', { class: 'road moving', style: { '--lanes': n } }, lanes, carEl);
  const panel = h('div', { class: 'rr-target' }, h('small', {}, 'Find'), h('div', { class: 'rr-target-box' }, targetContent(item)));
  mount(stage, h('div', { class: 'rr' }, panel, road));
  carEl.style.top = '50%';
  api.setHintTarget(signs[correctIdx]);

  // The gate rolls in from the right, then the road stops and waits for him.
  let ready = false;
  vroom(1.2);
  await wait(api.reduceMotion ? 50 : 30);
  lanes.forEach((l) => l.querySelector('.gate').classList.remove('incoming'));
  await wait(api.reduceMotion ? 50 : 1300);
  if (!api.alive()) return;
  road.classList.remove('moving');
  ready = true;

  let busy = false;
  const choose = async (i) => {
    if (!ready || busy || !api.alive()) return;
    busy = true;
    carEl.style.top = center(i);
    vroom(0.4);
    await wait(380);
    if (!api.alive()) return;
    if (i !== correctIdx) {
      api.wrong(signs[i]);
      await wait(600);
      carEl.style.top = '50%';
      busy = false;
      return;
    }
    // Drive through the sign and collect the coin.
    signs[i].classList.remove('glow');
    signs[i].classList.add('hit');
    road.classList.add('moving');
    carEl.classList.add('drive');
    vroom(0.9);
    clack(2, 0.1);
    if (item.type !== 'dots-num') say(byId[item.answer].text, byId[item.answer].audio);
    else say(String(item.n));
    await wait(api.reduceMotion ? 300 : 750);
    api.success(signs[i]);
  };

  lanes.forEach((l, i) => l.addEventListener('click', () => choose(i)));

  // Swipe up / down also changes lanes (from the middle, one lane at a time).
  let start = null;
  road.addEventListener('pointerdown', (e) => { start = { y: e.clientY, x: e.clientX }; });
  road.addEventListener('pointerup', (e) => {
    if (!start) return;
    const dy = e.clientY - start.y;
    const dx = e.clientX - start.x;
    start = null;
    if (Math.abs(dy) < 40 || Math.abs(dy) < Math.abs(dx)) return;
    const up = dy < 0;
    const mid = (n - 1) / 2;
    choose(up ? Math.ceil(mid) - 1 : Math.floor(mid) + 1);
  });

  return api.prompt(PROMPTS[item.type]);
}

/** End of round: the car crosses a checkered finish line. */
function celebrate(el, { reduceMotion = false } = {}) {
  el.innerHTML = '';
  const scene = h('div', { class: `finish-line ${reduceMotion ? 'still' : ''}` },
    h('div', { class: 'flag-strip' }), car('finish-car'));
  el.appendChild(scene);
  if (!reduceMotion) vroom(1.4);
}

export const runnerModule = {
  id: 'runner',
  title: 'Reading Runner',
  levels: LEVELS,
  icon: (cls = '') => car(`icon-car ${cls}`),
  prepare,
  makeItem,
  renderItem,
  celebrate,
};
