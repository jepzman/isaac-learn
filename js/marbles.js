// Marble visuals (pure CSS, no image files) and a forgiving drag-and-drop helper.
import { h } from './ui.js';

export const COLORS = {
  red: '#e53935',
  blue: '#1e88e5',
  yellow: '#fbc02d',
  green: '#43a047',
  purple: '#8e24aa',
  orange: '#fb8c00',
};
export const COLOR_NAMES = Object.keys(COLORS);

/** One glossy marble. */
export function marble(color = 'blue', cls = '') {
  return h('span', { class: `marble ${cls}`, style: { '--c': COLORS[color] || color }, 'data-color': color });
}

/** A glass cup holding `count` marbles (stacked from the bottom). */
export function cup(count, { color = 'blue', cls = '', label = null } = {}) {
  const inside = h('div', { class: 'cup-inside' });
  for (let i = 0; i < count; i++) inside.appendChild(marble(color));
  return h('div', { class: `cup ${cls}` }, inside, label !== null ? h('div', { class: 'cup-label' }, label) : null);
}

/** Add one marble to a cup with a little drop animation. */
export function dropInto(cupEl, color = 'blue') {
  const m = marble(color, 'drop');
  cupEl.querySelector('.cup-inside').appendChild(m);
  return m;
}

/**
 * Marbles laid out like dice dots on a card, so small amounts can be
 * recognised at a glance (subitizing).
 */
export function groupCard(n, color = 'blue') {
  const LAYOUTS = {
    1: [[1, 1]],
    2: [[0, 0], [2, 2]],
    3: [[0, 0], [1, 1], [2, 2]],
    4: [[0, 0], [0, 2], [2, 0], [2, 2]],
    5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
    6: [[0, 0], [1, 0], [2, 0], [0, 2], [1, 2], [2, 2]],
  };
  const spots = LAYOUTS[n];
  const grid = h('div', { class: 'group-grid' });
  if (spots) {
    for (const [r, c] of spots) {
      const m = marble(color);
      m.style.gridRow = r + 1;
      m.style.gridColumn = c + 1;
      grid.appendChild(m);
    }
  } else {
    grid.classList.add('flow');
    for (let i = 0; i < n; i++) grid.appendChild(marble(color));
  }
  return grid;
}

/**
 * Make `el` draggable onto any element matching `targetSelector`.
 * A plain tap (no real movement) calls onTap instead, so tapping always works too.
 */
export function draggable(el, { targetSelector, onDrop, onTap }) {
  let start = null;
  let ghost = null;

  const cleanup = () => {
    if (ghost) ghost.remove();
    ghost = null;
    start = null;
    el.classList.remove('dragging');
    document.querySelectorAll('.drop-hover').forEach((t) => t.classList.remove('drop-hover'));
  };

  const targetAt = (x, y) => {
    const under = document.elementFromPoint(x, y);
    return under && under.closest(targetSelector);
  };

  el.addEventListener('pointerdown', (e) => {
    if (el.disabled) return;
    e.preventDefault();
    start = { x: e.clientX, y: e.clientY, moved: false };
    el.setPointerCapture(e.pointerId);
  });

  el.addEventListener('pointermove', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 10) return;
    if (!start.moved) {
      start.moved = true;
      const r = el.getBoundingClientRect();
      ghost = el.cloneNode(true);
      ghost.classList.add('drag-ghost');
      Object.assign(ghost.style, { width: `${r.width}px`, height: `${r.height}px`, left: `${r.left}px`, top: `${r.top}px` });
      start.left = r.left;
      start.top = r.top;
      document.body.appendChild(ghost);
      el.classList.add('dragging');
    }
    ghost.style.transform = `translate(${dx}px, ${dy}px) scale(1.12)`;
    document.querySelectorAll('.drop-hover').forEach((t) => t.classList.remove('drop-hover'));
    const t = targetAt(e.clientX, e.clientY);
    if (t) t.classList.add('drop-hover');
  });

  const end = (e) => {
    if (!start) return;
    if (!start.moved) {
      cleanup();
      onTap && onTap(el);
      return;
    }
    const t = targetAt(e.clientX, e.clientY);
    if (t) {
      cleanup();
      onDrop(el, t);
    } else if (ghost) {
      // Glide back gently; nothing happens.
      const g = ghost;
      ghost = null;
      g.style.transition = 'transform 0.25s ease-out';
      g.style.transform = 'translate(0, 0)';
      setTimeout(() => g.remove(), 260);
      cleanup();
    }
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', cleanup);
}

/** Pick `n` distinct random items. */
export function sample(list, n) {
  const copy = [...list];
  const out = [];
  while (out.length < n && copy.length) out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
  return out;
}

export const shuffle = (list) => sample(list, list.length);
export const randInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

/**
 * Reward scene: marbles roll down a zigzag marble run.
 * Uses CSS offset-path so the marbles follow the drawn track.
 */
export function marbleRunReward(el, { reduceMotion = false, onClack } = {}) {
  const W = 300;
  const H = 180;
  const pts = [[16, 14], [284, 52], [16, 98], [284, 136], [150, 170]];
  const d = `M${pts.map((p) => p.join(',')).join(' L')}`;
  const svg = `<svg class="run-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
    <path d="${d}" fill="none" stroke="#c9a46a" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${d}" fill="none" stroke="#e8cf9f" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
  el.innerHTML = '';
  const box = h('div', { class: 'run-reward', style: { width: `${W}px`, height: `${H}px` } });
  box.innerHTML = svg;
  const colors = ['red', 'blue', 'yellow', 'green', 'purple'];
  colors.forEach((c, i) => {
    const m = marble(c, 'run-marble');
    m.style.offsetPath = `path('${d}')`;
    if (reduceMotion) m.style.offsetDistance = `${100 - i * 6}%`;
    else m.style.animationDelay = `${i * 0.35}s`;
    box.appendChild(m);
  });
  el.appendChild(box);
  if (!reduceMotion && onClack) {
    for (let i = 0; i < 8; i++) setTimeout(onClack, 300 + i * 320);
  }
}
