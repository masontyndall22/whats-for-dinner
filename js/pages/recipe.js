// APP FILE: one recipe, big enough to cook from.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { recipeById, planned, addToWeek, removeFromWeek, startEdit, factorOf, markChecked, canExclude, setExcluded } from '../state.js';
import { scaleLine, isHeading } from '../grocery.js';
import { photo, run, offMessage, facts, rateBox, siteName } from '../ui.js';
import { go } from '../nav.js';
import { closeRecipe } from '../motion.js';
import { canShare, behind, sendRecipe } from '../sends-state.js';
import { sharedText } from '../sends.js';
import { openShare } from './share.js';
import { cookSteps } from '../cook.js';
import { underWay, startCooking, finishCooking } from '../cook-state.js';

let servings = null; // what the screen is scaled to; null = this week's number, or as written
let shownId = null;

function round(label, path, onclick) {
  const b = h('button', { type: 'button', class: 'round-btn', 'aria-label': label, onclick });
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  return b;
}

// Whose recipe it was and where it's been shared, with a way to pass on edits made since.
function sharing(r) {
  const late = behind(r);
  const to = r.from && sharedText({ ...r, from: '' });
  return [
    sharedText(r) ? h('p', { class: 'shared-line', text: [sharedText(r), to].filter(Boolean).join('. ') }) : null,
    late.length ? h('div', { class: 'alert-banner' },
      h('p', { text: `You’ve changed this since ${late.length === 1 ? late[0].name : `${late.length} groups`} got it.` }),
      h('button', { type: 'button', class: 'btn-ghost', onclick: (e) => run(e.currentTarget, () => sendRecipe(r.id, late.map((g) => g.id)), 'Update sent') }, 'Send the update')) : null,
  ];
}

// Start cooking is the blue button once the recipe is on the menu or already being cooked. Until then, adding it is.
function dock(r, meal, cooking, now) {
  const count = cookSteps(r.steps).length;
  const cookFirst = count > 0 && Boolean(meal || cooking);
  const plan = h('button', {
    type: 'button', class: meal || cookFirst ? 'btn-ghost' : 'btn-primary',
    onclick: (e) => run(e.currentTarget, () => (meal ? removeFromWeek(meal.id) : addToWeek(r.id)), meal ? offMessage : 'On this week’s menu'),
  }, meal ? 'Take off this week' : 'Add to this week');
  if (!count) return h('div', { class: 'dock' }, plan);
  const cook = h('button', { type: 'button', class: cookFirst ? 'btn-primary' : 'btn-ghost', onclick: () => { startCooking(r.id, now); go('cook'); } },
    !cooking ? 'Start cooking' : cooking.step < count ? `Back to step ${cooking.step + 1}` : 'Finish up');
  return h('div', { class: 'dock' }, h('div', { class: 'button-row' }, cookFirst ? [plan, cook] : [cook, plan]));
}

// A way out for a recipe left half cooked.
function onTheGo(r, cooking) {
  const count = cookSteps(r.steps).length;
  return h('div', { class: 'on-the-go' },
    h('p', { text: cooking.step < count ? `You’re on step ${cooking.step + 1} of ${count}.` : 'You’ve done every step.' }),
    h('button', { type: 'button', class: 'btn-link', onclick: () => finishCooking(r.id) }, 'Stop cooking'));
}

function render() {
  const { viewing, route, loading } = get();
  if (route !== 'recipe') return;
  const r = recipeById(viewing);
  if (!r) { if (!loading) go('recipes'); return; }
  if (shownId !== r.id) { shownId = r.id; servings = null; }
  const meal = planned(r.id);
  const cooking = underWay(r.id);
  const now = servings || cooking?.servings || meal?.servings || r.servings;
  const factor = factorOf({ servings: now }, r);
  const step = (d) => { servings = Math.max(1, Math.min(100, now + d)); render(); };

  const line = (text) => h('li', { class: isHeading(text) ? 'part' : '', text: isHeading(text) ? text.replace(/:\s*$/, '') : scaleLine(text, factor) });
  // A numbered list only counts real steps, so part names don't take a number.
  const steps = r.steps.map((s) => h('li', { class: isHeading(s) && s.length < 60 ? 'part' : '', text: isHeading(s) && s.length < 60 ? s.replace(/:\s*$/, '') : s }));

  clear($('recipe-view')).append(...[
    h('div', { class: 'hero-wrap' }, photo(r, 'hero', true), h('div', { class: 'hero-text' }, h('h1', { text: r.title }))),
    h('div', { class: 'recipe-meta' },
      h('p', { class: 'sub' }, facts(r), r.sourceUrl ? (facts(r) ? ', from ' : 'From ') : '',
        r.sourceUrl ? h('a', { href: r.sourceUrl, target: '_blank', rel: 'noopener', text: siteName(r.sourceUrl) }) : null),
    ),
    h('div', { class: 'round-right' },
      canShare() && !r.needsCheck ? round('Share', 'M12 15V4M8 7.5L12 3.5l4 4M6 11H5v9h14v-9h-1', () => openShare(r.id)) : null,
      round('Edit', 'M5 19l1-4L16.5 4.5l3 3L9 18zM14 7l3 3', () => { startEdit(r.id); go('add'); })),
    cooking ? onTheGo(r, cooking) : null,
    ...sharing(r),
    r.needsCheck ? h('div', { class: 'alert-banner check-banner' },
      h('p', { text: r.ingredients.length ? 'Saved from the share menu. Check the amounts before you cook it.' : 'Saved from the share menu without a recipe. Add the ingredients.' }),
      h('div', { class: 'alert-banner-actions' },
        h('button', { type: 'button', class: 'btn-ghost', onclick: () => { startEdit(r.id); go('add'); } }, r.ingredients.length ? 'Fix it' : 'Add them'),
        h('button', { type: 'button', class: 'btn-link', onclick: (e) => run(e.currentTarget, () => markChecked(r.id), 'Checked') }, r.ingredients.length ? 'Looks right' : 'Leave it'))) : null,
    r.note ? h('p', { class: 'note', text: r.note }) : null,
    h('div', { class: 'section-head' }, h('h2', { text: 'Ingredients' }),
      r.servings ? h('div', { class: 'stepper' },
        h('button', { type: 'button', 'aria-label': 'Fewer servings', onclick: () => step(-1) }, '−'),
        h('span', { text: `Serves ${now}` }),
        h('button', { type: 'button', 'aria-label': 'More servings', onclick: () => step(1) }, '+')) : null),
    r.ingredients.length ? h('ul', { class: 'ingredients' }, r.ingredients.map(line)) : h('p', { class: 'fine', text: 'No ingredients saved. Tap Edit to add them.' }),
    h('div', { class: 'section-head' }, h('h2', { text: 'Steps' })),
    r.steps.length ? h('ol', { class: 'steps' }, steps) : h('p', { class: 'fine' }, r.sourceUrl ? 'No steps saved. Open the link above to follow along.' : 'No steps saved. Tap Edit to add them.'),
    h('div', { class: 'section-head' }, h('h2', { text: 'How was it?' })),
    rateBox(r),
    (r.ratings || []).length ? h('p', { class: 'fine', text: r.ratings.filter((x) => x.stars).map((x) => `${x.name}: ${x.stars}`).join(', ') }) : null,
    canExclude(r) ? h('label', { class: 'deck-check' },
      h('input', { type: 'checkbox', 'data-el': 'deck-check', checked: Boolean(r.noSwipe), onchange: async (e) => { await run(e.target, () => setExcluded(r.id, e.target.checked)); render(); $('deck-check')?.focus({ preventScroll: true }); } }),
      h('span', {}, 'Exclude from the swipe deck', h('small', { text: 'For sides, desserts and the like. You can still add it to a week.' }))) : null,
    dock(r, meal, cooking, now),
  ].filter(Boolean));
}

export function initRecipe() {
  $('recipe-back').addEventListener('click', () => closeRecipe());
  subscribe((s, patch) => { if (['viewing', 'recipes', 'plan', 'route', 'loading', 'cooking'].some((k) => k in patch)) render(); });
}
