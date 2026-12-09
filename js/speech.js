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
