// APP FILE: runs the cooking timers, and shows the "Time's up" panel on whatever page is open.
// The panel stays until it's answered. If two timers end together, they take turns.
import { $, $$ } from '../dom.js';
import { get, subscribe } from '../store.js';
import { recipeById, view } from '../state.js';
import { cookSteps, clock, timeName } from '../cook.js';
import { cookingOf, timers, goToStep, stopTimer, addMinutes, markRung, secondsLeft } from '../cook-state.js';
import { keepAwake, unlockSound, ring, hush } from '../awake.js';
import { go } from '../nav.js';

const GUARD = 500;            // ms: a tap already on its way to Next must not answer a panel that just slid over it
const WAIT = 10 * 60_000;     // ms the screen is kept on for an unanswered alert

let current = null;           // the timer id on the panel
let openedAt = 0;
let before = null;            // what had the focus

const isUp = (t) => t.rung && !secondsLeft(t);

function ago(t) {
  const mins = Math.floor((Date.now() - t.ends) / 60_000);
  return mins < 1 ? 'Just now' : `${timeName(mins * 60)} ago`;
}

function show() {
  const up = timers().filter(isUp).sort((a, b) => a.ends - b.ends);
  const t = up.find((x) => x.id === current) || up[0];
  const panel = $('timer-alert');
  if (!t) {
    if (panel.hidden) return;
    const hadFocus = panel.contains(document.activeElement);
    panel.hidden = true;
    current = null;
    if (hadFocus && before?.isConnected && !/^(INPUT|TEXTAREA|SELECT)$/.test(before.tagName)) before.focus({ preventScroll: true }); // a text box would bring the keyboard back
    before = null;
    return;
  }

  const { route, viewing } = get();
  const r = recipeById(t.recipeId);
  const cooking = route === 'cook' && viewing === t.recipeId;
  const step = `Step ${t.step + 1}`;
  $('timer-where').textContent = r && !cooking ? `${step}, ${r.title}` : step;
  $('timer-text').textContent = (r && cookSteps(r.steps)[t.step]?.text) || '';
  $('timer-ago').textContent = ago(t);
  $('timer-more').textContent = up.length > 1 ? `${up.length - 1} more timer${up.length > 2 ? 's' : ''} after this` : '';
  $('timer-go').textContent = `Go to step ${t.step + 1}`;
  $('timer-go').hidden = !r || (cooking && cookingOf(t.recipeId)?.step === t.step);

  if (t.id === current) return;
  current = t.id;
  openedAt = Date.now();
  if (panel.hidden) before = document.activeElement;
  panel.hidden = false;
  $('timer-title').focus({ preventScroll: true }); // reads it out, and puts the keyboard away so it can't hide the panel
}

// The screen stays on while a timer counts, and for a while after it ends, so the alert is seen and heard.
function stayOn() {
  const waiting = timers().some((t) => Date.now() - t.ends < WAIT);
  document.body.classList.toggle('is-timing', waiting); // js/update.js waits for this
  keepAwake(get().route === 'cook' || waiting);
}

function tick() {
  for (const t of timers()) $$(`[data-timer="${t.id}"]`).forEach((x) => { x.textContent = clock(secondsLeft(t)); });
  stayOn();
  const ended = timers().filter((t) => !t.rung && !secondsLeft(t));
  if (ended.length && document.visibilityState === 'visible') {
    ring();
    $('timer-alert').classList.add('is-ringing');
    markRung(ended.map((t) => t.id)); // saves, which shows the panel
  } else if (current) show(); // "3 min ago"
}

const answer = (act) => () => {
  const t = timers().find((x) => x.id === current);
  if (t && Date.now() - openedAt >= GUARD) act(t);
};

export function initTimerAlert() {
  $('timer-one').addEventListener('click', answer((t) => addMinutes(t.id, 1)));
  $('timer-five').addEventListener('click', answer((t) => addMinutes(t.id, 5)));
  $('timer-done').addEventListener('click', answer((t) => stopTimer(t.id)));
  $('timer-go').addEventListener('click', answer((t) => { view(t.recipeId); goToStep(t.recipeId, t.step); stopTimer(t.id); go('cook'); }));
  document.addEventListener('pointerdown', () => {
    hush();
    $('timer-alert').classList.remove('is-ringing');
    if (timers().length) unlockSound();
  });
  subscribe((s, patch) => {
    if ('route' in patch || 'cooking' in patch) stayOn();
    if (['route', 'viewing', 'recipes', 'cooking'].some((k) => k in patch)) show();
  });
  stayOn();
  show();
  setInterval(() => { if (timers().length) tick(); }, 500);
}
