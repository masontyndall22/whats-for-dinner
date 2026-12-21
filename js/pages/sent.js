// APP FILE: recipes other groups have shared. Recipes shows a row when there are any; this page looks them over one
// at a time, to add a copy or say no thanks.
import { $, h, clear } from '../dom.js';
import { get, subscribe } from '../store.js';
import { view } from '../state.js';
import { keepSent, dropSent, titleFor } from '../sends-state.js';
import { sender } from '../sends.js';
import { isHeading } from '../grocery.js';
import { photo, run, facts, siteName } from '../ui.js';
import { plural } from '../format.js';
import { go } from '../nav.js';

// The row on Recipes.
function renderRow() {
  const box = clear($('sent-row'));
  const list = get().sent || [];
  box.hidden = !list.length;
  if (!list.length) return;
  const groups = [...new Set(list.map((s) => s.fromGroup))];
  const one = list.length === 1;
  box.append(photo(list[0], 'thumb', true),
    h('div', {}, h('p', { text: one ? `${list[0].copyId ? 'Update from' : 'From'} ${sender(list[0])}` : groups.length === 1 ? `From ${groups[0]}` : `From ${groups.length} groups` }),
      h('h2', { text: one ? list[0].title : `${plural(list.length, 'recipe')} for you` })),
    h('button', { type: 'button', class: 'btn-white', 'aria-label': one ? `Look at ${list[0].title}` : 'Look at the recipes', onclick: () => go('sent') }, 'Look'));
}

const lines = (list, short) => list.map((s) => { const part = isHeading(s) && (!short || s.length < 60); return h('li', { class: part ? 'part' : '', text: part ? s.replace(/:\s*$/, '') : s }); });

// Then the next one, or out when that was the last.
function next(leave) {
  if ((get().sent || []).length) window.scrollTo({ top: 0 }); else leave();
}

let shown = null; // the one on screen, so a refresh doesn't scroll or redraw it
function render() {
  if (get().route !== 'sent') { shown = null; return; }
  const list = get().sent || [];
  const s = list[0];
  const key = JSON.stringify([s, list.length, s && titleFor(s)]);
  if (key === shown) return;
  shown = key;
  const box = clear($('sent-view'));
  if (!s) {
    box.append(h('div', { class: 'empty' }, h('p', { text: 'No recipes waiting.' }), h('button', { type: 'button', class: 'btn-ghost', onclick: () => go('recipes') }, 'Back to Recipes')));
    return;
  }
  const title = titleFor(s);
  let savedId = null;
  const add = (e) => run(e.currentTarget, async () => { savedId = await keepSent(s); }, s.copyId ? 'Updated' : 'Added to your recipes').then((ok) => ok && next(() => { view(savedId); go('recipe'); }));
  const drop = (e) => run(e.currentTarget, () => dropSent(s.id)).then((ok) => ok && next(() => go('recipes')));
  box.append(...[
    h('div', { class: 'hero-wrap' }, photo(s, 'hero', true), h('div', { class: 'hero-text' }, h('h1', { text: s.title }))),
    h('p', { class: 'sent-from' }, `${s.copyId ? 'Update from' : 'From'} ${sender(s)}`, list.length > 1 ? h('span', { text: `1 of ${list.length}` }) : null),
    h('p', { class: 'sub' }, facts(s), s.sourceUrl ? (facts(s) ? ', from ' : 'From ') : '',
      s.sourceUrl ? h('a', { href: s.sourceUrl, target: '_blank', rel: 'noopener', text: siteName(s.sourceUrl) }) : null),
    s.copyId ? h('p', { class: 'note', text: s.copyEdited ? 'You’ve made your own changes to this recipe. Updating replaces them. Your ratings stay.' : 'This updates the copy you already have. Your ratings stay.' }) : null,
    title !== s.title && !s.copyId ? h('p', { class: 'note', text: `You already have a recipe with this name, so this one will be saved as “${title}”.` }) : null,
    s.note ? h('p', { class: 'note', text: s.note }) : null,
    h('div', { class: 'section-head' }, h('h2', { text: 'Ingredients' }), s.servings ? h('span', { class: 'fine', text: `Serves ${s.servings}` }) : null),
    s.ingredients.length ? h('ul', { class: 'ingredients' }, lines(s.ingredients)) : h('p', { class: 'fine', text: 'No ingredients saved.' }),
    h('div', { class: 'section-head' }, h('h2', { text: 'Steps' })),
    s.steps.length ? h('ol', { class: 'steps' }, lines(s.steps, true)) : h('p', { class: 'fine', text: 'No steps saved.' }),
    h('div', { class: 'dock' }, h('div', { class: 'button-row' },
      h('button', { type: 'button', class: 'btn-ghost', onclick: drop }, 'No thanks'),
      h('button', { type: 'button', class: 'btn-primary', onclick: add }, s.copyId ? 'Update our copy' : 'Add to our recipes'))),
  ].filter(Boolean));
}

export function initSent() {
  $('sent-back').addEventListener('click', () => go('recipes'));
  subscribe((s, patch) => {
    if ('sent' in patch) renderRow();
    if (['sent', 'recipes', 'route'].some((k) => k in patch)) render();
  });
}
