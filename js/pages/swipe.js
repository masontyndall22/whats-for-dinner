// APP FILE: the full-screen deck, opened from This week. Drag a card or use the buttons: right = yes, left = no, up = super like.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { deck, swipe, superLeft, recipeById, addToWeek, showMore } from '../state.js';
import { photo, run, showError, facts as factsText, fork, lockedNote } from '../ui.js';
import { plural } from '../format.js';
import { go } from '../nav.js';
import { showNameField } from './settings.js';

const FAR = 95; // how far a drag must go to count, in pixels
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let shown = null;    // recipe id on the top card
let dragging = false;
let history = [];    // ids swiped since opening the app, for Undo

// ---------- Cards ----------

function card(r, top) {
  const facts = h('div', { class: 'card-facts', hidden: true },
    h('h2', { text: r.title }), h('ul', {}, r.ingredients.map((i) => h('li', { text: i }))));
  const el = h('article', { class: `swipe-card${top ? ' is-top' : ''}`, 'aria-hidden': top ? null : 'true' },
    photo(r, 'card-photo', true),
    h('div', { class: 'card-text' },
      r.carry ? h('p', { class: 'why', text: 'You both liked this last week' }) : !r.seen ? h('p', { class: 'why', text: 'New recipe' }) : null,
      h('h2', { text: r.title }), h('p', { text: factsText(r) })),
    facts,
    h('b', { class: 'stamp yes', text: 'Sounds good' }), h('b', { class: 'stamp no', text: 'Not this week' }), h('b', { class: 'stamp super', text: 'Super like' }));
  if (top) {
    el.append(h('button', { type: 'button', class: 'card-info', 'aria-expanded': 'false', onclick: (e) => flip(facts, e.currentTarget) }, 'Ingredients'),
      undoButton('card-undo'));
    drag(el);
  }
  return el;
}

function undoButton(cls, text) {
  const btn = h('button', { type: 'button', class: cls, 'aria-label': 'Undo last swipe', disabled: !history.length, onclick: undo });
  if (text) btn.textContent = text;
  else btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6L5 10l4 4M5 10h9a5 5 0 0 1 0 10h-3"/></svg>';
  return btn;
}

function flip(facts, btn) {
  facts.hidden = !facts.hidden;
  btn.textContent = facts.hidden ? 'Ingredients' : 'Photo';
  btn.setAttribute('aria-expanded', String(!facts.hidden));
}

// Which way a drag is leaning: 1 yes, 0 no, 2 super like.
function lean(x, y) {
  if (-y > Math.abs(x) && superLeft() > 0) return 2;
  return x > 0 ? 1 : 0;
}
const STAMP = { 0: '.no', 1: '.yes', 2: '.super' };
function pose(el, x, y) {
  el.style.transform = x || y ? `translate(${x}px, ${y}px) rotate(${x / 22}deg)` : '';
  const way = lean(x, y);
  const strength = Math.min(1, Math.max(Math.abs(x), way === 2 ? -y : 0) / FAR);
  for (const [k, cls] of Object.entries(STAMP)) el.querySelector(cls).style.opacity = Number(k) === way ? strength : 0;
}

function drag(el) {
  let from = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, .card-facts') || (e.button ?? 0) !== 0) return;
    from = { x: e.clientX, y: e.clientY };
    dragging = true;
    el.setPointerCapture(e.pointerId);
    el.classList.add('is-held');
  });
  el.addEventListener('pointermove', (e) => { if (from) pose(el, e.clientX - from.x, Math.min(40, e.clientY - from.y)); });
  const end = (e) => {
    if (!from) return;
    const x = e.clientX - from.x;
    const y = e.clientY - from.y;
    from = null;
    dragging = false;
    el.classList.remove('is-held');
    const way = lean(x, y);
    if (e.type === 'pointerup' && (way === 2 ? -y : Math.abs(x)) > FAR) { decide(way); return; }
    pose(el, 0, 0);
    if (e.type === 'pointerup' && Math.hypot(x, y) < 8) el.querySelector('.card-info').click(); // a tap
    else render();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

// ---------- Voting ----------

async function decide(vote) {
  const id = shown;
  if (!id) return;
  const el = $('swipe-deck').querySelector('.is-top');
  shown = null; // ignore more taps until the next card is up
  if (el && !calm()) {
    el.classList.add('is-leaving');
    pose(el, vote === 2 ? 0 : (vote ? 1 : -1) * innerWidth * 1.2, vote === 2 ? -innerHeight : 40);
    await new Promise((r) => { setTimeout(r, 190); });
  }
  history.push(id);
  try {
    const match = await swipe(id, vote);
    if (match) celebrate(match);
  } catch (err) {
    history = history.filter((x) => x !== id);
    showError(err);
  }
}

async function undo() {
  const id = history.pop();
  if (!id) return;
  render();
  try { await swipe(id, null); } catch (err) { showError(err); }
}

let lastFocus = null;
function closeMatch() { $('match').hidden = true; lastFocus?.focus?.({ preventScroll: true }); }
function celebrate({ recipeId, added, bumped }) {
  const r = recipeById(recipeId);
  if (!r) return;
  const out = recipeById(bumped)?.title;
  const { plan, swipe: s } = get();
  const set = added && !out && plan.length >= s.limit; // this one filled the week
  const keep = h('button', { type: 'button', class: set ? 'btn-link' : 'btn-primary', onclick: closeMatch }, 'Keep swiping');
  const week = h('button', { type: 'button', class: set ? 'btn-primary' : 'btn-link', onclick: () => { closeMatch(); go('week'); } }, 'See this week');
  const first = set ? week : keep;
  lastFocus = document.activeElement;
  clear($('match')).append(photo(r, 'match-photo', true), h('div', { class: 'match-text' },
    h('p', { text: 'You both want this' }), h('h2', { id: 'match-title', text: r.title }),
    h('p', { class: 'match-note', text: !added ? 'Your week is full, so it’s saved as a backup.' : out ? `It’s on the menu. ${out} is now a backup.` : set ? `That’s ${plural(plan.length, 'dinner')}. Your week is set.` : 'It’s on this week’s menu.' }),
    first, set ? keep : week));
  $('match').hidden = false;
  first.focus({ preventScroll: true });
}

// ---------- Page ----------

function finished() {
  const { swipe: s, plan, recipes } = get();
  const picks = s.together.map(recipeById).filter(Boolean);
  if (!recipes.length) return [h('h2', { text: 'Nothing to swipe yet' }), h('p', { text: 'Save a few recipes and they’ll show up here.' }), h('button', { type: 'button', class: 'btn-ghost', onclick: () => go('recipes') }, 'Go to recipes')];
  if (picks.length) {
    return [h('h2', { text: 'Settle the rest together' }), h('p', { text: 'You’ve both finished, and one of you liked each of these.' }),
      h('ul', { class: 'mini-list' }, picks.map((r) => h('li', {}, photo(r, 'thumb'), h('b', { text: r.title }),
        h('button', { type: 'button', class: 'btn-ghost', 'aria-label': `Add ${r.title} to this week`, onclick: (e) => run(e.currentTarget, () => addToWeek(r.id), 'On this week’s menu') }, 'Add'))))];
  }
  const set = plan.length >= s.limit;
  const more = s.more > 0 && !set ? h('button', { type: 'button', class: 'btn-primary', onclick: (e) => run(e.currentTarget, showMore) }, 'Show more recipes') : null;
  return [...(set ? [fork()] : []), h('h2', { text: set ? 'Your week is set' : more ? 'That’s this week’s deck' : 'That’s the whole deck' }),
    h('p', { text: set ? `${plural(plan.length, 'dinner')} on the menu.` : s.allDone ? 'You’ve both finished. Look through more, or pick some by hand.' : 'Matches will come in as the other person swipes.' }),
    ...(more ? [more] : []),
    h('button', { type: 'button', class: 'btn-ghost', onclick: () => go('week') }, 'See this week'),
    ...(history.length ? [undoButton('btn-link', 'Undo last swipe')] : [])];
}

// The week across the top: a photo for each dinner picked, a dashed box for each still open.
function renderSlots(plan, limit, locked) {
  const box = clear($('swipe-slots'));
  box.hidden = locked;
  const label = plan.length >= limit ? `${plural(plan.length, 'dinner')} picked` : `${plan.length} of ${plural(limit, 'dinner')} picked`;
  box.setAttribute('aria-label', label);
  const total = Math.max(limit, plan.length);
  if (total > 5) { box.textContent = label; return; } // too many to show as photos
  box.append(...plan.map((p) => recipeById(p.recipeId)).filter(Boolean).map((r) => photo(r, 'thumb', true)),
    ...Array.from({ length: total - plan.length }, () => h('i')));
}

function render() {
  if (dragging) return;
  const { name, plan, swipe: s, loading, locked } = get();
  renderSlots(plan, s.limit, locked);

  const cards = name ? deck() : [];
  const top = cards[0];
  $('swipe-buttons').hidden = locked || !name || !top;
  for (const b of ['swipe-no', 'swipe-yes']) $(b).disabled = !top;
  $('swipe-super').disabled = !top || superLeft() < 1;
  $('swipe-super').setAttribute('aria-label', superLeft() < 1 ? 'Super like, used this week' : 'Super like');

  const box = $('swipe-deck');
  if (top && top.id === shown && box.dataset.next === String(cards[1]?.id)) return; // same cards: keep them still
  shown = top?.id || null;
  box.dataset.next = String(cards[1]?.id);
  clear(box);
  if (locked) box.append(h('div', { class: 'deck-empty' }, lockedNote()));
  else if (!name) {
    box.append(h('div', { class: 'deck-empty' }, h('h2', { text: 'Who’s swiping?' }), h('p', { text: 'Enter your name so the app can tell you two apart.' }),
      h('button', { type: 'button', class: 'btn-primary', onclick: showNameField }, 'Enter your name')));
  } else if (top) {
    if (cards[1]) box.append(card(cards[1], false));
    box.append(card(top, true));
  } else if (!loading) box.append(h('div', { class: 'deck-empty' }, finished()));
}

export function initSwipe() {
  $('swipe-no').addEventListener('click', () => decide(0));
  $('swipe-yes').addEventListener('click', () => decide(1));
  $('swipe-super').addEventListener('click', () => decide(2));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('match').hidden) closeMatch(); });
  subscribe((s, patch) => { if (['recipes', 'plan', 'swipe', 'name', 'loading', 'locked'].some((k) => k in patch)) render(); });
  render();
}
