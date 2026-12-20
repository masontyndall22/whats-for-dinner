// APP FILE: the Swipe tab. Drag a card or use the buttons: right = yes, left = no, up = super like.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { deck, swipe, superLeft, setLimit, recipeById, addToWeek, showMore } from '../state.js';
import { photo, run, showError, facts as factsText, lockedNote } from '../ui.js';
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
    el.append(h('button', { type: 'button', class: 'card-info', 'aria-expanded': 'false', onclick: (e) => flip(facts, e.currentTarget) }, 'Ingredients'));
    drag(el);
  }
  return el;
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
  lastFocus = document.activeElement;
  clear($('match')).append(photo(r, 'match-photo', true), h('div', { class: 'match-text' },
    h('p', { text: 'You both want this' }), h('h2', { id: 'match-title', text: r.title }),
    h('p', { class: 'match-note', text: !added ? 'Your week is full, so it’s saved as a backup.' : out ? `It’s on the menu. ${out} is now a backup.` : 'It’s on this week’s menu.' }),
    h('button', { type: 'button', class: 'btn-primary', 'data-el': 'match-close', onclick: closeMatch }, 'Keep swiping'),
    h('button', { type: 'button', class: 'btn-link', onclick: () => { closeMatch(); go('week'); } }, 'See this week')));
  $('match').hidden = false;
  $('match-close').focus({ preventScroll: true });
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
  return [h('h2', { text: set ? 'Your week is set' : more ? 'That’s this week’s deck' : 'That’s the whole deck' }),
    h('p', { text: set ? `${plural(plan.length, 'dinner')} on the menu.` : s.allDone ? 'You’ve both finished. Look through more, or pick some by hand.' : 'Matches will come in as the other person swipes.' }),
    ...(more ? [more] : []),
    h('button', { type: 'button', class: 'btn-ghost', onclick: () => go('week') }, 'See this week')];
}

function render() {
  if (dragging) return;
  const { name, plan, swipe: s, loading, locked } = get();
  $('swipe-sub').textContent = plan.length >= s.limit ? `${plan.length} picked. New matches become backups.` : `${plan.length} of ${s.limit} picked`;
  const step = (d) => run(null, () => setLimit(s.limit + d));
  clear($('swipe-limit')).append(
    h('button', { type: 'button', 'aria-label': 'Fewer dinners this week', onclick: () => step(-1) }, '−'),
    h('span', { text: plural(s.limit, 'dinner') }),
    h('button', { type: 'button', 'aria-label': 'More dinners this week', onclick: () => step(1) }, '+'));

  const cards = name ? deck() : [];
  const top = cards[0];
  $('swipe-limit').hidden = locked;
  $('swipe-buttons').hidden = locked || !name || (!top && !history.length);
  for (const b of ['swipe-no', 'swipe-yes']) $(b).disabled = !top;
  $('swipe-super').disabled = !top || superLeft() < 1;
  $('swipe-super').setAttribute('aria-label', superLeft() < 1 ? 'Super like, used this week' : 'Super like');
  $('swipe-undo').disabled = !history.length;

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
  $('swipe-undo').addEventListener('click', undo);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('match').hidden) closeMatch(); });
  subscribe((s, patch) => { if (['recipes', 'plan', 'swipe', 'name', 'loading', 'locked'].some((k) => k in patch)) render(); });
  render();
}
