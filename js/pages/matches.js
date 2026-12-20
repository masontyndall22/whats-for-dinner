// APP FILE: the "You both want this" screen. The server says which matches this person hasn't seen, so it doesn't
// matter who swiped last or whether the app was open. One match gets the big photo; several share a list.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { recipeById, markSeen, bumpedBy } from '../state.js';
import { photo } from '../ui.js';
import { plural } from '../format.js';
import { go } from '../nav.js';

const WHERE = ['recipes', 'week', 'swipe']; // never over a form, a recipe being cooked, or the shopping list
const shown = new Set(); // shown on this phone but maybe not saved yet
let busy = () => false;  // the deck says when a card is in the air
let lastFocus = null;

function close() {
  $('match').hidden = true;
  lastFocus?.focus?.({ preventScroll: true });
  showMatches(); // more may have come in
}

function buttons(set) {
  const keep = h('button', { type: 'button', class: set ? 'btn-link' : 'btn-primary', onclick: close }, get().route === 'swipe' ? 'Keep swiping' : 'Close');
  const week = h('button', { type: 'button', class: set ? 'btn-primary' : 'btn-link', onclick: () => { close(); go('week'); } }, 'See this week');
  return set ? [week, keep] : [keep, week];
}

function one(r, plan, limit) {
  const added = plan.some((p) => p.recipeId === r.id);
  const out = recipeById(bumpedBy(r.id))?.title;
  const set = added && !out && plan.length >= limit; // this one filled the week
  return [photo(r, 'match-photo', true), h('div', { class: 'match-text' },
    h('p', { text: 'You both want this' }), h('h2', { id: 'match-title', text: r.title }),
    h('p', { class: 'match-note', text: !added ? 'Your week is full, so it’s saved as a backup.' : out ? `It’s on the menu. ${out} is now a backup.` : set ? `That’s ${plural(plan.length, 'dinner')}. Your week is set.` : 'It’s on this week’s menu.' }),
    ...buttons(set))];
}

function several(list, plan, limit) {
  return [h('div', { class: 'match-many' },
    h('h2', { id: 'match-title', text: `${list.length} new matches` }),
    h('ul', { class: 'mini-list' }, list.map((r) => h('li', {}, photo(r, 'thumb', true),
      h('span', {}, h('b', { text: r.title }), h('small', { text: plan.some((p) => p.recipeId === r.id) ? 'On the menu' : 'Backup' }))))),
    ...buttons(plan.length >= limit))];
}

export function showMatches() {
  const { swipe, plan, route, settingsOpen } = get();
  if (!$('match').hidden || settingsOpen || busy() || !WHERE.includes(route)) return;
  for (const id of shown) if (!(swipe.unseen || []).includes(id)) shown.delete(id); // saved, or the match was undone
  const list = (swipe.unseen || []).filter((id) => !shown.has(id)).map(recipeById).filter(Boolean);
  if (!list.length) return;
  list.forEach((r) => shown.add(r.id));
  lastFocus = document.activeElement;
  clear($('match')).append(...(list.length === 1 ? one(list[0], plan, swipe.limit) : several(list, plan, swipe.limit)));
  $('match').hidden = false;
  $('match').querySelector('button').focus({ preventScroll: true });
  markSeen(list.map((r) => r.id)).catch(() => {}); // no signal: they'll show again next time
}

export function initMatches(isBusy) {
  busy = isBusy;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('match').hidden) close(); });
  subscribe((s, patch) => { if (['swipe', 'route', 'settingsOpen'].some((k) => k in patch)) queueMicrotask(showMatches); });
}
