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

There are no wrong answers, buzzers or timers in Phase 1.

## Phase 2: Marble Math + Marble Run Patterns (done)

| Feature | What it does |
|---|---|
| **Marble Math** | Match amounts, watch marbles drop into a cup while counting aloud and tap the number, pick the cup with more or fewer, pour two cups together to add, and drag marbles into a cup to build a number. |
| **Marble Run Patterns** | Finish a colored marble track (AB, AAB, ABB, ABC, AABB) by dragging or tapping the next marble; the marbles roll away when it's done. The top level fills the whole last part of the track. |
| **Rounds** | Each activity is a short round (5 questions by default), then a movement break. A **First → Then** strip at the top shows the activity, progress dots and the break that comes next. |
| **Errorless** | A wrong tap only wiggles, then the right answer glows. If he waits 12 seconds, or presses help, the answer glows too. |
| **Coins** | One coin per answer, flying into the coin jar shown on the home screen. (Reward scenes to spend them on come in Phase 4.) |
| **Levels** | 5 levels per module, following the plan's match → recognize → choose (2, 3, 4) → build progression. He moves up after 2 rounds in a row with at least 4 of 5 right first time; parents can set the level or turn this off. |
| **Parent "Learning" tab** | Levels, auto level-up, questions per round, coins, and recent rounds with how many were right first time. Every answer is logged for the Phase 5 progress view. |

If he takes a break in the middle of a round, he comes back to the same question.

## Phase 3: Reading Runner (done)

His own race car (an original design, number 9) drives down a road with 2 to 4 lanes. A gate with a sign in each lane rolls in, then **the road stops and waits**: there are no timers. He taps a lane, or swipes up or down, and the car moves there. The right lane: the car drives through the sign, the word is read aloud, and he collects a coin. The wrong lane: the sign wiggles, the car comes back, and the right sign glows.

| Level | Target → lane signs |
|---|---|
| 1 | Picture → same picture (2 lanes) |
| 2 | Picture → word (2 lanes) |
| 3 | Picture → word, and dots → numbers 1–5 (3 lanes) |
| 4 | Picture → word, and dots → numbers to 10 (4 lanes) |
| 5 | **Read the word** → find the picture (3 lanes) |

Words come from his Word Wall (words he has written on the whiteboard come first; until he has 4 of those, any active word is used). The target word is **not** said aloud before he answers, so he has to read it; it's said once he gets there. Every answer is logged per word (`read:Kidzoona`) for the Phase 5 "accuracy per word" view. A round ends with the car crossing a checkered finish line, then the movement break.

Home still has 4 big tiles: Marble Math and Marble Run are now together under **Marbles**.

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

Updates reach the phone the next time the app is opened online: the service worker always tries the network first (falling back to the cached copy when offline or after 4 seconds). When adding a new file, add it to `SHELL` in `sw.js` so it works offline.

### If the app shows a blank or "not starting" screen

- **"Almost ready"**: an older copy of the app (a Chrome tab, or the installed app in Recent apps) is holding the on-phone database during an upgrade. Close it and the screen continues by itself.
- **"Isaac Learn is not starting"** (after 8 seconds): tap **Try again**; if that doesn't help, **Repair** clears the app's cached files and reloads. Words, photos and progress are kept.

## Project layout

```
index.html            app shell + always-on break/help/done bar
css/app.css           landscape-first styles, calm theme, reduced motion
js/app.js             child screens and navigation
js/whiteboard.js      SVG marker-writing animation
js/speech.js          recorded voice or text-to-speech, chimes
js/parent.js          PIN, word editor, learning levels, journal, settings, backup
js/round.js           shared round engine: First → Then strip, errorless choices, hints, coins, levels
js/marbles.js         marble, cup and marble-run visuals; drag-and-drop helper
js/modules/           Marble Math, Marble Run Patterns, Reading Runner
js/db.js              IndexedDB storage and backup format
js/seed.js            starter words
sw.js                 offline cache
tests/smoke.mjs       end-to-end test on an 800×360 landscape phone viewport
```

## Roadmap

1. ~~Magic Whiteboard + Word Wall~~
2. ~~Marble Math + Marble Run Patterns, with coins and movement breaks after each activity~~
3. ~~Reading Runner~~
4. Quick Cook + Hotel Check-in
5. Parent dashboard + sync (Cloudflare Workers, D1, R2)
