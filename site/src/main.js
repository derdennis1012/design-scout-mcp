import '@fontsource-variable/inter/opsz.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import './styles.css';

// Everything on the page is visible without JavaScript. Scripts only add tabs, copy buttons and the replay.
document.documentElement.classList.add('js');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* copy buttons */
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

/* tabs (WAI-ARIA tabs with automatic activation) */
// `stack`: panels share one grid cell and stay in layout (no height jump); inactive ones are inert and invisible.
function tabs(tablist, onUser, stack = false) {
  const show = (panel, on) => {
    if (!stack) { panel.hidden = !on; return; }
    panel.classList.toggle('off', !on);
    panel.inert = !on;
  };
  const list = [...tablist.querySelectorAll('[role="tab"]')];
  const select = (tab, focus = false) => {
    for (const t of list) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) show(panel, on);
    }
    if (focus) tab.focus();
    // Keep the selected tab in view inside a horizontally scrolling tab bar, without scrolling the page.
    if (tablist.scrollWidth > tablist.clientWidth) {
      tablist.scrollTo({ left: tab.offsetLeft - (tablist.clientWidth - tab.offsetWidth) / 2, behavior: reduced ? 'auto' : 'smooth' });
    }
  };
  list.forEach((t) => t.addEventListener('click', () => { select(t); onUser?.(); }));
  tablist.addEventListener('keydown', (e) => {
    const i = list.indexOf(document.activeElement);
    if (i < 0) return;
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: list.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    select(list[(next + list.length) % list.length], true);
    onUser?.();
  });
  for (const t of list) {
    const panel = document.getElementById(t.getAttribute('aria-controls'));
    if (panel) show(panel, t.getAttribute('aria-selected') === 'true');
  }
  return { list, select };
}

for (const tl of document.querySelectorAll('.cfg-tabs[role="tablist"]')) tabs(tl);

/* kind tabs advance on their own while visible, pause on hover or focus, stop after a manual choice */
const kt = document.querySelector('[data-autoplay]');
if (kt) {
  const pauseBtn = document.querySelector('[data-pause]');
  const root = kt.closest('.kinds');
  let userPaused = false;
  let hover = false;
  let visible = false;
  const stop = () => {
    kt.classList.remove('playing', 'paused');
    pauseBtn.hidden = true;
  };
  const t = tabs(kt, stop, true);
  const sync = () => kt.classList.toggle('paused', userPaused || hover || !visible);
  // On narrow screens panels differ a lot in height, so they only change on a tap there.
  if (!reduced && window.matchMedia('(min-width: 50.01rem)').matches) {
    kt.classList.add('playing');
    pauseBtn.hidden = false;
    kt.addEventListener('animationend', (e) => {
      if (!kt.classList.contains('playing') || !e.target.classList.contains('tab-progress')) return;
      const i = t.list.findIndex((x) => x.getAttribute('aria-selected') === 'true');
      t.select(t.list[(i + 1) % t.list.length]);
    });
    pauseBtn.addEventListener('click', () => {
      userPaused = !userPaused;
      pauseBtn.setAttribute('aria-pressed', String(userPaused));
      sync();
    });
    root.addEventListener('pointerenter', () => { hover = true; sync(); });
    root.addEventListener('pointerleave', () => { hover = false; sync(); });
    root.addEventListener('focusin', () => { hover = true; sync(); });
    root.addEventListener('focusout', () => { hover = false; sync(); });
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { threshold: 0.35 }).observe(root);
    sync();
  }
}

/* hero stage: replays the recorded session step by step */
const stage = document.querySelector('[data-stage]');
if (stage && !reduced && 'IntersectionObserver' in window) {
  const els = [...stage.querySelectorAll('[data-step]')];
  const replay = stage.querySelector('[data-replay]');
  const max = Math.max(...els.map((e) => Number(e.dataset.step)));
  let timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  const of = (n) => els.filter((e) => Number(e.dataset.step) === n);
  const play = () => {
    timers.forEach(clearTimeout);
    timers = [];
    stage.classList.remove('done');
    replay.hidden = true;
    for (const e of els) e.classList.remove('on', 'run');
    stage.dataset.armed = '';
    let t = 250;
    for (let n = 0; n <= max; n++) {
      const [row, ...rest] = of(n);
      if (!row) continue;
      if (row.classList.contains('call')) {
        at(t, () => row.classList.add('on', 'run'));
        t += 750;
        at(t, () => { row.classList.remove('run'); rest.forEach((e) => e.classList.add('on')); });
        t += 550;
      } else {
        at(t, () => [row, ...rest].forEach((e) => e.classList.add('on')));
        t += n === 0 ? 700 : 400;
      }
    }
    at(t, () => { stage.classList.add('done'); replay.hidden = false; });
  };
  replay.addEventListener('click', play);
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    play();
  }, { threshold: 0.25 });
  io.observe(stage);
}

/* header rule once the page scrolls */
const header = document.querySelector('.hdr');
const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
onScroll();
window.addEventListener('scroll', onScroll, { passive: true });
