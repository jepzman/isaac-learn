// Shared engine for short activity rounds (Marble Math, Marble Run Patterns,
// and later modules). A round is a few items; each solved item earns a coin.
// Errorless: a wrong tap only wiggles, then the right answer glows. After the
// round comes a movement break, shown in advance on the First → Then strip.
import { h, mount } from './ui.js';
import { say, chime, coinSound, wait } from './speech.js';
import { put, uid, addCoins, getCoins, getProgress, saveProgress } from './db.js';

const IDLE_HINT_MS = 12000;
let active = null; // the round in progress (survives a break in the middle)

/**
 * ctx: { main, go, setHelp, isAlive, settings }
 * mod: { id, title, icon(), levels, makeItem(level, index, previous), renderItem(stage, item, api),
 *        prepare?() (async, before the round), celebrate?(el) }
 */
export async function runRound(ctx, mod, params = {}) {
  if (mod.prepare) await mod.prepare(); // e.g. load Word Wall words
  if (!ctx.isAlive()) return;
  const resume = params.resume && active && active.module === mod.id && !active.finished;
  if (!resume) {
    const prog = await getProgress(mod.id);
    if (!ctx.isAlive()) return;
    active = {
      module: mod.id,
      level: Math.min(prog.level, Object.keys(mod.levels).length),
      n: ctx.settings.roundLength || 5,
      index: 0,
      items: [],
      results: [],
      sessionId: uid(),
      startedAt: Date.now(),
      finished: false,
    };
  }
  const round = active;

  // ---- shell: First → Then strip, coins, stage
  const dots = h('div', { class: 'ft-dots' });
  const coinCount = h('span', { class: 'coin-count' }, String(await getCoins()));
  const coinBox = h('div', { class: 'coin-box' }, h('span', { class: 'coin' }), coinCount);
  const strip = h('div', { class: 'ft-strip' },
    h('div', { class: 'ft-step ft-first' }, h('small', {}, 'First'), mod.icon('ft-icon'), h('b', {}, mod.title), dots),
    h('div', { class: 'ft-arrow' }, '→'),
    h('div', { class: 'ft-step ft-then' }, h('small', {}, 'Then'), h('span', { class: 'ft-emoji' }, '🎈'), h('b', {}, 'break')),
    coinBox);
  const stage = h('div', { class: 'stage' });
  if (!ctx.isAlive()) return;
  mount(ctx.main, h('div', { class: 'activity' }, strip, stage));

  const paintDots = () => {
    dots.innerHTML = '';
    for (let i = 0; i < round.n; i++) dots.appendChild(h('span', { class: i < round.results.length ? 'on' : '' }));
  };
  paintDots();

  const flyCoin = (fromEl) => {
    if (ctx.settings.reduceMotion || !fromEl || !fromEl.isConnected) return wait(0);
    const a = fromEl.getBoundingClientRect();
    const b = coinBox.getBoundingClientRect();
    const c = h('span', { class: 'coin flying' });
    Object.assign(c.style, { left: `${a.left + a.width / 2 - 14}px`, top: `${a.top + a.height / 2 - 14}px` });
    document.body.appendChild(c);
    const anim = c.animate(
      [
        { transform: 'translate(0,0) scale(1)' },
        { transform: `translate(${(b.left - a.left - a.width / 2) / 2}px, ${b.top - a.top - 60}px) scale(1.6)`, offset: 0.4 },
        { transform: `translate(${b.left + 8 - a.left - a.width / 2}px, ${b.top + 6 - a.top - a.height / 2}px) scale(1)` },
      ],
      { duration: 800, easing: 'ease-in-out' }
    );
    return anim.finished.then(() => c.remove(), () => c.remove());
  };

  // ---- one item
  async function showItem() {
    if (!ctx.isAlive()) return;
    if (round.index >= round.n) return finish();
    const item = round.items[round.index] || (round.items[round.index] = mod.makeItem(round.level, round.index, round.items));
    stage.innerHTML = '';
    stage.className = `stage stage-${mod.id}`;

    const st = { mistakes: 0, hints: 0, solved: false, hintTarget: null, idle: null };
    const armIdle = () => {
      clearTimeout(st.idle);
      if (!st.solved) st.idle = setTimeout(() => ctx.isAlive() && !st.solved && api.hint(), IDLE_HINT_MS);
    };
    stage.addEventListener('pointerdown', armIdle);

    const api = {
      level: round.level,
      say,
      wait,
      alive: () => ctx.isAlive() && !st.solved,
      reduceMotion: !!ctx.settings.reduceMotion,
      /** Say the instruction; the help button repeats it and shows the answer. */
      prompt(text) {
        ctx.setHelp(text, () => api.hint());
        armIdle();
        return say(text);
      },
      setHintTarget(target) {
        st.hintTarget = target;
      },
      hint() {
        const el = typeof st.hintTarget === 'function' ? st.hintTarget() : st.hintTarget;
        if (!el || st.solved) return;
        st.hints++;
        el.classList.remove('glow');
        void el.offsetWidth;
        el.classList.add('glow');
      },
      /** Gentle nudge for a wrong tap, then the right answer glows. */
      wrong(el) {
        if (st.solved) return;
        st.mistakes++;
        if (el) {
          el.classList.remove('nudge');
          void el.offsetWidth;
          el.classList.add('nudge');
        }
        setTimeout(() => ctx.isAlive() && api.hint(), 900);
      },
      async success(fromEl) {
        if (st.solved) return;
        st.solved = true;
        clearTimeout(st.idle);
        const correct = st.mistakes === 0 && st.hints === 0;
        round.results.push(correct);
        round.index++;
        put('attempts', {
          id: uid(),
          sessionId: round.sessionId,
          module: mod.id,
          level: round.level,
          item: item.key,
          correct,
          mistakes: st.mistakes,
          hintsUsed: st.hints,
          ts: Date.now(),
        });
        chime('soft');
        const fly = flyCoin(fromEl);
        await wait(250);
        coinSound();
        await fly;
        coinCount.textContent = String(await addCoins(1));
        paintDots();
        await wait(700);
        if (!ctx.isAlive()) return;
        showItem();
      },
      /** A row of answer buttons with the errorless behaviour built in. */
      choices(options, { render, isCorrect, speak, cls = '' }) {
        const row = h('div', { class: `choices n${options.length} ${cls}` });
        for (const opt of options) {
          const ok = isCorrect(opt);
          const b = h('button', {
            class: 'choice-btn',
            onclick: () => {
              if (st.solved) return;
              if (speak) say(speak(opt));
              if (ok) {
                b.classList.add('right');
                api.success(b);
              } else api.wrong(b);
            },
          }, render(opt));
          if (ok) st.hintTarget = b;
          row.appendChild(b);
        }
        return row;
      },
    };

    await mod.renderItem(stage, item, api);
  }

  // ---- end of round: coins, maybe a new level, then the break
  async function finish() {
    round.finished = true;
    const firstTry = round.results.filter(Boolean).length;
    const prog = await getProgress(mod.id);
    const good = firstTry >= Math.ceil(round.n * 0.8);
    prog.goodRounds = good ? prog.goodRounds + 1 : 0;
    let levelUp = false;
    if (prog.auto && prog.goodRounds >= 2 && prog.level < Object.keys(mod.levels).length) {
      prog.level++;
      prog.goodRounds = 0;
      levelUp = true;
    }
    await saveProgress(mod.id, prog);
    await put('sessions', {
      id: round.sessionId,
      module: mod.id,
      level: round.level,
      startedAt: round.startedAt,
      endedAt: Date.now(),
      items: round.n,
      firstTry,
      coins: round.n,
    });
    if (!ctx.isAlive()) return;

    ctx.setHelp('You did it! Now it is break time.');
    stage.innerHTML = '';
    stage.className = 'stage stage-finish';
    strip.querySelector('.ft-then').classList.add('now');
    const reward = h('div', { class: 'finish-reward' });
    mount(stage,
      h('div', { class: 'finish' },
        reward,
        h('div', { class: 'finish-text' }, 'You did it!'),
        h('div', { class: 'finish-coins' }, `+${round.n} `, h('span', { class: 'coin' })),
        levelUp ? h('div', { class: 'level-up' }, '⭐ New level!') : null,
        h('button', { class: 'tile tile-break small target', onclick: () => ctx.go('break', { returnTo: 'home' }, { push: false }) }, '🎈 Break')));
    if (mod.celebrate) mod.celebrate(reward, { reduceMotion: !!ctx.settings.reduceMotion });
    else reward.textContent = '🎉';
    chime('happy');
    await say(levelUp ? 'You did it! New level! Now, break time.' : 'You did it! Now, break time.');
  }

  await showItem();
}
