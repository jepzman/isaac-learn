// The marker-writing animation. Text is drawn as SVG: each letter is first
// outlined like a marker stroke, then filled in, left to right.

const SVG_NS = 'http://www.w3.org/2000/svg';
const MS_PER_CHAR = 260;

function wrap(text, maxChars) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    if (line && (line + ' ' + w).length > maxChars) {
      lines.push(line);
      line = w;
    } else {
      line = line ? line + ' ' + w : w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Write `text` on the board element. Resolves once the writing has finished.
 * Options: reduceMotion (show instantly), color.
 */
export function writeOnBoard(board, text, { reduceMotion = false, color = '#1f4fbf' } = {}) {
  board.innerHTML = '';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.classList.add('board-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', text);
  board.appendChild(svg);

  const lines = wrap(text, text.length > 24 ? 16 : 24);
  const lineHeight = 120;
  let charIndex = 0;

  lines.forEach((line, li) => {
    const t = document.createElementNS(SVG_NS, 'text');
    t.setAttribute('x', '0');
    t.setAttribute('y', String(li * lineHeight));
    t.setAttribute('class', 'board-text');
    t.style.setProperty('--ink', color);
    for (const ch of line) {
      const span = document.createElementNS(SVG_NS, 'tspan');
      span.textContent = ch;
      if (!reduceMotion && ch !== ' ') {
        span.classList.add('ink');
        const d = charIndex * MS_PER_CHAR;
        span.style.animationDelay = `${d}ms, ${d + 380}ms`;
      }
      t.appendChild(span);
      if (ch !== ' ') charIndex++;
    }
    svg.appendChild(t);
  });

  // Fit the viewBox to the written text (centered lines).
  const texts = [...svg.querySelectorAll('text')];
  const widths = texts.map((t) => t.getComputedTextLength());
  const maxW = Math.max(...widths, 1);
  texts.forEach((t, i) => t.setAttribute('x', String((maxW - widths[i]) / 2)));
  const box = svg.getBBox();
  const pad = 24;
  svg.setAttribute(
    'viewBox',
    `${box.x - pad} ${box.y - pad} ${box.width + pad * 2} ${box.height + pad * 2}`
  );

  const total = reduceMotion ? 0 : charIndex * MS_PER_CHAR + 700;
  return new Promise((resolve) => setTimeout(resolve, total));
}
