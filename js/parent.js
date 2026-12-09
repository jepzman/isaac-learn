// PIN-protected parent area: word editor (photo + voice), journal, settings, backup.
import {
  get, put, del, getAll, getWords, saveWord, saveSettings, exportAll, importAll, CATEGORIES,
  getProgress, saveProgress, getCoins,
} from './db.js';
import { LEVELS as MATH_LEVELS } from './modules/marble-math.js';
import { LEVELS as RUN_LEVELS } from './modules/marble-run.js';
import { LEVELS as RUNNER_LEVELS } from './modules/reading-runner.js';

const MODULES = [
  { id: 'math', title: 'Marble Math', levels: MATH_LEVELS },
  { id: 'patterns', title: 'Marble Run Patterns', levels: RUN_LEVELS },
  { id: 'runner', title: 'Reading Runner', levels: RUNNER_LEVELS },
];
import { say, voices, configureSpeech } from './speech.js';
import { h, picture, releaseURLs, mount } from './ui.js';

let ctx;
let root;
let unlocked = false;

// Entering from the app always asks for the PIN again.
export function renderParent(main, context) {
  unlocked = false;
  render(main, context);
}

function render(main, context) {
  ctx = context;
  root = main;
  if (!unlocked) return pinGate();
  return showTab(context.tab || 'words');
}

function rerender(tab, extra = {}) {
  releaseURLs();
  root.innerHTML = '';
  render(root, { ...ctx, editing: undefined, ...extra, tab });
}

// ---------------------------------------------------------------------------
// PIN

async function pinGate() {
  const saved = await get('kv', 'pin');
  const creating = !saved;
  let first = null;
  let entry = '';

  const dots = h('div', { class: 'pin-dots' });
  const msg = h('p', { class: 'pin-msg' }, creating ? 'Create a 4-digit parent PIN' : 'Enter parent PIN');
  const paint = () => {
    dots.innerHTML = '';
    for (let i = 0; i < 4; i++) dots.appendChild(h('span', { class: i < entry.length ? 'on' : '' }));
  };
  paint();

  const press = async (d) => {
    if (d === '⌫') entry = entry.slice(0, -1);
    else if (entry.length < 4) entry += d;
    paint();
    if (entry.length < 4) return;
    if (creating && first === null) {
      first = entry;
      entry = '';
      msg.textContent = 'Type it again to confirm';
      return setTimeout(paint, 150);
    }
    if (creating) {
      if (entry === first) {
        await put('kv', entry, 'pin');
        unlocked = true;
        return rerender('words');
      }
      first = null;
      msg.textContent = "Those didn't match. Create a 4-digit PIN";
    } else if (entry === saved) {
      unlocked = true;
      return rerender('words');
    } else {
      msg.textContent = 'Wrong PIN, try again';
    }
    entry = '';
    setTimeout(paint, 150);
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✕'];
  mount(root, 
    h('div', { class: 'pin' },
      h('h1', {}, '🔒 Grown-ups'),
      msg,
      dots,
      h('div', { class: 'pin-pad' },
        keys.map((k) => h('button', {
          class: 'pin-key',
          onclick: () => (k === '✕' ? ctx.exit() : press(k)),
        }, k))))
  );
}

// ---------------------------------------------------------------------------
// Layout

function showTab(tab) {
  const tabs = [
    ['words', '🖼️ Words'],
    ['learning', '🔵 Learning'],
    ['journal', '📓 Journal'],
    ['settings', '⚙️ Settings'],
    ['backup', '💾 Backup'],
  ];
  const body = h('div', { class: 'parent-body' });
  mount(root, 
    h('div', { class: 'parent' },
      h('header', { class: 'parent-head' },
        h('nav', { class: 'parent-tabs' },
          tabs.map(([id, label]) => h('button', { class: tab === id ? 'on' : '', onclick: () => rerender(id) }, label))),
        h('button', { class: 'btn', onclick: () => { unlocked = false; ctx.exit(); } }, '⬅ Back to app')),
      body)
  );
  ({ words: wordsTab, learning: learningTab, journal: journalTab, settings: settingsTab, backup: backupTab }[tab])(body);
}

// ---------------------------------------------------------------------------
// Words

async function wordsTab(body) {
  if (ctx.editing !== undefined) return wordEditor(body, ctx.editing);
  const words = await getWords();
  mount(body, 
    h('div', { class: 'row' },
      h('p', { class: 'hint' }, 'Words he can tap on the whiteboard. Add a family photo and your voice to make them his own.'),
      h('button', { class: 'btn primary', onclick: () => rerender('words', { editing: null }) }, '＋ Add word')),
    ...CATEGORIES.map((cat) => {
      const list = words.filter((w) => w.category === cat);
      if (!list.length) return null;
      return h('section', { class: 'plist' },
        h('h3', {}, cat),
        list.map((w) => h('div', { class: `prow ${w.active ? '' : 'inactive'}` },
          picture(w, 'tiny'),
          h('span', { class: 'prow-text' }, w.text),
          h('span', { class: 'prow-meta' },
            [w.photo ? '📷' : '', w.audio ? '🎙️' : '', w.onWall ? '🧱' : '', w.active ? '' : 'hidden'].filter(Boolean).join(' ')),
          h('button', { class: 'btn', onclick: () => say(w.text, w.audio) }, '🔊'),
          h('button', { class: 'btn', onclick: () => rerender('words', { editing: w.id }) }, 'Edit'))));
    })
  );
}

async function wordEditor(body, id) {
  const existing = id ? await get('words', id) : null;
  const draft = existing ? { ...existing } : { text: '', category: 'Places', photo: null, audio: null, emoji: '', active: true };

  const preview = h('div', { class: 'editor-photo' });
  const paintPhoto = () => {
    preview.innerHTML = '';
    preview.appendChild(picture(draft));
  };
  paintPhoto();

  const textIn = h('input', { type: 'text', value: draft.text, maxlength: 40, placeholder: 'e.g. Kidzoona', autocapitalize: 'off' });
  const catIn = h('select', { onchange: () => { draft.category = catIn.value; paintPhoto(); } }, CATEGORIES.map((c) => h('option', { value: c, selected: c === draft.category }, c)));
  const activeIn = h('input', { type: 'checkbox', checked: draft.active });

  const pickPhoto = (capture) => {
    const input = h('input', { type: 'file', accept: 'image/*', capture: capture ? 'environment' : null });
    input.onchange = async () => {
      if (!input.files[0]) return;
      draft.photo = await shrinkImage(input.files[0]);
      paintPhoto();
    };
    input.click();
  };

  // Voice recording
  const recBtn = h('button', { class: 'btn' }, '🎙️ Record');
  const playBtn = h('button', { class: 'btn', onclick: () => say(textIn.value || 'word', draft.audio) }, '▶️ Play');
  const clearBtn = h('button', { class: 'btn', onclick: () => { draft.audio = null; paintVoice(); } }, '🗑️');
  const voiceMsg = h('span', { class: 'hint' });
  const paintVoice = () => {
    playBtn.hidden = !draft.audio;
    clearBtn.hidden = !draft.audio;
    voiceMsg.textContent = draft.audio ? 'Your voice is saved.' : 'Optional: record yourself saying the word.';
  };
  paintVoice();
  let recorder = null;
  recBtn.onclick = async () => {
    if (recorder) return recorder.stop();
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      voiceMsg.textContent = 'Recording is not supported on this browser.';
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        draft.audio = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        recorder = null;
        recBtn.textContent = '🎙️ Record';
        recBtn.classList.remove('rec');
        paintVoice();
      };
      recorder.start();
      recBtn.textContent = '⏹️ Stop';
      recBtn.classList.add('rec');
      voiceMsg.textContent = 'Recording… say the word, then tap Stop.';
      setTimeout(() => recorder && recorder.state === 'recording' && recorder.stop(), 5000);
    } catch {
      voiceMsg.textContent = 'Microphone permission was not given.';
    }
  };

  const save = async () => {
    const text = textIn.value.trim();
    if (!text) return textIn.focus();
    await saveWord({ ...draft, text, category: catIn.value, active: activeIn.checked });
    rerender('words');
  };

  const remove = async () => {
    if (!confirm(`Delete "${draft.text}"?`)) return;
    await del('words', draft.id);
    rerender('words');
  };

  mount(body, 
    h('div', { class: 'editor' },
      h('div', { class: 'editor-left' },
        preview,
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => pickPhoto(true) }, '📷 Camera'),
          h('button', { class: 'btn', onclick: () => pickPhoto(false) }, '🖼️ Gallery'),
          draft.photo ? h('button', { class: 'btn', onclick: () => { draft.photo = null; paintPhoto(); } }, 'Remove photo') : null)),
      h('div', { class: 'editor-right' },
        h('label', {}, 'Word', textIn),
        h('label', {}, 'Category', catIn),
        h('div', { class: 'voice' }, h('div', { class: 'row' }, recBtn, playBtn, clearBtn), voiceMsg),
        h('label', { class: 'check' }, activeIn, ' Show this word to him'),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: save }, 'Save'),
          h('button', { class: 'btn', onclick: () => rerender('words') }, 'Cancel'),
          existing ? h('button', { class: 'btn danger', onclick: remove }, 'Delete') : null)))
  );
  if (!existing) textIn.focus();
}

/** Resize a photo to at most 900px on its long side so the phone doesn't fill up. */
async function shrinkImage(file, max = 900) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  } catch {
    return file;
  }
}

// ---------------------------------------------------------------------------
// Learning: levels, round length, coins, recent rounds

async function learningTab(body) {
  const s = { ...ctx.settings };
  const sections = [];
  for (const m of MODULES) {
    const prog = await getProgress(m.id);
    const save = (patch) => saveProgress(m.id, Object.assign(prog, patch));
    sections.push(h('section', {},
      h('h3', {}, m.title),
      h('label', {}, 'Level',
        h('select', { onchange: (e) => save({ level: +e.target.value, goodRounds: 0 }) },
          Object.entries(m.levels).map(([n, L]) => h('option', { value: n, selected: +n === prog.level }, `${n}. ${L.label}`)))),
      h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: prog.auto, onchange: (e) => save({ auto: e.target.checked }) }),
        h('span', {}, ' Move up a level automatically', h('small', {}, ' — after 2 rounds in a row with 4 of 5 right first time')))));
  }

  const coins = h('b', {}, String(await getCoins()));
  const sessions = (await getAll('sessions')).sort((a, b) => b.startedAt - a.startedAt).slice(0, 15);
  const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const titles = Object.fromEntries(MODULES.map((m) => [m.id, m.title]));

  mount(body,
    h('div', { class: 'settings' },
      ...sections,
      h('section', {},
        h('h3', {}, 'Rounds and coins'),
        h('label', {}, 'Questions per round (then a movement break)',
          h('select', {
            onchange: async (e) => {
              s.roundLength = +e.target.value;
              await saveSettings(s);
              ctx.onSettings(s);
            },
          }, [3, 4, 5, 6, 8].map((n) => h('option', { value: n, selected: n === (s.roundLength || 5) }, String(n))))),
        h('div', { class: 'row' }, h('span', {}, 'Coins: '), coins,
          h('button', { class: 'btn', onclick: async () => {
            if (!confirm('Reset coins to 0?')) return;
            await put('kv', 0, 'coins');
            coins.textContent = '0';
          } }, 'Reset')))),
    h('section', { class: 'plist' },
      h('h3', {}, 'Recent rounds'),
      sessions.length
        ? sessions.map((r) => h('div', { class: 'prow' },
            h('span', { class: 'prow-date' }, fmt.format(r.startedAt)),
            h('span', { class: 'prow-text' }, `${titles[r.module] || r.module} · level ${r.level}`),
            h('span', { class: 'prow-meta' }, `${r.firstTry}/${r.items} right first time`)))
        : h('p', { class: 'hint' }, 'Finished Marble Math, Marble Run and Reading Runner rounds will appear here.'))
  );
}

// ---------------------------------------------------------------------------
// Journal of his "Today I…" sentences

async function journalTab(body) {
  const list = (await getAll('sentences')).sort((a, b) => b.createdAt - a.createdAt);
  if (!list.length) {
    mount(body, h('p', { class: 'hint' }, 'His sentences from "Today I…" will appear here.'));
    return;
  }
  const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  mount(body, 
    h('div', { class: 'plist' },
      list.map((s) => h('div', { class: 'prow' },
        h('span', { class: 'prow-date' }, fmt.format(s.createdAt)),
        h('span', { class: 'prow-text' }, s.text),
        h('button', { class: 'btn', onclick: () => say(s.text) }, '🔊'),
        h('button', { class: 'btn', onclick: async () => { await del('sentences', s.id); rerender('journal'); } }, '🗑️'))))
  );
}

// ---------------------------------------------------------------------------
// Settings

async function settingsTab(body) {
  const s = { ...ctx.settings };
  const update = async (patch) => {
    Object.assign(s, patch);
    await saveSettings(s);
    ctx.onSettings(s);
  };
  const toggle = (key, label, hint) =>
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: !!s[key], onchange: (e) => update({ [key]: e.target.checked }) }),
      h('span', {}, ' ', label, hint ? h('small', {}, ` — ${hint}`) : null));

  const voiceSel = h('select', { onchange: (e) => update({ voiceURI: e.target.value }) });
  const fillVoices = () => {
    voiceSel.innerHTML = '';
    voiceSel.append(h('option', { value: '' }, 'Phone default'));
    voices().forEach((v) => voiceSel.append(h('option', { value: v.voiceURI, selected: v.voiceURI === s.voiceURI }, `${v.name} (${v.lang})`)));
  };
  fillVoices();
  if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = fillVoices;

  const pinIn = h('input', { type: 'text', inputmode: 'numeric', maxlength: 4, placeholder: 'New 4-digit PIN' });

  mount(body, 
    h('div', { class: 'settings' },
      h('section', {},
        h('h3', {}, 'Sound'),
        toggle('sound', 'Sounds and speech on'),
        h('label', {}, 'Volume', h('input', { type: 'range', min: 0, max: 1, step: 0.1, value: s.volume, onchange: (e) => update({ volume: +e.target.value }) })),
        h('label', {}, 'Speaking speed', h('input', { type: 'range', min: 0.5, max: 1.2, step: 0.05, value: s.speechRate, onchange: (e) => update({ speechRate: +e.target.value }) })),
        h('label', {}, 'Voice', voiceSel),
        toggle('preferRecorded', 'Use my recorded voice when there is one'),
        h('button', { class: 'btn', onclick: () => { configureSpeech(s); say('Kidzoona'); } }, '🔊 Test voice')),
      h('section', {},
        h('h3', {}, 'Screen'),
        toggle('reduceMotion', 'Reduce animation', 'words appear without the writing animation'),
        toggle('calmTheme', 'Calm colors', 'softer, low-contrast theme')),
      h('section', {},
        h('h3', {}, 'Parent PIN'),
        h('div', { class: 'row' },
          pinIn,
          h('button', {
            class: 'btn',
            onclick: async () => {
              if (!/^\d{4}$/.test(pinIn.value)) return alert('Use 4 digits.');
              await put('kv', pinIn.value, 'pin');
              pinIn.value = '';
              alert('PIN changed.');
            },
          }, 'Change PIN'))))
  );
}

// ---------------------------------------------------------------------------
// Backup (everything lives on this phone until sync arrives in Phase 5)

function backupTab(body) {
  const status = h('p', { class: 'hint' });
  const doExport = async () => {
    status.textContent = 'Preparing backup…';
    const data = await exportAll();
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `isaac-learn-backup-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    status.textContent = `Backup saved: ${data.words.length} words, ${data.sentences.length} sentences.`;
  };
  const doImport = () => {
    const input = h('input', { type: 'file', accept: 'application/json,.json' });
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      if (!confirm('Replace all words and sentences on this phone with the backup?')) return;
      try {
        await importAll(JSON.parse(await file.text()));
        status.textContent = 'Backup restored.';
      } catch (e) {
        status.textContent = `Could not restore: ${e.message}`;
      }
    };
    input.click();
  };
  mount(body, 
    h('div', { class: 'settings' },
      h('section', {},
        h('h3', {}, 'Backup'),
        h('p', { class: 'hint' }, 'Words, photos and voices are stored only on this phone. Save a backup file now and then, or to move to a new phone.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: doExport }, '⬇️ Save backup'),
          h('button', { class: 'btn', onclick: doImport }, '⬆️ Restore backup')),
        status))
  );
}
