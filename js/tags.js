// APP FILE: optional tags on a recipe. Pure functions and the starter list: no DOM, no state.
import { keyOf, norm } from './format.js';

// Always offered in the form. Anything else a group types is offered to them from then on.
export const STARTERS = ['Blackstone', 'Crockpot', 'Air fryer', 'Instant Pot', 'Grill', 'Smoker', 'One pan', 'Side', 'Dessert', 'Not dinner'];
export const MAX_TAGS = 6; // per recipe; the Worker enforces it too

// A recipe with one of these stays out of the swipe deck (js/match.js). The plurals are for tags typed by hand.
const OFF_DECK = ['Side', 'Sides', 'Side dish', 'Side dishes', 'Dessert', 'Desserts', 'Not dinner'].map(keyOf);
export const offDeck = (r) => (r.tags || []).some((t) => OFF_DECK.includes(keyOf(t)));

export const hasTag = (r, tag) => (r.tags || []).some((t) => keyOf(t) === keyOf(tag));

// Tags at least one recipe has, most used first.
export function usedTags(recipes) {
  const seen = new Map();
  for (const t of recipes.flatMap((r) => r.tags || [])) {
    const k = keyOf(t);
    seen.set(k, { tag: seen.get(k)?.tag || t, n: (seen.get(k)?.n || 0) + 1 });
  }
  return [...seen.values()].sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag)).map((x) => x.tag);
}

// What the form offers: the starters, then the group's own.
export const choices = (recipes, extra = []) => {
  const out = [...STARTERS];
  for (const t of [...usedTags(recipes), ...extra]) if (!out.some((x) => keyOf(x) === keyOf(t))) out.push(t);
  return out;
};

// "crockpot" typed by hand becomes the "Crockpot" that's already there.
export const spell = (typed, known) => { const t = norm(typed).slice(0, 24); return known.find((k) => keyOf(k) === keyOf(t)) || t.charAt(0).toUpperCase() + t.slice(1); };
