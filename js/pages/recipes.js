// APP FILE: the Recipes tab. Tap a photo to open a recipe, tap + to put it on this week's menu.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { view, planned, nextMeal, addToWeek, removeFromWeek, setDraft } from '../state.js';
import { photo, run, offMessage, facts, lockedNote } from '../ui.js';
import { keyOf } from '../format.js';
import { summary } from '../match.js';
import { go } from '../nav.js';

let query = '';
let easyOnly = false;

// The next dinner on the menu, big, across the top.
function renderNext() {
  const box = clear($('next-up'));
  const next = nextMeal();
  box.hidden = !next;
  document.body.classList.toggle('has-hero', Boolean(next));
  if (!next) return;
  const { recipe, when } = next;
  box.append(h('div', { class: 'hero-wrap' }, photo(recipe, 'hero', true),
    h('div', { class: 'hero-text' },
      h('div', {}, h('p', { text: [when, facts(recipe)].filter(Boolean).join(', ') }), h('h2', { text: recipe.title })),
      h('button', { type: 'button', class: 'btn-white', 'aria-label': `Cook ${recipe.title}`, onclick: () => { view(recipe.id); go('recipe'); } }, 'Cook'))));
}

function card(r) {
  const meal = planned(r.id);
  return h('li', { class: 'recipe-card' },
    h('button', { type: 'button', class: 'recipe-open', onclick: () => { view(r.id); go('recipe'); } },
      photo(r),
      h('span', { class: 'recipe-title', text: r.title }),
      h('span', { class: 'recipe-time', text: facts(r, false) })),
    h('button', {
      type: 'button', class: `pick${meal ? ' is-on' : ''}`, 'aria-pressed': String(Boolean(meal)),
      'aria-label': meal ? `Take ${r.title} off this week` : `Add ${r.title} to this week`,
      onclick: (e) => run(e.currentTarget, () => (meal ? removeFromWeek(meal.id) : addToWeek(r.id)), meal ? offMessage : 'On this week’s menu'),
    }, h('span', { class: meal ? 'mark-check' : 'mark-plus', 'aria-hidden': 'true' })));
}

function render() {
  const { recipes, plan, loading, error, locked } = get();
  $('recipes-sub').textContent = locked ? '' : error ? error : loading && !recipes.length ? 'Loading…'
    : recipes.length ? `${recipes.length} saved, ${plan.length} this week` : '';
  renderNext();
  const q = keyOf(query);
  const easy = (r) => summary(r.ratings).cleanup === 1;
  $('easy-only').hidden = !easyOnly && !recipes.some(easy);
  $('easy-only').setAttribute('aria-pressed', String(easyOnly));
  const shown = recipes.filter((r) => !easyOnly || easy(r)).filter((r) => !q || keyOf(`${r.title} ${r.ingredients.join(' ')} ${r.note}`).includes(q))
    .sort((a, b) => b.id - a.id);
  const list = clear($('recipe-list'));
  if (locked) { list.append(lockedNote('li')); return; }
  if (!shown.length && !loading) {
    list.append(h('li', { class: 'empty', text: q ? `No recipe has “${query.trim()}” in it.` : easyOnly ? 'Nothing is rated easy cleanup yet.' : 'No recipes yet. Tap Add recipe and paste a link to your favorite dinner.' }));
  }
  list.append(...shown.map(card));
}

export function initRecipes() {
  $('search').addEventListener('input', (e) => { query = e.target.value; render(); });
  $('easy-only').addEventListener('click', () => { easyOnly = !easyOnly; render(); });
  $('add-open').addEventListener('click', () => { setDraft(null); go('add'); });
  subscribe((s, patch) => { if (['recipes', 'plan', 'loading', 'error', 'locked'].some((k) => k in patch)) render(); });
  render();
}
