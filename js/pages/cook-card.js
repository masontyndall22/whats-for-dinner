// APP FILE: the ingredients card in the cooking view. It's as tall as what it shows, in three sizes: folded
// away behind the buttons, this step's ingredients, or all of them. The Ingredients button between back and Next
// opens and closes it. Tap a name to switch, or drag its top edge (or that button).
//
// Every ingredient is always in the list. The ones this step doesn't use are closed to no height, so going from
// "For this step" to "All ingredients" opens them where they belong and the card grows by just that much.
import { $, $$, h, clear } from '../dom.js';
import { scaleLine, isHeading } from '../grocery.js';
import { usesFor, splitAmount } from '../cook.js';
import { cookingOf, tickIngredient } from '../cook-state.js';

const LEAST = 132; // px: three rows, even beside a very long step
const TEXT = 104;  // px of the step that always stays in sight above the full list
const BAR = 52;    // px: the names along its top, as in styles.css
const TUCK = 16;   // px: how far it reaches behind the buttons' rounded corners

let mode = 'fold'; // 'fold', 'step' or 'all'. Each recipe starts folded, to keep the page calm.
let uses = new Set();
let built = '';    // which recipe and servings the rows are for
let place = '';    // which step they were last laid out for
let recipe = null; // whose card it is

const list = () => $('card-list');
const rows = () => [...list().children];
const inner = (row) => row.firstElementChild.offsetHeight;
const sideways = () => matchMedia('(orientation: landscape) and (max-height: 500px)').matches;
// A step that names no ingredients has nothing to show, so its card folds by itself.
const now = () => (mode === 'step' && !uses.size ? 'fold' : mode);

export function amountRow(line, factor) {
  const [amount, name] = splitAmount(scaleLine(line, factor));
  return [amount ? h('b', { text: amount }) : null, h('span', { text: name })];
}

function build({ r, c, factor }) {
  const servings = c.servings || r.servings;
  const row = (i, what) => h('li', { 'data-i': i }, what);
  clear(list()).append(...r.ingredients.map((line, i) => {
    if (isHeading(line)) return row(i, h('p', { class: 'card-part', text: line.replace(/:\s*$/, '') }));
    const key = `${i}:${line}`;
    const b = h('button', { type: 'button', 'aria-pressed': String(c.ticked.includes(key)), onclick: () => {
      tickIngredient(r.id, key);
      b.setAttribute('aria-pressed', String(cookingOf(r.id).ticked.includes(key)));
    } }, amountRow(line, factor));
    return row(i, b);
  }), servings ? row(-1, h('p', { class: 'card-serves', text: `Serves ${servings}` })) : '');
}

// What's showing above the buttons right now, even halfway through a move.
const seen = () => $('cook-card').offsetHeight + parseFloat(getComputedStyle($('cook-card')).marginBottom);

// How much of the card shows at each size. The step's text comes first: the card takes what's left.
function sizes() {
  const body = $('cook-body');
  const each = rows().map((x) => ({ px: inner(x), used: uses.has(Number(x.dataset.i)) }));
  const step = each.reduce((sum, x) => sum + (x.used ? x.px : 0), 0);
  const all = each.reduce((sum, x) => sum + x.px, 0);
  const pad = 12; // under the last row
  let room;
  let text = 0;
  if (sideways()) room = $('cook-page').clientHeight - $('cook-head').offsetHeight - $('cook-timers').offsetHeight - $('cook-foot').offsetHeight - $('card-top').offsetHeight - 16;
  else {
    room = body.offsetHeight + seen() - BAR; // the two share this, whatever the card is doing
    const last = $$('.cook-lit, .cook-text, .cook-times', body).reduce((end, x) => Math.max(end, x.offsetTop + x.offsetHeight), 0);
    const first = body.querySelector('.cook-lit')?.offsetTop || 0;
    text = last - first + 14;
  }
  const small = step && Math.min(step + pad, Math.max(room - text, Math.min(LEAST, room / 2)));
  const full = Math.max(small, Math.min(all + pad, room - (sideways() ? 0 : TEXT)));
  return { fold: 0, step: BAR + Math.round(small), all: BAR + Math.round(full) };
}

// Shows this much of the card. shown: how far open the other ingredients are, 0 to 1.
function pose(height, shown) {
  list().style.height = `${Math.max(0, height - BAR)}px`;
  $('cook-card').style.marginBottom = `${Math.min(BAR, height) - BAR - TUCK}px`;
  for (const x of rows()) {
    const part = uses.has(Number(x.dataset.i)) ? 1 : shown;
    x.style.height = `${inner(x) * part}px`;
    x.style.opacity = part;
    x.inert = part < 1 || height <= BAR;
  }
}

function fade() { const l = list(); l.classList.toggle('is-more', l.scrollHeight - l.clientHeight - l.scrollTop > 6); }

function settle(still) {
  const card = $('cook-card');
  const at = now();
  card.classList.toggle('is-still', Boolean(still));
  pose(sizes()[at], at === 'all' || !uses.size ? 1 : 0);
  if (still) { void card.offsetHeight; card.classList.remove('is-still'); } // reading it makes the jump happen before motion is back on
  card.dataset.size = at;
  $('card-step').hidden = !uses.size;
  $('card-step').setAttribute('aria-pressed', String(at === 'step'));
  $('card-all').setAttribute('aria-pressed', String(at === 'all'));
  $('card-fold').setAttribute('aria-expanded', String(at !== 'fold'));
  if (at !== 'all') list().scrollTop = 0;
  fade();
}

function size(to) { mode = to; settle(); }

// o: what's being cooked (js/pages/cook.js), or null when every step is done.
export function drawCard(o) {
  const card = $('cook-card');
  card.hidden = !o || !o.r.ingredients.length;
  $('card-fold').hidden = card.hidden;
  if (card.hidden) { place = ''; recipe = null; return; }
  const key = `${o.r.id}:${o.factor}:${o.c.servings}:${o.r.ingredients.join('\n')}`;
  const fresh = key !== built;
  if (fresh) { build(o); built = key; }
  const spot = `${o.r.id}:${o.at}`;
  if (o.r.id !== recipe) { mode = 'fold'; recipe = o.r.id; }
  if (spot !== place && mode === 'all') mode = 'step';
  uses = new Set(usesFor(o.steps[o.at].text, o.r.ingredients));
  settle(fresh || !place);
  place = spot;
}

// ---------- Dragging the top edge ----------

function drag(top) {
  let from = null;
  let dragged = false;
  top.addEventListener('pointerdown', (e) => {
    dragged = false;
    if ((e.button ?? 0) !== 0) return;
    from = { y: e.clientY, last: e.clientY, t: e.timeStamp, speed: 0, height: seen(), sizes: sizes(), moved: false };
  });
  top.addEventListener('pointermove', (e) => {
    if (!from) return;
    if (!from.moved) {
      if (Math.abs(e.clientY - from.y) < 7) return;
      from.moved = true;
      dragged = true;
      top.setPointerCapture(e.pointerId);
      $('cook-card').classList.add('is-still');
      if (now() === 'fold') $('cook-card').dataset.size = 'step'; // in sight as soon as it lifts
    }
    const { fold, step, all } = from.sizes;
    from.speed = (from.last - e.clientY) / Math.max(1, e.timeStamp - from.t); // up is more
    from.last = e.clientY;
    from.t = e.timeStamp;
    const height = Math.max(fold, Math.min(all, from.height + from.y - e.clientY));
    pose(height, !uses.size ? 1 : all > step ? Math.max(0, (height - step) / (all - step)) : Number(now() === 'all'));
    from.now = height;
  });
  const end = (e) => {
    if (!from) return;
    const { moved, speed, sizes: to, now: height, t } = from;
    from = null;
    if (!moved) return;
    $('cook-card').classList.remove('is-still');
    const stops = (uses.size ? ['fold', 'step', 'all'] : ['fold', 'all']);
    const near = stops.reduce((a, b) => (Math.abs(to[b] - height) < Math.abs(to[a] - height) ? b : a));
    const flick = e.type === 'pointerup' && e.timeStamp - t < 80 && Math.abs(speed) > 0.35;
    const on = speed > 0 ? stops.find((s) => to[s] > height) : stops.findLast((s) => to[s] < height);
    // Sideways, the two lists can be the same height: then stay on the one that was open.
    size((flick && on) || (to[near] === to[mode] ? mode : near));
  };
  top.addEventListener('pointerup', end);
  top.addEventListener('pointercancel', end);
  // Letting go over a button must not also count as tapping it.
  top.addEventListener('click', (e) => { if (dragged && e.detail) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
}

// onSettled: called when the card stops moving, as the step has more or less room then.
export function initCard(onSettled) {
  $('card-step').addEventListener('click', () => size('step'));
  $('card-all').addEventListener('click', () => size('all'));
  $('card-fold').addEventListener('click', () => size(now() !== 'fold' ? 'fold' : uses.size ? 'step' : 'all'));
  list().addEventListener('scroll', fade, { passive: true });
  list().addEventListener('transitionend', (e) => { if (e.target === list()) { fade(); onSettled(); } });
  addEventListener('resize', () => { if (!$('cook-card').hidden && place) settle(true); });
  document.fonts?.ready.then(() => { if (!$('cook-card').hidden && place) settle(true); });
  drag($('card-top'));
  drag($('card-fold'));
}
