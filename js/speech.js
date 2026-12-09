// Speaking words aloud: a parent's recorded voice when there is one,
// otherwise the phone's text-to-speech.

let settings = { sound: true, volume: 1, speechRate: 0.85, voiceURI: '', preferRecorded: true };
let currentAudio = null;

export function configureSpeech(s) {
  settings = { ...settings, ...s };
}

export function voices() {
  if (!('speechSynthesis' in window)) return [];
  return speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
}

export function stop() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
}

function playBlob(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    a.volume = settings.volume;
    currentAudio = a;
    const end = () => {
      URL.revokeObjectURL(url);
      if (currentAudio === a) currentAudio = null;
      resolve();
    };
    a.onended = end;
    a.onerror = end;
    a.play().catch(end);
  });
}

function tts(text) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = settings.speechRate;
    u.volume = settings.volume;
    u.lang = 'en-US';
    const v = voices().find((x) => x.voiceURI === settings.voiceURI);
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    }
    // Some Android voices never fire onend; don't let callers hang.
    const guard = setTimeout(resolve, 1500 + text.length * 150);
    u.onend = u.onerror = () => {
      clearTimeout(guard);
      resolve();
    };
    speechSynthesis.speak(u);
  });
}

/** Say a piece of text. `audio` is an optional recorded Blob for it. */
export async function say(text, audio) {
  if (!settings.sound) return;
  stop();
  if (audio && settings.preferRecorded) return playBlob(audio);
  return tts(text);
}

/** Say a sequence of parts in order (each { text, audio }). */
export async function sayParts(parts) {
  if (!settings.sound) return;
  const anyRecorded = settings.preferRecorded && parts.some((p) => p.audio);
  if (!anyRecorded) return say(parts.map((p) => p.text).join(' '));
  stop();
  for (const p of parts) {
    if (p.audio) await playBlob(p.audio);
    else await tts(p.text);
  }
}

/** Gentle chime made with WebAudio, no sound files needed. */
let ctx;
export function chime(kind = 'soft') {
  if (!settings.sound) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = kind === 'happy' ? [523.25, 659.25, 783.99] : [659.25];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const t = ctx.currentTime + i * 0.12;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.15 * settings.volume, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.55);
    });
  } catch {
    /* audio not available */
  }
}

/** Glassy marble "clack" (one, or a quick run of them for rolling). */
export function clack(count = 1, spacing = 0.09) {
  if (!settings.sound) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < count; i++) {
      const t = ctx.currentTime + i * spacing;
      const f = 1900 + Math.random() * 900;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.06);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.12 * settings.volume, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.1);
    }
  } catch {
    /* audio not available */
  }
}

/** Bright two-note "coin" ding. */
export function coinSound() {
  if (!settings.sound) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    [987.77, 1318.51].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.08;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05 * settings.volume, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.3);
    });
  } catch {
    /* audio not available */
  }
}

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Count aloud from 1 to n, calling onEach(i) as each number is said. */
export async function countAloud(n, onEach, { gap = 650, alive = () => true } = {}) {
  for (let i = 1; i <= n; i++) {
    if (!alive()) return false;
    onEach && onEach(i);
    await Promise.all([say(String(i)), wait(gap)]);
  }
  return alive();
}

/** A soft little engine "vroom" (no sound files). */
export function vroom(duration = 0.7) {
  if (!settings.sound) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(150, t + duration * 0.6);
    o.frequency.exponentialRampToValueAtTime(90, t + duration);
    f.type = 'lowpass';
    f.frequency.value = 500;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.07 * settings.volume, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(f).connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + duration + 0.05);
  } catch {
    /* audio not available */
  }
}
