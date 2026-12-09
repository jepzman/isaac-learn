// Marble Run Patterns: AB, AAB, ABC… finish the colored track, then the
// marbles roll away down the run as the reward.
import { h, mount } from '../ui.js';
import { clack, say, wait } from '../speech.js';
import { marble, draggable, sample, shuffle, marbleRunReward, COLOR_NAMES } from '../marbles.js';

export const LEVELS = {
  1: { label: 'AB patterns (2 choices)', units: ['AB'], choices: 2, gaps: 1 },
  2: { label: 'AB, AAB, ABB (2 choices)', units: ['AB', 'AAB', 'ABB'], choices: 2, gaps: 1 },
  3: { label: 'Add ABC (3 choices)', units: ['AB', 'AAB', 'ABC'], choices: 3, gaps: 1 },
  4: { label: 'AABB and more (4 choices)', units: ['AAB', 'ABB', 'ABC', 'AABB'], choices: 4, gaps: 1 },
  5: { label: 'Build the rest of the track', units: ['AB', 'AAB', 'ABC', 'AABB'], choices: 4, gaps: 'unit' },
};

export function makeItem(levelNum, index, previous) {
  const L = LEVELS[levelNum] || LEVELS[1];
  const prev = previous[index - 1];
  let unit = sample(L.units, 1)[0];
  if (prev && L.units.length > 1 && prev.unit === unit) unit = sample(L.units.filter((u) => u !== unit), 1)[0];
  const letters = [...new Set(unit)];
  const palette = sample(COLOR_NAMES, 4);
  const colorOf = Object.fromEntries(letters.map((l, i) => [l, palette[i]]));
  const full = [...unit.repeat(2), ...(L.gaps === 'unit' ? unit : unit[0])].map((l) => colorOf[l]);
  const firstGap = L.gaps === 'unit' ? full.length - unit.length : full.length - 1;
  const used = letters.map((l) => colorOf[l]);
  const options = shuffle([...used, ...palette.filter((c) => !used.includes(c))].slice(0, Math.max(L.choices, used.length)));
  return { key: `pattern:${unit}`, unit, full, firstGap, options };
}

export async function renderItem(stage, item, api) {
  const filled = item.full.map((_, i) => i < item.firstGap);
  const slots = item.full.map((c, i) =>
    h('div', { class: `slot ${filled[i] ? '' : 'gap'}` }, filled[i] ? marble(c) : null));
  const track = h('div', { class: 'track', style: { '--n': item.full.length } }, slots);
  const nextGap = () => filled.indexOf(false);
  const markNext = () => slots.forEach((s, i) => s.classList.toggle('next', i === nextGap()));
  markNext();

  const tray = h('div', { class: 'tray' });
  const buttons = item.options.map((c) => {
    const b = h('button', { class: 'tray-marble', 'aria-label': c }, marble(c));
    b.dataset.color = c;
    tray.appendChild(b);
    return b;
  });
  api.setHintTarget(() => buttons.find((b) => b.dataset.color === item.full[nextGap()]));

  const place = async (btn) => {
    const g = nextGap();
    if (g < 0 || !api.alive()) return;
    if (btn.dataset.color !== item.full[g]) return api.wrong(btn);
    btn.classList.remove('glow');
    filled[g] = true;
    slots[g].classList.remove('gap', 'next');
    slots[g].appendChild(marble(btn.dataset.color, 'drop'));
    clack();
    say(btn.dataset.color);
    markNext();
    if (nextGap() >= 0) return;
    // Track complete: the marbles roll away down the run.
    await wait(500);
    if (!api.alive()) return;
    if (!api.reduceMotion) {
      track.classList.add('rolling');
      slots.forEach((s, i) => {
        const m = s.querySelector('.marble');
        if (m) m.style.animationDelay = `${(slots.length - 1 - i) * 0.08}s`;
      });
      clack(slots.length, 0.08);
      await wait(1300);
    }
    api.success(track);
  };
  buttons.forEach((b) => draggable(b, { targetSelector: '.track', onDrop: place, onTap: place }));

  mount(stage, h('div', { class: 'run-wrap' }, track), tray);
  return api.prompt('What comes next?');
}

export const runModule = {
  id: 'patterns',
  title: 'Marble Run',
  levels: LEVELS,
  icon: (cls = '') => h('span', { class: `icon-run ${cls}` }, marble('red'), marble('blue'), marble('red'), marble('blue')),
  makeItem,
  renderItem,
  celebrate: (el, opts) => marbleRunReward(el, { ...opts, onClack: () => clack() }),
};

