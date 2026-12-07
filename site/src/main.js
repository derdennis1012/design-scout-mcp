import '@fontsource-variable/inter/opsz.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import './styles.css';
import { initPlayground } from './playground.js';

// Everything on the page is readable without JavaScript. Scripts add the replay, the slider, the scroll scenes,
// the live search and the small interactions.
document.documentElement.classList.add('js');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const raf = (fn) => {
  let queued = false;
  return () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; fn(); });
  };
};
const once = (el, fn, opts = { threshold: 0.3 }) => {
  if (!el) return;
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); fn(); } }, opts);
  io.observe(el);
};

/* ---------------------------------------------------------------- found fonts, loaded when needed */
// Headings and the type scene switch to their fonts about a screen before they are visible, so the first paint
// only waits for the fonts the hero uses.
for (const el of document.querySelectorAll('.fx, [data-ts]')) once(el, () => el.classList.add('near'), { rootMargin: '1200px 0px' });

/* ---------------------------------------------------------------- copy buttons */
for (const btn of document.querySelectorAll('[data-copy]')) {
  btn.addEventListener('click', async () => {
    const code = btn.closest('.code')?.querySelector('code');
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code.textContent.trim());
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    btn.classList.add('done');
    setTimeout(() => btn.classList.remove('done'), 1800);
  });
}

/* ---------------------------------------------------------------- client tabs */
for (const tablist of document.querySelectorAll('.cfg-tabs[role="tablist"]')) {
  const list = [...tablist.querySelectorAll('[role="tab"]')];
  const select = (tab, focus = false) => {
    for (const t of list) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    }
    if (focus) tab.focus();
  };
  list.forEach((t) => t.addEventListener('click', () => select(t)));
  tablist.addEventListener('keydown', (e) => {
    const i = list.indexOf(document.activeElement);
    if (i < 0) return;
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: list.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    select(list[(next + list.length) % list.length], true);
  });
  select(list[0]);
}

/* ---------------------------------------------------------------- hero: without / with */
const cmp = document.querySelector('[data-cmp]');
if (cmp) {
  const real = cmp.querySelector('[data-real]');
  const range = cmp.querySelector('.cmp-range');
  const replay = cmp.querySelector('[data-cmp-replay]');
  const steps = [...cmp.querySelectorAll('[data-cstep]')];
  const KEYS = steps.map((s) => s.dataset.cstep);
  let timers = [];
  let anim = 0;
  const sw = cmp.querySelector('[data-cmp-switch]');
  let pos = 50;
  const setPos = (v) => {
    pos = v;
    cmp.style.setProperty('--pos', `${v}%`);
    range.value = String(v);
    for (const b of sw.children) b.setAttribute('aria-pressed', String((b.dataset.side === 'a') === v > 50));
    cmp.classList.toggle('at-edge', v < 1 || v > 99);
  };
  const finish = () => {
    timers.forEach(clearTimeout);
    timers = [];
    cancelAnimationFrame(anim);
    KEYS.forEach((k) => real.classList.add(`on-${k}`));
    steps.forEach((s) => { s.classList.remove('is-run'); s.classList.add('is-done'); });
    delete cmp.dataset.playing;
    replay.hidden = false;
  };
  const glide = (from, to, ms) => {
    const t0 = performance.now();
    const ease = (t) => 1 - (1 - t) ** 3;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      setPos(from + (to - from) * ease(t));
      if (t < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  };
  // Where the split rests: on wide screens between the copy and the photo, on phones a sliver to drag back.
  const rest = () => (cmp.clientWidth > 720 ? 50 : 0);
  const play = () => {
    finish();
    replay.hidden = true;
    cmp.dataset.playing = '';
    KEYS.forEach((k) => real.classList.remove(`on-${k}`));
    steps.forEach((s) => s.classList.remove('is-run', 'is-done'));
    setPos(0);
    let t = 1100;
    steps.forEach((s, i) => {
      timers.push(setTimeout(() => s.classList.add('is-run'), t));
      timers.push(setTimeout(() => { real.classList.add(`on-${KEYS[i]}`); s.classList.remove('is-run'); s.classList.add('is-done'); }, t + 650));
      t += 1350;
    });
    timers.push(setTimeout(() => { finish(); glide(0, rest(), 1100); }, t + 300));
  };
  range.hidden = false;
  range.addEventListener('input', () => {
    if (cmp.dataset.playing !== undefined) finish();
    cancelAnimationFrame(anim);
    setPos(Number(range.value));
  });
  replay.addEventListener('click', play);
  // On phones the split is hard to read: two buttons show either page in full, the slider still works.
  sw.hidden = false;
  sw.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-side]');
    if (!b) return;
    if (cmp.dataset.playing !== undefined) finish();
    cancelAnimationFrame(anim);
    const to = b.dataset.side === 'a' ? 100 : 0;
    if (reduced) setPos(to);
    else glide(pos, to, 650);
  });
  if (reduced) {
    setPos(rest());
    replay.hidden = false;
  } else {
    once(cmp, play, { threshold: 0.2 });
  }
}

/* ---------------------------------------------------------------- dock magnification */
const dock = document.querySelector('[data-dock]');
if (dock && finePointer && !reduced) {
  const tiles = [...dock.querySelectorAll('li')];
  let px = 0;
  let py = 0;
  const update = raf(() => {
    for (const li of tiles) {
      const r = li.getBoundingClientRect();
      const d = Math.hypot(px - (r.left + r.width / 2), (py - (r.top + r.height / 2)) * 1.6);
      li.style.setProperty('--s', (1 + 0.45 * Math.max(0, 1 - d / 140)).toFixed(3));
    }
  });
  dock.addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; update(); });
  dock.addEventListener('pointerleave', () => tiles.forEach((li) => li.style.setProperty('--s', '1')));
}

/* ---------------------------------------------------------------- type scene */
// One family large, all of them in the index. While the board is in view it moves on by itself (the hairline under
// the selected family is the timer); any click, key or typing hands control to the visitor.
const ts = document.querySelector('[data-ts]');
if (ts) {
  const panel = ts.querySelector('.ts-panel');
  const index = ts.querySelector('.ts-index');
  const picks = [...ts.querySelectorAll('.ts-pick')];
  const word = ts.querySelector('[data-ts-word]');
  const fields = { cat: ts.querySelector('[data-ts-cat]'), lic: ts.querySelector('[data-ts-lic]'), q: ts.querySelector('[data-ts-q]'), n: ts.querySelector('[data-ts-n]') };
  const input = ts.querySelector('[data-ts-input]');
  const swapped = [word, input.parentElement, ts.querySelector('.ts-glyphs')];
  let cur = 0;
  let manual = false;
  const show = (i, focus = false) => {
    cur = (i + picks.length) % picks.length;
    const p = picks[cur];
    picks.forEach((b, k) => { b.setAttribute('aria-checked', String(k === cur)); b.tabIndex = k === cur ? 0 : -1; });
    panel.style.setProperty('--ff', p.style.getPropertyValue('--ff'));
    word.textContent = p.dataset.family;
    fields.cat.textContent = p.dataset.cat;
    fields.lic.textContent = p.dataset.lic;
    fields.q.textContent = p.dataset.q;
    fields.n.textContent = String(cur + 1).padStart(2, '0');
    if (!reduced) for (const el of swapped) { el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap'); }
    if (focus) p.focus();
  };
  const takeOver = () => { manual = true; ts.classList.remove('is-auto'); };
  index.addEventListener('click', (e) => {
    const p = e.target.closest('.ts-pick');
    if (!p) return;
    takeOver();
    show(picks.indexOf(p));
  });
  index.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? picks.length - 1 : step !== undefined ? cur + step : null;
    if (to === null) return;
    e.preventDefault();
    takeOver();
    show(to, true);
  });
  input.addEventListener('input', takeOver);
  if (!reduced) {
    panel.addEventListener('animationend', (e) => { if (e.animationName === 'ts-tick' && ts.classList.contains('is-auto')) show(cur + 1); });
    const pause = (on) => ts.classList.toggle('is-paused', on);
    panel.addEventListener('pointerenter', () => pause(true));
    panel.addEventListener('pointerleave', () => pause(ts.contains(document.activeElement)));
    panel.addEventListener('focusin', () => pause(true));
    panel.addEventListener('focusout', () => pause(panel.matches(':hover')));
    new IntersectionObserver(([e]) => { if (!manual) ts.classList.toggle('is-auto', e.isIntersecting); }, { threshold: 0.45 }).observe(ts);
  }
}

/* ---------------------------------------------------------------- icon wall */
const wall = document.querySelector('[data-wall]');
if (wall) {
  const ctl = document.querySelector('[data-wall-ctl]');
  const tip = document.querySelector('[data-wall-tip]');
  let cells = [];
  let mixed = [];
  let queries = [];
  let sets = [];
  let mode = 'shuffle';
  const index = () => {
    cells = [...wall.children];
    // The shuffled order the page was rendered with, kept for the Mixed button.
    mixed = cells.map((c) => Number((c.dataset.o ??= c.style.order)));
    queries = [...new Set(cells.map((c) => c.dataset.q))];
    sets = [...new Set(cells.map((c) => c.dataset.set))];
  };
  index();
  const keys = {
    shuffle: (c, i) => mixed[i],
    q: (c, i) => queries.indexOf(c.dataset.q) * 1000 + sets.indexOf(c.dataset.set) * 100 + (i % 100),
    set: (c, i) => sets.indexOf(c.dataset.set) * 10000 + queries.indexOf(c.dataset.q) * 100 + (i % 100),
  };
  const order = (next, animate = !reduced) => {
    mode = next;
    const ranked = cells.map((c, i) => [c, keys[mode](c, i)]).sort((a, b) => a[1] - b[1]);
    const first = animate ? cells.map((c) => c.getBoundingClientRect()) : null;
    ranked.forEach(([c], k) => { c.style.order = String(k); });
    for (const b of ctl.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.order === mode));
    if (!first) return;
    const vh = window.innerHeight;
    cells.forEach((c, i) => {
      const a = first[i];
      const b = c.getBoundingClientRect();
      const dx = a.left - b.left;
      const dy = a.top - b.top;
      if (!dx && !dy) return;
      if ((a.bottom < -200 || a.top > vh + 200) && (b.bottom < -200 || b.top > vh + 200)) return;
      c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', delay: Math.min(300, (b.top / vh) * 120 + (b.left / window.innerWidth) * 180), fill: 'backwards' });
    });
  };
  ctl.hidden = false;
  for (const b of ctl.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.order === 'shuffle'));
  ctl.addEventListener('click', (e) => { const b = e.target.closest('button[data-order]'); if (b) order(b.dataset.order); });
  // Append the rest of the wall well before it is visible, in the shuffled order.
  once(wall, async () => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}stage/wall-rest.html`);
      if (!res.ok) return;
      const tpl = document.createElement('template');
      tpl.innerHTML = await res.text();
      wall.append(tpl.content);
      index();
      if (mode !== 'shuffle') order(mode, false);
      tip.textContent = '';
    } catch {
      // The icons on the page stay as they are.
    }
  }, { rootMargin: '1500px 0px' });
  once(wall, () => setTimeout(() => order('q'), 250), { threshold: 0.25 });
  const show = (li) => {
    for (const c of wall.querySelectorAll('.hit')) c.classList.remove('hit');
    if (!li) return;
    const [id, license] = li.title.split(' · ');
    tip.innerHTML = '';
    const code = document.createElement('code');
    code.textContent = id;
    tip.append(code, ` · ${license} · ${li.dataset.set} · found by search_icons “${li.dataset.q}”`);
    for (const c of cells) if (c.dataset.q === li.dataset.q) c.classList.add('hit');
  };
  const more = document.querySelector('[data-wall-more]');
  const label = more.textContent;
  more.hidden = false;
  more.addEventListener('click', () => {
    const open = more.closest('[data-wall-box]').classList.toggle('is-open');
    more.setAttribute('aria-expanded', String(open));
    more.textContent = open ? 'Show fewer icons' : label;
  });
  wall.addEventListener('pointerover', (e) => show(e.target.closest('li')));
  wall.addEventListener('pointerleave', () => show(null));
}

/* ---------------------------------------------------------------- headings in found fonts */
const fontChoices = [...document.querySelectorAll('.ts-pick')].map((el) => ({ ff: el.style.getPropertyValue('--ff'), family: el.dataset.family, license: el.dataset.lic }));
for (const fx of document.querySelectorAll('.fx')) {
  const btn = fx.querySelector('[data-fx]');
  if (!btn || !fontChoices.length) continue;
  btn.disabled = false;
  btn.setAttribute('aria-label', `${btn.textContent.trim()}. Change the typeface of this heading`);
  let i = Math.max(0, fontChoices.findIndex((f) => btn.textContent.includes(f.family)));
  btn.addEventListener('click', async () => {
    i = (i + 1) % fontChoices.length;
    const f = fontChoices[i];
    await document.fonts.load(`600 1em ${f.ff}`).catch(() => {});
    fx.style.setProperty('--fx', f.ff);
    btn.querySelector('.fx-name').textContent = `Set in ${f.family}`;
    btn.querySelector('.fx-lic').textContent = f.license;
    btn.setAttribute('aria-label', `Set in ${f.family}, ${f.license}. Change the typeface of this heading`);
    fx.classList.remove('swap');
    void fx.offsetWidth;
    fx.classList.add('swap');
  });
}

/* ---------------------------------------------------------------- live playground */
const pg = document.querySelector('[data-pg]');
if (pg) {
  // Until the playground is set up, the form must not reload the page.
  const early = (e) => e.preventDefault();
  pg.querySelector('form').addEventListener('submit', early);
  once(pg, () => { initPlayground(pg); }, { rootMargin: '400px 0px' });
}

/* ---------------------------------------------------------------- header rule once the page scrolls */
const header = document.querySelector('.hdr');
const onScroll = raf(() => header.classList.toggle('scrolled', window.scrollY > 8));
onScroll();
window.addEventListener('scroll', onScroll, { passive: true });
