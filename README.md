# Isaac Learn

An offline-first Android learning companion (a PWA) for a 9-year-old non-verbal autistic learner. It teaches reading, simple math and patterns through tapping and dragging, never handwriting, in short bursts built around his interests.

The plan lives in the "Learning Companion App Plan" doc. This repo builds it phase by phase.

## Phase 1: Magic Whiteboard and Word Wall (done)

| Feature | What it does |
|---|---|
| **Magic Whiteboard** | He taps a picture (4 per screen, with category chips); the word is written on a whiteboard letter by letter with a marker animation, then read aloud. |
| **Word Wall** | Every word he writes is saved to his wall, grouped by Places, Food, Hotels, Play, People and Actions. Tapping a word lights it up and reads it aloud. |
| **"Today I…" sentences** | He builds a sentence from tiles (*I went to → Kidzoona → with → Papa*). The whiteboard writes it out, reads it, and saves it to a journal. |
| **Break / help / done** | Always on screen, like his AAC. Break offers 4 movement breaks (drive, jump, stretch, march) that count **up** to 5, never down. Help reads the prompt and pulses the choices. Done shows a calm "All done!" screen. |
| **Parent area** | Press and hold the faint 🔒 at the top left for 2 seconds, then enter the PIN (created on first use). Add words with a camera or gallery photo and an optional recorded voice; view his journal; sound, voice, speed, reduced-motion and calm-color settings; backup and restore. |
| **Offline** | A service worker caches the app; words, photos, voices and sentences are stored in IndexedDB on the phone. |

Errorless by design: there are no wrong answers, buzzers or timers in Phase 1.

### Decisions on the plan's open questions (easy to change)

- **Language:** English only for now. Word text is whatever the parent types, so Filipino words work too.
- **Voice:** both. A word uses the parent's recorded voice when there is one, otherwise the phone's text-to-speech. This can be switched in Settings.
- **Starter words:** 20 words from the plan, with emoji placeholders, so it works on first launch. Replace them with family photos in the parent area.

## Run it

No build step and no dependencies.

```bash
npm start          # http://localhost:8080
npm test           # end-to-end smoke test (uses the pre-installed Playwright/Chromium)
npm run icons      # regenerate icons/ (Playwright)
```

## Put it on his phone

A PWA has to be served over HTTPS to install. Any static host works, for example:

- **Cloudflare Pages** (matches the Phase 5 plan): create a Pages project from this repo with no build command and `/` as the output directory.
- **GitHub Pages:** serve the repository root.

Then on the Android phone, open the URL in Chrome, choose **⋮ → Add to Home screen / Install app**, and open it from the home screen. It starts full-screen in landscape and works with no connection after the first load.

When you change any app file, bump `VERSION` in `sw.js` so phones pick up the update.

## Project layout

```
index.html            app shell + always-on break/help/done bar
css/app.css           landscape-first styles, calm theme, reduced motion
js/app.js             child screens and navigation
js/whiteboard.js      SVG marker-writing animation
js/speech.js          recorded voice or text-to-speech, chimes
js/parent.js          PIN, word editor, journal, settings, backup
js/db.js              IndexedDB storage and backup format
js/seed.js            starter words
sw.js                 offline cache
tests/smoke.mjs       end-to-end test on an 800×360 landscape phone viewport
```

## Roadmap

1. ~~Magic Whiteboard + Word Wall~~
2. Marble Math + Marble Run Patterns, with coins and movement breaks after each activity
3. Reading Runner
4. Quick Cook + Hotel Check-in
5. Parent dashboard + sync (Cloudflare Workers, D1, R2)
