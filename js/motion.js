// APP FILE: how the app moves between a dish and its recipe, and small helpers for touch.
// The photo you tap grows into the recipe's big photo, and shrinks back to where it came from.
// Phones too old for this (before iOS 18) simply switch pages, as before.
import { $, $$ } from './dom.js';
import { get, subscribe } from './store.js';
import { view } from './state.js';
import { go } from './nav.js';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const TABS = ['recipes', 'week', 'groceries'];
let origin = { route: 'recipes', y: 0, id: null }; // where Back goes, and how far down the page it was

const landed = (route) => new Promise((done) => {
  if (get().route === route) { done(); return; }
  const stop = subscribe((s) => { if (s.route === route) { stop(); done(); } });
  go(route);
});
const photoOf = (id) => $$(`[data-dish="${id}"]`).find((x) => x.offsetParent);

async function move(from, change, to) {
  if (!document.startViewTransition || calm()) { await change(); return; }
  const a = from();
  if (a) a.style.viewTransitionName = 'dish';
  document.documentElement.classList.add('is-moving');
  let b;
  const t = document.startViewTransition(async () => {
    await change();
    if (a) a.style.viewTransitionName = '';
    b = to();
    if (b) b.style.viewTransitionName = 'dish';
  });
  try { await t.finished; } catch { /* skipped: the page has still changed */ }
  if (b) b.style.viewTransitionName = '';
  document.documentElement.classList.remove('is-moving');
}

export function openRecipe(id) {
  const { route } = get();
  origin = { route: TABS.includes(route) ? route : 'recipes', y: scrollY, id };
  return move(() => photoOf(id), async () => { view(id); await landed('recipe'); }, () => document.querySelector('[data-page="recipe"] .hero-wrap'));
}

export function closeRecipe() {
  const { route, y, id } = origin;
  origin = { route: 'recipes', y: 0, id: null };
  return move(() => document.querySelector('[data-page="recipe"] .hero-wrap'), async () => { await landed(route); scrollTo({ top: y }); }, () => id && photoOf(id));
}

export function initMotion() {
  document.addEventListener('touchstart', () => {}, { passive: true }); // iPhones only show a pressed state when something listens
}
