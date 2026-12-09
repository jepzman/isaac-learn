// Small DOM helpers shared by the child screens and the parent area.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [prop, val] of Object.entries(v)) {
        if (prop.startsWith('--')) el.style.setProperty(prop, val);
        else el.style[prop] = val;
      }
    }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// Object URLs for photos are tracked so they can be released when the screen changes.
let urls = [];
export function blobURL(blob) {
  const u = URL.createObjectURL(blob);
  urls.push(u);
  return u;
}
export function releaseURLs() {
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
}

export const CATEGORY_STYLE = {
  Places: { color: '#ffe3b3', emoji: '🏬' },
  Food: { color: '#ffd1c4', emoji: '🍚' },
  Hotels: { color: '#cfe8ff', emoji: '🏨' },
  Play: { color: '#d9f5d0', emoji: '🎮' },
  People: { color: '#f3d9ff', emoji: '🙂' },
  Actions: { color: '#fff3b0', emoji: '🏃' },
};

/** A word's picture: the family photo if there is one, otherwise its emoji card. */
export function picture(word, cls = '') {
  if (word.photo) {
    return h('img', { class: `pic ${cls}`, src: blobURL(word.photo), alt: '' });
  }
  const style = CATEGORY_STYLE[word.category] || { color: '#eee', emoji: '⭐' };
  return h(
    'div',
    { class: `pic pic-emoji ${cls}`, style: { background: style.color }, 'aria-hidden': 'true' },
    word.emoji || style.emoji
  );
}

/** Split a list into pages of `size`. */
export function pages(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out.length ? out : [[]];
}

/** Append children to a parent, skipping null/false placeholders. */
export function mount(parent, ...children) {
  parent.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
}
