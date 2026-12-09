// Tiny IndexedDB wrapper. Everything (words, photos, voice clips, sentences,
// settings) lives on the phone so the app works fully offline.

const DB_NAME = 'isaac-learn';
const DB_VERSION = 2;

let dbPromise;
const listeners = { blocked: () => {}, versionchange: () => {} };

/**
 * blocked: an older copy of the app (another tab, or the installed app) is
 *   holding the database open, so this newer version can't upgrade it yet.
 * versionchange: a newer copy wants to upgrade; we close our connection.
 */
export function onDatabaseEvents({ blocked, versionchange }) {
  if (blocked) listeners.blocked = blocked;
  if (versionchange) listeners.versionchange = versionchange;
}

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('words')) {
        const s = db.createObjectStore('words', { keyPath: 'id' });
        s.createIndex('category', 'category');
      }
      if (!db.objectStoreNames.contains('sentences')) {
        db.createObjectStore('sentences', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('kv')) {
        db.createObjectStore('kv');
      }
      // v2: activity rounds and each answer in them (for the progress view).
      if (!db.objectStoreNames.contains('sessions')) {
        db.createObjectStore('sessions', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('attempts')) {
        const a = db.createObjectStore('attempts', { keyPath: 'id' });
        a.createIndex('sessionId', 'sessionId');
      }
    };
    req.onblocked = () => listeners.blocked();
    req.onsuccess = () => {
      const db = req.result;
      // Never hold up a newer version of the app: step aside and let it upgrade.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
        listeners.versionchange();
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

function done(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(name, mode = 'readonly') {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export async function getAll(name) {
  return done((await store(name)).getAll());
}

export async function get(name, key) {
  return done((await store(name)).get(key));
}

export async function put(name, value, key) {
  const s = await store(name, 'readwrite');
  return done(key === undefined ? s.put(value) : s.put(value, key));
}

export async function del(name, key) {
  return done((await store(name, 'readwrite')).delete(key));
}

export async function clear(name) {
  return done((await store(name, 'readwrite')).clear());
}

// ---- settings ---------------------------------------------------------------

export const DEFAULT_SETTINGS = {
  sound: true,
  volume: 1,
  speechRate: 0.85,
  voiceURI: '',
  preferRecorded: true,
  reduceMotion: false,
  calmTheme: false,
  learnerName: 'Isaac',
  roundLength: 5, // items per activity round before the movement break
};

export async function getSettings() {
  const saved = (await get('kv', 'settings')) || {};
  return { ...DEFAULT_SETTINGS, ...saved };
}

export async function saveSettings(settings) {
  return put('kv', settings, 'settings');
}

// ---- words ------------------------------------------------------------------

export const CATEGORIES = ['Places', 'Food', 'Hotels', 'Play', 'People', 'Actions'];

export async function getWords({ activeOnly = false } = {}) {
  const words = await getAll('words');
  words.sort((a, b) => a.text.localeCompare(b.text));
  return activeOnly ? words.filter((w) => w.active !== false) : words;
}

export async function saveWord(word) {
  const w = {
    id: word.id || uid(),
    text: word.text.trim(),
    category: word.category,
    photo: word.photo || null, // Blob
    audio: word.audio || null, // Blob
    emoji: word.emoji || '', // placeholder picture until a photo is added
    active: word.active !== false,
    onWall: word.onWall || null, // timestamp first written on the whiteboard
    taps: word.taps || 0,
    createdAt: word.createdAt || Date.now(),
  };
  await put('words', w);
  return w;
}

// ---- coins and levels --------------------------------------------------------

export async function getCoins() {
  return (await get('kv', 'coins')) || 0;
}

export async function addCoins(n) {
  const total = (await getCoins()) + n;
  await put('kv', total, 'coins');
  return total;
}

export const DEFAULT_PROGRESS = { level: 1, goodRounds: 0, auto: true };

/** Per-module level state: { level, goodRounds, auto }. */
export async function getProgress(module) {
  const all = (await get('kv', 'progress')) || {};
  return { ...DEFAULT_PROGRESS, ...(all[module] || {}) };
}

export async function saveProgress(module, progress) {
  const all = (await get('kv', 'progress')) || {};
  all[module] = progress;
  await put('kv', all, 'progress');
}

// ---- backup -----------------------------------------------------------------

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function dataURLToBlob(url) {
  return (await fetch(url)).blob();
}

export async function exportAll() {
  const words = await getAll('words');
  const out = [];
  for (const w of words) {
    out.push({
      ...w,
      photo: w.photo ? await blobToDataURL(w.photo) : null,
      audio: w.audio ? await blobToDataURL(w.audio) : null,
    });
  }
  return {
    app: 'isaac-learn',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: await getSettings(),
    words: out,
    sentences: await getAll('sentences'),
    sessions: await getAll('sessions'),
    attempts: await getAll('attempts'),
    coins: await getCoins(),
    progress: (await get('kv', 'progress')) || {},
  };
}

export async function importAll(data) {
  if (!data || data.app !== 'isaac-learn') throw new Error('Not an isaac-learn backup');
  await clear('words');
  await clear('sentences');
  for (const w of data.words || []) {
    await put('words', {
      ...w,
      photo: w.photo ? await dataURLToBlob(w.photo) : null,
      audio: w.audio ? await dataURLToBlob(w.audio) : null,
    });
  }
  for (const s of data.sentences || []) await put('sentences', s);
  await clear('sessions');
  await clear('attempts');
  for (const s of data.sessions || []) await put('sessions', s);
  for (const a of data.attempts || []) await put('attempts', a);
  if (typeof data.coins === 'number') await put('kv', data.coins, 'coins');
  if (data.progress) await put('kv', data.progress, 'progress');
  if (data.settings) await saveSettings(data.settings);
}
