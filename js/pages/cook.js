// APP FILE: the cooking view (#cook, no tab), opened with Start cooking on a recipe.
// Two layouts share everything here: one step at a time, or every step with the current one lit.
import { $, $$, h, clear, toast } from '../dom.js';
import { get, subscribe } from '../store.js';
import { recipeById, view, factorOf } from '../state.js';
import { scaleLine, isHeading } from '../grocery.js';
import { cookSteps, timesIn, timeName, clock, usesFor, splitAmount } from '../cook.js';
import { cookingOf, timers, goToStep, tickIngredient, finishCooking, setCookLayout, startTimer, stopTimer, addMinute, markRung, secondsLeft } from '../cook-state.js';
import { initAwake, keepAwake, unlockSound, ring, hush } from '../awake.js';
import { photo, rateBox } from '../ui.js';
import { go } from '../nav.js';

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

// What a step needs: its ingredients, and a timer for each time it mentions.
function stepExtras({ r, factor }, step, i) {
  const uses = usesFor(step.text, r.ingredients);
  const running = timers().filter((t) => t.recipeId === r.id && t.step === i);
  const times = timesIn(step.text).filter((secs) => !running.some((t) => t.secs === secs));
  return [
    uses.length ? h('div', { class: 'cook-uses' }, h('p', { class: 'sub', text: 'In this step' }),
      h('ul', {}, uses.map((k) => h('li', {}, amountRow(r.ingredients[k], factor))))) : null,
    ...running.map((t) => h('div', { class: 'cook-timer' },
      h('strong', { 'data-timer': t.id, role: 'timer', text: clock(secondsLeft(t)) }),
      h('button', { type: 'button', class: 'btn-ghost', onclick: () => addMinute(t.id) }, '+1 min'),
      h('button', { type: 'button', class: 'btn-ghost', onclick: () => stopTimer(t.id) }, 'Stop'))),
    times.length ? h('div', { class: 'cook-times' }, times.map((secs) => h('button', {
      type: 'button', class: 'btn-ghost', onclick: () => { unlockSound(); startTimer(r.id, i, secs); },
    }, timerIcon(), `Start ${timeName(secs)} timer`))) : null,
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

function finished({ r, steps }) {
  return [
    h('div', { class: 'hero-wrap' }, photo(r, 'hero', true), h('div', { class: 'hero-text' }, h('h2', { text: 'Dinner’s ready' }))),
    h('h2', { class: 'cook-how', text: 'How was it?' }),
    rateBox(r),
    h('div', { class: 'cook-end' },
      h('button', { type: 'button', class: 'btn-primary', onclick: () => { go('recipe'); finishCooking(r.id); } }, 'Done'),
      h('button', { type: 'button', class: 'btn-quiet', onclick: () => move(steps.length - 1) }, 'Back to the last step')),
  ];
}

// Timers for other steps, or for another recipe on the go, stay in sight above the buttons.
function otherTimers(o) {
  return timers().filter((t) => t.recipeId !== o.r.id || t.step !== o.at).map((t) => {
    const other = t.recipeId !== o.r.id && recipeById(t.recipeId);
    return h('button', { type: 'button', class: `cook-other${secondsLeft(t) ? '' : ' is-up'}`, onclick: () => { if (other) view(t.recipeId); move(t.step); } },
      h('span', { text: other ? other.title : `Step ${t.step + 1} timer` }), h('strong', { 'data-timer': t.id, text: clock(secondsLeft(t)) }));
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
  clear($('cook-timers')).append(...otherTimers(o));

  // With few steps each piece of the bar can be tapped. More than that and they're too small to hit.
  clear($('cook-bar')).append(...steps.map((s, i) => {
    const cls = i === at ? 'is-now' : i < at ? 'is-past' : '';
    return steps.length <= 8 ? h('button', { type: 'button', class: cls, 'aria-label': `Go to step ${i + 1}`, onclick: () => move(i) }) : h('i', { class: cls });
  }));

  const key = `${r.id}:${at}:${all}`;
  const kept = key === shown ? body.scrollTop : 0;
  body.classList.toggle('is-done', done);
  clear(body).append(...(done ? finished(o) : all ? allSteps(o) : oneStep(o)));
  if (key === shown) body.scrollTop = kept;
  else {
    const lit = body.querySelector('.cook-lit');
    body.scrollTop = lit ? lit.offsetTop - 64 : 0; // the step before stays in sight
    $('cook-say').textContent = done ? 'Dinner’s ready' : `Step ${at + 1} of ${steps.length}. ${steps[at].text}`;
  }
  shown = key;
}

function move(step) {
  closeSheet();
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

// ---------- Timers ----------

function tick() {
  for (const t of timers()) $$(`[data-timer="${t.id}"]`).forEach((x) => { x.textContent = clock(secondsLeft(t)); });
  const up = timers().filter((t) => !t.rung && !secondsLeft(t));
  if (!up.length || document.visibilityState !== 'visible') return;
  markRung(up.map((t) => t.id));
  ring();
  const r = recipeById(up[0].recipeId);
  toast(`Time’s up: ${r ? `${r.title}, ` : ''}step ${up[0].step + 1}`, 6000);
}

// The screen stays on while cooking, and anywhere in the app while a timer is counting, so it can be heard.
function stayOn() {
  const counting = timers().some((t) => !t.rung);
  document.body.classList.toggle('is-timing', counting); // js/update.js waits for this
  keepAwake(get().route === 'cook' || counting);
}

export function initCook() {
  $('cook-close').addEventListener('click', () => go('recipe'));
  $('cook-layout').addEventListener('click', () => setCookLayout(get().cookLayout === 'all' ? 'one' : 'all'));
  $('cook-prev').addEventListener('click', () => { const o = open(); if (o) move(o.at - 1); });
  $('cook-next').addEventListener('click', () => { const o = open(); if (o) move(o.at + 1); });
  $('cook-open').addEventListener('click', openSheet);
  $('cook-sheet-close').addEventListener('click', closeSheet);
  $('cook-page').addEventListener('click', (e) => { if (!$('cook-sheet').contains(e.target)) closeSheet(); }); // tapping the step above it
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  document.addEventListener('pointerdown', () => { hush(); if (timers().length) unlockSound(); });
  initAwake((on) => { $('cook-awake').textContent = on ? 'Screen stays on' : 'Screen may lock'; });

  subscribe((s, patch) => {
    if ('route' in patch) { closeSheet(); shown = ''; }
    if ('route' in patch || 'cooking' in patch) stayOn();
    if (['route', 'viewing', 'recipes', 'cooking', 'cookLayout', 'loading'].some((k) => k in patch)) render();
  });
  stayOn();
  setInterval(() => { if (timers().length) tick(); }, 500);
}
