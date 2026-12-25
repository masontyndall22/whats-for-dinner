// APP FILE: the cooking view (#cook, no tab), opened with Start cooking on a recipe.
// A timer that has ended is shown by js/pages/timer-alert.js, not here.
// Two layouts share everything here: one step at a time, or every step with the current one lit.
import { $, $$, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { recipeById, view, factorOf } from '../state.js';
import { scaleLine, isHeading } from '../grocery.js';
import { cookSteps, timesIn, timeName, clock, usesFor, splitAmount } from '../cook.js';
import { cookingOf, timers, goToStep, tickIngredient, finishCooking, setCookLayout, startTimer, stopTimer, addMinutes, secondsLeft } from '../cook-state.js';
import { initAwake, unlockSound } from '../awake.js';
import { photo, rateBox } from '../ui.js';
import { calm } from '../motion.js';
import { go } from '../nav.js';

let setting = '';  // the step whose "Set a timer" is open
let minutes = 10;  // the last time picked there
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

// A step that gives no time ("bake until golden") lets you pick one.
function ownTime(r, i) {
  const key = `${r.id}:${i}`;
  if (setting !== key) return h('div', { class: 'cook-own' }, h('button', { type: 'button', class: 'btn-quiet', onclick: () => { setting = key; render(); $$('.cook-set button:last-child', $('cook-body'))[0]?.focus({ preventScroll: true }); } }, timerIcon(), 'Set a timer'));
  const label = h('strong', { 'aria-live': 'polite' });
  const less = h('button', { type: 'button', class: 'btn-ghost', 'aria-label': 'Less time', onclick: () => pick(-1) }, '−');
  const more = h('button', { type: 'button', class: 'btn-ghost', 'aria-label': 'More time', onclick: () => pick(1) }, '+');
  // Single minutes up to 10, then fives to an hour, then quarter hours.
  const pick = (way) => {
    const size = (m) => (m < 10 ? 1 : m < 60 ? 5 : 15);
    minutes = Math.min(720, Math.max(1, minutes + way * size(way < 0 ? minutes - 1 : minutes)));
    draw();
  };
  const draw = () => { label.textContent = timeName(minutes * 60); less.disabled = minutes === 1; more.disabled = minutes === 720; };
  draw();
  return h('div', { class: 'cook-set' }, less, label, more,
    h('button', { type: 'button', class: 'btn-ghost', onclick: () => { setting = ''; unlockSound(); startTimer(r.id, i, minutes * 60); } }, 'Start'));
}

// What a step needs: its ingredients, and a timer for each time it mentions.
function stepExtras({ r, factor }, step, i) {
  const uses = usesFor(step.text, r.ingredients);
  const running = timers().filter((t) => t.recipeId === r.id && t.step === i && secondsLeft(t));
  const times = timesIn(step.text).filter((secs) => !running.some((t) => t.secs === secs));
  return [
    uses.length ? h('div', { class: 'cook-uses' }, h('p', { class: 'sub', text: 'In this step' }),
      h('ul', {}, uses.map((k) => h('li', {}, amountRow(r.ingredients[k], factor))))) : null,
    ...running.map((t) => h('div', { class: 'cook-timer' },
      h('strong', { 'data-timer': t.id, role: 'timer', text: clock(secondsLeft(t)) }),
      h('button', { type: 'button', class: 'btn-ghost', onclick: () => addMinutes(t.id, 1) }, '+1 min'),
      h('button', { type: 'button', class: 'btn-ghost', onclick: () => stopTimer(t.id) }, 'Stop'))),
    times.length ? h('div', { class: 'cook-times' }, times.map((secs) => h('button', {
      type: 'button', class: 'btn-ghost', onclick: () => { unlockSound(); startTimer(r.id, i, secs); },
    }, timerIcon(), `Start ${timeName(secs)} timer`))) : null,
    !running.length && !timesIn(step.text).length ? ownTime(r, i) : null,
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

// Timers for other steps, or for another recipe on the go, stay in sight above the buttons.
function otherTimers(o) {
  return timers().filter((t) => secondsLeft(t) && (t.recipeId !== o.r.id || t.step !== o.at)).map((t) => {
    const other = t.recipeId !== o.r.id && recipeById(t.recipeId);
    const what = cookSteps((other || o.r).steps)[t.step]?.text || '';
    return h('button', { type: 'button', class: 'cook-other', onclick: () => { if (other) view(t.recipeId); move(t.step); } },
      h('span', {}, h('b', { text: other ? `Step ${t.step + 1}, ${other.title}` : `Step ${t.step + 1}` }), h('small', { text: what })), h('strong', { 'data-timer': t.id, text: clock(secondsLeft(t)) }));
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
  const parts = $$('.cook-text, .cook-uses li, .cook-timer, .cook-times, .cook-set', body);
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
  const others = otherTimers(o);
  $('cook-foot').hidden = done && !others.length; // something may still be in the oven
  $('cook-buttons').hidden = done;
  $('cook-prev').disabled = at === 0;
  $('cook-next').textContent = at === steps.length - 1 ? 'Finish' : 'Next';
  $('cook-up').textContent = all || !steps[at + 1] ? '' : `Next: ${steps[at + 1].text}`;
  clear($('cook-timers')).append(...others);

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
  setting = '';
  const { viewing } = get();
  goToStep(viewing, Math.max(0, step));
}

// ---------- Ingredients ----------

const behind = () => [$('cook-head'), $('cook-bar'), $('cook-body'), $('cook-foot')];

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
  if ($('cook-sheet').hidden) return;
  $('cook-sheet').hidden = true;
  behind().forEach((x) => { x.inert = false; });
  $('cook-open').focus({ preventScroll: true });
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
  $('cook-page').addEventListener('click', (e) => { if (!$('cook-sheet').contains(e.target)) closeSheet(); }); // tapping the step above it
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  initAwake((on) => { $('cook-awake').textContent = on ? 'Screen stays on' : 'Screen may lock'; });

  subscribe((s, patch) => {
    if ('route' in patch) { closeSheet(); shown = ''; }
    if (['route', 'viewing', 'recipes', 'cooking', 'cookLayout', 'loading'].some((k) => k in patch)) render();
  });
}
