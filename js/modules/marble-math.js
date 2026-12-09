// Marble Math: counting, quantity to numeral, more vs. fewer, simple adding.
// Progression follows the plan: match → recognize → choose (2, 3, 4) → build.
import { h, mount } from '../ui.js';
import { clack, countAloud } from '../speech.js';
import { marble, cup, dropInto, groupCard, draggable, sample, shuffle, randInt, marbleRunReward, COLOR_NAMES } from '../marbles.js';

export const LEVELS = {
  1: { label: 'Match amounts 1–3 (2 choices)', types: ['match', 'match', 'more'], max: 3, choices: 2 },
  2: { label: 'Count to 5 (2 choices)', types: ['count', 'count', 'match', 'more'], max: 5, choices: 2 },
  3: { label: 'Count to 10, more and fewer, build to 5 (3 choices)', types: ['count', 'more', 'fewer', 'build'], max: 10, choices: 3, buildMax: 5 },
  4: { label: 'Build to 10, add to 5 (4 choices)', types: ['count', 'build', 'add', 'more'], max: 10, choices: 4, buildMax: 10, addMax: 5 },
  5: { label: 'Add to 10 (4 choices)', types: ['add', 'add', 'build', 'fewer'], max: 10, choices: 4, buildMax: 10, addMax: 10 },
};

/** The answer plus nearby distractors, shuffled. */
export function numberOptions(answer, k, max) {
  const near = shuffle(
    Array.from({ length: max }, (_, i) => i + 1).filter((x) => x !== answer)
  ).sort((a, b) => Math.abs(a - answer) - Math.abs(b - answer));
  // Mostly close numbers, but not always the two nearest.
  return shuffle([answer, ...sample(near.slice(0, Math.max(k + 1, 3)), k - 1)]);
}

export function makeItem(levelNum, index, previous) {
  const L = LEVELS[levelNum] || LEVELS[1];
  const prev = previous[index - 1];
  let type = L.types[randInt(0, L.types.length - 1)];
  if (index === 0) type = L.types[0];
  const color = sample(COLOR_NAMES, 1)[0];

  for (let tries = 0; tries < 20; tries++) {
    let item;
    if (type === 'match') {
      const n = randInt(1, L.max);
      item = { type, n, color, options: numberOptions(n, Math.min(L.choices, 3), Math.max(L.max, 3)) };
    } else if (type === 'count') {
      const n = randInt(1, L.max);
      item = { type, n, color, options: numberOptions(n, L.choices, L.max) };
    } else if (type === 'more' || type === 'fewer') {
      const minGap = levelNum <= 2 ? 2 : 1;
      const a = randInt(1, L.max);
      let b = randInt(1, L.max);
      if (Math.abs(a - b) < minGap) continue;
      item = { type, a, b, color };
    } else if (type === 'add') {
      const sum = randInt(2, L.addMax);
      const a = randInt(1, sum - 1);
      item = { type, a, b: sum - a, color, options: numberOptions(sum, L.choices, Math.max(L.addMax, 5)) };
    } else {
      item = { type: 'build', n: randInt(2, L.buildMax), color };
    }
    item.key = `${item.type}:${item.n ?? `${item.a}-${item.b}`}`;
    if (prev && prev.key === item.key) continue; // no immediate repeats
    return item;
  }
  return { type: 'count', n: 2, color, options: [2, 3], key: 'count:2' };
}

const numeral = (n) => h('span', { class: 'numeral' }, String(n));

export async function renderItem(stage, item, api) {
  if (item.type === 'match') {
    mount(stage,
      h('div', { class: 'math-row' }, h('div', { class: 'target-card' }, groupCard(item.n, item.color))),
      api.choices(item.options, {
        render: (o) => groupCard(o, item.color),
        isCorrect: (o) => o === item.n,
        cls: 'cards',
      }));
    return api.prompt('Find the same.');
  }

  if (item.type === 'count') {
    const c = cup(0, { color: item.color, cls: 'big' });
    const slot = h('div', { class: 'answer-slot' });
    mount(stage, h('div', { class: 'math-row' }, c), slot);
    api.setHintTarget(null);
    await api.say("Let's count!");
    const ok = await countAloud(item.n, () => {
      dropInto(c, item.color);
      clack();
    }, { alive: api.alive, gap: api.reduceMotion ? 450 : 700 });
    if (!ok) return;
    mount(slot, api.choices(item.options, {
      render: numeral,
      isCorrect: (o) => o === item.n,
      speak: String,
    }));
    return api.prompt('How many marbles?');
  }

  if (item.type === 'more' || item.type === 'fewer') {
    const answer = item.type === 'more' ? Math.max(item.a, item.b) : Math.min(item.a, item.b);
    mount(stage, api.choices([item.a, item.b], {
      render: (o) => cup(o, { color: item.color }),
      isCorrect: (o) => o === answer,
      cls: 'cups',
    }));
    return api.prompt(item.type === 'more' ? 'Which cup has more?' : 'Which cup has fewer?');
  }

  if (item.type === 'add') {
    const color2 = item.color === 'yellow' ? 'blue' : 'yellow';
    const pour = h('button', { class: 'pour-btn' }, '🫗', h('span', {}, 'pour'));
    const top = h('div', { class: 'math-row add-row' },
      cup(item.a, { color: item.color, label: item.a }),
      h('span', { class: 'op' }, '+'),
      cup(item.b, { color: color2, label: item.b }),
      pour);
    const slot = h('div', { class: 'answer-slot' });
    mount(stage, top, slot);
    api.setHintTarget(pour);
    api.prompt('Pour them together!');
    await new Promise((resolve) => { pour.onclick = resolve; });
    if (!api.alive()) return;
    api.setHintTarget(null);
    clack(4, 0.07);
    const big = cup(0, { cls: 'big' });
    top.replaceChildren(big, h('div', { class: 'sum' }, `${item.a} + ${item.b} = ?`));
    const ok = await countAloud(item.a + item.b, (i) => {
      dropInto(big, i <= item.a ? item.color : color2);
      clack();
    }, { alive: api.alive, gap: api.reduceMotion ? 450 : 650 });
    if (!ok) return;
    mount(slot, api.choices(item.options, {
      render: numeral,
      isCorrect: (o) => o === item.a + item.b,
      speak: String,
    }));
    return api.prompt('How many now?');
  }

  // build: drag (or tap) marbles into the cup until it holds n
  let count = 0;
  const target = cup(0, { color: item.color, cls: 'big build-cup' });
  const counter = h('div', { class: 'build-count' }, '0');
  const bag = h('button', { class: 'marble-bag', 'aria-label': 'Marble' },
    marble(item.color), marble(item.color), marble(item.color));
  mount(stage,
    h('div', { class: 'math-row build-row' },
      h('div', { class: 'build-goal' }, numeral(item.n)),
      h('div', { class: 'build-src' }, bag, h('small', {}, 'drag →')),
      h('div', { class: 'build-dst' }, target, counter)));
  api.setHintTarget(bag);
  const add = () => {
    if (!api.alive() || count >= item.n) return;
    count++;
    dropInto(target, item.color);
    clack();
    counter.textContent = String(count);
    api.say(String(count));
    if (count === item.n) setTimeout(() => api.success(target), 500);
  };
  draggable(bag, { targetSelector: '.build-cup, .build-dst', onDrop: add, onTap: add });
  return api.prompt(`Put ${item.n} marbles in the cup.`);
}

export const mathModule = {
  id: 'math',
  title: 'Marble Math',
  levels: LEVELS,
  icon: (cls = '') => h('span', { class: `icon-cup ${cls}` }, marble('red'), marble('blue'), marble('yellow')),
  makeItem,
  renderItem,
  celebrate: (el, opts) => marbleRunReward(el, { ...opts, onClack: () => clack() }),
};
