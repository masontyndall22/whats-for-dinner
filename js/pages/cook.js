// APP FILE: the cooking view (#cook, no tab), opened with Start cooking on a recipe.
// A timer that has ended is shown by js/pages/timer-alert.js, not here.
// The ingredients are in js/pages/cook-card.js.
// Two layouts share everything here: one step at a time (swipe or tap Next), or every step with the current one lit.
import { $, $$, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { recipeById, view, factorOf } from '../state.js';
import { cookSteps, timesIn, timeName, clock } from '../cook.js';
import { cookingOf, timers, goToStep, finishCooking, setCookLayout, startTimer, stopTimer, addMinutes, secondsLeft } from '../cook-state.js';
import { initAwake, unlockSound, testSound } from '../awake.js';
import { photo, rateBox } from '../ui.js';
import { calm } from '../motion.js';
import { drawCard, initCard } from './cook-card.js';
import { go } from '../nav.js';

let timing = 0; // the step the open "Set a timer" panel is for
let shown = ''; // which step is on screen, so a redraw of the same one keeps its scroll position

// Everything the page needs about the open recipe, or null if it isn't being cooked.
function open() {
  const r = recipeById(get().viewing);
  const c = r && cookingOf(r.id);
  if (!c) return null;
  const steps = cookSteps(r.steps);
  return { r, c, steps, at: Math.min(c.step, steps.length), factor: factorOf(c, r) }; // at = steps.length: finished
}

const sizeOf = (text) => (text.length < 90 ? '' : text.length < 170 ? ' is-long' : text.length < 320 ? ' is-longer' : ' is-longest');
const timerIcon = () => { const s = h('span', { class: 'cook-icon', 'aria-hidden': 'true' }); s.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4h3M9.5 2.5h5"/></svg>'; return s; };

// One tap for each time the step mentions, and any other time you like. Once a timer runs, its controls are here too.
function stepTimes({ r }, step, i) {
  const running = timers().filter((t) => t.recipeId === r.id && t.step === i && secondsLeft(t)).sort((a, b) => a.ends - b.ends);
  const times = timesIn(step.text);
  const offer = times.filter((secs) => !running.some((t) => t.secs === secs));
  const pill = (onclick, ...kids) => h('button', { type: 'button', class: 'btn-ghost', onclick }, kids);
  return h('div', { class: `cook-times${offer.length || running.length ? '' : ' is-extra'}` },
    running.length ? [pill(() => addMinutes(running[0].id, 1), '+1 min'), pill(() => stopTimer(running[0].id), 'Stop timer')] : null,
    offer.map((secs) => pill(() => { unlockSound(); startTimer(r.id, i, secs); }, timerIcon(), `Start ${timeName(secs)}`)),
    pill((e) => openTime(e, i, times[0]), offer.length || running.length ? null : timerIcon(), offer.length ? 'Other time' : running.length ? 'Add timer' : 'Set a timer'));
}

function oneStep(o) {
  const step = o.steps[o.at];
  return [
    h('p', { class: 'cook-count' }, `Step ${o.at + 1} of ${o.steps.length}`, step.part ? h('span', { text: step.part }) : null),
    h('h2', { class: `cook-text${sizeOf(step.text)}`, text: step.text }),
    stepTimes(o, step, o.at),
  ];
}

function allSteps(o) {
  return [h('ol', { class: 'cook-all' }, o.steps.flatMap((step, i) => [
    step.part && step.part !== o.steps[i - 1]?.part ? h('li', { class: 'cook-part', text: step.part }) : null,
    i === o.at
      ? h('li', { class: 'cook-lit', 'aria-current': 'step' }, h('span', { class: 'cook-n', text: i + 1 }), h('div', {}, h('h2', { class: `cook-text${sizeOf(step.text)}`, text: step.text }), stepTimes(o, step, i)))
      : h('li', { class: i < o.at ? 'is-past' : '' }, h('button', { type: 'button', onclick: () => move(i) }, h('span', { class: 'cook-n', text: i + 1 }), h('span', { text: step.text }))),
  ]))];
}

// Past the last step, but something is still in the oven.
const waitingOn = (r) => timers().filter((t) => t.recipeId === r.id && secondsLeft(t)).length;

function finished({ r, steps }) {
  const waiting = waitingOn(r);
  return [
    h('div', { class: 'hero-wrap' }, photo(r, 'hero', true), h('div', { class: 'hero-text' }, h('h2', { text: waiting ? 'Almost ready' : 'Dinner’s ready' }))),
    ...(waiting ? [h('p', { class: 'cook-wait', text: `That’s every step. Just waiting on the ${waiting > 1 ? 'timers' : 'timer'}.` })] : [h('h2', { class: 'cook-how', text: 'How was it?' }), rateBox(r)]),
    h('div', { class: 'cook-end' },
      waiting ? null : h('button', { type: 'button', class: 'btn-primary', onclick: () => { go('recipe'); finishCooking(r.id); } }, 'Done'),
      h('button', { type: 'button', class: 'btn-quiet', onclick: () => turnTo(steps.length - 1) }, 'Back to the last step')),
  ];
}

// Every running timer on one line under the step bar, soonest first. Tap one to go to its step.
function timerLine(o) {
  const running = timers().filter(secondsLeft).sort((a, b) => a.ends - b.ends);
  if (!running.length) return [];
  return [timerIcon(), ...running.map((t) => {
    const other = t.recipeId !== o.r.id && recipeById(t.recipeId);
    const here = !other && t.step === o.at;
    // With one timer there's room to say what it's for.
    const what = other ? other.title : running.length === 1 && !here ? cookSteps(o.r.steps)[t.step]?.text : '';
    return h('button', { type: 'button', class: here ? 'is-here' : '', onclick: () => { if (other) view(t.recipeId); turnTo(t.step); } },
      h('strong', { 'data-timer': t.id, role: 'timer', text: clock(secondsLeft(t)) }), h('span', { text: here ? 'This step' : `Step ${t.step + 1}${what ? `, ${what}` : ''}` }));
  })];
}

// Says so when part of the step is out of sight, so an ingredient isn't missed. Later steps, and the
// optional "Set a timer", don't count, and with the full ingredients open it's covered on purpose.
function hintMore() {
  const body = $('cook-body');
  const hint = body.querySelector('.cook-more');
  if (!hint) return;
  const parts = $$('.cook-text, .cook-times:not(.is-extra)', body);
  const end = parts.length ? Math.max(...parts.map((x) => x.getBoundingClientRect().bottom)) : 0;
  hint.hidden = $('cook-card').dataset.size === 'all' || end <= body.getBoundingClientRect().bottom + 2;
}
const moreHint = () => h('div', { class: 'cook-more', hidden: true }, h('button', { type: 'button', onclick: () => {
  const body = $('cook-body');
  body.scrollBy({ top: body.clientHeight * 0.7, behavior: calm() ? 'auto' : 'smooth' });
} }, 'More below'));

function render() {
  if (get().route !== 'cook') return;
  const o = open();
  if (!o || !o.steps.length) { if (!get().loading) go(recipeById(get().viewing) ? 'recipe' : 'recipes'); return; }
  const { r, steps, at } = o;
  const all = get().cookLayout === 'all';
  const done = at === steps.length;
  const body = $('cook-body');

  $('cook-title').textContent = r.title;
  $('cook-layout').setAttribute('aria-label', all ? 'Show one step at a time' : 'Show all steps');
  $('cook-layout').setAttribute('aria-pressed', String(all));
  $('cook-layout').style.visibility = done ? 'hidden' : ''; // keeps the title in the middle
  $('cook-foot').hidden = done;
  $('cook-prev').disabled = at === 0;
  $('cook-next').textContent = at === steps.length - 1 ? 'Finish' : 'Next';
  clear($('cook-timers')).append(...timerLine(o));

  // With few steps each piece of the bar can be tapped. More than that and they're too small to hit.
  clear($('cook-bar')).append(...steps.map((s, i) => {
    const cls = i === at ? 'is-now' : i < at ? 'is-past' : '';
    return steps.length <= 8 ? h('button', { type: 'button', class: cls, 'aria-label': `Go to step ${i + 1}`, onclick: () => turnTo(i) }) : h('i', { class: cls });
  }));

  const waiting = done && waitingOn(r) > 0;
  const key = `${r.id}:${at}:${all}:${waiting}`;
  const kept = key === shown ? body.scrollTop : 0;
  body.classList.toggle('is-done', done);
  clear(body).append(...(done ? finished(o) : [...(all ? allSteps(o) : oneStep(o)), moreHint()]));
  drawCard(done ? null : o);
  if (key === shown) body.scrollTop = kept;
  else {
    const lit = body.querySelector('.cook-lit');
    body.scrollTop = lit ? lit.offsetTop - 64 : 0; // the step before stays in sight
    $('cook-say').textContent = done ? (waiting ? 'Almost ready' : 'Dinner’s ready') : `Step ${at + 1} of ${steps.length}. ${steps[at].text}`;
  }
  shown = key;
  hintMore();
}

function move(step) {
  closeSheet();
  const { viewing } = get();
  goToStep(viewing, Math.max(0, step));
}

// ---------- Swiping between steps ----------

const EDGE = 24;   // px: iPhones use the left edge for Back
const FAR = 0.28;  // of the step's width
let turning = null; // the step sliding away

const slide = (frames, ms, easing) => $('cook-body').animate(frames, { duration: ms, easing, fill: 'forwards' });
const EASE = 'cubic-bezier(.22, 1, .36, 1)';

// Goes to a step, which slides in from its own side. x: how far a finger has already pushed the old one.
async function turnTo(step, x = 0) {
  const o = open();
  const to = o && Math.max(0, Math.min(o.steps.length, step));
  if (!o || to === o.at || calm() || get().cookLayout === 'all') { if (o) move(to); return; }
  const way = Math.sign(to - o.at);
  if (x) {
    turning = slide([{ transform: `translateX(${x}px)`, opacity: 1 }, { transform: `translateX(${-way * 100}%)`, opacity: 0.4 }], 150, 'ease-out');
    await new Promise((done) => { setTimeout(done, 150); }); // not turning.finished: a busy phone can be late with it
    if (open()?.at !== o.at || open()?.r.id !== o.r.id) { turning?.cancel(); turning = null; return; } // Next was tapped meanwhile
  }
  move(to);
  turning?.cancel();
  turning = null;
  $('cook-body').style.transform = '';
  slide([{ transform: `translateX(${way * (x ? 140 : 44)}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], x ? 300 : 240, EASE).finished.then((a) => a.cancel(), () => {});
}

function swipes(el) {
  const body = $('cook-body');
  let from = null;
  let swiped = false;
  el.addEventListener('pointerdown', (e) => {
    swiped = false;
    if (e.pointerType === 'mouse' || !e.isPrimary || e.clientX < EDGE || turning || get().cookLayout === 'all') return;
    from = { x: e.clientX, y: e.clientY, last: e.clientX, t: e.timeStamp, speed: 0, on: false };
  });
  el.addEventListener('pointermove', (e) => {
    if (!from) return;
    const x = e.clientX - from.x;
    if (!from.on) {
      if (Math.abs(x) < 12 && Math.abs(e.clientY - from.y) < 12) return;
      if (Math.abs(x) < Math.abs(e.clientY - from.y) * 1.4) { from = null; return; } // scrolling
      from.on = true;
      swiped = true;
      el.setPointerCapture(e.pointerId);
    }
    from.speed = (e.clientX - from.last) / Math.max(1, e.timeStamp - from.t);
    from.last = e.clientX;
    from.t = e.timeStamp;
    const o = open();
    from.end = !o || (x > 0 ? o.at === 0 : o.at === o.steps.length); // nothing that way: it only gives a little
    from.pushed = from.end ? x * 0.2 : x;
    body.style.transform = `translateX(${from.pushed}px)`;
  });
  const end = (e) => {
    const f = from;
    from = null;
    if (!f?.on) return;
    const x = f.pushed;
    const flick = Math.abs(x) > 40 && Math.sign(f.speed) === Math.sign(x) && Math.abs(f.speed) > 0.35 && e.timeStamp - f.t < 80;
    const o = open();
    if (o && e.type === 'pointerup' && !f.end && (Math.abs(x) > body.offsetWidth * FAR || flick)) { turnTo(o.at - Math.sign(x), x); return; }
    body.style.transform = '';
    if (!calm()) slide([{ transform: `translateX(${x}px)` }, { transform: 'none' }], 260, EASE).finished.then((a) => a.cancel(), () => {});
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  // Letting go over a button must not also press it.
  el.addEventListener('click', (e) => { if (swiped && e.detail) { e.stopPropagation(); e.preventDefault(); swiped = false; } }, true);
}

// ---------- The timer panel ----------

const behind = () => [$('cook-head'), $('cook-bar'), $('cook-timers'), $('cook-body'), $('cook-card'), $('cook-foot')];

function closeSheet() {
  if ($('time-sheet').hidden) return;
  $('time-sheet').hidden = true;
  behind().forEach((x) => { x.inert = false; });
  $('cook-next').focus({ preventScroll: true });
}

// ---------- Any time ----------
// Three wheels, like the iPhone's own timer: flick them, tap a number, or use the arrow keys.

const ROW = 44; // px, as in styles.css
const WHEELS = [['hr', 12, 3600], ['min', 59, 60], ['sec', 59, 1]]; // label, highest, seconds in one
const wheels = () => $$('.wheel', $('time-wheels'));
const wheelValue = (w) => Math.max(0, Math.min(w.children.length - 1, Math.round(w.scrollTop / ROW)));
const picked = () => wheels().reduce((sum, w, i) => sum + wheelValue(w) * WHEELS[i][2], 0);

function turn(w, value, smooth) { w.scrollTo({ top: value * ROW, behavior: smooth && !calm() ? 'smooth' : 'auto' }); }
function turnAll(secs, smooth) { [Math.floor(secs / 3600), Math.floor(secs / 60) % 60, secs % 60].forEach((v, i) => turn(wheels()[i], v, smooth)); }

function drawTime() {
  wheels().forEach((w) => {
    const v = wheelValue(w);
    if (w.getAttribute('aria-valuenow') === String(v)) return;
    w.setAttribute('aria-valuenow', v);
    [...w.children].forEach((x, k) => x.classList.toggle('is-on', k === v));
  });
  $('time-start').disabled = !picked();
}

function buildTime() {
  $('time-wheels').append(...WHEELS.flatMap(([unit, max]) => {
    const w = h('div', { class: 'wheel', role: 'spinbutton', tabindex: '0', 'aria-label': { hr: 'Hours', min: 'Minutes', sec: 'Seconds' }[unit], 'aria-valuemin': '0', 'aria-valuemax': String(max) },
      Array.from({ length: max + 1 }, (_, v) => h('div', { text: v, onclick: () => turn(w, v, true) })));
    w.addEventListener('scroll', drawTime, { passive: true });
    w.addEventListener('keydown', (e) => {
      const step = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (step) { e.preventDefault(); turn(w, Math.max(0, Math.min(max, wheelValue(w) + step))); }
    });
    return [w, h('span', { text: unit, 'aria-hidden': 'true' })];
  }));
  $('time-quick').append(...[1, 5, 10, 20, 30].map((m) => h('button', { type: 'button', class: 'btn-ghost', onclick: () => turnAll(m * 60, true) }, `${m} min`)));
}

// Opens at the recipe's own time, if the step gives one.
function openTime(e, step, secs = 600) {
  e.stopPropagation();
  timing = step;
  behind().forEach((x) => { x.inert = true; });
  $('time-sheet').hidden = false;
  turnAll(secs);
  drawTime();
  $('time-title').focus({ preventScroll: true });
}

export function initCook() {
  $('cook-close').addEventListener('click', () => go('recipe'));
  $('cook-layout').addEventListener('click', () => setCookLayout(get().cookLayout === 'all' ? 'one' : 'all'));
  $('cook-prev').addEventListener('click', () => { const o = open(); if (o) turnTo(o.at - 1); });
  $('cook-next').addEventListener('click', () => { const o = open(); if (o) turnTo(o.at + 1); });
  swipes($('cook-body'));
  swipes($('card-list'));
  initCard(hintMore);
  $('cook-body').addEventListener('scroll', hintMore, { passive: true });
  addEventListener('resize', hintMore);
  buildTime();
  $('time-cancel').addEventListener('click', closeSheet);
  $('time-test').addEventListener('click', testSound);
  $('time-start').addEventListener('click', () => {
    const secs = picked();
    unlockSound();
    closeSheet();
    if (secs) startTimer(get().viewing, timing, secs);
  });
  $('cook-page').addEventListener('click', (e) => { if (!e.target.closest('.cook-sheet')) closeSheet(); }); // tapping the step above it
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  initAwake((on) => { $('cook-awake').hidden = on; });

  subscribe((s, patch) => {
    if ('route' in patch) { closeSheet(); shown = ''; }
    if (['route', 'viewing', 'recipes', 'cooking', 'cookLayout', 'loading'].some((k) => k in patch)) render();
  });
}
