// APP FILE: one recipe, big enough to cook from.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { recipeById, planned, addToWeek, removeFromWeek, startEdit, factorOf, markChecked } from '../state.js';
import { scaleLine, isHeading } from '../grocery.js';
import { photo, run, offMessage, facts, rateBox, siteName } from '../ui.js';
import { go } from '../nav.js';
import { canShare, behind, sendRecipe } from '../sends-state.js';
import { sharedText } from '../sends.js';
import { openShare } from './share.js';

let servings = null; // what the screen is scaled to; null = this week's number, or as written
let shownId = null;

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

function render() {
  const { viewing, route, loading } = get();
  if (route !== 'recipe') return;
  const r = recipeById(viewing);
  if (!r) { if (!loading) go('recipes'); return; }
  if (shownId !== r.id) { shownId = r.id; servings = null; }
  const meal = planned(r.id);
  const now = servings || meal?.servings || r.servings;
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
      h('div', { class: 'recipe-links' },
        canShare() && !r.needsCheck ? h('button', { type: 'button', class: 'btn-link', 'data-el': 'recipe-share', onclick: () => openShare(r.id) }, 'Share') : null,
        h('button', { type: 'button', class: 'btn-link', onclick: () => { startEdit(r.id); go('add'); } }, 'Edit'))),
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
    h('div', { class: 'dock' }, h('button', {
      type: 'button', class: meal ? 'btn-ghost' : 'btn-primary',
      onclick: (e) => run(e.currentTarget, () => (meal ? removeFromWeek(meal.id) : addToWeek(r.id)), meal ? offMessage : 'On this week’s menu'),
    }, meal ? 'Take off this week' : 'Add to this week')),
  ].filter(Boolean));
}

export function initRecipe() {
  $('recipe-back').addEventListener('click', () => go('recipes'));
  subscribe((s, patch) => { if (['viewing', 'recipes', 'plan', 'route', 'loading'].some((k) => k in patch)) render(); });
}
