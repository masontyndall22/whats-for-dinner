// APP FILE: the Recipes tab. Tap a photo to open a recipe, tap + to put it on this week's menu.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { view, planned, nextMeal, addToWeek, removeFromWeek } from '../state.js';
import { photo, taggedPhoto, run, offMessage, facts, fork, lockedNote } from '../ui.js';
import { keyOf } from '../format.js';
import { summary } from '../match.js';
import { sharedText } from '../sends.js';
import { usedTags, hasTag } from '../tags.js';
import { go } from '../nav.js';

let query = '';
let easyOnly = false;
let sharedOnly = false; // both ways: from another group, or shared with one
let tag = ''; // the one tag being shown, or '' for all

// The next dinner on the menu. Out of the way while searching.
function renderNext() {
  const box = clear($('next-up'));
  const next = query.trim() || easyOnly || sharedOnly || tag ? null : nextMeal();
  box.hidden = !next;
  if (!next) return;
  const { recipe, when } = next;
  box.append(photo(recipe, 'thumb', true),
    h('div', {}, h('p', { text: when }), h('h2', { text: recipe.title })),
    h('button', { type: 'button', class: 'btn-white', 'aria-label': `Cook ${recipe.title}`, onclick: () => { view(recipe.id); go('recipe'); } }, 'Cook'));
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
  box.hidden = !box.childElementCount;
  box.scrollLeft = x;
}

function card(r) {
  const meal = planned(r.id);
  return h('li', { class: 'recipe-card' },
    h('button', { type: 'button', class: 'recipe-open', onclick: () => { view(r.id); go('recipe'); } },
      taggedPhoto(r, tag),
      h('span', { class: 'recipe-title', text: r.title }),
      h('span', { class: 'recipe-time', text: facts(r, false) }),
      sharedText(r) ? h('span', { class: 'recipe-shared', text: sharedText(r) }) : null),
    h('button', {
      type: 'button', class: `pick${meal ? ' is-on' : ''}`, 'aria-pressed': String(Boolean(meal)),
      'aria-label': meal ? `Take ${r.title} off this week` : `Add ${r.title} to this week`,
      onclick: (e) => run(e.currentTarget, () => (meal ? removeFromWeek(meal.id) : addToWeek(r.id)), meal ? offMessage : 'On this week’s menu'),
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
    list.append(h('li', { class: 'empty' }, recipes.length ? null : fork(), h('p', { text: q ? `No recipe has “${query.trim()}” in it.` : sharedOnly && (easyOnly || tag) ? 'No shared recipe fits those filters.' : sharedOnly ? 'No shared recipes yet.' : easyOnly && tag ? `No ${tag} recipe is rated easy cleanup yet.` : easyOnly ? 'Nothing is rated easy cleanup yet.' : 'No recipes yet. Tap + at the top and paste a link to your favorite dinner.' })));
  }
  list.append(...shown.map(card));
}

export function initRecipes() {
  $('search').addEventListener('input', (e) => { query = e.target.value; render(); });
  subscribe((s, patch) => { if (['recipes', 'plan', 'loading', 'error', 'locked'].some((k) => k in patch)) render(); });
  render();
}
