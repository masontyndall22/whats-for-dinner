// APP FILE: the Recipes tab. Tap a photo to open a recipe, tap + to put it on this week's menu.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { planned, nextMeal, addToWeek, removeFromWeek } from '../state.js';
import { photo, checkedPhoto, run, offMessage, facts, fork, lockedNote, chevron } from '../ui.js';
import { keyOf } from '../format.js';
import { summary } from '../match.js';
import { sharedText } from '../sends.js';
import { usedTags, hasTag } from '../tags.js';
import { openRecipe } from '../motion.js';

let query = '';
let filtersOpen = false;
let fresh = null; // the recipe just added, so its tick can land
let easyOnly = false;
let sharedOnly = false; // both ways: from another group, or shared with one
let tag = ''; // the one tag being shown, or '' for all

// What the row says above the next dinner's name.
const whenText = (when) => ({ Tonight: 'Dinner tonight', Tomorrow: 'Next dinner, tomorrow', 'On the menu': 'Next dinner, any day' }[when] || `Next dinner, ${when}`);

// The next dinner on the menu. Out of the way while searching, and so is the row for recipes shared with you.
function renderNext() {
  const box = clear($('next-up'));
  const looking = Boolean(query.trim() || easyOnly || sharedOnly || tag);
  $('sent-wrap').hidden = looking; // js/pages/sent.js fills it
  const next = looking ? null : nextMeal();
  box.hidden = !next;
  if (!next) return;
  const { recipe, when } = next;
  box.append(h('button', { type: 'button', class: 'row-open', onclick: () => openRecipe(recipe.id) }, photo(recipe, 'thumb', true),
    h('span', { class: 'row-text' }, h('small', { text: whenText(when) }), h('b', { text: recipe.title })), chevron()));
}

// Filters: shared, easy cleanup, then every tag in use. Tap again to clear.
function renderFilters(recipes, easy) {
  const tags = usedTags(recipes);
  if (tag && !tags.includes(tag)) tag = '';
  const chip = (label, on, toggle) => h('button', { type: 'button', class: 'chip', 'data-el': `filter-${label}`, 'aria-pressed': String(on), onclick: () => { toggle(); render(); $(`filter-${label}`)?.focus({ preventScroll: true }); } }, label);
  const box = $('filters');
  const x = box.scrollLeft;
  clear(box).append(...[
    sharedOnly || recipes.some(sharedText) ? chip('Shared', sharedOnly, () => { sharedOnly = !sharedOnly; }) : null,
    easyOnly || recipes.some(easy) ? chip('Easy cleanup', easyOnly, () => { easyOnly = !easyOnly; }) : null,
    ...tags.map((t) => chip(t, tag === t, () => { tag = tag === t ? '' : t; })),
  ].filter(Boolean));
  const on = sharedOnly || easyOnly || tag;
  $('filter-open').hidden = !box.childElementCount;
  $('filter-open').classList.toggle('is-on', Boolean(on));
  $('filter-open').setAttribute('aria-expanded', String(filtersOpen));
  box.hidden = !box.childElementCount || !filtersOpen;
  box.scrollLeft = x;
}

function sharedMark(text) {
  const s = h('span', { class: 'shared-mark', title: text }, h('span', { class: 'sr-only', text: `, ${text}` }));
  s.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3.3 2.200-5.5 5.5-5.5S14 15.7 14 19M16 11a2.5 2.5 0 1 0-.5-4.9M17 13.7c2.5.3 4 2.3 4 5.3"/></svg>');
  return s;
}

function card(r) {
  const meal = planned(r.id);
  return h('li', { class: 'recipe-card' },
    h('button', { type: 'button', class: 'recipe-open', onclick: () => openRecipe(r.id) },
      checkedPhoto(r),
      h('span', { class: 'recipe-words' }, h('span', { class: 'recipe-title', text: r.title }),
        h('span', { class: 'recipe-time' }, facts(r, false), sharedText(r) ? sharedMark(sharedText(r)) : null))),
    h('button', {
      type: 'button', class: `pick${meal ? ' is-on' : ''}${fresh === r.id ? ' is-new' : ''}`, 'aria-pressed': String(Boolean(meal)),
      'aria-label': meal ? `Take ${r.title} off this week` : `Add ${r.title} to this week`,
      onclick: (e) => { fresh = meal ? null : r.id; setTimeout(() => { fresh = null; }, 600); run(e.currentTarget, () => (meal ? removeFromWeek(meal.id) : addToWeek(r.id)), meal ? offMessage : 'On this week’s menu'); },
    }, h('span', { class: meal ? 'mark-check' : 'mark-plus', 'aria-hidden': 'true' })));
}

function render() {
  const { recipes, loading, error, locked } = get();
  $('recipes-sub').textContent = locked ? '' : error ? error : loading && !recipes.length ? 'Loading…' : '';
  const q = keyOf(query);
  const easy = (r) => summary(r.ratings).cleanup === 1;
  renderFilters(locked ? [] : recipes, easy);
  renderNext();
  const shown = recipes.filter((r) => !sharedOnly || sharedText(r)).filter((r) => !easyOnly || easy(r)).filter((r) => !tag || hasTag(r, tag)).filter((r) => !q || keyOf(`${r.title} ${r.ingredients.join(' ')} ${r.note} ${(r.tags || []).join(' ')}`).includes(q))
    .sort((a, b) => b.id - a.id);
  const list = clear($('recipe-list'));
  if (locked) { list.append(lockedNote('li')); return; }
  if (!shown.length && !loading) {
    list.append(h('li', { class: 'empty' }, recipes.length ? null : fork(), h('p', { text: q ? `No recipe has “${query.trim()}” in it.` : sharedOnly && (easyOnly || tag) ? 'No shared recipe fits those filters.' : sharedOnly ? 'No shared recipes yet.' : easyOnly && tag ? `No ${tag} recipe is rated easy cleanup yet.` : easyOnly ? 'Nothing is rated easy cleanup yet.' : 'No recipes yet. Save a few favorites. They’re what you’ll pick and swipe from.' }),
      recipes.length ? null : h('button', { type: 'button', class: 'btn-primary', onclick: () => $('add-open').click() }, 'Add a recipe')));
  }
  list.append(...shown.map(card));
}

export function initRecipes() {
  $('filter-open').addEventListener('click', () => { filtersOpen = !filtersOpen; if (!filtersOpen) { easyOnly = sharedOnly = false; tag = ''; } render(); });
  $('search').addEventListener('input', (e) => { query = e.target.value; render(); });
  subscribe((s, patch) => { if (['recipes', 'plan', 'loading', 'error', 'locked'].some((k) => k in patch)) render(); });
  render();
}
