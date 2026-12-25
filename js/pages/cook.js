// APP FILE: the cooking view (#cook, no tab), opened with Start cooking on a recipe.
// A timer that has ended is shown by js/pages/timer-alert.js, not here.
// Two layouts share everything here: one step at a time, or every step with the current one lit.
import { $, $$, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { recipeById, view, factorOf } from '../state.js';
import { scaleLine, isHeading } from '../grocery.js';
import { cookSteps, timesIn, timeName, clock, usesFor, splitAmount } from '../cook.js';
import { cookingOf, timers, goToStep, tickIngredient, finishCooking, setCookLayout, startTimer, stopTimer, addMinutes, secondsLeft } from '../cook-state.js';
import { initAwake, unlockSound, testSound } from '../awake.js';
import { photo, rateBox } from '../ui.js';
import { calm } from '../motion.js';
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

function amountRow(line, factor) {
  const [amount, name] = splitAmount(scaleLine(line, factor));
  return [amount ? h('b', { text: amount }) : null, h('span', { text: name })];
}

// What a step needs: its ingredients, one tap for each time it mentions, and any other time you like.
function stepExtras({ r, factor }, step, i) {
  const uses = usesFor(step.text, r.ingredients);
  const running = timers().filter((t) => t.recipeId === r.id && t.step === i && secondsLeft(t));
  const times = timesIn(step.text);
  const offer = times.filter((secs) => !running.some((t) => t.secs === secs));
  return [
    uses.length ? h('div', { class: 'cook-uses' }, h('p', { class: 'sub', text: 'In this step' }),
      h('ul', {}, uses.map((k) => h('li', {}, amountRow(r.ingredients[k], factor))))) : null,
    h('div', { class: `cook-times${offer.length ? '' : ' is-extra'}` },
      offer.map((secs) => h('button', { type: 'button', class: 'btn-ghost', onclick: () => { unlockSound(); startTimer(r.id, i, secs); } }, timerIcon(), `Start ${timeName(secs)}`)),
      h('button', { type: 'button', class: 'btn-ghost', onclick: (e) => openTime(e, i, times[0]) }, offer.length ? null : timerIcon(), offer.length ? 'Other time' : running.length ? 'Add a timer' : 'Set a timer')),
  ].filter(Boolean);
}

function oneStep(o) {
  const step = o.steps[o.at];
  return [
    h('p', { class: 'cook-count' }, `Step ${o.at + 1} of ${o.steps.length}`, step.part ? h('span', { text: step.part }) : null),
    h('h2', { class: `cook-text${sizeOf(step.text)}`, text: step.text }),
    ...stepExtras(o, step, o.at),
  ];
}

function allSteps(o) {
  return [h('ol', { class: 'cook-all' }, o.steps.flatMap((step, i) => [
    step.part && step.part !== o.steps[i - 1]?.part ? h('li', { class: 'cook-part', text: step.part }) : null,
    i === o.at
      ? h('li', { class: 'cook-lit', 'aria-current': 'step' }, h('span', { class: 'cook-n', text: i + 1 }), h('div', {}, h('h2', { class: `cook-text${sizeOf(step.text)}`, text: step.text }), ...stepExtras(o, step, i)))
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
      h('button', { type: 'button', class: 'btn-quiet', onclick: () => move(steps.length - 1) }, 'Back to the last step')),
  ];
}

// Every running timer, soonest first, right under the step bar. This step's has its own buttons; the others take you to their step.
function timerRows(o) {
  return timers().filter(secondsLeft).sort((a, b) => a.ends - b.ends).map((t) => {
    const other = t.recipeId !== o.r.id && recipeById(t.recipeId);
    const left = h('strong', { 'data-timer': t.id, role: 'timer', text: clock(secondsLeft(t)) });
    if (!other && t.step === o.at) {
      return h('div', { class: 'cook-row is-here' }, timerIcon(), left,
        h('button', { type: 'button', onclick: () => addMinutes(t.id, 1) }, '+1 min'),
        h('button', { type: 'button', onclick: () => stopTimer(t.id) }, 'Stop'));
    }
    const what = cookSteps((other || o.r).steps)[t.step]?.text || '';
    return h('button', { type: 'button', class: 'cook-row', onclick: () => { if (other) view(t.recipeId); move(t.step); } },
      h('span', {}, h('b', { text: `Step ${t.step + 1}` }), ` ${other ? other.title : what}`), left);
  });
}

function drawSheet({ r, c, steps, at, factor }) {
  const now = new Set(steps[at] ? usesFor(steps[at].text, r.ingredients) : []);
  const servings = c.servings || r.servings;
  $('cook-serves').textContent = servings ? `Serves ${servings}` : '';
  $('cook-sheet-close').textContent = `Back to step ${at + 1}`;
  clear($('cook-list')).append(...r.ingredients.map((line, i) => {
    if (isHeading(line)) return h('li', { class: 'cook-part', text: line.replace(/:\s*$/, '') });
    const key = `${i}:${line}`;
    const row = h('button', { type: 'button', 'aria-pressed': String(c.ticked.includes(key)), onclick: () => {
      tickIngredient(r.id, key);
      row.setAttribute('aria-pressed', String(cookingOf(r.id).ticked.includes(key)));
    } }, amountRow(line, factor), now.has(i) ? h('small', { text: 'This step' }) : null);
    return h('li', {}, row);
  }));
}

// Says so when part of the step is out of sight, so an ingredient isn't missed. Later steps, and the
// optional "Set a timer", don't count.
function hintMore() {
  const body = $('cook-body');
  const hint = body.querySelector('.cook-more');
  if (!hint) return;
  const parts = $$('.cook-text, .cook-uses li, .cook-times:not(.is-extra)', body);
  const end = parts.length ? Math.max(...parts.map((x) => x.getBoundingClientRect().bottom)) : 0;
  hint.hidden = end <= body.getBoundingClientRect().bottom + 2;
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
  $('cook-layout').textContent = all ? 'One step' : 'All steps';
  $('cook-layout').hidden = done;
  $('cook-foot').hidden = done;
  $('cook-prev').disabled = at === 0;
  $('cook-next').textContent = at === steps.length - 1 ? 'Finish' : 'Next';
  $('cook-up').textContent = all || !steps[at + 1] ? '' : `Next: ${steps[at + 1].text}`;
  clear($('cook-timers')).append(...timerRows(o));

  // With few steps each piece of the bar can be tapped. More than that and they're too small to hit.
  clear($('cook-bar')).append(...steps.map((s, i) => {
    const cls = i === at ? 'is-now' : i < at ? 'is-past' : '';
    return steps.length <= 8 ? h('button', { type: 'button', class: cls, 'aria-label': `Go to step ${i + 1}`, onclick: () => move(i) }) : h('i', { class: cls });
  }));

  const waiting = done && waitingOn(r) > 0;
  const key = `${r.id}:${at}:${all}:${waiting}`;
  const kept = key === shown ? body.scrollTop : 0;
  body.classList.toggle('is-done', done);
  clear(body).append(...(done ? finished(o) : [...(all ? allSteps(o) : oneStep(o)), moreHint()]));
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

// ---------- Ingredients ----------

const behind = () => [$('cook-head'), $('cook-bar'), $('cook-timers'), $('cook-body'), $('cook-foot')];

function openSheet(e) {
  e.stopPropagation(); // or the page would close it again
  const o = open();
  if (!o) return;
  drawSheet(o);
  $('cook-body').scrollTop = $$('.cook-lit', $('cook-body'))[0]?.offsetTop || 0; // the step stays readable above the list
  behind().forEach((x) => { x.inert = true; });
  $('cook-sheet').hidden = false;
  const page = $('cook-page').getBoundingClientRect();
  const room = page.bottom - $$('.cook-text', $('cook-body'))[0].getBoundingClientRect().bottom - 14;
  $('cook-sheet').style.maxHeight = `${Math.round(Math.max(page.height * 0.45, Math.min(page.height * 0.72, room)))}px`; // a very long step is covered in part
  $('cook-list').scrollTop = 0;
  $('cook-sheet-title').focus({ preventScroll: true });
}

function closeSheet() {
  const sheet = [$('cook-sheet'), $('time-sheet')].find((x) => !x.hidden);
  if (!sheet) return;
  sheet.hidden = true;
  behind().forEach((x) => { x.inert = false; });
  $('cook-open').focus({ preventScroll: true });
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
  $('cook-prev').addEventListener('click', () => { const o = open(); if (o) move(o.at - 1); });
  $('cook-next').addEventListener('click', () => { const o = open(); if (o) move(o.at + 1); });
  $('cook-open').addEventListener('click', openSheet);
  $('cook-body').addEventListener('scroll', hintMore, { passive: true });
  addEventListener('resize', hintMore);
  $('cook-sheet-close').addEventListener('click', closeSheet);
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
  initAwake((on) => { $('cook-awake').textContent = on ? 'Screen stays on' : 'Screen may lock'; });

  subscribe((s, patch) => {
    if ('route' in patch) { closeSheet(); shown = ''; }
    if (['route', 'viewing', 'recipes', 'cooking', 'cookLayout', 'loading'].some((k) => k in patch)) render();
  });
}
